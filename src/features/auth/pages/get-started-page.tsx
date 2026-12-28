import * as React from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Briefcase, Users } from 'lucide-react'
import { APP } from '@/shared/config/env'
import { CounselMark } from '@/shared/components/counsel-mark'
import { ThemeToggle } from '@/shared/components/theme-toggle'
import { Button } from '@/shared/components/ui/button'
import { saveSignupDoor, type SignupDoor } from '@/shared/lib/signup-door'
import { trackEvent, useTrackedPage } from '@/shared/lib/analytics'
import { saveReferralCode } from '@/shared/lib/referral-code'

const DOORS: { door: SignupDoor; chip: string; title: string; text: string; icon: typeof Briefcase }[] = [
  {
    door: 'firm',
    chip: 'Practice management',
    title: 'Run your whole firm',
    text: 'Matters, clients, court dates, documents, time and billing in one place, so nothing slips.',
    icon: Briefcase,
  },
  {
    door: 'hr',
    chip: 'HR management',
    title: 'Look after your people',
    text: 'Staff records, leave, onboarding, appraisals and staff requests for your firm’s team.',
    icon: Users,
  },
]

/** 1 - - - 2: where the visitor is in the free-trial journey. */
function Steps() {
  return (
    <div className="mt-5 flex items-center justify-center gap-2" aria-label="Step 1 of 2">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background ring-4 ring-foreground/10">
        1
      </span>
      <span className="w-10 border-t-2 border-dashed border-border" />
      <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-foreground/70 text-sm font-semibold">
        2
      </span>
    </div>
  )
}

/**
 * /get-started — the first step of a free trial: two ways into the SAME
 * product for law firms (0256). The choice only decides the first screen
 * after sign-up (practice dashboard or HR workspace) and, for HR, that the
 * trial runs on Business so every HR module is open. Step 2 is the normal
 * sign-up form. Split-screen: brand panel left, the choice right.
 */
export function GetStartedPage() {
  useTrackedPage('/get-started')
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // Keep a partner referral code if one came in on the link.
  React.useEffect(() => saveReferralCode(params.get('ref')), [params])

  const choose = (door: SignupDoor) => {
    saveSignupDoor(door)
    trackEvent('choose_signup_door', { door })
    navigate('/auth/register')
  }

  return (
    <div className="relative grid min-h-screen lg:grid-cols-2">
      <ThemeToggle className="absolute right-4 top-4 z-10" />

      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{ backgroundImage: 'radial-gradient(60rem 60rem at 80% -10%, hsl(var(--sidebar-accent) / 0.5), transparent 60%)' }}
        />
        <Link to="/" className="relative flex items-center gap-3 transition-opacity hover:opacity-80">
          <CounselMark className="h-11 w-11" />
          <p className="font-display text-lg font-semibold">{APP.product}</p>
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="relative max-w-md"
        >
          <h2 className="font-display text-4xl font-semibold leading-tight xl:text-5xl">
            Everything your law firm runs on, in one place.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-sidebar-muted">
            Your cases and court dates, your clients and billing, and the people who do the work.
            Free for 30 days, no card required.
          </p>
        </motion.div>

        <p className="relative text-xs text-sidebar-muted">
          © {new Date().getFullYear()} {APP.brand}
        </p>
      </div>

      {/* The choice */}
      <div className="flex items-center justify-center px-5 py-10 sm:px-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="w-full max-w-md"
        >
          <Link to="/" className="mb-8 flex items-center justify-center gap-2.5 transition-opacity hover:opacity-80 lg:hidden">
            <CounselMark className="h-9 w-9" />
            <p className="font-display text-lg font-semibold">{APP.product}</p>
          </Link>

          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Try The Counsel free</p>
            <h1 className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-4xl">Choose how to get started</h1>
            <Steps />
          </div>

          <div className="mt-7 space-y-4">
            {DOORS.map((d) => (
              <div key={d.door} className="rounded-xl border border-border bg-card p-5 text-left shadow-sm transition-colors hover:border-primary/40">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium">
                  <d.icon className="h-3.5 w-3.5 text-primary" /> {d.chip}
                </span>
                <h2 className="mt-2.5 font-display text-xl font-semibold">{d.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{d.text}</p>
                <Button className="mt-4" onClick={() => choose(d.door)}>
                  Start free trial <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            Both give your firm the same workspace. You can move between your practice and HR at any time.
          </p>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link to="/auth/login" className="font-medium text-primary hover:underline">Sign in</Link>
          </p>
        </motion.div>
      </div>
    </div>
  )
}
