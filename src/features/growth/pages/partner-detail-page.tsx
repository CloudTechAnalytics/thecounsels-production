import * as React from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { format, isPast } from 'date-fns'
import { AlertTriangle, ArrowLeft, Copy, Download, FileText, Link2, Mail, MessageCircle, Pencil, Plus, RefreshCw, Trash2, Undo2, Wallet, X, LayoutDashboard } from 'lucide-react'
import { PageHeader } from '@/shared/components/page-header'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { Badge, type BadgeProps } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Textarea } from '@/shared/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'
import { useAuth } from '@/features/auth/context/auth-provider'
import type { ReferralStatus, ReferredPayment } from '@/shared/types/growth.types'
import type { ReferralWithLead } from '../services/growth.service'
import {
  useCommissionLines,
  useDeletePartner,
  useDeletePayout,
  useDeleteRecordedPayment,
  useDeleteReferral,
  usePartner,
  usePayouts,
  useReferrals,
  useReferredPayments,
  useResetPartnerLink,
  useSavePartner,
  useSetPaymentRefunded,
  useUpdateReferral,
} from '../hooks/use-growth'
import { growthService } from '../services/growth.service'
import { copyText } from './partners-page'
import { ApplicationReview } from '../components/application-review'
import { UnpaidActiveCard } from '../components/unpaid-active-card'
import { REFERRAL_DECLINE_REASONS } from '../lib/partner-reasons'
import { PARTNER_STATUS, PartnerDialog, PayoutDialog, RecordPaymentDialog, RegisterReferralDialog } from '../components/partner-dialogs'
import { Field } from '../components/growth-ui'
import { countryName } from '../lib/constants'
import { minPayout, acknowledgeBy, buildStatement, conversionDeadline, monthLabel, partnerTotals, referralProgress, statementMonths, termsLabel } from '../lib/commission'
import { printPartnerStatement } from '../lib/print-partner-statement'
import { Tile } from './partners-page'

const REF_STATUS: Record<ReferralStatus, { label: string; variant: BadgeProps['variant'] }> = {
  pending: { label: 'Awaiting acknowledgement', variant: 'warning' },
  accepted: { label: 'Accepted', variant: 'success' },
  declined: { label: 'Declined', variant: 'muted' },
}
const SOURCE: Record<ReferredPayment['source'], string> = { paystack: 'Paystack', manual: 'Bank transfer (verified)', recorded: 'Entered by hand', backfill: 'Earlier payment' }
const d = (iso: string | null | undefined, p = 'd MMM yyyy') => (iso ? format(new Date(iso), p) : '—')

function ReviewReferralDialog({ open, onOpenChange, referral, partnerEmail }: { open: boolean; onOpenChange: (o: boolean) => void; referral: ReferralWithLead | null; partnerEmail: string | null }) {
  const update = useUpdateReferral()
  const [f, setF] = React.useState({ status: 'accepted' as ReferralStatus, decline_reason: '', rate: '', cap: '', notes: '' })
  const [emailPartner, setEmailPartner] = React.useState(true)
  React.useEffect(() => {
    if (!open || !referral) return
    setF({
      status: referral.status === 'pending' ? 'accepted' : referral.status,
      decline_reason: referral.decline_reason ?? '',
      rate: referral.commission_rate != null ? String(referral.commission_rate) : '',
      cap: referral.commission_cap != null ? String(referral.commission_cap) : '',
      notes: referral.notes ?? '',
    })
  }, [open, referral])
  if (!referral) return null
  const submit = async () => {
    if (f.status === 'declined' && !f.decline_reason.trim()) return toast.error('Give the reason, so the partner can be told')
    try {
      await update.mutateAsync({
        id: referral.id,
        patch: {
          status: f.status,
          decline_reason: f.status === 'declined' ? f.decline_reason.trim() : null,
          commission_rate: f.rate ? Number(f.rate) : null,
          commission_cap: f.cap ? Number(f.cap) : null,
          notes: f.notes.trim() || null,
        },
      })
      const decided = f.status !== 'pending' && f.status !== referral.status
      if (decided && emailPartner && partnerEmail) {
        const r = await growthService.notifyPartner('referral_decision', { referral_id: referral.id })
        toast.success(f.status === 'accepted' ? 'Referral accepted' : 'Referral declined', {
          description: r.to ? `The partner has been emailed (${r.to}).` : `Email not sent${r.skipped ? `: ${r.skipped}` : ''}. Let the partner know in writing.`,
        })
      } else {
        toast.success(decided ? 'Saved. Remember to let the partner know in writing (clause 7.3).' : 'Referral updated')
      }
      onOpenChange(false)
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) })
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{referral.lead?.firm?.name ?? 'Referral'}</DialogTitle>
          <DialogDescription>Registered {d(referral.registered_at)}. Accepting it records the acknowledgement date (clause 7.3).</DialogDescription>
        </DialogHeader>
        {referral.warnings.length > 0 && (
          <div className="space-y-1 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
            {referral.warnings.map((w) => <p key={w} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />{w}</p>)}
            <p className="text-xs text-muted-foreground">Under clause 7.4(b) a firm we already knew does not qualify, unless you agree otherwise in writing.</p>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Decision" className="sm:col-span-2">
            <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v as ReferralStatus })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="accepted">Accept</SelectItem>
                <SelectItem value="declined">Decline</SelectItem>
                <SelectItem value="pending">Still deciding</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {f.status === 'declined' && (
            <Field label="Reason (the partner sees this)" className="sm:col-span-2">
              <Select
                value={(REFERRAL_DECLINE_REASONS as readonly string[]).includes(f.decline_reason) ? f.decline_reason : f.decline_reason ? 'other' : ''}
                onValueChange={(v) => setF({ ...f, decline_reason: v === 'other' ? '' : v })}
              >
                <SelectTrigger><SelectValue placeholder="Choose a reason" /></SelectTrigger>
                <SelectContent>
                  {REFERRAL_DECLINE_REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  <SelectItem value="other">Other (write it)</SelectItem>
                </SelectContent>
              </Select>
              {!(REFERRAL_DECLINE_REASONS as readonly string[]).includes(f.decline_reason) && (
                <Input className="mt-2" value={f.decline_reason} onChange={(e) => setF({ ...f, decline_reason: e.target.value })} placeholder="Write the reason, e.g. The firm closed in 2026" />
              )}
            </Field>
          )}
          {f.status !== 'declined' && (
            <>
              <Field label="Enterprise rate (%)" hint="Blank = the partner’s rate"><Input inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></Field>
              <Field label="Total commission cap (NGN)" hint="Blank = no cap"><Input inputMode="decimal" value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} /></Field>
            </>
          )}
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          {f.status !== 'pending' && f.status !== referral.status && (
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={emailPartner && !!partnerEmail} disabled={!partnerEmail} onChange={(e) => setEmailPartner(e.target.checked)} />
              <span>{partnerEmail ? `Email the partner the decision (${partnerEmail}). This is the written acknowledgement in clause 7.3.` : 'The partner has no email address, so tell them yourself.'}</span>
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} loading={update.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PartnerDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { data: partner, isLoading, error } = usePartner(id)
  const { data: referrals = [] } = useReferrals(id)
  const { data: lines = [] } = useCommissionLines(id)
  const { data: payouts = [] } = usePayouts(id)
  const { data: payments = [] } = useReferredPayments(id)
  const delPartner = useDeletePartner()
  const delReferral = useDeleteReferral()
  const delPayout = useDeletePayout()
  const delPayment = useDeleteRecordedPayment()
  const setRefunded = useSetPaymentRefunded()
  const savePartner = useSavePartner()
  const resetLink = useResetPartnerLink()
  const [sendingLink, setSendingLink] = React.useState(false)

  const [editOpen, setEditOpen] = React.useState(false)
  const [registerOpen, setRegisterOpen] = React.useState(false)
  const [payoutOpen, setPayoutOpen] = React.useState(false)
  const [paymentOpen, setPaymentOpen] = React.useState(false)
  const [reviewing, setReviewing] = React.useState<ReferralWithLead | null>(null)
  const [confirm, setConfirm] = React.useState<null | { title: string; description: string; run: () => Promise<unknown> }>(null)
  const months = statementMonths(lines, payouts)
  const [month, setMonth] = React.useState(months[0])

  if (error) return <Card className="p-6 text-sm text-destructive">Could not load partner: {errorMessage(error)}</Card>
  if (isLoading) return <Skeleton className="h-96" />
  if (!partner) return <Card className="p-6 text-sm">Partner not found. <Link className="text-primary" to="/platform/growth/partners">Back to partners</Link></Card>

  const totals = partnerTotals(lines, payouts)[0]
  const st = buildStatement(lines, payouts, month ?? months[0])
  const signedUpFirms = referrals
    .filter((r) => r.status === 'accepted' && r.lead?.organization_id)
    .map((r) => ({ organization_id: r.lead!.organization_id!, name: r.lead!.firm?.name ?? 'Firm' }))

  const runConfirm = async () => {
    if (!confirm) return
    try {
      await confirm.run()
      setConfirm(null)
    } catch (err) {
      toast.error('Could not do that', { description: errorMessage(err) })
    }
  }

  return (
    <div className="pb-24 md:pb-0">
      <Link to="/platform/growth/partners" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Referral Partners
      </Link>
      <PageHeader
        title={partner.full_name}
        description={`${termsLabel(partner)} · firms must start paying within ${partner.conversion_window_months} months`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" /> Edit</Button>
            <Button onClick={() => setRegisterOpen(true)} disabled={partner.status !== 'active'}><Plus className="h-4 w-4" /> Register referral</Button>
          </div>
        }
      />

      {partner.status === 'pending' && <ApplicationReview partner={partner} />}
      {partner.status === 'rejected' && partner.reject_reason && (
        <Card className="mb-5 flex gap-2 border-muted p-4 text-sm"><X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><span>Application rejected: {partner.reject_reason}</span></Card>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Status" value={<Badge variant={PARTNER_STATUS[partner.status].variant} className="text-sm">{PARTNER_STATUS[partner.status].label}</Badge>} hint={partner.agreement_signed_on ? `Signed ${d(partner.agreement_signed_on)}` : 'Agreement date not recorded'} />
        <Tile label="Earned" value={formatNaira(totals.earned, totals.currency)} />
        <Tile label="Paid out" value={formatNaira(totals.paid, totals.currency)} />
        <Tile label="Owed" value={formatNaira(totals.owed, totals.currency)} tone={totals.owed >= minPayout(totals.currency) ? 'warn' : undefined} hint={totals.owed > 0 && totals.owed < minPayout(totals.currency) ? `Under ${formatNaira(minPayout(totals.currency), totals.currency)}: may carry forward` : undefined} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {/* Referrals */}
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="font-semibold">Referrals</h2>
              <span className="text-xs text-muted-foreground">{referrals.length} registered</span>
            </div>
            {referrals.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">No referrals yet. Register each firm as soon as the partner sends it.</p>
            ) : (
              <ul className="divide-y">
                {referrals.map((r) => {
                  const prog = referralProgress(r.id, lines)
                  const ackBy = acknowledgeBy(r)
                  const deadline = conversionDeadline(r, partner)
                  return (
                    <li key={r.id} className="space-y-2 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          {r.lead ? (
                            <Link to={`/platform/growth/leads/${r.lead.id}`} className="font-medium hover:text-primary">{r.lead.firm?.name}</Link>
                          ) : <span className="font-medium">Lead removed</span>}
                          <p className="text-xs text-muted-foreground">
                            Registered {d(r.registered_at)}{r.lead?.firm?.city ? ` · ${r.lead.firm.city}` : ''}
                            {r.commission_rate != null ? ` · ${Number(r.commission_rate)}% rate` : ''}
                            {r.commission_cap != null ? ` · cap ${formatNaira(Number(r.commission_cap))}` : ''}
                          </p>
                        </div>
                        <Badge variant={REF_STATUS[r.status].variant}>{REF_STATUS[r.status].label}</Badge>
                      </div>
                      {r.warnings.length > 0 && (
                        <p className="flex gap-1.5 text-xs text-warning"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{r.warnings.join(' · ')}</p>
                      )}
                      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        {r.status === 'pending' ? (
                          <div className={isPast(ackBy) ? 'font-medium text-destructive' : ''}><p className="text-muted-foreground">Acknowledge by</p>{format(ackBy, 'd MMM yyyy')}</div>
                        ) : (
                          <div><p className="text-muted-foreground">{r.status === 'declined' ? 'Declined' : 'Accepted'}</p>{d(r.acknowledged_at)}</div>
                        )}
                        {r.status === 'accepted' && !prog.firstPaidAt && (
                          <div className={isPast(deadline) ? 'text-muted-foreground line-through' : ''}><p className="text-muted-foreground">Must pay by</p>{format(deadline, 'd MMM yyyy')}</div>
                        )}
                        {prog.firstPaidAt && <div><p className="text-muted-foreground">First paid</p>{d(prog.firstPaidAt)}</div>}
                        {prog.periodEndsAt && Number(partner.ongoing_rate) > 0 && <div><p className="text-muted-foreground">{Number(partner.ongoing_rate)}% from</p>{d(prog.periodEndsAt)}</div>}
                        {prog.periodEndsAt && !(Number(partner.ongoing_rate) > 0) && <div><p className="text-muted-foreground">Commission ends</p>{d(prog.periodEndsAt)}</div>}
                        {r.status === 'accepted' && <div><p className="text-muted-foreground">Earned</p><span className="font-semibold">{formatNaira(prog.earned, prog.currency)}</span></div>}
                        {r.status === 'accepted' && !r.lead?.organization_id && <div className="col-span-2 text-muted-foreground">Not signed up yet. When they do, link the lead to their sign-up.</div>}
                        {r.status === 'declined' && r.decline_reason && <div className="col-span-2 text-muted-foreground">{r.decline_reason}</div>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant={r.status === 'pending' ? 'default' : 'outline'} onClick={() => setReviewing(r)}>
                          {r.status === 'pending' ? 'Accept or decline' : 'Review'}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirm({ title: 'Delete this referral?', description: 'Use this only for a mistake. To turn a firm down, decline it instead so there is a record.', run: () => delReferral.mutateAsync(r.id) })}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          {/* Statement */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <h2 className="flex items-center gap-2 font-semibold"><FileText className="h-4 w-4" /> Commission statement</h2>
              <div className="flex flex-wrap gap-2">
                <Select value={st.month} onValueChange={setMonth}>
                  <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                  <SelectContent>{months.map((m) => <SelectItem key={m} value={m}>{monthLabel(m)}</SelectItem>)}</SelectContent>
                </Select>
                <Button variant="outline" onClick={() => printPartnerStatement(partner, st, { preparedBy: profile?.full_name })}><Download className="h-4 w-4" /> PDF</Button>
              </div>
            </div>
            {st.lines.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">No eligible payments in {monthLabel(st.month)}.</p>
            ) : (
              <ul className="divide-y text-sm">
                {st.lines.map((l) => (
                  <li key={l.kind + l.payment_id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{l.firm_name}</p>
                      <p className="text-xs text-muted-foreground">{d(l.occurred_at)} · {l.kind === 'clawback' ? 'Refund clawback' : `${formatNaira(Number(l.payment_amount), l.currency)} × ${Number(l.rate)}%`}</p>
                    </div>
                    <span className={`shrink-0 font-semibold tabular-nums ${l.kind === 'clawback' ? 'text-destructive' : ''}`}>{formatNaira(Number(l.commission), l.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="space-y-1 border-t bg-muted/30 px-4 py-3 text-sm tabular-nums">
              <div className="flex justify-between"><span className="text-muted-foreground">Brought forward</span><span>{formatNaira(st.broughtForward)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Earned</span><span>{formatNaira(st.earned)}</span></div>
              {st.clawedBack > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Clawbacks</span><span>−{formatNaira(st.clawedBack)}</span></div>}
              {st.payouts.map((p) => (
                <div key={p.id} className="flex items-center justify-between">
                  <span className="text-muted-foreground">Paid {d(p.paid_on, 'd MMM')}{p.reference ? ` · ${p.reference}` : ''}</span>
                  <span className="flex items-center gap-1">−{formatNaira(Number(p.amount))}
                    <button className="text-muted-foreground hover:text-destructive" aria-label="Delete payout" onClick={() => setConfirm({ title: 'Delete this payout?', description: 'Only if it was entered by mistake.', run: () => delPayout.mutateAsync(p.id) })}><Trash2 className="h-3.5 w-3.5" /></button>
                  </span>
                </div>
              ))}
              <div className="flex justify-between border-t pt-2 font-semibold"><span>Balance at end of month</span><span>{formatNaira(st.closingBalance)}</span></div>
            </div>
            <div className="flex justify-end border-t px-4 py-3">
              <Button onClick={() => setPayoutOpen(true)}><Wallet className="h-4 w-4" /> Record payout</Button>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          {/* Personal referral link */}
          {partner.status === 'active' && (() => {
            const url = `${window.location.origin}/refer/${partner.link_code}`
            const wa = `https://wa.me/?text=${encodeURIComponent(`Here is your personal link for referring law firms to The Counsel: ${url}`)}`
            return (
              <Card className="space-y-3 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-semibold"><Link2 className="h-4 w-4" /> Referral link</h2>
                  <Badge variant={partner.link_active ? 'success' : 'muted'}>{partner.link_active ? 'On' : 'Off'}</Badge>
                </div>
                <p className={`break-all rounded-md bg-muted px-2 py-1.5 font-mono text-xs ${partner.link_active ? '' : 'line-through opacity-60'}`}>{url}</p>
                <p className="text-xs text-muted-foreground">Firms they send through this link arrive here as “awaiting acknowledgement”, timed and in their name.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" variant="outline" disabled={!partner.link_active} onClick={() => copyText(url, 'Referral link')}><Copy className="h-4 w-4" /> Copy</Button>
                  <Button size="sm" variant="outline" disabled={!partner.link_active} asChild={partner.link_active}>
                    {partner.link_active ? <a href={wa} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp</a> : <span><MessageCircle className="h-4 w-4" /> WhatsApp</span>}
                  </Button>
                  <Button size="sm" variant="outline" disabled={!partner.link_active || !partner.email} loading={sendingLink}
                    onClick={async () => {
                      setSendingLink(true)
                      const r = await growthService.notifyPartner('partner_link', { partner_id: partner.id })
                      setSendingLink(false)
                      if (r.to) toast.success(`Link emailed to ${r.to}`)
                      else toast.error('Not sent', { description: r.error ?? r.skipped })
                    }}>
                    <Mail className="h-4 w-4" /> Email it
                  </Button>
                  <Button size="sm" variant="ghost" onClick={async () => {
                    try {
                      await savePartner.mutateAsync({ id: partner.id, input: { full_name: partner.full_name, link_active: !partner.link_active } })
                      toast.success(partner.link_active ? 'Link switched off' : 'Link switched on')
                    } catch (err) {
                      toast.error('Could not change the link', { description: errorMessage(err) })
                    }
                  }}>{partner.link_active ? 'Switch off' : 'Switch on'}</Button>
                </div>
                <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setConfirm({ title: 'Replace the link?', description: 'The current referral link, sign-up link and code stop working straight away and new ones are created. Use this if they have been shared with someone they shouldn’t have been.', run: () => resetLink.mutateAsync(partner.id) })}>
                  <RefreshCw className="h-3 w-3" /> Replace with a new link
                </button>
              </Card>
            )
          })()}

          {/* Sign-up link and code for firms (0246) */}
          {partner.status === 'active' && (() => {
            const url = `${window.location.origin}/join/${partner.signup_code}`
            const wa = `https://wa.me/?text=${encodeURIComponent(`Try The Counsel, practice management software for law firms. Start your free trial here: ${url} (referral code ${partner.signup_code})`)}`
            return (
              <Card className="space-y-3 p-4 text-sm">
                <h2 className="flex items-center gap-2 font-semibold"><Link2 className="h-4 w-4" /> Sign-up link for firms</h2>
                <div className={partner.link_active ? '' : 'line-through opacity-60'}>
                  <p className="break-all rounded-md bg-muted px-2 py-1.5 font-mono text-xs">{url}</p>
                  <p className="mt-2 text-xs text-muted-foreground">Code: <span className="font-mono text-sm font-semibold text-foreground">{partner.signup_code}</span></p>
                </div>
                <p className="text-xs text-muted-foreground">The partner gives this to a firm. When the firm signs up through it, or types the code while setting up, the referral appears here linked to the firm, ready for you to accept.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" variant="outline" disabled={!partner.link_active} onClick={() => copyText(url, 'Sign-up link')}><Copy className="h-4 w-4" /> Copy link</Button>
                  <Button size="sm" variant="outline" disabled={!partner.link_active} onClick={() => copyText(partner.signup_code, 'Referral code')}><Copy className="h-4 w-4" /> Copy code</Button>
                  <Button size="sm" variant="outline" className="col-span-2" disabled={!partner.link_active} asChild={partner.link_active}>
                    {partner.link_active ? <a href={wa} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> Message for a firm (WhatsApp)</a> : <span><MessageCircle className="h-4 w-4" /> Message for a firm (WhatsApp)</span>}
                  </Button>
                </div>
              </Card>
            )
          })()}

          {/* The partner's private earnings page (0247) */}
          {partner.status !== 'pending' && partner.status !== 'rejected' && (() => {
            const url = `${window.location.origin}/partner/${partner.portal_token}`
            return (
              <Card className="space-y-3 p-4 text-sm">
                <h2 className="flex items-center gap-2 font-semibold"><LayoutDashboard className="h-4 w-4" /> Their earnings page</h2>
                <p className="text-xs text-muted-foreground">A private page, no password: their code and links, each firm’s status, what they’ve earned and been paid. It’s in their welcome email. “Replace with a new link” above replaces this too.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" variant="outline" onClick={() => copyText(url, 'Earnings page link')}><Copy className="h-4 w-4" /> Copy link</Button>
                  <Button size="sm" variant="outline" asChild><a href={url} target="_blank" rel="noreferrer"><LayoutDashboard className="h-4 w-4" /> Open</a></Button>
                </div>
              </Card>
            )
          })()}

          {/* Partner details */}
          <Card className="space-y-3 p-4 text-sm">
            <h2 className="font-semibold">Details</h2>
            <dl className="space-y-2">
              {[
                ['Email', partner.email],
                ['Phone', partner.phone],
                ['Country', partner.country ? countryName(partner.country) : null],
                ['Address', partner.address],
                ['Bank', [partner.bank_name, partner.account_number].filter(Boolean).join(' · ') || null],
                ['Account name', partner.account_name],
                ['Ended', partner.ended_on ? `${d(partner.ended_on)}${partner.forfeited ? ' (misconduct: commission stops)' : ''}` : null],
                ['Signed', partner.signed_at ? `Online, typed “${partner.signed_name}” on ${d(partner.signed_at, 'd MMM yyyy, HH:mm')}${partner.agreement_version ? ` (${partner.agreement_version})` : ''}` : null],
                ['Approved', partner.approved_at ? d(partner.approved_at) : null],
                ['Notes', partner.notes],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k as string}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>
                ))}
            </dl>
          </Card>

          <UnpaidActiveCard partnerId={partner.id} />

          {/* Payments */}
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="font-semibold">Payments from referred firms</h2>
              <Button size="sm" variant="outline" onClick={() => setPaymentOpen(true)}><Plus className="h-4 w-4" /> Add</Button>
            </div>
            {payments.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">None yet. Paystack and verified bank transfers appear here automatically.</p>
            ) : (
              <ul className="divide-y text-sm">
                {payments.map((p) => (
                  <li key={p.payment_id} className="space-y-1 px-4 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{p.firm_name}</p>
                        <p className="text-xs text-muted-foreground">{d(p.paid_at)} · {SOURCE[p.source]}</p>
                      </div>
                      <span className={`shrink-0 tabular-nums ${p.status === 'refunded' ? 'text-muted-foreground line-through' : 'font-semibold'}`}>{formatNaira(Number(p.amount), p.currency)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {p.status === 'refunded' ? (
                        <>
                          <Badge variant="destructive">Refunded {d(p.refunded_at)}</Badge>
                          <button className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground" onClick={() => setRefunded.mutate({ id: p.payment_id, refunded: false })}><Undo2 className="h-3 w-3" /> Undo</button>
                        </>
                      ) : (
                        <button className="text-muted-foreground hover:text-destructive" onClick={() => setConfirm({ title: 'Mark as refunded?', description: `${p.firm_name}: ${formatNaira(Number(p.amount), p.currency)}. Any commission on it is clawed back in this month’s statement (clause 5.6).`, run: () => setRefunded.mutateAsync({ id: p.payment_id, refunded: true }) })}>Mark refunded</button>
                      )}
                      {p.source === 'recorded' && (
                        <button className="text-muted-foreground hover:text-destructive" onClick={() => setConfirm({ title: 'Delete this payment?', description: 'It was entered by hand. Delete it only if it was a mistake.', run: () => delPayment.mutateAsync(p.payment_id) })}>Delete</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Button
            variant="ghost"
            className="w-full text-destructive hover:text-destructive"
            onClick={() => setConfirm({
              title: `Delete ${partner.full_name}?`,
              description: 'This removes the partner, their referrals and payout records. To stop working with someone, set their status to Ended instead.',
              run: async () => { await delPartner.mutateAsync(partner.id); navigate('/platform/growth/partners') },
            })}
          >
            <Trash2 className="h-4 w-4" /> Delete partner
          </Button>
        </div>
      </div>

      <PartnerDialog open={editOpen} onOpenChange={setEditOpen} partner={partner} />
      <RegisterReferralDialog open={registerOpen} onOpenChange={setRegisterOpen} partner={partner} />
      <PayoutDialog open={payoutOpen} onOpenChange={setPayoutOpen} partner={partner} suggested={Math.max(totals.owed, 0)} />
      <RecordPaymentDialog open={paymentOpen} onOpenChange={setPaymentOpen} firms={signedUpFirms} />
      <ReviewReferralDialog open={!!reviewing} onOpenChange={(o) => !o && setReviewing(null)} referral={reviewing} partnerEmail={partner.email} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ''}
        description={confirm?.description}
        destructive
        onConfirm={runConfirm}
      />
    </div>
  )
}
