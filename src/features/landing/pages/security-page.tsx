import { Link } from 'react-router-dom'
import { Bot, ClipboardCheck, CreditCard, FileDown, KeyRound, Lock, Server, ShieldAlert, ShieldCheck, UserCog } from 'lucide-react'
import { useSeo } from '@/shared/hooks/use-seo'
import { SiteHeader } from '@/features/landing/components/site-header'
import { SiteFooter } from '@/features/landing/components/site-footer'
import { SeoCtaBand } from '@/features/landing/components/seo-cta-band'
import { FaqSection } from '@/features/landing/components/faq-section'
import { MaskWords, Rise, StaggerGrid } from '@/features/landing/components/motion-kit'

const SECURITY_EMAIL = 'security@thecounsels.org'

/**
 * Public security page. Every statement here must be true today: check the
 * code or the hosting setup before adding a claim. Not claimed on purpose:
 * a SOC 2 report of our own, independent audits, daily backups (Supabase is
 * still on the Free plan) and two-factor sign-in (not shipped yet).
 */
const AREAS = [
  {
    icon: Lock,
    title: 'Encrypted everywhere',
    text: 'All traffic uses TLS (HTTPS). Your database and documents are encrypted at rest with AES-256.',
  },
  {
    icon: ShieldCheck,
    title: 'Each firm kept apart',
    text: 'Every record belongs to one firm, and row-level security in the database refuses any request for another firm’s data. We test this separation after every release.',
  },
  {
    icon: KeyRound,
    title: 'Our staff need your permission',
    text: 'Nobody at The Counsel can see your matters, clients or records unless your firm grants access, for as long as you choose. You can end it at any time, and every request is kept.',
  },
  {
    icon: UserCog,
    title: 'Access by role',
    text: 'Partners decide who sees what. Roles, permissions and branches limit each person to the matters, money and records their job needs.',
  },
  {
    icon: ClipboardCheck,
    title: 'A full audit trail',
    text: 'Important actions are recorded in the audit log: who did what and when, including changes and deletions.',
  },
  {
    icon: KeyRound,
    title: 'Approvals that need two people',
    text: 'Fund requests, expense retirements and other sensitive approvals follow maker-checker rules: nobody approves their own request.',
  },
  {
    icon: Server,
    title: 'Audited infrastructure',
    text: 'The Counsel runs on Supabase and Vercel, whose infrastructure is SOC 2 Type II audited. Your database is hosted on AWS in the European Union.',
  },
  {
    icon: CreditCard,
    title: 'Card details never stored',
    text: 'Card payments are handled by our PCI DSS compliant payment provider. We never see or store full card numbers.',
  },
  {
    icon: Bot,
    title: 'AI that never trains on you',
    text: 'AI features send only the records a question needs, and neither we nor our AI provider use your data to train models.',
  },
  {
    icon: FileDown,
    title: 'Your data, exportable',
    text: 'Administrators can download the firm’s records as an Excel workbook at any time. Your data is never held hostage.',
  },
  {
    icon: ShieldAlert,
    title: 'Incident response',
    text: 'If a security incident affects your firm’s data, we contain it at once and notify you by email within 72 hours of confirming it.',
  },
]

const FAQS = [
  {
    q: 'Where is my firm’s data stored?',
    a: 'In a Supabase database and file storage hosted on Amazon Web Services (AWS) in the European Union (Ireland). The web application is served by Vercel.',
  },
  {
    q: 'Can other firms see our data?',
    a: 'No. Every record carries the firm it belongs to, and the database itself checks that on every request through row-level security, so a request for another firm’s records returns nothing. We run automated isolation tests that try to read across firms after every change to these rules.',
  },
  {
    q: 'Who at The Counsel can access our data?',
    a: 'Nobody at The Counsel can see your matters, clients, documents, HR or finance records unless your firm lets them in. Support asks for access with a reason, and your owner, Managing Partner, IT Administrator or Firm Administrator decides; you choose 30 minutes, 2 hours or 1 day, and can end it at any time. In a real emergency, access can be opened for one hour with a written reason, and those people are emailed straight away. You can turn emergency access off completely. Every request is kept in Firm Settings. We never sell your data or use it for advertising.',
  },
  {
    q: 'Is The Counsel GDPR compliant?',
    a: 'We process personal data under the GDPR and UK GDPR for people in Europe and the United Kingdom, and under the local data protection law of each country we serve. Your firm is the controller of its client data and we act as its processor; our Terms include the processor commitments the GDPR requires. Read our Privacy Policy for your rights and our list of sub-processors.',
  },
  {
    q: 'Is The Counsel SOC 2 certified?',
    a: 'The infrastructure The Counsel runs on (Supabase and Vercel) is SOC 2 Type II audited. The Counsel does not hold its own SOC 2 report yet.',
  },
  {
    q: 'How do I report a security issue?',
    a: `Email ${SECURITY_EMAIL}. We read every report and reply as quickly as we can.`,
  },
]

/** /security: how The Counsel protects a firm's data. */
export function SecurityPage() {
  useSeo({
    title: 'Security | The Counsel: Legal Practice Management Software',
    description:
      'How The Counsel protects your firm’s data: encryption in transit and at rest, firm-by-firm isolation, role-based access, a full audit trail, GDPR processor terms and AI that never trains on your data.',
    canonicalPath: '/security',
  })

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-4xl px-6 pb-16 pt-20 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Security</p>
          <MaskWords as="h1" play text="Your firm’s data, protected" className="mt-3 font-display text-[2.1rem] font-semibold leading-[1.08] sm:text-5xl lg:text-6xl" />
          <Rise as="p" delay={0.35} className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Law firms hold their clients’ most confidential information. The Counsel is built so that it stays encrypted, stays inside
            your firm and is only seen by the people you choose.
          </Rise>
        </section>

        <section className="border-y border-border bg-card/40">
          <div className="mx-auto max-w-[100rem] lg:px-10 px-6 py-16">
            <MaskWords as="h2" text="How we protect your data" className="text-center font-display text-2xl font-semibold sm:text-3xl" />
            <StaggerGrid className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
          <MaskWords as="h2" text="Data protection and privacy" className="font-display text-2xl font-semibold sm:text-3xl" />
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Your firm owns its data. We process it only to provide The Counsel, as your firm instructs, and never sell it or use it for
            advertising. For people in Europe and the United Kingdom we follow the GDPR and UK GDPR, and our{' '}
            <Link to="/terms" className="text-primary hover:underline">Terms</Link> include the data processor commitments they require.
            Our <Link to="/privacy" className="text-primary hover:underline">Privacy Policy</Link> lists every service provider that handles
            your data and explains your rights.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Found a security problem? Email{' '}
            <a href={`mailto:${SECURITY_EMAIL}`} className="text-primary hover:underline">{SECURITY_EMAIL}</a>.
          </p>
        </section>

        <FaqSection heading="Security questions" faqs={FAQS} />
        <SeoCtaBand heading="See how it protects your firm" />
      </main>
      <SiteFooter />
    </div>
  )
}
