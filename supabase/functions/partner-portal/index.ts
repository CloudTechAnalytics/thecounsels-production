// Partner portal — the public side of the referral programme (0232).
//
//   lookup  { code }                    → whether a referral link is live (+ partner's first name)
//   refer   { code, form, token }       → a partner registers a firm through their personal link
//   apply   { form, token }             → someone signs the Referral Partnership Agreement online
//
// Deploy with --no-verify-jwt (visitors are not signed in). Protection:
// origin allow-list (growth.settings.webchat.allowed_origins, shared with the
// website chat), hashed-IP rate limits inside the SQL functions, a honeypot
// field, and Cloudflare Turnstile when TURNSTILE_SECRET_KEY is set.
// Emails (Resend): the owner on every referral / application, the partner a
// receipt. PARTNER_NOTIFY_EMAIL overrides where owner emails go.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'

const AGREEMENT_VERSION = 'RPA-2027-01'

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

async function verifyTurnstile(token: string | undefined, ip: string): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY')
  if (!secret) return true // not configured: rate limits + honeypot + owner review still apply
  if (!token) return false
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token, remoteip: ip }),
  })
  const j = await res.json().catch(() => ({ success: false }))
  return Boolean((j as { success?: boolean }).success)
}

async function sendEmail(to: string | null | undefined, subject: string, paragraphs: string[]): Promise<void> {
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key || !to) return
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('RESEND_FROM_EMAIL') ?? 'The Counsel <notifications@thecounsels.org>',
        to: [to],
        reply_to: Deno.env.get('PARTNER_NOTIFY_EMAIL') ?? 'cloudtechanalytics.consultant@gmail.com',
        subject,
        html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#232838">${paragraphs.map((p) => `<p style="margin:0 0 12px">${p}</p>`).join('')}<p style="margin:18px 0 0;color:#6E6A60;font-size:12px">The Counsel · CloudTech Analytics · thecounsels.org</p></div>`,
      }),
    })
  } catch {
    /* the submission is saved; a missed email is not worth failing it */
  }
}

Deno.serve(async (req: Request) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { autoRefreshToken: false, persistSession: false } })
  const g = admin.schema('growth')
  const { data: st } = await g.from('settings').select('webchat').single()
  const origins = ((st?.webchat as { allowed_origins?: string[] } | null)?.allowed_origins ?? []) as string[]
  const origin = req.headers.get('Origin') ?? ''
  const allowed = origins.includes(origin)
  const cors: Record<string, string> = allowed
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
    : { Vary: 'Origin' }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response(allowed ? 'ok' : 'forbidden', { status: allowed ? 200 : 403, headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!allowed) return json({ error: 'Origin not allowed' }, 403)

  let body: { action?: string; code?: string; form?: Record<string, unknown>; token?: string } = {}
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid request' }, 400)
  }
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  const ipHash = await sha256(`${ip}|partner-portal`)
  const site = (Deno.env.get('SITE_URL') ?? 'https://www.thecounsels.org').replace(/\/$/, '')
  const owner = Deno.env.get('PARTNER_NOTIFY_EMAIL') ?? 'cloudtechanalytics.consultant@gmail.com'
  const form = (body.form ?? {}) as Record<string, unknown>

  if (body.action === 'lookup') {
    const { data } = await g.rpc('portal_partner', { p_code: String(body.code ?? '') })
    return json(data ?? { ok: false })
  }

  if (body.action === 'refer' || body.action === 'apply') {
    // Honeypot: a hidden field real people never fill. Pretend it worked.
    if (String(form.website ?? '').trim()) return json({ status: body.action === 'refer' ? 'registered' : 'applied' })
    if (!(await verifyTurnstile(body.token, ip))) return json({ status: 'invalid', message: 'Please complete the security check and try again.' })
  }

  if (body.action === 'refer') {
    const { data, error } = await g.rpc('portal_refer', { p_code: String(body.code ?? ''), p_form: form, p_ip_hash: ipHash })
    if (error) return json({ status: 'error', message: 'Something went wrong. Please try again.' }, 500)
    const r = data as { status: string; firm_name?: string; partner_name?: string; partner_email?: string | null; warnings?: string[] }
    if (r.status === 'registered' || r.status === 'registered_known') {
      await sendEmail(owner, `New referral from ${r.partner_name}: ${r.firm_name}`, [
        `<b>${esc(r.partner_name)}</b> has registered <b>${esc(r.firm_name)}</b> through their referral link.`,
        [form.contact_name && `Contact: ${esc(form.contact_name)}${form.contact_role ? ` (${esc(form.contact_role)})` : ''}`, form.phone && `Phone: ${esc(form.phone)}`, form.email && `Email: ${esc(form.email)}`, form.city && `City: ${esc(form.city)}`].filter(Boolean).join('<br>'),
        r.warnings?.length ? `⚠ ${r.warnings.map(esc).join('<br>⚠ ')}` : '',
        `Accept or decline it within 5 business days (clause 7.3): <a href="${site}/platform/growth/partners">Referral Partners</a>.`,
      ].filter(Boolean))
      await sendEmail(r.partner_email, `We received your referral: ${r.firm_name}`, [
        `Thank you, ${esc(String(r.partner_name ?? '').split(' ')[0])}.`,
        `We have received your referral of <b>${esc(r.firm_name)}</b> and recorded the time you sent it. We will confirm in writing within five business days whether it is accepted.`,
      ])
    }
    return json({ status: r.status, firm_name: r.firm_name })
  }

  if (body.action === 'apply') {
    const { data, error } = await g.rpc('portal_apply', { p_form: form, p_ip_hash: ipHash, p_agreement_version: AGREEMENT_VERSION })
    if (error) return json({ status: 'error', message: 'Something went wrong. Please try again.' }, 500)
    const r = data as { status: string; full_name?: string; email?: string; message?: string }
    if (r.status === 'applied') {
      await sendEmail(owner, `New referral partner application: ${r.full_name}`, [
        `<b>${esc(r.full_name)}</b> (${esc(r.email)}, ${esc(form.phone)}) has signed the Referral Partnership Agreement online (${AGREEMENT_VERSION}) and is waiting for your approval.`,
        `Review it in <a href="${site}/platform/growth/partners">Referral Partners</a>. Approving countersigns the agreement and emails them their personal referral link.`,
      ])
      await sendEmail(r.email, 'Your Referral Partnership Agreement with The Counsel', [
        `Dear ${esc(String(r.full_name ?? '').split(' ')[0])},`,
        `Thank you for signing the Referral Partnership Agreement with CloudTech Analytics (The Counsel) on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. You can read or download the agreement here: <a href="${site}/partner-docs/Referral-Partnership-Agreement.pdf">Referral Partnership Agreement (PDF)</a>.`,
        'We will review your application and, once approved, email you your personal referral link. Every firm you send through it is recorded against your name automatically.',
      ])
    }
    return json({ status: r.status, message: r.message })
  }

  return json({ error: 'Unknown action' }, 400)
})
