import { supabase } from '@/shared/lib/supabase'
import { esc, facts, letterhead, openPrintDocument, signatureBlock, type PrintDocumentOptions, type PrintFirm } from '@/shared/lib/print-document'
import { printDocumentToPdf } from '@/shared/lib/html-to-pdf'
import { formatNaira } from '@/shared/lib/format'
import { MATTER_STATUS_META, type MatterRow } from '@/features/matters/types'
import {
  HEARING_STATUS, HEARING_TYPE_LABEL, REPORT_CSS, dt, hours, multiline, pill, profileNames, safeFileName, splitHearingNotes,
} from '@/features/reports/lib/report-kit'

/**
 * A presentable, downloadable report on one matter — for a client update,
 * a partner review or the file. Everything is read through the viewer's own
 * access, so it only ever contains what they can already see in the app.
 */

export interface MatterReportOptions {
  notes: boolean
  tasks: boolean
  activity: boolean
  billing: boolean
}

interface Hearing { id: string; title: string; hearing_at: string; type: string; status: string; court: string | null; judge: string | null; outcome: string | null; notes: string | null; assigned_lawyer_id: string | null }
interface Task { title: string; status: string; priority: string; due_date: string | null; completed_at: string | null; assignee_id: string | null }
interface Event { kind: string; summary: string; created_at: string; actor_id: string | null }
interface Note { body: string; created_at: string; updated_at: string | null; author_id: string | null }

export interface MatterReportData {
  hearings: Hearing[]
  notes: Note[]
  tasks: Task[]
  team: string[]
  events: Event[]
  documents: number
  minutes: number
  billableMinutes: number
  timeValue: number
  billing: { count: number; invoiced: number; paid: number; outstanding: number } | null
  names: Map<string, string>
}

export async function loadMatterReport(m: MatterRow, withBilling: boolean): Promise<MatterReportData> {
  const [hearingsRes, tasksRes, teamRes, eventsRes, docsRes, timeRes, invRes, notesRes] = await Promise.all([
    supabase.from('hearings').select('id, title, hearing_at, type, status, court, judge, outcome, notes, assigned_lawyer_id').eq('matter_id', m.id).order('hearing_at', { ascending: true }),
    supabase.from('tasks').select('title, status, priority, due_date, completed_at, assignee_id').eq('matter_id', m.id).order('due_date', { ascending: true, nullsFirst: false }),
    supabase.from('matter_assignments').select('user_id').eq('matter_id', m.id),
    supabase.from('matter_events').select('kind, summary, created_at, actor_id').eq('matter_id', m.id).order('created_at', { ascending: false }).limit(25),
    supabase.from('documents').select('id', { count: 'exact', head: true }).eq('matter_id', m.id),
    supabase.from('time_entries').select('minutes, rate, billable').eq('matter_id', m.id),
    withBilling
      ? supabase.from('invoices').select('total, amount_paid, status').eq('matter_id', m.id).neq('status', 'void')
      : Promise.resolve({ data: null }),
    supabase.from('matter_notes').select('body, created_at, updated_at, author_id').eq('matter_id', m.id).order('created_at', { ascending: false }),
  ])
  if (hearingsRes.error) throw hearingsRes.error
  const notes = (notesRes.data ?? []) as Note[]

  const hearings = (hearingsRes.data ?? []) as Hearing[]
  const tasks = ((tasksRes.data ?? []) as Task[]).filter((t) => t.status !== 'cancelled')
  const events = (eventsRes.data ?? []) as Event[]
  const teamIds = (teamRes.data ?? []).map((r) => r.user_id)
  const names = await profileNames([
    ...teamIds, m.lead_lawyer?.id, m.responsible_partner?.id,
    ...hearings.map((h) => h.assigned_lawyer_id), ...tasks.map((t) => t.assignee_id), ...events.map((e) => e.actor_id),
    ...notes.map((n) => n.author_id),
  ])

  let minutes = 0, billableMinutes = 0, timeValue = 0
  for (const t of timeRes.data ?? []) {
    minutes += t.minutes ?? 0
    if (t.billable) { billableMinutes += t.minutes ?? 0; timeValue += ((t.minutes ?? 0) / 60) * Number(t.rate ?? 0) }
  }
  const inv = (invRes.data ?? null) as { total: number; amount_paid: number }[] | null
  const billing = inv
    ? {
        count: inv.length,
        invoiced: inv.reduce((s, i) => s + Number(i.total ?? 0), 0),
        paid: inv.reduce((s, i) => s + Number(i.amount_paid ?? 0), 0),
        outstanding: inv.reduce((s, i) => s + Math.max(Number(i.total ?? 0) - Number(i.amount_paid ?? 0), 0), 0),
      }
    : null

  const team = [...new Set([m.lead_lawyer?.id, m.responsible_partner?.id, ...teamIds].filter((x): x is string => Boolean(x)))]
    .map((id) => names.get(id)).filter((n): n is string => Boolean(n))

  return { hearings, notes, tasks, team, events, documents: docsRes.count ?? 0, minutes, billableMinutes, timeValue, billing, names }
}

const TASK_STATUS: Record<string, [string, 'grey' | 'gold' | 'green']> = {
  todo: ['To do', 'grey'], in_progress: ['In progress', 'gold'], done: ['Done', 'green'],
}

export function matterReportDocument(
  m: MatterRow, d: MatterReportData, firm: PrintFirm, opts: MatterReportOptions,
  preparedBy: { id: string; name: string; title?: string | null }, signature?: string | null,
): PrintDocumentOptions {
  const now = new Date()
  const past = d.hearings.filter((h) => new Date(h.hearing_at) < now || h.status === 'held')
  const upcoming = d.hearings.filter((h) => new Date(h.hearing_at) >= now && h.status !== 'held' && h.status !== 'cancelled')
  const next = upcoming[0]
  const adjournments = d.hearings.reduce((n, h) => n + splitHearingNotes(h.notes).adjournments.length, 0)
    || d.hearings.filter((h) => h.status === 'adjourned').length
  const openTasks = d.tasks.filter((t) => t.status !== 'done')
  const doneTasks = d.tasks.filter((t) => t.status === 'done')
  const status = MATTER_STATUS_META[m.status]
  const closed = ['closed', 'won', 'lost'].includes(m.status)

  const hearingRow = (h: Hearing) => {
    const { adjournments: adj, rest } = splitHearingNotes(h.notes)
    const st = HEARING_STATUS[h.status] ?? { label: h.status, tone: 'grey' as const }
    const lawyer = h.assigned_lawyer_id ? d.names.get(h.assigned_lawyer_id) : null
    return `<tr>
      <td style="white-space:nowrap">${dt(h.hearing_at, 'd MMM yyyy')}<div class="sub">${dt(h.hearing_at, 'h:mm a')}</div></td>
      <td><b>${esc(h.title)}</b><div class="sub">${esc([HEARING_TYPE_LABEL[h.type] ?? h.type, h.court, h.judge].filter(Boolean).join(' · '))}</div>${lawyer ? `<div class="sub">Counsel: ${esc(lawyer)}</div>` : ''}</td>
      <td>${pill(st.label, st.tone)}</td>
      <td>${h.outcome ? multiline(h.outcome) : rest ? `<span class="muted">${multiline(rest)}</span>` : '<span class="muted">—</span>'}${adj.map((a) => `<div class="adj">${esc(a)}</div>`).join('')}</td>
    </tr>`
  }

  const body = `
    <section class="parties">
      <div class="party">
        <h2 class="sec" style="margin-top:0">Matter</h2>
        <div class="who">${esc(m.title)}</div>
        ${m.client ? `<div class="sub">Client: ${esc(m.client.display_name)}</div>` : ''}
        ${m.practice_area ? `<div class="sub">${esc(m.practice_area)}</div>` : ''}
      </div>
      ${facts([
        ['Matter no.', esc(m.matter_number)],
        ['Case no.', m.case_number ? esc(m.case_number) : null],
        ['Court', m.court ? esc(m.court) : null],
        ['Judge', m.judge ? esc(m.judge) : null],
        ['Lead counsel', m.lead_lawyer ? esc(m.lead_lawyer.full_name) : null],
        ['Opposing counsel', m.opposing_counsel ? esc(m.opposing_counsel) : null],
        ['Opened', dt(m.opened_on)],
        ['Closed', m.closed_on ? dt(m.closed_on) : null],
      ])}
    </section>

    <div class="tiles">
      <div class="dark"><div class="k">Status</div><div class="v" style="font-size:17px">${esc(status.label)}</div><div class="l">${esc(m.priority)} priority</div></div>
      <div><div class="k">Next hearing</div><div class="v" style="font-size:17px">${next ? dt(next.hearing_at, 'd MMM yyyy') : '—'}</div><div class="l">${next ? esc(HEARING_TYPE_LABEL[next.type] ?? next.title) : closed ? 'Matter closed' : 'None scheduled'}</div></div>
      <div><div class="k">Court sittings</div><div class="v">${past.length}</div><div class="l">${adjournments} adjournment${adjournments === 1 ? '' : 's'}</div></div>
      <div><div class="k">Work recorded</div><div class="v">${hours(d.minutes)}</div><div class="l">${d.documents} document${d.documents === 1 ? '' : 's'} on file</div></div>
    </div>

    ${m.description ? `<h2 class="sec">Summary</h2><div class="desc">${multiline(m.description)}</div>` : ''}

    <h2 class="sec">Court record</h2>
    ${d.hearings.length ? `<table class="lines">
      <thead><tr><th>Date</th><th>Sitting</th><th>Status</th><th>Outcome / notes</th></tr></thead>
      <tbody>${d.hearings.map(hearingRow).join('')}</tbody>
    </table>` : '<div class="empty">No hearings recorded on this matter.</div>'}

    ${opts.notes ? `
      <h2 class="sec">Case notes</h2>
      ${d.notes.length ? d.notes.map((n) => `<div class="cnote">
        <div class="h">${dt(n.created_at, 'd MMM yyyy, h:mm a')}${n.author_id && d.names.get(n.author_id) ? ` · ${esc(d.names.get(n.author_id)!)}` : ''}${n.updated_at && n.updated_at.slice(0, 16) !== n.created_at.slice(0, 16) ? ' · edited' : ''}</div>
        <div>${multiline(n.body)}</div>
      </div>`).join('') : '<div class="empty">No notes on this matter.</div>'}
    ` : ''}

    ${opts.tasks ? `
      <h2 class="sec">Work in progress</h2>
      ${openTasks.length ? `<table class="lines">
        <thead><tr><th>Task</th><th>Assigned to</th><th>Due</th><th>Status</th></tr></thead>
        <tbody>${openTasks.map((t) => `<tr>
          <td>${esc(t.title)}${t.priority === 'urgent' || t.priority === 'high' ? ` ${pill(t.priority, 'red')}` : ''}</td>
          <td>${esc(t.assignee_id ? d.names.get(t.assignee_id) ?? '' : '—')}</td>
          <td style="white-space:nowrap">${t.due_date ? dt(t.due_date) : '—'}</td>
          <td>${pill(...(TASK_STATUS[t.status] ?? [t.status, 'grey']))}</td>
        </tr>`).join('')}</tbody>
      </table>` : '<div class="empty">No open tasks.</div>'}
      ${doneTasks.length ? `<p class="muted" style="margin:8px 0 0">Completed: ${doneTasks.slice(-12).map((t) => esc(t.title)).join(' · ')}${doneTasks.length > 12 ? ` and ${doneTasks.length - 12} more` : ''}</p>` : ''}
    ` : ''}

    ${opts.billing && d.billing ? `
      <h2 class="sec">Fees</h2>
      <table class="lines">
        <thead><tr><th>Billable time</th><th class="r">Value of time</th><th class="r">Invoiced (${d.billing.count})</th><th class="r">Paid</th><th class="r">Outstanding</th></tr></thead>
        <tbody><tr>
          <td>${hours(d.billableMinutes)}</td>
          <td class="r">${esc(formatNaira(d.timeValue))}</td>
          <td class="r">${esc(formatNaira(d.billing.invoiced))}</td>
          <td class="r">${esc(formatNaira(d.billing.paid))}</td>
          <td class="r"><b>${esc(formatNaira(d.billing.outstanding))}</b></td>
        </tr></tbody>
      </table>` : ''}

    ${opts.activity && d.events.length ? `
      <h2 class="sec">Recent activity</h2>
      <table class="lines">
        <thead><tr><th>Date</th><th>What happened</th><th>By</th></tr></thead>
        <tbody>${d.events.slice(0, 15).map((e) => `<tr>
          <td style="white-space:nowrap">${dt(e.created_at)}</td>
          <td>${esc(e.summary)}</td>
          <td>${esc(e.actor_id ? d.names.get(e.actor_id) ?? '' : 'System')}</td>
        </tr>`).join('')}</tbody>
      </table>` : ''}

    ${d.team.length ? `<p class="muted" style="margin-top:6mm"><b style="color:#1c1917">Matter team:</b> ${d.team.map(esc).join(', ')}</p>` : ''}

    <div class="sigs">
      ${signatureBlock('Prepared by', preparedBy.name, [preparedBy.title, dt(new Date().toISOString())].filter(Boolean).join(' · '), signature)}
      <div class="sig"></div>
    </div>
  `
  return {
    title: `Matter report — ${m.matter_number ?? ''} ${m.title}`,
    firm,
    head: letterhead(firm, { title: 'Matter Report', number: m.matter_number, badge: { label: status.label, tone: closed ? 'grey' : 'gold' } }),
    body,
    css: REPORT_CSS,
    footNote: 'Confidential — prepared for the client and the firm',
  }
}

export function printMatterReport(doc: PrintDocumentOptions, win?: Window | null) {
  openPrintDocument({ ...doc, win })
}

export async function matterReportPdf(doc: PrintDocumentOptions, m: MatterRow): Promise<{ blob: Blob; name: string }> {
  const blob = await printDocumentToPdf(doc)
  return { blob, name: `${safeFileName(`Matter report - ${m.matter_number ?? ''} ${m.title}`)}.pdf` }
}
