import * as React from 'react'
import { format } from 'date-fns'
import { CalendarClock } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import {
  useMyLeaveRequests, useMyLeaveSummary, useCancelLeaveRequest,
  useAllLeaveRequests, useReviewLeaveRequest, useLeaveTypes,
} from '@/features/hr/hooks/use-hr'
import { LEAVE_STATUS_META } from '@/features/hr/types'
import { LeaveRequestDialog } from '@/features/hr/components/leave-request-dialog'
import { PageHeader } from '@/shared/components/page-header'
import { Card } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { cn } from '@/shared/lib/utils'
import { useApprovalRights } from '@/features/hr/hooks/use-approval-rules'
import { useMyReports } from '@/features/hr/hooks/use-my-reports'

/** Every configured leave type, always — not just ones you've already
 * used — so a firm can see the full policy (Annual/Sick/Maternity/etc.)
 * at a glance the way a paper leave register would, right beside where
 * they'd actually request one. */
function LeaveSummaryTable() {
  const { activeOrgId, userId } = useAuth()
  const { data: summary, isLoading } = useMyLeaveSummary(activeOrgId, userId)
  // "Earned" only means something for leave that builds up monthly — without
  // it the narrow card keeps "Available" (the number people want) in view.
  const anyAccrues = (summary ?? []).some((s) => s.accrues)
  const th = 'pb-2 pl-2 text-right font-medium whitespace-nowrap'
  const td = 'py-2 pl-2 text-right tabular-nums text-muted-foreground'

  return (
    <Card className="overflow-hidden p-5">
      <p className="font-display text-base font-semibold">My leave balance</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{new Date().getFullYear()}</p>
      <div className="mt-4 overflow-x-auto">
        {isLoading ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : summary && summary.length > 0 ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="pb-2 font-medium">Leave type</th>
                <th className={th} title="Days per year">Per yr</th>
                {anyAccrues && <th className={th}>Earned</th>}
                <th className={th}>Taken</th>
                <th className={th}>Pending</th>
                <th className={cn(th, 'text-foreground')}>Available</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((s) => (
                <tr key={s.leaveTypeId} className="border-b border-border/60 last:border-0">
                  <td className="py-2 pr-2">{s.name}</td>
                  <td className={td}>{s.limit}</td>
                  {anyAccrues && <td className={td} title={s.accrues ? 'Earned monthly through the year' : undefined}>{s.accrues ? s.accrued : '—'}</td>}
                  <td className={td}>{s.taken}</td>
                  <td className={td}>{s.pending || '—'}</td>
                  <td className="py-2 pl-2 text-right tabular-nums font-medium">{s.balance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">No leave types configured yet.</p>
        )}
      </div>
    </Card>
  )
}

function MyLeaveTab() {
  const { activeOrgId, userId } = useAuth()
  const { data: requests, isLoading } = useMyLeaveRequests(activeOrgId, userId)
  const { data: leaveTypes } = useLeaveTypes(activeOrgId)
  const cancel = useCancelLeaveRequest(activeOrgId)
  const typeName = (id: string) => leaveTypes?.find((t) => t.id === id)?.name ?? 'Leave'

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="p-5 lg:col-span-2">
        <div className="mb-4 flex items-center justify-between">
          <p className="font-display text-base font-semibold">My leave requests</p>
          <LeaveRequestDialog />
        </div>
        {isLoading ? (
          <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        ) : requests && requests.length > 0 ? (
          <ul className="divide-y divide-border">
            {requests.map((r) => {
              const meta = LEAVE_STATUS_META[r.status]
              return (
                <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{typeName(r.leave_type_id)} · {r.days} day{r.days === 1 ? '' : 's'}</p>
                    <p className="text-xs text-muted-foreground">{format(new Date(r.start_date), 'MMM d')} – {format(new Date(r.end_date), 'MMM d, yyyy')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      {r.reviewer_name && r.reviewed_at && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          by {r.reviewer_name} · {format(new Date(r.reviewed_at), 'MMM d, yyyy')}
                        </p>
                      )}
                    </div>
                    {r.status === 'pending' && (
                      <Button
                        variant="ghost" size="sm"
                        onClick={async () => {
                          try { await cancel.mutateAsync(r.id); toast.success('Request cancelled') }
                          catch (err) { toast.error('Could not cancel', { description: errorMessage(err) }) }
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">No leave requests yet.</p>
        )}
      </Card>

      <LeaveSummaryTable />
    </div>
  )
}

function TeamLeaveTab() {
  const { activeOrgId, userId } = useAuth()
  const { data: requests, isLoading } = useAllLeaveRequests(activeOrgId)
  const { data: leaveTypes } = useLeaveTypes(activeOrgId)
  const review = useReviewLeaveRequest(activeOrgId)
  const { can } = useApprovalRights()
  const { reportUserIds } = useMyReports()
  const typeName = (id: string) => leaveTypes?.find((t) => t.id === id)?.name ?? 'Leave'

  const act = async (id: string, approve: boolean) => {
    try {
      await review.mutateAsync({ id, approve })
      toast.success(approve ? 'Leave approved' : 'Leave rejected')
    } catch (err) {
      toast.error('Action failed', { description: errorMessage(err) })
    }
  }

  return (
    <Card className="overflow-hidden">
      {isLoading ? (
        <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : requests && requests.length > 0 ? (
        <ul className="divide-y divide-border">
          {requests.map((r) => {
            const meta = LEAVE_STATUS_META[r.status]
            return (
              <li key={r.id} className={cn('flex items-center justify-between gap-3 p-4', r.status === 'pending' && 'bg-primary/5')}>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{r.requester_name ?? 'Someone'} — {typeName(r.leave_type_id)}</p>
                  <p className="text-xs text-muted-foreground">
                    {format(new Date(r.start_date), 'MMM d')} – {format(new Date(r.end_date), 'MMM d, yyyy')} · {r.days} day{r.days === 1 ? '' : 's'}
                    {r.reason ? ` · "${r.reason}"` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {r.status === 'pending' && r.user_id !== userId && (can('leave') || reportUserIds.has(r.user_id)) ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => act(r.id, false)}>Reject</Button>
                      <Button size="sm" onClick={() => act(r.id, true)}>Approve</Button>
                    </>
                  ) : (
                    <div className="text-right">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      {r.reviewer_name && r.reviewed_at && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          by {r.reviewer_name} · {format(new Date(r.reviewed_at), 'MMM d, yyyy')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">No leave requests from the team yet.</p>
      )}
    </Card>
  )
}

export function LeavePage() {
  const { has } = usePermissions()
  const { isLineManager } = useMyReports()
  // HR sees the firm's (branch's) leave; a line manager sees their own team's.
  const canManage = has('leave.manage') || isLineManager
  const [tab, setTab] = React.useState<'mine' | 'team'>('mine')

  return (
    <div>
      <PageHeader title="Leave" description="Request time off and track approvals." />
      {canManage && (
        <div className="mb-4 flex rounded-lg border border-border p-0.5 w-fit">
          {(['mine', 'team'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                tab === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t === 'mine' ? 'My Leave' : has('leave.manage') ? 'Team Leave' : 'My Team'}
            </button>
          ))}
        </div>
      )}
      {tab === 'mine' || !canManage ? <MyLeaveTab /> : <TeamLeaveTab />}
      {!canManage && (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock className="h-3.5 w-3.5" /> Your line manager approves your leave.
        </p>
      )}
    </div>
  )
}
