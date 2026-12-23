import * as React from 'react'
import { format } from 'date-fns'
import { Banknote } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { formatNaira } from '@/shared/lib/format'
import type { UnpaidActiveReferral } from '@/shared/types/growth.types'
import { useUnpaidActiveReferrals } from '../hooks/use-growth'
import { ReceivedPaymentDialog } from './received-payment-dialog'

const CYCLE: Record<string, string> = { monthly: 'mo', quarterly: 'qtr', semiannual: '6 mo', yearly: 'yr' }

/**
 * Referred firms that are Active but have no payment recorded for their
 * current billing period, so their partner is earning nothing on them.
 * Either the money hasn't come in, or it came in outside Paystack and
 * nobody recorded it.
 */
export function UnpaidActiveCard({ partnerId }: { partnerId?: string }) {
  const { data = [] } = useUnpaidActiveReferrals()
  const rows = partnerId ? data.filter((r) => r.partner_id === partnerId) : data
  const [open, setOpen] = React.useState<UnpaidActiveReferral | null>(null)
  if (rows.length === 0) return null

  return (
    <Card className="mb-5 overflow-hidden border-warning/50">
      <div className="border-b bg-warning/10 px-4 py-3">
        <h2 className="font-semibold">Active, no payment recorded ({rows.length})</h2>
        <p className="text-xs text-muted-foreground">
          These referred firms are Active but nothing is recorded for this billing period, so {partnerId ? 'this partner earns' : 'their partners earn'} nothing on them yet.
          If they paid by transfer, record it.
        </p>
      </div>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.referral_id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <p className="font-medium">{r.firm_name}</p>
              <p className="text-xs text-muted-foreground">
                {[
                  !partnerId && `Referred by ${r.partner_name}`,
                  r.plan_name,
                  r.amount ? `${formatNaira(Number(r.amount), r.currency)}/${CYCLE[r.billing_cycle ?? 'monthly'] ?? 'mo'}` : null,
                  r.last_paid_at ? `last paid ${format(new Date(r.last_paid_at), 'd MMM yyyy')}` : 'never paid',
                ].filter(Boolean).join(' · ')}
              </p>
            </div>
            <Button variant="outline" size="sm" className="gap-1.5 self-start sm:self-auto" onClick={() => setOpen(r)}>
              <Banknote className="h-3.5 w-3.5" /> Record payment
            </Button>
          </li>
        ))}
      </ul>
      {open && (
        <ReceivedPaymentDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          org={{ id: open.organization_id, name: open.firm_name }}
          defaultAmount={open.amount}
          currency={open.currency}
        />
      )}
    </Card>
  )
}
