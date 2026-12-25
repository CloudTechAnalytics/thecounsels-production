import * as React from 'react'
import { format, startOfMonth, startOfYear } from 'date-fns'
import { Banknote, CalendarDays, Plus, Receipt, Search, Trash2, Undo2 } from 'lucide-react'
import { usePlatformPayments, useSubscriptions } from '@/features/platform/hooks/use-platform'
import { usePlatformAccess } from '@/features/platform/hooks/use-platform-access'
import type { PlatformPayment } from '@/features/platform/types'
import { TransferDetailsCard } from '@/features/platform/components/transfer-billing'
import { KpiCard } from '@/features/platform/components/kpi-card'
import { ReceivedPaymentDialog, type PaymentFirmOption } from '@/features/growth/components/received-payment-dialog'
import { useDeletePayment, useSetPaymentRefunded } from '@/features/growth/hooks/use-growth'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'
import { cyclePrice } from '@/shared/lib/billing-cycle'
import { cn } from '@/shared/lib/utils'

/** How the money came in. */
export const PAYMENT_MODE: Record<PlatformPayment['source'], { label: string; hint: string }> = {
  paystack: { label: 'Paystack', hint: 'Paid online by card or bank through Paystack' },
  manual: { label: 'Bank transfer (verified)', hint: 'The firm chose bank transfer and it was verified in Subscriptions' },
  recorded: { label: 'Recorded by hand', hint: 'Entered here or when switching a firm to Active' },
  backfill: { label: 'Earlier payment', hint: 'The last payment known when the payment list started' },
}

type ModeFilter = 'all' | PlatformPayment['source'] | 'refunded'
const FILTERS: { key: ModeFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'paystack', label: 'Paystack' },
  { key: 'manual', label: 'Bank transfer' },
  { key: 'recorded', label: 'Recorded by hand' },
  { key: 'refunded', label: 'Refunded' },
]

/** Sums per currency, e.g. "₦65,000 + $79". */
function totals(rows: PlatformPayment[]): string {
  const by = new Map<string, number>()
  for (const r of rows) by.set(r.currency, (by.get(r.currency) ?? 0) + Number(r.amount))
  if (by.size === 0) return formatNaira(0, 'NGN')
  return [...by.entries()].map(([c, v]) => formatNaira(v, c)).join(' + ')
}

function PaymentActions({ p }: { p: PlatformPayment }) {
  const del = useDeletePayment()
  const refund = useSetPaymentRefunded()
  const [mode, setMode] = React.useState<'delete' | 'refund' | null>(null)
  const [reason, setReason] = React.useState('')
  const refunded = p.status === 'refunded'

  const runDelete = async () => {
    try {
      await del.mutateAsync({ id: p.id, reason })
      toast.success('Payment deleted')
      setMode(null)
    } catch (err) {
      toast.error('Could not delete', { description: errorMessage(err) })
    }
  }
  const runRefund = async () => {
    try {
      await refund.mutateAsync({ id: p.id, refunded: !refunded })
      toast.success(refunded ? 'Marked as paid again' : 'Marked as refunded')
      setMode(null)
    } catch (err) {
      toast.error('Could not update', { description: errorMessage(err) })
    }
  }

  return (
    <div className="flex justify-end gap-1.5">
      <Button variant="ghost" size="sm" className="gap-1" onClick={() => setMode('refund')}>
        <Undo2 className="h-3.5 w-3.5" /> {refunded ? 'Undo refund' : 'Refunded'}
      </Button>
      {p.source !== 'paystack' && (
        <Button variant="ghost" size="sm" className="gap-1 text-destructive hover:text-destructive" onClick={() => { setReason(''); setMode('delete') }}>
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </Button>
      )}

      <Dialog open={mode === 'delete'} onOpenChange={(o) => !o && !del.isPending && setMode(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this payment?</DialogTitle>
            <DialogDescription>
              {formatNaira(Number(p.amount), p.currency)} from <strong>{p.firm_name}</strong> on {format(new Date(p.paid_at), 'd MMM yyyy')}.
              Use this when the money never arrived or was entered by mistake. It leaves the payment list and revenue
              {p.partner_name ? <>, and {p.partner_name} no longer earns commission on it</> : null}. The deletion is kept in the audit log.
            </DialogDescription>
          </DialogHeader>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? e.g. they did not pay, entered twice" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setMode(null)} disabled={del.isPending}>Cancel</Button>
            <Button variant="destructive" onClick={runDelete} loading={del.isPending}>Delete payment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={mode === 'refund'}
        onOpenChange={(o) => !o && setMode(null)}
        title={refunded ? 'Mark as paid again?' : 'Mark this payment as refunded?'}
        destructive={!refunded}
        confirmLabel={refunded ? 'Mark as paid' : 'Mark refunded'}
        loading={refund.isPending}
        description={
          refunded ? (
            <>The payment from <strong>{p.firm_name}</strong> counts again, including any referral commission.</>
          ) : (
            <>
              You gave <strong>{p.firm_name}</strong> their {formatNaira(Number(p.amount), p.currency)} back. The payment stays in the list,
              crossed out{p.partner_name ? <>, and any commission {p.partner_name} earned on it is taken back</> : null}.
            </>
          )
        }
        onConfirm={runRefund}
      />
    </div>
  )
}

/** Billing → Payments tab: money actually received from firms. */
export function PaymentsPanel() {
  const access = usePlatformAccess()
  const { data = [], isLoading, error } = usePlatformPayments()
  const subs = useSubscriptions()
  const [filter, setFilter] = React.useState<ModeFilter>('all')
  const [q, setQ] = React.useState('')
  const [recordOpen, setRecordOpen] = React.useState(false)

  const firms: PaymentFirmOption[] = React.useMemo(
    () =>
      (subs.data ?? [])
        .filter((s) => s.organization)
        .map((s) => ({
          id: s.organization_id,
          name: s.organization!.name,
          amount: Number(s.amount ?? 0) > 0 ? Number(s.amount) : s.plan ? cyclePrice(s.billing_cycle, s.plan) : null,
          currency: s.currency ?? 'NGN',
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [subs.data],
  )

  const paid = data.filter((p) => p.status === 'paid')
  const monthStart = startOfMonth(new Date())
  const yearStart = startOfYear(new Date())
  const thisMonth = paid.filter((p) => new Date(p.paid_at) >= monthStart)
  const thisYear = paid.filter((p) => new Date(p.paid_at) >= yearStart)

  const term = q.trim().toLowerCase()
  const rows = data.filter((p) => {
    if (filter === 'refunded' ? p.status !== 'refunded' : filter !== 'all' && p.source !== filter) return false
    if (!term) return true
    return [p.firm_name, p.note, p.reference, p.partner_name].some((v) => v?.toLowerCase().includes(term))
  })

  const amountCell = (p: PlatformPayment) => (
    <span className={cn('tabular-nums', p.status === 'refunded' ? 'text-muted-foreground line-through' : 'font-semibold')}>
      {formatNaira(Number(p.amount), p.currency)}
    </span>
  )

  return (
    <div>
      <TransferDetailsCard />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Money actually received from firms. Plan prices are on Subscriptions; this is what was paid. Referral commission is worked out from this list.
        </p>
        <Button className="shrink-0 self-start sm:self-auto" onClick={() => setRecordOpen(true)}><Plus className="h-4 w-4" /> Record payment</Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Received this month" value={totals(thisMonth)} hint={`${thisMonth.length} payment${thisMonth.length === 1 ? '' : 's'}`} icon={Banknote} loading={isLoading} />
        <KpiCard label="Received this year" value={totals(thisYear)} hint={`${thisYear.length} payment${thisYear.length === 1 ? '' : 's'}`} icon={CalendarDays} loading={isLoading} />
        <KpiCard label="Paying firms" value={new Set(paid.map((p) => p.organization_id)).size} hint="Have paid at least once" icon={Receipt} loading={isLoading} />
        <KpiCard label="Refunded" value={data.length - paid.length} hint="Not counted in totals" icon={Undo2} loading={isLoading} />
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                filter === f.key ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search firm, note, reference" className="pl-8" />
        </div>
      </div>

      {error ? (
        <Card className="mt-4 p-6 text-sm text-destructive">Could not load payments: {errorMessage(error)}</Card>
      ) : isLoading ? (
        <Card className="mt-4 space-y-2 p-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
        </Card>
      ) : rows.length === 0 ? (
        <Card className="mt-4 px-6 py-16 text-center text-sm text-muted-foreground">
          {data.length ? 'No payments match this filter.' : 'No payments yet. Paystack payments appear here automatically; record bank transfers with "Record payment".'}
        </Card>
      ) : (
        <>
          {/* Phone */}
          <div className="mt-4 space-y-2 md:hidden">
            {rows.map((p) => (
              <Card key={p.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.firm_name}</p>
                    <p className="text-xs text-muted-foreground">{format(new Date(p.paid_at), 'd MMM yyyy')} · {PAYMENT_MODE[p.source].label}</p>
                  </div>
                  {amountCell(p)}
                </div>
                {(p.note || p.reference || p.partner_name || p.status === 'refunded') && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {[p.status === 'refunded' && 'Refunded', p.partner_name && `Referred by ${p.partner_name}`, p.reference, p.note].filter(Boolean).join(' · ')}
                  </p>
                )}
                {access.full && <div className="mt-2 border-t pt-2"><PaymentActions p={p} /></div>}
              </Card>
            ))}
          </div>

          {/* Desktop */}
          <Card className="mt-4 hidden overflow-hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Firm</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Note / reference</TableHead>
                  <TableHead>Recorded by</TableHead>
                  {access.full && <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-nowrap text-sm">{format(new Date(p.paid_at), 'd MMM yyyy')}</TableCell>
                    <TableCell>
                      <p className="text-sm font-medium">{p.firm_name}</p>
                      {p.partner_name && <p className="text-xs text-muted-foreground">Referred by {p.partner_name}</p>}
                    </TableCell>
                    <TableCell className="text-right">
                      {amountCell(p)}
                      {p.status === 'refunded' && <p className="text-xs text-muted-foreground">Refunded</p>}
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.source === 'paystack' ? 'outline' : p.source === 'manual' ? 'success' : 'secondary'} title={PAYMENT_MODE[p.source].hint}>
                        {PAYMENT_MODE[p.source].label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{[p.plan_name, p.billing_cycle].filter(Boolean).join(' · ') || '—'}</TableCell>
                    <TableCell className="max-w-[220px] truncate text-sm text-muted-foreground" title={[p.reference, p.note].filter(Boolean).join(' · ')}>
                      {[p.reference, p.note].filter(Boolean).join(' · ') || '—'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{p.source === 'paystack' ? 'Automatic' : p.recorded_by_name ?? (p.source === 'manual' ? 'Verified transfer' : '—')}</TableCell>
                    {access.full && <TableCell><PaymentActions p={p} /></TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}

      <ReceivedPaymentDialog open={recordOpen} onOpenChange={setRecordOpen} firms={firms} />
    </div>
  )
}
