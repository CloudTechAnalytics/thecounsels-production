// Emails a referral partner (0232). Platform owner/administrator only (JWT verified).
//
//   referral_decision { referral_id } → "accepted" / "declined (reason)" — the
//                                        written acknowledgement of clause 7.3
//   partner_welcome   { partner_id }  → approval + their personal referral link
//   partner_link      { partner_id }  → resend the link (e.g. after a reset)
//   partner_rejected  { partner_id, reason_key } → polite "not approved" email (0247)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'
import { brandEmail, type BrandEmail } from '../_shared/brand-email.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const auth = req.headers.get('Authorization')
  if (!auth) return json({ error: 'Missing authorization' }, 401)

  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: u } = await caller.auth.getUser()
  if (!u.user) return json({ error: 'Not authenticated' }, 401)
  const g = caller.schema('growth')
  const { data: ok } = await g.rpc('can_admin')
  if (!ok) return json({ error: 'Platform owner or administrator only' }, 403)

  let body: { event?: string; referral_id?: string; partner_id?: string; reason_key?: string } = {}
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }

  const site = (Deno.env.get('SITE_URL') ?? 'https://www.thecounsels.org').replace(/\/$/, '')
  let to: string | null = null
  let subject = ''
  let email: BrandEmail | null = null
  const SIGNOFF = 'John Adeleke<br>Founder &amp; CEO, CloudTech Analytics'

  if (body.event === 'referral_decision' && body.referral_id) {
    const { data: r } = await g
      .from('referrals')
      .select('status, decline_reason, registered_at, acknowledged_at, partner:partners(full_name, email, conversion_window_months, commission_rate, commission_months, ongoing_rate, portal_token), lead:leads(firm:firms(name))')
      .eq('id', body.referral_id)
      .maybeSingle()
    if (!r) return json({ error: 'Referral not found' }, 404)
    const p = r.partner as unknown as { full_name: string; email: string | null; conversion_window_months: number; commission_rate: number; commission_months: number; ongoing_rate: number; portal_token: string } | null
    const page = p?.portal_token ? `${site}/partner/${p.portal_token}` : null
    const firm = (r.lead as unknown as { firm: { name: string } | null } | null)?.firm?.name ?? 'the firm'
    if (r.status !== 'accepted' && r.status !== 'declined') return json({ ok: true, skipped: 'not decided yet' })
    to = p?.email ?? null
    const first = esc((p?.full_name ?? '').split(' ')[0])
    const sent = new Date(r.registered_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    if (r.status === 'accepted') {
      subject = `Referral accepted: ${firm}`
      const later = Number(p?.ongoing_rate ?? 0)
      email = {
        preheader: `Your referral of ${esc(firm)} has been accepted and recorded in your name.`,
        eyebrow: 'Referral accepted',
        title: esc(firm),
        intro: [`Dear ${first},`, `Your referral of <b>${esc(firm)}</b> has been <b>accepted</b> and recorded against your name. Thank you for the introduction.`],
        details: [
          ['Registered on', sent],
          ['First year', `${Number(p?.commission_rate ?? 20)}% of what the firm pays in its first ${p?.commission_months ?? 12} months`],
          ...(later > 0 ? [['After that', `${later}% for as long as the firm keeps paying, while our agreement is in force`] as [string, string]] : []),
          ['Must start paying within', `${p?.conversion_window_months ?? 6} months`],
        ],
        cta: page ? { label: 'See your referrals and earnings', url: page } : undefined,
        after: ['You will receive a statement each month once the firm starts paying.'],
        signoff: SIGNOFF,
      }
    } else {
      subject = `Referral not accepted: ${firm}`
      email = {
        preheader: `An update on your referral of ${esc(firm)}.`,
        eyebrow: 'Referral update',
        title: esc(firm),
        intro: [`Dear ${first},`, `Thank you for your referral of <b>${esc(firm)}</b>, registered on ${sent}. We are unable to accept it.`],
        details: r.decline_reason ? [['Reason', esc(r.decline_reason)]] : undefined,
        cta: page ? { label: 'See your referrals', url: page } : undefined,
        after: ['Please keep the introductions coming.'],
        signoff: SIGNOFF,
      }
    }
  } else if ((body.event === 'partner_welcome' || body.event === 'partner_link') && body.partner_id) {
    const { data: p } = await g.from('partners').select('full_name, email, link_code, signup_code, portal_token, link_active, status, commission_rate, commission_months, ongoing_rate').eq('id', body.partner_id).maybeSingle()
    if (!p) return json({ error: 'Partner not found' }, 404)
    if (p.status !== 'active' || !p.link_active) return json({ error: 'The partner and their link must be active' }, 400)
    to = p.email
    const link = `${site}/refer/${p.link_code}`
    const signup = `${site}/join/${p.signup_code}`
    const page = `${site}/partner/${p.portal_token}`
    const first = esc(p.full_name.split(' ')[0])
    subject = body.event === 'partner_welcome' ? 'Welcome to The Counsel referral programme' : 'Your referral links for The Counsel'
    const later = Number(p.ongoing_rate ?? 0)
    email = {
      preheader: 'Your sign-up link and referral code for law firms are inside.',
      eyebrow: body.event === 'partner_welcome' ? 'Welcome to the referral programme' : 'Your referral links',
      title: body.event === 'partner_welcome' ? `Welcome aboard, ${first}` : `Here are your links, ${first}`,
      intro: [
        body.event === 'partner_welcome'
          ? 'Your Referral Partnership Agreement with CloudTech Analytics has been approved and countersigned.'
          : 'Here are your personal sign-up link and referral code.',
        'Send your sign-up link to a law firm, or give them your code to enter when they set up their account. When the firm signs up, it is recorded as your referral automatically.',
      ],
      highlight: { label: 'Your referral code', value: esc(p.signup_code), note: `Sign-up link: <a href="${signup}" style="color:#B38A3E">${signup}</a>` },
      cta: { label: 'Open your sign-up link', url: signup },
      details: [
        ['You earn', `${Number(p.commission_rate)}% of what each firm pays in its first ${p.commission_months} months${later > 0 ? `, then ${later}% for as long as it keeps paying` : ''}`],
        ['Your earnings page', `<a href="${page}" style="color:#B38A3E">See your referrals, earnings and payments</a> (private to you)`],
        ['Tell us about a firm first', `<a href="${link}" style="color:#B38A3E">Your referral form</a> (keep this link to yourself: anyone using it registers referrals in your name)`],
        ['Agreement', `<a href="${site}/partner-docs/Referral-Partnership-Agreement.pdf" style="color:#B38A3E">Referral Partnership Agreement (PDF)</a>`],
      ],
      signoff: SIGNOFF,
    }
  } else if (body.event === 'partner_rejected' && body.partner_id) {
    const { data: p } = await g.from('partners').select('full_name, email, status').eq('id', body.partner_id).maybeSingle()
    if (!p) return json({ error: 'Partner not found' }, 404)
    if (p.status !== 'rejected') return json({ error: 'The application has not been rejected' }, 400)
    to = p.email
    const first = esc(p.full_name.split(' ')[0])
    // Polite, short reasons only; the owner's own notes are never sent.
    const why: Record<string, string> = {
      incomplete: 'we couldn’t verify some of the details in your application. You are welcome to apply again with complete details.',
      unreachable: 'we weren’t able to reach you on the email address or phone number you gave. You are welcome to apply again.',
      duplicate: 'you already have an application or a partnership with us, so we have kept that one.',
      conflict: 'the agreement doesn’t allow a partnership where there is a conflict of interest.',
      competitor: 'we are unable to partner with people who work with competing software providers.',
      not_fit: 'we are not adding new partners in your area at the moment.',
    }
    subject = 'Your referral programme application'
    email = {
      preheader: 'An update on your application to The Counsel referral programme.',
      eyebrow: 'Referral programme',
      title: 'Your application',
      intro: [
        `Dear ${first},`,
        `Thank you for applying to become a referral partner of The Counsel. After reviewing your application, we are unable to approve it${why[body.reason_key ?? ''] ? `, as ${why[body.reason_key ?? '']}` : ' at this time.'}`,
        'Thank you for your interest in The Counsel.',
      ],
      signoff: SIGNOFF,
    }
  } else {
    return json({ error: 'Unknown event' }, 400)
  }

  if (!to || !email) return json({ ok: true, skipped: 'partner has no email' })
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) return json({ ok: true, skipped: 'email not configured' })
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('RESEND_FROM_EMAIL') ?? 'The Counsel <notifications@thecounsels.org>',
      to: [to],
      reply_to: Deno.env.get('PARTNER_NOTIFY_EMAIL') ?? 'cloudtechanalytics.consultant@gmail.com',
      subject,
      html: brandEmail(email!, site),
    }),
  })
  if (!res.ok) return json({ ok: false, error: `Email failed (${res.status})` })
  return json({ ok: true, to })
})
