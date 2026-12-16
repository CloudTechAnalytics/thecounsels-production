import { Link } from 'react-router-dom'
import { Check, Minus } from 'lucide-react'
import { useSeo } from '@/shared/hooks/use-seo'
import { SiteHeader } from '@/features/landing/components/site-header'
import { SiteFooter } from '@/features/landing/components/site-footer'
import { SeoCtaBand } from '@/features/landing/components/seo-cta-band'
import { FaqSection } from '@/features/landing/components/faq-section'
import { MaskWords, Rise } from '@/features/landing/components/motion-kit'

/** Only facts we can stand behind. Clio's column states what Clio itself
 * publishes; anything else points the reader to clio.com. Review when
 * either product changes. Last checked: December 2026. */
const ROWS: { label: string; counsel: string; clio: string }[] = [
  { label: 'How you pay', counsel: 'One price for the whole firm', clio: 'Per user, per month' },
  { label: 'Price for a 10-person firm', counsel: '$249 a month in total (Professional)', clio: '10 user licences: see clio.com/pricing' },
  { label: 'Free trial', counsel: '30 days, no card', clio: '7 days, per Clio’s pricing page' },
  { label: 'Matters, clients and contacts', counsel: 'Included', clio: 'Included' },
  { label: 'Court dates, tasks and calendar', counsel: 'Included', clio: 'Included' },
  { label: 'Time, billing and invoices', counsel: 'Included', clio: 'Included' },
  { label: 'Trust / IOLTA accounting', counsel: 'Included', clio: 'Included' },
  { label: 'HR: staff records, leave, onboarding', counsel: 'Included from Professional', clio: 'See Clio’s plans' },
  { label: 'Fund requests, approvals and appraisals', counsel: 'Included on Business', clio: 'See Clio’s plans' },
  { label: 'AI assistant', counsel: 'Included from Professional', clio: 'See Clio’s plans' },
]

const FAQS = [
  {
    q: 'Is The Counsel cheaper than Clio?',
    a: 'For most firms with more than a few people, yes, because The Counsel charges one price per firm rather than per user. Professional is $249 a month for up to 10 people and Business is $499 a month for up to 25. Compare with Clio’s current per-user prices on clio.com for your team size.',
  },
  {
    q: 'Can we move our matters and clients from Clio?',
    a: 'Yes. Our onboarding team helps you bring in your clients, matters and documents when you start, so you don’t begin from an empty system.',
  },
  {
    q: 'Does The Counsel have trust accounting like Clio?',
    a: 'Yes. Trust and IOLTA accounts, a ledger for every client, protection against overdrawing a client, paying invoices from trust and three-way reconciliation are all included.',
  },
  {
    q: 'When is Clio the better choice?',
    a: 'If you rely on a large marketplace of third-party integrations, built-in card payment processing, or court-rules-based deadline calculation for US courts, Clio may suit you better today. The Counsel focuses on running the whole firm, including HR and finance, at one price.',
  },
  {
    q: 'Can I try The Counsel before deciding?',
    a: 'Yes. Every plan starts with a free 30-day trial, no card required, so you can run real matters through it alongside your current system.',
  },
]

/** SEO comparison page targeting "Clio alternative", "Clio alternatives for small law firms". */
export function ClioAlternativePage() {
  useSeo({
    title: 'Clio Alternative: One Price for Your Whole Firm | The Counsel',
    description:
      'Looking for a Clio alternative? The Counsel covers matters, calendar, billing and trust accounting for one price per firm, not per user. Free 30-day trial.',
    canonicalPath: '/clio-alternative',
  })

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-4xl px-6 pb-14 pt-20 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Compare</p>
          <MaskWords as="h1" play text="A Clio Alternative That Charges per Firm, Not per User" className="mt-3 font-display text-[2.1rem] font-semibold sm:text-5xl lg:text-6xl leading-[1.08]" />
          <Rise as="p" delay={0.35} className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Clio is a well-established practice management system, priced per user. The Counsel covers the same core work (matters, court
            dates, billing and trust accounting) and adds HR and finance, for one price for the whole firm.
          </Rise>
        </section>

        <section className="mx-auto max-w-4xl px-6 pb-6">
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
            <div className="grid grid-cols-[1.1fr_1fr_1fr] border-b border-border bg-muted/40 text-sm font-semibold">
              <div className="p-3 sm:p-4" />
              <div className="p-3 text-primary sm:p-4">The Counsel</div>
              <div className="p-3 sm:p-4">Clio</div>
            </div>
            {ROWS.map((r) => (
              <div key={r.label} className="grid grid-cols-[1.1fr_1fr_1fr] border-b border-border text-xs last:border-b-0 sm:text-sm">
                <div className="p-3 font-medium sm:p-4">{r.label}</div>
                <div className="flex items-start gap-1.5 p-3 sm:p-4">
                  {r.counsel === 'Included' || r.counsel.startsWith('Included') ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : null}
                  <span>{r.counsel}</span>
                </div>
                <div className="flex items-start gap-1.5 p-3 text-muted-foreground sm:p-4">
                  {r.clio === 'Included' ? <Check className="mt-0.5 h-4 w-4 shrink-0" /> : r.clio.startsWith('See') ? <Minus className="mt-0.5 h-4 w-4 shrink-0" /> : null}
                  <span>{r.clio}</span>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Clio details are taken from Clio’s own website in December 2026 and may change; check{' '}
            <a href="https://www.clio.com/pricing/" target="_blank" rel="noreferrer nofollow" className="underline">clio.com/pricing</a> for current plans.
          </p>
        </section>

        <section className="mx-auto max-w-4xl px-6 py-14">
          <MaskWords as="h2" text="Why firms look for a Clio alternative" className="font-display text-2xl font-semibold sm:text-3xl" />
          <div className="mt-4 space-y-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            <p>
              <strong className="text-foreground">Per-user pricing grows with the team.</strong> Every lawyer, paralegal and assistant is another
              licence, so a growing firm pays more each time it hires. The Counsel’s{' '}
              <Link to="/pricing" className="text-primary hover:underline">pricing</Link> is per firm: Basic is $79 a month for up to 3 people,
              Professional $249 for up to 10, and Business $499 for up to 25.
            </p>
            <p>
              <strong className="text-foreground">One system for the whole firm, not just the lawyers.</strong> Alongside{' '}
              <Link to="/legal-case-management-software" className="text-primary hover:underline">case management</Link>,{' '}
              <Link to="/law-firm-billing-software" className="text-primary hover:underline">billing</Link> and{' '}
              <Link to="/trust-accounting-software" className="text-primary hover:underline">trust accounting</Link>, The Counsel runs staff
              records, leave, onboarding, appraisals and fund requests, so practice and administration live in one place.
            </p>
            <p>
              <strong className="text-foreground">A longer trial.</strong> Thirty days, no card, is enough time to run real matters through it
              before you decide.
            </p>
          </div>
        </section>

        <section className="border-y border-border bg-card/40">
          <div className="mx-auto max-w-4xl px-6 py-14">
            <MaskWords as="h2" text="Where Clio may suit you better" className="font-display text-2xl font-semibold sm:text-3xl" />
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
              We would rather you choose the right system. Clio has a large marketplace of third-party integrations, built-in card payment
              processing and court-rules-based deadline calculation for US courts. If those are essential to your firm today, Clio may be the
              better fit. If you want the whole firm on one system at one predictable price, try The Counsel free for 30 days.
            </p>
          </div>
        </section>

        <FaqSection faqs={FAQS} />
        <p className="mx-auto max-w-3xl px-6 pb-10 text-xs text-muted-foreground">
          Clio is a trademark of Themis Solutions Inc. The Counsel is not affiliated with, endorsed by or sponsored by Clio.
        </p>
        <SeoCtaBand heading="Try The Counsel free for 30 days" />
      </main>
      <SiteFooter />
    </div>
  )
}
