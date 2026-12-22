import { describe, expect, it } from 'vitest'
import type { CommissionLine, PartnerPayoutRow } from '@/shared/types/growth.types'
import { buildStatement, conversionDeadline, partnerTotals, statementMonths, termsLabel } from './commission'

const line = (over: Partial<CommissionLine>): CommissionLine => ({
  partner_id: 'p', referral_id: 'r1', lead_id: 'l', firm_name: 'Firm', payment_id: 'pay',
  kind: 'commission', occurred_at: '2027-01-10T10:00:00Z', payment_amount: 50000, currency: 'NGN',
  rate: 20, commission: 10000, first_paid_at: '2027-01-10T10:00:00Z', period_ends_at: '2028-01-10T10:00:00Z',
  ...over,
})
const payout = (over: Partial<PartnerPayoutRow>): PartnerPayoutRow => ({
  id: 'po', partner_id: 'p', amount: 10000, currency: 'NGN', paid_on: '2027-02-05', reference: null, note: null, created_by: null, created_at: '',
  ...over,
})

describe('buildStatement', () => {
  const lines = [
    line({ occurred_at: '2027-01-10T10:00:00Z' }),
    line({ occurred_at: '2027-02-10T10:00:00Z', payment_id: 'b' }),
    line({ occurred_at: '2027-02-20T10:00:00Z', kind: 'clawback', commission: -10000, payment_id: 'b' }),
  ]
  const payouts = [payout({ paid_on: '2027-02-05' })]

  it('brings forward what was owed and nets a clawback in its month', () => {
    const s = buildStatement(lines, payouts, '2027-02')
    expect(s.broughtForward).toBe(10000)
    expect(s.earned).toBe(10000)
    expect(s.clawedBack).toBe(10000)
    expect(s.paidOut).toBe(10000)
    expect(s.closingBalance).toBe(0)
    expect(s.lines).toHaveLength(2)
  })

  it('starts from zero in the first month', () => {
    const s = buildStatement(lines, payouts, '2027-01')
    expect(s.broughtForward).toBe(0)
    expect(s.closingBalance).toBe(10000)
  })

  it('ignores other currencies', () => {
    const s = buildStatement([...lines, line({ currency: 'GHS', commission: 99 })], payouts, '2027-01')
    expect(s.earned).toBe(10000)
  })
})

describe('partnerTotals', () => {
  it('sums earned, paid and owed', () => {
    const t = partnerTotals([line({}), line({ commission: 2500.5 })], [payout({ amount: 5000 })])
    expect(t).toEqual([{ currency: 'NGN', earned: 12500.5, paid: 5000, owed: 7500.5 }])
  })
  it('shows zero NGN when there is nothing yet', () => {
    expect(partnerTotals([], [])).toEqual([{ currency: 'NGN', earned: 0, paid: 0, owed: 0 }])
  })
})

describe('statementMonths', () => {
  it('lists active months newest first, including now', () => {
    const m = statementMonths([line({ occurred_at: '2027-01-10T10:00:00Z' })], [payout({ paid_on: '2027-03-01' })], new Date('2027-05-15T12:00:00'))
    expect(m).toEqual(['2027-05', '2027-03', '2027-01'])
  })
})

describe('conversionDeadline', () => {
  it('runs from acknowledgement, else registration', () => {
    expect(conversionDeadline({ acknowledged_at: '2027-01-15T12:00:00', registered_at: '2027-01-10T12:00:00' }, { conversion_window_months: 6 }).getMonth()).toBe(6)
    expect(conversionDeadline({ acknowledged_at: null, registered_at: '2027-01-10T12:00:00' }, { conversion_window_months: 6 }).getMonth()).toBe(6)
  })
})

describe('termsLabel', () => {
  it('shows the first-year rate and the ongoing rate', () => {
    expect(termsLabel({ commission_rate: 20, commission_months: 12, ongoing_rate: 12 })).toBe('20% for 12 months, then 12%')
  })
  it('leaves out an ongoing rate of 0', () => {
    expect(termsLabel({ commission_rate: 20, commission_months: 12, ongoing_rate: 0 })).toBe('20% for 12 months')
  })
})
