import { differenceInCalendarDays } from 'date-fns'
import type { TrustEntryKind, TrustReconciliationRow, TrustTransactionRow } from '@/shared/types/database.types'

/**
 * Trust (IOLTA / client account) ledger maths for the Billing → Trust tab.
 * The database enforces the rules (migration 0231); this only presents them.
 * Every entry belongs to one client, so the register balance always equals
 * the sum of the client ledgers; the bank statement is the third side of the
 * three-way reconciliation.
 */

export const ENTRY_LABEL: Record<TrustEntryKind, string> = {
  deposit: 'Deposit',
  disbursement: 'Payment out',
  fee_transfer: 'Fees to firm',
  reversal: 'Reversal',
}

/** Reconcile at least monthly; flag after this many days. */
export const RECONCILE_EVERY_DAYS = 31

type Tx = Pick<TrustTransactionRow, 'id' | 'trust_account_id' | 'client_id' | 'direction' | 'amount' | 'entry_date' | 'created_at'>

const round2 = (n: number) => Math.round(n * 100) / 100
const signed = (t: Tx) => t.direction * Number(t.amount)
const byDate = (a: Tx, b: Tx) => a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at)

export function accountBalance(txns: Tx[], accountId: string): number {
  return round2(txns.filter((t) => t.trust_account_id === accountId).reduce((s, t) => s + signed(t), 0))
}

export type ClientBalance = { clientId: string; balance: number; lastActivity: string }

/** Every client with money (or history) in the account, largest balance first. */
export function clientBalances(txns: Tx[], accountId: string): ClientBalance[] {
  const map = new Map<string, ClientBalance>()
  for (const t of txns) {
    if (t.trust_account_id !== accountId) continue
    const cur = map.get(t.client_id) ?? { clientId: t.client_id, balance: 0, lastActivity: t.entry_date }
    cur.balance += signed(t)
    if (t.entry_date > cur.lastActivity) cur.lastActivity = t.entry_date
    map.set(t.client_id, cur)
  }
  return [...map.values()].map((c) => ({ ...c, balance: round2(c.balance) })).sort((a, b) => b.balance - a.balance)
}

export function clientBalance(txns: Tx[], accountId: string, clientId: string): number {
  return round2(txns.filter((t) => t.trust_account_id === accountId && t.client_id === clientId).reduce((s, t) => s + signed(t), 0))
}

/** Entries oldest first with the balance after each one. Pass a client to get that client's ledger. */
export function withRunningBalance<T extends Tx>(txns: T[], accountId: string, clientId?: string): (T & { running: number })[] {
  let run = 0
  return txns
    .filter((t) => t.trust_account_id === accountId && (!clientId || t.client_id === clientId))
    .sort(byDate)
    .map((t) => {
      run = round2(run + signed(t))
      return { ...t, running: run }
    })
}

export type ReconcileStatus = { label: string; tone: 'success' | 'warning' | 'destructive'; detail: string }

export function reconcileStatus(last: Pick<TrustReconciliationRow, 'statement_date' | 'is_balanced'> | undefined, today = new Date()): ReconcileStatus {
  if (!last) return { label: 'Never reconciled', tone: 'warning', detail: 'Reconcile against your bank statement every month.' }
  const days = differenceInCalendarDays(today, new Date(last.statement_date + 'T00:00:00'))
  if (!last.is_balanced) return { label: 'Out of balance', tone: 'destructive', detail: 'The last reconciliation did not balance. Find the difference before the next one.' }
  if (days > RECONCILE_EVERY_DAYS) return { label: 'Reconciliation due', tone: 'warning', detail: `Last reconciled ${days} days ago.` }
  return { label: 'Reconciled', tone: 'success', detail: `Balanced ${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`}.` }
}
