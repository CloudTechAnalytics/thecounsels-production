import * as React from 'react'
import { CheckCircle2, FileText } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { TurnstileWidget } from '@/shared/components/turnstile-widget'
import { env } from '@/shared/config/env'
import { COUNTRY_NAMES } from '@/shared/lib/country-currency'
import { PortalShell } from './portal-shell'
import { AGREEMENT_PDF, portalCall, type ApplyResult } from './portal-client'

const TERMS: [string, string][] = [
  ['What you do', 'Introduce law firms and lawyers who could use The Counsel. We handle demos, sign-up, onboarding and support.'],
  ['What you earn', '20% of the subscription fees each firm you introduce actually pays in its first 12 months, then 12% of everything it pays after that, for as long as the firm keeps paying and our agreement is in force. Paid monthly with a statement.'],
  ['For example', 'A firm on the Professional plan pays $249 a month (₦50,000 a month in Nigeria). You earn $49.80 (₦10,000) a month in its first year, then $29.88 (₦6,000) a month for every year after that. On Basic ($79 or ₦15,000) it is $15.80 (₦3,000) then $9.48 (₦1,800); on Business ($499 or ₦100,000) it is $99.80 (₦20,000) then $59.88 (₦12,000). You are paid in the currency the firm pays in.'],
  ['When a referral counts', 'The firm signs up with your personal sign-up link or referral code, or you register it through your personal link first, before we are already talking to them, we accept it in writing within 5 business days, and the firm starts paying within 6 months.'],
  ['What is excluded', 'Free trials, months the firm does not pay (nothing is owed for those months, and they still count towards its first 12), taxes, refunds (commission on a refunded payment is taken back), your own or your family’s firm.'],
  ['Your obligations', 'Describe The Counsel accurately, make no promises or discounts on our behalf, keep our information confidential, and only share a firm’s details with its permission.'],
  ['Duration', '12 months, renewable. Either side can end it with 30 days’ notice. Commission already earned is still paid, and you keep earning 20% for the rest of each firm’s first year; the ongoing 12% stops when the agreement ends.'],
]

const blank = { full_name: '', email: '', phone: '', country: '', address: '', bank_name: '', account_name: '', account_number: '', signed_name: '', agree: false, website: '' }

function Row({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`space-y-1.5 ${className ?? ''}`}>
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** /partners/join — read and sign the Referral Partnership Agreement online. */
export function PartnerJoinPage() {
  const [f, setF] = React.useState(blank)
  const [token, setToken] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const [done, setDone] = React.useState<ApplyResult | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)
  const set = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => setF((x) => ({ ...x, [k]: v }))
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
  const signatureMatches = f.signed_name.trim() !== '' && norm(f.signed_name) === norm(f.full_name)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (!f.full_name.trim() || !f.email.trim() || !f.phone.trim()) return setErr('Enter your full name, email and phone number.')
    if (!f.agree) return setErr('Tick the box to accept the agreement.')
    if (!signatureMatches) return setErr('To sign, type your full name exactly as you entered it above.')
    if (env.isTurnstileConfigured && !token) return setErr('Please complete the security check.')
    setBusy(true)
    try {
      const r = await portalCall<ApplyResult>({ action: 'apply', form: f, token })
      if (r.status === 'applied' || r.status === 'exists') setDone(r)
      else if (r.status === 'rate_limited') setErr('Too many attempts. Please try again in an hour.')
      else setErr(r.message ?? 'Something went wrong. Please try again.')
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
      setToken(null)
      setWidgetKey((k) => k + 1)
    }
  }

  if (done) {
    return (
      <PortalShell kicker="Partner programme" title={done.status === 'exists' ? 'You’ve already applied' : 'Agreement signed'}>
        <Card className="space-y-3 p-6 text-sm">
          <CheckCircle2 className="h-8 w-8 text-success" />
          {done.status === 'exists' ? (
            <p>We already have an application or partnership under this email address. We’ll be in touch, or reply to any email from us if you need your referral link again.</p>
          ) : (
            <>
              <p>Thank you. You’ve signed the Referral Partnership Agreement, and a copy is on its way to your email.</p>
              <p>We’ll review it and, once approved, email you your personal referral link. Every firm you send through it is recorded against your name.</p>
            </>
          )}
        </Card>
      </PortalShell>
    )
  }

  return (
    <PortalShell kicker="Partner programme" title="Become a referral partner">
      <p className="text-sm text-muted-foreground">
        Earn commission by introducing law firms to The Counsel, the practice management platform by CloudTech Analytics. Read the key terms, then sign below. It takes about three minutes.
      </p>

      <Card className="mt-6 overflow-hidden">
        <div className="border-b bg-muted/40 px-5 py-3"><p className="font-semibold">The key terms</p></div>
        <dl className="divide-y text-sm">
          {TERMS.map(([k, v]) => (
            <div key={k} className="grid gap-1 px-5 py-3 sm:grid-cols-[170px_1fr] sm:gap-4">
              <dt className="font-medium">{k}</dt>
              <dd className="text-muted-foreground">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="border-t px-5 py-3">
          <a href={AGREEMENT_PDF} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
            <FileText className="h-4 w-4" /> Read the full Referral Partnership Agreement (PDF)
          </a>
        </div>
      </Card>

      <form onSubmit={submit} className="mt-6 space-y-6">
        <Card className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary sm:col-span-2">Your details</p>
          <Row label="Full name *" className="sm:col-span-2"><Input value={f.full_name} onChange={(e) => set('full_name', e.target.value)} autoComplete="name" /></Row>
          <Row label="Email *"><Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" /></Row>
          <Row label="Phone / WhatsApp *"><Input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" /></Row>
          <Row label="Country">
            <Select value={f.country || undefined} onValueChange={(v) => set('country', v)}>
              <SelectTrigger><SelectValue placeholder="Select country" /></SelectTrigger>
              <SelectContent className="max-h-72">{COUNTRY_NAMES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </Row>
          <Row label="Address"><Input value={f.address} onChange={(e) => set('address', e.target.value)} autoComplete="street-address" /></Row>
        </Card>

        <Card className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">Where to pay your commission</p>
            <p className="mt-1 text-xs text-muted-foreground">You can also send these later.</p>
          </div>
          <Row label="Bank"><Input value={f.bank_name} onChange={(e) => set('bank_name', e.target.value)} /></Row>
          <Row label="Account number"><Input inputMode="numeric" value={f.account_number} onChange={(e) => set('account_number', e.target.value)} /></Row>
          <Row label="Account name" className="sm:col-span-2"><Input value={f.account_name} onChange={(e) => set('account_name', e.target.value)} /></Row>
        </Card>

        <Card className="space-y-4 border-primary/40 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Sign the agreement</p>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={f.agree} onChange={(e) => set('agree', e.target.checked)} />
            <span>
              I have read the <a href={AGREEMENT_PDF} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">Referral Partnership Agreement</a> and agree to be bound by it.
              I understand that typing my name below is my electronic signature.
            </span>
          </label>
          <Row label="Type your full name to sign *" hint={f.signed_name && !signatureMatches ? 'This must match your full name above.' : undefined}>
            <Input value={f.signed_name} onChange={(e) => set('signed_name', e.target.value)} className="font-display text-lg italic" autoComplete="off" />
          </Row>
          <p className="text-xs text-muted-foreground">Date: {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. The agreement takes effect when CloudTech Analytics approves it.</p>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website', e.target.value)} className="hidden" aria-hidden />
        </Card>

        {env.isTurnstileConfigured && <TurnstileWidget key={widgetKey} onToken={setToken} />}
        {err && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Sign and apply</Button>
      </form>
    </PortalShell>
  )
}
