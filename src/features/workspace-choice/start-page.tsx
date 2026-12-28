import * as React from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, Briefcase, Users2 } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { useDashboardKpis } from '@/features/dashboard/hooks/use-dashboard-kpis'
import { useHrWaiting } from '@/features/hr/components/hr-workspace-entry'
import {
  START_PATH,
  readStartChoice,
  saveStartChoice,
  useWorkspaceAccess,
  type StartChoice,
} from '@/features/workspace-choice/workspace-choice'
import { ChoiceCard, SplitShell } from '@/shared/components/split-shell'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'

/**
 * /start — right after signing in. Someone who runs both the practice and HR
 * & Finance chooses where to go (and can tick "Always take me here on this
 * device"). Everyone else, or anyone with a remembered choice, goes straight
 * on without seeing it. Change the remembered choice in Profile & account.
 */
export function StartPage() {
  const { userId } = useAuth()
  const access = useWorkspaceAccess()
  const remembered = React.useMemo(() => readStartChoice(userId), [userId])

  if (access.loading) {
    return (
      <div className="mx-auto max-w-md space-y-4 px-5 py-24">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (!access.both) return <Navigate to="/" replace />
  if (remembered) return <Navigate to={START_PATH[remembered]} replace />
  return <Chooser />
}

function Chooser() {
  const { userId, profile, activeOrgId, activeMembership } = useAuth()
  const navigate = useNavigate()
  const [always, setAlways] = React.useState(false)
  const { data: kpis } = useDashboardKpis(activeOrgId)
  const hr = useHrWaiting()
  const firstName = profile?.full_name?.split(' ')[0] ?? 'there'

  const go = (choice: StartChoice) => {
    if (always) saveStartChoice(userId, choice)
    navigate(START_PATH[choice], { replace: true })
  }

  const hearings = kpis?.hearingsThisWeek ?? 0
  return (
    <SplitShell
      logoTo="/"
      headline={`Welcome back, ${firstName}.`}
      text={activeMembership ? `${activeMembership.organization.name}. Pick up where you need to be today.` : undefined}
    >
      <div className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Signed in</p>
        <h1 className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-4xl">Where would you like to go?</h1>
      </div>

      <div className="mt-7 space-y-4">
        <ChoiceCard
          chip="Practice"
          icon={Briefcase}
          title="Your practice"
          text="Matters, clients, court dates, documents and billing."
          note={kpis ? (hearings ? `${hearings} hearing${hearings === 1 ? '' : 's'} this week` : 'No hearings this week') : undefined}
          action={<Button onClick={() => go('practice')}>Open practice <ArrowRight className="h-4 w-4" /></Button>}
        />
        <ChoiceCard
          chip="HR & Finance"
          icon={Users2}
          title="Your people"
          text="Staff, leave, approvals and HR requests."
          note={hr.count ? `${hr.count} waiting for you${hr.title ? `: ${hr.title}` : ''}` : 'Nothing waiting for you'}
          action={<Button onClick={() => go('hr')}>Open HR &amp; Finance <ArrowRight className="h-4 w-4" /></Button>}
        />
      </div>

      <label className="mt-5 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} />
        Always take me here on this device
      </label>
      <p className="mt-2 text-center text-xs text-muted-foreground">
        You can switch any time with the button at the top of the app.
      </p>
    </SplitShell>
  )
}
