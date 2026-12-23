/**
 * Data access for Counsel Growth AI (schema `growth`). Platform staff only —
 * RLS (growth.has_access) is the real gate; nothing here trusts the client.
 */
import { supabase } from '@/shared/lib/supabase'
import type { Json } from '@/shared/types/database.types'
import type {
  PaymentContext,
  UnpaidActiveReferral,
  GrowthActivityRow,
  GrowthConsentRow,
  GrowthContactRow,
  GrowthFirmRow,
  GrowthFollowupRow,
  GrowthImportBatchRow,
  GrowthLeadRow,
  GrowthManualActivityType,
  GrowthOverview,
  GrowthSuppressionKind,
  GrowthSuppressionRow,
  AgentRunRow,
  AiConfig,
  AudienceRow,
  TeamTaskCommentRow,
  CommissionLine,
  PartnerPayoutRow,
  PartnerRow,
  ReferralRow,
  ReferredPayment,
  TeamTaskRow,
  GrowthReport,
  SequenceEnrollmentRow,
  SequenceRow,
  SequenceStepRow,
  CallListRow,
  CallOutcome,
  NoPhoneRow,
  CampaignFilters,
  CampaignMemberRow,
  CampaignRow,
  WhatsappConfig,
  DemoBookingRow,
  WebchatConfig,
  WebchatMessageRow,
  WebchatSessionRow,
  ImportResult,
  KnowledgeDocumentRow,
  KnowledgeVersionRow,
  OutreachConfig,
  ScoringConfig,
  UnlinkedSignup,
} from '@/shared/types/growth.types'
import type { ImportRow } from '../lib/csv'
import type {
  ContactWithFirm,
  FollowupWithRefs,
  LeadFormInput,
  LeadWithRefs,
  LinkedSubscription,
  PlanOption,
  PlatformPerson,
} from '../types'

const g = () => supabase.schema('growth')

const REFERRAL_SELECT = '*, lead:leads(id, stage, organization_id, firm:firms(id, name, city, country))'
export type ReferralWithLead = ReferralRow & {
  lead: { id: string; stage: string; organization_id: string | null; firm: { id: string; name: string; city: string | null; country: string | null } | null } | null
}

export type AssistantTask = 'status' | 'answer' | 'objection' | 'draft' | 'summary' | 'next_action' | 'demo_prep'
export type AssistantRequest = { task: AssistantTask; question?: string; lead_id?: string; template_key?: string }
export type AssistantResponse = {
  task: AssistantTask
  provider: AiConfig['provider']
  configured_provider: AiConfig['provider']
  status: 'ok' | 'fallback' | 'no_answer' | 'error'
  subject: string | null
  text: string
  sources: { id: string; title: string; category: string }[]
  note: string | null
  latency_ms: number
}
export type AssistantStatus = {
  provider: AiConfig['provider']
  model: string | null
  ai_ready: boolean
  reason: string | null
  ai_calls_today: number
  daily_limit: number
  share_lead_details: boolean
}

const LEAD_SELECT =
  '*, firm:firms(id, name, country, city, size_band, domain, organization_id, firm_type, public_email, public_phone), contact:contacts!leads_primary_contact_id_fkey(id, full_name, job_title, email, phone, is_decision_maker, email_verified, phone_verified, do_not_contact_at, linkedin_url)'

/** PostgREST caps a response at 1,000 rows — page through to get everything. */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const size = 1000
  const out: T[] = []
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1)
    if (error) throw error
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < size) return out
  }
}

function clean<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue
    out[k] = typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v
  }
  return out as T
}

export const growthService = {
  // ── Access ────────────────────────────────────────────────────────────────
  async canAdmin(): Promise<boolean> {
    const { data, error } = await g().rpc('can_admin')
    if (error) throw error
    return Boolean(data)
  },

  // ── Leads ─────────────────────────────────────────────────────────────────
  listLeads(): Promise<LeadWithRefs[]> {
    return fetchAll<LeadWithRefs>((from, to) =>
      g().from('leads').select(LEAD_SELECT).order('updated_at', { ascending: false }).range(from, to),
    )
  },

  async getLead(id: string): Promise<LeadWithRefs | null> {
    const { data, error } = await g().from('leads').select(LEAD_SELECT).eq('id', id).maybeSingle()
    if (error) throw error
    return data as unknown as LeadWithRefs | null
  },

  async createLead(input: LeadFormInput): Promise<string> {
    const { data, error } = await g().rpc('create_lead', {
      p_firm: clean(input.firm) as Json,
      p_contact: input.contact ? (clean(input.contact) as Json) : null,
      p_lead: clean(input.lead) as Json,
    })
    if (error) throw error
    return data as string
  },

  async updateLead(id: string, patch: Partial<GrowthLeadRow>): Promise<void> {
    const { error } = await g().from('leads').update(clean(patch)).eq('id', id)
    if (error) throw error
  },

  async deleteLead(id: string): Promise<void> {
    const { error, count } = await g().from('leads').delete({ count: 'exact' }).eq('id', id)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can delete a lead.')
  },

  // ── Firms ─────────────────────────────────────────────────────────────────
  listFirms(): Promise<GrowthFirmRow[]> {
    return fetchAll<GrowthFirmRow>((from, to) => g().from('firms').select('*').order('name').range(from, to))
  },

  async getFirm(id: string): Promise<GrowthFirmRow | null> {
    const { data, error } = await g().from('firms').select('*').eq('id', id).maybeSingle()
    if (error) throw error
    return data as GrowthFirmRow | null
  },

  async saveFirm(input: Partial<Omit<GrowthFirmRow, 'normalized_name'>> & { name: string }, id?: string): Promise<string> {
    const payload = clean(input)
    if (id) {
      const { error } = await g().from('firms').update(payload).eq('id', id)
      if (error) throw error
      return id
    }
    const { data, error } = await g().from('firms').insert(payload).select('id').single()
    if (error) throw error
    return data.id
  },

  async deleteFirm(id: string): Promise<void> {
    const { error, count } = await g().from('firms').delete({ count: 'exact' }).eq('id', id)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can delete a firm.')
  },

  // ── Contacts ──────────────────────────────────────────────────────────────
  listContacts(firmId?: string): Promise<ContactWithFirm[]> {
    return fetchAll<ContactWithFirm>((from, to) => {
      let q = g().from('contacts').select('*, firm:firms(id, name)').order('full_name').range(from, to)
      if (firmId) q = q.eq('firm_id', firmId)
      return q
    })
  },

  async saveContact(input: Partial<GrowthContactRow> & { full_name: string }, id?: string): Promise<string> {
    const payload = clean(input)
    if (id) {
      const { error } = await g().from('contacts').update(payload).eq('id', id)
      if (error) throw error
      return id
    }
    const { data, error } = await g().from('contacts').insert(payload).select('id').single()
    if (error) throw error
    return data.id
  },

  async deleteContact(id: string): Promise<void> {
    const { error, count } = await g().from('contacts').delete({ count: 'exact' }).eq('id', id)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can delete a contact.')
  },

  // ── Activities ────────────────────────────────────────────────────────────
  async listActivities(filter: { leadId?: string; firmId?: string }): Promise<GrowthActivityRow[]> {
    let q = g().from('activities').select('*').order('occurred_at', { ascending: false }).limit(300)
    if (filter.leadId) q = q.eq('lead_id', filter.leadId)
    if (filter.firmId) q = q.eq('firm_id', filter.firmId)
    const { data, error } = await q
    if (error) throw error
    return (data ?? []) as GrowthActivityRow[]
  },

  async logActivity(input: {
    lead_id: string | null
    firm_id?: string | null
    contact_id?: string | null
    type: GrowthManualActivityType
    direction?: 'outbound' | 'inbound' | null
    body: string
    occurred_at?: string
    actor_id: string
  }): Promise<void> {
    const { error } = await g().from('activities').insert(clean(input))
    if (error) throw error
  },

  // ── Follow-ups ────────────────────────────────────────────────────────────
  listFollowups(filter: { leadId?: string } = {}): Promise<FollowupWithRefs[]> {
    return fetchAll<FollowupWithRefs>((from, to) => {
      let q = g()
        .from('followups')
        .select('*, lead:leads(id, stage, firm:firms(id, name)), contact:contacts(id, full_name)')
        .order('due_at')
        .range(from, to)
      if (filter.leadId) q = q.eq('lead_id', filter.leadId)
      return q
    })
  },

  async saveFollowup(input: Partial<GrowthFollowupRow> & { lead_id: string; title: string; due_at: string }, id?: string): Promise<void> {
    const payload = clean(input)
    const { error } = id ? await g().from('followups').update(payload).eq('id', id) : await g().from('followups').insert(payload)
    if (error) throw error
  },

  async setFollowupStatus(id: string, status: GrowthFollowupRow['status'], outcome?: string): Promise<void> {
    const { error } = await g().from('followups').update(clean({ status, outcome })).eq('id', id)
    if (error) throw error
  },

  async deleteFollowup(id: string): Promise<void> {
    const { error } = await g().from('followups').delete().eq('id', id)
    if (error) throw error
  },

  // ── Consent & suppression ─────────────────────────────────────────────────
  async listSuppressions(): Promise<GrowthSuppressionRow[]> {
    const { data, error } = await g().from('suppressions').select('*').order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []) as GrowthSuppressionRow[]
  },

  async addSuppression(kind: GrowthSuppressionKind, value: string, reason?: string): Promise<void> {
    const { error } = await g().from('suppressions').insert(clean({ kind, value, reason }))
    if (error) throw error
  },

  async removeSuppression(id: string): Promise<void> {
    const { error, count } = await g().from('suppressions').delete({ count: 'exact' }).eq('id', id)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can remove a suppression.')
  },

  async listConsents(contactId: string): Promise<GrowthConsentRow[]> {
    const { data, error } = await g().from('contact_consents').select('*').eq('contact_id', contactId).order('captured_at', { ascending: false })
    if (error) throw error
    return (data ?? []) as GrowthConsentRow[]
  },

  async recordConsent(input: Pick<GrowthConsentRow, 'contact_id' | 'channel' | 'basis' | 'status'> & { source?: string; evidence?: string; captured_by: string }): Promise<void> {
    const { error } = await g().from('contact_consents').insert(clean(input))
    if (error) throw error
  },

  async setDoNotContact(contactId: string, reason?: string): Promise<void> {
    const { error } = await g().rpc('set_do_not_contact', { p_contact: contactId, p_reason: reason?.trim() || null })
    if (error) throw error
  },

  async clearDoNotContact(contactId: string): Promise<void> {
    const { error } = await g().rpc('clear_do_not_contact', { p_contact: contactId })
    if (error) throw error
  },

  // ── Import ────────────────────────────────────────────────────────────────
  async importLeads(rows: ImportRow[], fileName: string, ownerId: string | null): Promise<ImportResult> {
    const { data, error } = await g().rpc('import_leads', { p_rows: rows as unknown as Json, p_file_name: fileName, p_owner: ownerId })
    if (error) throw error
    return data as unknown as ImportResult
  },

  async undoImport(batchId: string): Promise<{ leads: number; contacts: number; firms: number }> {
    const { data, error } = await g().rpc('undo_import', { p_batch: batchId })
    if (error) throw error
    return data as unknown as { leads: number; contacts: number; firms: number }
  },

  async listImports(): Promise<GrowthImportBatchRow[]> {
    const { data, error } = await g().from('import_batches').select('*').order('created_at', { ascending: false }).limit(20)
    if (error) throw error
    return (data ?? []) as GrowthImportBatchRow[]
  },

  // ── Overview & signups ────────────────────────────────────────────────────
  async overview(params: { from: Date; to: Date; owner: string | null; source: string | null }): Promise<GrowthOverview> {
    const { data, error } = await g().rpc('overview', {
      p_from: params.from.toISOString(),
      p_to: params.to.toISOString(),
      p_owner: params.owner,
      p_source: params.source,
    })
    if (error) throw error
    return data as unknown as GrowthOverview
  },

  async unlinkedSignups(): Promise<UnlinkedSignup[]> {
    const { data, error } = await g().rpc('unlinked_signups', { p_limit: 50 })
    if (error) throw error
    return (data ?? []) as UnlinkedSignup[]
  },

  /** Current subscription for each linked organisation (public tables, platform-admin readable). */
  async subscriptionsFor(orgIds: string[]): Promise<LinkedSubscription[]> {
    if (orgIds.length === 0) return []
    const { data, error } = await supabase
      .from('subscriptions')
      .select('organization_id, status, trial_ends_at, plan:plans(name)')
      .in('organization_id', orgIds)
    if (error) throw error
    return ((data ?? []) as unknown as { organization_id: string; status: string; trial_ends_at: string | null; plan: { name: string } | null }[]).map(
      (s) => ({ organization_id: s.organization_id, status: s.status, trial_ends_at: s.trial_ends_at, plan_name: s.plan?.name ?? null }),
    )
  },

  async searchOrganizations(term: string): Promise<{ id: string; name: string; created_at: string }[]> {
    const { data, error } = await supabase
      .from('organizations')
      .select('id, name, created_at')
      .is('deleted_at', null)
      .ilike('name', `%${term.replace(/[%_]/g, '')}%`)
      .order('created_at', { ascending: false })
      .limit(20)
    if (error) throw error
    return (data ?? []) as { id: string; name: string; created_at: string }[]
  },

  // ── Reference data ────────────────────────────────────────────────────────
  async listPlans(): Promise<PlanOption[]> {
    const { data, error } = await supabase
      .from('plans')
      .select('id, key, name, max_users, is_active, prices:plan_prices(currency, price_monthly)')
      .eq('is_active', true)
    if (error) throw error
    type Raw = { id: string; key: string; name: string; max_users: number | null; prices: { currency: string; price_monthly: number }[] | null }
    return ((data ?? []) as unknown as Raw[])
      .map((p) => ({
        id: p.id,
        key: p.key,
        name: p.name,
        max_users: p.max_users,
        price_monthly: p.prices?.find((x) => x.currency === 'NGN')?.price_monthly != null ? Number(p.prices.find((x) => x.currency === 'NGN')!.price_monthly) : null,
      }))
      .sort((a, b) => (a.price_monthly ?? Infinity) - (b.price_monthly ?? Infinity))
  },

  async listPlatformPeople(): Promise<PlatformPerson[]> {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, platform_role')
      .eq('is_platform_admin', true)
      .order('full_name')
    if (error) throw error
    return (data ?? []) as unknown as PlatformPerson[]
  },

  // ── Settings ──────────────────────────────────────────────────────────────
  async getScoring(): Promise<{ scoring: ScoringConfig; updated_at: string }> {
    const { data, error } = await g().from('settings').select('scoring, updated_at').single()
    if (error) throw error
    return data as unknown as { scoring: ScoringConfig; updated_at: string }
  },

  // -- Knowledge base --------------------------------------------------------
  async listKnowledge(): Promise<KnowledgeDocumentRow[]> {
    const { data, error } = await g().from('knowledge_documents').select('id, title, category, template_key, body, status, source, tags, version, owner_id, created_by, updated_by, published_at, created_at, updated_at').order('updated_at', { ascending: false })
    if (error) throw error
    return (data ?? []) as KnowledgeDocumentRow[]
  },

  async saveKnowledge(input: Partial<KnowledgeDocumentRow> & { title: string; body: string }, id?: string): Promise<string> {
    const payload = clean(input)
    if (id) {
      const { error } = await g().from('knowledge_documents').update(payload).eq('id', id)
      if (error) throw error
      return id
    }
    const { data, error } = await g().from('knowledge_documents').insert(payload).select('id').single()
    if (error) throw error
    return data.id
  },

  async deleteKnowledge(id: string): Promise<void> {
    const { error, count } = await g().from('knowledge_documents').delete({ count: 'exact' }).eq('id', id)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can delete a document. Archive it instead.')
  },

  async listKnowledgeVersions(documentId: string): Promise<KnowledgeVersionRow[]> {
    const { data, error } = await g().from('knowledge_versions').select('*').eq('document_id', documentId).order('version', { ascending: false })
    if (error) throw error
    return (data ?? []) as KnowledgeVersionRow[]
  },

  // -- Assistant -------------------------------------------------------------
  async askAssistant(input: AssistantRequest): Promise<AssistantResponse> {
    const { data, error } = await supabase.functions.invoke('growth-assistant', { body: input })
    if (error) {
      const ctx = (error as { context?: Response }).context
      let msg = error.message
      try {
        const j = ctx ? await ctx.json() : null
        if (j?.error) msg = j.error
      } catch {
        /* keep message */
      }
      throw new Error(msg)
    }
    return data as AssistantResponse
  },

  async listAgentRuns(limit = 30): Promise<AgentRunRow[]> {
    const { data, error } = await g().from('agent_runs').select('*').order('created_at', { ascending: false }).limit(limit)
    if (error) throw error
    return (data ?? []) as AgentRunRow[]
  },

  async getAi(): Promise<AiConfig> {
    const { data, error } = await g().from('settings').select('ai').single()
    if (error) throw error
    return (data as unknown as { ai: AiConfig }).ai
  },

  async saveAi(ai: AiConfig): Promise<void> {
    const { error, count } = await g().from('settings').update({ ai }, { count: 'exact' }).eq('id', true)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can change AI settings.')
  },

  // -- Website chat ----------------------------------------------------------
  async listWebchats(): Promise<(WebchatSessionRow & { lead: { id: string; firm: { name: string } | null } | null })[]> {
    const { data, error } = await g()
      .from('webchat_sessions')
      .select('*, lead:leads(id, firm:firms(name))')
      .order('last_message_at', { ascending: false })
      .limit(200)
    if (error) throw error
    return (data ?? []) as unknown as (WebchatSessionRow & { lead: { id: string; firm: { name: string } | null } | null })[]
  },

  async listWebchatMessages(sessionId: string): Promise<WebchatMessageRow[]> {
    const { data, error } = await g().from('webchat_messages').select('*').eq('session_id', sessionId).order('created_at')
    if (error) throw error
    return (data ?? []) as WebchatMessageRow[]
  },

  async setWebchatStatus(id: string, status: WebchatSessionRow['status'], userId: string | null): Promise<void> {
    const { error } = await g()
      .from('webchat_sessions')
      .update({ status, closed_at: status === 'closed' ? new Date().toISOString() : null, closed_by: status === 'closed' ? userId : null })
      .eq('id', id)
    if (error) throw error
  },

  async deleteWebchat(id: string): Promise<void> {
    const { error, count } = await g().from('webchat_sessions').delete({ count: 'exact' }).eq('id', id)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can delete a conversation.')
  },

  async getWebchatConfig(): Promise<WebchatConfig> {
    const { data, error } = await g().from('settings').select('webchat').single()
    if (error) throw error
    return (data as unknown as { webchat: WebchatConfig }).webchat
  },

  async saveWebchatConfig(webchat: WebchatConfig): Promise<void> {
    const { error, count } = await g().from('settings').update({ webchat }, { count: 'exact' }).eq('id', true)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can change website chat settings.')
  },

  // -- Demo bookings ---------------------------------------------------------
  async listDemos(leadId?: string): Promise<(DemoBookingRow & { lead: { id: string; firm: { name: string } | null } | null })[]> {
    let q = g().from('demo_bookings').select('*, lead:leads(id, firm:firms(name))').order('created_at', { ascending: false }).limit(200)
    if (leadId) q = q.eq('lead_id', leadId)
    const { data, error } = await q
    if (error) throw error
    return (data ?? []) as unknown as (DemoBookingRow & { lead: { id: string; firm: { name: string } | null } | null })[]
  },

  async saveDemo(input: Partial<DemoBookingRow> & { lead_id: string }, id?: string): Promise<void> {
    const payload = clean(input)
    const { error } = id ? await g().from('demo_bookings').update(payload).eq('id', id) : await g().from('demo_bookings').insert(payload)
    if (error) throw error
  },

  // -- Campaigns -------------------------------------------------------------
  async listCampaigns(): Promise<CampaignRow[]> {
    const { data, error } = await g().from('campaigns').select('*').order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []) as unknown as CampaignRow[]
  },

  async getCampaign(id: string): Promise<CampaignRow | null> {
    const { data, error } = await g().from('campaigns').select('*').eq('id', id).maybeSingle()
    if (error) throw error
    return data as unknown as CampaignRow | null
  },

  async saveCampaign(input: Partial<CampaignRow> & { name: string }, id?: string): Promise<string> {
    const payload = clean({ ...input, filters: input.filters as unknown as Json }) as Partial<CampaignRow>
    // Subject and message are required text columns: keep empty drafts as '' not null.
    if ('email_subject' in input) payload.email_subject = input.email_subject ?? ''
    if ('email_body' in input) payload.email_body = input.email_body ?? ''
    if (id) {
      const { error, count } = await g().from('campaigns').update(payload, { count: 'exact' }).eq('id', id)
      if (error) throw error
      if (!count) throw new Error('Only a draft can be edited. Move it back to draft first.')
      return id
    }
    const { data, error } = await g().from('campaigns').insert({ ...payload, name: input.name, status: 'draft' }).select('id').single()
    if (error) throw error
    return data.id
  },

  async deleteCampaign(id: string): Promise<void> {
    const { error, count } = await g().from('campaigns').delete({ count: 'exact' }).eq('id', id)
    if (error) throw error
    if (!count) throw new Error('Only a draft campaign can be deleted.')
  },

  async campaignAudience(filters: CampaignFilters, basis: CampaignRow['lawful_basis']): Promise<AudienceRow[]> {
    const { data, error } = await g().rpc('campaign_audience', { p_filters: filters as unknown as Json, p_basis: basis })
    if (error) throw error
    return (data ?? []) as AudienceRow[]
  },

  async campaignAction(action: 'approve_campaign' | 'unapprove_campaign' | 'launch_campaign' | 'cancel_campaign', id: string): Promise<unknown> {
    const { data, error } = await g().rpc(action, { p_campaign: id })
    if (error) throw error
    return data
  },

  async listCampaignMembers(campaignId: string): Promise<(CampaignMemberRow & { lead: { id: string; firm: { name: string } | null } | null })[]> {
    const { data, error } = await g().from('campaign_members').select('*, lead:leads(id, firm:firms(name))').eq('campaign_id', campaignId).order('created_at')
    if (error) throw error
    return (data ?? []) as unknown as (CampaignMemberRow & { lead: { id: string; firm: { name: string } | null } | null })[]
  },

  /** Lead ids that have an inbound interaction logged since a time (replies). */
  async repliedLeadIds(leadIds: string[], since: string): Promise<Set<string>> {
    if (!leadIds.length) return new Set()
    const { data, error } = await g().from('activities').select('lead_id').in('lead_id', leadIds).eq('direction', 'inbound').gte('occurred_at', since)
    if (error) throw error
    return new Set((data ?? []).map((r) => r.lead_id as string))
  },

  async emailEventCount(): Promise<number> {
    const { count, error } = await g().from('email_events').select('id', { count: 'exact', head: true })
    if (error) throw error
    return count ?? 0
  },

  async getWhatsapp(): Promise<WhatsappConfig> {
    const { data, error } = await g().from('settings').select('whatsapp').single()
    if (error) throw error
    return (data as unknown as { whatsapp: WhatsappConfig }).whatsapp
  },

  async saveWhatsapp(whatsapp: WhatsappConfig): Promise<void> {
    const { error, count } = await g().from('settings').update({ whatsapp }, { count: 'exact' }).eq('id', true)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can change this.')
  },

  // -- Sequences -------------------------------------------------------------
  async listSequences(): Promise<SequenceRow[]> {
    const { data, error } = await g().from('sequences').select('*').order('created_at')
    if (error) throw error
    return (data ?? []) as SequenceRow[]
  },

  async listSequenceSteps(sequenceId: string): Promise<SequenceStepRow[]> {
    const { data, error } = await g().from('sequence_steps').select('*').eq('sequence_id', sequenceId).order('position')
    if (error) throw error
    return (data ?? []) as SequenceStepRow[]
  },

  async saveSequence(seq: Partial<SequenceRow> & { name: string }, steps: Omit<SequenceStepRow, 'id' | 'sequence_id'>[], id?: string): Promise<string> {
    let sid = id
    if (sid) {
      const { error } = await g().from('sequences').update(clean({ name: seq.name, description: seq.description, active: seq.active, stop_on_reply: seq.stop_on_reply })).eq('id', sid)
      if (error) throw error
    } else {
      const { data, error } = await g().from('sequences').insert(clean({ name: seq.name, description: seq.description, active: false, stop_on_reply: seq.stop_on_reply ?? true })).select('id').single()
      if (error) throw error
      sid = data.id
    }
    // Replace the steps (follow-ups already created keep their own copy).
    const { error: delErr } = await g().from('sequence_steps').delete().eq('sequence_id', sid!)
    if (delErr) throw delErr
    if (steps.length) {
      const { error } = await g().from('sequence_steps').insert(
        steps.map((s, i) => ({
          sequence_id: sid!,
          position: i + 1,
          day_offset: s.day_offset,
          channel: s.channel,
          title: s.title.trim(),
          auto_send: s.channel === 'email' && s.auto_send,
          email_subject: s.channel === 'email' ? s.email_subject?.trim() || null : null,
          email_body: s.channel === 'email' ? s.email_body?.trim() || null : null,
        })),
      )
      if (error) throw error
    }
    return sid!
  },

  async setSequenceActive(id: string, active: boolean): Promise<void> {
    const { error } = await g().from('sequences').update({ active }).eq('id', id)
    if (error) throw error
  },

  async deleteSequence(id: string): Promise<void> {
    const { error } = await g().from('sequences').delete().eq('id', id)
    if (error) throw error
  },

  async listEnrollments(filter: { sequenceId?: string; leadId?: string }): Promise<(SequenceEnrollmentRow & { lead: { id: string; firm: { name: string } | null } | null; sequence: { name: string } | null })[]> {
    let q = g().from('sequence_enrollments').select('*, lead:leads(id, firm:firms(name)), sequence:sequences(name)').order('enrolled_at', { ascending: false }).limit(500)
    if (filter.sequenceId) q = q.eq('sequence_id', filter.sequenceId)
    if (filter.leadId) q = q.eq('lead_id', filter.leadId)
    const { data, error } = await q
    if (error) throw error
    return (data ?? []) as unknown as (SequenceEnrollmentRow & { lead: { id: string; firm: { name: string } | null } | null; sequence: { name: string } | null })[]
  },

  async enroll(sequenceId: string, leadIds: string[]): Promise<{ enrolled: number; skipped: { firm: string; reason: string }[] }> {
    const { data, error } = await g().rpc('enroll_in_sequence', { p_sequence: sequenceId, p_leads: leadIds })
    if (error) throw error
    return data as unknown as { enrolled: number; skipped: { firm: string; reason: string }[] }
  },

  async stopEnrollment(id: string): Promise<void> {
    const { error } = await g().rpc('stop_enrollment', { p_enrollment: id })
    if (error) throw error
  },

  // -- Reports ---------------------------------------------------------------
  async report(from: Date, to: Date): Promise<GrowthReport> {
    const { data, error } = await g().rpc('report', { p_from: from.toISOString(), p_to: to.toISOString() })
    if (error) throw error
    return data as unknown as GrowthReport
  },

  async syncSignupStages(): Promise<number> {
    const { data, error } = await g().rpc('sync_signup_stages')
    if (error) throw error
    return Number(data ?? 0)
  },

  // -- Team tasks ------------------------------------------------------------
  async listTasks(): Promise<(TeamTaskRow & { lead: { id: string; firm: { name: string } | null } | null })[]> {
    const { data, error } = await g().from('tasks').select('*, lead:leads(id, firm:firms(name))').order('created_at', { ascending: false }).limit(500)
    if (error) throw error
    return (data ?? []) as unknown as (TeamTaskRow & { lead: { id: string; firm: { name: string } | null } | null })[]
  },

  async saveTask(input: Partial<TeamTaskRow> & { title: string; assignee_id: string }, id?: string): Promise<string> {
    const payload = clean(input)
    if (id) {
      const { error } = await g().from('tasks').update(payload).eq('id', id)
      if (error) throw error
      return id
    }
    const { data, error } = await g().from('tasks').insert(payload).select('id').single()
    if (error) throw error
    return data.id
  },

  async deleteTask(id: string): Promise<void> {
    const { error, count } = await g().from('tasks').delete({ count: 'exact' }).eq('id', id)
    if (error) throw error
    if (!count) throw new Error('Only the person who gave the task, or an administrator, can delete it.')
  },

  async listTaskComments(taskId: string): Promise<TeamTaskCommentRow[]> {
    const { data, error } = await g().from('task_comments').select('*').eq('task_id', taskId).order('created_at')
    if (error) throw error
    return (data ?? []) as TeamTaskCommentRow[]
  },

  async addTaskComment(taskId: string, body: string, authorId: string): Promise<void> {
    const { error } = await g().from('task_comments').insert({ task_id: taskId, body: body.trim(), author_id: authorId })
    if (error) throw error
  },

  /** Email the other person. Never fails the action that triggered it. */
  async notifyTask(taskId: string, event: 'assigned' | 'done' | 'comment', comment?: string): Promise<void> {
    try {
      await supabase.functions.invoke('platform-task-notify', { body: { task_id: taskId, event, comment } })
    } catch {
      /* the task itself is saved; a missed email is not worth an error */
    }
  },

  // -- Calls -----------------------------------------------------------------
  async callList(): Promise<CallListRow[]> {
    const { data, error } = await g().rpc('call_list', { p_limit: 300 })
    if (error) throw error
    return (data ?? []) as CallListRow[]
  },

  async leadsWithoutPhone(): Promise<NoPhoneRow[]> {
    const { data, error } = await g().rpc('leads_without_phone', { p_limit: 300 })
    if (error) throw error
    return (data ?? []) as NoPhoneRow[]
  },

  async logCall(leadId: string, outcome: CallOutcome, notes: string, callbackAt: string | null): Promise<{ next: string | null }> {
    const { data, error } = await g().rpc('log_call', { p_lead: leadId, p_outcome: outcome, p_notes: notes || null, p_callback_at: callbackAt })
    if (error) throw error
    return data as unknown as { next: string | null }
  },

  async setLeadWhatsapp(leadId: string, number: string | null): Promise<void> {
    const { error } = await g().rpc('set_lead_whatsapp', { p_lead: leadId, p_number: number?.trim() || null })
    if (error) throw error
  },

  async setFirmPhone(firmId: string, phone: string): Promise<void> {
    const { error } = await g().from('firms').update({ public_phone: phone.trim() || null }).eq('id', firmId)
    if (error) throw error
  },

  async getOutreach(): Promise<OutreachConfig> {
    const { data, error } = await g().from('settings').select('outreach').single()
    if (error) throw error
    return (data as unknown as { outreach: OutreachConfig }).outreach
  },

  async saveOutreach(outreach: OutreachConfig): Promise<void> {
    const { error, count } = await g().from('settings').update({ outreach }, { count: 'exact' }).eq('id', true)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can change outreach settings.')
  },

  async setFollowupsStatus(ids: string[], status: GrowthFollowupRow['status']): Promise<void> {
    if (!ids.length) return
    const { error } = await g().from('followups').update({ status }).in('id', ids).eq('status', 'pending')
    if (error) throw error
  },

  async saveScoring(scoring: ScoringConfig): Promise<void> {
    const { error, count } = await g().from('settings').update({ scoring }, { count: 'exact' }).eq('id', true)
    if (error) throw error
    if (!count) throw new Error('Only a platform owner or administrator can change scoring.')
  },

  // -- Referral partners (owner / administrator only) -------------------------
  async listPartners(): Promise<PartnerRow[]> {
    const { data, error } = await g().from('partners').select('*').order('full_name')
    if (error) throw error
    return (data ?? []) as PartnerRow[]
  },

  async getPartner(id: string): Promise<PartnerRow | null> {
    const { data, error } = await g().from('partners').select('*').eq('id', id).maybeSingle()
    if (error) throw error
    return data as PartnerRow | null
  },

  async savePartner(input: Partial<PartnerRow> & { full_name: string }, id?: string): Promise<string> {
    const payload = clean(input)
    if (id) {
      const { error } = await g().from('partners').update(payload).eq('id', id)
      if (error) throw error
      return id
    }
    const { data, error } = await g().from('partners').insert(payload).select('id').single()
    if (error) throw error
    return data.id
  },

  /** Approve (countersign) or reject an online application (0232). */
  async decidePartner(id: string, approve: boolean, reason?: string): Promise<PartnerRow> {
    const { data, error } = await g().rpc('decide_partner', { p_partner: id, p_approve: approve, p_reason: reason ?? null })
    if (error) throw error
    return data as PartnerRow
  },

  async resetPartnerLink(id: string): Promise<string> {
    const { data, error } = await g().rpc('reset_partner_link', { p_partner: id })
    if (error) throw error
    return data as string
  },

  /** Email the partner (partner-notify). Returns who it went to, or why not. */
  async notifyPartner(event: 'referral_decision' | 'partner_welcome' | 'partner_link' | 'partner_rejected', ids: { referral_id?: string; partner_id?: string; reason_key?: string }): Promise<{ ok: boolean; to?: string; skipped?: string; error?: string }> {
    const { data, error } = await supabase.functions.invoke('partner-notify', { body: { event, ...ids } })
    if (error) return { ok: false, error: error.message }
    return data as { ok: boolean; to?: string; skipped?: string; error?: string }
  },

  /** Automatic checks on an online application (0247). */
  async applicationChecks(id: string): Promise<{ level: 'warn' | 'info' | 'ok'; text: string }[]> {
    const { data, error } = await g().rpc('application_checks', { p_partner: id })
    if (error) throw error
    return (data ?? []) as { level: 'warn' | 'info' | 'ok'; text: string }[]
  },

  async deletePartner(id: string): Promise<void> {
    const { error } = await g().from('partners').delete().eq('id', id)
    if (error) throw error
  },

  async listReferrals(partnerId?: string): Promise<ReferralWithLead[]> {
    let q = g().from('referrals').select(REFERRAL_SELECT).order('registered_at', { ascending: false })
    if (partnerId) q = q.eq('partner_id', partnerId)
    const { data, error } = await q
    if (error) throw error
    return (data ?? []) as unknown as ReferralWithLead[]
  },

  async registerReferral(input: { partner_id: string; lead_id: string; registered_at?: string; prospect_consented: boolean; notes?: string }): Promise<ReferralRow> {
    const { data, error } = await g().from('referrals').insert(clean(input)).select('*').single()
    if (error) throw error
    return data as ReferralRow
  },

  async updateReferral(id: string, patch: Partial<ReferralRow>): Promise<void> {
    const { error } = await g().from('referrals').update(patch).eq('id', id)
    if (error) throw error
  },

  async deleteReferral(id: string): Promise<void> {
    const { error } = await g().from('referrals').delete().eq('id', id)
    if (error) throw error
  },

  async commissionLines(partnerId?: string): Promise<CommissionLine[]> {
    const { data, error } = await g().rpc('commission_lines', { p_partner: partnerId ?? null })
    if (error) throw error
    return (data ?? []) as CommissionLine[]
  },

  async referredPayments(partnerId?: string): Promise<ReferredPayment[]> {
    const { data, error } = await g().rpc('referred_payments', { p_partner: partnerId ?? null })
    if (error) throw error
    return (data ?? []) as ReferredPayment[]
  },

  async listPayouts(partnerId?: string): Promise<PartnerPayoutRow[]> {
    let q = g().from('partner_payouts').select('*').order('paid_on', { ascending: false })
    if (partnerId) q = q.eq('partner_id', partnerId)
    const { data, error } = await q
    if (error) throw error
    return (data ?? []) as PartnerPayoutRow[]
  },

  async addPayout(input: { partner_id: string; amount: number; currency: string; paid_on: string; reference?: string; note?: string }): Promise<void> {
    const { error } = await g().from('partner_payouts').insert(clean(input))
    if (error) throw error
  },

  async deletePayout(id: string): Promise<void> {
    const { error } = await g().from('partner_payouts').delete().eq('id', id)
    if (error) throw error
  },

  async recordPayment(input: { orgId: string; amount: number; paidAt: string; currency: string; note?: string }): Promise<void> {
    const { error } = await g().rpc('record_payment', {
      p_org: input.orgId, p_amount: input.amount, p_paid_at: input.paidAt, p_currency: input.currency, p_note: input.note || null,
    })
    if (error) throw error
  },

  async paymentContext(orgId: string): Promise<PaymentContext> {
    const { data, error } = await g().rpc('payment_context', { p_org: orgId })
    if (error) throw error
    return (data ?? { recent: [], referral: null }) as unknown as PaymentContext
  },

  async unpaidActiveReferrals(): Promise<UnpaidActiveReferral[]> {
    const { data, error } = await g().rpc('unpaid_active_referrals')
    if (error) throw error
    return (data ?? []) as UnpaidActiveReferral[]
  },

  async setPaymentRefunded(paymentId: string, refunded: boolean, refundedAt?: string): Promise<void> {
    const { error } = await g().rpc('set_payment_refunded', { p_payment: paymentId, p_refunded: refunded, p_refunded_at: refundedAt ?? null })
    if (error) throw error
  },

  async deletePayment(paymentId: string, reason?: string): Promise<void> {
    const { error } = await g().rpc('delete_payment', { p_payment: paymentId, p_reason: reason || null })
    if (error) throw error
  },

  async deleteRecordedPayment(paymentId: string): Promise<void> {
    const { error } = await g().rpc('delete_recorded_payment', { p_payment: paymentId })
    if (error) throw error
  },
}
