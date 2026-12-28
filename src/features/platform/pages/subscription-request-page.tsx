import * as React from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { format } from 'date-fns'
import { ArrowLeft, Building2, CheckCircle2, CircleDot, Landmark, Mail, Power, Search, Trash2, XCircle } from 'lucide-react'
import {
  usePlatformOrganizations,
  useSubscriptionRequest,
  useSubscriptionRequestAction,
  useSubscriptionRequestMatches,
} from '@/features/platform/hooks/use-platform'
import { REQUEST_STATUS, canDeleteRequest } from '@/features/platform/pages/subscription-requests-page'
import { usePlatformAccess } from '@/features/platform/hooks/use-platform-access'
import type { SubscriptionRequest } from '@/features/platform/services/platform.service'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { PageHeader } from '@/shared/components/page-header'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { Textarea } from '@/shared/components/ui/textarea'
import { toast } from '@/shared/components/ui/sonner'
import { CYCLE_LABEL } from '@/shared/lib/billing-cycle'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'
import { cn } from '@/shared/lib/utils'

const when = (iso: string | null) => (iso ? format(new Date(iso), 'd MMM yyyy, h:mm a') : '')

function Step({ n, title, done, icon: Icon, children }: { n: number; title: string; done: boolean; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2.5">
        <span className={cn('flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold', done ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'bg-primary/12 text-primary')}>
          {done ? <CheckCircle2 className="h-4 w-4" /> : n}
        </span>
        <Icon className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      {children}
    </Card>
  )
}

function WorkspaceStep({ r, locked }: { r: SubscriptionRequest; locked: boolean }) {
  const act = useSubscriptionRequestAction()
  const [changing, setChanging] = React.useState(false)
  const [q, setQ] = React.useState('')
  const showPicker = !r.organization_id || changing
  const { data: matches = [], isLoading } = useSubscriptionRequestMatches(r.id, showPicker)
  const { data: orgs = [] } = usePlatformOrganizations()
  const found = q.trim().length >= 2 ? orgs.filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []

  const link = async (orgId: string, name: string) => {
    try {
      await act.link.mutateAsync({ id: r.id, orgId })
      toast.success(`Linked to ${name}`)
      setChanging(false)
      setQ('')
    } catch (err) {
      toast.error('Could not link the workspace', { description: errorMessage(err) })
    }
  }

  return (
    <Step n={1} title="Firm’s workspace" done={!!r.organization_id} icon={Building2}>
      {r.organization_id && !changing ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to={`/platform/organizations/${r.organization_id}`} className="font-medium text-primary hover:underline">{r.organization?.name ?? 'Open workspace'}</Link>
          {!locked && <Button variant="outline" size="sm" onClick={() => setChanging(true)}>Change</Button>}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            The plan is switched on in the firm’s own workspace. Their acknowledgement email asked them to create it with <strong className="text-foreground">{r.email}</strong>.
          </p>
          {isLoading ? <Skeleton className="h-12 w-full" /> : matches.length > 0 ? (
            <ul className="space-y-1.5">
              {matches.map((m) => (
                <li key={m.organization_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{m.name}</p>
                    <p className="text-xs text-muted-foreground">{m.reason} · {m.country ?? 'No country'} · {m.subscription_status ?? m.status}</p>
                  </div>
                  <Button size="sm" onClick={() => link(m.organization_id, m.name)} loading={act.link.isPending}>Link</Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">No workspace with that email or a similar name yet. You can still send the invoice now and link it later.</p>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search all workspaces by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search workspaces" />
          </div>
          {found.length > 0 && (
            <ul className="space-y-1">
              {found.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => link(o.id, o.name)} className="w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-muted">
                    {o.name} <span className="text-xs text-muted-foreground">· {(o.settings as { country?: string } | null)?.country ?? 'No country'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {changing && <Button variant="ghost" size="sm" onClick={() => setChanging(false)}>Cancel</Button>}
        </div>
      )}
    </Step>
  )
}

function InvoiceStep({ r }: { r: SubscriptionRequest }) {
  const act = useSubscriptionRequestAction()
  const canSend = r.status === 'new' || r.status === 'invoiced'
  const send = async () => {
    try {
      const res = await act.invoice.mutateAsync(r.id)
      toast.success(`Invoice ${res.invoiceNo} emailed to ${res.emailedTo}`)
    } catch (err) {
      toast.error('Invoice not sent', { description: errorMessage(err) })
    }
  }
  return (
    <Step n={2} title="Invoice and payment instructions" done={!!r.invoiced_at} icon={Mail}>
      {r.invoiced_at ? (
        <p className="text-sm">
          Invoice <strong>{r.invoice_no}</strong> for {formatNaira(Number(r.amount), r.currency)} emailed to {r.email} on {when(r.invoiced_at)}
          {r.invoice_count > 1 ? ` (sent ${r.invoice_count} times)` : ''}.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Emails {r.email} an invoice for {formatNaira(Number(r.amount), r.currency)} with your dollar bank details and the invoice number as the payment reference.
        </p>
      )}
      {canSend && (
        <Button className="mt-3" size="sm" variant={r.invoiced_at ? 'outline' : 'default'} onClick={send} loading={act.invoice.isPending}>
          {r.invoiced_at ? 'Send again' : 'Send invoice'}
        </Button>
      )}
    </Step>
  )
}

function PaymentStep({ r }: { r: SubscriptionRequest }) {
  const act = useSubscriptionRequestAction()
  const editable = r.status === 'new' || r.status === 'invoiced' || r.status === 'paid'
  const [editing, setEditing] = React.useState(false)
  const [amount, setAmount] = React.useState(String(r.paid_amount ?? r.amount))
  const [currency, setCurrency] = React.useState(r.paid_currency ?? r.currency)
  const [paidOn, setPaidOn] = React.useState(r.paid_at ? r.paid_at.slice(0, 10) : format(new Date(), 'yyyy-MM-dd'))
  const [reference, setReference] = React.useState(r.payment_reference ?? r.invoice_no ?? '')
  const showForm = editable && (!r.paid_at || editing)
  const ok = Number(amount) > 0 && /^[A-Za-z]{3}$/.test(currency.trim()) && !!paidOn && reference.trim().length > 0

  const save = async () => {
    try {
      await act.pay.mutateAsync({ id: r.id, amount: Number(amount), currency: currency.trim().toUpperCase(), paidAt: new Date(`${paidOn}T12:00:00Z`).toISOString(), reference: reference.trim() })
      toast.success('Payment recorded')
      setEditing(false)
    } catch (err) {
      toast.error('Could not record the payment', { description: errorMessage(err) })
    }
  }

  return (
    <Step n={3} title="Payment received" done={!!r.paid_at} icon={Landmark}>
      {!showForm && r.paid_at ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            {formatNaira(Number(r.paid_amount), r.paid_currency ?? r.currency)} received on {format(new Date(r.paid_at), 'd MMM yyyy')} · Ref {r.payment_reference}
          </p>
          {editable && <Button variant="outline" size="sm" onClick={() => setEditing(true)}>Edit</Button>}
        </div>
      ) : showForm ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Only record it once the money is in your account and you have checked it against the invoice.</p>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-1">
              <Label htmlFor="pay-amount">Amount</Label>
              <Input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-cur">Currency</Label>
              <Input id="pay-cur" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-date">Date received</Label>
              <Input id="pay-date" type="date" value={paidOn} max={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => setPaidOn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-ref">Bank reference</Label>
              <Input id="pay-ref" maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          </div>
          {Number(amount) > 0 && Number(amount) < Number(r.amount) && (
            <p className="text-xs text-amber-700 dark:text-amber-400">Less than the invoice ({formatNaira(Number(r.amount), r.currency)}). Bank fees? Check before activating.</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={save} loading={act.pay.isPending} disabled={!ok}>Record payment</Button>
            {editing && <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No payment recorded.</p>
      )}
    </Step>
  )
}

function ActivateStep({ r }: { r: SubscriptionRequest }) {
  const act = useSubscriptionRequestAction()
  const [open, setOpen] = React.useState(false)
  const ready = r.status === 'paid' && !!r.organization_id
  const run = async () => {
    try {
      const res = await act.activate.mutateAsync(r.id)
      toast.success(`Plan active until ${format(new Date(res.periodEnd), 'd MMM yyyy')}`, {
        description: res.emailed ? 'Confirmation emailed to the firm.' : 'The confirmation email did not go out. Let the firm know yourself.',
      })
      setOpen(false)
    } catch (err) {
      toast.error('Could not activate', { description: errorMessage(err) })
    }
  }
  return (
    <Step n={4} title="Activate the plan" done={r.status === 'active'} icon={Power}>
      {r.status === 'active' && r.period_start && r.period_end ? (
        <p className="text-sm">
          Active since {when(r.activated_at)}. Paid period {format(new Date(r.period_start), 'd MMM yyyy')} to <strong>{format(new Date(r.period_end), 'd MMM yyyy')}</strong>.
          {r.confirmation_emailed_at ? ' Confirmation emailed.' : ' Confirmation email not sent.'}
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {ready
              ? `Turns on ${r.plan?.name} (${CYCLE_LABEL[r.billing_cycle].toLowerCase()}) for ${r.organization?.name}. The paid period starts when their trial or current period ends, and they get a confirmation email with both dates.`
              : !r.organization_id
                ? 'Link the firm’s workspace first.'
                : 'Record the payment first. Nothing is switched on without a verified payment.'}
          </p>
          <Button className="mt-3" size="sm" disabled={!ready} onClick={() => setOpen(true)}>Activate</Button>
        </>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Activate this subscription?"
        confirmLabel="Activate"
        loading={act.activate.isPending}
        description={<>This switches <strong>{r.organization?.name}</strong> to {r.plan?.name} and records {formatNaira(Number(r.paid_amount), r.paid_currency ?? r.currency)} in the payment list.</>}
        onConfirm={run}
      />
    </Step>
  )
}

/** One subscription request, worked through in four steps. */
export function SubscriptionRequestPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: r, isLoading, error } = useSubscriptionRequest(id)
  const act = useSubscriptionRequestAction()
  const [declining, setDeclining] = React.useState(false)
  const [reason, setReason] = React.useState('')
  const [deleting, setDeleting] = React.useState(false)
  const { full } = usePlatformAccess()

  if (isLoading) return <Skeleton className="h-64 w-full" />
  if (error || !r) return <Card className="p-5 text-sm text-destructive">{error ? errorMessage(error) : 'Request not found.'}</Card>
  const st = REQUEST_STATUS[r.status]
  const closed = r.status === 'active' || r.status === 'declined'

  const decline = async () => {
    try {
      await act.decline.mutateAsync({ id: r.id, reason })
      toast.success('Request declined')
      setDeclining(false)
    } catch (err) {
      toast.error('Could not decline', { description: errorMessage(err) })
    }
  }

  const remove = async () => {
    try {
      await act.remove.mutateAsync(r.id)
      toast.success(`${r.request_no} deleted`)
      navigate('/platform/subscription-requests', { replace: true })
    } catch (err) {
      toast.error('Could not delete', { description: errorMessage(err) })
      setDeleting(false)
    }
  }

  return (
    <div className="w-full">
      <Button variant="ghost" size="sm" className="mb-3" onClick={() => navigate('/platform/subscription-requests')}>
        <ArrowLeft className="h-4 w-4" /> Subscription Requests
      </Button>
      <PageHeader title={r.firm_name} description={`${r.request_no} · received ${when(r.created_at)}`} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,20rem)_1fr]">
        <Card className="h-fit p-5">
          <Badge className={cn('mb-3 border-0 font-medium', st.tone)}>{st.label}</Badge>
          <dl className="space-y-2.5 text-sm">
            {([
              ['Name', r.full_name],
              ['Email', <a key="e" href={`mailto:${r.email}`} className="text-primary hover:underline">{r.email}</a>],
              ['Country', r.country],
              ['Plan', `${r.plan?.name ?? ''}, ${CYCLE_LABEL[r.billing_cycle]}`],
              ['Price', `${formatNaira(Number(r.amount), r.currency)}${r.price_list === 'africa' ? ' (regional)' : ''}`],
            ] as [string, React.ReactNode][]).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="break-words font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {r.status === 'declined' && r.decline_reason && <p className="mt-4 rounded-lg bg-muted/60 p-3 text-sm">Declined: {r.decline_reason}</p>}
          {!closed && (
            declining ? (
              <div className="mt-4 space-y-2">
                <Textarea rows={3} maxLength={1000} placeholder="Reason (for your records)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <div className="flex gap-2">
                  <Button size="sm" variant="destructive" onClick={decline} loading={act.decline.isPending}>Decline request</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeclining(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <Button variant="ghost" size="sm" className="mt-4 text-muted-foreground" onClick={() => setDeclining(true)}>
                <XCircle className="h-4 w-4" /> Decline
              </Button>
            )
          )}
          {full && (
            canDeleteRequest(r) ? (
              deleting ? (
                <div className="mt-4 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <p className="text-sm">
                    Delete this request for good? This can't be undone.
                    {r.status === 'invoiced' && r.invoice_no && <> Invoice {r.invoice_no} was already emailed to them.</>}
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="destructive" onClick={remove} loading={act.remove.isPending}>Delete request</Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleting(false)}>Cancel</Button>
                  </div>
                </div>
              ) : (
                <Button variant="ghost" size="sm" className="mt-2 block text-muted-foreground hover:text-destructive" onClick={() => setDeleting(true)}>
                  <Trash2 className="mr-1.5 inline h-4 w-4" /> Delete request
                </Button>
              )
            ) : (
              <p className="mt-4 text-xs text-muted-foreground">A payment was recorded, so this request is kept for the record and can't be deleted.</p>
            )
          )}
        </Card>

        <div className="space-y-4">
          {r.status === 'declined' ? (
            <Card className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><CircleDot className="h-4 w-4" /> This request is closed.</Card>
          ) : (
            <>
              <WorkspaceStep r={r} locked={r.status === 'active'} />
              <InvoiceStep r={r} />
              <PaymentStep key={r.paid_at ?? 'none'} r={r} />
              <ActivateStep r={r} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
