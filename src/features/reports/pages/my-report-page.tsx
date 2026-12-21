import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { format, startOfMonth, subMonths } from 'date-fns'
import { Download, Printer, Gavel, CheckSquare, Clock, Briefcase } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import { loadMonthlyReport, monthlyReportDocument, monthlyReportPdf, printMonthlyReport } from '@/features/reports/lib/monthly-report'
import { HEARING_TYPE_LABEL, downloadFile } from '@/features/reports/lib/report-kit'
import { supabase } from '@/shared/lib/supabase'
import { getSignatures, openBlankPrintWindow } from '@/shared/lib/signatures'
import { PageHeader } from '@/shared/components/page-header'
import { Card } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { Badge } from '@/shared/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'

const REMARKS_KEY = 'monthly-report-remarks'

/** "My monthly report" — pick a month, add remarks, download a signed PDF. */
export function MyReportPage() {
  const { activeOrgId, activeMembership, userId } = useAuth()
  const { has } = usePermissions()
  // Reporting on someone else is for people who oversee others' work.
  const canPickStaff = has('matters.view_all') || has('hr.view_reports')

  const months = React.useMemo(() => Array.from({ length: 12 }, (_, i) => startOfMonth(subMonths(new Date(), i))), [])
  // Early in a month you're usually reporting on the one just gone.
  const [monthKey, setMonthKey] = React.useState(() => format(months[new Date().getDate() <= 10 ? 1 : 0], 'yyyy-MM'))
  const month = months.find((m) => format(m, 'yyyy-MM') === monthKey) ?? months[0]
  const [personId, setPersonId] = React.useState<string | null>(null)
  const who = personId ?? userId
  const isSelf = who === userId

  // Remarks are saved to the person's account (0241), one per month, so they
  // follow them to any device and reach a manager who runs their report.
  const monthIso = `${monthKey}-01`
  const remarksKey = `${who}:${monthKey}`
  const remarksQ = useQuery({
    queryKey: ['report-remarks', activeOrgId, who, monthIso],
    enabled: Boolean(activeOrgId && who),
    queryFn: async () => {
      const { data, error } = await supabase.from('monthly_report_remarks').select('remarks, updated_at')
        .eq('organization_id', activeOrgId!).eq('user_id', who!).eq('month', monthIso).maybeSingle()
      if (error) throw error
      return data
    },
  })
  const [remarks, setRemarks] = React.useState('')
  const [saveState, setSaveState] = React.useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const loadedKey = React.useRef<string | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const persist = React.useCallback(async (org: string, user: string, m: string, text: string) => {
    setSaveState('saving')
    const { error } = await supabase.from('monthly_report_remarks')
      .upsert({ organization_id: org, user_id: user, month: m, remarks: text }, { onConflict: 'organization_id,user_id,month' })
    setSaveState(error ? 'error' : 'saved')
  }, [])

  React.useEffect(() => {
    if (!remarksQ.isSuccess || loadedKey.current === remarksKey) return
    loadedKey.current = remarksKey
    setSaveState('idle')
    let text = remarksQ.data?.remarks ?? ''
    // Carry over anything typed before remarks were saved to the account.
    if (isSelf && !remarksQ.data && activeOrgId && who) {
      try {
        const legacy = localStorage.getItem(`${REMARKS_KEY}:${who}:${monthKey}`)
        if (legacy?.trim()) { text = legacy; void persist(activeOrgId, who, monthIso, legacy) }
        localStorage.removeItem(`${REMARKS_KEY}:${who}:${monthKey}`)
      } catch { /* storage unavailable */ }
    }
    setRemarks(text)
  }, [remarksQ.isSuccess, remarksQ.data, remarksKey, isSelf, activeOrgId, who, monthKey, monthIso, persist])

  const saveRemarks = (v: string) => {
    setRemarks(v)
    if (!isSelf || !activeOrgId || !who) return
    setSaveState('saving')
    if (timer.current) clearTimeout(timer.current)
    const [org, user, m] = [activeOrgId, who, monthIso]
    timer.current = setTimeout(() => { timer.current = null; void persist(org, user, m, v) }, 700)
  }

  const { data: staff } = useQuery({
    queryKey: ['report-staff', activeOrgId],
    enabled: Boolean(activeOrgId && canPickStaff),
    queryFn: async () => {
      const { data } = await supabase.from('memberships').select('user_id, profile:profiles!memberships_user_id_fkey(full_name, email)')
        .eq('organization_id', activeOrgId!).eq('status', 'active')
      return ((data ?? []) as unknown as { user_id: string; profile: { full_name: string | null; email: string | null } | null }[])
        .map((m) => ({ id: m.user_id, name: m.profile?.full_name || m.profile?.email || 'Staff member' }))
        .sort((a, b) => a.name.localeCompare(b.name))
    },
  })

  const { data, isLoading, error } = useQuery({
    queryKey: ['monthly-report', activeOrgId, who, monthKey],
    enabled: Boolean(activeOrgId && who),
    queryFn: () => loadMonthlyReport(activeOrgId!, who!, month),
  })

  const [busy, setBusy] = React.useState<'pdf' | 'print' | null>(null)
  const build = async () => {
    const sigs = who ? await getSignatures([who]) : {}
    return monthlyReportDocument(data!, activeMembership!.organization, remarks, who ? sigs[who] : null)
  }
  const download = async () => {
    if (!data || !activeMembership) return
    setBusy('pdf')
    try {
      const { blob, name } = await monthlyReportPdf(await build(), data)
      downloadFile(blob, name)
      toast.success('Report downloaded')
    } catch (err) {
      toast.error('Could not create the report', { description: errorMessage(err) })
    } finally { setBusy(null) }
  }
  const print = async () => {
    if (!data || !activeMembership) return
    const win = openBlankPrintWindow()
    setBusy('print')
    try { printMonthlyReport(await build(), win) } catch (err) {
      win?.close()
      toast.error('Could not create the report', { description: errorMessage(err) })
    } finally { setBusy(null) }
  }

  const adjourned = data?.appearances.filter((a) => a.adjournedTo || a.hearing.status === 'adjourned').length ?? 0
  const tiles = data ? [
    { icon: Briefcase, label: 'Matters worked on', value: data.activeMatterIds.length },
    { icon: Gavel, label: 'Court sittings', value: data.appearances.length, sub: adjourned ? `${adjourned} adjourned` : undefined },
    { icon: CheckSquare, label: 'Tasks completed', value: data.tasksDone.length },
    { icon: Clock, label: 'Hours recorded', value: (data.time.minutes / 60).toFixed(1) },
  ] : []

  return (
    <div className="min-w-0">
      <PageHeader
        title="Monthly report"
        description="Your month in one signed document: the matters you handled, what happened in court, tasks done and time recorded. Pick a month, add your remarks, download."
      />

      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[220px_260px_1fr] lg:items-end">
        <div className="min-w-0 space-y-1.5">
          <Label className="text-xs">Month</Label>
          <Select value={monthKey} onValueChange={setMonthKey}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {months.map((m) => <SelectItem key={m.toISOString()} value={format(m, 'yyyy-MM')}>{format(m, 'MMMM yyyy')}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {canPickStaff && (
          <div className="min-w-0 space-y-1.5">
            <Label className="text-xs">Staff member</Label>
            <Select value={who ?? ''} onValueChange={(v) => setPersonId(v === userId ? null : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(staff ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.id === userId ? `${s.name} (me)` : s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-1 lg:justify-end">
          <Button variant="outline" onClick={print} disabled={!data || busy !== null}>
            <Printer className="h-4 w-4" /> {busy === 'print' ? 'Preparing…' : 'Print'}
          </Button>
          <Button onClick={download} disabled={!data || busy !== null}>
            <Download className="h-4 w-4" /> {busy === 'pdf' ? 'Creating PDF…' : 'Download PDF'}
          </Button>
        </div>
      </Card>

      {error ? (
        <Card className="p-6 text-sm text-destructive">Could not load this month: {errorMessage(error)}</Card>
      ) : isLoading || !data ? (
        <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
          <div className="space-y-4 lg:col-span-2">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {tiles.map((t) => (
                <Card key={t.label} className="p-4">
                  <t.icon className="h-4 w-4 text-primary" />
                  <p className="mt-2 font-display text-2xl font-semibold tabular-nums">{t.value}</p>
                  <p className="text-xs text-muted-foreground">{t.label}</p>
                  {t.sub && <p className="text-xs text-warning">{t.sub}</p>}
                </Card>
              ))}
            </div>

            <Card className="p-4 sm:p-5">
              <p className="font-display text-base font-semibold">Matters handled in {format(month, 'MMMM')}</p>
              {data.activeMatterIds.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No matter activity recorded {isSelf ? 'for you' : ''} this month.</p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {data.activeMatterIds.map((id) => {
                    const m = data.matters.get(id)!
                    const sittings = data.appearances.filter((a) => a.hearing.matter_id === id)
                    const done = data.tasksDone.filter((t) => t.matter_id === id).length
                    const mins = data.time.byMatter.get(id) ?? 0
                    const noteCount = data.notes.filter((n) => n.matter_id === id).length
                    return (
                      <li key={id} className="py-3">
                        <p className="text-sm font-medium">{m.title}</p>
                        <p className="text-xs text-muted-foreground">{[m.matter_number, m.client?.display_name].filter(Boolean).join(' · ')}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {sittings.map((a, i) => {
                            const adj = a.adjournedTo || a.hearing.status === 'adjourned'
                            return (
                              <Badge key={i} variant={adj ? 'warning' : a.hearing.status === 'held' ? 'success' : 'muted'}>
                                {format(new Date(a.date), 'd MMM')} {HEARING_TYPE_LABEL[a.hearing.type] ?? 'Hearing'}: {adj ? `adjourned${a.adjournedTo ? ` to ${format(new Date(a.adjournedTo), 'd MMM')}` : ''}` : a.hearing.status}
                              </Badge>
                            )
                          })}
                          {done > 0 && <Badge variant="muted">{done} task{done === 1 ? '' : 's'} done</Badge>}
                          {noteCount > 0 && <Badge variant="muted">{noteCount} note{noteCount === 1 ? '' : 's'}</Badge>}
                          {mins > 0 && <Badge variant="muted">{(mins / 60).toFixed(1)}h</Badge>}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="p-4 sm:p-5">
              <div className="flex items-baseline justify-between gap-2">
                <Label htmlFor="remarks" className="font-display text-base font-semibold">Remarks</Label>
                {isSelf && saveState !== 'idle' && (
                  <span className={saveState === 'error' ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
                    {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : 'Not saved — check your connection'}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {isSelf
                  ? 'Anything the numbers don’t show: challenges, wins, what you need, plans for next month. Saved to your account as you type.'
                  : `${data.person.name}’s own remarks for this month. Only they can change them.`}
              </p>
              <Textarea id="remarks" rows={8} className="mt-3" value={remarks} readOnly={!isSelf}
                onChange={(e) => saveRemarks(e.target.value)}
                onBlur={() => { if (timer.current && activeOrgId && who) { clearTimeout(timer.current); timer.current = null; void persist(activeOrgId, who, monthIso, remarks) } }}
                placeholder={isSelf ? 'e.g. Secured an interim injunction in Eko Atlantic. Two matters were adjourned because the court did not sit…' : 'No remarks written for this month.'} />
            </Card>
            <Card className="p-4 text-sm sm:p-5">
              <p className="font-display text-base font-semibold">Next month</p>
              <p className="mt-1 text-muted-foreground">
                {data.upcoming.length} hearing{data.upcoming.length === 1 ? '' : 's'} in the diary · {data.tasksOpen.length} open task{data.tasksOpen.length === 1 ? '' : 's'}
              </p>
              {data.person.manager && <p className="mt-3 text-xs text-muted-foreground">The PDF has a “Reviewed by” line for {data.person.manager.name}.</p>}
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
