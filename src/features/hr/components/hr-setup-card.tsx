import * as React from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, Circle, X } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import { supabase } from '@/shared/lib/supabase'
import { Card } from '@/shared/components/ui/card'
import { Progress } from '@/shared/components/ui/progress'
import { cn } from '@/shared/lib/utils'

/** Live counts behind the HR setup steps — nothing stored, always accurate. */
function useHrSetup(organizationId: string | null) {
  return useQuery({
    queryKey: ['hr', 'setup', organizationId],
    enabled: Boolean(organizationId),
    queryFn: async () => {
      const [staff, lines, members] = await Promise.all([
        supabase.from('employees').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId!),
        supabase.from('employees').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId!).not('manager_employee_id', 'is', null),
        supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId!),
      ])
      return { staff: staff.count ?? 0, lines: lines.count ?? 0, members: members.count ?? 0 }
    },
  })
}

/**
 * HR setup steps, shown at the top of the HR Overview for a firm that signed
 * up through the HR door (/get-started, 0256). Same pattern as the practice
 * OnboardingChecklistCard: skippable, derived from live counts, and each step
 * only shown to someone who can do it.
 */
export function HrSetupCard() {
  const { activeOrgId, activeMembership } = useAuth()
  const { has } = usePermissions()
  const dismissKey = `counsel.hr_setup_dismissed.${activeOrgId}`
  const [dismissed, setDismissed] = React.useState(() => localStorage.getItem(dismissKey) === '1')
  const show = activeMembership?.organization.signup_door === 'hr' && !dismissed
  const { data } = useHrSetup(show ? activeOrgId : null)

  if (!show || !data) return null

  const items = [
    { label: 'Add your staff', done: data.staff >= 2, to: '/hr/employees', visible: has('staff.manage') },
    { label: 'Set who reports to whom', done: data.lines > 0, to: '/hr/team-structure', visible: has('staff.manage') || has('departments.manage') },
    { label: 'Invite your team to sign in', done: data.members >= 2, to: '/administration', visible: has('members.manage') },
  ].filter((i) => i.visible)

  if (items.length === 0 || items.every((i) => i.done)) return null
  const doneCount = items.filter((i) => i.done).length

  return (
    <Card className="relative mb-6 p-5">
      <button
        onClick={() => {
          localStorage.setItem(dismissKey, '1')
          setDismissed(true)
        }}
        aria-label="Dismiss HR setup"
        className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 pr-6">
        <div>
          <p className="font-display text-base font-semibold">Set up HR for your firm</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            A few quick steps. Your matters, clients and billing are here too: open your profile menu and choose Back to Workspace.
          </p>
        </div>
        <span className="shrink-0 pt-0.5 text-xs font-medium text-muted-foreground">
          {doneCount} of {items.length} done
        </span>
      </div>
      <Progress value={Math.round((doneCount / items.length) * 100)} tone="success" className="mt-4" />
      <div className="mt-4 flex flex-wrap gap-2">
        {items.map((item) => {
          const chip = (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                item.done
                  ? 'border-success/30 bg-success/10 text-success'
                  : 'border-border text-foreground hover:border-primary/40 hover:bg-primary/5',
              )}
            >
              {item.done ? <Check className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5 text-muted-foreground" />}
              {item.label}
            </span>
          )
          return item.done ? <React.Fragment key={item.label}>{chip}</React.Fragment> : <Link key={item.label} to={item.to}>{chip}</Link>
        })}
      </div>
    </Card>
  )
}
