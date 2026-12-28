import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { CheckCircle2, ChevronDown, Users, HardDrive } from 'lucide-react'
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
    a: 'Prices are in US dollars, with lower regional prices in some countries, shown automatically when you visit from one of them. Firms in Nigeria pay in naira (₦); use the switch above the plans to see naira prices.',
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
  // Prerendered in standard USD; switches to naira (Nigeria) or the visitor's
  // regional dollar price once their country is known.
  const region = useVisitorRegion()
  const [currency, setCurrency] = useState<PriceCurrency>('USD')
  useEffect(() => setCurrency(region.currency), [region.currency])
  const list = currency === 'USD' ? region.list : 'standard'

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

          <div role="radiogroup" aria-label="Currency" className="mx-auto mt-6 flex justify-center">
            <div className="inline-flex rounded-full border border-border bg-card p-1 text-xs">
              {(['USD', 'NGN'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={currency === c}
                  onClick={() => setCurrency(c)}
                  className={cn(
                    'rounded-full px-3 py-1.5 font-medium transition-colors',
                    currency === c ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {c === 'USD' ? 'US dollars ($)' : 'Naira (₦)'}
                </button>
              ))}
            </div>
          </div>

          <div
            role="radiogroup"
            aria-label="Billing cycle"
            className="mx-auto mt-9 inline-flex flex-wrap justify-center gap-1 rounded-full border border-border bg-card p-1"
          >
            {BILLING_CYCLES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={cycle === c}
                onClick={() => setCycle(c)}
                className={cn(
                  'rounded-full px-4 py-2 text-sm font-medium transition-colors',
                  cycle === c ? 'bg-primary text-primary-foreground shadow-gold' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {CYCLE_LABEL[c]}
              </button>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-8">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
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
              return (
                <motion.div
                  key={p.key}
                  whileHover={{ y: -6 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                  className={cn(
                    'relative flex flex-col rounded-xl border bg-card p-6 shadow-card',
                    p.highlight ? 'border-primary shadow-gold' : 'border-border',
                  )}
                >
                  {p.highlight && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground">
                      Recommended
                    </span>
                  )}
                  <MaskWords as="h2" text={p.name} className="font-display text-xl font-semibold" />
                  <p className="mt-1 min-h-[2.75rem] text-sm text-muted-foreground">{p.tagline}</p>

                  <div className="mt-5 min-h-[7.5rem] border-b border-border pb-5">
                    {perMonth != null && total != null ? (
                      <>
                        <p>
                          <span className="font-display text-3xl font-semibold">{money(perMonth, currency)}</span>
                          <span className="text-sm text-muted-foreground"> /month</span>
                        </p>
                        {cycle !== 'monthly' ? (
                          <p className="mt-2 text-sm text-muted-foreground">
                            {money(total, currency)}
                            {CYCLE_SUFFIX[cycle]}, billed every {CYCLE_MONTHS[cycle]} months
                          </p>
                        ) : (
                          <p className="mt-2 text-sm text-muted-foreground">Billed monthly</p>
                        )}
                        {save != null && (
                          <span className="mt-2 inline-block rounded-full bg-primary/12 px-2.5 py-0.5 text-xs font-semibold text-primary">
                            Save {save}%
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <p className="font-display text-3xl font-semibold">Custom</p>
                        <p className="mt-2 text-sm text-muted-foreground">Priced around your firm</p>
                      </>
                    )}
                  </div>

                  <ul className="mt-5 space-y-2 text-sm font-medium">
                    <li className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" /> {p.users}
                    </li>
                    <li className="flex items-center gap-2">
                      <HardDrive className="h-4 w-4 text-primary" /> {p.storage}
                    </li>
                  </ul>
                  <ul className="mt-4 flex-1 space-y-2.5">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> {f}
                      </li>
                    ))}
                  </ul>

                  {p.prices && currency === 'USD' ? (
                    <div className="mt-6 flex flex-col gap-2">
                      <Button asChild variant={p.highlight ? 'default' : 'outline'}>
                        <Link to={`/subscribe?plan=${p.key}&cycle=${cycle}`}>Request subscription</Link>
                      </Button>
                      <Link
                        to="/auth/register"
                        className="text-center text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
                        onClick={() => {
                          try {
                            localStorage.setItem(INTENDED_PLAN_KEY, p.key)
                          } catch {
                            /* storage unavailable */
                          }
                        }}
                      >
                        or start a free 30-day trial
                      </Link>
                    </div>
                  ) : p.prices ? (
                    <Button asChild className="mt-6" variant={p.highlight ? 'default' : 'outline'}>
                      <Link
                        to="/auth/register"
                        onClick={() => {
                          try {
                            localStorage.setItem(INTENDED_PLAN_KEY, p.key)
                          } catch {
                            /* storage unavailable: wizard just defaults to trial */
                          }
                        }}
                      >
                        Start free trial
                      </Link>
                    </Button>
                  ) : (
                    <Button asChild className="mt-6" variant="outline">
                      <a href={`mailto:${CONTACT_EMAIL}?subject=The Counsel — Enterprise plan`}>Contact sales</a>
                    </Button>
                  )}
                </motion.div>
              )
            })}
          </div>
          <p className="mx-auto mt-8 max-w-2xl text-center text-sm leading-relaxed text-muted-foreground">
            Prices are per firm, not per user
            {currency === 'NGN'
              ? ', in naira for firms in Nigeria, paid online.'
              : list === 'africa' && region.country
                ? `, in US dollars at our regional price for firms in ${region.country}.`
                : ', in US dollars.'}{' '}
            {currency === 'USD' && 'Request a subscription and we email you an invoice with payment instructions. '}
            Every plan starts with a free 30-day trial, no card required.
          </p>
        </section>

        <section className="border-y border-border bg-card/50">
          <div className="mx-auto max-w-5xl px-6 py-16">
            <MaskWords as="h2" text="Every plan includes" className="text-center font-display text-2xl font-semibold sm:text-3xl" />
            <ul className="mt-10 grid gap-x-8 gap-y-4 sm:grid-cols-2">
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
