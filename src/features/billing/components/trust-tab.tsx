import * as React from 'react'
import { format } from 'date-fns'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Download, Landmark, Plus, Receipt, Scale, Trash2, Undo2 } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import { useClients } from '@/features/clients/hooks/use-clients'
import { useMatters } from '@/features/matters/hooks/use-matters'
import { useInvoices } from '@/features/billing/hooks/use-billing'
import {
  useDeleteTrustAccount,
  useDeleteTrustEntry,
  useDeleteTrustReconciliation,
  useReconcileTrust,
  useRecordTrust,
  useReverseTrust,
  useSaveTrustAccount,
  useTrustAccounts,
  useTrustReconciliations,
  useTrustTransactions,
  type TrustTransaction,
} from '@/features/billing/hooks/use-trust'
import { ENTRY_LABEL, accountBalance, clientBalance, clientBalances, reconcileStatus, withRunningBalance } from '@/features/billing/lib/trust'
import { printClientLedger, printReconciliation } from '@/features/billing/lib/print-trust'
import { StatTile } from '@/features/dashboard/components/stat-tile'
import { EmptyState } from '@/shared/components/empty-state'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'
import { currencySymbol } from '@/shared/lib/firm-region'
import { cn } from '@/shared/lib/utils'
import type { TrustAccountKind, TrustAccountRow, TrustReconciliationRow } from '@/shared/types/database.types'

const NONE = '__none__'
const today = () => format(new Date(), 'yyyy-MM-dd')
const d = (iso: string | null | undefined) => (iso ? format(new Date(iso.length === 10 ? iso + 'T00:00:00' : iso), 'd MMM yyyy') : '—')
const KIND_LABEL: Record<TrustAccountKind, string> = { iolta: 'IOLTA (pooled)', trust: 'Separate trust account', client: 'Client account' }

function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

// ── Account ───────────────────────────────────────────────────────────────────
function AccountDialog({ open, onOpenChange, account, onSaved, unused, onDeleted }: { open: boolean; onOpenChange: (o: boolean) => void; account?: TrustAccountRow | null; onSaved?: (id: string) => void; unused?: boolean; onDeleted?: () => void }) {
  const { activeOrgId } = useAuth()
  const save = useSaveTrustAccount(activeOrgId)
  const del = useDeleteTrustAccount()
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const blank = { name: '', kind: 'iolta' as TrustAccountKind, bank_name: '', account_last4: '', opened_on: '', notes: '', is_active: true }
  const [f, setF] = React.useState(blank)
  React.useEffect(() => {
    if (!open) return
    setConfirmDelete(false)
    setF(account ? { name: account.name, kind: account.kind, bank_name: account.bank_name ?? '', account_last4: account.account_last4 ?? '', opened_on: account.opened_on ?? '', notes: account.notes ?? '', is_active: account.is_active } : blank)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, account])
  const submit = async () => {
    if (!f.name.trim()) return toast.error('Give the account a name')
    try {
      const id = await save.mutateAsync({ id: account?.id, ...f })
      toast.success(account ? 'Account updated' : 'Trust account added')
      onOpenChange(false)
      onSaved?.(id)
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) })
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{account ? 'Trust account' : 'Add a trust account'}</DialogTitle>
          <DialogDescription>The bank account where you hold client money, kept separate from the firm’s own money.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. IOLTA — Chase" /></Field>
          <Field label="Type">
            <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v as TrustAccountKind })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(KIND_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Opened on"><Input type="date" value={f.opened_on} onChange={(e) => setF({ ...f, opened_on: e.target.value })} /></Field>
          <Field label="Bank"><Input value={f.bank_name} onChange={(e) => setF({ ...f, bank_name: e.target.value })} /></Field>
          <Field label="Last 4 digits" hint="Never the full number"><Input maxLength={6} value={f.account_last4} onChange={(e) => setF({ ...f, account_last4: e.target.value.replace(/[^0-9A-Za-z]/g, '') })} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          {account && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="h-4 w-4" checked={!f.is_active} onChange={(e) => setF({ ...f, is_active: !e.target.checked })} /> Account closed (no new entries)
            </label>
          )}
        </div>
        {account && !unused && (
          <p className="text-xs text-muted-foreground">This account has entries or reconciliations. Delete those first if you want to delete the account, or simply close it.</p>
        )}
        {account && unused && confirmDelete && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            Delete “{account.name}”? It has never been used, so no records are lost. Tap Delete again to confirm.
          </p>
        )}
        <DialogFooter className="gap-2 sm:justify-between">
          {account && unused ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              loading={del.isPending}
              onClick={async () => {
                if (!confirmDelete) return setConfirmDelete(true)
                try {
                  await del.mutateAsync(account.id)
                  toast.success('Trust account deleted')
                  onOpenChange(false)
                  onDeleted?.()
                } catch (err) {
                  toast.error('Not deleted', { description: errorMessage(err) })
                }
              }}
            >
              {confirmDelete ? 'Delete' : 'Delete account'}
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={submit} loading={save.isPending}>Save</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Money in / out ────────────────────────────────────────────────────────────
type EntryKind = 'deposit' | 'disbursement' | 'fee_transfer'
const ENTRY_COPY: Record<EntryKind, { title: string; description: string; counterparty: string; button: string }> = {
  deposit: { title: 'Deposit client money', description: 'Money received into trust for a client: a retainer, settlement or money for costs.', counterparty: 'Received from', button: 'Record deposit' },
  disbursement: { title: 'Pay out of trust', description: 'Money paid from a client’s trust funds to someone else, or back to the client.', counterparty: 'Paid to', button: 'Record payment' },
  fee_transfer: { title: 'Transfer earned fees', description: 'Move money you have earned from the client’s trust funds to the firm’s own account. Choose an invoice to pay it.', counterparty: 'Paid to', button: 'Transfer fees' },
}

function EntryDialog({
  open, onOpenChange, kind, account, txns, presetClient,
}: { open: boolean; onOpenChange: (o: boolean) => void; kind: EntryKind; account: TrustAccountRow; txns: TrustTransaction[]; presetClient?: string | null }) {
  const { activeOrgId } = useAuth()
  const record = useRecordTrust()
  const { data: clients = [] } = useClients(activeOrgId, {})
  const [f, setF] = React.useState({ client: '', matter: '', invoice: '', amount: '', date: today(), reference: '', counterparty: '', memo: '' })
  const { data: matters = [] } = useMatters(f.client ? activeOrgId : null, { clientId: f.client || undefined })
  const { data: invoices = [] } = useInvoices(kind === 'fee_transfer' ? activeOrgId : null)
  React.useEffect(() => {
    if (open) setF({ client: presetClient ?? '', matter: '', invoice: '', amount: '', date: today(), reference: '', counterparty: '', memo: '' })
  }, [open, presetClient])
  const copy = ENTRY_COPY[kind]
  const available = f.client ? clientBalance(txns, account.id, f.client) : 0
  const openInvoices = invoices.filter((i) => i.client_id === f.client && ['sent', 'partial'].includes(String(i.status)) && Number(i.total) - Number(i.amount_paid) > 0)
  const chosenInvoice = openInvoices.find((i) => i.id === f.invoice)
  const owed = chosenInvoice ? Number(chosenInvoice.total) - Number(chosenInvoice.amount_paid) : null
  const money = (n: number) => formatNaira(n, account.currency)

  const submit = async () => {
    const amount = Number(f.amount)
    if (!f.client) return toast.error('Choose the client')
    if (!(amount > 0)) return toast.error('Enter the amount')
    if (kind !== 'deposit' && amount > available) return toast.error(`Only ${money(available)} is held for this client`)
    try {
      await record.mutateAsync({
        account: account.id, client: f.client, matter: f.matter || null, kind, amount, date: f.date,
        reference: f.reference, counterparty: f.counterparty, memo: f.memo, invoice: f.invoice || null,
      })
      toast.success(kind === 'deposit' ? 'Deposit recorded' : kind === 'fee_transfer' ? (f.invoice ? 'Fees transferred and invoice paid' : 'Fees transferred') : 'Payment recorded')
      onOpenChange(false)
    } catch (err) {
      toast.error('Not recorded', { description: errorMessage(err) })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description} Account: {account.name}.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Client" className="sm:col-span-2" hint={f.client ? `Held in trust for this client: ${money(available)}` : undefined}>
            <Select value={f.client || NONE} onValueChange={(v) => setF({ ...f, client: v === NONE ? '' : v, matter: '', invoice: '' })}>
              <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value={NONE}>Choose a client</SelectItem>
                {[...clients].sort((a, b) => a.display_name.localeCompare(b.display_name)).map((c) => <SelectItem key={c.id} value={c.id}>{c.display_name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Matter (optional)" className="sm:col-span-2">
            <Select value={f.matter || NONE} onValueChange={(v) => setF({ ...f, matter: v === NONE ? '' : v })} disabled={!f.client}>
              <SelectTrigger><SelectValue placeholder="No specific matter" /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value={NONE}>No specific matter</SelectItem>
                {matters.map((m) => <SelectItem key={m.id} value={m.id}>{[m.matter_number, m.title].filter(Boolean).join(' · ')}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          {kind === 'fee_transfer' && (
            <Field label="Pay invoice (optional)" className="sm:col-span-2" hint={owed != null ? `Invoice balance: ${money(owed)}` : 'Recorded as a payment on the invoice.'}>
              <Select value={f.invoice || NONE} onValueChange={(v) => {
                const inv = openInvoices.find((i) => i.id === v)
                const due = inv ? Number(inv.total) - Number(inv.amount_paid) : 0
                setF({ ...f, invoice: v === NONE ? '' : v, amount: inv ? String(Math.min(due, Math.max(available, 0))) : f.amount })
              }} disabled={!f.client}>
                <SelectTrigger><SelectValue placeholder="Don't link an invoice" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value={NONE}>Don’t link an invoice</SelectItem>
                  {openInvoices.map((i) => <SelectItem key={i.id} value={i.id}>{i.invoice_number} · owes {money(Number(i.total) - Number(i.amount_paid))}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label={`Amount (${currencySymbol(account.currency)})`}><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Date"><Input type="date" max={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label={copy.counterparty}><Input value={f.counterparty} onChange={(e) => setF({ ...f, counterparty: e.target.value })} placeholder={kind === 'deposit' ? 'e.g. the client' : 'e.g. Court registry'} /></Field>
          <Field label="Reference" hint="Cheque no., wire or transfer ref"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
          <Field label="Purpose" className="sm:col-span-2"><Input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} placeholder={kind === 'deposit' ? 'e.g. Retainer' : 'e.g. Filing fee'} /></Field>
        </div>
        {kind !== 'deposit' && f.client && Number(f.amount) > available && (
          <p className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" /> This is more than the {money(available)} held for this client. Trust money for one client can never be used for another.
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} loading={record.isPending}>{copy.button}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ReverseDialog({ tx, onOpenChange, money }: { tx: TrustTransaction | null; onOpenChange: (o: boolean) => void; money: (n: number) => string }) {
  const reverse = useReverseTrust()
  const [reason, setReason] = React.useState('')
  React.useEffect(() => setReason(''), [tx])
  if (!tx) return null
  const submit = async () => {
    if (!reason.trim()) return toast.error('Give the reason')
    try {
      await reverse.mutateAsync({ id: tx.id, reason: reason.trim() })
      toast.success('Entry reversed')
      onOpenChange(false)
    } catch (err) {
      toast.error('Not reversed', { description: errorMessage(err) })
    }
  }
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Reverse this entry?</DialogTitle>
          <DialogDescription>
            {ENTRY_LABEL[tx.kind]} of {money(Number(tx.amount))} for {tx.client?.display_name} on {d(tx.entry_date)}. A reversing entry is added today and the original
            stays, marked reversed, so the correction is visible in the ledger.{tx.payment_id ? ' The payment it made on the invoice is removed too.' : ''}
          </DialogDescription>
        </DialogHeader>
        <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered against the wrong client" /></Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="destructive" onClick={submit} loading={reverse.isPending}>Reverse</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Delete an entry or a reconciliation, with a reason (kept in the audit log). */
function DeleteDialog({
  target, onOpenChange, money,
}: {
  target: { kind: 'entry'; tx: TrustTransaction; paired: boolean } | { kind: 'reconciliation'; rec: TrustReconciliationRow } | null
  onOpenChange: (o: boolean) => void
  money: (n: number) => string
}) {
  const delEntry = useDeleteTrustEntry()
  const delRec = useDeleteTrustReconciliation()
  const [reason, setReason] = React.useState('')
  React.useEffect(() => setReason(''), [target])
  if (!target) return null
  const busy = delEntry.isPending || delRec.isPending
  const submit = async () => {
    if (!reason.trim()) return toast.error('Give the reason')
    try {
      if (target.kind === 'entry') await delEntry.mutateAsync({ id: target.tx.id, reason: reason.trim() })
      else await delRec.mutateAsync({ id: target.rec.id, reason: reason.trim() })
      toast.success(target.kind === 'entry' ? 'Entry deleted' : 'Reconciliation deleted')
      onOpenChange(false)
    } catch (err) {
      toast.error('Not deleted', { description: errorMessage(err) })
    }
  }
  const tx = target.kind === 'entry' ? target.tx : null
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{tx ? 'Delete this entry?' : 'Delete this reconciliation?'}</DialogTitle>
          <DialogDescription>
            {tx ? (
              <>
                {ENTRY_LABEL[tx.kind]} of {money(Number(tx.amount))} for {tx.client?.display_name} on {d(tx.entry_date)}.
                {target.kind === 'entry' && target.paired ? ' It was reversed, so the entry and its reversal are deleted together.' : ''}
                {tx.payment_id ? ' The payment it made on the invoice is removed too.' : ''} It disappears from the ledger and register.
              </>
            ) : (
              <>Reconciliation for {target.kind === 'reconciliation' ? d(target.rec.statement_date) : ''}. You can reconcile that date again afterwards.</>
            )}{' '}
            A copy, your name and the reason are kept in the firm’s audit log.
          </DialogDescription>
        </DialogHeader>
        <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tx ? 'e.g. Entered twice' : 'e.g. Wrong statement date'} /></Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="destructive" onClick={submit} loading={busy}><Trash2 className="h-4 w-4" /> Delete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── The tab ───────────────────────────────────────────────────────────────────
type View = 'clients' | 'register' | 'reconcile'

export function TrustTab() {
  const { activeOrgId, activeMembership, profile } = useAuth()
  const { has } = usePermissions()
  const canManage = has('trust.manage')
  const firm = activeMembership?.organization ?? { name: 'Your firm' }
  const { data: accounts = [], isLoading, error } = useTrustAccounts(activeOrgId)
  const { data: txns = [] } = useTrustTransactions(activeOrgId)
  const { data: recs = [] } = useTrustReconciliations(activeOrgId)
  const reconcile = useReconcileTrust()

  const [accountId, setAccountId] = React.useState<string | null>(null)
  const account = accounts.find((a) => a.id === accountId) ?? accounts.find((a) => a.is_active) ?? accounts[0] ?? null
  const [view, setView] = React.useState<View>('clients')
  const [accountOpen, setAccountOpen] = React.useState<'new' | 'edit' | null>(null)
  const [entry, setEntry] = React.useState<{ kind: EntryKind; client?: string | null } | null>(null)
  const [ledgerClient, setLedgerClient] = React.useState<string | null>(null)
  const [reversing, setReversing] = React.useState<TrustTransaction | null>(null)
  const [deleting, setDeleting] = React.useState<{ kind: 'entry'; tx: TrustTransaction; paired: boolean } | { kind: 'reconciliation'; rec: TrustReconciliationRow } | null>(null)
  const [rec, setRec] = React.useState({ date: format(new Date(), 'yyyy-MM-dd'), balance: '', notes: '' })

  if (error) return <Card className="p-6 text-sm text-destructive">Could not load trust accounts: {errorMessage(error)}</Card>
  if (isLoading) return <Skeleton className="h-64" />

  if (!account) {
    return (
      <Card>
        <EmptyState
          icon={Landmark}
          title="No trust account yet"
          description="Hold client money (retainers, settlements, money for costs) in a trust or IOLTA account, kept apart from the firm’s own money. Track every client’s balance, never overdraw one, and reconcile with the bank each month."
        />
        {canManage && <div className="flex justify-center pb-8"><Button onClick={() => setAccountOpen('new')}><Plus className="h-4 w-4" /> Add trust account</Button></div>}
        <AccountDialog open={accountOpen !== null} onOpenChange={(o) => !o && setAccountOpen(null)} onSaved={setAccountId} />
      </Card>
    )
  }

  const money = (n: number) => formatNaira(n, account.currency)
  const accountTx = txns.filter((t) => t.trust_account_id === account.id)
  const balance = accountBalance(txns, account.id)
  const ledgers = clientBalances(txns, account.id)
  const held = ledgers.filter((c) => c.balance !== 0)
  const nameOf = (id: string) => accountTx.find((t) => t.client_id === id)?.client?.display_name ?? 'Client'
  const accountRecs = recs.filter((r) => r.trust_account_id === account.id)
  const status = reconcileStatus(accountRecs[0])
  const register = withRunningBalance(accountTx, account.id).reverse()

  const runReconcile = async () => {
    const value = Number(rec.balance)
    if (rec.balance.trim() === '' || Number.isNaN(value)) return toast.error('Enter the closing balance on the bank statement')
    try {
      const r = await reconcile.mutateAsync({ account: account.id, date: rec.date, balance: value, notes: rec.notes })
      if (r.is_balanced) toast.success('Balanced: bank, register and client ledgers agree')
      else toast.warning('Not balanced', { description: `Difference ${money(Number(r.difference))}. Check for missing or mistyped entries.` })
    } catch (err) {
      toast.error('Could not reconcile', { description: errorMessage(err) })
    }
  }
  const ledgerAt = (date: string) =>
    clientBalances(accountTx.filter((t) => t.entry_date <= date), account.id)
      .filter((c) => c.balance !== 0)
      .map((c) => ({ name: nameOf(c.clientId), balance: c.balance }))

  return (
    <div className="space-y-5 pb-24 md:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {accounts.length > 1 ? (
            <Select value={account.id} onValueChange={setAccountId}>
              <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
              <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{a.is_active ? '' : ' (closed)'}</SelectItem>)}</SelectContent>
            </Select>
          ) : (
            <p className="font-medium">{account.name}</p>
          )}
          <span className="text-xs text-muted-foreground">{[KIND_LABEL[account.kind], account.bank_name, account.account_last4 ? `…${account.account_last4}` : null].filter(Boolean).join(' · ')}</span>
          {canManage && <Button size="sm" variant="ghost" onClick={() => setAccountOpen('edit')}>Edit</Button>}
          {canManage && <Button size="sm" variant="ghost" onClick={() => setAccountOpen('new')}><Plus className="h-4 w-4" /> Account</Button>}
        </div>
        {canManage && account.is_active && (
          <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto">
            <Button onClick={() => setEntry({ kind: 'deposit' })}><ArrowDownLeft className="h-4 w-4" /> Deposit</Button>
            <Button variant="outline" onClick={() => setEntry({ kind: 'disbursement' })}><ArrowUpRight className="h-4 w-4" /> Pay out</Button>
            <Button variant="outline" onClick={() => setEntry({ kind: 'fee_transfer' })}><Receipt className="h-4 w-4" /> Fees</Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Held in trust" value={money(balance)} hint="Register balance" icon={Landmark} />
        <StatTile label="Clients with money held" value={String(held.length)} icon={Scale} />
        <StatTile label="Entries" value={String(accountTx.length)} hint="All time" icon={Receipt} />
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Reconciliation</p>
          <Badge variant={status.tone} className="mt-2">{status.label}</Badge>
          <p className="mt-1 text-xs text-muted-foreground">{status.detail}</p>
        </Card>
      </div>

      <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="tablist">
        {(['clients', 'register', 'reconcile'] as View[]).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={cn('rounded-md px-3 py-1.5 text-sm font-medium transition-colors', view === v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
            {v === 'clients' ? 'Client ledgers' : v === 'register' ? 'Register' : 'Reconcile'}
          </button>
        ))}
      </div>

      {view === 'clients' && (
        ledgers.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">No client money recorded yet. Start with a deposit.</Card>
        ) : (
          <Card className="overflow-hidden">
            <ul className="divide-y">
              {ledgers.map((c) => (
                <li key={c.clientId}>
                  <button type="button" onClick={() => setLedgerClient(c.clientId)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{nameOf(c.clientId)}</p>
                      <p className="text-xs text-muted-foreground">Last activity {d(c.lastActivity)}</p>
                    </div>
                    <span className={cn('shrink-0 font-semibold tabular-nums', c.balance === 0 && 'text-muted-foreground', c.balance < 0 && 'text-destructive')}>{money(c.balance)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )
      )}

      {view === 'register' && (
        register.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">The register is empty.</Card>
        ) : (
          <>
            <div className="space-y-2 md:hidden">
              {register.map((t) => (
                <Card key={t.id} className={cn('p-3', t.voided_at && 'opacity-60')}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{t.client?.display_name}</p>
                      <p className="text-xs text-muted-foreground">{d(t.entry_date)} · {ENTRY_LABEL[t.kind]}{t.voided_at ? ' · reversed' : ''}</p>
                    </div>
                    <span className={cn('shrink-0 font-semibold tabular-nums', t.direction === -1 && 'text-destructive')}>{t.direction === -1 ? '−' : '+'}{money(Number(t.amount))}</span>
                  </div>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{[t.counterparty, t.reference, t.memo].filter(Boolean).join(' · ')}</p>
                  {canManage && (
                    <div className="mt-1 flex gap-1">
                      {t.kind !== 'reversal' && !t.voided_at && (
                        <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setReversing(t)}><Undo2 className="h-3.5 w-3.5" /> Reverse</Button>
                      )}
                      <Button size="sm" variant="ghost" className="h-8 px-2 text-destructive hover:text-destructive" onClick={() => setDeleting({ kind: 'entry', tx: t, paired: Boolean(t.voided_at || t.reverses_id) })}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
                    </div>
                  )}
                </Card>
              ))}
            </div>
            <Card className="hidden overflow-hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>Entry</TableHead>
                    <TableHead>Details</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {register.map((t) => (
                    <TableRow key={t.id} className={cn(t.voided_at && 'text-muted-foreground line-through')}>
                      <TableCell className="whitespace-nowrap text-sm">{d(t.entry_date)}</TableCell>
                      <TableCell className="font-medium">{t.client?.display_name}</TableCell>
                      <TableCell className="text-sm">{ENTRY_LABEL[t.kind]}</TableCell>
                      <TableCell className="max-w-[280px] truncate text-xs text-muted-foreground">
                        {[t.matter?.matter_number, t.counterparty, t.reference, t.invoice?.invoice_number ? `Invoice ${t.invoice.invoice_number}` : null, t.memo].filter(Boolean).join(' · ')}
                      </TableCell>
                      <TableCell className={cn('text-right tabular-nums', t.direction === -1 && 'text-destructive')}>{t.direction === -1 ? '−' : '+'}{money(Number(t.amount))}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums no-underline">{money(t.running)}</TableCell>
                      <TableCell className="text-right">
                        {canManage && (
                          <div className="flex justify-end gap-0.5 no-underline">
                            {t.kind !== 'reversal' && !t.voided_at && (
                              <Button size="sm" variant="ghost" onClick={() => setReversing(t)} aria-label="Reverse" title="Reverse"><Undo2 className="h-4 w-4" /></Button>
                            )}
                            <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleting({ kind: 'entry', tx: t, paired: Boolean(t.voided_at || t.reverses_id) })} aria-label="Delete" title="Delete"><Trash2 className="h-4 w-4" /></Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </>
        )
      )}

      {view === 'reconcile' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card className="space-y-3 p-5">
            <div>
              <h3 className="font-semibold">Three-way reconciliation</h3>
              <p className="text-sm text-muted-foreground">Enter the closing balance from the bank statement. It is checked against the trust register and the total of every client ledger on that date.</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Statement date"><Input type="date" max={today()} value={rec.date} onChange={(e) => setRec({ ...rec, date: e.target.value })} /></Field>
              <Field label={`Statement closing balance (${currencySymbol(account.currency)})`}><Input inputMode="decimal" value={rec.balance} onChange={(e) => setRec({ ...rec, balance: e.target.value })} /></Field>
              <Field label="Notes" className="sm:col-span-2"><Input value={rec.notes} onChange={(e) => setRec({ ...rec, notes: e.target.value })} placeholder="e.g. Outstanding cheque 1042 for $250" /></Field>
            </div>
            {canManage ? (
              <Button className="w-full sm:w-auto" onClick={runReconcile} loading={reconcile.isPending}><Scale className="h-4 w-4" /> Reconcile</Button>
            ) : (
              <p className="text-xs text-muted-foreground">Only people who manage trust accounts can save a reconciliation.</p>
            )}
          </Card>
          <Card className="overflow-hidden">
            <div className="border-b px-4 py-3"><h3 className="font-semibold">History</h3></div>
            {accountRecs.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">No reconciliations yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {accountRecs.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div>
                      <p className="font-medium">{d(r.statement_date)}</p>
                      <p className="text-xs text-muted-foreground">
                        Bank {money(Number(r.statement_balance))} · Register {money(Number(r.register_balance))} · Clients {money(Number(r.client_ledgers_total))}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={r.is_balanced ? 'success' : 'destructive'}>{r.is_balanced ? 'Balanced' : `Off by ${money(Number(r.difference))}`}</Badge>
                      {canManage && (
                        <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" aria-label="Delete reconciliation" title="Delete" onClick={() => setDeleting({ kind: 'reconciliation', rec: r })}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" aria-label="Download report"
                        onClick={() => printReconciliation(firm, account, r, ledgerAt(r.statement_date), profile?.full_name ?? null)}>
                        <Download className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Client ledger */}
      <Dialog open={!!ledgerClient} onOpenChange={(o) => !o && setLedgerClient(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {ledgerClient && (() => {
            const rows = withRunningBalance(accountTx, account.id, ledgerClient)
            const name = nameOf(ledgerClient)
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{name}</DialogTitle>
                  <DialogDescription>Trust ledger in {account.name}. Held now: {money(rows.at(-1)?.running ?? 0)}.</DialogDescription>
                </DialogHeader>
                <ul className="divide-y rounded-md border text-sm">
                  {rows.slice().reverse().map((t) => (
                    <li key={t.id} className={cn('flex items-start justify-between gap-3 px-3 py-2', t.voided_at && 'text-muted-foreground line-through')}>
                      <div className="min-w-0">
                        <p>{d(t.entry_date)} · {ENTRY_LABEL[t.kind]}</p>
                        <p className="truncate text-xs text-muted-foreground">{[t.matter?.matter_number, t.counterparty, t.reference, t.invoice?.invoice_number ? `Invoice ${t.invoice.invoice_number}` : null, t.memo].filter(Boolean).join(' · ')}</p>
                      </div>
                      <div className="flex shrink-0 items-start gap-1">
                        <div className="text-right tabular-nums">
                          <p className={cn(t.direction === -1 && 'text-destructive')}>{t.direction === -1 ? '−' : '+'}{money(Number(t.amount))}</p>
                          <p className="text-xs text-muted-foreground no-underline">{money(t.running)}</p>
                        </div>
                        {canManage && (
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive" aria-label="Delete entry" title="Delete"
                            onClick={() => setDeleting({ kind: 'entry', tx: t, paired: Boolean(t.voided_at || t.reverses_id) })}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                <DialogFooter className="flex-wrap gap-2">
                  {canManage && account.is_active && (
                    <>
                      <Button variant="outline" onClick={() => setEntry({ kind: 'deposit', client: ledgerClient })}><ArrowDownLeft className="h-4 w-4" /> Deposit</Button>
                      <Button variant="outline" onClick={() => setEntry({ kind: 'fee_transfer', client: ledgerClient })}><Receipt className="h-4 w-4" /> Fees</Button>
                    </>
                  )}
                  <Button onClick={() => printClientLedger(firm, account, name, rows)}><Download className="h-4 w-4" /> Ledger PDF</Button>
                </DialogFooter>
              </>
            )
          })()}
        </DialogContent>
      </Dialog>

      <AccountDialog
        open={accountOpen !== null}
        onOpenChange={(o) => !o && setAccountOpen(null)}
        account={accountOpen === 'edit' ? account : null}
        onSaved={setAccountId}
        unused={accountTx.length === 0 && accountRecs.length === 0}
        onDeleted={() => setAccountId(null)}
      />
      {entry && <EntryDialog open onOpenChange={(o) => !o && setEntry(null)} kind={entry.kind} account={account} txns={txns} presetClient={entry.client} />}
      <ReverseDialog tx={reversing} onOpenChange={(o) => !o && setReversing(null)} money={money} />
      <DeleteDialog target={deleting} onOpenChange={(o) => !o && setDeleting(null)} money={money} />
    </div>
  )
}
