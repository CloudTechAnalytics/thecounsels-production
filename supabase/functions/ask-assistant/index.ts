// ============================================================================
// Edge Function: ask-assistant
// A general schedule/workload AI assistant — "show upcoming hearings this
// week with client names and advocates" — distinct from the existing
// per-matter AI (summarize-matter/chat-with-matter, 0070/0102), which
// pre-fetches ONE matter's own context and never decides what to look up.
// This one uses tool calling to decide, per question, which tools to call —
// schedule (hearings/tasks/appointments, below) and the rest of the person's
// work (matters, clients, billing, time, leave, staff, payroll, funds, trust,
// appraisals, circulars, documents — work-tools.ts) — then answers in plain
// language. What each person can see is exactly what their role sees in the
// app, because every lookup runs as them.
//
// *** IMPORTANT — the one deliberate departure from summarize-matter's/
// chat-with-matter's own pattern: every tool-lookup query below runs
// through the RLS-scoped `caller` client, NOT `admin`. RLS does the org/
// permission scoping — there is no hand-written .eq('organization_id', …)
// substitute for it. Do NOT "fix" this by copying the admin-client
// pattern from the other two AI functions — that would let a user ask the
// assistant about hearings/tasks/appointments their own role can't see. ***
//
// See summarize-matter/index.ts's own comment for why this is Groq, not
// Gemini (cost — Gemini's free tier was 5 requests/minute shared across
// the whole platform, and its paid tier was pricier than Groq's).
// openai/gpt-oss-120b's tool-calling was confirmed live (a disposable
// diagnostic Edge Function) against this exact 3-tool shape before this
// was written — real tool_calls back, correctly-formed JSON arguments.
//
// Deploy:  supabase functions deploy ask-assistant
//   (no --no-verify-jwt — called directly from the browser with the
//   signed-in user's own session, same as chat-with-matter.)
// Secrets: none new — GROQ_API_KEY is already project-scoped.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'
import { WORK_TOOL_NAMES, compactJson, makeWorkTools, pickWorkTools } from './work-tools.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

// See summarize-matter/index.ts's own comment — confirmed live against the
// real key, cheapest full-capability Groq model, tool-calling confirmed
// separately for this exact shape.
const GROQ_MODEL = 'openai/gpt-oss-120b'
// Groq counts max_tokens against the per-minute token budget up front, so keep it modest.
const MAX_TOKENS = 2048
// gpt-oss "thinks" before answering and that thinking counts against
// MAX_TOKENS — at the default effort a schedule question could spend the
// whole budget reasoning and come back with an empty answer. Low is plenty
// for lookups and everyday legal questions.
const REASONING_EFFORT = 'low'
// A question can need more than one lookup round (e.g. tasks, then the
// hearings on the same matters). Before, only one round was allowed and a
// second tool request came back as an empty reply ("The assistant did not
// return a reply") — the bug staff hit asking "what's pending today?".
const MAX_TOOL_ROUNDS = 4
// Kept small: Groq's tokens-per-minute budget covers history too.
const HISTORY_LIMIT = 8
const HISTORY_CHARS = 1200
// This can call Groq TWICE in one request (tool-selection, then the final
// answer once tool results are in). Groq's LPU inference is dramatically
// faster than Gemini's ever was (measured 300ms-1s for a tool-calling
// round trip, vs Gemini routinely taking 20s+ for a single call) — the
// frontend's own 60s fetch timeout (shared/lib/supabase.ts) has enormous
// headroom here now, but each call still gets a real per-call budget
// rather than trusting Groq to always be fast under real load.
const GROQ_TIMEOUT_MS = 20_000

const ASSIGNEE_ENUM = ['anyone', 'me'] as const

const SCHEDULE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'lookup_hearings',
      description: 'Look up court hearings (mentions, rulings, appearances) in a date range, with the matter, client and assigned advocates for each.',
      parameters: {
        type: 'object',
        properties: {
          from_date: { type: 'string', description: 'Start date, inclusive, ISO 8601 (yyyy-mm-dd or full timestamp).' },
          to_date: { type: 'string', description: 'End date, inclusive, ISO 8601.' },
          status: { type: 'string', enum: ['scheduled', 'held', 'adjourned', 'cancelled'], description: 'Optional status filter.' },
        },
        required: ['from_date', 'to_date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'lookup_tasks',
      description: 'Look up tasks due in a date range, with status, priority, matter and assignee for each.',
      parameters: {
        type: 'object',
        properties: {
          from_date: { type: 'string', description: 'Start due-date, inclusive, ISO 8601 (yyyy-mm-dd).' },
          to_date: { type: 'string', description: 'End due-date, inclusive, ISO 8601 (yyyy-mm-dd).' },
          status: { type: 'string', enum: ['todo', 'in_progress', 'done', 'cancelled'], description: 'Optional status filter.' },
          assignee: { type: 'string', enum: ASSIGNEE_ENUM as unknown as string[], description: '"me" to filter to the asking user\'s own tasks, "anyone" (default) for everyone\'s.' },
        },
        required: ['from_date', 'to_date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'lookup_appointments',
      description: 'Look up client meetings and other non-court appointments in a date range, with client, matter and the assigned staff member for each.',
      parameters: {
        type: 'object',
        properties: {
          from_date: { type: 'string', description: 'Start date, inclusive, ISO 8601.' },
          to_date: { type: 'string', description: 'End date, inclusive, ISO 8601.' },
          status: { type: 'string', enum: ['scheduled', 'completed', 'cancelled', 'no_show'], description: 'Optional status filter.' },
          assignee: { type: 'string', enum: ASSIGNEE_ENUM as unknown as string[], description: '"me" to filter to the asking user\'s own appointments, "anyone" (default) for everyone\'s.' },
        },
        required: ['from_date', 'to_date'],
      },
    },
  },
]


type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }
type ChatMessage = { role: string; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: string; name?: string }

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
  const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY')

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing authorization' }, 401)

  let body: { organizationId?: string; message?: string; conversationId?: string }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  const { organizationId } = body
  const message = body.message?.trim()
  if (!organizationId) return json({ error: 'organizationId is required' }, 400)
  if (!message) return json({ error: 'message is required' }, 400)

  // Caller-scoped client — used for BOTH the membership check below and
  // every tool query later. RLS is the real access boundary throughout.
  const caller = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } })
  const { data: userData, error: userErr } = await caller.auth.getUser()
  if (userErr || !userData.user) return json({ error: 'Not authenticated' }, 401)
  const userId = userData.user.id

  // Verify the caller actually belongs to the org they claim to be asking
  // about — a caller-scoped query, not a trusted client parameter: RLS
  // only returns this row if it's genuinely their own active membership.
  const { data: membership } = await caller
    .from('memberships')
    .select('organization_id, title, role_id')
    .eq('organization_id', organizationId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle()
  if (!membership) return json({ error: 'You are not an active member of this organization' }, 403)

  if (!GROQ_API_KEY) return json({ error: 'The assistant is not configured yet — contact support.' }, 400)

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { autoRefreshToken: false, persistSession: false } })

  // The firm's own country (organizations.settings, set at sign-up / Firm
  // Settings) decides which law the assistant assumes by default.
  const { data: orgRow } = await admin.from('organizations').select('name, settings, timezone').eq('id', organizationId).maybeSingle()
  const firmCurrency = (orgRow?.settings as { currency?: string } | null)?.currency || 'NGN'
  const { data: me } = await admin.from('profiles').select('full_name, email').eq('id', userId).maybeSingle()
  const { data: roleRow } = await admin.from('roles').select('name').eq('id', (membership as { role_id: string }).role_id).maybeSingle()
  const roleName = roleRow?.name ?? 'staff member'
  const jobTitle = (membership as { title?: string | null }).title
  const rawCountry = (orgRow?.settings as { country?: string } | null)?.country?.trim()
  const firmCountry = rawCountry && rawCountry !== 'Other' ? rawCountry : null
  const jurisdictionRule = firmCountry
    ? `Default to the law and procedure of ${firmCountry} where relevant and not otherwise specified, since that's this firm's jurisdiction — but answer questions about other jurisdictions or general/comparative legal concepts too when that's what's actually asked.`
    : "This firm's jurisdiction isn't recorded: where the answer depends on the jurisdiction and the question doesn't say, ask which country (and state, if relevant) it concerns, or answer in general terms and say the rules vary by jurisdiction."

  // Same plan gate as the per-matter AI — "AI capability," not a separate tier.
  const { data: hasFeature } = await admin.rpc('org_has_feature', { p_org: organizationId, p_feature: 'ai_summarization' })
  if (!hasFeature) {
    return json({ error: 'The AI assistant is available on the Business plan and above. Upgrade to use it.' }, 403)
  }

  // Resolve which conversation this message belongs to. A conversationId
  // is verified through the CALLER-scoped client, not admin — RLS's own
  // "select where user_id = auth.uid()" is what proves ownership; a
  // caller passing someone else's id simply gets null back here, same as
  // if it never existed, rather than trusting the client's own claim.
  let conversationId = body.conversationId ?? null
  if (conversationId) {
    const { data: existing } = await caller
      .from('assistant_conversations')
      .select('id')
      .eq('id', conversationId)
      .eq('organization_id', organizationId)
      .maybeSingle()
    if (!existing) conversationId = null
  }
  if (!conversationId) {
    const title = message.length > 60 ? `${message.slice(0, 60).trim()}…` : message
    const { data: created, error: createErr } = await admin
      .from('assistant_conversations')
      .insert({ organization_id: organizationId, user_id: userId, title })
      .select('id')
      .single()
    if (createErr || !created) return json({ error: 'Could not start a new conversation. Please try again.' }, 500)
    conversationId = created.id
  }

  const { data: history } = await admin
    .from('assistant_messages')
    .select('role, content, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(HISTORY_LIMIT)

  // Everything date- and time-related is in the firm's own time zone, not UTC.
  let firmTz = (orgRow as { timezone?: string } | null)?.timezone || 'UTC'
  try { new Intl.DateTimeFormat('en-GB', { timeZone: firmTz }) } catch { firmTz = 'UTC' }
  const now = new Date()
  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: firmTz }).format(now)
  const nowText = new Intl.DateTimeFormat('en-GB', { timeZone: firmTz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(now)
  // e.g. "GMT+01:00" -> "+01:00" (plain "GMT" -> "+00:00")
  const tzName = new Intl.DateTimeFormat('en-US', { timeZone: firmTz, timeZoneName: 'longOffset' }).formatToParts(now).find((x) => x.type === 'timeZoneName')?.value ?? 'GMT'
  const tzOffset = tzName === 'GMT' ? '+00:00' : tzName.replace('GMT', '')
  const localTime = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-GB', { timeZone: firmTz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : null)
  // Date-only bounds become the start / end of that day in the firm's zone.
  const dayStart = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00${tzOffset}` : d)
  const dayEnd = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T23:59:59${tzOffset}` : d)
  // Two distinct capabilities, deliberately kept separate — a real user
  // request: this firm-wide assistant should be a knowledgeable legal
  // assistant across all practice areas (like a general legal-focused
  // ChatGPT), not just a schedule lookup tool, while the per-matter chat
  // (chat-with-matter/index.ts) stays exactly as narrowly scoped as before
  // — that one is deliberately about its one matter's hearings/tasks/
  // appointments only, nothing changed there.
  const systemPrompt = [
    "You are a knowledgeable legal assistant for the firm staff member asking. You can discuss law broadly across all practice areas — corporate, litigation, property, family, criminal, employment, intellectual property, and more — not just this firm's own schedule.",
    "Where a question involves general legal knowledge, reasoning, procedure, or concepts, answer it directly and thoroughly from your own legal knowledge. " + jurisdictionRule,
    'General legal information you give is not a substitute for verifying against current statutes or case law, or a lawyer’s own professional judgment on a specific matter — say so briefly when giving substantive legal analysis, without repeating it on every single reply.',
    'Plain text only — this is displayed as-is with no markdown rendering. No **bold**, no # headings, no * or - bullet symbols, no | tables; use plain sentences or simple "Name — detail" lines instead.',
    `Right now it is ${nowText} (${firmTz}, the firm's time zone). The current local time is ${new Intl.DateTimeFormat('en-GB', { timeZone: firmTz, hour: '2-digit', minute: '2-digit', hour12: false }).format(now)}. When the question asks what time or day it is, always include that in the answer, even alongside other lookups. All times from the tools are already in this time zone — show them as given, without adding GMT/UTC.`,
    'Reply naturally to greetings, thanks and small talk (e.g. "okay thanks" -> "You’re welcome — anything else?") without looking anything up or repeating an earlier answer.',
    'When a lookup finds nothing for the period asked, say so in one short sentence — do not tell them to check with other teams. If it helps, look a little further ahead and mention the next upcoming item (e.g. "Nothing today; your next hearing is tomorrow at 09:30 …").',
    `The person asking is ${me?.full_name || me?.email || 'a staff member'}${jobTitle ? ` (${jobTitle})` : ''}, whose role at ${orgRow?.name ?? 'the firm'} is ${roleName}. "I", "me" and "my" in their questions mean this person — use who "me" on the lookup tools for those.`,
    `Money in this firm is in ${firmCurrency}. Show amounts with the currency and thousands separators (e.g. ${firmCurrency} 1,250,000.00).`,
    "You can look up this firm's real records with the tools: hearings, tasks, appointments, matters, clients, invoices and what is owed, payments received, time recorded, expenses, leave (who is away, pending requests, balances), staff, payroll runs and payslips, fund requests, trust account balances, appraisals, HR circulars and documents. Use them before answering anything about the firm's own dates, names, people, counts or amounts — never guess or invent them. Call several tools at once when a question needs them.",
    "The tools only return what this person is allowed to see under their role (for example an associate sees their own matters, leave and payslips; Finance sees billing; HR sees staff and leave; the Managing Partner sees the whole firm). If a lookup comes back empty or with an error, say plainly in one sentence that you found nothing they have access to — no advice to contact other teams or follow processes, never imply the records don't exist and never speculate about records you were not given.",
    "Never mention, estimate or speculate about matters, clients, staff, pay, leave or activity in any branch, office or team whose records the tools did not return to you.",
    "Appraisal ratings and comments are private and not available here — point them to HR → Appraisals. You cannot change anything: if they ask you to create, approve or edit something, tell them which page to use.",
    "When the user asks what is pending, due or coming up, check tasks, hearings and appointments together, and for managers also pending leave and fund requests, then answer.",
    'Decline only questions with no legal or firm-work relevance at all (general trivia, coding help, and the like) — say that is outside what you can help with here.',
  ].join('\n')

  // Stored roles ('user' / 'assistant') already match OpenAI-compatible
  // vocabulary directly — unlike Gemini, no 'model' translation needed.
  const orderedHistory = (history ?? []).slice().reverse()
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...orderedHistory.map((m) => ({ role: m.role, content: m.content.length > HISTORY_CHARS ? `${m.content.slice(0, HISTORY_CHARS)}…` : m.content })),
    { role: 'user', content: message },
  ]

  // Only offer the lookups this question needs (see pickWorkTools). Schedule
  // tools ride along when nothing else matched, so "what's pending?"-style
  // and plain legal questions behave exactly as before.
  const lastUser = [...orderedHistory].reverse().find((m) => m.role === 'user')?.content ?? ''
  const picked = pickWorkTools(`${message}
${lastUser}`)
  const scheduleWanted = picked.names.has('lookup_tasks') || picked.workTools.length === 0
  const TOOLS = [...(scheduleWanted ? SCHEDULE_TOOLS : []), ...picked.workTools.filter((t) => !SCHEDULE_TOOLS.some((x) => x.function.name === t.function.name))]

  let groqFailureReason: string | null = null

  // A per-minute rate limit usually clears within seconds — wait it out
  // (briefly) instead of failing the question.
  async function callGroq(toolChoice: 'auto' | 'none' = 'auto') {
    for (let attempt = 0; ; attempt++) {
      const r = await callGroqOnce(toolChoice)
      if (r !== 'retry') return r
      if (attempt >= 2) return null
    }
  }

  async function callGroqOnce(toolChoice: 'auto' | 'none'): Promise<any> {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), GROQ_TIMEOUT_MS)
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: GROQ_MODEL, messages, tools: TOOLS, tool_choice: toolChoice,
          max_tokens: MAX_TOKENS, reasoning_effort: REASONING_EFFORT,
        }),
        signal: controller.signal,
      })
      clearTimeout(timeoutId)
      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        console.error('Groq API error:', res.status, errText)
        const wait = Number(res.headers.get('retry-after'))
        if (res.status === 429 && Number.isFinite(wait) && wait > 0 && wait <= 12) {
          await new Promise((ok) => setTimeout(ok, wait * 1000 + 250))
          return 'retry'
        }
        groqFailureReason = res.status === 503 || res.status === 429
          ? 'AI is experiencing high demand right now. Please try again in a moment.'
          : 'Could not get a reply right now. Please try again.'
        return null
      }
      return res.json()
    } catch {
      clearTimeout(timeoutId)
      console.error('Groq request timed out')
      groqFailureReason = 'AI is taking too long to respond right now — this is usually temporary. Please try again in a moment.'
      return null
    }
  }

  const runWorkTool = makeWorkTools(caller, organizationId, userId, todayIso)

  async function runTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    if (WORK_TOOL_NAMES.has(name)) return runWorkTool(name, args)
    const from = String(args.from_date ?? todayIso)
    const to = String(args.to_date ?? todayIso)
    const status = typeof args.status === 'string' ? args.status : undefined
    const assignee = typeof args.assignee === 'string' ? args.assignee : 'anyone'

    if (name === 'lookup_hearings') {
      let q = caller
        .from('hearings')
        .select('title, hearing_at, status, court, judge, matter:matters(id, title, matter_number, client:clients(display_name))')
        .eq('organization_id', organizationId)
        .gte('hearing_at', dayStart(from))
        .lte('hearing_at', dayEnd(to))
        .order('hearing_at', { ascending: true })
        .limit(50)
      if (status) q = q.eq('status', status)
      const { data, error } = await q
      if (error) return { error: error.message }
      const rows = (data ?? []) as unknown as { title: string; hearing_at: string; status: string; court: string | null; judge: string | null; matter: { id: string; title: string; matter_number: string; client: { display_name: string } | null } | null }[]
      const matterIds = [...new Set(rows.map((r) => r.matter?.id).filter((id): id is string => Boolean(id)))]
      let advocatesByMatter = new Map<string, string[]>()
      if (matterIds.length > 0) {
        const { data: assignments } = await caller
          .from('matter_assignments')
          .select('matter_id, user:profiles!matter_assignments_user_id_fkey(full_name)')
          .in('matter_id', matterIds)
        advocatesByMatter = new Map()
        for (const a of (assignments ?? []) as unknown as { matter_id: string; user: { full_name: string | null } | null }[]) {
          const list = advocatesByMatter.get(a.matter_id) ?? []
          if (a.user?.full_name) list.push(a.user.full_name)
          advocatesByMatter.set(a.matter_id, list)
        }
      }
      return rows.map((r) => ({
        title: r.title,
        when: localTime(r.hearing_at),
        status: r.status,
        court: r.court,
        judge: r.judge,
        matter: r.matter ? `${r.matter.matter_number} — ${r.matter.title}` : null,
        client: r.matter?.client?.display_name ?? null,
        advocates: r.matter ? (advocatesByMatter.get(r.matter.id) ?? []) : [],
      }))
    }

    if (name === 'lookup_tasks') {
      let q = caller
        .from('tasks')
        .select('title, status, priority, due_date, matter:matters(title, matter_number), assignee:profiles!tasks_assignee_id_fkey(full_name)')
        .eq('organization_id', organizationId)
        .gte('due_date', from)
        .lte('due_date', to)
        .order('due_date', { ascending: true })
        .limit(50)
      if (status) q = q.eq('status', status)
      if (assignee === 'me') q = q.eq('assignee_id', userId)
      const { data, error } = await q
      if (error) return { error: error.message }
      const rows = (data ?? []) as unknown as { title: string; status: string; priority: string; due_date: string | null; matter: { title: string; matter_number: string } | null; assignee: { full_name: string | null } | null }[]
      return rows.map((r) => ({
        title: r.title,
        status: r.status,
        priority: r.priority,
        due_date: r.due_date,
        matter: r.matter ? `${r.matter.matter_number} — ${r.matter.title}` : null,
        assignee: r.assignee?.full_name ?? null,
      }))
    }

    if (name === 'lookup_appointments') {
      let q = caller
        .from('appointments')
        .select('title, appointment_at, status, location, client:clients(display_name), matter:matters(title, matter_number), assigned_to:profiles!appointments_assigned_to_id_fkey(full_name)')
        .eq('organization_id', organizationId)
        .gte('appointment_at', dayStart(from))
        .lte('appointment_at', dayEnd(to))
        .order('appointment_at', { ascending: true })
        .limit(50)
      if (status) q = q.eq('status', status)
      if (assignee === 'me') q = q.eq('assigned_to_id', userId)
      const { data, error } = await q
      if (error) return { error: error.message }
      const rows = (data ?? []) as unknown as { title: string; appointment_at: string; status: string; location: string | null; client: { display_name: string } | null; matter: { title: string; matter_number: string } | null; assigned_to: { full_name: string | null } | null }[]
      return rows.map((r) => ({
        title: r.title,
        when: localTime(r.appointment_at),
        status: r.status,
        location: r.location,
        client: r.client?.display_name ?? null,
        matter: r.matter ? `${r.matter.matter_number} — ${r.matter.title}` : null,
        assigned_to: r.assigned_to?.full_name ?? null,
      }))
    }

    return { error: `Unknown tool: ${name}` }
  }

  // Let the model look things up for as many rounds as it needs (bounded),
  // then insist on a written answer.
  let finalData: any = null
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const data = await callGroq(round === MAX_TOOL_ROUNDS ? 'none' : 'auto')
    if (!data) return json({ error: groqFailureReason ?? 'Could not get a reply right now. Please try again.' }, 502)
    const msg: ChatMessage = data.choices?.[0]?.message ?? { role: 'assistant', content: '' }
    const calls: ToolCall[] = msg.tool_calls ?? []
    if (calls.length === 0) {
      finalData = data
      break
    }
    messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: calls })
    for (const c of calls) {
      let args: Record<string, unknown> = {}
      try {
        args = JSON.parse(c.function.arguments || '{}')
      } catch {
        // Malformed JSON from the model — treat as no args rather than fail the whole request.
      }
      const result = await runTool(c.function.name, args)
      messages.push({ role: 'tool', tool_call_id: c.id, name: c.function.name, content: compactJson(result) })
    }
  }

  // Still nothing written (e.g. it spent the budget thinking): one last try
  // that forbids further lookups.
  if (!(finalData?.choices?.[0]?.message?.content ?? '').trim()) {
    console.error('Empty assistant answer, finish_reason:', finalData?.choices?.[0]?.finish_reason)
    const retry = await callGroq('none')
    if (retry) finalData = retry
  }

  const reply: string = (finalData?.choices?.[0]?.message?.content ?? '').trim()
  if (!reply) return json({ error: 'The assistant did not return a reply. Please try again.' }, 502)

  const { error: insertErr } = await admin.from('assistant_messages').insert([
    { organization_id: organizationId, user_id: userId, conversation_id: conversationId, role: 'user', content: message },
    { organization_id: organizationId, user_id: userId, conversation_id: conversationId, role: 'assistant', content: reply },
  ])
  if (insertErr) console.error('Could not save assistant messages:', insertErr)

  // Bumps updated_at so the sidebar's most-recently-active-first ordering
  // reflects this exchange — best-effort, never fails the whole request.
  await admin.from('assistant_conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId)

  return json({ reply, conversationId })
})
