import { addMonths, format } from 'date-fns'
import { supabase } from '@/shared/lib/supabase'
import { esc, facts, letterhead, openPrintDocument, signatureBlock, type PrintDocumentOptions, type PrintFirm } from '@/shared/lib/print-document'
import { printDocumentToPdf } from '@/shared/lib/html-to-pdf'
import { MATTER_STATUS_META } from '@/features/matters/types'
import type { MatterStatus } from '@/shared/types/database.types'
import {
  HEARING_STATUS, HEARING_TYPE_LABEL, REPORT_CSS, dt, hours, multiline, pill, profileNames, safeFileName, splitHearingNotes,
} from '@/features/reports/lib/report-kit'

/**
 * A staff member's monthly work report — "this month I handled these
 * matters; this one was adjourned to…, that one was heard…". Built from
 * what's already in the app (hearings, tasks, time, matter activity), read
 * through the viewer's own access, plus the remarks they type in.
 */

interface MatterLite { id: string; matter_number: string | null; title: string; status: MatterStatus; client: { display_name: string } | null }
interface HearingLite { id: string; matter_id: string | null; title: string; hearing_at: string; type: string; status: string; court: string | null; outcome: string | null; notes: string | null }

export interface Appearance { date: string; hearing: HearingLite; adjournedTo?: string | null; reason?: string | null }

export interface MonthlyReportData {
  person: { id: string; name: string; title: string | null; department: string | null; branch: string | null; staffNo: string | null; manager: { id: string; name: string } | null }
  monthStart: Date
  matters: Map<string, MatterLite>
  appearances: Appearance[]
  tasksDone: { title: string; matter_id: string | null; completed_at: string }[]
  tasksOpen: { title: string; matter_id: string | null; due_date: string | null; priority: string }[]
  time: { minutes: number; billable: number; byMatter: Map<string, number> }
  events: { matter_id: string; kind: string; summary: string; created_at: string }[]
  notes: { matter_id: string; body: string; created_at: string }[]
  appointments: { title: string; appointment_at: string; status: string; matter_id: string | null; client: string | null }[]
  upcoming: HearingLite[]
  activeMatterIds: string[]
  idleMatterIds: string[]
}

const iso = (d: Date) => d.toISOString()
const day = (d: Date) => format(d, 'yyyy-MM-dd')

async function personDetails(orgId: string, userId: string) {
  const [{ data: emp }, names] = await Promise.all([
    supabase.from('employees').select('employee_number, job_title_id, department_id, branch_id, manager_employee_id').eq('organization_id', orgId).eq('user_id', userId).maybeSingle(),
    profileNames([userId]),
  ])
  const [jt, dep, br, mgr, mem] = await Promise.all([
    emp?.job_title_id ? supabase.from('job_titles').select('name').eq('id', emp.job_title_id).maybeSingle() : Promise.resolve({ data: null }),
    emp?.department_id ? supabase.from('departments').select('name').eq('id', emp.department_id).maybeSingle() : Promise.resolve({ data: null }),
    emp?.branch_id ? supabase.from('branches').select('name').eq('id', emp.branch_id).maybeSingle() : Promise.resolve({ data: null }),
    // Staff can't always read their manager's HR record — ask the server who it is.
    (supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: string | null }>)('line_manager_user', { p_org: orgId, p_user: userId }),
    supabase.from('memberships').select('title').eq('organization_id', orgId).eq('user_id', userId).maybeSingle(),
  ])
  const mgrId = mgr.data ?? null
  const mgrName = mgrId ? (await profileNames([mgrId])).get(mgrId) ?? null : null
  return {
    id: userId,
    name: names.get(userId) ?? 'Staff member',
    title: (jt.data as { name: string } | null)?.name ?? (mem.data as { title: string | null } | null)?.title ?? null,
    department: (dep.data as { name: string } | null)?.name ?? null,
    branch: (br.data as { name: string } | null)?.name ?? null,
    staffNo: emp?.employee_number ?? null,
    manager: mgrId && mgrName ? { id: mgrId, name: mgrName } : null,
  }
}

export async function loadMonthlyReport(orgId: string, userId: string, monthStart: Date): Promise<MonthlyReportData> {
  const start = monthStart
  const end = addMonths(start, 1)
  const nextEnd = addMonths(start, 2)

  // Matters this person is on: lead, responsible partner or on the team.
  const [lead, resp, assigned, supporting] = await Promise.all([
    supabase.from('matters').select('id').eq('organization_id', orgId).eq('lead_lawyer_id', userId),
    supabase.from('matters').select('id').eq('organization_id', orgId).eq('responsible_partner_id', userId),
    supabase.from('matter_assignments').select('matter_id').eq('organization_id', orgId).eq('user_id', userId),
    supabase.from('hearing_supporting_lawyers').select('hearing_id').eq('organization_id', orgId).eq('user_id', userId),
  ])
  const myMatterIds = [...new Set([
    ...(lead.data ?? []).map((r) => r.id), ...(resp.data ?? []).map((r) => r.id), ...(assigned.data ?? []).map((r) => r.matter_id),
  ])]
  const supportIds = (supporting.data ?? []).map((r) => r.hearing_id)
  const inList = (ids: string[]) => `(${(ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).slice(0, 300).join(',')})`
  const mine = `assigned_lawyer_id.eq.${userId},matter_id.in.${inList(myMatterIds)},id.in.${inList(supportIds)}`
  const HEARING_COLS = 'id, matter_id, title, hearing_at, type, status, court, outcome, notes'

  const [hearingsRes, upcomingRes, reschedRes, doneRes, openRes, timeRes, eventsRes, apptRes, person, notesRes] = await Promise.all([
    supabase.from('hearings').select(HEARING_COLS).eq('organization_id', orgId).gte('hearing_at', iso(start)).lt('hearing_at', iso(end)).or(mine).order('hearing_at'),
    supabase.from('hearings').select(HEARING_COLS).eq('organization_id', orgId).gte('hearing_at', iso(end)).lt('hearing_at', iso(nextEnd)).neq('status', 'cancelled').or(mine).order('hearing_at'),
    myMatterIds.length
      ? supabase.from('matter_events').select('matter_id, created_at, metadata').eq('kind', 'hearing_rescheduled').in('matter_id', myMatterIds.slice(0, 300)).gte('created_at', iso(start)).lt('created_at', iso(end))
      : Promise.resolve({ data: [] as { matter_id: string; created_at: string; metadata: unknown }[] }),
    supabase.from('tasks').select('title, matter_id, completed_at').eq('organization_id', orgId).eq('status', 'done').gte('completed_at', iso(start)).lt('completed_at', iso(end))
      .or(`completed_by.eq.${userId},assignee_id.eq.${userId}`).order('completed_at'),
    supabase.from('tasks').select('title, matter_id, due_date, priority').eq('organization_id', orgId).eq('assignee_id', userId).in('status', ['todo', 'in_progress'])
      .lt('due_date', day(nextEnd)).order('due_date'),
    supabase.from('time_entries').select('matter_id, minutes, billable').eq('organization_id', orgId).eq('user_id', userId).gte('work_date', day(start)).lt('work_date', day(end)),
    supabase.from('matter_events').select('matter_id, kind, summary, created_at').eq('organization_id', orgId).eq('actor_id', userId).gte('created_at', iso(start)).lt('created_at', iso(end)).order('created_at').limit(400),
    supabase.from('appointments').select('title, appointment_at, status, matter_id, client:clients(display_name)').eq('organization_id', orgId).eq('assigned_to_id', userId)
      .gte('appointment_at', iso(start)).lt('appointment_at', iso(end)).order('appointment_at'),
    personDetails(orgId, userId),
    supabase.from('matter_notes').select('matter_id, body, created_at').eq('organization_id', orgId).eq('author_id', userId)
      .gte('created_at', iso(start)).lt('created_at', iso(end)).order('created_at'),
  ])
  if (hearingsRes.error) throw hearingsRes.error

  // Court appearances: sittings dated this month, plus sittings adjourned this
  // month whose new date has moved out of it (the row now carries the new date).
  const inMonth = (hearingsRes.data ?? []) as HearingLite[]
  const appearances: Appearance[] = inMonth.map((h) => {
    const adj = splitHearingNotes(h.notes).adjournments[0]
    return { date: h.hearing_at, hearing: h, reason: h.status === 'adjourned' && adj ? adj : null }
  })
  const seen = new Set(inMonth.map((h) => h.id))
  const movedIds = [...new Set(((reschedRes.data ?? []) as { metadata: unknown }[])
    .map((e) => (e.metadata as { hearing_id?: string } | null)?.hearing_id).filter((x): x is string => Boolean(x) && !seen.has(x as string)))]
  if (movedIds.length) {
    const { data: moved } = await supabase.from('hearings').select(HEARING_COLS).in('id', movedIds)
    const evDate = new Map(((reschedRes.data ?? []) as { created_at: string; metadata: unknown }[])
      .map((e) => [(e.metadata as { hearing_id?: string } | null)?.hearing_id, e.created_at]))
    for (const h of (moved ?? []) as HearingLite[]) {
      if (h.status === 'cancelled') continue
      appearances.push({ date: evDate.get(h.id) ?? h.hearing_at, hearing: h, adjournedTo: h.hearing_at, reason: splitHearingNotes(h.notes).adjournments[0] ?? null })
    }
  }
  appearances.sort((a, b) => a.date.localeCompare(b.date))

  const byMatter = new Map<string, number>()
  let minutes = 0, billable = 0
  for (const t of timeRes.data ?? []) {
    minutes += t.minutes ?? 0
    if (t.billable) billable += t.minutes ?? 0
    if (t.matter_id) byMatter.set(t.matter_id, (byMatter.get(t.matter_id) ?? 0) + (t.minutes ?? 0))
  }

  const events = ((eventsRes.data ?? []) as { matter_id: string; kind: string; summary: string; created_at: string }[])
  const tasksDone = ((doneRes.data ?? []) as { title: string; matter_id: string | null; completed_at: string }[])
  const tasksOpen = ((openRes.data ?? []) as { title: string; matter_id: string | null; due_date: string | null; priority: string }[])
  const appointments = ((apptRes.data ?? []) as unknown as { title: string; appointment_at: string; status: string; matter_id: string | null; client: { display_name: string } | null }[])
    .map((a) => ({ ...a, client: a.client?.display_name ?? null }))
  const upcoming = (upcomingRes.data ?? []) as HearingLite[]
  const notes = (notesRes.data ?? []) as { matter_id: string; body: string; created_at: string }[]

  const active = new Set<string>()
  appearances.forEach((a) => a.hearing.matter_id && active.add(a.hearing.matter_id))
  tasksDone.forEach((t) => t.matter_id && active.add(t.matter_id))
  byMatter.forEach((_, id) => active.add(id))
  events.forEach((e) => active.add(e.matter_id))
  notes.forEach((n) => active.add(n.matter_id))
  appointments.forEach((a) => a.matter_id && active.add(a.matter_id))

  const needed = [...new Set([...active, ...myMatterIds, ...upcoming.map((h) => h.matter_id), ...tasksOpen.map((t) => t.matter_id)].filter((x): x is string => Boolean(x)))]
  const matters = new Map<string, MatterLite>()
  for (let i = 0; i < needed.length; i += 150) {
    const { data } = await supabase.from('matters').select('id, matter_number, title, status, client:clients(display_name)').in('id', needed.slice(i, i + 150))
    for (const m of (data ?? []) as unknown as MatterLite[]) matters.set(m.id, m)
  }
  const activeMatterIds = [...active].filter((id) => matters.has(id))
  const idleMatterIds = myMatterIds.filter((id) => !active.has(id) && matters.has(id) && !['closed', 'won', 'lost'].includes(matters.get(id)!.status))

  return {
    person, monthStart: start, matters, appearances, tasksDone, tasksOpen, time: { minutes, billable, byMatter },
    events, notes, appointments, upcoming, activeMatterIds, idleMatterIds,
  }
}

/** Matter activity worth reporting in words — hearing/task kinds are
 * covered by their own lines, and system noise is left out. */
// note_added is left out: the notes themselves are shown in full.
const NARRATIVE_KINDS = new Set(['created', 'status_changed', 'document_added', 'matter_closed', 'matter_reopened', 'update'])

export function monthlyReportDocument(d: MonthlyReportData, firm: PrintFirm, remarks: string, signature?: string | null): PrintDocumentOptions {
  const month = format(d.monthStart, 'MMMM yyyy')
  const p = d.person
  const label = (id: string | null) => {
    const m = id ? d.matters.get(id) : null
    return m ? `${m.matter_number ? `${m.matter_number} · ` : ''}${m.title}` : 'No matter'
  }
  const adjourned = d.appearances.filter((a) => a.adjournedTo || a.hearing.status === 'adjourned').length
  const now = new Date()

  const appearanceStatus = (a: Appearance) => {
    if (a.adjournedTo || a.hearing.status === 'adjourned') return HEARING_STATUS.adjourned
    if (a.hearing.status === 'scheduled' && new Date(a.hearing.hearing_at) < now) return { label: 'Not updated', tone: 'grey' as const }
    return HEARING_STATUS[a.hearing.status] ?? { label: a.hearing.status, tone: 'grey' as const }
  }
  const appearanceResult = (a: Appearance) => {
    const bits: string[] = []
    if (a.adjournedTo) bits.push(`Adjourned to <b>${dt(a.adjournedTo, 'd MMM yyyy')}</b>`)
    if (a.hearing.outcome) bits.push(multiline(a.hearing.outcome))
    if (a.reason) bits.push(`<span class="adj">${esc(a.reason)}</span>`)
    return bits.join('<br>') || '<span class="muted">—</span>'
  }

  const matterBlock = (id: string) => {
    const m = d.matters.get(id)!
    const items: string[] = []
    for (const a of d.appearances.filter((x) => x.hearing.matter_id === id)) {
      const st = appearanceStatus(a)
      items.push(`${dt(a.date, 'd MMM')} — ${esc(HEARING_TYPE_LABEL[a.hearing.type] ?? 'Hearing')}${a.hearing.court ? ` at ${esc(a.hearing.court)}` : ''}: <b>${esc(st.label)}</b>${a.adjournedTo ? ` to ${dt(a.adjournedTo, 'd MMM yyyy')}` : ''}${a.hearing.outcome ? `. ${esc(a.hearing.outcome)}` : ''}`)
    }
    for (const t of d.tasksDone.filter((x) => x.matter_id === id)) items.push(`${dt(t.completed_at, 'd MMM')} — Completed: ${esc(t.title)}`)
    for (const a of d.appointments.filter((x) => x.matter_id === id)) items.push(`${dt(a.appointment_at, 'd MMM')} — Meeting: ${esc(a.title)}`)
    for (const e of d.events.filter((x) => x.matter_id === id && NARRATIVE_KINDS.has(x.kind)).slice(0, 8)) items.push(`${dt(e.created_at, 'd MMM')} — ${esc(e.summary)}`)
    const mins = d.time.byMatter.get(id)
    const notes = d.notes.filter((n) => n.matter_id === id)
    return `<div class="matter">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline">
        <div class="t">${esc(m.title)}</div>
        <div>${pill(MATTER_STATUS_META[m.status]?.label ?? m.status, 'grey')}</div>
      </div>
      <div class="m">${esc([m.matter_number, m.client?.display_name].filter(Boolean).join(' · '))}${mins ? ` · ${hours(mins)} recorded` : ''}</div>
      ${items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : notes.length ? '' : '<div class="m" style="margin-top:4px">Time recorded; no other activity logged.</div>'}
      ${notes.map((n) => `<div class="nt"><div class="h">Note · ${dt(n.created_at, 'd MMM')}</div>${multiline(n.body)}</div>`).join('')}
    </div>`
  }

  const body = `
    <section class="parties">
      <div class="party">
        <h2 class="sec" style="margin-top:0">Prepared by</h2>
        <div class="who">${esc(p.name)}</div>
        <div class="sub">${esc([p.title, p.department].filter(Boolean).join(' · '))}</div>
        ${p.branch ? `<div class="sub">${esc(p.branch)}</div>` : ''}
      </div>
      ${facts([
        ['Period', esc(month)],
        ['Staff no.', p.staffNo ? esc(p.staffNo) : null],
        ['Reports to', p.manager ? esc(p.manager.name) : null],
        ['Date', dt(new Date().toISOString())],
      ])}
    </section>

    <div class="tiles">
      <div class="dark"><div class="k">Matters worked on</div><div class="v">${d.activeMatterIds.length}</div><div class="l">${d.idleMatterIds.length} other open on my desk</div></div>
      <div><div class="k">Court sittings</div><div class="v">${d.appearances.length}</div><div class="l">${adjourned} adjourned</div></div>
      <div><div class="k">Tasks completed</div><div class="v">${d.tasksDone.length}</div><div class="l">${d.tasksOpen.length} still open</div></div>
      <div><div class="k">Time recorded</div><div class="v">${hours(d.time.minutes)}</div><div class="l">${hours(d.time.billable)} billable</div></div>
    </div>

    <h2 class="sec">Matters handled</h2>
    ${d.activeMatterIds.length ? d.activeMatterIds.map(matterBlock).join('') : '<div class="empty">No matter activity recorded this month.</div>'}

    <h2 class="sec">Court appearances</h2>
    ${d.appearances.length ? `<table class="lines">
      <thead><tr><th>Date</th><th>Matter</th><th>Sitting</th><th>Status</th><th>Result</th></tr></thead>
      <tbody>${d.appearances.map((a) => {
        const st = appearanceStatus(a)
        return `<tr>
          <td style="white-space:nowrap">${dt(a.date, 'd MMM')}</td>
          <td>${esc(label(a.hearing.matter_id))}</td>
          <td>${esc(HEARING_TYPE_LABEL[a.hearing.type] ?? a.hearing.title)}${a.hearing.court ? `<div class="sub">${esc(a.hearing.court)}</div>` : ''}</td>
          <td>${pill(st.label, st.tone)}</td>
          <td>${appearanceResult(a)}</td>
        </tr>`
      }).join('')}</tbody>
    </table>` : '<div class="empty">No court sittings this month.</div>'}

    ${d.appointments.length ? `
      <h2 class="sec">Client meetings</h2>
      <table class="lines">
        <thead><tr><th>Date</th><th>Meeting</th><th>Client / matter</th><th>Status</th></tr></thead>
        <tbody>${d.appointments.map((a) => `<tr>
          <td style="white-space:nowrap">${dt(a.appointment_at, 'd MMM')}</td>
          <td>${esc(a.title)}</td>
          <td>${esc([a.client, a.matter_id ? label(a.matter_id) : null].filter(Boolean).join(' · ') || '—')}</td>
          <td>${pill(a.status.replace('_', ' '), a.status === 'completed' ? 'green' : a.status === 'scheduled' ? 'grey' : 'red')}</td>
        </tr>`).join('')}</tbody>
      </table>` : ''}

    ${d.time.byMatter.size ? `
      <h2 class="sec">Time by matter</h2>
      <table class="lines">
        <thead><tr><th>Matter</th><th class="r">Hours</th></tr></thead>
        <tbody>${[...d.time.byMatter].sort((a, b) => b[1] - a[1]).map(([id, mins]) => `<tr><td>${esc(label(id))}</td><td class="r">${hours(mins)}</td></tr>`).join('')}
          <tr><td><b>Total</b> <span class="muted">(${hours(d.time.billable)} billable)</span></td><td class="r"><b>${hours(d.time.minutes)}</b></td></tr>
        </tbody>
      </table>` : ''}

    <h2 class="sec">Coming up — to the end of ${esc(format(addMonths(d.monthStart, 1), 'MMMM yyyy'))}</h2>
    ${d.upcoming.length || d.tasksOpen.length ? `<table class="lines">
      <thead><tr><th>Date</th><th>Matter</th><th>What</th></tr></thead>
      <tbody>
        ${d.upcoming.map((h) => `<tr><td style="white-space:nowrap">${dt(h.hearing_at, 'd MMM')}</td><td>${esc(label(h.matter_id))}</td><td>${esc(HEARING_TYPE_LABEL[h.type] ?? 'Hearing')}${h.court ? ` · ${esc(h.court)}` : ''}</td></tr>`).join('')}
        ${d.tasksOpen.map((t) => `<tr><td style="white-space:nowrap">${t.due_date ? dt(t.due_date, 'd MMM') : '—'}${t.due_date && t.due_date < format(now, 'yyyy-MM-dd') ? ' ' + pill('overdue', 'red') : ''}</td><td>${esc(label(t.matter_id))}</td><td>Task: ${esc(t.title)}</td></tr>`).join('')}
      </tbody>
    </table>` : '<div class="empty">Nothing in the diary yet.</div>'}

    ${d.idleMatterIds.length ? `<p class="muted" style="margin-top:5mm"><b style="color:#1c1917">Other open matters on my desk (no activity this month):</b> ${d.idleMatterIds.map((id) => esc(label(id))).join('; ')}</p>` : ''}

    ${remarks.trim() ? `<div class="note"><div class="t">Remarks</div>${multiline(remarks.trim())}</div>` : ''}

    <div class="sigs">
      ${signatureBlock('Prepared by', p.name, p.title, signature)}
      ${signatureBlock('Reviewed by', p.manager?.name ?? null, 'Name, signature & date', null)}
    </div>
  `
  return {
    title: `Monthly work report — ${p.name} — ${month}`,
    firm,
    head: letterhead(firm, { title: 'Monthly Report', number: month, badge: null }),
    body,
    css: REPORT_CSS,
    footNote: 'Internal — monthly work report',
  }
}

export function printMonthlyReport(doc: PrintDocumentOptions, win?: Window | null) {
  openPrintDocument({ ...doc, win })
}

export async function monthlyReportPdf(doc: PrintDocumentOptions, d: MonthlyReportData): Promise<{ blob: Blob; name: string }> {
  const blob = await printDocumentToPdf(doc)
  return { blob, name: `${safeFileName(`Monthly report - ${d.person.name} - ${format(d.monthStart, 'MMMM yyyy')}`)}.pdf` }
}
