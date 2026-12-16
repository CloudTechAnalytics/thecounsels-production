import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/shared/lib/supabase'
import type { TrustAccountKind, TrustAccountRow, TrustReconciliationRow, TrustTransactionRow } from '@/shared/types/database.types'

/** Trust (IOLTA / client account) accounting — Billing → Trust. Writes go
 * through the 0231 functions, which enforce the rules. */

export type TrustTransaction = TrustTransactionRow & {
  client: { id: string; display_name: string } | null
  matter: { id: string; matter_number: string | null; title: string } | null
  invoice: { id: string; invoice_number: string | null } | null
}

const TX_SELECT = '*, client:clients(id, display_name), matter:matters(id, matter_number, title), invoice:invoices(id, invoice_number)'

export const trustService = {
  async listAccounts(orgId: string): Promise<TrustAccountRow[]> {
    const { data, error } = await supabase.from('trust_accounts').select('*').eq('organization_id', orgId).order('created_at')
    if (error) throw error
    return (data ?? []) as TrustAccountRow[]
  },

  async listTransactions(orgId: string): Promise<TrustTransaction[]> {
    const out: TrustTransaction[] = []
    // Page through: a busy trust account easily passes the 1,000-row default.
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('trust_transactions')
        .select(TX_SELECT)
        .eq('organization_id', orgId)
        .order('entry_date', { ascending: true })
        .order('created_at', { ascending: true })
        .range(from, from + 999)
      if (error) throw error
      out.push(...((data ?? []) as unknown as TrustTransaction[]))
      if (!data || data.length < 1000) break
    }
    return out
  },

  async listReconciliations(orgId: string): Promise<TrustReconciliationRow[]> {
    const { data, error } = await supabase.from('trust_reconciliations').select('*').eq('organization_id', orgId).order('statement_date', { ascending: false })
    if (error) throw error
    return (data ?? []) as TrustReconciliationRow[]
  },

  async saveAccount(orgId: string, input: { id?: string; name: string; kind: TrustAccountKind; bank_name: string; account_last4: string; opened_on: string; notes: string; is_active: boolean }): Promise<string> {
    const { data, error } = await supabase.rpc('trust_save_account', {
      p_org: orgId, p_id: input.id ?? null, p_name: input.name, p_kind: input.kind, p_bank_name: input.bank_name || null,
      p_account_last4: input.account_last4 || null, p_opened_on: input.opened_on || null, p_notes: input.notes || null, p_is_active: input.is_active,
    })
    if (error) throw error
    return data as string
  },

  async record(input: { account: string; client: string; matter: string | null; kind: 'deposit' | 'disbursement' | 'fee_transfer'; amount: number; date: string; reference?: string; counterparty?: string; memo?: string; invoice?: string | null }): Promise<string> {
    const { data, error } = await supabase.rpc('trust_record', {
      p_account: input.account, p_client: input.client, p_matter: input.matter, p_kind: input.kind, p_amount: input.amount, p_entry_date: input.date,
      p_reference: input.reference || null, p_counterparty: input.counterparty || null, p_memo: input.memo || null, p_invoice: input.invoice ?? null,
    })
    if (error) throw error
    return data as string
  },

  /** Only an account with no entries and no reconciliations (0233). */
  async deleteAccount(id: string): Promise<void> {
    const { error } = await supabase.rpc('trust_delete_account', { p_account: id })
    if (error) throw error
  },

  /** Delete an entry (a reversed pair goes together); audit-logged with a copy (0234). */
  async deleteEntry(id: string, reason: string): Promise<void> {
    const { error } = await supabase.rpc('trust_delete_entry', { p_transaction: id, p_reason: reason })
    if (error) throw error
  },

  async deleteReconciliation(id: string, reason: string): Promise<void> {
    const { error } = await supabase.rpc('trust_delete_reconciliation', { p_reconciliation: id, p_reason: reason })
    if (error) throw error
  },

  async reverse(id: string, reason: string): Promise<void> {
    const { error } = await supabase.rpc('trust_reverse', { p_transaction: id, p_reason: reason })
    if (error) throw error
  },

  async reconcile(account: string, statementDate: string, statementBalance: number, notes: string): Promise<TrustReconciliationRow> {
    const { data, error } = await supabase.rpc('trust_reconcile', { p_account: account, p_statement_date: statementDate, p_statement_balance: statementBalance, p_notes: notes || null })
    if (error) throw error
    return data as TrustReconciliationRow
  },
}

const keys = {
  accounts: (org: string | null) => ['trust', org, 'accounts'] as const,
  txns: (org: string | null) => ['trust', org, 'transactions'] as const,
  recs: (org: string | null) => ['trust', org, 'reconciliations'] as const,
}

export const useTrustAccounts = (org: string | null) =>
  useQuery({ queryKey: keys.accounts(org), enabled: Boolean(org), queryFn: () => trustService.listAccounts(org!) })
export const useTrustTransactions = (org: string | null) =>
  useQuery({ queryKey: keys.txns(org), enabled: Boolean(org), queryFn: () => trustService.listTransactions(org!) })
export const useTrustReconciliations = (org: string | null) =>
  useQuery({ queryKey: keys.recs(org), enabled: Boolean(org), queryFn: () => trustService.listReconciliations(org!) })

function useInvalidateTrust() {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['trust'] })
    // Fee transfers record invoice payments.
    qc.invalidateQueries({ queryKey: ['billing'] })
    qc.invalidateQueries({ queryKey: ['invoice'] })
  }
}

export function useSaveTrustAccount(org: string | null) {
  const invalidate = useInvalidateTrust()
  return useMutation({ mutationFn: (input: Parameters<typeof trustService.saveAccount>[1]) => trustService.saveAccount(org!, input), onSuccess: invalidate })
}
export function useDeleteTrustAccount() {
  const invalidate = useInvalidateTrust()
  return useMutation({ mutationFn: (id: string) => trustService.deleteAccount(id), onSuccess: invalidate })
}
export function useRecordTrust() {
  const invalidate = useInvalidateTrust()
  return useMutation({ mutationFn: trustService.record, onSuccess: invalidate })
}
export function useDeleteTrustEntry() {
  const invalidate = useInvalidateTrust()
  return useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => trustService.deleteEntry(id, reason), onSuccess: invalidate })
}
export function useDeleteTrustReconciliation() {
  const invalidate = useInvalidateTrust()
  return useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => trustService.deleteReconciliation(id, reason), onSuccess: invalidate })
}
export function useReverseTrust() {
  const invalidate = useInvalidateTrust()
  return useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => trustService.reverse(id, reason), onSuccess: invalidate })
}
export function useReconcileTrust() {
  const invalidate = useInvalidateTrust()
  return useMutation({
    mutationFn: ({ account, date, balance, notes }: { account: string; date: string; balance: number; notes: string }) => trustService.reconcile(account, date, balance, notes),
    onSuccess: invalidate,
  })
}
