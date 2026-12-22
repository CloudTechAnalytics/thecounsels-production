import * as React from 'react'
import { useParams } from 'react-router-dom'
import { format } from 'date-fns'
import { Check, Copy, Link2Off, Loader2, MessageCircle, Send } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { toast } from '@/shared/components/ui/sonner'
import { formatNaira } from '@/shared/lib/format'
import { buildStatement, monthLabel, partnerTotals, referralProgress, statementMonths } from '@/features/growth/lib/commission'
import type { CommissionLine, PartnerPayoutRow } from '@/shared/types/growth.types'
import { PortalShell } from './portal-shell'
import { AGREEMENT_PDF, portalCall } from './portal-client'

/**
 * thecounsels.org/partner/<token> — a referral partner's own page (0247).
 * No login: the long secret in the link is the key. Shows their code and
 * links, every firm they referred, what they've earned and been paid.
 */
type Dashboard = {
  ok: boolean
  status?: string
  partner?: {
    full_name: string
    first_name: string
    status: 'active' | 'paused' | 'ended'
    commission_rate: number
    commission_months: number
    ongoing_rate: number
    conversion_window_months: number
    agreement_signed_on: string | null
    ended_on: string | null
    signup_code: string | null
    link_code: string | null
  }
  referrals?: { id: string; firm_name: string; status: 'pending' | 'accepted' | 'declined'; registered_at: string; acknowledged_at: string | null; decline_reason: string | null; source: string }[]
  lines?: Omit<CommissionLine, 'partner_id' | 'lead_id' | 'payment_id'>[]
  payouts?: { amount: number; currency: string; paid_on: string; reference: string | null }[]
}

const d = (iso: string | null | undefined) => (iso ? format(new Date(iso.length === 10 ? iso + 'T00:00:00' : iso), 'd MMM yyyy') : '—')

const STATUS: Record<'pending' | 'accepted' | 'declined', { label: string; variant: 'warning' | 'success' | 'muted' }> = {
  pending: { label: 'Being reviewed', variant: 'warning' },
  accepted: { label: 'Accepted', variant: 'success' },
  declined: { label: 'Not accepted', variant: 'muted' },
}

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.error('Could not copy', { description: text })
  }
}

export function PartnerPage() {
  const { token = '' } = useParams()
  const [data, setData] = React.useState<Dashboard | null>(null)
  React.useEffect(() => {
    portalCall<Dashboard>({ action: 'dashboard', token })
      .then(setData)
      .catch(() => setData({ ok: false, status: 'error' }))
  }, [token])

  if (!data) {
    return (
      <PortalShell kicker="Referral partner" title="Your referrals">
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading your page…</div>
      </PortalShell>
    )
  }
  if (!data.ok || !data.partner) {
    return (
      <PortalShell kicker="Referral partner" title="This link isn’t active">
        <Card className="flex gap-3 p-5 text-sm">
          <Link2Off className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <p>{data.status === 'rate_limited' ? 'Too many visits from this connection. Please try again in an hour.' : 'This page link has been replaced or doesn’t exist. Ask us for your current link.'}</p>
        </Card>
      </PortalShell>
    )
  }

  const p = data.partner
  const lines = (data.lines ?? []).map((l) => ({ ...l, partner_id: '', lead_id: '', payment_id: '' })) as CommissionLine[]
  const payouts = (data.payouts ?? []).map((x, i) => ({ ...x, id: String(i), partner_id: '', note: null, created_by: null, created_at: '' })) as PartnerPayoutRow[]
  const totals = partnerTotals(lines, payouts)
  const referrals = data.referrals ?? []
  const site = window.location.origin
  const signup = p.signup_code ? `${site}/join/${p.signup_code}` : null
  const referLink = p.link_code ? `${site}/refer/${p.link_code}` : null
  const later = Number(p.ongoing_rate)
  const months = statementMonths(lines, payouts).slice(0, 12)
  const currencies = totals.map((t) => t.currency)

  return (
    <PortalShell kicker="Referral partner" title={`Hello, ${p.first_name}`}>
      <div className="space-y-6">
        <p className="text-sm text-muted-foreground">
          You earn <b className="text-foreground">{Number(p.commission_rate)}%</b> of what each firm you introduce pays in its first {p.commission_months} months
          {later > 0 ? <>, then <b className="text-foreground">{later}%</b> for as long as it keeps paying</> : null}. Keep this page link private: it shows your earnings.
        </p>

        {p.status !== 'active' && (
          <Card className="border-warning/50 bg-warning/10 p-4 text-sm">
            {p.status === 'paused' ? 'Your partnership is paused, so new referrals can’t be registered for now. Earnings already due are still paid.' : `Your partnership ended on ${d(p.ended_on)}. Commission already earned is still paid.`}
          </Card>
        )}

        {/* Share */}
        {signup && (
          <Card className="space-y-4 p-5">
            <div className="text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Your referral code</p>
              <p className="mt-1 font-mono text-3xl font-bold tracking-[0.25em]">{p.signup_code}</p>
              <p className="mt-1 break-all text-xs text-muted-foreground">{signup}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => copy(signup, 'Sign-up link')}><Copy className="h-4 w-4" /> Copy link</Button>
              <Button variant="outline" onClick={() => copy(p.signup_code!, 'Code')}><Copy className="h-4 w-4" /> Copy code</Button>
              <Button asChild className="col-span-2">
                <a href={`https://wa.me/?text=${encodeURIComponent(`Try The Counsel, practice management software for law firms. Start your free trial here: ${signup} (referral code ${p.signup_code})`)}`} target="_blank" rel="noreferrer">
                  <MessageCircle className="h-4 w-4" /> Share on WhatsApp
                </a>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              When a firm signs up with your link or code, it appears below automatically.
              {referLink && <> Talking to a firm that isn’t ready to sign up? <a className="font-medium text-primary hover:underline" href={referLink}>Tell us about it here</a>.</>}
            </p>
          </Card>
        )}

        {/* Totals */}
        {totals.map((t) => (
          <div key={t.currency} className="grid grid-cols-3 gap-2">
            {[
              ['Earned', t.earned],
              ['Paid to you', t.paid],
              ['Owed to you', t.owed],
            ].map(([label, n]) => (
              <Card key={label as string} className="p-3">
                <p className="text-[11px] text-muted-foreground">{label}</p>
                <p className="mt-1 font-display text-lg font-semibold tabular-nums sm:text-xl">{formatNaira(n as number, t.currency)}</p>
              </Card>
            ))}
          </div>
        ))}

        {/* Referrals */}
        <section>
          <h2 className="mb-2 font-semibold">Your referrals <span className="font-normal text-muted-foreground">({referrals.length})</span></h2>
          {referrals.length === 0 ? (
            <Card className="p-5 text-center text-sm text-muted-foreground">No referrals yet. Share your link or code with a law firm to get started.</Card>
          ) : (
            <div className="space-y-2">
              {referrals.map((r) => {
                const prog = referralProgress(r.id, lines)
                return (
                  <Card key={r.id} className="p-4 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">{r.firm_name}</p>
                        <p className="text-xs text-muted-foreground">{r.source === 'signup' ? 'Signed up with your code' : 'Registered'} {d(r.registered_at)}</p>
                      </div>
                      <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
                    </div>
                    {r.status === 'declined' && r.decline_reason && <p className="mt-2 text-xs text-muted-foreground">Reason: {r.decline_reason}</p>}
                    {r.status === 'accepted' && (
                      prog.firstPaidAt ? (
                        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                          <div><p className="text-muted-foreground">Paying since</p>{d(prog.firstPaidAt)}</div>
                          <div><p className="text-muted-foreground">You’ve earned</p><span className="font-semibold">{formatNaira(prog.earned, prog.currency)}</span></div>
                          <div><p className="text-muted-foreground">{later > 0 ? `${later}% from` : 'Commission ends'}</p>{d(prog.periodEndsAt)}</div>
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">Not paying yet. It counts if the firm starts paying within {p.conversion_window_months} months of acceptance.</p>
                      )
                    )}
                  </Card>
                )
              })}
            </div>
          )}
        </section>

        {/* Month by month */}
        {lines.length + payouts.length > 0 && (
          <section>
            <h2 className="mb-2 font-semibold">Month by month</h2>
            <Card className="divide-y text-sm">
              {months.flatMap((m) =>
                currencies.map((c) => {
                  const s = buildStatement(lines, payouts, m, c)
                  if (s.earned === 0 && s.clawedBack === 0 && s.paidOut === 0 && s.closingBalance === 0) return null
                  return (
                    <div key={`${m}-${c}`} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <p className="font-medium">{monthLabel(m)}</p>
                        <p className="text-xs text-muted-foreground">
                          Earned {formatNaira(s.earned, c)}{s.clawedBack ? ` · refunds −${formatNaira(s.clawedBack, c)}` : ''}{s.paidOut ? ` · paid ${formatNaira(s.paidOut, c)}` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-muted-foreground">Owed at month end</p>
                        <p className="font-semibold tabular-nums">{formatNaira(s.closingBalance, c)}</p>
                      </div>
                    </div>
                  )
                }),
              )}
            </Card>
          </section>
        )}

        {/* Payouts */}
        {payouts.length > 0 && (
          <section>
            <h2 className="mb-2 font-semibold">Payments to you</h2>
            <Card className="divide-y text-sm">
              {payouts.map((x) => (
                <div key={x.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Send className="h-4 w-4 text-success" />
                    <div>
                      <p className="font-medium">{d(x.paid_on)}</p>
                      {x.reference && <p className="text-xs text-muted-foreground">Ref. {x.reference}</p>}
                    </div>
                  </div>
                  <p className="font-semibold tabular-nums">{formatNaira(Number(x.amount), x.currency)}</p>
                </div>
              ))}
            </Card>
          </section>
        )}

        <Card className="space-y-2 p-4 text-xs text-muted-foreground">
          <p className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /> Commission is worked out from payments we actually receive. Refunded payments are taken back, and months a firm doesn’t pay earn nothing.</p>
          <p className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /> Amounts under {formatNaira(5000, 'NGN')} / $50 a month may carry forward to the next payment.</p>
          <p>
            Questions? Reply to any of our emails. <a className="font-medium text-primary hover:underline" href={AGREEMENT_PDF} target="_blank" rel="noreferrer">Read the agreement</a>
            {p.agreement_signed_on ? ` (signed ${d(p.agreement_signed_on)})` : ''}.
          </p>
        </Card>
      </div>
    </PortalShell>
  )
}
