import * as React from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, Link2Off, Loader2 } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { TurnstileWidget } from '@/shared/components/turnstile-widget'
import { env } from '@/shared/config/env'
import { PortalShell } from './portal-shell'
import { portalCall, type ReferResult } from './portal-client'

const blank = { firm_name: '', city: '', contact_name: '', contact_role: '', phone: '', email: '', staff: '', relationship: '', conflict: '', notes: '', consent: false, not_own_firm: false, website: '' }

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** /refer/:code — a referral partner registers a firm from their phone. */
export function ReferPage() {
  const { code = '' } = useParams()
  const [partner, setPartner] = React.useState<{ ok: boolean; first_name?: string } | null>(null)
  const [f, setF] = React.useState(blank)
  const [token, setToken] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const [done, setDone] = React.useState<ReferResult | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)

  React.useEffect(() => {
    portalCall<{ ok: boolean; first_name?: string }>({ action: 'lookup', code })
      .then(setPartner)
      .catch(() => setPartner({ ok: false }))
  }, [code])

  const set = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => setF((x) => ({ ...x, [k]: v }))
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (!f.firm_name.trim()) return setErr('Enter the firm’s name.')
    if (!f.contact_name.trim() && !f.phone.trim() && !f.email.trim()) return setErr('Give us at least one way to reach the firm: a contact name, phone or email.')
    if (!f.consent || !f.not_own_firm) return setErr('Please tick both confirmations.')
    if (env.isTurnstileConfigured && !token) return setErr('Please complete the security check.')
    setBusy(true)
    try {
      const r = await portalCall<ReferResult>({ action: 'refer', code, form: f, token })
      if (r.status === 'registered' || r.status === 'registered_known' || r.status === 'already_registered') {
        setDone(r)
      } else if (r.status === 'invalid_link') {
        setPartner({ ok: false })
      } else if (r.status === 'rate_limited') {
        setErr('You have sent a lot of referrals in a short time. Please try again later.')
      } else {
        setErr(r.message ?? 'Something went wrong. Please try again.')
      }
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
      setToken(null)
      setWidgetKey((k) => k + 1) // Turnstile tokens are single-use
    }
  }

  if (!partner) {
    return (
      <PortalShell kicker="Partner programme" title="Refer a law firm">
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Opening your referral form…</div>
      </PortalShell>
    )
  }

  if (!partner.ok) {
    return (
      <PortalShell kicker="Partner programme" title="This link isn’t active">
        <Card className="flex gap-3 p-5 text-sm">
          <Link2Off className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <p>This referral link has been switched off or doesn’t exist. If you are a referral partner of The Counsel, ask us for your current link.</p>
        </Card>
      </PortalShell>
    )
  }

  if (done) {
    const already = done.status === 'already_registered'
    return (
      <PortalShell kicker="Partner programme" title={already ? 'Already registered' : 'Referral received'}>
        <Card className="space-y-3 p-6">
          <CheckCircle2 className={already ? 'h-8 w-8 text-muted-foreground' : 'h-8 w-8 text-success'} />
          {already ? (
            <p className="text-sm">This firm has already been registered with us, so it can’t be registered again. Thank you all the same.</p>
          ) : (
            <>
              <p className="text-sm">
                Thank you, {partner.first_name}. We’ve recorded <b>{done.firm_name}</b> against your name with today’s date and time.
                We’ll confirm in writing within five business days whether it is accepted.
              </p>
              {done.status === 'registered_known' && (
                <p className="text-xs text-muted-foreground">We already have a record of this firm, so we’ll check whether it qualifies under the agreement (clause 7.4) and let you know.</p>
              )}
            </>
          )}
          <Button onClick={() => { setDone(null); setF(blank) }}>Refer another firm</Button>
        </Card>
      </PortalShell>
    )
  }

  return (
    <PortalShell kicker="Partner programme" title="Refer a law firm">
      <p className="mb-6 text-sm text-muted-foreground">
        Hi {partner.first_name}. Tell us about the firm you’re introducing. It’s recorded against your name the moment you send it.
      </p>
      <form onSubmit={submit} className="space-y-6">
        <Card className="space-y-4 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">The firm</p>
          <Row label="Law firm name *"><Input value={f.firm_name} onChange={(e) => set('firm_name', e.target.value)} autoComplete="organization" /></Row>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Row label="City / country"><Input value={f.city} onChange={(e) => set('city', e.target.value)} /></Row>
            <Row label="Approx. number of staff"><Input inputMode="numeric" value={f.staff} onChange={(e) => set('staff', e.target.value)} /></Row>
            <Row label="Contact person"><Input value={f.contact_name} onChange={(e) => set('contact_name', e.target.value)} /></Row>
            <Row label="Their role"><Input value={f.contact_role} onChange={(e) => set('contact_role', e.target.value)} placeholder="e.g. Managing Partner" /></Row>
            <Row label="Phone"><Input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Row>
            <Row label="Email"><Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Row>
          </div>
          <Row label="How do you know the firm?"><Input value={f.relationship} onChange={(e) => set('relationship', e.target.value)} /></Row>
          <Row label="Anything we should know?" hint="e.g. the best time to call, what they use today"><Textarea rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Row>
        </Card>

        <Card className="space-y-3 p-5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Your confirmation</p>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} />
            <span>The firm has agreed to be contacted by The Counsel.</span>
          </label>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={f.not_own_firm} onChange={(e) => set('not_own_firm', e.target.checked)} />
            <span>I am not a partner, owner or employee of this firm, and it is not controlled by a member of my immediate family.</span>
          </label>
          <Row label="Conflict of interest (if any)"><Input value={f.conflict} onChange={(e) => set('conflict', e.target.value)} /></Row>
          {/* Honeypot: hidden from people, filled by bots. */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website', e.target.value)} className="hidden" aria-hidden />
        </Card>

        {env.isTurnstileConfigured && <TurnstileWidget key={widgetKey} onToken={setToken} />}
        {err && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Send referral</Button>
        <p className="text-center text-xs text-muted-foreground">Under the Referral Partnership Agreement. We use these details only to contact the firm about The Counsel.</p>
      </form>
    </PortalShell>
  )
}
