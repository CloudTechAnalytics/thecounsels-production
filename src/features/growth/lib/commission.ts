import { addBusinessDays, addMonths, format } from 'date-fns'
import type { CommissionLine, PartnerPayoutRow, PartnerRow, ReferralRow } from '@/shared/types/growth.types'

/**
 * Commission statements for referral partners (Referral Partnership
 * Agreement, clauses 5 and 8). The database works out every commission and
 * clawback line (growth.commission_lines); this turns lines + payouts into
 * monthly statements and balances.
 */

/** Below this a month's commission may be carried forward (clause 8.3):
 * USD 50, or the equivalent (₦5,000 for naira payments). */
export function minPayout(currency: string): number {
  return currency === 'NGN' ? 5000 : 50
}
/** Referrals should be acknowledged within 5 business days (clause 7.3). */
export const ACK_BUSINESS_DAYS = 5

const round2 = (n: number) => Math.round(n * 100) / 100

/** 'yyyy-MM' for a timestamp or date, in local time. */
export function monthKey(iso: string): string {
  return format(new Date(iso.length === 10 ? iso + 'T00:00:00' : iso), 'yyyy-MM')
}

export function monthLabel(key: string): string {
  return format(new Date(key + '-01T00:00:00'), 'MMMM yyyy')
}

export type Statement = {
  month: string
  currency: string
  lines: CommissionLine[]
  /** Owed at the start of the month (earned before it, less payouts before it). */
  broughtForward: number
  earned: number
  clawedBack: number
  paidOut: number
  payouts: PartnerPayoutRow[]
  /** Owed at the end of the month. */
  closingBalance: number
}

export function buildStatement(lines: CommissionLine[], payouts: PartnerPayoutRow[], month: string, currency = 'NGN'): Statement {
  const ls = lines.filter((l) => l.currency === currency)
  const ps = payouts.filter((p) => p.currency === currency)
  const before = (iso: string) => monthKey(iso) < month
  const inMonth = (iso: string) => monthKey(iso) === month

  const earnedBefore = ls.filter((l) => before(l.occurred_at)).reduce((s, l) => s + Number(l.commission), 0)
  const paidBefore = ps.filter((p) => before(p.paid_on)).reduce((s, p) => s + Number(p.amount), 0)
  const monthLines = ls.filter((l) => inMonth(l.occurred_at))
  const monthPayouts = ps.filter((p) => inMonth(p.paid_on))
  const earned = monthLines.filter((l) => l.kind === 'commission').reduce((s, l) => s + Number(l.commission), 0)
  const clawedBack = -monthLines.filter((l) => l.kind === 'clawback').reduce((s, l) => s + Number(l.commission), 0)
  const paidOut = monthPayouts.reduce((s, p) => s + Number(p.amount), 0)
  const broughtForward = round2(earnedBefore - paidBefore)
  return {
    month,
    currency,
    lines: monthLines,
    broughtForward,
    earned: round2(earned),
    clawedBack: round2(clawedBack),
    paidOut: round2(paidOut),
    payouts: monthPayouts,
    closingBalance: round2(broughtForward + earned - clawedBack - paidOut),
  }
}

export type Totals = { currency: string; earned: number; paid: number; owed: number }

/** Lifetime totals per currency. */
export function partnerTotals(lines: CommissionLine[], payouts: PartnerPayoutRow[]): Totals[] {
  const map = new Map<string, Totals>()
  const get = (c: string) => map.get(c) ?? map.set(c, { currency: c, earned: 0, paid: 0, owed: 0 }).get(c)!
  for (const l of lines) get(l.currency).earned += Number(l.commission)
  for (const p of payouts) get(p.currency).paid += Number(p.amount)
  for (const t of map.values()) {
    t.earned = round2(t.earned)
    t.paid = round2(t.paid)
    t.owed = round2(t.earned - t.paid)
  }
  if (map.size === 0) return [{ currency: 'NGN', earned: 0, paid: 0, owed: 0 }]
  return [...map.values()]
}

/** Months that have any activity, newest first, always including the current month. */
export function statementMonths(lines: CommissionLine[], payouts: PartnerPayoutRow[], now = new Date()): string[] {
  const set = new Set<string>([format(now, 'yyyy-MM')])
  for (const l of lines) set.add(monthKey(l.occurred_at))
  for (const p of payouts) set.add(monthKey(p.paid_on))
  return [...set].sort().reverse()
}

/** "20% for 12 months, then 12%" — the partner's commission terms in one line. */
export function termsLabel(p: Pick<PartnerRow, 'commission_rate' | 'commission_months' | 'ongoing_rate'>): string {
  const first = `${Number(p.commission_rate)}% for ${p.commission_months} months`
  const later = Number(p.ongoing_rate ?? 0)
  return later > 0 ? `${first}, then ${later}%` : first
}

/** The firm must start paying by this date to count (clause 7.4(c)). */
export function conversionDeadline(r: Pick<ReferralRow, 'acknowledged_at' | 'registered_at'>, p: Pick<PartnerRow, 'conversion_window_months'>): Date {
  return addMonths(new Date(r.acknowledged_at ?? r.registered_at), p.conversion_window_months)
}

/** Acknowledge by this date (clause 7.3). */
export function acknowledgeBy(r: Pick<ReferralRow, 'registered_at'>): Date {
  return addBusinessDays(new Date(r.registered_at), ACK_BUSINESS_DAYS)
}

export type ReferralProgress = {
  earned: number
  currency: string
  firstPaidAt: string | null
  periodEndsAt: string | null
}

export function referralProgress(referralId: string, lines: CommissionLine[]): ReferralProgress {
  const mine = lines.filter((l) => l.referral_id === referralId)
  return {
    earned: round2(mine.reduce((s, l) => s + Number(l.commission), 0)),
    currency: mine[0]?.currency ?? 'NGN',
    firstPaidAt: mine[0]?.first_paid_at ?? null,
    periodEndsAt: mine[0]?.period_ends_at ?? null,
  }
}
