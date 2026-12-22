// Partner portal — the public side of the referral programme (0232).
//
//   lookup  { code }                    → whether a referral link is live (+ partner's first name)
//   refer   { code, form, token }       → a partner registers a firm through their personal link
//   apply   { form, token }             → someone signs the Referral Partnership Agreement online
//   dashboard { token }                 → the partner's own earnings page (0247)
//
// Deploy with --no-verify-jwt (visitors are not signed in). Protection:
// origin allow-list (growth.settings.webchat.allowed_origins, shared with the
// website chat), hashed-IP rate limits inside the SQL functions, a honeypot
// field, and Cloudflare Turnstile when TURNSTILE_SECRET_KEY is set.
// Emails (Resend): the owner on every referral / application, the partner a
// receipt. PARTNER_NOTIFY_EMAIL overrides where owner emails go.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'
import { brandEmail, type BrandEmail } from '../_shared/brand-email.ts'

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

const SITE = (Deno.env.get('SITE_URL') ?? 'https://www.thecounsels.org').replace(/\/$/, '')
const longDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

async function sendEmail(to: string | null | undefined, subject: string, email: BrandEmail): Promise<void> {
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
        html: brandEmail(email, SITE),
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

  if (body.action === 'dashboard') {
    // The partner's own earnings page (0247): a long secret in the link, no login.
    const { data, error } = await g.rpc('portal_dashboard', { p_token: String(body.token ?? ''), p_ip_hash: ipHash })
    if (error) return json({ ok: false, status: 'error' }, 500)
    return json(data ?? { ok: false })
  }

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
      const contact: [string, string][] = []
      if (form.contact_name) contact.push(['Contact', `${esc(form.contact_name)}${form.contact_role ? ` (${esc(form.contact_role)})` : ''}`])
      if (form.phone) contact.push(['Phone', `<a href="tel:${esc(form.phone)}" style="color:#232838">${esc(form.phone)}</a>`])
      if (form.email) contact.push(['Email', `<a href="mailto:${esc(form.email)}" style="color:#232838">${esc(form.email)}</a>`])
      if (form.city) contact.push(['City / country', esc(form.city)])
      await sendEmail(owner, `New referral from ${r.partner_name}: ${r.firm_name}`, {
        preheader: `${esc(r.partner_name)} has introduced ${esc(r.firm_name)}. Accept or decline within 5 business days.`,
        eyebrow: 'New referral',
        title: esc(r.firm_name),
        intro: [`<b>${esc(r.partner_name)}</b> has registered this firm through their referral link.`],
        details: [['Referred by', esc(r.partner_name)], ['Received', longDate(new Date())], ...contact],
        notices: (r.warnings ?? []).map(esc),
        cta: { label: 'Review referral', url: `${site}/platform/growth/partners` },
        after: ['Please accept or decline it within 5 business days (clause 7.3). The partner is emailed your decision.'],
      })
      await sendEmail(r.partner_email, `We received your referral: ${r.firm_name}`, {
        preheader: `Your referral of ${esc(r.firm_name)} is recorded in your name.`,
        eyebrow: 'Referral received',
        title: `Thank you, ${esc(String(r.partner_name ?? '').split(' ')[0])}`,
        intro: [`We have received your referral of <b>${esc(r.firm_name)}</b> and recorded it in your name.`],
        details: [['Firm', esc(r.firm_name)], ['Recorded on', longDate(new Date())], ['What happens next', 'We confirm in writing within 5 business days whether it is accepted.']],
        signoff: 'John Adeleke<br>Founder &amp; CEO, CloudTech Analytics',
      })
    }
    return json({ status: r.status, firm_name: r.firm_name })
  }

  if (body.action === 'apply') {
    const { data, error } = await g.rpc('portal_apply', { p_form: form, p_ip_hash: ipHash, p_agreement_version: AGREEMENT_VERSION })
    if (error) return json({ status: 'error', message: 'Something went wrong. Please try again.' }, 500)
    const r = data as { status: string; full_name?: string; email?: string; message?: string }
    if (r.status === 'applied') {
      const applicant: [string, string][] = [
        ['Name', esc(r.full_name)],
        ['Email', `<a href="mailto:${esc(r.email)}" style="color:#232838">${esc(r.email)}</a>`],
      ]
      if (form.phone) applicant.push(['Phone', `<a href="tel:${esc(form.phone)}" style="color:#232838">${esc(form.phone)}</a>`])
      if (form.country) applicant.push(['Country', esc(form.country)])
      applicant.push(['Signed', `${longDate(new Date())} · agreement ${AGREEMENT_VERSION}`])
      await sendEmail(owner, `New referral partner application: ${r.full_name}`, {
        preheader: `${esc(r.full_name)} has signed the referral agreement and is waiting for your approval.`,
        eyebrow: 'Referral programme',
        title: 'New partner application',
        intro: [`<b>${esc(r.full_name)}</b> has signed the Referral Partnership Agreement online and is waiting for your approval.`],
        details: applicant,
        cta: { label: 'Review application', url: `${site}/platform/growth/partners` },
        after: ['Approving countersigns the agreement and emails them their sign-up link, referral code and referral link.'],
      })
      await sendEmail(r.email, 'Your Referral Partnership Agreement with The Counsel', {
        preheader: 'Thank you for signing. We will review your application shortly.',
        eyebrow: 'Referral programme',
        title: `Thank you, ${esc(String(r.full_name ?? '').split(' ')[0])}`,
        intro: [`You have signed the Referral Partnership Agreement with CloudTech Analytics (The Counsel). A copy is below for your records.`],
        details: [['Signed on', longDate(new Date())], ['Agreement', AGREEMENT_VERSION], ['Status', 'Waiting for our approval']],
        cta: { label: 'Read the agreement (PDF)', url: `${site}/partner-docs/Referral-Partnership-Agreement.pdf` },
        after: ['Once we approve your application, we will email you your personal sign-up link and referral code to share with law firms. Every firm that signs up with them is recorded in your name automatically.'],
        signoff: 'John Adeleke<br>Founder &amp; CEO, CloudTech Analytics',
      })
    }
    return json({ status: r.status, message: r.message })
  }

  return json({ error: 'Unknown action' }, 400)
})
