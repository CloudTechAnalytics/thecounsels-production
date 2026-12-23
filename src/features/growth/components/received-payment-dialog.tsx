import * as React from 'react'
import { differenceInCalendarDays, format } from 'date-fns'
import { AlertTriangle, Handshake } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'
import { usePaymentContext, useRecordPayment } from '../hooks/use-growth'
import { Field } from './growth-ui'

const today = () => format(new Date(), 'yyyy-MM-dd')

/**
 * Records money received from a firm outside Paystack (bank transfer, cash,
 * cheque) in the payment ledger. Referral commission is worked out from that
 * ledger, so this is what makes "Earned" move for a referred firm.
 *
 * With `onActivate`, this is the "Did they pay?" box shown when a firm is
 * switched to Active: record the payment and activate, or activate only.
 */
export function ReceivedPaymentDialog({
  open,
  onOpenChange,
  org,
  defaultAmount,
  currency,
  onActivate,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  org: { id: string; name: string }
  defaultAmount?: number | null
  currency: string
  onActivate?: () => Promise<void>
}) {
  const record = useRecordPayment()
  const ctx = usePaymentContext(org.id, open)
  const [f, setF] = React.useState({ amount: '', paidOn: today(), note: '' })
  const [activating, setActivating] = React.useState(false)

  React.useEffect(() => {
    if (open) setF({ amount: defaultAmount && defaultAmount > 0 ? String(defaultAmount) : '', paidOn: today(), note: '' })
  }, [open, defaultAmount])

  const amount = Number(f.amount)
  const referral = ctx.data?.referral ?? null
  const recent = (ctx.data?.recent ?? []).filter((p) => p.status === 'paid')
  const close = recent.find((p) => Math.abs(differenceInCalendarDays(new Date(f.paidOn + 'T12:00:00'), new Date(p.paid_at))) <= 25)

  const activate = async () => {
    if (!onActivate) return
    setActivating(true)
    try {
      await onActivate()
      onOpenChange(false)
    } finally {
      setActivating(false)
    }
  }

  const save = async () => {
    if (!(amount > 0)) return toast.error('Enter the amount received')
    if (!f.paidOn || f.paidOn > today()) return toast.error('Choose the day the money arrived')
    try {
      await record.mutateAsync({ orgId: org.id, amount, paidAt: new Date(f.paidOn + 'T12:00:00').toISOString(), currency, note: f.note })
    } catch (err) {
      return toast.error('Could not record the payment', { description: errorMessage(err) })
    }
    if (onActivate) {
      setActivating(true)
      try {
        await onActivate()
      } catch {
        // onActivate shows its own error; the payment itself is saved.
        setActivating(false)
        return toast.warning('Payment recorded, but the status did not change. Try switching to Active again.')
      }
      setActivating(false)
      toast.success('Payment recorded and firm activated')
    } else {
      toast.success('Payment recorded')
    }
    onOpenChange(false)
  }

  const busy = record.isPending || activating

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{onActivate ? `Did ${org.name} pay?` : `Record a payment from ${org.name}`}</DialogTitle>
          <DialogDescription>
            {onActivate
              ? 'Switching to Active doesn’t record any money. If they have paid, record it here so revenue and any referral commission are counted.'
              : 'Paystack payments are recorded automatically. Use this for bank transfers and other payments received outside Paystack.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={`Amount received (${currency})`} hint="Excluding VAT">
            <Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, '') })} />
          </Field>
          <Field label="Received on">
            <Input type="date" max={today()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} />
          </Field>
          <Field label="Note" className="sm:col-span-2">
            <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. bank transfer, ref 12345" />
          </Field>
        </div>

        {referral && (
          <p className="flex gap-2 rounded-md bg-primary/5 p-2.5 text-xs">
            <Handshake className="h-4 w-4 shrink-0 text-primary" />
            <span>
              Referred by <strong>{referral.partner_name}</strong>.{' '}
              {referral.status === 'pending'
                ? 'The referral isn’t accepted yet, so this payment earns nothing until you accept it in Sales & Growth.'
                : referral.rate > 0
                  ? <>They earn {referral.rate}%{amount > 0 && <> ({formatNaira(Math.round(amount * referral.rate) / 100, currency)})</>} of this payment.</>
                  : 'This payment earns them no commission.'}
            </span>
          </p>
        )}

        {recent.length > 0 && (
          <div className="rounded-md border p-2.5 text-xs">
            <p className="mb-1 font-medium">Payments already recorded</p>
            <ul className="space-y-0.5 text-muted-foreground">
              {recent.slice(0, 3).map((p) => (
                <li key={p.paid_at + p.amount}>
                  {format(new Date(p.paid_at), 'd MMM yyyy')} · {formatNaira(Number(p.amount), p.currency)} · {p.source === 'recorded' ? 'recorded by hand' : p.source}
                </li>
              ))}
            </ul>
          </div>
        )}
        {close && (
          <p className="flex gap-2 rounded-md bg-warning/10 p-2 text-xs text-warning">
            <AlertTriangle className="h-4 w-4 shrink-0" /> A payment of {formatNaira(Number(close.amount), close.currency)} was recorded on{' '}
            {format(new Date(close.paid_at), 'd MMM')}. Make sure this isn’t the same one.
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          {onActivate ? (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
              <Button variant="outline" onClick={activate} loading={activating && !record.isPending} disabled={busy}>Not yet, just activate</Button>
              <Button onClick={save} loading={record.isPending} disabled={busy}>Yes, record it</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
              <Button onClick={save} loading={record.isPending} disabled={busy}>Record payment</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
