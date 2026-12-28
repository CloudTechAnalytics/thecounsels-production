import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import { usePlanFeature } from '@/features/administration/hooks/use-administration'

/**
 * Where to go after signing in, for people who use both sides of the app:
 * the practice (matters, clients, billing) and HR & Finance.
 *
 * "Uses HR" means running it (HR dashboard, staff, approvals, payroll), not
 * just asking for leave: every member can request leave, and they reach it
 * from the top-bar switch. People who only use one side skip the chooser.
 */
export type StartChoice = 'practice' | 'hr'

const HR_MANAGER_PERMS = ['hr.view_reports', 'staff.manage', 'leave.manage', 'hr_requests.manage', 'payroll.manage', 'funds.approve', 'funds.manage'] as const

export function useWorkspaceAccess() {
  const { activeOrgId } = useAuth()
  const { has, hasAny } = usePermissions()
  const { has: hasFeature, isLoading } = usePlanFeature(activeOrgId)
  const practice = has('dashboard.view')
  const hrModule = hasFeature('hr_module')
  const hrManager = hrModule && hasAny([...HR_MANAGER_PERMS])
  return { loading: isLoading, practice, hrModule, hrManager, both: practice && hrManager }
}

const key = (userId: string | null | undefined) => `counsel.start_choice.${userId ?? 'anon'}`

export function readStartChoice(userId: string | null | undefined): StartChoice | null {
  const v = localStorage.getItem(key(userId))
  return v === 'practice' || v === 'hr' ? v : null
}

export function saveStartChoice(userId: string | null | undefined, choice: StartChoice | null) {
  if (choice) localStorage.setItem(key(userId), choice)
  else localStorage.removeItem(key(userId))
}

export const START_PATH: Record<StartChoice, string> = { practice: '/', hr: '/hr' }
