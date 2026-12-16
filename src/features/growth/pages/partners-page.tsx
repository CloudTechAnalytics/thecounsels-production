import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { format, isPast } from 'date-fns'
import { Check, Copy, Download, FileText, Handshake, PenLine, Plus, X } from 'lucide-react'
import { PageHeader } from '@/shared/components/page-header'
import { EmptyState } from '@/shared/components/empty-state'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'
import { useCommissionLines, useDecidePartner, usePartners, usePayouts, useReferrals } from '../hooks/use-growth'
import { growthService } from '../services/growth.service'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage as errMsg } from '@/shared/lib/errors'
import { Input } from '@/shared/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import type { PartnerRow } from '@/shared/types/growth.types'
import { PARTNER_STATUS, PartnerDialog } from '../components/partner-dialogs'
import { acknowledgeBy, buildStatement, partnerTotals } from '../lib/commission'

export function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: 'warn' }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 font-display text-2xl font-semibold tabular-nums ${tone === 'warn' ? 'text-warning' : ''}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  )
}

const PARTNER_DOCS = [
  { title: 'Referral Partnership Agreement', note: 'Cover letter, agreement and registration schedule · 10 pages', file: 'Referral-Partnership-Agreement' },
  { title: 'Referral Registration Form', note: 'One page, one form per firm', file: 'Referral-Registration-Form' },
]

/** The signed-paper side of the programme: blank documents on The Counsel letterhead. */
function PartnerDocuments() {
  return (
    <Card className="mt-5 overflow-hidden">
      <div className="border-b px-4 py-3">
        <h2 className="font-semibold">Partner documents</h2>
        <p className="text-xs text-muted-foreground">Blank copies on The Counsel letterhead. Send the PDF to sign; edit the Word file to fill in details first.</p>
      </div>
      <ul className="divide-y">
        {PARTNER_DOCS.map((d) => (
          <li key={d.file} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="font-medium">{d.title}</p>
                <p className="text-xs text-muted-foreground">{d.note}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button asChild variant="outline">
                <a href={`/partner-docs/${d.file}.pdf`} download><Download className="h-4 w-4" /> PDF</a>
              </Button>
              <Button asChild variant="outline">
                <a href={`/partner-docs/${d.file}.docx`} download><Download className="h-4 w-4" /> Word</a>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

const JOIN_URL = () => `${window.location.origin}/partners/join`

export async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.message(text)
  }
}

/** Online applications waiting for the owner to approve (countersign) or reject. */
function Applications({ pending }: { pending: PartnerRow[] }) {
  const decide = useDecidePartner()
  const [rejecting, setRejecting] = React.useState<PartnerRow | null>(null)
  const [reason, setReason] = React.useState('')
  if (pending.length === 0) return null
  const approve = async (p: PartnerRow) => {
    try {
      await decide.mutateAsync({ id: p.id, approve: true })
      const r = await growthService.notifyPartner('partner_welcome', { partner_id: p.id })
      toast.success(`${p.full_name} approved`, { description: r.to ? `Welcome email with their referral link sent to ${r.to}.` : 'Email not sent: copy their link from their page and send it on WhatsApp.' })
    } catch (err) {
      toast.error('Could not approve', { description: errMsg(err) })
    }
  }
  const reject = async () => {
    if (!rejecting) return
    try {
      await decide.mutateAsync({ id: rejecting.id, approve: false, reason })
      toast.success('Application rejected')
      setRejecting(null)
    } catch (err) {
      toast.error('Could not reject', { description: errMsg(err) })
    }
  }
  return (
    <Card className="mb-5 overflow-hidden border-warning/50">
      <div className="border-b bg-warning/10 px-4 py-3">
        <h2 className="font-semibold">Applications to approve ({pending.length})</h2>
        <p className="text-xs text-muted-foreground">Signed online. Approving countersigns the agreement, activates their referral link and emails it to them.</p>
      </div>
      <ul className="divide-y">
        {pending.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <p className="font-medium">{p.full_name}</p>
              <p className="text-xs text-muted-foreground">{[p.email, p.phone, p.notes].filter(Boolean).join(' · ')}</p>
              {p.signed_at && (
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <PenLine className="h-3 w-3" /> Signed “{p.signed_name}” on {format(new Date(p.signed_at), 'd MMM yyyy, HH:mm')} ({p.agreement_version})
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button onClick={() => approve(p)} loading={decide.isPending}><Check className="h-4 w-4" /> Approve</Button>
              <Button variant="outline" onClick={() => { setRejecting(p); setReason('') }}><X className="h-4 w-4" /> Reject</Button>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject {rejecting?.full_name}?</DialogTitle>
            <DialogDescription>They won’t become a partner and no link is activated. They are not emailed automatically.</DialogDescription>
          </DialogHeader>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (for your records)" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button variant="destructive" onClick={reject} loading={decide.isPending}>Reject</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

export function PartnersPage() {
  const navigate = useNavigate()
  const { data: partners = [], isLoading, error } = usePartners()
  const { data: referrals = [] } = useReferrals()
  const { data: lines = [] } = useCommissionLines()
  const { data: payouts = [] } = usePayouts()
  const [open, setOpen] = React.useState(false)

  const thisMonth = format(new Date(), 'yyyy-MM')
  const owed = partnerTotals(lines, payouts).find((t) => t.currency === 'NGN')?.owed ?? 0
  const earnedThisMonth = buildStatement(lines, payouts, thisMonth).earned
  const pending = referrals.filter((r) => r.status === 'pending')
  const overdue = pending.filter((r) => isPast(acknowledgeBy(r)))

  const pendingApps = partners.filter((p) => p.status === 'pending')
  const rows = partners.filter((p) => p.status !== 'pending').map((p) => {
    const mine = referrals.filter((r) => r.partner_id === p.id)
    const t = partnerTotals(lines.filter((l) => l.partner_id === p.id), payouts.filter((x) => x.partner_id === p.id))[0]
    return { p, accepted: mine.filter((r) => r.status === 'accepted').length, pending: mine.filter((r) => r.status === 'pending').length, t }
  })

  return (
    <div className="pb-24 md:pb-0">
      <PageHeader
        title="Referral Partners"
        description="People who introduce firms to The Counsel, the firms they register, and the commission they earn."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => copyText(JOIN_URL(), 'Partner sign-up link')}><Copy className="h-4 w-4" /> Copy sign-up link</Button>
            <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add partner</Button>
          </div>
        }
      />
      <Applications pending={pendingApps} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Active partners" value={partners.filter((p) => p.status === 'active').length} hint={pendingApps.length ? `${pendingApps.length} waiting for approval` : undefined} tone={pendingApps.length ? 'warn' : undefined} />
        <Tile
          label="Awaiting acknowledgement"
          value={pending.length}
          hint={overdue.length ? `${overdue.length} past 5 business days` : 'Acknowledge within 5 business days'}
          tone={overdue.length ? 'warn' : undefined}
        />
        <Tile label="Earned this month" value={formatNaira(earnedThisMonth)} />
        <Tile label="Commission owed" value={formatNaira(owed)} hint="Earned, less payouts" />
      </div>

      {error ? (
        <Card className="p-6 text-sm text-destructive">Could not load partners: {errorMessage(error)}</Card>
      ) : isLoading ? (
        <Skeleton className="h-48" />
      ) : partners.length === 0 ? (
        <Card>
          <EmptyState
            icon={Handshake}
            title="No referral partners yet"
            description="Add someone once they have signed the Referral Partnership Agreement."
          />
        </Card>
      ) : (
        <>
          <div className="space-y-2 md:hidden">
            {rows.map(({ p, accepted, pending: pend, t }) => (
              <Link key={p.id} to={`/platform/growth/partners/${p.id}`} className="block">
                <Card className="p-4 active:bg-muted/50">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.full_name}</p>
                      <p className="text-xs text-muted-foreground">{accepted} accepted · {pend} pending</p>
                    </div>
                    <Badge variant={PARTNER_STATUS[p.status].variant}>{PARTNER_STATUS[p.status].label}</Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div><p className="text-xs text-muted-foreground">Earned</p><p className="tabular-nums">{formatNaira(t.earned, t.currency)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Owed</p><p className="font-semibold tabular-nums">{formatNaira(t.owed, t.currency)}</p></div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
          <Card className="hidden overflow-hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Partner</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Referrals</TableHead>
                  <TableHead className="text-right">Earned</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Owed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ p, accepted, pending: pend, t }) => (
                  <TableRow key={p.id} className="cursor-pointer" onClick={() => navigate(`/platform/growth/partners/${p.id}`)}>
                    <TableCell>
                      <p className="font-medium">{p.full_name}</p>
                      <p className="text-xs text-muted-foreground">{[p.phone, p.email].filter(Boolean).join(' · ')}</p>
                    </TableCell>
                    <TableCell><Badge variant={PARTNER_STATUS[p.status].variant}>{PARTNER_STATUS[p.status].label}</Badge></TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{accepted}{pend ? <span className="text-warning"> +{pend} pending</span> : ''}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNaira(t.earned, t.currency)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{formatNaira(t.paid, t.currency)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatNaira(t.owed, t.currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
      <PartnerDocuments />
      <PartnerDialog open={open} onOpenChange={setOpen} onSaved={(id) => navigate(`/platform/growth/partners/${id}`)} />
    </div>
  )
}
