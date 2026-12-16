import { describe, expect, it } from 'vitest'
import { accountBalance, clientBalance, clientBalances, reconcileStatus, withRunningBalance } from './trust'

const tx = (id: string, client: string, direction: 1 | -1, amount: number, date: string, account = 'A') => ({
  id, trust_account_id: account, client_id: client, direction, amount, entry_date: date, created_at: `${date}T10:00:00Z`,
})

const txns = [
  tx('1', 'c1', 1, 1000, '2027-01-02'),
  tx('2', 'c1', -1, 300, '2027-01-05'),
  tx('3', 'c2', 1, 500, '2027-01-03'),
  tx('4', 'c2', -1, 500, '2027-01-09'),
  tx('5', 'c1', 1, 99, '2027-01-04', 'B'),
]

describe('trust balances', () => {
  it('account balance = sum of its entries', () => {
    expect(accountBalance(txns, 'A')).toBe(700)
    expect(accountBalance(txns, 'B')).toBe(99)
  })
  it('register balance equals the sum of client ledgers', () => {
    const sum = clientBalances(txns, 'A').reduce((s, c) => s + c.balance, 0)
    expect(sum).toBe(accountBalance(txns, 'A'))
  })
  it('per-client balance and ordering', () => {
    expect(clientBalance(txns, 'A', 'c1')).toBe(700)
    expect(clientBalances(txns, 'A').map((c) => [c.clientId, c.balance])).toEqual([['c1', 700], ['c2', 0]])
  })
  it('client ledger runs in date order', () => {
    expect(withRunningBalance(txns, 'A', 'c1').map((t) => t.running)).toEqual([1000, 700])
    expect(withRunningBalance(txns, 'A').map((t) => t.id)).toEqual(['1', '3', '2', '4'])
  })
})

describe('reconcileStatus', () => {
  const today = new Date('2027-03-10T12:00:00')
  it('flags never reconciled, out of balance and overdue', () => {
    expect(reconcileStatus(undefined, today).label).toBe('Never reconciled')
    expect(reconcileStatus({ statement_date: '2027-03-01', is_balanced: false }, today).tone).toBe('destructive')
    expect(reconcileStatus({ statement_date: '2027-01-31', is_balanced: true }, today).label).toBe('Reconciliation due')
    expect(reconcileStatus({ statement_date: '2027-02-28', is_balanced: true }, today).label).toBe('Reconciled')
  })
})
