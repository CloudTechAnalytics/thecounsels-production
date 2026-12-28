import * as React from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Briefcase, Users } from 'lucide-react'
import { GetStartedShell } from '@/shared/components/get-started-shell'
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

/**
 * /get-started — the first step of a free trial: two ways into the SAME
 * product for law firms (0256). The choice only decides the first screen
 * after sign-up (practice dashboard or HR workspace) and, for HR, that the
 * trial runs on Business so every HR module is open. Step 2 is the normal
 * sign-up form.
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
    <GetStartedShell
      title="Try The Counsel free"
      stepLabel="Choose how to get started"
      stepDescription="30 days free, no card required"
      step={0}
      totalSteps={2}
      maxWidthClassName="max-w-xl"
    >
      <div className="space-y-4">
        {DOORS.map((d) => (
          <div key={d.door} className="rounded-xl border border-border bg-card p-5 text-left shadow-sm sm:p-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium">
              <d.icon className="h-3.5 w-3.5 text-primary" /> {d.chip}
            </span>
            <h2 className="mt-3 font-display text-xl font-semibold">{d.title}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{d.text}</p>
            <Button className="mt-4" onClick={() => choose(d.door)}>
              Start free trial <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        ))}

        <p className="pt-2 text-center text-xs text-muted-foreground">
          Both give your firm the same workspace. You can move between your practice and HR at any time.
        </p>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link to="/auth/login" className="font-medium text-primary hover:underline">Sign in</Link>
        </p>
      </div>
    </GetStartedShell>
  )
}
