import { useLocation, useNavigate } from 'react-router-dom'
import { Briefcase, Users2 } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePlanFeature } from '@/features/administration/hooks/use-administration'
import { useHrWaiting } from '@/features/hr/components/hr-workspace-entry'
import { useBackToWorkspaceTarget } from '@/shared/hooks/use-back-to-workspace-target'
import { Button } from '@/shared/components/ui/button'

/**
 * Top-bar switch between the practice and HR & Finance (replaces the old
 * "HR & Finance" sidebar item). Outside HR it carries the number of things
 * waiting in HR; inside HR it reads "Practice" and goes back.
 */
export function WorkspaceSwitch() {
  const { activeOrgId } = useAuth()
  const { has: hasFeature } = usePlanFeature(activeOrgId)
  const location = useLocation()
  const navigate = useNavigate()
  const back = useBackToWorkspaceTarget()
  const inHr = location.pathname.startsWith('/hr')
  if (!inHr && !hasFeature('hr_module')) return null
  return inHr ? (
    <Button variant="outline" size="sm" className="h-9 gap-1.5 rounded-full" onClick={() => navigate(back)} title="Go to your practice">
      <Briefcase className="h-4 w-4" />
      <span className="hidden xl:inline">Practice</span>
    </Button>
  ) : (
    <HrButton onClick={() => navigate('/hr')} />
  )
}

function HrButton({ onClick }: { onClick: () => void }) {
  const { count, title } = useHrWaiting()
  return (
    <Button
      variant="outline"
      size="sm"
      className="relative h-9 gap-1.5 rounded-full"
      onClick={onClick}
      title={title ? `HR & Finance: ${title}` : 'Go to HR & Finance'}
      aria-label={count ? `HR & Finance, ${count} waiting` : 'HR & Finance'}
    >
      <Users2 className="h-4 w-4" />
      <span className="hidden xl:inline">HR &amp; Finance</span>
      {count > 0 && (
        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Button>
  )
}
