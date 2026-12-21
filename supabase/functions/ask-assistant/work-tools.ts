// ============================================================================
// ask-assistant: "your work" lookups — matters, clients, billing, time, leave,
// staff, payroll, fund requests, trust, appraisals, circulars, documents.
//
// *** Every query here runs through the CALLER's own client, so row-level
// security decides what comes back — a Managing Partner sees the firm, an
// associate sees their own matters, leave and payslips, Finance sees billing,
// HR sees staff and leave. Never swap in the service-role client here. ***
//
// Columns are chosen deliberately: no bank account numbers, tax IDs, dates of
// birth or home addresses ever go to the model.
// ============================================================================
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'

const WHO = { type: 'string', enum: ['anyone', 'me'], description: '"me" for the asking user\'s own records only, "anyone" (default) for everyone they can see.' }
const FROM = { type: 'string', description: 'Start date, inclusive, yyyy-mm-dd.' }
const TO = { type: 'string', description: 'End date, inclusive, yyyy-mm-dd.' }
const SEARCH = (what: string) => ({ type: 'string', description: `Optional text to search ${what}.` })

const fn = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })

export const WORK_TOOLS = [
  fn('lookup_matters', 'Find matters (cases/files): number, title, client, branch/office, status, practice area, court, lead lawyer, opened date. "total" is the full count of matching matters.', {
    search: SEARCH('matter title, number, case number or client name'),
    branch: { type: 'string', description: 'Optional branch/office name or code, e.g. Lagos, London, NYC.' },
    status: { type: 'string', enum: ['open', 'pending', 'in_court', 'closed', 'won', 'lost', 'appeal', 'under_review', 'resolved'] },
    who: WHO,
  }),
  fn('lookup_clients', 'Find clients: name, type, status, email, phone, client since, number of matters.', {
    search: SEARCH('client name or email'),
    status: { type: 'string', enum: ['active', 'inactive', 'prospect'] },
  }),
  fn('lookup_invoices', 'Find invoices with total, amount paid, balance owed and due date. Use for "who owes us", unpaid or overdue invoices, and billing for a client or matter.', {
    status: { type: 'string', enum: ['draft', 'sent', 'partial', 'paid', 'void'] },
    unpaid_only: { type: 'boolean', description: 'Only invoices with a balance still owed.' },
    overdue_only: { type: 'boolean', description: 'Only unpaid invoices past their due date.' },
    from_date: { ...FROM, description: 'Optional issue-date start.' }, to_date: { ...TO, description: 'Optional issue-date end.' },
    search: SEARCH('client name or invoice number'),
  }),
  fn('lookup_payments', 'Payments received from clients in a date range ("what has been paid"), with totals.', {
    from_date: FROM, to_date: TO, search: SEARCH('client name'),
  }, ['from_date', 'to_date']),
  fn('lookup_time_entries', 'Time recorded in a date range: total hours, billable hours and value, broken down by person and by matter.', {
    from_date: FROM, to_date: TO, who: WHO,
  }, ['from_date', 'to_date']),
  fn('lookup_expenses', 'Matter and office expenses in a date range, with totals by category and each expense\'s approval: pending (waiting for Finance/a Partner to approve), approved, or rejected (with the reason). For "waiting for approval" questions set approval "pending" — dates are then ignored.', {
    from_date: FROM, to_date: TO, who: WHO,
    approval: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
  }, ['from_date', 'to_date']),
  fn('lookup_leave', 'Leave requests overlapping a date range — "who is on leave today/this week", pending leave to approve, or my own leave. To find who is away, use status "approved". For "coming up" or "pending" questions without dates, search from today to about 3 months ahead and leave status empty.', {
    from_date: FROM, to_date: TO,
    status: { type: 'string', enum: ['pending', 'approved', 'rejected', 'cancelled'] },
    who: WHO,
  }, ['from_date', 'to_date']),
  fn('lookup_leave_balances', 'Leave entitlement, days used and days remaining for a year, per leave type.', {
    year: { type: 'integer', description: 'Year, e.g. 2026. Defaults to this year.' }, who: WHO, search: SEARCH('staff name'),
  }),
  fn('lookup_staff', 'Staff directory: name, job title, department, email, phone, employment type and status, start date.', {
    search: SEARCH('staff name, job title or department'),
    status: { type: 'string', description: 'Optional employment status, e.g. active, on_leave, probation, onboarding.' },
  }),
  fn('lookup_payroll', 'Payroll runs per month: status (draft/approved/paid), headcount, total gross, tax, pension and net pay.', {
    from_date: { ...FROM, description: 'Optional first month (yyyy-mm-01).' }, to_date: { ...TO, description: 'Optional last month.' },
  }),
  fn('lookup_payslips', 'Payslips: month, person, gross pay, tax (PAYE), pension, deductions and net pay. "me" for the asking user\'s own payslips.', {
    from_date: { ...FROM, description: 'Optional first month (yyyy-mm-01).' }, to_date: { ...TO, description: 'Optional last month.' },
    who: WHO, search: SEARCH('staff name'),
  }),
  fn('lookup_fund_requests', 'Fund / cash requests: number, title, requester, amount, approved and disbursed amounts, status, retirement status.', {
    status: { type: 'string', enum: ['draft', 'pending', 'returned', 'approved', 'rejected', 'cancelled', 'payment_processing', 'disbursed', 'retirement_submitted', 'partially_retired', 'retired'] },
    who: WHO, from_date: { ...FROM, description: 'Optional created-date start.' }, to_date: { ...TO, description: 'Optional created-date end.' },
  }),
  fn('lookup_trust', 'Client trust (escrow / IOLTA) accounts: balance per account and per client ledger, plus recent entries.', {
    search: SEARCH('client name'),
  }),
  fn('lookup_appraisals', 'Performance appraisals: cycle, person, reviewer and stage (self review, manager review, sign-off, acknowledge, completed), with due dates.', {
    who: WHO, open_only: { type: 'boolean', description: 'Only appraisals in cycles still open.' },
  }),
  fn('lookup_circulars', 'HR circulars / announcements the user can see: title, date, category, whether it needs acknowledging, and whether the user has read or acknowledged it.', {
    search: SEARCH('title'), unread_only: { type: 'boolean' },
  }),
  fn('lookup_documents', 'Find documents on file: name, category, matter, uploaded by and date.', {
    search: SEARCH('document name'), from_date: { ...FROM, description: 'Optional upload-date start.' },
  }),
]

export const WORK_TOOL_NAMES = new Set(WORK_TOOLS.map((t) => t.function.name))

// Groq bills every tool description on every call, and the account's
// tokens-per-minute budget is small — so only offer the lookups a question
// plausibly needs. Matched against the new message plus the previous one, so
// follow-ups ("and next week?") keep their tools.
const TOOL_TRIGGERS: [RegExp, string[]][] = [
  [/\b(task|to-?do|hearing|court|adjourn|appoint|meeting|schedule|diary|calendar|plate|pending|due|today|tomorrow|week|upcoming|agenda|busy|deadline)/i, ['lookup_hearings', 'lookup_tasks', 'lookup_appointments']],
  [/\b(matter|case|file|suit|brief|litigation|practice|won|lost|appeal)/i, ['lookup_matters']],
  [/\b(client|customer)/i, ['lookup_clients']],
  [/\b(invoice|bill|owe|owing|outstanding|debt|receivable|unpaid|overdue|revenue|fees?\b|collect)/i, ['lookup_invoices', 'lookup_payments']],
  [/\b(paid|payment|receiv|income|money|made|earn)/i, ['lookup_payments', 'lookup_invoices']],
  [/\b(time ?sheet|hours|billable|logged|recorded|utili[sz]|time entr)/i, ['lookup_time_entries']],
  [/\b(expense|spend|spent|cost)/i, ['lookup_expenses']],
  [/\b(leave|away|off\b|holiday|vacation|absent|sick|out of office|annual)/i, ['lookup_leave', 'lookup_leave_balances']],
  [/\b(staff|employee|team|colleague|who is|who's|department|people|headcount|phone|email|contact|reports? to|hired|joined)/i, ['lookup_staff']],
  [/\b(payroll|salar|payslip|pay ?slip|net pay|wage|paye|pension|tax|nhf|deduction|my pay)/i, ['lookup_payroll', 'lookup_payslips']],
  [/\b(fund|cash (request|advance)|imprest|retire|disburs|requisition|petty)/i, ['lookup_fund_requests']],
  [/\b(trust|escrow|iolta|client money|client account|ledger)/i, ['lookup_trust']],
  [/\b(apprais|performance|rating|kpi|review)/i, ['lookup_appraisals']],
  [/\b(circular|announcement|memo|notice|policy|acknowledg)/i, ['lookup_circulars']],
  [/\b(document|docs?\b|upload|letter|contract|agreement|pdf)/i, ['lookup_documents']],
]

export function pickWorkTools(text: string) {
  const names = new Set<string>()
  for (const [re, tools] of TOOL_TRIGGERS) if (re.test(text)) tools.forEach((t) => names.add(t))
  return { names, workTools: WORK_TOOLS.filter((t) => names.has(t.function.name)) }
}

// Drop empty fields so tool results cost fewer tokens.
export const compactJson = (v: unknown) => JSON.stringify(v, (_k, x) => (x === null || x === '' ? undefined : x))

// PostgREST filter text: keep it to plain words so it can't break an or() filter.
const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/[^\p{L}\p{N}\s@.\-'/&]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '')
const like = (s: string) => `%${s.replace(/[%_]/g, ' ')}%`
const r2 = (n: number) => Math.round(n * 100) / 100
const dateOnly = (s: unknown, fallback: string) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : fallback)
const LIMIT = 30

type Row = Record<string, any>

export function makeWorkTools(caller: SupabaseClient, organizationId: string, userId: string, todayIso: string) {
  const org = organizationId

  async function names(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))]
    if (unique.length === 0) return new Map()
    const { data } = await caller.from('profiles').select('id, full_name, email').in('id', unique.slice(0, 200))
    return new Map((data ?? []).map((p: Row) => [p.id, p.full_name || p.email]))
  }

  async function clientIdsMatching(search: string): Promise<string[] | null> {
    if (!search) return null
    const { data } = await caller.from('clients').select('id').eq('organization_id', org).ilike('display_name', like(search)).limit(100)
    return (data ?? []).map((c: Row) => c.id)
  }

  async function myMatterIds(): Promise<string[]> {
    const [{ data: assigned }, { data: led }] = await Promise.all([
      caller.from('matter_assignments').select('matter_id').eq('user_id', userId).limit(1000),
      caller.from('matters').select('id').eq('organization_id', org).or(`lead_lawyer_id.eq.${userId},responsible_partner_id.eq.${userId}`).limit(1000),
    ])
    return [...new Set([...(assigned ?? []).map((a: Row) => a.matter_id), ...(led ?? []).map((m: Row) => m.id)])]
  }

  const handlers: Record<string, (a: Row) => Promise<unknown>> = {
    async lookup_matters(a) {
      const search = clean(a.search)
      let q = caller.from('matters')
        .select('id, matter_number, case_number, title, status, practice_area, court, judge, priority, opened_on, closed_on, lead_lawyer_id, client:clients(display_name), branch:branches!matters_branch_id_fkey(name, code)', { count: 'exact' })
        .eq('organization_id', org).order('opened_on', { ascending: false }).limit(LIMIT)
      if (a.status) q = q.eq('status', a.status)
      const branch = clean(a.branch)
      if (branch) {
        const { data: bs } = await caller.from('branches').select('id').eq('organization_id', org)
          .or(`name.ilike.${like(branch)},code.ilike.${like(branch)},city.ilike.${like(branch)}`)
        if (!bs?.length) return { matters: [], note: `No branch matching "${branch}".` }
        q = q.in('branch_id', bs.map((b: Row) => b.id))
      }
      if (a.who === 'me') {
        const ids = await myMatterIds()
        if (ids.length === 0) return { matters: [], note: 'No matters assigned to you.' }
        q = q.in('id', ids.slice(0, 300))
      }
      if (search) {
        const clientIds = await clientIdsMatching(search)
        const ors = [`title.ilike.${like(search)}`, `matter_number.ilike.${like(search)}`, `case_number.ilike.${like(search)}`]
        if (clientIds?.length) ors.push(`client_id.in.(${clientIds.slice(0, 50).join(',')})`)
        q = q.or(ors.join(','))
      }
      const { data, error, count } = await q
      if (error) return { error: error.message }
      const lead = await names((data ?? []).map((m: Row) => m.lead_lawyer_id))
      return {
        total: count ?? data?.length ?? 0,
        listed: data?.length ?? 0,
        matters: (data ?? []).map((m: Row) => ({
          number: m.matter_number, case_number: m.case_number, title: m.title, client: m.client?.display_name ?? null, branch: m.branch?.name ?? null, status: m.status,
          practice_area: m.practice_area, court: m.court, judge: m.judge, priority: m.priority, opened: m.opened_on, closed: m.closed_on,
          lead_lawyer: lead.get(m.lead_lawyer_id) ?? null,
        })),
      }
    },

    async lookup_clients(a) {
      const search = clean(a.search)
      let q = caller.from('clients').select('id, display_name, type, status, email, phone, city, country, client_since')
        .eq('organization_id', org).order('display_name').limit(LIMIT)
      if (a.status) q = q.eq('status', a.status)
      if (search) q = q.or(`display_name.ilike.${like(search)},email.ilike.${like(search)}`)
      const { data, error } = await q
      if (error) return { error: error.message }
      const ids = (data ?? []).map((c: Row) => c.id)
      const counts = new Map<string, number>()
      if (ids.length) {
        const { data: ms } = await caller.from('matters').select('client_id').in('client_id', ids).limit(1000)
        for (const m of ms ?? []) counts.set(m.client_id, (counts.get(m.client_id) ?? 0) + 1)
      }
      return {
        count: data?.length ?? 0,
        clients: (data ?? []).map((c: Row) => ({
          name: c.display_name, type: c.type, status: c.status, email: c.email, phone: c.phone,
          location: [c.city, c.country].filter(Boolean).join(', ') || null, client_since: c.client_since, matters_you_can_see: counts.get(c.id) ?? 0,
        })),
      }
    },

    async lookup_invoices(a) {
      const search = clean(a.search)
      let q = caller.from('invoices')
        .select('invoice_number, status, issue_date, due_date, total, amount_paid, client_id, client:clients(display_name), matter:matters(matter_number, title)')
        .eq('organization_id', org).order('issue_date', { ascending: false }).limit(200)
      if (a.status) q = q.eq('status', a.status)
      if (a.unpaid_only || a.overdue_only) q = q.in('status', ['sent', 'partial'])
      if (a.overdue_only) q = q.lt('due_date', todayIso)
      if (a.from_date) q = q.gte('issue_date', dateOnly(a.from_date, todayIso))
      if (a.to_date) q = q.lte('issue_date', dateOnly(a.to_date, todayIso))
      if (search) {
        const clientIds = await clientIdsMatching(search)
        const ors = [`invoice_number.ilike.${like(search)}`]
        if (clientIds?.length) ors.push(`client_id.in.(${clientIds.slice(0, 50).join(',')})`)
        q = q.or(ors.join(','))
      }
      const { data, error } = await q
      if (error) return { error: error.message }
      const rows = (data ?? []).map((i: Row) => {
        const balance = i.status === 'void' ? 0 : r2(Number(i.total) - Number(i.amount_paid))
        return {
          number: i.invoice_number, client: i.client?.display_name ?? null, matter: i.matter ? `${i.matter.matter_number ?? ''} ${i.matter.title}`.trim() : null,
          status: i.status, issued: i.issue_date, due: i.due_date, total: Number(i.total), paid: Number(i.amount_paid), balance,
          overdue: balance > 0 && i.status !== 'draft' && !!i.due_date && i.due_date < todayIso,
        }
      })
      const live = rows.filter((r) => r.status !== 'void' && r.status !== 'draft')
      const owed = new Map<string, number>()
      for (const r of live) if (r.balance > 0) owed.set(r.client ?? 'Unknown', r2((owed.get(r.client ?? 'Unknown') ?? 0) + r.balance))
      return {
        count: rows.length,
        outstanding_by_client: [...owed].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([client, balance]) => ({ client, balance })),
        totals: { invoiced: r2(live.reduce((t, r) => t + r.total, 0)), paid: r2(live.reduce((t, r) => t + r.paid, 0)), outstanding: r2(live.reduce((t, r) => t + r.balance, 0)), overdue: r2(live.filter((r) => r.overdue).reduce((t, r) => t + r.balance, 0)) },
        invoices: rows.slice(0, LIMIT),
      }
    },

    async lookup_payments(a) {
      const from = dateOnly(a.from_date, todayIso), to = dateOnly(a.to_date, todayIso)
      let q = caller.from('payments')
        .select('amount, method, reference, paid_at, receipt_number, client:clients(display_name), invoice:invoices(invoice_number)')
        .eq('organization_id', org).gte('paid_at', from).lte('paid_at', `${to}T23:59:59`).order('paid_at', { ascending: false }).limit(500)
      const search = clean(a.search)
      if (search) {
        const ids = await clientIdsMatching(search)
        if (!ids?.length) return { count: 0, total: 0, payments: [] }
        q = q.in('client_id', ids.slice(0, 100))
      }
      const { data, error } = await q
      if (error) return { error: error.message }
      const rows = data ?? []
      const byClient = new Map<string, number>()
      for (const p of rows as Row[]) { const k = p.client?.display_name ?? 'Unknown'; byClient.set(k, r2((byClient.get(k) ?? 0) + Number(p.amount))) }
      return {
        count: rows.length, total: r2(rows.reduce((t: number, p: Row) => t + Number(p.amount), 0)),
        by_client: [...byClient].sort((x, y) => y[1] - x[1]).slice(0, 20).map(([client, amount]) => ({ client, amount })),
        payments: rows.slice(0, LIMIT).map((p: Row) => ({ date: String(p.paid_at).slice(0, 10), client: p.client?.display_name ?? null, invoice: p.invoice?.invoice_number ?? null, amount: Number(p.amount), method: p.method, receipt: p.receipt_number })),
      }
    },

    async lookup_time_entries(a) {
      const from = dateOnly(a.from_date, todayIso), to = dateOnly(a.to_date, todayIso)
      let q = caller.from('time_entries').select('user_id, minutes, rate, billable, status, work_date, matter:matters(matter_number, title)')
        .eq('organization_id', org).gte('work_date', from).lte('work_date', to).limit(1000)
      if (a.who === 'me') q = q.eq('user_id', userId)
      const { data, error } = await q
      if (error) return { error: error.message }
      const rows = data ?? []
      const who = await names(rows.map((t: Row) => t.user_id))
      const agg = (key: (t: Row) => string) => {
        const m = new Map<string, { hours: number; billable_hours: number; value: number }>()
        for (const t of rows) {
          const k = key(t); const e = m.get(k) ?? { hours: 0, billable_hours: 0, value: 0 }
          e.hours += t.minutes / 60; if (t.billable) { e.billable_hours += t.minutes / 60; e.value += (t.minutes / 60) * Number(t.rate) }
          m.set(k, e)
        }
        return [...m].map(([name, e]) => ({ name, hours: r2(e.hours), billable_hours: r2(e.billable_hours), billable_value: r2(e.value) })).sort((x, y) => y.hours - x.hours).slice(0, 25)
      }
      const hours = rows.reduce((t: number, e: Row) => t + e.minutes / 60, 0)
      const bill = rows.filter((e: Row) => e.billable)
      return {
        entries: rows.length, total_hours: r2(hours), billable_hours: r2(bill.reduce((t: number, e: Row) => t + e.minutes / 60, 0)),
        billable_value: r2(bill.reduce((t: number, e: Row) => t + (e.minutes / 60) * Number(e.rate), 0)),
        by_person: agg((t) => who.get(t.user_id) ?? 'Unknown'),
        by_matter: agg((t) => (t.matter ? `${t.matter.matter_number ?? ''} ${t.matter.title}`.trim() : 'No matter')),
        truncated: rows.length === 1000,
      }
    },

    async lookup_expenses(a) {
      const from = dateOnly(a.from_date, todayIso), to = dateOnly(a.to_date, todayIso)
      let q = caller.from('expenses').select('expense_date, amount, description, category, billable, invoiced, user_id, approval_status, review_note, reviewed_by, matter:matters(matter_number, title)')
        .eq('organization_id', org).order('expense_date', { ascending: false }).limit(500)
      // Anything still waiting for approval matters whatever its date.
      if (a.approval === 'pending') q = q.eq('approval_status', 'pending')
      else {
        q = q.gte('expense_date', from).lte('expense_date', to)
        if (a.approval) q = q.eq('approval_status', a.approval)
      }
      if (a.who === 'me') q = q.eq('user_id', userId)
      const { data, error } = await q
      if (error) return { error: error.message }
      const rows = data ?? []
      // Whatever was asked, also show what is still waiting for approval —
      // "pending" questions rarely come with the right dates.
      // Not narrowed to "me": "waiting for MY approval" means other people's.
      const pendingRows: Row[] = (await caller.from('expenses').select('expense_date, amount, description, user_id, matter:matters(matter_number, title)')
        .eq('organization_id', org).eq('approval_status', 'pending').order('expense_date', { ascending: false }).limit(LIMIT)).data ?? []
      const who = await names([...rows, ...pendingRows].flatMap((e: Row) => [e.user_id, e.reviewed_by]))
      const cat = new Map<string, number>()
      for (const e of rows) cat.set(e.category ?? 'Uncategorised', r2((cat.get(e.category ?? 'Uncategorised') ?? 0) + Number(e.amount)))
      return {
        count: rows.length, total: r2(rows.reduce((t: number, e: Row) => t + Number(e.amount), 0)),
        by_category: [...cat].map(([category, amount]) => ({ category, amount })),
        // Every expense this person can see that is still waiting for approval, any date, anyone's.
        all_waiting_for_approval: pendingRows.map((e: Row) => ({ date: e.expense_date, description: e.description, amount: Number(e.amount), by: who.get(e.user_id) ?? null, mine: e.user_id === userId, matter: e.matter ? `${e.matter.matter_number ?? ''} ${e.matter.title}`.trim() : null })),
        expenses: rows.slice(0, LIMIT).map((e: Row) => ({ date: e.expense_date, description: e.description, category: e.category, amount: Number(e.amount), billable: e.billable, invoiced: e.invoiced, by: who.get(e.user_id) ?? null, approval: e.approval_status, reviewed_by: who.get(e.reviewed_by) ?? null, rejection_reason: e.approval_status === 'rejected' ? e.review_note : null, matter: e.matter ? `${e.matter.matter_number ?? ''} ${e.matter.title}`.trim() : null })),
      }
    },

    async lookup_leave(a) {
      const from = dateOnly(a.from_date, todayIso), to = dateOnly(a.to_date, todayIso)
      let q = caller.from('leave_requests').select('user_id, start_date, end_date, days, status, reason, created_at, leave_type:leave_types(name), reviewer:profiles!leave_requests_reviewed_by_fkey(full_name)')
        .eq('organization_id', org).order('start_date').limit(200)
      // Requests awaiting approval matter whatever their dates.
      if (a.status === 'pending') q = q.eq('status', 'pending').gte('end_date', todayIso)
      else {
        q = q.lte('start_date', to).gte('end_date', from)
        if (a.status) q = q.eq('status', a.status)
      }
      if (a.who === 'me') q = q.eq('user_id', userId)
      const { data, error } = await q
      if (error) return { error: error.message }
      const who = await names((data ?? []).map((l: Row) => l.user_id))
      return {
        count: data?.length ?? 0,
        leave: (data ?? []).map((l: Row) => ({ person: who.get(l.user_id) ?? 'Unknown', is_me: l.user_id === userId, type: l.leave_type?.name ?? null, from: l.start_date, to: l.end_date, days: Number(l.days), status: l.status, reviewed_by: l.reviewer?.full_name ?? null })),
        note: 'Only leave this user is allowed to see is listed (their own, their team\'s, or everyone\'s for HR).',
      }
    },

    async lookup_leave_balances(a) {
      const year = Number.isInteger(a.year) ? a.year : Number(todayIso.slice(0, 4))
      let q = caller.from('leave_balances').select('user_id, entitlement_days, used_days, leave_type:leave_types(name)').eq('organization_id', org).eq('year', year).limit(500)
      if (a.who === 'me') q = q.eq('user_id', userId)
      const { data, error } = await q
      if (error) return { error: error.message }
      const who = await names((data ?? []).map((b: Row) => b.user_id))
      const search = clean(a.search).toLowerCase()
      const rows = (data ?? []).map((b: Row) => ({ person: who.get(b.user_id) ?? 'Unknown', type: b.leave_type?.name ?? null, entitlement: Number(b.entitlement_days), used: Number(b.used_days), remaining: r2(Number(b.entitlement_days) - Number(b.used_days)) }))
        .filter((b) => !search || b.person.toLowerCase().includes(search))
      return { year, balances: rows.slice(0, 120) }
    },

    async lookup_staff(a) {
      let q = caller.from('employees')
        .select('employee_number, first_name, last_name, email, phone, employment_type, employment_status, start_date, department:departments(name), job_title:job_titles(name)')
        .eq('organization_id', org).order('first_name').limit(500)
      if (a.status) q = q.eq('employment_status', a.status)
      const { data, error } = await q
      if (error) return { error: error.message }
      const search = clean(a.search).toLowerCase()
      const rows = (data ?? []).map((e: Row) => ({
        name: `${e.first_name} ${e.last_name ?? ''}`.trim(), staff_no: e.employee_number, job_title: e.job_title?.name ?? null, department: e.department?.name ?? null,
        email: e.email, phone: e.phone, type: e.employment_type, status: e.employment_status, started: e.start_date,
      })).filter((e) => !search || [e.name, e.job_title, e.department].some((v) => v?.toLowerCase().includes(search)))
      return { count: rows.length, staff: rows.slice(0, LIMIT) }
    },

    async lookup_payroll(a) {
      let q = caller.from('payroll_runs').select('period, status, employee_count, total_gross, total_paye, total_pension_employee, total_pension_employer, total_nhf, total_other_deductions, total_net, approved_at, paid_at')
        .eq('organization_id', org).order('period', { ascending: false }).limit(24)
      if (a.from_date) q = q.gte('period', dateOnly(a.from_date, todayIso).slice(0, 8) + '01')
      if (a.to_date) q = q.lte('period', dateOnly(a.to_date, todayIso))
      const { data, error } = await q
      if (error) return { error: error.message }
      return {
        runs: (data ?? []).map((r: Row) => ({ month: String(r.period).slice(0, 7), status: r.status, staff: r.employee_count, gross: Number(r.total_gross), paye_tax: Number(r.total_paye), pension_employee: Number(r.total_pension_employee), pension_employer: Number(r.total_pension_employer), nhf: Number(r.total_nhf), other_deductions: Number(r.total_other_deductions), net: Number(r.total_net), approved: r.approved_at?.slice(0, 10) ?? null, paid: r.paid_at?.slice(0, 10) ?? null })),
        note: 'If this is empty, the user may not manage payroll — try lookup_payslips with who "me" for their own pay.',
      }
    },

    async lookup_payslips(a) {
      let q = caller.from('payslips')
        .select('user_id, employee_name, job_title, department, basic, housing, transport, other_allowances, bonus, gross, paye, pension_employee, nhf, loan_deduction, other_deductions, net, run:payroll_runs!inner(period, status)')
        .eq('organization_id', org).in('run.status', ['approved', 'paid']).order('created_at', { ascending: false }).limit(300)
      if (a.who === 'me') q = q.eq('user_id', userId)
      if (a.from_date) q = q.gte('run.period', dateOnly(a.from_date, todayIso).slice(0, 8) + '01')
      if (a.to_date) q = q.lte('run.period', dateOnly(a.to_date, todayIso))
      const { data, error } = await q
      if (error) return { error: error.message }
      const search = clean(a.search).toLowerCase()
      const rows = (data ?? []).filter((p: Row) => !search || String(p.employee_name).toLowerCase().includes(search))
        .sort((x: Row, y: Row) => String(y.run.period).localeCompare(String(x.run.period)))
      return {
        count: rows.length,
        payslips: rows.slice(0, LIMIT).map((p: Row) => ({
          month: String(p.run.period).slice(0, 7), run_status: p.run.status, person: p.employee_name, is_me: p.user_id === userId, job_title: p.job_title, department: p.department,
          basic: Number(p.basic), housing: Number(p.housing), transport: Number(p.transport), other_allowances: Number(p.other_allowances), bonus: Number(p.bonus),
          gross: Number(p.gross), paye_tax: Number(p.paye), pension: Number(p.pension_employee), nhf: Number(p.nhf), loan: Number(p.loan_deduction), other_deductions: Number(p.other_deductions), net: Number(p.net),
        })),
      }
    },

    async lookup_fund_requests(a) {
      let q = caller.from('fund_requests')
        .select('request_number, title, category, purpose, amount, approved_amount, disbursed_amount, status, retirement_status, needed_by, submitted_at, disbursed_at, created_at, user_id')
        .eq('organization_id', org).order('created_at', { ascending: false }).limit(LIMIT)
      if (a.status) q = q.eq('status', a.status)
      if (a.who === 'me') q = q.eq('user_id', userId)
      if (a.from_date) q = q.gte('created_at', dateOnly(a.from_date, todayIso))
      if (a.to_date) q = q.lte('created_at', `${dateOnly(a.to_date, todayIso)}T23:59:59`)
      const { data, error } = await q
      if (error) return { error: error.message }
      const who = await names((data ?? []).map((f: Row) => f.user_id))
      return {
        count: data?.length ?? 0,
        requests: (data ?? []).map((f: Row) => ({ number: f.request_number, title: f.title, category: f.category, requested_by: who.get(f.user_id) ?? null, amount: Number(f.amount), approved: f.approved_amount === null ? null : Number(f.approved_amount), disbursed: f.disbursed_amount === null ? null : Number(f.disbursed_amount), status: f.status, retirement: f.retirement_status, needed_by: f.needed_by, submitted: f.submitted_at?.slice(0, 10) ?? null })),
      }
    },

    async lookup_trust(a) {
      const [{ data: accounts, error }, { data: tx }] = await Promise.all([
        caller.from('trust_accounts').select('id, name, kind, bank_name, currency, is_active').eq('organization_id', org),
        caller.from('trust_transactions').select('trust_account_id, client_id, kind, direction, amount, entry_date, reference, memo, client:clients(display_name)').eq('organization_id', org).order('entry_date', { ascending: false }).limit(1000),
      ])
      if (error) return { error: error.message }
      if (!accounts?.length) return { accounts: [], note: 'No trust accounts visible — either none are set up or this user has no access to trust accounting.' }
      const rows = tx ?? []
      const search = clean(a.search).toLowerCase()
      const ledgers = new Map<string, number>()
      for (const t of rows as Row[]) { const k = t.client?.display_name ?? 'Unknown'; ledgers.set(k, r2((ledgers.get(k) ?? 0) + t.direction * Number(t.amount))) }
      return {
        accounts: accounts.map((acc: Row) => ({ name: acc.name, kind: acc.kind, bank: acc.bank_name, currency: acc.currency, active: acc.is_active, balance: r2(rows.filter((t: Row) => t.trust_account_id === acc.id).reduce((s: number, t: Row) => s + t.direction * Number(t.amount), 0)) })),
        client_ledgers: [...ledgers].filter(([c]) => !search || c.toLowerCase().includes(search)).map(([client, balance]) => ({ client, balance })).sort((x, y) => y.balance - x.balance).slice(0, 40),
        recent_entries: rows.filter((t: Row) => !search || String(t.client?.display_name ?? '').toLowerCase().includes(search)).slice(0, 20)
          .map((t: Row) => ({ date: t.entry_date, client: t.client?.display_name ?? null, kind: t.kind, amount: t.direction * Number(t.amount), reference: t.reference, memo: t.memo })),
      }
    },

    async lookup_appraisals(a) {
      let q = caller.from('appraisals').select('user_id, manager_user_id, status, self_submitted_at, manager_submitted_at, signed_off_at, acknowledged_at, cycle:appraisal_cycles(name, status, period_start, period_end, self_due, manager_due)')
        .eq('organization_id', org).order('created_at', { ascending: false }).limit(200)
      if (a.who === 'me') q = q.eq('user_id', userId)
      const { data, error } = await q
      if (error) return { error: error.message }
      const rows = (data ?? []).filter((x: Row) => !a.open_only || x.cycle?.status === 'open')
      const who = await names(rows.flatMap((x: Row) => [x.user_id, x.manager_user_id]))
      return {
        count: rows.length,
        appraisals: rows.map((x: Row) => ({
          cycle: x.cycle?.name ?? null, cycle_status: x.cycle?.status ?? null, period: x.cycle ? `${x.cycle.period_start} to ${x.cycle.period_end}` : null,
          person: who.get(x.user_id) ?? 'Unknown', is_me: x.user_id === userId, reviewer: who.get(x.manager_user_id) ?? null, i_am_reviewer: x.manager_user_id === userId,
          stage: x.status, self_due: x.cycle?.self_due ?? null, manager_due: x.cycle?.manager_due ?? null,
        })),
        note: 'Ratings and comments are private and not shown here — open the appraisal in HR → Appraisals.',
      }
    },

    async lookup_circulars(a) {
      let q = caller.from('hr_announcements').select('id, title, body, category, reference_no, requires_ack, ack_due, pinned, created_at')
        .eq('organization_id', org).order('created_at', { ascending: false }).limit(40)
      const search = clean(a.search)
      if (search) q = q.ilike('title', like(search))
      const { data, error } = await q
      if (error) return { error: error.message }
      const ids = (data ?? []).map((c: Row) => c.id)
      const mine = new Map<string, Row>()
      if (ids.length) {
        const { data: rec } = await caller.from('hr_announcement_recipients').select('announcement_id, read_at, acknowledged_at').eq('user_id', userId).in('announcement_id', ids)
        for (const r of rec ?? []) mine.set(r.announcement_id, r)
      }
      const rows = (data ?? []).map((c: Row) => ({
        title: c.title, ref: c.reference_no, category: c.category, date: String(c.created_at).slice(0, 10), pinned: c.pinned,
        needs_acknowledgement: c.requires_ack, ack_due: c.ack_due, i_have_read: !!mine.get(c.id)?.read_at, i_have_acknowledged: !!mine.get(c.id)?.acknowledged_at,
        summary: String(c.body ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300),
      })).filter((c) => !a.unread_only || !c.i_have_read)
      return { count: rows.length, circulars: rows }
    },

    async lookup_documents(a) {
      let q = caller.from('documents').select('display_name, category, mime_type, created_at, uploaded_by, matter:matters(matter_number, title)')
        .eq('organization_id', org).order('created_at', { ascending: false }).limit(LIMIT)
      const search = clean(a.search)
      if (search) q = q.ilike('display_name', like(search))
      if (a.from_date) q = q.gte('created_at', dateOnly(a.from_date, todayIso))
      const { data, error } = await q
      if (error) return { error: error.message }
      const who = await names((data ?? []).map((d: Row) => d.uploaded_by))
      return { count: data?.length ?? 0, documents: (data ?? []).map((d: Row) => ({ name: d.display_name, category: d.category, matter: d.matter ? `${d.matter.matter_number ?? ''} ${d.matter.title}`.trim() : null, uploaded_by: who.get(d.uploaded_by) ?? null, date: String(d.created_at).slice(0, 10) })) }
    },
  }

  return async function runWorkTool(name: string, args: Row): Promise<unknown> {
    const h = handlers[name]
    if (!h) return { error: `Unknown tool: ${name}` }
    try {
      return await h(args ?? {})
    } catch (e) {
      console.error('work tool failed', name, e)
      return { error: 'That lookup failed. Try asking a narrower question.' }
    }
  }
}
