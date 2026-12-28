// ============================================================================
// Edge Function: send-notification-email
// Emails a finance / HR notification (fund requests, retirements, leave, HR
// requests, inventory, payroll, onboarding, expenses) — migration 0242's
// email_notification() trigger calls this through pg_net with
// { notification_log_id } and a service-role bearer token. Every call settles
// the notification_log row as SENT or FAILED (with the reason).
//
// Deploy:  supabase functions deploy send-notification-email --no-verify-jwt
// Uses the same secrets as send-task-notification (RESEND_API_KEY,
// RESEND_FROM_EMAIL, SITE_URL, PG_NET_SERVICE_KEY).
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'

const GOLD = '#B38A3E'
const INK = '#1c1917'
const MUTED = '#78716c'
const SITE_URL = (Deno.env.get('SITE_URL') ?? 'https://www.thecounsels.org').replace(/\/$/, '')

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function esc(s: string | null | undefined): string {
  return (s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
}

/** Same destinations as the bell (src/features/notifications/types.ts). */
function hrefFor(n: { entity_type: string | null; entity_id: string | null; category: string }): string {
  const id = n.entity_id
  switch (n.entity_type) {
    case 'fund_request': return id ? `/hr/funds/${id}` : '/hr/funds'
    case 'leave_request': return '/hr/leave'
    case 'hr_request': return '/hr/requests'
    case 'employee_onboarding': return '/hr/employees'
    case 'inventory_item': return id ? `/hr/inventory/${id}` : '/hr/inventory'
    case 'inventory_request': return '/hr/inventory?tab=requests'
    case 'payroll_run': return '/hr/payslips'
    case 'expense': return '/billing?tab=expenses'
    case 'matter': return id ? `/matters/${id}` : '/matters'
    case 'support_session': return '/administration?tab=access'
  }
  return n.category === 'billing' ? '/billing' : n.category === 'hr' ? '/hr' : '/notifications'
}

/** Requests that are waiting on the reader, vs. news about something. */
function heading(action: string): string {
  if (action === 'support.session_emergency') return 'Emergency access to your workspace'
  if (action === 'support.session_requested') return 'Support is asking for access'
  if (/(approval_needed|ready_to_disburse|requested|submitted|to_issue|reimbursement_claimed|team|escalated|reminder|recommended|expenses_verified|retirement_overdue|low_stock)$/.test(action)) {
    return 'Needs your attention'
  }
  return 'An update for you'
}

function area(action: string): string {
  if (action.startsWith('funds.')) return 'Finance — fund requests'
  if (action.startsWith('expense.')) return 'Finance — expenses'
  if (action.startsWith('payroll.')) return 'Payroll'
  if (action.startsWith('leave.')) return 'HR — leave'
  if (action.startsWith('hr_request.')) return 'HR — requests'
  if (action.startsWith('inventory.')) return 'Office — inventory'
  if (action.startsWith('onboarding.')) return 'HR — onboarding'
  if (action.startsWith('support.session_')) return 'Security — staff access'
  return 'Notification'
}

function emailHtml(p: { firm: string; head: string; area: string; title: string; link: string; when: string; reason?: string; security?: boolean }): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:${INK}">
    <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
    <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;max-width:100%">
      <tr><td style="padding:24px 32px;border-bottom:1px solid #e7e5e4">
        <span style="color:${GOLD};font-weight:700;font-size:18px">The Counsel</span>
        <span style="color:${MUTED};font-size:13px"> · ${esc(p.firm)}</span>
      </td></tr>
      <tr><td style="padding:32px">
        <p style="margin:0 0 6px;color:${GOLD};font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">${esc(p.area)}</p>
        <h1 style="margin:0 0 12px;font-size:19px">${esc(p.head)}</h1>
        <p style="margin:0 0 18px;font-size:15px;line-height:1.5">${esc(p.title)}</p>
        ${p.reason ? `<p style="margin:0 0 18px;padding:12px 14px;background:#fafaf9;border-left:3px solid ${GOLD};font-size:14px;line-height:1.5"><strong>Reason given:</strong> ${esc(p.reason)}</p>` : ''}
        <p style="margin:0 0 20px;color:${MUTED};font-size:13px">${esc(p.when)}</p>
        <a href="${p.link}" style="display:inline-block;padding:11px 24px;background:${GOLD};color:#ffffff;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">Open in The Counsel</a>
      </td></tr>
      <tr><td style="padding:18px 32px;background:#fafaf9;color:${MUTED};font-size:12px">
        ${p.security
          ? "Security notice sent to your firm's owners and admins. Staff at The Counsel can only see your firm's data while a session you granted (or an emergency session) is open. You can end it at any time under Firm Settings → Staff access."
          : "You're receiving this because email notifications are on for your account. Turn them off under Notifications → Preferences."}
      </td></tr>
    </table>
    </td></tr></table>
  </body></html>`
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const PG_NET_KEY = Deno.env.get('PG_NET_SERVICE_KEY')
  // --no-verify-jwt: this check is the gate. Only pg_net (service role) may call.
  const auth = req.headers.get('Authorization')
  if (!(auth === `Bearer ${SERVICE_ROLE}` || (PG_NET_KEY && auth === `Bearer ${PG_NET_KEY}`))) {
    return json({ error: 'Not authorized' }, 401)
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { autoRefreshToken: false, persistSession: false } })
  let logId: string | undefined
  try { logId = (await req.json()).notification_log_id } catch { return json({ error: 'Invalid JSON body' }, 400) }
  if (!logId) return json({ error: 'notification_log_id is required' }, 400)

  const { data: log } = await admin.from('notification_log').select('id, status, user_id, organization_id, notification_id').eq('id', logId).maybeSingle()
  if (!log) return json({ error: 'Notification log entry not found' }, 404)
  if (log.status !== 'PENDING') return json({ ok: true, skipped: 'already handled' })

  const fail = async (reason: string) => {
    await admin.from('notification_log').update({ status: 'FAILED', failure_reason: reason.slice(0, 500) }).eq('id', logId)
    return json({ ok: false, error: reason })
  }

  const [{ data: n }, { data: person }, { data: org }] = await Promise.all([
    admin.from('notifications').select('title, action, category, entity_type, entity_id, created_at').eq('id', log.notification_id).maybeSingle(),
    admin.from('profiles').select('email, full_name').eq('id', log.user_id).maybeSingle(),
    admin.from('organizations').select('name, timezone').eq('id', log.organization_id).maybeSingle(),
  ])
  if (!n) return fail('Notification no longer exists')
  if (!person?.email) return fail('No email address on this account')

  const tz = (org as { timezone?: string | null } | null)?.timezone || 'UTC'
  let when = ''
  try {
    when = new Date(n.created_at).toLocaleString('en-GB', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  } catch {
    when = new Date(n.created_at).toUTCString()
  }

  const firm = org?.name ?? 'Your firm'
  const head = heading(n.action)
  const subject = `${head === 'Needs your attention' || n.action === 'support.session_requested' ? 'Action needed: ' : ''}${n.action === 'support.session_emergency' ? 'Security: ' : ''}${n.title}`.slice(0, 180)
  // Support-access notices (0255) carry the staff member's reason.
  const security = n.action.startsWith('support.session_')
  let reason: string | undefined
  if (security && n.entity_id) {
    const { data: ss } = await admin.from('support_sessions').select('reason').eq('id', n.entity_id).maybeSingle()
    reason = (ss as { reason?: string | null } | null)?.reason ?? undefined
  }
  const html = emailHtml({ firm, head, area: area(n.action), title: n.title, link: SITE_URL + hrefFor(n), when, reason, security })

  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
  if (!RESEND_API_KEY) return fail('Email is not configured.')
  const from = Deno.env.get('RESEND_FROM_EMAIL') ?? 'The Counsel <notifications@thecounsels.org>'
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [person.email], subject, html }),
    })
    if (!res.ok) return fail(`Resend error (${res.status}): ${(await res.text()).slice(0, 300)}`)
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Email send failed')
  }
  await admin.from('notification_log').update({ status: 'SENT', sent_at: new Date().toISOString() }).eq('id', logId)
  return json({ ok: true })
})
