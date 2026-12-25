// Dollar invoice for firms outside Nigeria, who pay by bank transfer (0252).
// Records the request (request_transfer_invoice checks permission and works
// out the price), emails the invoice to the firm and alerts the owner.
// Never changes the firm's access: billing staff mark it paid in the
// Platform Console once the money arrives.
//
// Deploy: supabase functions deploy transfer-invoice   (JWT verified)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'
import { brandEmail, type BrandEmail } from '../_shared/brand-email.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
const CYCLE: Record<string, string> = { monthly: '1 month', quarterly: '3 months', semiannual: '6 months', yearly: '1 year' }
const RESEND_AFTER_MS = 10 * 60 * 1000

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const auth = req.headers.get('Authorization')
  if (!auth) return json({ error: 'Missing authorization' }, 401)

  const url = Deno.env.get('SUPABASE_URL')!
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: u } = await caller.auth.getUser()
  if (!u.user) return json({ error: 'Not authenticated' }, 401)

  let body: { organizationId?: string; planId?: string; billingCycle?: string } = {}
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  if (!body.organizationId || !body.planId) return json({ error: 'organizationId and planId are required' }, 400)
  const cycle = CYCLE[body.billingCycle ?? ''] ? body.billingCycle! : 'monthly'

  const { data: inv, error } = await caller.rpc('request_transfer_invoice', { p_org: body.organizationId, p_plan_id: body.planId, p_billing_cycle: cycle })
  if (error || !inv) return json({ error: error?.message ?? 'Could not create the invoice' }, 400)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { autoRefreshToken: false, persistSession: false } })
  const [{ data: org }, { data: plan }, { data: profile }, { data: bank }] = await Promise.all([
    admin.from('organizations').select('name, billing_email, settings').eq('id', inv.organization_id).single(),
    admin.from('plans').select('name').eq('id', inv.plan_id).single(),
    admin.from('profiles').select('email').eq('id', u.user.id).single(),
    admin.from('transfer_details').select('details').eq('currency', inv.currency).maybeSingle(),
  ])
  const to = org?.billing_email || profile?.email || u.user.email
  const result = { invoiceNo: inv.invoice_no, emailedTo: to ?? null, emailed: false }

  // Clicking again within a few minutes doesn't send the same invoice twice.
  if (inv.emailed_at && Date.now() - new Date(inv.emailed_at).getTime() < RESEND_AFTER_MS) return json({ ...result, emailed: true })
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key || !to) return json(result)

  const site = (Deno.env.get('SITE_URL') ?? 'https://www.thecounsels.org').replace(/\/$/, '')
  const owner = Deno.env.get('PARTNER_NOTIFY_EMAIL') ?? 'cloudtechanalytics.consultant@gmail.com'
  const amount = `${inv.currency} ${Number(inv.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
  const firm = org?.name ?? 'your firm'
  const country = (org?.settings as { country?: string } | null)?.country ?? 'Not given'
  const send = async (recipient: string, subject: string, e: BrandEmail, replyTo: string) => {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: Deno.env.get('RESEND_FROM_EMAIL') ?? 'The Counsel <notifications@thecounsels.org>',
          to: [recipient], reply_to: replyTo, subject, html: brandEmail(e, site),
        }),
      })
      if (!res.ok) console.error('transfer-invoice email failed', res.status)
      return res.ok
    } catch (err) {
      console.error('transfer-invoice email failed', err)
      return false
    }
  }

  const rows: [string, string][] = [
    ['Invoice', esc(inv.invoice_no)],
    ['Billed to', esc(firm)],
    ['Plan', `The Counsel ${esc(plan?.name)}, ${CYCLE[inv.billing_cycle]}`],
    ['Amount due', esc(amount)],
  ]
  const [firmOk, ownerOk] = await Promise.all([
    send(to, `Invoice ${inv.invoice_no} from The Counsel`, {
      preheader: `${esc(amount)} for The Counsel ${esc(plan?.name)}.`,
      eyebrow: 'Invoice',
      title: `Invoice ${esc(inv.invoice_no)}`,
      intro: [`Thank you for choosing The Counsel. Here is the invoice for <b>${esc(firm)}</b>.`],
      details: bank ? [...rows, ['Pay to', esc(bank.details).replace(/\n/g, '<br>')], ['Payment reference', esc(inv.invoice_no)]] : rows,
      after: [
        bank
          ? 'Please send the full amount in US dollars and use the invoice number as the payment reference. Your bank may charge its own transfer fee.'
          : 'We will send you the bank transfer details in a separate email. Please don’t send any money until you have them.',
        'If your free trial or current plan is still running, you can keep working while the transfer is on its way. Your paid time starts when it ends, so you don’t lose any days.',
        'Questions? Just reply to this email.',
      ],
      signoff: 'The Counsel team',
    }, owner),
    send(owner, `Dollar invoice requested: ${firm.replace(/[\r\n]+/g, ' ')} (${amount})`, {
      eyebrow: 'Bank transfer',
      title: esc(firm),
      intro: ['This firm asked to pay by bank transfer.'],
      details: [...rows, ['Country', esc(country)], ['Sent to', esc(to)]],
      notices: bank ? undefined : ['No dollar bank details are saved, so the invoice went out without them. Send them to the firm, then add them under Platform → Billing &amp; Payments → Payments received.'],
      cta: { label: 'Open Subscriptions', url: `${site}/platform/subscriptions` },
      after: ['When the money arrives, choose <b>Mark paid</b> there to switch the plan on.'],
    }, to),
  ])
  if (!ownerOk) console.error('Owner alert not sent for', inv.invoice_no)
  if (firmOk) await admin.from('transfer_requests').update({ emailed_at: new Date().toISOString() }).eq('id', inv.id)
  return json({ ...result, emailed: firmOk })
})
