import * as React from 'react'
import { Link } from 'react-router-dom'
import { format, formatDistanceToNow } from 'date-fns'
import { ChevronRight, Inbox, Trash2 } from 'lucide-react'
import { useSubscriptionRequestAction, useSubscriptionRequests } from '@/features/platform/hooks/use-platform'
import { usePlatformAccess } from '@/features/platform/hooks/use-platform-access'
import { Button } from '@/shared/components/ui/button'
import { toast } from '@/shared/components/ui/sonner'
import type { SubscriptionRequest } from '@/features/platform/services/platform.service'
import { PageHeader } from '@/shared/components/page-header'
import { Badge } from '@/shared/components/ui/badge'
import { Card } from '@/shared/components/ui/card'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { CYCLE_LABEL } from '@/shared/lib/billing-cycle'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'
import { cn } from '@/shared/lib/utils'

/** Deletable while nothing has been paid (0258): new, invoiced or declined, no payment recorded. */
export function canDeleteRequest(r: Pick<SubscriptionRequest, 'status' | 'paid_at'>): boolean {
  return (r.status === 'new' || r.status === 'invoiced' || r.status === 'declined') && !r.paid_at
}

export const REQUEST_STATUS: Record<SubscriptionRequest['status'], { label: string; next: string; tone: string }> = {
  new: { label: 'New', next: 'Link the workspace and send the invoice', tone: 'bg-primary/15 text-primary' },
  invoiced: { label: 'Invoice sent', next: 'Waiting for the payment', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
  paid: { label: 'Payment recorded', next: 'Ready to activate', tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-400' },
  active: { label: 'Active', next: 'Done', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' },
  declined: { label: 'Declined', next: 'Closed', tone: 'bg-muted text-muted-foreground' },
}

type Filter = 'open' | 'active' | 'declined' | 'all'
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'open', label: 'To do' },
  { key: 'active', label: 'Active' },
  { key: 'declined', label: 'Declined' },
  { key: 'all', label: 'All' },
]
const isOpen = (r: SubscriptionRequest) => r.status === 'new' || r.status === 'invoiced' || r.status === 'paid'

/** Requests to subscribe from firms outside Nigeria (0254). */
export function SubscriptionRequestsPage() {
  const { data = [], isLoading, error } = useSubscriptionRequests()
  const [filter, setFilter] = React.useState<Filter>('open')
  const rows = data.filter((r) => (filter === 'all' ? true : filter === 'open' ? isOpen(r) : r.status === filter))
  const count = (f: Filter) => data.filter((r) => (f === 'all' ? true : f === 'open' ? isOpen(r) : r.status === f)).length

  return (
    <div className="w-full">
      <PageHeader
        title="Subscription Requests"
        description="Firms outside Nigeria asking to subscribe. Link each one to its workspace, send the invoice, record the payment once it has arrived, then activate."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
              filter === f.key ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground',
            )}
          >
            {f.label} <span className="opacity-70">{count(f.key)}</span>
          </button>
        ))}
      </div>

      {error ? (
        <Card className="p-5 text-sm text-destructive">Could not load requests: {errorMessage(error)}</Card>
      ) : isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-10 text-center text-sm text-muted-foreground">
          <Inbox className="h-8 w-8" />
          {filter === 'open' ? 'Nothing to do. New requests from the pricing page appear here.' : 'No requests here.'}
        </Card>
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          {rows.map((r) => <RequestRow key={r.id} r={r} />)}
        </Card>
      )}
    </div>
  )
}

/** Sidebar count: requests waiting on billing staff. */
export function SubscriptionRequestsNavBadge() {
  const { data = [] } = useSubscriptionRequests()
  const n = data.filter((r) => r.status === 'new' || r.status === 'paid').length
  if (!n) return null
  return (
    <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
      {n > 99 ? '99+' : n}
    </span>
  )
}

/** One request in the list. Owners/admins get a delete button on requests
 * with no payment; it asks for confirmation in the row itself. */
function RequestRow({ r }: { r: SubscriptionRequest }) {
  const { full } = usePlatformAccess()
  const act = useSubscriptionRequestAction()
  const [confirming, setConfirming] = React.useState(false)
  const st = REQUEST_STATUS[r.status]
  const deletable = full && canDeleteRequest(r)

  if (confirming) {
    return (
      <div className="flex flex-wrap items-center gap-3 bg-destructive/5 px-4 py-3.5 sm:px-5">
        <p className="min-w-0 flex-1 text-sm">
          Delete <span className="font-medium">{r.request_no}</span> from {r.firm_name}? This can't be undone.
          {r.status === 'invoiced' && r.invoice_no && <span className="text-muted-foreground"> Invoice {r.invoice_no} was already emailed to them.</span>}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
          <Button
            size="sm"
            variant="destructive"
            loading={act.remove.isPending}
            onClick={async () => {
              try {
                await act.remove.mutateAsync(r.id)
                toast.success(`${r.request_no} deleted`)
              } catch (err) {
                toast.error('Could not delete', { description: errorMessage(err) })
                setConfirming(false)
              }
            }}
          >
            Delete
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-center transition-colors hover:bg-muted/50">
      <Link to={`/platform/subscription-requests/${r.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5 sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium">{r.firm_name}</p>
            <Badge className={cn('border-0 font-medium', st.tone)}>{st.label}</Badge>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {r.request_no} · {r.country} · {r.plan?.name} · {CYCLE_LABEL[r.billing_cycle]} · {formatNaira(Number(r.amount), r.currency)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {r.full_name} · {r.status === 'active' && r.period_end
              ? `Paid until ${format(new Date(r.period_end), 'd MMM yyyy')}`
              : `${st.next} · ${formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}`}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
      {deletable && (
        <Button
          variant="ghost"
          size="icon"
          className="mr-2 shrink-0 text-muted-foreground hover:text-destructive sm:mr-3"
          aria-label={`Delete ${r.request_no}`}
          title="Delete request"
          onClick={() => setConfirming(true)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </div>
  )
}
