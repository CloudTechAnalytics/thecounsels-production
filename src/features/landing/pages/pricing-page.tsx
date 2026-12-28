import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { CheckCircle2, ChevronDown, Globe2, Users, HardDrive } from 'lucide-react'
import { useSeo } from '@/shared/hooks/use-seo'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/components/ui/button'
import {
  BILLING_CYCLES,
  CYCLE_LABEL,
  CYCLE_MONTHS,
  CYCLE_SUFFIX,
  cycleDiscountPercent,
  monthlyEquivalent,
} from '@/shared/lib/billing-cycle'
import type { BillingCycle, Plan } from '@/shared/types/database.types'
import { SiteHeader } from '@/features/landing/components/site-header'
import { SiteFooter } from '@/features/landing/components/site-footer'
import { SeoCtaBand } from '@/features/landing/components/seo-cta-band'
import { PUBLIC_PLANS, money, pricesFor, useVisitorRegion, type PriceCurrency } from '@/features/landing/lib/pricing-data'
import { COUNTRY_NAMES } from '@/shared/lib/country-currency'
import { priceListForCountry } from '@/shared/lib/price-list'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { MaskWords, Rise } from '@/features/landing/components/motion-kit'

const CONTACT_EMAIL = 'cloudtechanalytics.consultant@gmail.com'
const INTENDED_PLAN_KEY = 'counsel.intended_plan'

const INCLUDED = [
  'Free 30-day trial, no card required',
  'Matters, clients, hearings and calendar',
  'Document storage, encrypted',
  'Time tracking, invoices and payments',
  'Row-level firm data isolation',
  'Full audit trail on every action',
  'Onboarding help to bring in your records',
  'Upgrade, downgrade or cancel any time',
]

const FAQS = [
  {
    q: 'Is there really a free trial?',
    a: 'Yes. Every firm gets 30 days free with no card required. You create your firm, invite your team and use the system properly before deciding.',
  },
  {
    q: 'How do I pay?',
    a: 'Firms billed in US dollars choose “Request subscription”: we email an invoice with payment instructions, and your plan is switched on as soon as the payment is confirmed. You can start the free trial straight away while it is on its way. Firms in Nigeria subscribe online in naira, by card or bank transfer, from Firm Settings.',
  },
  {
    q: 'What does paying quarterly or yearly save?',
    a: 'Longer billing cycles cost less per month. Use the toggle above to see the exact saving on each plan.',
  },
  {
    q: 'Can we change plans later?',
    a: 'Yes. Upgrades apply immediately; downgrades take effect on your next billing date.',
  },
  {
    q: 'What currency do you bill in?',
    a: 'Prices are in US dollars, with lower regional prices in some countries. Firms in Nigeria pay in naira (₦). The plans show the prices for your country automatically; choose another country above the plans to see its prices.',
  },
  {
    q: 'What if we outgrow 25 users?',
    a: 'Choose Enterprise. We set the number of users, storage and integrations around your firm and quote you directly.',
  },
]

export function PricingPage() {
  useSeo({
    title: 'Pricing | The Counsel: Legal Practice Management Software',
    description:
      'One price for your whole firm, not per user. Plans from $79 a month, a free 30-day trial, and savings on quarterly, six-monthly and yearly billing.',
    canonicalPath: '/pricing',
  })
  const [cycle, setCycle] = useState<BillingCycle>('monthly')
  // Prerendered with standard US dollar prices; once the visitor's country is
  // known it picks their price list (naira in Nigeria, regional dollars in
  // most of Africa, standard dollars elsewhere). They can pick another country.
  const region = useVisitorRegion()
  const [country, setCountry] = useState<string | null>(null)
  useEffect(() => {
    if (region.country) setCountry((c) => c ?? region.country)
  }, [region.country])
  const currency: PriceCurrency = country === 'Nigeria' ? 'NGN' : 'USD'
  const list = currency === 'USD' ? priceListForCountry(country) : 'standard'

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main>
        <section className="mx-auto max-w-3xl px-6 pb-10 pt-20 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Pricing</p>
          <MaskWords as="h1" play text="One price for your whole firm" className="mt-3 font-display text-[2.1rem] font-semibold sm:text-5xl lg:text-6xl leading-[1.08]" />
          <Rise as="p" delay={0.35} className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            No per-lawyer surprises. Pick the plan that fits your headcount, try it free for 30 days, and
            change it whenever your firm changes.
          </Rise>
        </section>

        <section className="mx-auto w-full max-w-[100rem] px-4 pb-8 sm:px-6 lg:px-10">
          {/* Where the firm is, and how often it pays */}
          <div className="mb-8 flex flex-col items-center justify-between gap-4 border-y border-border py-4 lg:flex-row">
            <div className="flex w-full items-center gap-3 sm:w-auto">
              <Globe2 className="h-4 w-4 shrink-0 text-primary" />
              <label htmlFor="price-country" className="shrink-0 text-sm text-muted-foreground">Showing prices for</label>
              <Select value={country ?? ''} onValueChange={setCountry}>
                <SelectTrigger id="price-country" className="h-9 w-full rounded-full sm:w-60">
                  <SelectValue placeholder="Choose your country" />
                </SelectTrigger>
                <SelectContent>
                  {COUNTRY_NAMES.filter((c) => c !== 'Other').map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div role="radiogroup" aria-label="Billing cycle" className="grid w-full grid-cols-4 gap-1 rounded-full border border-border bg-card p-1 sm:inline-flex sm:w-auto">
              {BILLING_CYCLES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={cycle === c}
                  onClick={() => setCycle(c)}
                  className={cn(
                    'whitespace-nowrap rounded-full px-2 py-2 text-xs font-medium transition-colors sm:px-4 sm:text-sm',
                    cycle === c ? 'bg-primary text-primary-foreground shadow-gold' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {CYCLE_LABEL[c]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {PUBLIC_PLANS.map((p) => {
              const prices = pricesFor(p, currency, list)
              const priceRow = prices
                ? ({
                    price_monthly: prices.monthly,
                    price_quarterly: prices.quarterly,
                    price_semiannual: prices.semiannual,
                    price_yearly: prices.yearly,
                  } as unknown as Plan)
                : null
              const total = prices?.[cycle]
              const perMonth = priceRow ? monthlyEquivalent(cycle, priceRow) : null
              const save = priceRow ? cycleDiscountPercent(cycle, priceRow) : null
              const [first, ...rest] = p.features
              const inherits = first?.startsWith('Everything in') ? first : null
              const features = inherits ? rest : p.features
              const rememberPlan = () => {
                try {
                  localStorage.setItem(INTENDED_PLAN_KEY, p.key)
                } catch {
                  /* storage unavailable: wizard just defaults to trial */
                }
              }
              return (
                <motion.div
                  key={p.key}
                  whileHover={{ y: -4 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                  className={cn(
                    'flex flex-col rounded-xl border bg-card p-6 shadow-card',
                    p.highlight ? 'border-primary shadow-gold' : 'border-border',
                  )}
                >
                  <div className="flex min-h-6 flex-wrap justify-end gap-1.5">
                    {p.highlight && (
                      <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary-foreground">Recommended</span>
                    )}
                    {save != null && (
                      <span className="rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary">Save {save}%</span>
                    )}
                  </div>
                  <MaskWords as="h2" text={p.name} className="mt-1 font-display text-2xl font-semibold" />
                  <p className="mt-1 min-h-[2.75rem] text-sm text-muted-foreground">{p.tagline}</p>

                  <div className="mt-4 min-h-[4.5rem]">
                    {perMonth != null && total != null ? (
                      <>
                        <p>
                          <span className="font-display text-3xl font-semibold">{money(perMonth, currency)}</span>
                          <span className="text-sm text-muted-foreground"> /month</span>
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {cycle === 'monthly' ? 'Billed monthly' : `${money(total, currency)}${CYCLE_SUFFIX[cycle]}, billed every ${CYCLE_MONTHS[cycle]} months`}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-display text-3xl font-semibold">Custom</p>
                        <p className="mt-1 text-sm text-muted-foreground">Priced around your firm</p>
                      </>
                    )}
                  </div>

                  {/* Buttons near the top, so they are visible without scrolling */}
                  <div className="mt-5 flex flex-col gap-2">
                    {!p.prices ? (
                      <Button asChild variant={p.highlight ? 'default' : 'outline'}>
                        <a href={`mailto:${CONTACT_EMAIL}?subject=The Counsel — Enterprise plan`}>Contact sales</a>
                      </Button>
                    ) : currency === 'NGN' ? (
                      <Button asChild variant={p.highlight ? 'default' : 'outline'}>
                        <Link to="/auth/register" onClick={rememberPlan}>Start free trial</Link>
                      </Button>
                    ) : (
                      <>
                        <Button asChild variant={p.highlight ? 'default' : 'outline'}>
                          <Link to={`/subscribe?plan=${p.key}&cycle=${cycle}`}>Request subscription</Link>
                        </Button>
                        <Button asChild variant="ghost" className="text-muted-foreground">
                          <Link to="/auth/register" onClick={rememberPlan}>Start free 30-day trial</Link>
                        </Button>
                      </>
                    )}
                  </div>

                  <ul className="mt-6 space-y-2 border-t border-border pt-5 text-sm font-medium">
                    <li className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" /> {p.users}
                    </li>
                    <li className="flex items-center gap-2">
                      <HardDrive className="h-4 w-4 text-primary" /> {p.storage}
                    </li>
                  </ul>
                  {inherits && <p className="mt-5 text-sm font-semibold">{inherits}, plus:</p>}
                  <ul className={cn('flex-1 space-y-2.5', inherits ? 'mt-3' : 'mt-5')}>
                    {features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> {f}
                      </li>
                    ))}
                  </ul>
                </motion.div>
              )
            })}
          </div>
          <p className="mx-auto mt-8 max-w-3xl text-center text-sm leading-relaxed text-muted-foreground">
            Prices are per firm, not per user
            {currency === 'NGN'
              ? ', in naira for firms in Nigeria, paid online.'
              : list === 'africa' && country
                ? `, in US dollars at our regional price for firms in ${country}.`
                : ', in US dollars.'}{' '}
            {currency === 'USD' && 'Request a subscription and we email you an invoice with payment instructions. '}
            Every plan starts with a free 30-day trial, no card required.
          </p>
        </section>

        <section className="border-y border-border bg-card/50">
          <div className="mx-auto w-full max-w-[100rem] px-4 py-16 sm:px-6 lg:px-10">
            <MaskWords as="h2" text="Every plan includes" className="text-center font-display text-2xl font-semibold sm:text-3xl" />
            <ul className="mt-10 grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
              {INCLUDED.map((i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm sm:text-base">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" /> {i}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-6 py-20">
          <MaskWords as="h2" text="Billing questions" className="text-center font-display text-2xl font-semibold sm:text-3xl" />
          <div className="mt-10 space-y-3">
            {FAQS.map((f) => (
              <details key={f.q} name="pricing-faq" className="group rounded-xl border border-border bg-card p-5 open:shadow-card">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-base font-semibold marker:content-none">
                  {f.q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-primary transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <SeoCtaBand heading="Try it with your own matters, free for 30 days" />
      </main>

      <SiteFooter />
    </div>
  )
}
