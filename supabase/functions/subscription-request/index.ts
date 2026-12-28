// International subscription requests (0254) and payment confirmations.
//
// Actions:
//   submit         public: the "Request subscription" form. Saves the request
//                  (submit_subscription_request works out the price), emails the
//                  owner and sends the requester an acknowledgement.
//   invoice        billing staff: emails (or re-sends) the invoice with the
//                  dollar bank details.
//   activate       billing staff: turns the plan on after a recorded payment
//                  (platform_activate_subscription_request) and emails a
//                  confirmation with the start and expiry dates.
//   transfer_paid  billing staff: marks an in-app dollar invoice paid
//                  (platform_resolve_transfer) and emails the same confirmation.
//
// Every staff action runs the database function with the caller's own session,
// so the database decides who may do it.
//
// Deploy: supabase functions deploy subscription-request --no-verify-jwt
//   (the public form has no session; staff actions check it here).
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'
import { brandEmail, type BrandEmail } from '../_shared/brand-email.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
const oneLine = (s: unknown) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim()
const CYCLE: Record<string, string> = { monthly: 'Monthly', quarterly: 'Every 3 months', semiannual: 'Every 6 months', yearly: 'Yearly' }
const PERIOD: Record<string, string> = { monthly: '1 month', quarterly: '3 months', semiannual: '6 months', yearly: '1 year' }
const money = (cur: string, n: unknown) => `${cur} ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const url = Deno.env.get('SUPABASE_URL')!
const site = (Deno.env.get('SITE_URL') ?? 'https://www.thecounsels.org').replace(/\/$/, '')
const owner = Deno.env.get('PARTNER_NOTIFY_EMAIL') ?? 'cloudtechanalytics.consultant@gmail.com'
const admin = () => createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { autoRefreshToken: false, persistSession: false } })

async function send(to: string[], subject: string, e: BrandEmail, replyTo: string): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key || to.length === 0) return false
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('RESEND_FROM_EMAIL') ?? 'The Counsel <notifications@thecounsels.org>',
        to, reply_to: replyTo, subject, html: brandEmail(e, site),
      }),
    })
    if (!res.ok) console.error('subscription-request email failed', res.status, await res.text())
    return res.ok
  } catch (err) {
    console.error('subscription-request email failed', err)
    return false
  }
}

/** The staff member's own client, or null when the caller is not signed in. */
async function staffClient(req: Request): Promise<SupabaseClient | null> {
  const auth = req.headers.get('Authorization')
  if (!auth) return null
  const c = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data } = await c.auth.getUser()
  return data.user ? c : null
}

async function planName(db: SupabaseClient, id: string): Promise<string> {
  const { data } = await db.from('plans').select('name').eq('id', id).single()
  return data?.name ?? 'plan'
}

/** "Your plan is active" email, shared by requests and in-app invoices. */
function confirmation(firm: string, plan: string, cycle: string, paid: string, ref: string, start: string, end: string): BrandEmail {
  return {
    preheader: `Your ${esc(plan)} plan is active until ${day(end)}.`,
    eyebrow: 'Payment received',
    title: 'Your subscription is active',
    intro: [`Thank you. We have received your payment and <b>${esc(firm)}</b> is now on The Counsel ${esc(plan)}.`],
    details: [
      ['Plan', `The Counsel ${esc(plan)}`],
      ['Billing', esc(CYCLE[cycle] ?? cycle)],
      ['Amount received', esc(paid)],
      ...(ref ? [['Reference', esc(ref)] as [string, string]] : []),
      ['Paid period starts', day(start)],
      ['Paid period ends', day(end)],
    ],
    cta: { label: 'Open The Counsel', url: `${site}/dashboard` },
    after: [
      'If your free trial or an earlier paid period was still running, your paid period starts when it ends, so you don’t lose any days.',
      'We will send you an invoice before the period ends. Questions? Just reply to this email.',
    ],
    signoff: 'The Counsel team',
  }
}

async function submit(body: Record<string, unknown>) {
  // Bots fill every field, people never see this one.
  if (typeof body.website === 'string' && body.website.trim() !== '') return json({ ok: true, requestNo: null })
  const s = (k: string, max: number) => (typeof body[k] === 'string' ? (body[k] as string).trim().slice(0, max) : '')
  const fields = {
    p_full_name: s('fullName', 120), p_firm_name: s('firmName', 160), p_email: s('email', 254),
    p_country: s('country', 80), p_plan_key: s('plan', 40), p_billing_cycle: s('billingCycle', 20),
  }
  if (fields.p_full_name.length < 2 || fields.p_firm_name.length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fields.p_email) || !fields.p_country) {
    return json({ error: 'Please fill in every field with a valid email address.' }, 400)
  }
  const db = admin()
  const { data: r, error } = await db.rpc('submit_subscription_request', fields)
  if (error || !r) return json({ error: error?.message ?? 'Could not send your request' }, 400)
  const plan = await planName(db, r.plan_id)
  const amount = money(r.currency, r.amount)
  const rows: [string, string][] = [
    ['Request', esc(r.request_no)],
    ['Name', esc(r.full_name)],
    ['Law firm', esc(r.firm_name)],
    ['Email', esc(r.email)],
    ['Country', esc(r.country)],
    ['Plan', `${esc(plan)}, ${esc(CYCLE[r.billing_cycle])}`],
    ['Price', esc(amount)],
  ]
  await Promise.all([
    send([owner], `Subscription request: ${oneLine(r.firm_name)} (${amount})`, {
      eyebrow: 'Subscription request',
      title: esc(r.firm_name),
      intro: ['A firm outside Nigeria asked to subscribe.'],
      details: rows,
      cta: { label: 'Open the request', url: `${site}/platform/subscription-requests/${r.id}` },
      after: ['Link it to their workspace, send the invoice, and activate the plan once the payment has arrived.'],
    }, r.email),
    send([r.email], `We received your request (${r.request_no})`, {
      preheader: `Your invoice for The Counsel ${esc(plan)} is on its way.`,
      eyebrow: 'Subscription request',
      title: `Thank you, ${esc(r.full_name.split(' ')[0])}`,
      intro: [`We have received your request to subscribe <b>${esc(r.firm_name)}</b> to The Counsel. We will email your invoice and payment instructions within one business day.`],
      details: rows.filter(([k]) => k !== 'Email' && k !== 'Name'),
      cta: { label: 'Start your free trial now', url: `${site}/auth/register` },
      after: [
        `Don’t wait for the invoice: create your firm’s workspace now with this email address (${esc(r.email)}) and use The Counsel free for 30 days. When your payment arrives, your paid period starts after the trial, so you don’t lose any days.`,
        'Questions? Just reply to this email.',
      ],
      signoff: 'The Counsel team',
    }, owner),
  ])
  return json({ ok: true, requestNo: r.request_no })
}

async function invoice(staff: SupabaseClient, id: string) {
  const db = admin()
  const { data: bank } = await db.from('transfer_details').select('details').eq('currency', 'USD').maybeSingle()
  if (!bank) return json({ error: 'Add your dollar bank details first (Billing & Payments → Payments).' }, 400)
  const { data: r, error } = await staff.rpc('platform_invoice_subscription_request', { p_request: id })
  if (error || !r) return json({ error: error?.message ?? 'Could not create the invoice' }, 400)
  const plan = await planName(db, r.plan_id)
  const amount = money(r.currency, r.amount)
  const ok = await send([r.email], `Invoice ${r.invoice_no} from The Counsel`, {
    preheader: `${esc(amount)} for The Counsel ${esc(plan)}.`,
    eyebrow: 'Invoice',
    title: `Invoice ${esc(r.invoice_no)}`,
    intro: [`Thank you for choosing The Counsel. Here is the invoice for <b>${esc(r.firm_name)}</b>.`],
    details: [
      ['Invoice', esc(r.invoice_no)],
      ['Billed to', `${esc(r.firm_name)}, ${esc(r.country)}`],
      ['Plan', `The Counsel ${esc(plan)}, ${esc(PERIOD[r.billing_cycle])}`],
      ['Amount due', esc(amount)],
      ['Pay to', esc(bank.details).replace(/\n/g, '<br>')],
      ['Payment reference', esc(r.invoice_no)],
    ],
    after: [
      'Please send the full amount in US dollars and use the invoice number as the payment reference. Your bank may charge its own transfer fee.',
      'Your plan is switched on as soon as we have confirmed the payment, and we will email you when it is.',
      `No workspace yet? <a href="${site}/auth/register">Create it now</a> with this email address and use The Counsel free while the transfer is on its way.`,
      'Questions? Just reply to this email.',
    ],
    signoff: 'The Counsel team',
  }, owner)
  if (!ok) return json({ error: 'The invoice was saved but the email could not be sent. Try again.' }, 502)
  await db.from('subscription_requests').update({ invoiced_at: new Date().toISOString(), invoice_count: (r.invoice_count ?? 0) + 1 }).eq('id', r.id)
  return json({ ok: true, invoiceNo: r.invoice_no, emailedTo: r.email })
}

async function activate(staff: SupabaseClient, id: string) {
  const { data: r, error } = await staff.rpc('platform_activate_subscription_request', { p_request: id })
  if (error || !r) return json({ error: error?.message ?? 'Could not activate' }, 400)
  const db = admin()
  const [plan, { data: org }] = await Promise.all([
    planName(db, r.plan_id),
    db.from('organizations').select('name, billing_email').eq('id', r.organization_id).single(),
  ])
  const to = [...new Set([r.email, org?.billing_email].filter(Boolean).map((e: string) => e.toLowerCase()))]
  const ok = await send(to, `Your The Counsel subscription is active`,
    confirmation(org?.name ?? r.firm_name, plan, r.billing_cycle, money(r.paid_currency, r.paid_amount), r.payment_reference ?? '', r.period_start, r.period_end), owner)
  if (ok) await db.from('subscription_requests').update({ confirmation_emailed_at: new Date().toISOString() }).eq('id', r.id)
  return json({ ok: true, emailed: ok, periodEnd: r.period_end })
}

async function transferPaid(staff: SupabaseClient, id: string) {
  const { data: t, error } = await staff.rpc('platform_resolve_transfer', { p_request: id, p_action: 'paid' })
  if (error || !t) return json({ error: error?.message ?? 'Could not mark it paid' }, 400)
  const db = admin()
  const [plan, { data: org }, { data: sub }, { data: who }] = await Promise.all([
    planName(db, t.plan_id),
    db.from('organizations').select('name, billing_email').eq('id', t.organization_id).single(),
    db.from('subscriptions').select('current_period_end').eq('organization_id', t.organization_id).single(),
    t.requested_by ? db.from('profiles').select('email').eq('id', t.requested_by).single() : Promise.resolve({ data: null }),
  ])
  const end = sub?.current_period_end
  const to = [...new Set([org?.billing_email, (who as { email?: string } | null)?.email].filter(Boolean).map((e) => String(e).toLowerCase()))]
  let ok = false
  if (end && to.length) {
    const ms = new Date(end)
    const start = new Date(ms)
    const months = { monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 }[t.billing_cycle as string] ?? 1
    start.setUTCMonth(start.getUTCMonth() - months)
    ok = await send(to, 'Your The Counsel subscription is active',
      confirmation(org?.name ?? 'your firm', plan, t.billing_cycle, money(t.currency, t.amount), t.invoice_no, start.toISOString(), end), owner)
  }
  return json({ ok: true, emailed: ok })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  let body: Record<string, unknown> = {}
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  const action = String(body.action ?? '')
  if (action === 'submit') return submit(body)

  const staff = await staffClient(req)
  if (!staff) return json({ error: 'Not authenticated' }, 401)
  const id = typeof body.id === 'string' ? body.id : ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'id is required' }, 400)
  if (action === 'invoice') return invoice(staff, id)
  if (action === 'activate') return activate(staff, id)
  if (action === 'transfer_paid') return transferPaid(staff, id)
  return json({ error: 'Unknown action' }, 400)
})
