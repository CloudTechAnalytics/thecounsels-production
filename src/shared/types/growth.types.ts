/**
 * Types for the `growth` schema (Counsel Growth AI — CloudTech's internal
 * sales CRM). Hand-written to match supabase/migrations/0212–0213.
 *
 * Rules that keep supabase-js typing working (see database.types.ts):
 *   - `type` aliases only, never `interface`, in Row/Insert/Update;
 *   - empty Views/CompositeTypes as `{ [_ in never]: never }`;
 *   - Relationships filled in for every embed we use.
 */
import type { Json } from './database.types'

export type GrowthStage =
  | 'new'
  | 'researched'
  | 'qualified'
  | 'contacted'
  | 'engaged'
  | 'demo_booked'
  | 'trial'
  | 'negotiation'
  | 'customer'
  | 'lost'
  | 'disqualified'
export type GrowthFirmType = 'law_firm' | 'chambers' | 'legal_department' | 'other'
export type GrowthSizeBand = 'solo' | '2-5' | '6-15' | '16-50' | '51-200' | '200+'
export type GrowthConfidence = 'low' | 'medium' | 'high'
export type GrowthLostReason = 'no_response' | 'no_budget' | 'chose_competitor' | 'not_a_fit' | 'timing' | 'unreachable' | 'other'
export type GrowthSource =
  | 'website'
  | 'signup'
  | 'referral'
  | 'linkedin'
  | 'instagram'
  | 'facebook'
  | 'cold_email'
  | 'inbound_email'
  | 'whatsapp'
  | 'phone'
  | 'event'
  | 'import'
  | 'other'
export type GrowthInterest = 'none' | 'aware' | 'replied' | 'meeting_requested' | 'demo_or_trial'
export type GrowthActivityType =
  | 'note'
  | 'call'
  | 'email'
  | 'linkedin'
  | 'whatsapp'
  | 'meeting'
  | 'other'
  | 'created'
  | 'stage_change'
  | 'assignment'
  | 'linked_signup'
  | 'followup_done'
  | 'imported'
  | 'do_not_contact'
  | 'consent'
export type GrowthManualActivityType = 'note' | 'call' | 'email' | 'linkedin' | 'whatsapp' | 'meeting' | 'other'
export type GrowthChannel = 'email' | 'phone' | 'whatsapp' | 'linkedin' | 'meeting' | 'other'
export type GrowthPriority = 'low' | 'medium' | 'high' | 'urgent'
export type GrowthFollowupStatus = 'pending' | 'done' | 'skipped' | 'cancelled'
export type GrowthConsentChannel = 'email' | 'phone' | 'whatsapp' | 'linkedin' | 'sms' | 'any'
export type GrowthConsentBasis = 'consent' | 'legitimate_interest' | 'existing_relationship'
export type GrowthSuppressionKind = 'email' | 'phone' | 'domain'

export type ScoreItem = {
  key: 'firm_fit' | 'size_fit' | 'pain' | 'decision_maker' | 'verified_contact' | 'interest'
  label: string
  points: number
  max: number
  reason: string
}

export type ScoringConfig = {
  version: number
  weights: Record<ScoreItem['key'], number>
  target_countries: string[]
  ideal_sizes: GrowthSizeBand[]
  partial_sizes: GrowthSizeBand[]
}

type Audit = {
  created_by: string | null
  created_at: string
  updated_at: string
}

export type GrowthFirmRow = Audit & {
  id: string
  name: string
  normalized_name: string | null
  firm_type: GrowthFirmType
  website: string | null
  domain: string | null
  country: string | null
  city: string | null
  address: string | null
  size_band: GrowthSizeBand | null
  lawyer_count: number | null
  lawyer_count_verified: boolean
  practice_areas: string[]
  public_email: string | null
  public_phone: string | null
  linkedin_url: string | null
  research_source: string | null
  researched_at: string | null
  research_confidence: GrowthConfidence | null
  notes: string | null
  organization_id: string | null
  import_batch_id: string | null
  archived_at: string | null
}

export type GrowthContactRow = Audit & {
  id: string
  firm_id: string | null
  full_name: string
  job_title: string | null
  is_decision_maker: boolean
  email: string | null
  email_verified: boolean
  phone: string | null
  phone_verified: boolean
  linkedin_url: string | null
  country: string | null
  city: string | null
  source: string | null
  notes: string | null
  do_not_contact_at: string | null
  do_not_contact_reason: string | null
  import_batch_id: string | null
  archived_at: string | null
}

export type GrowthLeadRow = Audit & {
  id: string
  firm_id: string
  primary_contact_id: string | null
  stage: GrowthStage
  stage_changed_at: string
  closed_at: string | null
  lost_reason: GrowthLostReason | null
  lost_note: string | null
  owner_id: string | null
  source: GrowthSource
  source_detail: string | null
  pain_points: string[]
  interest_level: GrowthInterest
  expected_plan_id: string | null
  expected_seats: number | null
  estimated_mrr: number | null
  score: number
  score_breakdown: ScoreItem[]
  score_version: number
  score_updated_at: string | null
  tags: string[]
  research_notes: string | null
  last_interaction_at: string | null
  next_followup_at: string | null
  organization_id: string | null
  import_batch_id: string | null
  /** Mobile / WhatsApp number they gave us (0251). */
  whatsapp?: string | null
}

export type GrowthActivityRow = {
  id: string
  lead_id: string | null
  firm_id: string | null
  contact_id: string | null
  type: GrowthActivityType
  direction: 'outbound' | 'inbound' | null
  body: string | null
  meta: Json
  actor_id: string | null
  occurred_at: string
  created_at: string
}

export type GrowthFollowupRow = Audit & {
  id: string
  lead_id: string
  contact_id: string | null
  title: string
  channel: GrowthChannel
  due_at: string
  priority: GrowthPriority
  owner_id: string | null
  status: GrowthFollowupStatus
  outcome: string | null
  notes: string | null
  template_key: string | null
  completed_at: string | null
  completed_by: string | null
  auto_send: boolean
  email_to: string | null
  email_subject: string | null
  email_body: string | null
  sent_at: string | null
  send_error: string | null
  send_attempts: number
  claimed_at: string | null
}

export type GrowthConsentRow = {
  id: string
  contact_id: string
  channel: GrowthConsentChannel
  basis: GrowthConsentBasis
  status: 'granted' | 'withdrawn'
  source: string | null
  evidence: string | null
  captured_at: string
  captured_by: string | null
}

export type GrowthSuppressionRow = {
  id: string
  kind: GrowthSuppressionKind
  value: string
  reason: string | null
  created_by: string | null
  created_at: string
}

export type GrowthImportBatchRow = {
  id: string
  file_name: string | null
  row_count: number
  created_count: number
  merged_count: number
  skipped_count: number
  report: Json
  created_by: string | null
  created_at: string
  undone_at: string | null
}

export type KnowledgeCategory =
  | 'product_overview'
  | 'features'
  | 'plans_pricing'
  | 'faq'
  | 'onboarding'
  | 'limitations'
  | 'sales_script'
  | 'objection'
  | 'template'
  | 'demo'
  | 'support'
  | 'other'
export type KnowledgeStatus = 'draft' | 'published' | 'archived'

export type KnowledgeDocumentRow = {
  id: string
  title: string
  category: KnowledgeCategory
  template_key: string | null
  body: string
  status: KnowledgeStatus
  source: string | null
  tags: string[]
  version: number
  owner_id: string | null
  created_by: string | null
  updated_by: string | null
  published_at: string | null
  created_at: string
  updated_at: string
}

export type KnowledgeVersionRow = {
  id: string
  document_id: string
  version: number
  title: string
  category: KnowledgeCategory
  body: string
  status: KnowledgeStatus
  edited_by: string | null
  created_at: string
}

export type AiProvider = 'rule_based' | 'groq' | 'gemini' | 'ollama'
export type AiConfig = {
  provider: AiProvider
  model: string | null
  fallback: AiProvider
  daily_limit: number
  timeout_ms: number
  share_lead_details: boolean
  ollama_url: string | null
}

export type AgentRunRow = {
  id: string
  user_id: string | null
  task: string
  lead_id: string | null
  provider: AiProvider
  model: string | null
  status: 'ok' | 'fallback' | 'no_answer' | 'error'
  input: string | null
  output: string | null
  sources: string[]
  latency_ms: number | null
  error: string | null
  created_at: string
}

export type WebchatSessionRow = {
  id: string
  token_hash: string
  ip_hash: string | null
  user_agent: string | null
  first_page: string | null
  last_page: string | null
  referrer: string | null
  status: 'open' | 'lead_captured' | 'handoff' | 'closed'
  lead_id: string | null
  message_count: number
  created_at: string
  last_message_at: string
  closed_at: string | null
  closed_by: string | null
}

export type WebchatMessageRow = {
  id: string
  session_id: string
  role: 'visitor' | 'bot' | 'system'
  body: string
  meta: Json
  created_at: string
}

export type DemoStatus = 'requested' | 'scheduled' | 'completed' | 'no_show' | 'cancelled'
export type DemoBookingRow = {
  id: string
  lead_id: string
  source: 'website_chat' | 'manual' | 'email' | 'whatsapp' | 'other'
  preferred_time: string | null
  scheduled_at: string | null
  status: DemoStatus
  presenter_id: string | null
  notes: string | null
  outcome: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type WebchatConfig = {
  enabled: boolean
  greeting: string
  use_ai: boolean
  notify_email: string | null
  owner_id: string | null
  allowed_origins: string[]
}

export type CampaignStatus = 'draft' | 'approved' | 'running' | 'completed' | 'cancelled'
export type CampaignFilters = {
  stages?: GrowthStage[]
  sources?: GrowthSource[]
  countries?: string[]
  tags?: string[]
  min_score?: number
  include_closed?: boolean
  recent_days?: number
  lead_ids?: string[]
}
export type CampaignRow = {
  id: string
  name: string
  status: CampaignStatus
  email_subject: string
  email_body: string
  template_id: string | null
  filters: CampaignFilters
  lawful_basis: 'consent' | 'legitimate_interest'
  start_at: string | null
  spacing_minutes: number
  owner_id: string | null
  approved_by: string | null
  approved_at: string | null
  launched_at: string | null
  completed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}
export type CampaignMemberRow = {
  id: string
  campaign_id: string
  lead_id: string
  contact_id: string | null
  email: string
  followup_id: string | null
  status: 'scheduled' | 'sent' | 'delivered' | 'bounced' | 'complained' | 'skipped' | 'cancelled'
  opened_at: string | null
  error: string | null
  created_at: string
}
export type AudienceRow = {
  lead_id: string
  firm_name: string
  contact_id: string | null
  contact_name: string | null
  email: string | null
  stage: GrowthStage
  score: number
  excluded_reason: string | null
}
export type CallOutcome = 'spoke' | 'no_answer' | 'callback' | 'wants_demo' | 'not_interested' | 'wrong_number' | 'do_not_call'
export type CallListRow = {
  lead_id: string
  firm_name: string
  city: string | null
  contact_name: string | null
  job_title: string | null
  phone: string
  stage: GrowthStage
  score: number
  reason: string
  priority: number
  due_at: string | null
  last_call_at: string | null
  last_email_at: string | null
  /** Mobile / WhatsApp number they gave us (0251). */
  whatsapp: string | null
}
export type NoPhoneRow = { lead_id: string; firm_id: string; firm_name: string; city: string | null; website: string | null; stage: GrowthStage; score: number; contact_name: string | null; bad_phone: string | null }
export type SequenceRow = {
  id: string
  name: string
  description: string | null
  active: boolean
  stop_on_reply: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}
export type SequenceStepRow = {
  id: string
  sequence_id: string
  position: number
  day_offset: number
  channel: 'email' | 'phone' | 'whatsapp' | 'linkedin' | 'other'
  title: string
  auto_send: boolean
  email_subject: string | null
  email_body: string | null
}
export type SequenceEnrollmentRow = {
  id: string
  sequence_id: string
  lead_id: string
  status: 'active' | 'completed' | 'stopped'
  stop_reason: string | null
  enrolled_by: string | null
  enrolled_at: string
  ended_at: string | null
}
export type GrowthReport = {
  channels: { source: GrowthSource; leads: number; touched: number; replied: number; demo: number; trial: number; customer: number }[]
  calls: { total: number; by_outcome: Record<string, number> }
  emails_sent: number
  emails_logged: number
  replies: number
  followups: { done: number; done_on_time: number; skipped: number; overdue_now: number }
  campaigns: { id: string; name: string; status: CampaignStatus; launched_at: string | null; recipients: number; sent: number; bounced: number; replied: number }[]
  sequences: { id: string; name: string; active: boolean; enrolled: number; running: number; replied: number }[]
  signups: { linked: number; trialing: number; paying: number; expired: number }
  trials_ending: { lead_id: string; firm: string; ends: string }[]
  stage_days: Partial<Record<GrowthStage, number>>
  stale: number
  uncalled_unreplied: number
}
export type TeamTaskStatus = 'todo' | 'in_progress' | 'done' | 'cancelled'
export type TeamTaskRow = {
  id: string
  title: string
  description: string | null
  status: TeamTaskStatus
  priority: GrowthPriority
  assignee_id: string
  created_by: string | null
  due_at: string | null
  lead_id: string | null
  organization_id: string | null
  completed_at: string | null
  completed_by: string | null
  created_at: string
  updated_at: string
}
export type TeamTaskCommentRow = { id: string; task_id: string; author_id: string | null; body: string; created_at: string }

// ── Referral partners (0226) ────────────────────────────────────────────────
export type PartnerStatus = 'pending' | 'active' | 'paused' | 'ended' | 'rejected'
export type PartnerRow = {
  id: string
  full_name: string
  email: string | null
  phone: string | null
  country: string | null
  address: string | null
  bank_name: string | null
  account_name: string | null
  account_number: string | null
  commission_rate: number
  /** Months from a firm's first payment that earn commission_rate. */
  commission_months: number
  /** Rate on payments after commission_months, while the partnership is in force. */
  ongoing_rate: number
  conversion_window_months: number
  agreement_signed_on: string | null
  status: PartnerStatus
  ended_on: string | null
  forfeited: boolean
  notes: string | null
  link_code: string
  /** Short code firms enter at sign-up (0246). */
  signup_code: string
  /** Secret for the partner's own earnings page, /partner/<token> (0247). */
  portal_token: string
  link_active: boolean
  source: 'admin' | 'online'
  agreement_version: string | null
  signed_name: string | null
  signed_at: string | null
  approved_at: string | null
  approved_by: string | null
  reject_reason: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}
export type ReferralStatus = 'pending' | 'accepted' | 'declined'
export type ReferralRow = {
  id: string
  partner_id: string
  lead_id: string
  registered_at: string
  status: ReferralStatus
  acknowledged_at: string | null
  acknowledged_by: string | null
  decline_reason: string | null
  commission_rate: number | null
  commission_cap: number | null
  prospect_consented: boolean
  source: 'admin' | 'link'
  warnings: string[]
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}
export type PartnerPayoutRow = {
  id: string
  partner_id: string
  amount: number
  currency: string
  paid_on: string
  reference: string | null
  note: string | null
  created_by: string | null
  created_at: string
}
/** growth.payment_context: shown in the "Did they pay?" box. */
export interface PaymentContext {
  recent: { paid_at: string; amount: number; currency: string; source: string; status: 'paid' | 'refunded' }[]
  referral: { partner_name: string; status: 'pending' | 'accepted'; rate: number } | null
}

/** growth.unpaid_active_referrals: referred firms that are active with no payment this period. */
export type UnpaidActiveReferral = {
  referral_id: string
  partner_id: string
  partner_name: string
  organization_id: string
  firm_name: string
  plan_name: string | null
  amount: number | null
  currency: string
  billing_cycle: string | null
  last_paid_at: string | null
}

export type CommissionLine = {
  partner_id: string
  referral_id: string
  lead_id: string
  firm_name: string
  payment_id: string
  kind: 'commission' | 'clawback'
  occurred_at: string
  payment_amount: number
  currency: string
  rate: number
  commission: number
  first_paid_at: string
  /** When the first-year rate ends and the ongoing rate starts. */
  period_ends_at: string
}
export type ReferredPayment = {
  payment_id: string
  referral_id: string
  partner_id: string
  firm_name: string
  organization_id: string
  amount: number
  currency: string
  paid_at: string
  source: 'paystack' | 'manual' | 'recorded' | 'backfill'
  status: 'paid' | 'refunded'
  refunded_at: string | null
  note: string | null
}
export type WhatsappConfig = { business_number: string; cloud_api_ready: boolean }

export type OutreachConfig = {
  auto_send_enabled: boolean
  from: string
  reply_to: string
  daily_cap: number
}

export type GrowthSettingsRow = {
  id: boolean
  scoring: ScoringConfig
  outreach: OutreachConfig
  ai: AiConfig
  webchat: WebchatConfig
  whatsapp: WhatsappConfig
  updated_at: string
  updated_by: string | null
}

type Writable<Row, Required extends keyof Row = never> = Partial<Row> & Pick<Row, Required>

export type ImportReportRow = { row: number; status: 'created' | 'merged' | 'skipped'; reason?: string; lead_id?: string }
export type ImportResult = { batch_id: string; created: number; merged: number; skipped: number; report: ImportReportRow[] }

export type UnlinkedSignup = {
  organization_id: string
  name: string
  website: string | null
  created_at: string
  subscription_status: string | null
  plan_name: string | null
  trial_ends_at: string | null
  member_count: number
  suggested_firm_id: string | null
}

export type GrowthOverview = {
  total_prospects: number
  open_leads: number
  new_leads: number
  reached: Partial<Record<GrowthStage, number>>
  by_stage: Partial<Record<GrowthStage, number>>
  closed_won: number
  closed_lost: number
  active_trials: number
  paying_customers: number
  linked_signups: number
  pipeline_value: number
  pipeline_unvalued: number
  followups_overdue: number
  followups_due_today: number
  followups_next_7_days: number
  avg_score_open: number | null
  lost_reasons: Partial<Record<GrowthLostReason, number>>
  trend_bucket: 'week' | 'month'
  trend: { bucket: string; new: number; won: number }[]
  by_source: { source: GrowthSource; leads: number; qualified: number; customers: number; lost: number }[]
  recent_activity: {
    id: string
    type: GrowthActivityType
    body: string | null
    meta: Record<string, unknown>
    occurred_at: string
    lead_id: string | null
    firm_name: string | null
    actor_name: string | null
  }[]
}

export type GrowthSchema = {
  Tables: {
    settings: {
      Row: GrowthSettingsRow
      Insert: Writable<GrowthSettingsRow, 'scoring' | 'outreach' | 'ai' | 'webchat' | 'whatsapp'>
      Update: Partial<GrowthSettingsRow>
      Relationships: []
    }
    import_batches: {
      Row: GrowthImportBatchRow
      Insert: Partial<GrowthImportBatchRow>
      Update: Partial<GrowthImportBatchRow>
      Relationships: []
    }
    firms: {
      Row: GrowthFirmRow
      Insert: Writable<Omit<GrowthFirmRow, 'normalized_name'>, 'name'>
      Update: Partial<Omit<GrowthFirmRow, 'normalized_name'>>
      Relationships: []
    }
    contacts: {
      Row: GrowthContactRow
      Insert: Writable<GrowthContactRow, 'full_name'>
      Update: Partial<GrowthContactRow>
      Relationships: [
        { foreignKeyName: 'contacts_firm_id_fkey'; columns: ['firm_id']; isOneToOne: false; referencedRelation: 'firms'; referencedColumns: ['id'] },
      ]
    }
    leads: {
      Row: GrowthLeadRow
      Insert: Writable<GrowthLeadRow, 'firm_id'>
      Update: Partial<GrowthLeadRow>
      Relationships: [
        { foreignKeyName: 'leads_firm_id_fkey'; columns: ['firm_id']; isOneToOne: false; referencedRelation: 'firms'; referencedColumns: ['id'] },
        { foreignKeyName: 'leads_primary_contact_id_fkey'; columns: ['primary_contact_id']; isOneToOne: false; referencedRelation: 'contacts'; referencedColumns: ['id'] },
      ]
    }
    activities: {
      Row: GrowthActivityRow
      Insert: Writable<GrowthActivityRow, 'type'>
      Update: Partial<GrowthActivityRow>
      Relationships: [
        { foreignKeyName: 'activities_lead_id_fkey'; columns: ['lead_id']; isOneToOne: false; referencedRelation: 'leads'; referencedColumns: ['id'] },
      ]
    }
    followups: {
      Row: GrowthFollowupRow
      Insert: Writable<GrowthFollowupRow, 'lead_id' | 'title' | 'due_at'>
      Update: Partial<GrowthFollowupRow>
      Relationships: [
        { foreignKeyName: 'followups_lead_id_fkey'; columns: ['lead_id']; isOneToOne: false; referencedRelation: 'leads'; referencedColumns: ['id'] },
        { foreignKeyName: 'followups_contact_id_fkey'; columns: ['contact_id']; isOneToOne: false; referencedRelation: 'contacts'; referencedColumns: ['id'] },
      ]
    }
    contact_consents: {
      Row: GrowthConsentRow
      Insert: Writable<GrowthConsentRow, 'contact_id' | 'channel' | 'basis'>
      Update: Partial<GrowthConsentRow>
      Relationships: []
    }
    knowledge_documents: {
      Row: KnowledgeDocumentRow
      Insert: Writable<KnowledgeDocumentRow, 'title' | 'body'>
      Update: Partial<KnowledgeDocumentRow>
      Relationships: []
    }
    knowledge_versions: {
      Row: KnowledgeVersionRow
      Insert: Writable<KnowledgeVersionRow, 'document_id' | 'version' | 'title' | 'category' | 'body' | 'status'>
      Update: Partial<KnowledgeVersionRow>
      Relationships: []
    }
    agent_runs: {
      Row: AgentRunRow
      Insert: Writable<AgentRunRow, 'task' | 'provider' | 'status'>
      Update: Partial<AgentRunRow>
      Relationships: []
    }
    webchat_sessions: {
      Row: WebchatSessionRow
      Insert: Writable<WebchatSessionRow, 'token_hash'>
      Update: Partial<WebchatSessionRow>
      Relationships: [
        { foreignKeyName: 'webchat_sessions_lead_id_fkey'; columns: ['lead_id']; isOneToOne: false; referencedRelation: 'leads'; referencedColumns: ['id'] },
      ]
    }
    webchat_messages: {
      Row: WebchatMessageRow
      Insert: Writable<WebchatMessageRow, 'session_id' | 'role' | 'body'>
      Update: Partial<WebchatMessageRow>
      Relationships: []
    }
    demo_bookings: {
      Row: DemoBookingRow
      Insert: Writable<DemoBookingRow, 'lead_id'>
      Update: Partial<DemoBookingRow>
      Relationships: [
        { foreignKeyName: 'demo_bookings_lead_id_fkey'; columns: ['lead_id']; isOneToOne: false; referencedRelation: 'leads'; referencedColumns: ['id'] },
      ]
    }
    campaigns: {
      Row: CampaignRow
      Insert: Writable<CampaignRow, 'name'>
      Update: Partial<CampaignRow>
      Relationships: []
    }
    campaign_members: {
      Row: CampaignMemberRow
      Insert: Writable<CampaignMemberRow, 'campaign_id' | 'lead_id' | 'email'>
      Update: Partial<CampaignMemberRow>
      Relationships: [
        { foreignKeyName: 'campaign_members_lead_id_fkey'; columns: ['lead_id']; isOneToOne: false; referencedRelation: 'leads'; referencedColumns: ['id'] },
      ]
    }
    email_events: {
      Row: { id: string; provider: string; provider_event_id: string | null; provider_message_id: string | null; type: string; email: string | null; payload: Json; created_at: string }
      Insert: { type: string }
      Update: Partial<{ type: string }>
      Relationships: []
    }
    sequences: {
      Row: SequenceRow
      Insert: Writable<SequenceRow, 'name'>
      Update: Partial<SequenceRow>
      Relationships: []
    }
    sequence_steps: {
      Row: SequenceStepRow
      Insert: Writable<SequenceStepRow, 'sequence_id' | 'position' | 'channel' | 'title'>
      Update: Partial<SequenceStepRow>
      Relationships: []
    }
    sequence_enrollments: {
      Row: SequenceEnrollmentRow
      Insert: Writable<SequenceEnrollmentRow, 'sequence_id' | 'lead_id'>
      Update: Partial<SequenceEnrollmentRow>
      Relationships: [
        { foreignKeyName: 'sequence_enrollments_lead_id_fkey'; columns: ['lead_id']; isOneToOne: false; referencedRelation: 'leads'; referencedColumns: ['id'] },
        { foreignKeyName: 'sequence_enrollments_sequence_id_fkey'; columns: ['sequence_id']; isOneToOne: false; referencedRelation: 'sequences'; referencedColumns: ['id'] },
      ]
    }
    tasks: {
      Row: TeamTaskRow
      Insert: Writable<TeamTaskRow, 'title' | 'assignee_id'>
      Update: Partial<TeamTaskRow>
      Relationships: [
        { foreignKeyName: 'tasks_lead_id_fkey'; columns: ['lead_id']; isOneToOne: false; referencedRelation: 'leads'; referencedColumns: ['id'] },
      ]
    }
    task_comments: {
      Row: TeamTaskCommentRow
      Insert: Writable<TeamTaskCommentRow, 'task_id' | 'body'>
      Update: Partial<TeamTaskCommentRow>
      Relationships: []
    }
    partners: {
      Row: PartnerRow
      Insert: Writable<PartnerRow, 'full_name'>
      Update: Partial<PartnerRow>
      Relationships: []
    }
    referrals: {
      Row: ReferralRow
      Insert: Writable<ReferralRow, 'partner_id' | 'lead_id'>
      Update: Partial<ReferralRow>
      Relationships: [
        { foreignKeyName: 'referrals_lead_id_fkey'; columns: ['lead_id']; isOneToOne: false; referencedRelation: 'leads'; referencedColumns: ['id'] },
        { foreignKeyName: 'referrals_partner_id_fkey'; columns: ['partner_id']; isOneToOne: false; referencedRelation: 'partners'; referencedColumns: ['id'] },
      ]
    }
    partner_payouts: {
      Row: PartnerPayoutRow
      Insert: Writable<PartnerPayoutRow, 'partner_id' | 'amount'>
      Update: Partial<PartnerPayoutRow>
      Relationships: []
    }
    suppressions: {
      Row: GrowthSuppressionRow
      Insert: Writable<GrowthSuppressionRow, 'kind' | 'value'>
      Update: Partial<GrowthSuppressionRow>
      Relationships: []
    }
  }
  Views: { [_ in never]: never }
  Functions: {
    create_lead: { Args: { p_firm: Json; p_contact: Json | null; p_lead: Json }; Returns: string }
    import_leads: { Args: { p_rows: Json; p_file_name?: string | null; p_owner?: string | null }; Returns: Json }
    undo_import: { Args: { p_batch: string }; Returns: Json }
    overview: { Args: { p_from: string; p_to: string; p_owner?: string | null; p_source?: string | null }; Returns: Json }
    unlinked_signups: { Args: { p_limit?: number }; Returns: UnlinkedSignup[] }
    is_contactable: { Args: { p_contact: string; p_channel?: string }; Returns: boolean }
    set_do_not_contact: { Args: { p_contact: string; p_reason?: string | null }; Returns: undefined }
    clear_do_not_contact: { Args: { p_contact: string }; Returns: undefined }
    can_admin: { Args: Record<string, never>; Returns: boolean }
    has_access: { Args: Record<string, never>; Returns: boolean }
    campaign_audience: { Args: { p_filters: Json; p_basis?: string }; Returns: AudienceRow[] }
    approve_campaign: { Args: { p_campaign: string }; Returns: undefined }
    unapprove_campaign: { Args: { p_campaign: string }; Returns: undefined }
    launch_campaign: { Args: { p_campaign: string }; Returns: Json }
    cancel_campaign: { Args: { p_campaign: string }; Returns: number }
    call_list: { Args: { p_limit?: number }; Returns: CallListRow[] }
    set_lead_whatsapp: { Args: { p_lead: string; p_number: string | null }; Returns: undefined }
    leads_without_phone: { Args: { p_limit?: number }; Returns: NoPhoneRow[] }
    enroll_in_sequence: { Args: { p_sequence: string; p_leads: string[]; p_start?: string | null }; Returns: Json }
    stop_enrollment: { Args: { p_enrollment: string }; Returns: undefined }
    sync_signup_stages: { Args: Record<string, never>; Returns: number }
    report: { Args: { p_from: string; p_to: string }; Returns: Json }
    log_call: { Args: { p_lead: string; p_outcome: string; p_notes?: string | null; p_callback_at?: string | null }; Returns: Json }
    commission_lines: { Args: { p_partner?: string | null }; Returns: CommissionLine[] }
    decide_partner: { Args: { p_partner: string; p_approve: boolean; p_reason?: string | null }; Returns: PartnerRow }
    reset_partner_link: { Args: { p_partner: string }; Returns: string }
    check_signup_code: { Args: { p_code: string }; Returns: Json }
    application_checks: { Args: { p_partner: string }; Returns: Json }
    claim_signup_referral: { Args: { p_org: string; p_code: string }; Returns: Json }
    referred_payments: { Args: { p_partner?: string | null }; Returns: ReferredPayment[] }
    payment_context: { Args: { p_org: string }; Returns: Json }
    unpaid_active_referrals: { Args: Record<string, never>; Returns: UnpaidActiveReferral[] }
    record_payment: { Args: { p_org: string; p_amount: number; p_paid_at: string; p_currency?: string; p_note?: string | null }; Returns: string }
    set_payment_refunded: { Args: { p_payment: string; p_refunded: boolean; p_refunded_at?: string | null }; Returns: undefined }
    delete_payment: { Args: { p_payment: string; p_reason?: string | null }; Returns: undefined }
    delete_recorded_payment: { Args: { p_payment: string }; Returns: undefined }
    search_knowledge: {
      Args: { p_query: string; p_limit?: number; p_category?: string | null }
      Returns: { id: string; title: string; category: KnowledgeCategory; template_key: string | null; body: string; snippet: string; rank: number }[]
    }
  }
  Enums: { [_ in never]: never }
  CompositeTypes: { [_ in never]: never }
}
