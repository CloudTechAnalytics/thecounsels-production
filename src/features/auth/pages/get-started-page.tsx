import * as React from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Briefcase, Users } from 'lucide-react'
import { ChoiceCard, SplitShell } from '@/shared/components/split-shell'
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
    text: 'Staff records, reporting lines, leave, onboarding and HR requests for your firm’s team.',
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
 * after sign-up (practice dashboard or HR workspace). Both trial on the
 * normal trial plan (Professional, 0257). Step 2 is the normal sign-up form. Split-screen: brand panel left, the choice right.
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
    <SplitShell
      headline="Everything your law firm runs on, in one place."
      text="Your cases and court dates, your clients and billing, and the people who do the work. Free for 30 days, no card required."
    >
      <div className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Try The Counsel free</p>
        <h1 className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-4xl">Choose how to get started</h1>
        <Steps />
      </div>

      <div className="mt-7 space-y-4">
        {DOORS.map((d) => (
          <ChoiceCard
            key={d.door}
            chip={d.chip}
            icon={d.icon}
            title={d.title}
            text={d.text}
            action={<Button onClick={() => choose(d.door)}>Start free trial <ArrowRight className="h-4 w-4" /></Button>}
          />
        ))}
      </div>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        Both give your firm the same workspace. You can move between your practice and HR at any time.
      </p>
      <p className="mt-2 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link to="/auth/login" className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
    </SplitShell>
  )
}
