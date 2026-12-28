import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Mail } from 'lucide-react'
import { useSeo, useNoIndexWhenActive } from '@/shared/hooks/use-seo'
import { SiteHeader } from '@/features/landing/components/site-header'
import { SiteFooter } from '@/features/landing/components/site-footer'
import { PUBLIC_PLANS, money, pricesFor, useVisitorRegion } from '@/features/landing/lib/pricing-data'
import { COUNTRY_NAMES } from '@/shared/lib/country-currency'
import { priceListForCountry } from '@/shared/lib/price-list'
import { BILLING_CYCLES, CYCLE_LABEL } from '@/shared/lib/billing-cycle'
import { invokeEdgeFunction } from '@/shared/lib/edge-function'
import { errorMessage } from '@/shared/lib/errors'
import { cn } from '@/shared/lib/utils'
import type { BillingCycle } from '@/shared/types/database.types'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'

const PLANS = PUBLIC_PLANS.filter((p) => p.prices)
const COUNTRIES = COUNTRY_NAMES.filter((c) => c !== 'Other')
const PERIOD: Record<BillingCycle, string> = { monthly: 'a month', quarterly: 'every 3 months', semiannual: 'every 6 months', yearly: 'a year' }

/** /subscribe: firms outside Nigeria ask to subscribe; we reply with an invoice (0254). */
export function SubscribePage() {
  useSeo({
    title: 'Request a subscription | The Counsel',
    description: 'Subscribe your law firm to The Counsel. Tell us your plan and we email your invoice and payment instructions.',
    canonicalPath: '/subscribe',
  })
  useNoIndexWhenActive(true)
  const [params] = useSearchParams()
  const region = useVisitorRegion()

  const [fullName, setFullName] = useState('')
  const [firmName, setFirmName] = useState('')
  const [email, setEmail] = useState('')
  const [country, setCountry] = useState('')
  const [plan, setPlan] = useState(() => (PLANS.some((p) => p.key === params.get('plan')) ? params.get('plan')! : 'professional'))
  const [cycle, setCycle] = useState<BillingCycle>(() => {
    const c = params.get('cycle') as BillingCycle | null
    return c && BILLING_CYCLES.includes(c) ? c : 'monthly'
  })
  const [website, setWebsite] = useState('') // honeypot
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  // Pre-fill the country from where the visitor is, once known.
  useEffect(() => {
    if (!country && region.country && region.country !== 'Nigeria') setCountry(region.country)
  }, [region.country, country])

  const isNigeria = country === 'Nigeria'
  const list = priceListForCountry(country || region.country)
  const selected = PLANS.find((p) => p.key === plan)
  const price = useMemo(() => (selected ? pricesFor(selected, 'USD', list)?.[cycle] : null), [selected, list, cycle])
  const valid = fullName.trim().length >= 2 && firmName.trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && !!country && !isNigeria

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    try {
      const r = await invokeEdgeFunction<{ requestNo: string | null }>('subscription-request', {
        action: 'submit', fullName, firmName, email, country, plan, billingCycle: cycle, website,
      })
      setDone(r?.requestNo ?? 'received')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(errorMessage(err, 'Could not send your request. Please try again.') ?? null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 pb-20 pt-14 sm:px-6 sm:pt-20">
        {done ? (
          <section className="rounded-2xl border border-border bg-card p-6 text-center shadow-card sm:p-10">
            <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
            <h1 className="mt-4 font-display text-2xl font-semibold sm:text-3xl">Request received</h1>
            {done !== 'received' && <p className="mt-2 text-sm font-medium text-primary">Reference {done}</p>}
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
              Thank you. We will email your invoice and payment instructions to <strong className="text-foreground">{email.trim()}</strong>{' '}
              within one business day. Your plan is switched on as soon as we confirm the payment.
            </p>
            <div className="mx-auto mt-6 max-w-md rounded-xl border border-primary/30 bg-primary/5 p-4 text-left text-sm leading-relaxed">
              <p className="font-semibold">Start now, pay when the invoice comes</p>
              <p className="mt-1 text-muted-foreground">
                Create your firm’s workspace with the same email address and use The Counsel free for 30 days. Your paid period starts
                after the trial, so you don’t lose any days.
              </p>
            </div>
            <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
              <Button asChild><Link to="/auth/register">Create your workspace</Link></Button>
              <Button asChild variant="outline"><Link to="/">Back to the homepage</Link></Button>
            </div>
          </section>
        ) : (
          <>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Subscribe</p>
            <h1 className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-4xl">Request a subscription</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Tell us about your firm and the plan you want. We email you an invoice with payment instructions, and switch your plan on as
              soon as the payment is confirmed.
            </p>

            <form onSubmit={submit} className="mt-8 space-y-6 rounded-2xl border border-border bg-card p-5 shadow-card sm:p-8" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sr-name">Full name</Label>
                  <Input id="sr-name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sr-firm">Law firm</Label>
                  <Input id="sr-firm" autoComplete="organization" value={firmName} onChange={(e) => setFirmName(e.target.value)} maxLength={160} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sr-email">Work email</Label>
                  <Input id="sr-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sr-country">Country</Label>
                  <Select value={country} onValueChange={setCountry}>
                    <SelectTrigger id="sr-country"><SelectValue placeholder="Select country" /></SelectTrigger>
                    <SelectContent>
                      {COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Hidden from people; bots fill it in. */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>Website <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
              </div>

              {isNigeria ? (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm leading-relaxed">
                  <p className="font-semibold">Firms in Nigeria subscribe online in naira</p>
                  <p className="mt-1 text-muted-foreground">
                    Start your free trial, then subscribe by card or bank transfer from Firm Settings. No invoice needed.
                  </p>
                  <Button asChild size="sm" className="mt-3"><Link to="/auth/register">Start your free trial</Link></Button>
                </div>
              ) : (
                <>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Plan</legend>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {PLANS.map((p) => {
                        const monthly = pricesFor(p, 'USD', list)?.monthly
                        return (
                          <label
                            key={p.key}
                            className={cn(
                              'flex cursor-pointer flex-col rounded-xl border p-3 transition-colors',
                              plan === p.key ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:border-primary/50',
                            )}
                          >
                            <input type="radio" name="plan" value={p.key} checked={plan === p.key} onChange={() => setPlan(p.key)} className="sr-only" />
                            <span className="font-display font-semibold">{p.name}</span>
                            <span className="text-xs text-muted-foreground">{p.users}</span>
                            {monthly != null && <span className="mt-1 text-sm font-medium">{money(monthly, 'USD')}/month</span>}
                          </label>
                        )
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Billing</legend>
                    <div className="flex flex-wrap gap-2">
                      {BILLING_CYCLES.map((c) => (
                        <label
                          key={c}
                          className={cn(
                            'cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition-colors',
                            cycle === c ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground',
                          )}
                        >
                          <input type="radio" name="cycle" value={c} checked={cycle === c} onChange={() => setCycle(c)} className="sr-only" />
                          {CYCLE_LABEL[c]}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  {selected && price != null && (
                    <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-muted/50 px-4 py-3">
                      <span className="text-sm text-muted-foreground">
                        {selected.name}, {CYCLE_LABEL[cycle].toLowerCase()}
                        {list === 'africa' && country ? ` · regional price for ${country}` : ''}
                      </span>
                      <span className="font-display text-lg font-semibold">
                        {money(price, 'USD')} <span className="text-sm font-normal text-muted-foreground">{PERIOD[cycle]}</span>
                      </span>
                    </div>
                  )}
                </>
              )}

              {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

              {!isNigeria && (
                <div className="space-y-3">
                  <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!valid}>
                    <Mail className="h-4 w-4" /> Request subscription
                  </Button>
                  <p className="text-center text-xs leading-relaxed text-muted-foreground">
                    Nothing is charged now. Prices are in US dollars, per firm, not per user. Want to try it first?{' '}
                    <Link to="/auth/register" className="font-medium text-primary hover:underline">Start a free 30-day trial</Link>.
                  </p>
                </div>
              )}
            </form>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}
