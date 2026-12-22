import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isToday,
  addMonths,
  format,
} from 'date-fns'
import { ChevronLeft, ChevronRight, Plus, CalendarDays, CheckSquare, Gavel, CalendarClock } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import { useHearings } from '@/features/hearings/hooks/use-hearings'
import { HearingFormDialog } from '@/features/hearings/components/hearing-form-dialog'
import { HEARING_STATUS_META, type HearingRow } from '@/features/hearings/types'
import { isMatterClosed } from '@/features/matters/types'
import { useTasks } from '@/features/tasks/hooks/use-tasks'
import { TASK_STATUS_META, type TaskRow } from '@/features/tasks/types'
import { useAppointments } from '@/features/appointments/hooks/use-appointments'
import { AppointmentFormDialog } from '@/features/appointments/components/appointment-form-dialog'
import { APPOINTMENT_STATUS_META, type AppointmentRow } from '@/features/appointments/types'
import { PageHeader } from '@/shared/components/page-header'
import { Card } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { toast } from '@/shared/components/ui/sonner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { cn } from '@/shared/lib/utils'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** A day cell's contents, merging hearings and task due dates into one sortable, renderable shape. */
type DayItem =
  | { kind: 'hearing'; id: string; time: string; title: string; sortKey: string; data: HearingRow }
  | { kind: 'task'; id: string; time: string; title: string; sortKey: string; data: TaskRow }
  | { kind: 'appointment'; id: string; time: string; title: string; sortKey: string; data: AppointmentRow }

export function CalendarPage() {
  const { activeOrgId, userId } = useAuth()
  const { has } = usePermissions()
  const navigate = useNavigate()
  const [cursor, setCursor] = React.useState(() => startOfMonth(new Date()))
  const [view, setView] = React.useState<'month' | 'agenda'>('month')
  const [formOpen, setFormOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<HearingRow | null>(null)
  const [presetDate, setPresetDate] = React.useState<string | undefined>()
  const [apptFormOpen, setApptFormOpen] = React.useState(false)
  const [apptEditing, setApptEditing] = React.useState<AppointmentRow | null>(null)
  const [apptPresetDate, setApptPresetDate] = React.useState<string | undefined>()

  const gridStart = startOfWeek(startOfMonth(cursor))
  const gridEnd = endOfWeek(endOfMonth(cursor))
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd })

  const { data } = useHearings(activeOrgId, { from: gridStart.toISOString(), to: gridEnd.toISOString() })
  // Every open task with a due date — cheap enough for a firm's task volume,
  // and shares its cache with the Tasks page's own unfiltered query.
  const { data: taskData } = useTasks(activeOrgId, {}, userId)
  const { data: apptData } = useAppointments(activeOrgId, { from: gridStart.toISOString(), to: gridEnd.toISOString() })
  const canCreate = has('hearings.create')
  const canCreateAppt = has('appointments.create')

  const byDay = React.useMemo(() => {
    const map = new Map<string, DayItem[]>()
    const push = (key: string, item: DayItem) => {
      const arr = map.get(key) ?? []
      arr.push(item)
      map.set(key, arr)
    }
    for (const h of data ?? []) {
      // Resolved hearings (held/cancelled) shouldn't linger on the calendar
      // — same "resolved work disappears" expectation tasks get below.
      // A closed matter's hearing is the same category: dead weight on
      // "what's happening", not something to hunt through here (its full
      // history stays on the matter's own Hearings tab).
      if (h.status === 'held' || h.status === 'cancelled') continue
      if (h.matter && isMatterClosed(h.matter.status)) continue
      const key = format(new Date(h.hearing_at), 'yyyy-MM-dd')
      push(key, { kind: 'hearing', id: h.id, time: format(new Date(h.hearing_at), 'HH:mm'), title: h.title, sortKey: h.hearing_at, data: h })
    }
    for (const t of taskData ?? []) {
      // due_date is a plain date (no time component) — every task due that
      // day sorts after the day's timed hearings, alphabetically among themselves.
      if (!t.due_date || t.status === 'cancelled' || t.status === 'done') continue
      if (t.matter && isMatterClosed(t.matter.status)) continue
      push(t.due_date, { kind: 'task', id: t.id, time: '', title: t.title, sortKey: t.due_date + 'T23:59:59', data: t })
    }
    for (const a of apptData ?? []) {
      // Same "resolved work disappears" rule as hearings.
      if (a.status === 'completed' || a.status === 'cancelled' || a.status === 'no_show') continue
      if (a.matter && isMatterClosed(a.matter.status)) continue
      const key = format(new Date(a.appointment_at), 'yyyy-MM-dd')
      push(key, { kind: 'appointment', id: a.id, time: format(new Date(a.appointment_at), 'HH:mm'), title: a.title, sortKey: a.appointment_at, data: a })
    }
    for (const items of map.values()) items.sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    return map
  }, [data, taskData, apptData])

  const openHearing = (h: HearingRow) => {
    // No leadership bypass on hearings once the matter is closed (unlike
    // the matter itself) — RLS blocks the save for everyone, so don't
    // even offer the edit form.
    if (h.matter && isMatterClosed(h.matter.status)) {
      toast.info('This hearing is on a closed matter and can no longer be edited.')
      return
    }
    setEditing(h)
    setPresetDate(undefined)
    setFormOpen(true)
  }
  // Tasks aren't edited on the calendar — clicking one opens that task's own
  // page, not the whole task list.
  const openTask = (id: string) => navigate(`/tasks/${id}`)
  // A busy day shows three items; "+N more" expands that day to all of them.
  const [expandedDay, setExpandedDay] = React.useState<string | null>(null)
  const openAppointment = (a: AppointmentRow) => {
    if (a.matter && isMatterClosed(a.matter.status)) {
      toast.info('This appointment is on a closed matter and can no longer be edited.')
      return
    }
    setApptEditing(a)
    setApptPresetDate(undefined)
    setApptFormOpen(true)
  }
  const openNewOn = (day: Date) => {
    if (!canCreate) return
    setEditing(null)
    const at = new Date(day)
    at.setHours(9, 0, 0, 0)
    setPresetDate(at.toISOString())
    setFormOpen(true)
  }

  const monthItems = React.useMemo(() => {
    const items: DayItem[] = []
    for (const h of data ?? []) {
      if (h.status === 'held' || h.status === 'cancelled') continue
      if (h.matter && isMatterClosed(h.matter.status)) continue
      if (!isSameMonth(new Date(h.hearing_at), cursor)) continue
      items.push({ kind: 'hearing', id: h.id, time: format(new Date(h.hearing_at), 'HH:mm'), title: h.title, sortKey: h.hearing_at, data: h })
    }
    for (const t of taskData ?? []) {
      if (!t.due_date || t.status === 'cancelled' || t.status === 'done') continue
      if (t.matter && isMatterClosed(t.matter.status)) continue
      if (!isSameMonth(new Date(t.due_date + 'T00:00:00'), cursor)) continue
      items.push({ kind: 'task', id: t.id, time: '', title: t.title, sortKey: t.due_date + 'T23:59:59', data: t })
    }
    for (const a of apptData ?? []) {
      if (a.status === 'completed' || a.status === 'cancelled' || a.status === 'no_show') continue
      if (a.matter && isMatterClosed(a.matter.status)) continue
      if (!isSameMonth(new Date(a.appointment_at), cursor)) continue
      items.push({ kind: 'appointment', id: a.id, time: format(new Date(a.appointment_at), 'HH:mm'), title: a.title, sortKey: a.appointment_at, data: a })
    }
    return items.sort((a, b) => a.sortKey.localeCompare(b.sortKey))
  }, [data, taskData, apptData, cursor])

  return (
    <div>
      <PageHeader
        title="Calendar"
        description="Every court date, appearance, and task due date across the firm."
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreateAppt && (
              <Button
                variant="outline"
                onClick={() => { setApptEditing(null); setApptPresetDate(undefined); setApptFormOpen(true) }}
              >
                <CalendarClock /> Appointment
              </Button>
            )}
            {canCreate && (
              <Button onClick={() => { setEditing(null); setPresetDate(undefined); setFormOpen(true) }}>
                <Plus /> Schedule
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setCursor((c) => addMonths(c, -1))} aria-label="Previous month">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" onClick={() => setCursor((c) => addMonths(c, 1))} aria-label="Next month">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <h2 className="ml-2 font-display text-xl font-semibold">{format(cursor, 'MMMM yyyy')}</h2>
          <Button variant="ghost" size="sm" onClick={() => setCursor(startOfMonth(new Date()))}>Today</Button>
        </div>
        <div className="flex rounded-lg border border-border p-0.5">
          {(['month', 'agenda'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn(
                'rounded-md px-3 py-1 text-sm font-medium capitalize transition-colors',
                view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {view === 'month' ? (
        <Card className="overflow-hidden p-0">
          <div className="grid grid-cols-7 border-b border-border bg-muted/40">
            {WEEKDAYS.map((d) => (
              <div key={d} className="px-2 py-2 text-center text-xs font-semibold text-muted-foreground">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day) => {
              const key = format(day, 'yyyy-MM-dd')
              const items = byDay.get(key) ?? []
              const inMonth = isSameMonth(day, cursor)
              const cell = (
                <button
                  key={key}
                  onClick={() => openNewOn(day)}
                  className={cn(
                    'min-h-[104px] border-b border-r border-border p-1.5 text-left align-top transition-colors hover:bg-muted/40',
                    !inMonth && 'bg-muted/20 text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs',
                      isToday(day) && 'bg-primary font-semibold text-primary-foreground',
                    )}
                  >
                    {format(day, 'd')}
                  </span>
                  <div className="mt-1 space-y-1">
                    {(expandedDay === key ? items : items.slice(0, 3)).map((item) => (
                      <div
                        key={`${item.kind}-${item.id}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (item.kind === 'hearing') openHearing(item.data)
                          else if (item.kind === 'appointment') openAppointment(item.data)
                          else openTask(item.id)
                        }}
                        className={cn(
                          'flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-[11px] font-medium',
                          item.kind === 'hearing'
                            ? 'bg-primary/10 text-primary hover:bg-primary/20'
                            : item.kind === 'appointment'
                              ? 'bg-accent/15 text-accent-foreground hover:bg-accent/25'
                              : 'bg-muted text-foreground hover:bg-muted/70',
                        )}
                      >
                        {item.kind === 'hearing' ? (
                          <Gavel className="h-3 w-3 shrink-0" />
                        ) : item.kind === 'appointment' ? (
                          <CalendarClock className="h-3 w-3 shrink-0" />
                        ) : (
                          <CheckSquare className="h-3 w-3 shrink-0" />
                        )}
                        <span className="truncate">{item.time ? `${item.time} ` : ''}{item.title}</span>
                      </div>
                    ))}
                    {items.length > 3 && (
                      <p
                        role="button"
                        onClick={(e) => { e.stopPropagation(); setExpandedDay(expandedDay === key ? null : key) }}
                        className="rounded px-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                      >
                        {expandedDay === key ? 'Show less' : `+${items.length - 3} more`}
                      </p>
                    )}
                  </div>
                </button>
              )
              if (items.length === 0) return cell
              // Hovering a busy day previews everything on it.
              return (
                <Tooltip key={key} delayDuration={250}>
                  <TooltipTrigger asChild>{cell}</TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs p-3">
                    <p className="mb-1.5 text-xs font-semibold">{format(day, 'EEEE d MMMM')}</p>
                    <ul className="space-y-1">
                      {items.map((item) => (
                        <li key={`${item.kind}-${item.id}`} className="flex gap-2 text-xs">
                          <span className="w-10 shrink-0 tabular-nums text-muted-foreground">{item.time || 'Due'}</span>
                          <span className="min-w-0">
                            <span className="font-medium">{item.title}</span>
                            <span className="block text-[11px] text-muted-foreground">
                              {item.kind === 'hearing'
                                ? ['Hearing', item.data.court, item.data.matter?.matter_number].filter(Boolean).join(' · ')
                                : item.kind === 'appointment'
                                  ? ['Appointment', item.data.location].filter(Boolean).join(' · ')
                                  : ['Task', item.data.matter?.matter_number].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">Click an item to open it.</p>
                  </TooltipContent>
                </Tooltip>
              )
            })}
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {monthItems.length > 0 ? (
            monthItems.map((item) => {
              const isHearing = item.kind === 'hearing'
              const isAppointment = item.kind === 'appointment'
              const d =
                item.kind === 'hearing'
                  ? new Date(item.data.hearing_at)
                  : item.kind === 'appointment'
                    ? new Date(item.data.appointment_at)
                    : new Date(item.data.due_date + 'T00:00:00')
              return (
                <Card
                  key={`${item.kind}-${item.id}`}
                  className="flex cursor-pointer items-center gap-4 p-3 hover:border-primary/40"
                  onClick={() => (isHearing ? openHearing(item.data) : isAppointment ? openAppointment(item.data) : openTask(item.id))}
                >
                  <div
                    className={cn(
                      'flex w-14 shrink-0 flex-col items-center rounded-lg py-1.5',
                      isHearing ? 'bg-primary/10 text-primary' : isAppointment ? 'bg-accent/15 text-accent-foreground' : 'bg-muted text-foreground',
                    )}
                  >
                    <span className="text-[10px] font-semibold uppercase">{format(d, 'EEE')}</span>
                    <span className="font-display text-lg font-semibold leading-none">{format(d, 'd')}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {isHearing ? (
                        <Gavel className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      ) : isAppointment ? (
                        <CalendarClock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      ) : (
                        <CheckSquare className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      )}
                      {item.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {isHearing
                        ? `${format(d, 'HH:mm')}${item.data.court ? ` · ${item.data.court}` : ''}`
                        : isAppointment
                          ? `${format(d, 'HH:mm')}${item.data.client ? ` · ${item.data.client.display_name}` : ''}`
                          : ((item.data as TaskRow).matter?.title ?? 'No matter linked')}
                    </p>
                  </div>
                  {isHearing ? (
                    <Badge variant={HEARING_STATUS_META[item.data.status].variant}>{HEARING_STATUS_META[item.data.status].label}</Badge>
                  ) : isAppointment ? (
                    <Badge variant={APPOINTMENT_STATUS_META[item.data.status].variant}>{APPOINTMENT_STATUS_META[item.data.status].label}</Badge>
                  ) : (
                    <Badge variant={TASK_STATUS_META[item.data.status].variant}>{TASK_STATUS_META[item.data.status].label}</Badge>
                  )}
                </Card>
              )
            })
          ) : (
            <Card className="flex flex-col items-center gap-2 px-6 py-16 text-center">
              <CalendarDays className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Nothing scheduled in {format(cursor, 'MMMM')}.</p>
            </Card>
          )}
        </div>
      )}

      <HearingFormDialog hearing={editing} presetDate={presetDate} open={formOpen} onOpenChange={setFormOpen} />
      <AppointmentFormDialog appointment={apptEditing} presetDate={apptPresetDate} open={apptFormOpen} onOpenChange={setApptFormOpen} />
    </div>
  )
}
