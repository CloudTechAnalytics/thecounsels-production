import * as React from 'react'
import { Link } from 'react-router-dom'
import { addDays, differenceInCalendarDays, format, formatDistanceToNowStrict, isToday, isTomorrow } from 'date-fns'
import { AlertTriangle, CheckCircle2, CheckSquare, Gavel, Siren, type LucideIcon } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { useTasks } from '@/features/tasks/hooks/use-tasks'
import { useHearings } from '@/features/hearings/hooks/use-hearings'
import { isMatterClosed } from '@/features/matters/types'
import { usePendingActions } from '@/features/dashboard/components/pending-actions-card'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { cn } from '@/shared/lib/utils'

type Level = 'red' | 'amber'
interface Item {
  key: string
  level: Level
  icon: LucideIcon
  title: string
  detail: string
  to: string
  /** Lower = more urgent, for sorting within a level. */
  rank: number
}

const STALE_DAYS = 3
const SOON_DAYS = 3
const SHOW = 8

/**
 * "Needs attention" — one list of what is overdue or close, coloured by
 * urgency. Red: overdue / today / tomorrow, overdue invoices, approvals
 * waiting more than 3 days. Amber: due within 3 days, hearings this week.
 * Each person only sees their own world — data comes from the same
 * RLS-scoped hooks as the cards below it.
 */
export function NeedsAttentionCard({ overdueInvoices, branchId }: { overdueInvoices?: number; branchId?: string | null }) {
  const { activeOrgId, profile } = useAuth()
  const { data: tasks, isLoading: tl } = useTasks(activeOrgId, { status: 'all', assigneeId: 'me' }, profile?.id ?? null)
  const range = React.useMemo(() => ({ from: new Date().toISOString(), to: addDays(new Date(), 7).toISOString() }), [])
  const { data: hearings, isLoading: hl } = useHearings(activeOrgId, { status: 'scheduled', from: range.from, to: range.to, branchId: branchId ?? undefined })
  const { actions, loading: al } = usePendingActions()

  const items = React.useMemo<Item[]>(() => {
    const out: Item[] = []
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    for (const t of tasks ?? []) {
      if (t.status === 'done' || t.status === 'cancelled' || !t.due_date) continue
      if (t.matter && isMatterClosed(t.matter.status)) continue
      const due = new Date(`${t.due_date}T00:00:00`)
      const days = differenceInCalendarDays(due, today)
      const where = t.matter ? ` · ${t.matter.matter_number ?? t.matter.title}` : ''
      if (days < 0) out.push({ key: `t-${t.id}`, level: 'red', icon: CheckSquare, title: t.title, detail: `Overdue by ${-days} day${days === -1 ? '' : 's'}${where}`, to: '/tasks', rank: days })
      else if (days === 0) out.push({ key: `t-${t.id}`, level: 'red', icon: CheckSquare, title: t.title, detail: `Due today${where}`, to: '/tasks', rank: 0 })
      else if (days <= SOON_DAYS) out.push({ key: `t-${t.id}`, level: 'amber', icon: CheckSquare, title: t.title, detail: `Due ${days === 1 ? 'tomorrow' : format(due, 'EEE d MMM')}${where}`, to: '/tasks', rank: days })
    }

    for (const h of hearings ?? []) {
      const at = new Date(h.hearing_at)
      const when = isToday(at) ? `Today ${format(at, 'HH:mm')}` : isTomorrow(at) ? `Tomorrow ${format(at, 'HH:mm')}` : format(at, 'EEE d MMM, HH:mm')
      const level: Level = isToday(at) || isTomorrow(at) ? 'red' : 'amber'
      const court = h.court ? ` · ${h.court}` : ''
      out.push({ key: `h-${h.id}`, level, icon: Gavel, title: h.title, detail: `${when}${court}`, to: h.matter ? `/matters/${h.matter.id}` : '/hearings', rank: differenceInCalendarDays(at, today) })
    }

    if (overdueInvoices) {
      out.push({ key: 'inv', level: 'red', icon: AlertTriangle, title: `${overdueInvoices} overdue invoice${overdueInvoices === 1 ? '' : 's'}`, detail: 'Unpaid past the due date — follow up with clients', to: '/billing?tab=invoices', rank: -100 })
    }

    for (const a of actions) {
      if (!a.at || a.key === 'inv') continue
      const waited = differenceInCalendarDays(today, new Date(a.at))
      if (waited <= STALE_DAYS) continue
      out.push({ key: `a-${a.key}`, level: 'red', icon: a.icon, title: a.title, detail: `Waiting for you ${formatDistanceToNowStrict(new Date(a.at))} · ${a.detail}`, to: a.to, rank: -waited })
    }

    return out.sort((x, y) => (x.level === y.level ? x.rank - y.rank : x.level === 'red' ? -1 : 1))
  }, [tasks, hearings, actions, overdueInvoices])

  const loading = tl || hl || al
  const red = items.filter((i) => i.level === 'red').length
  const amber = items.length - red
  const shown = items.slice(0, SHOW)

  return (
    <Card className={cn('mb-6 min-w-0 overflow-hidden', red > 0 && 'border-red-300 dark:border-red-500/40')}>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2 whitespace-nowrap text-lg">
          <Siren className={cn('h-4 w-4', red > 0 ? 'text-red-600 dark:text-red-400' : 'text-primary')} /> Needs attention
        </CardTitle>
        {!loading && (
          <div className="flex items-center gap-2 whitespace-nowrap text-xs font-semibold">
            {red > 0 && <span className="rounded-full bg-red-600 px-2.5 py-1 text-white">{red} urgent</span>}
            {amber > 0 && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">{amber} coming up</span>}
          </div>
        )}
      </CardHeader>
      <CardContent className="pt-0">
        {loading ? (
          <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-11 w-full" />)}</div>
        ) : items.length === 0 ? (
          <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> All clear — nothing overdue or due in the next {SOON_DAYS} days.
          </p>
        ) : (
          <>
            <ul className="grid gap-2 md:grid-cols-2 [&>*]:min-w-0">
              {shown.map((i) => (
                <li key={i.key}>
                  <Link
                    to={i.to}
                    className={cn(
                      'flex min-w-0 items-center gap-3 rounded-lg border-l-4 px-3 py-2.5 transition-colors',
                      i.level === 'red'
                        ? 'border-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20'
                        : 'border-amber-500 bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/10 dark:hover:bg-amber-500/20',
                    )}
                  >
                    <i.icon className={cn('h-4 w-4 shrink-0', i.level === 'red' ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400')} />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-sm font-medium', i.level === 'red' && 'text-red-900 dark:text-red-100')}>{i.title}</span>
                      <span className={cn('block truncate text-xs', i.level === 'red' ? 'text-red-700 dark:text-red-300' : 'text-amber-800 dark:text-amber-200')}>{i.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {items.length > SHOW && <p className="mt-2 text-xs text-muted-foreground">And {items.length - SHOW} more — see Tasks, Hearings and Pending actions below.</p>}
          </>
        )}
      </CardContent>
    </Card>
  )
}
