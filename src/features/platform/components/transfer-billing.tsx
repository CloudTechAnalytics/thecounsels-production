import * as React from 'react'
import { formatDistanceToNow } from 'date-fns'
import { Landmark } from 'lucide-react'
import {
  useResolveTransfer,
  useSaveTransferDetails,
  useTransferDetails,
  useTransferRequests,
} from '@/features/platform/hooks/use-platform'
import { usePlatformAccess } from '@/features/platform/hooks/use-platform-access'
import type { TransferRequestRow } from '@/features/platform/services/platform.service'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Textarea } from '@/shared/components/ui/textarea'
import { toast } from '@/shared/components/ui/sonner'
import { CYCLE_LABEL } from '@/shared/lib/billing-cycle'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'

/** Dollar invoices waiting for the firm's bank transfer to arrive (0252). */
export function TransferRequestsCard() {
  const { data = [] } = useTransferRequests()
  const resolve = useResolveTransfer()
  const [pick, setPick] = React.useState<{ row: TransferRequestRow; action: 'paid' | 'cancelled' } | null>(null)
  if (!data.length) return null

  const run = async () => {
    if (!pick) return
    try {
      await resolve.mutateAsync({ id: pick.row.id, action: pick.action })
      toast.success(pick.action === 'paid' ? 'Payment recorded and plan active' : 'Invoice cancelled')
      setPick(null)
    } catch (err) {
      toast.error('Could not update this invoice', { description: errorMessage(err) })
    }
  }
  const amount = pick ? formatNaira(Number(pick.row.amount), pick.row.currency) : ''

  return (
    <Card className="mt-6 overflow-hidden border-primary/30">
      <div className="flex items-center gap-2 border-b border-border bg-primary/5 px-5 py-3.5">
        <Landmark className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold text-primary">Dollar invoices awaiting transfer ({data.length})</h2>
      </div>
      {data.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5 last:border-b-0">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{r.organization?.name ?? 'Unknown firm'}</p>
            <p className="text-xs text-muted-foreground">
              {r.invoice_no} · {r.plan?.name} · {CYCLE_LABEL[r.billing_cycle]} · {formatNaira(Number(r.amount), r.currency)} ·{' '}
              {formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}
              {!r.emailed_at && <span className="text-destructive"> · Email not sent</span>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPick({ row: r, action: 'cancelled' })}>Cancel invoice</Button>
            <Button size="sm" onClick={() => setPick({ row: r, action: 'paid' })}>Mark paid</Button>
          </div>
        </div>
      ))}
      <ConfirmDialog
        open={pick?.action === 'paid'}
        onOpenChange={(o) => !o && setPick(null)}
        title="Has the transfer arrived?"
        confirmLabel="Mark paid"
        loading={resolve.isPending}
        description={<>This records {amount} from <strong>{pick?.row.organization?.name}</strong> and turns on their {pick?.row.plan?.name} plan. Any trial or paid time they have left is added on.</>}
        onConfirm={run}
      />
      <ConfirmDialog
        open={pick?.action === 'cancelled'}
        onOpenChange={(o) => !o && setPick(null)}
        title="Cancel this invoice?"
        destructive
        confirmLabel="Cancel invoice"
        loading={resolve.isPending}
        description={<>The firm keeps its current access and can ask for a new invoice.</>}
        onConfirm={run}
      />
    </Card>
  )
}

/** The bank details printed on dollar invoices. Owner and administrators edit. */
export function TransferDetailsCard() {
  const access = usePlatformAccess()
  const { data, isLoading, error } = useTransferDetails()
  const save = useSaveTransferDetails()
  const [draft, setDraft] = React.useState<string | null>(null)
  if (isLoading) return null
  if (error) return <Card className="mb-4 p-4 text-sm text-destructive">Could not load the dollar bank details: {errorMessage(error)}</Card>

  const submit = async () => {
    try {
      await save.mutateAsync(draft!.trim())
      toast.success('Dollar bank details saved')
      setDraft(null)
    } catch (err) {
      toast.error('Could not save the bank details', { description: errorMessage(err) })
    }
  }

  return (
    <Card className="mb-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Dollar bank details</h2>
          <p className="text-sm text-muted-foreground">
            {data ? 'Printed on every invoice to a firm outside Nigeria.' : 'Not set. Invoices to firms outside Nigeria go out without payment details until you add them.'}
          </p>
        </div>
        {access.full && draft === null && (
          <Button variant="outline" size="sm" onClick={() => setDraft(data ?? '')}>{data ? 'Edit' : 'Add bank details'}</Button>
        )}
      </div>
      {draft === null ? (
        data && <p className="mt-3 whitespace-pre-line break-words text-sm">{data}</p>
      ) : (
        <div className="mt-3 space-y-3">
          <Textarea
            aria-label="Dollar bank details"
            rows={7}
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={'Account name\nBank name and address\nAccount number\nRouting number (US transfers)\nSWIFT code (international transfers)'}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setDraft(null)} disabled={save.isPending}>Cancel</Button>
            <Button size="sm" onClick={submit} loading={save.isPending} disabled={draft.trim().length < 10}>Save</Button>
          </div>
        </div>
      )}
    </Card>
  )
}
