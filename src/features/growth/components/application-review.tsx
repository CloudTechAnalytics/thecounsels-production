import * as React from 'react'
import { format } from 'date-fns'
import { AlertTriangle, Check, CheckCircle2, FileText, Info, Mail, MessageCircle, PenLine, Phone, X } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Card } from '@/shared/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { Textarea } from '@/shared/components/ui/textarea'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { cn } from '@/shared/lib/utils'
import type { PartnerRow } from '@/shared/types/growth.types'
import { useApplicationChecks, useDecidePartner } from '../hooks/use-growth'
import { growthService } from '../services/growth.service'
import { APPLICATION_REJECT_REASONS, type ApplicationRejectKey } from '../lib/partner-reasons'
import { countryName } from '../lib/constants'
import { AGREEMENT_PDF } from '../portal/portal-client'

const waNumber = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '234')

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2 py-2 text-sm sm:grid-cols-[10rem_1fr]">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words font-medium">{children ?? <span className="font-normal text-muted-foreground">Not given</span>}</span>
    </div>
  )
}

/** Everything an online applicant gave us, automatic checks, and approve / reject (0247). */
export function ApplicationReview({ partner }: { partner: PartnerRow }) {
  const checks = useApplicationChecks(partner.id)
  const decide = useDecidePartner()
  const [approving, setApproving] = React.useState(false)
  const [rejecting, setRejecting] = React.useState(false)
  const [reason, setReason] = React.useState<ApplicationRejectKey | null>(null)
  const [note, setNote] = React.useState('')
  const [emailThem, setEmailThem] = React.useState(true)
  const country = partner.country ? countryName(partner.country) : partner.notes?.match(/^Country: (.+)$/m)?.[1] ?? null
  const warnings = (checks.data ?? []).filter((c) => c.level === 'warn').length

  const approve = async () => {
    try {
      await decide.mutateAsync({ id: partner.id, approve: true })
      const r = await growthService.notifyPartner('partner_welcome', { partner_id: partner.id })
      toast.success(`${partner.full_name} approved`, { description: r.to ? `Welcome email with their code, links and earnings page sent to ${r.to}.` : 'Email not sent: copy their links from this page and send them on WhatsApp.' })
      setApproving(false)
    } catch (err) {
      toast.error('Could not approve', { description: errorMessage(err) })
    }
  }

  const reject = async () => {
    if (!reason) return toast.error('Choose a reason')
    const label = APPLICATION_REJECT_REASONS.find((r) => r.key === reason)!.label
    if (reason === 'other' && !note.trim()) return toast.error('Write the reason')
    try {
      await decide.mutateAsync({ id: partner.id, approve: false, reason: note.trim() ? `${label}: ${note.trim()}` : label })
      if (emailThem && partner.email) {
        const r = await growthService.notifyPartner('partner_rejected', { partner_id: partner.id, reason_key: reason })
        toast.success('Application rejected', { description: r.to ? `A polite email was sent to ${r.to}.` : `Email not sent${r.skipped ? `: ${r.skipped}` : ''}.` })
      } else {
        toast.success('Application rejected')
      }
      setRejecting(false)
    } catch (err) {
      toast.error('Could not reject', { description: errorMessage(err) })
    }
  }

  return (
    <Card className="mb-5 overflow-hidden border-warning/50">
      <div className="flex items-start gap-3 border-b bg-warning/10 px-4 py-3">
        <PenLine className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <div>
          <h2 className="font-semibold">Application to review</h2>
          <p className="text-xs text-muted-foreground">
            Signed online{partner.signed_at ? ` on ${format(new Date(partner.signed_at), 'd MMM yyyy, HH:mm')}` : ''}. Check the details below; if anything is unclear, call or message them before deciding.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-8 px-4 py-2 lg:grid-cols-2">
        <div className="divide-y">
          <p className="pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-primary">About them</p>
          <Row label="Name">{partner.full_name}</Row>
          <Row label="Email">{partner.email && <a className="text-primary hover:underline" href={`mailto:${partner.email}`}>{partner.email}</a>}</Row>
          <Row label="Phone">{partner.phone}</Row>
          <Row label="Country">{country}</Row>
          <Row label="Address">{partner.address}</Row>
        </div>
        <div className="divide-y">
          <p className="pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-primary">Payment and signature</p>
          <Row label="Bank">{partner.bank_name}</Row>
          <Row label="Account name">{partner.account_name}</Row>
          <Row label="Account number">{partner.account_number && <span className="font-mono">{partner.account_number}</span>}</Row>
          <Row label="Signed as">{partner.signed_name && <>“{partner.signed_name}”</>}</Row>
          <Row label="Agreement">
            <a className="inline-flex items-center gap-1 text-primary hover:underline" href={AGREEMENT_PDF} target="_blank" rel="noreferrer">
              <FileText className="h-3.5 w-3.5" /> {partner.agreement_version ?? 'Referral Partnership Agreement'}
            </a>
          </Row>
        </div>
      </div>

      <div className="border-t px-4 py-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">Checks</p>
        {checks.isLoading ? (
          <Skeleton className="h-16" />
        ) : checks.error ? (
          <p className="text-sm text-destructive">Could not run the checks: {errorMessage(checks.error)}</p>
        ) : (
          <ul className="space-y-1.5">
            {(checks.data ?? []).map((c, i) => (
              <li key={i} className={cn('flex gap-2 text-sm', c.level === 'warn' && 'font-medium')}>
                {c.level === 'warn' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : c.level === 'info' ? <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />}
                <span>{c.text}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Worth asking on a short call: how they know law firms, roughly how many they could introduce, and whether they work for a firm or a software company.
        </p>
      </div>

      <div className="flex flex-col gap-2 border-t bg-muted/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {partner.phone && (
            <>
              <Button size="sm" variant="outline" asChild><a href={`tel:${partner.phone}`}><Phone className="h-4 w-4" /> Call</a></Button>
              <Button size="sm" variant="outline" asChild>
                <a href={`https://wa.me/${waNumber(partner.phone)}?text=${encodeURIComponent(`Hello ${partner.full_name.split(' ')[0]}, this is John from The Counsel. Thank you for applying to our referral programme. Do you have a few minutes for a quick chat?`)}`} target="_blank" rel="noreferrer">
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
              </Button>
            </>
          )}
          {partner.email && <Button size="sm" variant="outline" asChild className="col-span-2 sm:col-span-1"><a href={`mailto:${partner.email}`}><Mail className="h-4 w-4" /> Email</a></Button>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button variant="outline" onClick={() => { setRejecting(true); setReason(null); setNote(''); setEmailThem(true) }}><X className="h-4 w-4" /> Reject</Button>
          <Button onClick={() => setApproving(true)}><Check className="h-4 w-4" /> Approve</Button>
        </div>
      </div>

      <Dialog open={approving} onOpenChange={setApproving}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Approve {partner.full_name}?</DialogTitle>
            <DialogDescription>
              This countersigns the agreement and emails them their referral code, sign-up link and private earnings page.
              {warnings > 0 && ` There ${warnings === 1 ? 'is 1 warning' : `are ${warnings} warnings`} in the checks.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setApproving(false)}>Cancel</Button>
            <Button onClick={approve} loading={decide.isPending}><Check className="h-4 w-4" /> Approve</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reject {partner.full_name}?</DialogTitle>
            <DialogDescription>Choose the main reason. It’s kept on their record; the email to them is short and polite and doesn’t quote your notes.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {APPLICATION_REJECT_REASONS.map((r) => (
              <label key={r.key} className={cn('flex cursor-pointer gap-3 rounded-md border p-3 text-sm', reason === r.key ? 'border-primary bg-primary/5' : 'hover:bg-muted/50')}>
                <input type="radio" name="reject-reason" className="mt-1" checked={reason === r.key} onChange={() => setReason(r.key)} />
                <span><span className="font-medium">{r.label}</span><span className="block text-xs text-muted-foreground">{r.hint}</span></span>
              </label>
            ))}
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={reason === 'other' ? 'The reason (required)' : 'Notes for your records (optional)'} />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={emailThem && !!partner.email} disabled={!partner.email} onChange={(e) => setEmailThem(e.target.checked)} />
              <span>{partner.email ? `Email them that the application wasn’t approved (${partner.email})` : 'No email address, so tell them yourself.'}</span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
            <Button variant="destructive" onClick={reject} loading={decide.isPending}>Reject</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
