import { Link, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Briefcase,
  Banknote,
  Gavel,
  FolderLock,
  BarChart3,
  ShieldCheck,
  ArrowRight,
  ChevronDown,
  User,
  Users,
  TrendingUp,
  Building2,
  PhoneCall,
  UploadCloud,
  ClipboardCheck,
  Lock,
  ScrollText,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { APP } from '@/shared/config/env'
import { useAuth } from '@/features/auth/context/auth-provider'
import { CounselMark } from '@/shared/components/counsel-mark'
import { SiteHeader } from '@/features/landing/components/site-header'
import { EXPO, Eyebrow, MaskLines, NightSection, Odometer, Rise, Stagger, StaggerItem } from '@/features/landing/components/motion-kit'
import { useLoaderLifted } from '@/features/landing/components/loader-store'
import { Hero } from '@/features/landing/components/home/hero'
import { OldWay } from '@/features/landing/components/home/old-way'
import { DayInChambers } from '@/features/landing/components/home/day-in-chambers'
import { FeaturesFan } from '@/features/landing/components/home/features-fan'
import { CollectionsTrack } from '@/features/landing/components/home/collections-track'
import { useTrackedPage } from '@/shared/lib/analytics'
import { PUBLIC_PLANS, money, pricesFor, useVisitorRegion, type PriceCurrency } from '@/features/landing/lib/pricing-data'
import type { PriceList } from '@/shared/lib/price-list'
import { ChatWidget } from '@/features/growth/webchat/chat-widget'

const CONTACT_EMAIL = 'cloudtechanalytics.consultant@gmail.com'
/** Shown as "WhatsApp us" (no country code on the page: The Counsel is for firms everywhere). */
const CONTACT_WHATSAPP = 'https://wa.me/2348133860143'

const SEGMENTS = [
  {
    icon: User,
    title: 'Solo practitioners',
    text: 'One hub for every hat: track matters, bill clients and manage hearings without the overhead of a team.',
  },
  {
    icon: Users,
    title: 'Small firms',
    text: 'Get organised as you grow, with a shared calendar, a shared client base, and one source of truth for every matter.',
  },
  {
    icon: TrendingUp,
    title: 'Growing firms',
    text: 'Billing, permissions and reporting that scale with headcount, so more staff doesn’t mean more chaos.',
  },
  {
    icon: Building2,
    title: 'Large firms',
    text: 'Multi-partner visibility, granular role permissions, and firm-wide reporting for firms running at scale.',
  },
]

const TRUST = [
  {
    icon: ShieldCheck,
    title: 'Security',
    text: 'Row-level tenant isolation, role-based permissions and an audit log on every action. Your data is scoped to your firm, and no one else’s.',
  },
  {
    icon: PhoneCall,
    title: 'Real support',
    text: 'Reach a real person by email or phone when you need help, not a ticket queue that goes quiet.',
  },
  {
    icon: UploadCloud,
    title: 'Onboarding & migration',
    text: 'Our team helps you move matters, clients and documents in, so you start with a workspace that already reflects your practice.',
  },
  {
    icon: ClipboardCheck,
    title: 'Guided provisioning',
    text: 'Accounts, roles and permissions are set up by our team before your first login, so there’s no self-serve setup to get wrong.',
  },
]

const FEATURES = [
  {
    icon: Briefcase,
    title: 'Matters & case tracking',
    text: 'Every engagement numbered, statused and timelined, from first instruction to judgment, with a full audit trail.',
  },
  {
    icon: Banknote,
    title: 'Billing & invoicing',
    text: 'Log time and disbursements, sweep unbilled work into numbered invoices, and reconcile payments as they come in.',
  },
  {
    icon: Gavel,
    title: 'Hearings & calendar',
    text: 'Court dates, mentions and rulings on one calendar, with reminders before anything falls through.',
  },
  {
    icon: FolderLock,
    title: 'Document vault',
    text: 'Contracts, orders and evidence stored per matter in encrypted, access-controlled storage. Preview in-app.',
  },
  {
    icon: BarChart3,
    title: 'Reports & insights',
    text: 'Collections, productivity and workload balance, plus one-click Excel exports your partners will actually read.',
  },
  {
    icon: ShieldCheck,
    title: 'Enterprise security',
    text: 'Row-level tenant isolation, role-based permissions, and an audit log on every action. Your data is yours.',
  },
]

const COMPLIANCE = [
  { icon: ShieldCheck, label: 'Row-level tenant isolation' },
  { icon: Lock, label: 'Encrypted document storage' },
  { icon: ClipboardCheck, label: 'Full audit trail on every action' },
  { icon: ScrollText, label: 'GDPR data processing terms' },
]

const COST_Q = 'How much does The Counsel cost?'

/** The price answer in the visitor's currency: naira in Nigeria, else their dollar price list. */
function costAnswer(currency: PriceCurrency, list: PriceList): string {
  const m = (key: string) => {
    const plan = PUBLIC_PLANS.find((p) => p.key === key)
    const prices = plan ? pricesFor(plan, currency, list) : null
    return prices ? money(prices.monthly, currency) : ''
  }
  const tiers = `Basic is ${m('starter')} a month for up to 3 users, Professional is ${m('professional')} a month for up to 10 users and Business is ${m('business')} a month for up to 25 users.`
  const how =
    currency === 'NGN'
      ? 'Firms in Nigeria pay in naira, online by card or bank transfer.'
      : list === 'africa'
        ? 'These are our regional US dollar prices for your country; you pay by bank transfer against an invoice.'
        : 'Prices are in US dollars and you pay by bank transfer against an invoice; firms in Nigeria pay in naira.'
  return `One price for the whole firm, not per user. ${tiers} ${how} Paying quarterly, six-monthly or yearly costs less per month, and Enterprise is quoted for your firm. Every firm starts with a 30-day free trial, no card required.`
}

/** Homepage FAQ. Every answer must stay true: check the code before changing a claim
 * (no SOC 2 of our own, no backup claim until Supabase Pro, no 2FA until it ships). */
const FAQS = [
  {
    q: 'Why can my firm trust The Counsel?',
    a: 'The Counsel is built only for law firms. Each firm’s records are kept separate at the database level, your team only sees what their role allows, every important action is recorded in an audit log, and AI features answer from your own records and never train on them. Your data stays yours, and you can export it at any time.',
  },
  { q: COST_Q, a: costAnswer('USD', 'standard') },
  {
    q: 'How does The Counsel keep my firm’s data secure?',
    a: 'Your data is encrypted in transit (TLS) and at rest (AES-256). The Counsel runs on Supabase and Vercel, whose infrastructure is SOC 2 Type II audited, with your database hosted on AWS in the European Union. Every firm’s data is separated by row-level security in the database itself, and we test that separation after every release. Access inside your firm follows the roles you set, and every important action is recorded in an audit log. See our security page for details.',
  },
  {
    q: 'Is The Counsel reliable, and will my data always be available?',
    a: 'The Counsel runs in the cloud on Vercel and Supabase (on AWS), so there is nothing to install or maintain and it works in any modern browser on a computer, tablet or phone. We monitor errors and capacity continuously, and updates are released without taking the system offline.',
  },
  {
    q: 'Can I export my data?',
    a: 'Yes. Your firm’s administrators can download an Excel workbook of your matters, clients, tasks, hearings, appointments, notes, documents list, invoices, payments and expenses at any time from Administration. Documents can be downloaded individually, and invoices, trust ledgers and reports export to PDF or Excel. Your data is never held hostage.',
  },
  {
    q: 'Is my firm’s data used to train AI?',
    a: 'No. We never use your firm’s data to train AI models, and our AI provider does not train on content sent through its API. When you use an AI feature, only the records needed for that question are sent, such as one matter’s status, tasks and hearings.',
  },
  {
    q: 'How accurate is The Counsel’s AI, and can I trust what it produces?',
    a: 'The AI answers from your firm’s own records, such as a matter’s tasks, hearings and notes, rather than guessing from the internet, which keeps it grounded in your work. It is a drafting and review aid, not legal advice: like work from a junior colleague, a lawyer at your firm should check it before relying on it or sending it to a client or court.',
  },
  {
    q: 'Is AI included in my plan?',
    a: 'Yes on Professional, Business and Enterprise, at no extra cost: matter summaries, chat with a matter and the AI assistant. The Basic plan does not include AI features.',
  },
  {
    q: 'Is accounting included in my plan?',
    a: 'Time tracking, invoices, payments, expenses and trust accounting (client ledgers and three-way reconciliation) are included in every plan. Payroll, payslips, fund requests and expense retirement are included in Business and Enterprise.',
  },
  {
    q: 'Which plan is right for my firm?',
    a: 'Basic suits solo lawyers and small firms of up to 3 users who need matters, clients, documents, hearings and billing. Professional suits growing firms of up to 10 users and adds AI, team messaging, WhatsApp reminders and the HR workspace. Business suits larger firms of up to 25 users and adds branches, payroll, appraisals, inventory and other advanced HR and finance tools. Above 25 users, talk to us about Enterprise.',
  },
  {
    q: 'How often does The Counsel add new features?',
    a: 'Every week. Improvements are released continuously, many of them asked for by the firms using The Counsel, and they arrive automatically with nothing to install.',
  },
  {
    q: 'What training and support are included?',
    a: 'Every plan includes onboarding help to bring in your existing matters, clients and documents, a guided walkthrough for your team, and support by email and in-app messages from the people who build The Counsel. Enterprise adds dedicated onboarding.',
  },
  {
    q: 'What is The Counsel’s cancellation policy?',
    a: 'There is no long-term contract. Your Managing Partner can cancel any time from Firm Settings and keeps access until the end of the period already paid for. Fees already paid are not refunded for partial periods. Your data is kept for a period after cancellation so you can export it or come back.',
  },
  {
    q: 'Who can create an account?',
    a: 'Anyone. Start a free trial in a few minutes from the "Start Free" button above. You create your firm, become its Managing Partner, and invite your team from inside the app. No sales call required.',
  },
  {
    q: 'Can we bring in our existing matters and clients?',
    a: 'Our onboarding team helps you migrate matters, clients and documents when you get started, so you’re not starting from a blank workspace.',
  },
  {
    q: 'Can we change plans later?',
    a: 'Yes. Your Managing Partner can upgrade, downgrade or subscribe any time from Firm Settings. Upgrades apply immediately; downgrades take effect on your next billing date.',
  },
]

/** What a firm leaves behind when it moves in. Struck through as the list scrolls into view. */
const LEFT_BEHIND = ['Spreadsheets nobody trusts', 'Shared drives with four versions of everything', 'Hearing dates in a group chat']

function StruckList() {
  const reduce = useReducedMotion()
  return (
    <ul className="mt-8 space-y-3">
      {LEFT_BEHIND.map((t, i) => (
        <li key={t} className="relative w-fit text-base text-muted-foreground sm:text-lg">
          {t}
          <motion.span
            aria-hidden
            className="absolute left-0 top-1/2 h-[2px] w-full origin-left bg-primary"
            initial={reduce ? false : { scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.6, ease: [0.87, 0, 0.13, 1], delay: 0.3 + i * 0.25 }}
          />
        </li>
      ))}
    </ul>
  )
}

export function LandingPage() {
  const year = new Date().getFullYear()
  const navigate = useNavigate()
  const { status, signOut } = useAuth()
  const play = useLoaderLifted()
  useTrackedPage('/')
  const region = useVisitorRegion()
  const faqs = FAQS.map((f) => (f.q === COST_Q ? { q: f.q, a: costAnswer(region.currency, region.list) } : f))

  const goToLogin = async () => {
    // A stale session must never bounce this click straight to the dashboard —
    // landing-page "Log in" always lands on the login form.
    if (status === 'authenticated') await signOut()
    navigate('/auth/login')
  }

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <SiteHeader />
      {/* FAQ rich results: the same questions and answers shown in the FAQ section */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
          }),
        }}
      />

      <main>
        <Hero play={play} contactEmail={CONTACT_EMAIL} />

        <OldWay />

        <DayInChambers />

        <FeaturesFan features={FEATURES} />

        <CollectionsTrack />

        {/* ── Solutions + numbers (night) ─────────────────────── */}
        <NightSection id="solutions" className="scroll-mt-16">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6 lg:py-28">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end">
              <div>
                <Eyebrow className="text-sidebar-accent">Solutions</Eyebrow>
                <MaskLines className="mt-4 font-display text-4xl font-semibold leading-[1.02] sm:text-6xl" lines={['Built for every', 'kind of practice.']} />
              </div>
              <Rise delay={0.15}>
                <p className="max-w-md text-base text-sidebar-muted sm:text-lg lg:ml-auto">
                  From a solo practice to a multi-partner, multi-office firm, the same system scales with you.
                </p>
              </Rise>
            </div>

            <Stagger className="mt-14 grid border-t border-sidebar-border sm:grid-cols-2 lg:grid-cols-4">
              {SEGMENTS.map((s) => (
                <StaggerItem key={s.title} className="border-b border-sidebar-border py-7 sm:pr-6 lg:border-b-0 lg:border-r lg:px-6 lg:first:pl-0 lg:last:border-r-0">
                  <s.icon className="h-5 w-5 text-sidebar-accent" />
                  <h3 className="mt-4 font-display text-xl font-semibold">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-sidebar-muted">{s.text}</p>
                </StaggerItem>
              ))}
            </Stagger>

            <div className="mt-16 grid grid-cols-2 gap-y-10 border-t border-sidebar-border pt-12 lg:grid-cols-4">
              {[
                { v: '6', unit: 'modules', label: 'Working as one workspace' },
                { v: '30', unit: 'days', label: 'Free trial on any plan, no card required' },
                { v: '100', unit: '% cloud', label: 'Work from the office, the courtroom or home, wherever you practise' },
                { v: '1', unit: 'workspace', label: 'Row-level security isolating every firm' },
              ].map((s) => (
                <div key={s.unit} className="pr-4">
                  <p className="font-display text-5xl font-semibold text-sidebar-foreground sm:text-6xl">
                    <Odometer value={s.v} />
                    <span className="ml-1 text-base font-medium text-sidebar-accent">{s.unit}</span>
                  </p>
                  <p className="mt-2 max-w-[220px] text-sm text-sidebar-muted">{s.label}</p>
                </div>
              ))}
            </div>
          </div>
        </NightSection>

        {/* ── Trust ─────────────────────────────────────────────── */}
        <section className="border-t border-border">
          <div className="mx-auto grid max-w-6xl gap-14 px-5 py-20 sm:px-6 lg:grid-cols-[1fr_1.3fr] lg:py-28">
            <div>
              <Eyebrow>Trusted beyond the software</Eyebrow>
              <MaskLines className="mt-4 font-display text-4xl font-semibold leading-[1.02] sm:text-5xl" lines={['We stay with you', 'after launch.']} />
              <StruckList />
            </div>
            <Stagger className="grid gap-x-10 sm:grid-cols-2">
              {TRUST.map((t) => (
                <StaggerItem key={t.title} className="border-t border-border py-6">
                  <t.icon className="h-5 w-5 text-primary" />
                  <h3 className="mt-3 font-display text-lg font-semibold">{t.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t.text}</p>
                </StaggerItem>
              ))}
            </Stagger>
          </div>
          <div className="border-t border-border">
            <Rise className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary lg:shrink-0">Built with compliance in mind</p>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                {COMPLIANCE.map((c) => (
                  <span key={c.label} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <c.icon className="h-4 w-4 shrink-0 text-primary" /> {c.label}
                  </span>
                ))}
              </div>
            </Rise>
          </div>
        </section>

        {/* ── FAQ ─────────────────────────────────────────────── */}
        <section id="faq" className="scroll-mt-16 border-t border-border bg-primary/[0.04]">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-6 lg:grid-cols-[1fr_1.4fr] lg:py-28">
            <div>
              <Eyebrow>Resources</Eyebrow>
              <MaskLines className="mt-4 font-display text-4xl font-semibold leading-[1.02] sm:text-5xl" lines={['Frequently asked', 'questions.']} />
              <p className="mt-6 text-sm text-muted-foreground">
                How we protect your firm’s data:{' '}
                <Link to="/security" className="font-medium text-primary hover:underline">
                  read about security
                </Link>
                .
              </p>
            </div>
            <Stagger className="border-t border-border">
              {faqs.map((f) => (
                <StaggerItem key={f.q}>
                  <details name="home-faq" className="group border-b border-border py-5">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-lg font-semibold marker:content-none">
                      {f.q}
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border transition-colors group-open:border-primary group-open:bg-primary group-open:text-primary-foreground">
                        <ChevronDown className="h-4 w-4 transition-transform duration-300 group-open:rotate-180" />
                      </span>
                    </summary>
                    <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">{f.a}</p>
                  </details>
                </StaggerItem>
              ))}
            </Stagger>
          </div>
        </section>

        {/* ── Closing CTA / Contact ───────────────────────────── */}
        <section id="contact" className="scroll-mt-16 border-t border-border">
          <div className="mx-auto max-w-4xl px-5 py-24 text-center sm:px-6 lg:py-32">
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              whileInView={{ scale: [0.8, 1.06, 1], opacity: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.9, ease: EXPO }}
            >
              <CounselMark className="mx-auto h-16 w-16 sm:h-20 sm:w-20" />
            </motion.div>
            <MaskLines
              className="mt-8 font-display text-5xl font-semibold leading-[0.98] tracking-[-0.02em] sm:text-7xl lg:text-8xl"
              lines={['Ready to run a', <span className="text-primary">modern practice?</span>]}
            />
            <Rise delay={0.25}>
              <p className="mx-auto mt-6 max-w-xl text-base text-muted-foreground sm:text-lg">
                Join the firms replacing scattered spreadsheets and shared drives with one elegant, secure workspace.
              </p>
              <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap sm:gap-4">
                <Button asChild size="lg" className="rounded-full shadow-gold">
                  <Link to="/auth/register">
                    Start Free <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" className="rounded-full border-border bg-transparent text-foreground hover:bg-accent hover:text-foreground" onClick={goToLogin}>
                  Sign in
                </Button>
                <Button asChild size="lg" variant="ghost" className="rounded-full text-foreground hover:bg-accent hover:text-foreground">
                  <a href={`mailto:${CONTACT_EMAIL}?subject=The Counsel — demo request`}>Talk to our team</a>
                </Button>
              </div>
              <div className="mt-8 flex flex-col items-center justify-center gap-x-6 gap-y-2 text-sm text-foreground/50 sm:flex-row">
                <a href={`mailto:${CONTACT_EMAIL}`} className="break-all transition-colors hover:text-primary">
                  {CONTACT_EMAIL}
                </a>
                <span className="hidden text-foreground/20 sm:inline">•</span>
                <a href={CONTACT_WHATSAPP} target="_blank" rel="noreferrer" className="transition-colors hover:text-primary">
                  WhatsApp us
                </a>
              </div>
            </Rise>
          </div>
        </section>
      </main>

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer className="border-t border-border bg-background py-16 text-foreground">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="flex items-center gap-2.5">
                <CounselMark variant="small" className="h-8 w-8" />
                <div className="leading-tight">
                  <p className="font-display font-semibold">{APP.product}</p>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{APP.brand}</p>
                </div>
              </div>
              <p className="mt-4 max-w-[220px] text-sm leading-relaxed text-muted-foreground">
                One secure workspace for matters, billing, hearings, documents and reports.
                Built for modern law firms.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Product</p>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                <li>
                  <a href="#features" className="transition-colors hover:text-primary">
                    Features
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="transition-colors hover:text-primary">
                    How it works
                  </a>
                </li>
                <li>
                  <Link to="/pricing" className="transition-colors hover:text-primary">
                    Pricing
                  </Link>
                </li>
                <li>
                  <a href="#faq" className="transition-colors hover:text-primary">
                    FAQ
                  </a>
                </li>
                <li>
                  <Link to="/law-firm-management-software" className="transition-colors hover:text-primary">
                    Law Firm Management
                  </Link>
                </li>
                <li>
                  <Link to="/legal-case-management-software" className="transition-colors hover:text-primary">
                    Case Management
                  </Link>
                </li>
                <li>
                  <Link to="/law-firm-billing-software" className="transition-colors hover:text-primary">
                    Billing &amp; Invoicing
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Company</p>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                <li>
                  <a href="#contact" className="transition-colors hover:text-primary">
                    Contact
                  </a>
                </li>
                <li>
                  <Link to="/auth/register" className="transition-colors hover:text-primary">
                    Start free
                  </Link>
                </li>
                <li>
                  <button type="button" onClick={goToLogin} className="transition-colors hover:text-primary">
                    Log in
                  </button>
                </li>
                <li>
                  <a
                    href={`mailto:${CONTACT_EMAIL}?subject=The Counsel — demo request`}
                    className="transition-colors hover:text-primary"
                  >
                    Book a demo
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Get in touch</p>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                <li>
                  <a href={`mailto:${CONTACT_EMAIL}`} className="transition-colors hover:text-primary">
                    {CONTACT_EMAIL}
                  </a>
                </li>
                <li>
                  <a href={CONTACT_WHATSAPP} target="_blank" rel="noreferrer" className="transition-colors hover:text-primary">
                    WhatsApp us
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-border pt-8 text-xs text-muted-foreground sm:flex-row">
            <p>
              © {year} {APP.brand}. All rights reserved.
            </p>
            <div className="flex items-center gap-4">
              <a href="/terms" className="transition-colors hover:text-primary">Terms &amp; Conditions</a>
              <a href="/privacy" className="transition-colors hover:text-primary">Privacy Policy</a>
            </div>
            <p>Built for law firms and lawyers everywhere.</p>
          </div>
        </div>
      </footer>
      <ChatWidget />
    </div>
  )
}
