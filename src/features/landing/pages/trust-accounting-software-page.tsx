import { Link } from 'react-router-dom'
import { Ban, BookOpenCheck, FileDown, Landmark, ReceiptText, Scale, ShieldCheck, Undo2 } from 'lucide-react'
import { useSeo } from '@/shared/hooks/use-seo'
import { SiteHeader } from '@/features/landing/components/site-header'
import { SiteFooter } from '@/features/landing/components/site-footer'
import { SeoCtaBand } from '@/features/landing/components/seo-cta-band'
import { FaqSection } from '@/features/landing/components/faq-section'
import { MaskWords, Rise, StaggerGrid } from '@/features/landing/components/motion-kit'

const AREAS = [
  { icon: Landmark, title: 'Trust and IOLTA accounts', text: 'Set up each trust, IOLTA or client account the firm holds, kept completely apart from the firm’s own money.' },
  { icon: BookOpenCheck, title: 'A ledger for every client', text: 'Every deposit, payment out and fee transfer is recorded against a client and, if you like, a matter, with a running balance.' },
  { icon: Ban, title: 'No overdrawn clients', text: 'A payment that would take a client below zero is refused before it is recorded, so one client’s money can never cover another’s.' },
  { icon: ReceiptText, title: 'Pay invoices from trust', text: 'Move earned fees to the firm and pay the client’s invoice in one step. The invoice shows the payment as “From trust”.' },
  { icon: Scale, title: 'Three-way reconciliation', text: 'Enter the bank statement balance and it is checked against the trust register and the total of every client ledger.' },
  { icon: Undo2, title: 'Corrections with a trail', text: 'Reverse a mistake so it stays visible in the ledger, or delete it with a reason. Either way the audit log keeps a copy.' },
  { icon: FileDown, title: 'Ledger and reconciliation PDFs', text: 'Download a client’s trust ledger or a signed-off reconciliation report on your firm’s letterhead.' },
  { icon: ShieldCheck, title: 'Only the right people', text: 'Only partners and finance can move trust money. Everyone else sees nothing, and every action is in the audit log.' },
]

const FAQS = [
  {
    q: 'What is trust accounting for law firms?',
    a: 'Trust accounting is how a law firm records money it holds on behalf of clients, such as retainers that are not yet earned, settlement funds and money for court costs. The money must be kept in a separate trust or client account, tracked client by client, and reconciled with the bank every month.',
  },
  {
    q: 'Does The Counsel support IOLTA accounts?',
    a: 'Yes. You can set up IOLTA (pooled) accounts, separate trust accounts and client accounts. Each client’s money inside a pooled account has its own ledger and balance.',
  },
  {
    q: 'What is a three-way reconciliation?',
    a: 'It checks that three numbers agree on the same date: the bank statement balance, the balance in your trust register, and the total of every client’s ledger. The Counsel does the comparison for you, saves each reconciliation and produces a report to sign.',
  },
  {
    q: 'Can I pay an invoice from a client’s trust money?',
    a: 'Yes, once the fees are earned. Choose “Fees to firm”, pick the client’s invoice, and the transfer is recorded on the client’s trust ledger and as a payment on the invoice at the same time. It cannot be more than the client holds or the invoice owes.',
  },
  {
    q: 'What happens if I record something wrongly?',
    a: 'Reverse it, which adds a correcting entry and keeps the original visible, marked reversed. Partners and finance can also delete an entry with a reason; the audit log keeps a copy of what was deleted, by whom and when. Neither can take a client’s balance below zero, and undoing a fee transfer also removes its payment from the invoice.',
  },
  {
    q: 'Is trust accounting an extra cost?',
    a: 'No. It is included with billing at no extra cost. The Counsel charges one price per firm, not per user.',
  },
]

/** SEO landing page targeting "trust accounting software for law firms", "IOLTA software". */
export function TrustAccountingSoftwarePage() {
  useSeo({
    title: 'Trust Accounting Software for Law Firms | The Counsel',
    description:
      'Trust and IOLTA accounting for law firms: client ledgers, no overdrawn clients, invoices paid from trust and three-way reconciliation. Included, one price per firm.',
    canonicalPath: '/trust-accounting-software',
  })

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-4xl px-6 pb-16 pt-20 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Trust Accounting</p>
          <MaskWords as="h1" play text="Trust Accounting Software for Law Firms" className="mt-3 font-display text-[2.1rem] font-semibold sm:text-5xl lg:text-6xl leading-[1.08]" />
          <Rise as="p" delay={0.35} className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Hold client money with confidence. The Counsel keeps a ledger for every client, refuses any payment that would
            overdraw one, pays invoices straight from trust and reconciles against the bank in one step.
          </Rise>
        </section>

        <section className="border-y border-border bg-card/40">
          <div className="mx-auto max-w-[100rem] lg:px-10 px-6 py-16">
            <MaskWords as="h2" text="Everything trust rules expect, built in" className="text-center font-display text-2xl font-semibold sm:text-3xl" />
            <StaggerGrid className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {AREAS.map((a) => (
                <div key={a.title} className="rounded-xl border border-border bg-card p-6 shadow-card">
                  <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <a.icon className="h-5 w-5" />
                  </span>
                  <h3 className="font-display text-base font-semibold">{a.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{a.text}</p>
                </div>
              ))}
            </StaggerGrid>
          </div>
        </section>

        <section className="mx-auto max-w-4xl px-6 py-16">
          <MaskWords as="h2" text="Trust money that stays connected to the work" className="font-display text-2xl font-semibold sm:text-3xl" />
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Trust accounting in The Counsel sits next to{' '}
            <Link to="/law-firm-billing-software" className="text-primary hover:underline">billing and invoicing</Link>, so when fees are
            earned they move from the client’s trust balance to the invoice they pay, with both records updated together. Each entry can be
            tied to the{' '}
            <Link to="/legal-case-management-software" className="text-primary hover:underline">matter</Link> it relates to. Still on
            spreadsheets? Start with our{' '}
            <Link to="/templates/client-trust-ledger-template" className="text-primary hover:underline">free client trust ledger template</Link>.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Trust account rules differ by country and by state, from your state bar’s rules of professional conduct in the United States to
            the SRA Accounts Rules in England and Wales. The Counsel enforces the core principles that all of them share: separate client
            money, never overdraw a client, keep complete records and reconcile regularly. For a walkthrough, read our guide on{' '}
            <Link to="/blog/how-to-reconcile-a-trust-account" className="text-primary hover:underline">how to do a three-way reconciliation, step by step</Link>.
          </p>
        </section>

        <FaqSection faqs={FAQS} />
        <SeoCtaBand heading="Keep client money right, every month" />
      </main>
      <SiteFooter />
    </div>
  )
}
