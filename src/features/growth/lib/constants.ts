import type { BadgeProps } from '@/shared/components/ui/badge'
import type {
  GrowthActivityType,
  GrowthChannel,
  GrowthConfidence,
  GrowthFirmType,
  GrowthInterest,
  GrowthLostReason,
  GrowthPriority,
  GrowthSizeBand,
  GrowthSource,
  GrowthStage,
} from '@/shared/types/growth.types'

/** The nine pipeline stages, in order. Lost / Disqualified are closed outcomes. */
export const PIPELINE_STAGES = [
  'new',
  'researched',
  'qualified',
  'contacted',
  'engaged',
  'demo_booked',
  'trial',
  'negotiation',
  'customer',
] as const satisfies readonly GrowthStage[]

export const CLOSED_STAGES = ['customer', 'lost', 'disqualified'] as const satisfies readonly GrowthStage[]
export const ALL_STAGES: GrowthStage[] = [...PIPELINE_STAGES, 'lost', 'disqualified']

export const STAGE_META: Record<GrowthStage, { label: string; variant: BadgeProps['variant'] }> = {
  new: { label: 'New', variant: 'muted' },
  researched: { label: 'Researched', variant: 'secondary' },
  qualified: { label: 'Qualified', variant: 'default' },
  contacted: { label: 'Contacted', variant: 'default' },
  engaged: { label: 'Engaged', variant: 'default' },
  demo_booked: { label: 'Demo booked', variant: 'warning' },
  trial: { label: 'Trial', variant: 'warning' },
  negotiation: { label: 'Negotiation', variant: 'warning' },
  customer: { label: 'Customer', variant: 'success' },
  lost: { label: 'Lost', variant: 'destructive' },
  disqualified: { label: 'Disqualified', variant: 'muted' },
}

export const isOpenStage = (s: GrowthStage) => !(CLOSED_STAGES as readonly GrowthStage[]).includes(s)

export const SOURCE_LABEL: Record<GrowthSource, string> = {
  website: 'Website',
  signup: 'Self sign-up',
  referral: 'Referral',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  facebook: 'Facebook',
  cold_email: 'Cold email',
  inbound_email: 'Inbound email',
  whatsapp: 'WhatsApp',
  phone: 'Phone',
  event: 'Event',
  import: 'Import',
  other: 'Other',
}
export const SOURCES = Object.keys(SOURCE_LABEL) as GrowthSource[]

export const LOST_REASON_LABEL: Record<GrowthLostReason, string> = {
  no_response: 'No response',
  no_budget: 'No budget',
  chose_competitor: 'Chose a competitor',
  not_a_fit: 'Not a fit',
  timing: 'Bad timing',
  unreachable: 'Unreachable',
  other: 'Other',
}

export const INTEREST_LABEL: Record<GrowthInterest, string> = {
  none: 'No interest shown yet',
  aware: 'Aware (viewed, followed, liked)',
  replied: 'Replied to us',
  meeting_requested: 'Asked to meet or talk',
  demo_or_trial: 'Asked for a demo / started a trial',
}

export const FIRM_TYPE_LABEL: Record<GrowthFirmType, string> = {
  law_firm: 'Law firm',
  chambers: 'Chambers',
  legal_department: 'In-house legal department',
  other: 'Other',
}

export const SIZE_BANDS: GrowthSizeBand[] = ['solo', '2-5', '6-15', '16-50', '51-200', '200+']
export const SIZE_LABEL: Record<GrowthSizeBand, string> = {
  solo: 'Sole practitioner',
  '2-5': '2–5 lawyers',
  '6-15': '6–15 lawyers',
  '16-50': '16–50 lawyers',
  '51-200': '51–200 lawyers',
  '200+': '200+ lawyers',
}

export const CONFIDENCE_LABEL: Record<GrowthConfidence, string> = { low: 'Low', medium: 'Medium', high: 'High' }

export const CHANNEL_LABEL: Record<GrowthChannel, string> = {
  email: 'Email',
  phone: 'Phone call',
  whatsapp: 'WhatsApp',
  linkedin: 'LinkedIn',
  meeting: 'Meeting',
  other: 'Other',
}

export const PRIORITY_META: Record<GrowthPriority, { label: string; variant: BadgeProps['variant'] }> = {
  low: { label: 'Low', variant: 'muted' },
  medium: { label: 'Medium', variant: 'secondary' },
  high: { label: 'High', variant: 'warning' },
  urgent: { label: 'Urgent', variant: 'destructive' },
}

export const ACTIVITY_LABEL: Record<GrowthActivityType, string> = {
  note: 'Note',
  call: 'Call',
  email: 'Email',
  linkedin: 'LinkedIn',
  whatsapp: 'WhatsApp',
  meeting: 'Meeting',
  other: 'Interaction',
  created: 'Lead created',
  stage_change: 'Stage changed',
  assignment: 'Owner changed',
  linked_signup: 'Linked to a sign-up',
  followup_done: 'Follow-up done',
  imported: 'Imported',
  do_not_contact: 'Do not contact',
  consent: 'Consent',
}

/** Common practice areas, offered as suggestions (free text is still allowed). */
export const PRACTICE_AREAS = [
  'Litigation',
  'Corporate & Commercial',
  'Banking & Finance',
  'Real Estate & Property',
  'Energy, Oil & Gas',
  'Employment & Labour',
  'Intellectual Property',
  'Tax',
  'Maritime & Shipping',
  'Family',
  'Criminal',
  'Arbitration & ADR',
  'Telecoms & Technology',
  'Immigration',
] as const

/** Typical operational pain we hear about — suggestions, free text allowed. */
export const PAIN_POINTS = [
  'Missed or clashing hearing dates',
  'Billing / invoicing in spreadsheets',
  'Documents scattered across email and drives',
  'No view of matter progress',
  'Unbilled time',
  'Manual HR / leave tracking',
  'Payroll done by hand',
  'Poor client updates',
] as const

/** ISO-3166 codes offered in country pickers: main common-law markets first, then all of Africa. */
export const COUNTRY_CODES = [
  'US', 'GB', 'CA', 'AU', 'NZ', 'IE', 'AE', 'SG', 'IN', 'JM', 'TT', 'BB', 'BS', 'MY', 'HK',
  'NG', 'GH', 'KE', 'ZA', 'UG', 'TZ', 'RW', 'ZM', 'ZW', 'BW', 'NA', 'MW', 'ET', 'EG', 'MA', 'CM', 'SN', 'CI',
  'SL', 'LR', 'GM', 'MU', 'MZ', 'AO', 'TN', 'DZ', 'CD', 'CG', 'BJ', 'TG', 'BF', 'ML', 'NE', 'TD', 'SD', 'SS',
  'SO', 'DJ', 'ER', 'GA', 'GQ', 'GN', 'GW', 'CV', 'ST', 'LS', 'SZ', 'MG', 'SC', 'KM', 'LY', 'MR', 'BI', 'CF',
] as const

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null
export function countryName(code: string | null | undefined): string {
  if (!code) return '—'
  try {
    return regionNames?.of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}
