import { supabase } from '@/shared/lib/supabase'
import type { FirmSetupValues } from '@/features/onboarding/schemas'
import type { BillingCycle, Plan, PlanPrice } from '@/shared/types/database.types'
import { cleanReferralCode, clearReferralCode } from '@/shared/lib/referral-code'
import { logClientError } from '@/shared/lib/error-log'

export type PlanWithPrices = Plan & { plan_prices: PlanPrice[] }

export interface RegistrationSettingsRow {
  id: boolean
  trial_enabled: boolean
  trial_duration_days: number
  trial_plan_id: string | null
  trial_future_price: number | null
  trial_plan: Plan | null
}

export const onboardingService = {
  /** Whether a trial is offered at all, and its default length — Platform-Console-configurable. */
  async getRegistrationSettings(): Promise<RegistrationSettingsRow> {
    const { data, error } = await supabase
      .from('registration_settings')
      .select('*, trial_plan:plans(*)')
      .eq('id', true)
      .single()
    if (error) throw error
    return data as unknown as RegistrationSettingsRow
  },

  /** The 4 plans the onboarding plan step lets a registering firm choose
   * among, each carrying every currency it's priced in (0161) — the plan
   * step picks whichever currency row matches the registrant's choice. */
  async getSelectablePlans(): Promise<PlanWithPrices[]> {
    const { data, error } = await supabase
      .from('plans')
      .select('*, plan_prices(*)')
      .eq('is_active', true)
      .order('sort_order')
    if (error) throw error
    return (data ?? []) as unknown as PlanWithPrices[]
  },

  /**
   * Cheap, fully-derived onboarding-checklist state — no dedicated schema,
   * same "resume for free" philosophy as the rest of this feature. All four
   * counts are simple head-count queries, same shape as matters.service.ts's
   * getSummary().
   */
  async getChecklistStatus(organizationId: string): Promise<{
    teamInvited: boolean
    hasManagingPartner: boolean
    hasClient: boolean
    hasMatter: boolean
    hasTask: boolean
  }> {
    const [members, managingPartners, clients, matters, tasks] = await Promise.all([
      supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId).eq('status', 'active'),
      // Registration no longer assumes the registrant is the Managing
      // Partner (0154) — an org can genuinely have none yet, which the
      // checklist calls out specifically rather than folding into the
      // generic "invite your team" step.
      supabase
        .from('memberships')
        .select('id, role:roles!inner(key)', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('status', 'active')
        .eq('role.key', 'managing_partner'),
      supabase.from('clients').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId),
      supabase.from('matters').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId),
      supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId),
    ])
    for (const r of [members, managingPartners, clients, matters, tasks]) if (r.error) throw r.error
    return {
      teamInvited: (members.count ?? 0) > 1,
      hasManagingPartner: (managingPartners.count ?? 0) > 0,
      hasClient: (clients.count ?? 0) > 0,
      hasMatter: (matters.count ?? 0) > 0,
      hasTask: (tasks.count ?? 0) > 0,
    }
  },

  /** Atomic self-service org + trial + owner-membership creation. See
   * register_organization() (migration 0154) — the registrant keeps
   * account ownership regardless, but their own membership role now
   * follows what they actually said they are, instead of unconditionally
   * becoming Managing Partner. */
  async registerOrganization(values: FirmSetupValues, planId: string, currency = 'NGN') {
    const { data, error } = await supabase.rpc('register_organization', {
      p_name: values.firmName.trim(),
      p_slug: values.shortName.trim(),
      p_plan_id: planId,
      p_legal_name: values.legalName?.trim() || null,
      p_country: values.country || null,
      p_timezone: values.timezone || null,
      p_website: values.website?.trim() || null,
      p_industry: values.industry?.trim() || null,
      p_user_count: values.userCount ?? null,
      p_practice_areas: values.practiceAreas.length > 0 ? values.practiceAreas : null,
      p_registrant_role: values.registrantRole,
      p_currency: currency,
    })
    if (error) throw error
    const orgId = (data as { id?: string } | null)?.id
    // Pricing checks (0253): where this sign-up came from — the hosting's
    // country for this visitor and the device's own time zone. Best effort:
    // never allowed to fail the sign-up, and waited for at most 2.5 seconds
    // (the pay-now path leaves for Paystack right after this returns).
    if (orgId) {
      const record = (async () => {
        try {
          const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null
          let ipCountry: string | null = null
          try {
            const res = await fetch('/api/geo', { cache: 'no-store' })
            if (res.ok) ipCountry = ((await res.json()) as { country?: string | null }).country ?? null
          } catch { /* no geo endpoint (local dev): time zone only */ }
          await supabase.rpc('record_signup_location', { p_org: orgId, p_ip_country: ipCountry, p_timezone: tz })
        } catch (err) {
          logClientError(err, { source: 'onboarding.recordSignupLocation', context: { organizationId: orgId } })
        }
      })()
      await Promise.race([record, new Promise((r) => setTimeout(r, 2500))])
    }
    // Referral code (0246): record the referral against the new firm. Never
    // allowed to fail the sign-up; the result is only logged.
    const code = cleanReferralCode(values.referralCode)
    if (code && orgId) {
      try {
        const { data: claim, error: claimError } = await supabase.schema('growth').rpc('claim_signup_referral', { p_org: orgId, p_code: code })
        if (claimError) throw claimError
        const status = (claim as { status?: string } | null)?.status
        if (status !== 'registered' && status !== 'already_registered') console.warn('Referral code not applied:', claim)
      } catch (err) {
        logClientError(err, { source: 'onboarding.claimReferral', context: { organizationId: orgId } })
      }
      clearReferralCode()
    }
    return data
  },

  /** Who a referral code belongs to (first name only), while the firm types it. */
  async checkReferralCode(code: string): Promise<{ ok: boolean; first_name?: string }> {
    const { data, error } = await supabase.schema('growth').rpc('check_signup_code', { p_code: cleanReferralCode(code) })
    if (error) return { ok: false }
    return (data as { ok: boolean; first_name?: string } | null) ?? { ok: false }
  },

  /** "Pay manually / Contact us" — the fallback for a country/card Paystack
   * can't currently take payment from. Never marks anything paid: moves the
   * subscription to payment_status='pending', status='awaiting_payment',
   * fully blocked (RequireActiveSubscription) until a platform admin
   * reviews it in the Platform Console. See request_manual_payment()
   * (migration 0167) for the real amount/currency resolution. */
  async requestManualPayment(organizationId: string, planId: string, currency: string, billingCycle: BillingCycle, country?: string | null) {
    const { data, error } = await supabase.rpc('request_manual_payment', {
      p_org: organizationId,
      p_plan_id: planId,
      p_currency: currency,
      p_billing_cycle: billingCycle,
      p_country: country || null,
    })
    if (error) throw error
    return data
  },
}
