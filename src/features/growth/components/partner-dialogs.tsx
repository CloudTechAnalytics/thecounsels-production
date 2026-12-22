import * as React from 'react'
import { format } from 'date-fns'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Textarea } from '@/shared/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import type { PartnerRow, PartnerStatus } from '@/shared/types/growth.types'
import { growthService } from '../services/growth.service'
import { useAddPayout, useLeads, useRecordPayment, useRegisterReferral, useSavePartner } from '../hooks/use-growth'
import { isOpenStage } from '../lib/constants'
import { CountrySelect, Field, NONE, Segmented } from './growth-ui'

const today = () => format(new Date(), 'yyyy-MM-dd')

export const PARTNER_STATUS: Record<PartnerStatus, { label: string; variant: 'success' | 'warning' | 'muted' | 'destructive' }> = {
  pending: { label: 'Awaiting approval', variant: 'warning' },
  active: { label: 'Active', variant: 'success' },
  paused: { label: 'Paused', variant: 'warning' },
  ended: { label: 'Ended', variant: 'muted' },
  rejected: { label: 'Not approved', variant: 'destructive' },
}
const MANUAL_STATUSES: PartnerStatus[] = ['active', 'paused', 'ended']

type PartnerForm = {
  full_name: string; email: string; phone: string; country: string | null; address: string
  bank_name: string; account_name: string; account_number: string
  commission_rate: string; commission_months: string; ongoing_rate: string; conversion_window_months: string
  agreement_signed_on: string; status: PartnerStatus; ended_on: string; forfeited: boolean; notes: string
}
const blank: PartnerForm = {
  full_name: '', email: '', phone: '', country: null, address: '', bank_name: '', account_name: '', account_number: '',
  commission_rate: '20', commission_months: '12', ongoing_rate: '12', conversion_window_months: '6', agreement_signed_on: today(),
  status: 'active', ended_on: '', forfeited: false, notes: '',
}

export function PartnerDialog({ open, onOpenChange, partner, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; partner?: PartnerRow | null; onSaved?: (id: string) => void }) {
  const save = useSavePartner()
  const [f, setF] = React.useState<PartnerForm>(blank)
  React.useEffect(() => {
    if (!open) return
    setF(
      partner
        ? {
            full_name: partner.full_name, email: partner.email ?? '', phone: partner.phone ?? '', country: partner.country, address: partner.address ?? '',
            bank_name: partner.bank_name ?? '', account_name: partner.account_name ?? '', account_number: partner.account_number ?? '',
            commission_rate: String(partner.commission_rate), commission_months: String(partner.commission_months),
            ongoing_rate: String(partner.ongoing_rate ?? 12),
            conversion_window_months: String(partner.conversion_window_months), agreement_signed_on: partner.agreement_signed_on ?? '',
            status: partner.status, ended_on: partner.ended_on ?? '', forfeited: partner.forfeited, notes: partner.notes ?? '',
          }
        : blank,
    )
  }, [open, partner])
  const set = <K extends keyof PartnerForm>(k: K, v: PartnerForm[K]) => setF((x) => ({ ...x, [k]: v }))

  const submit = async () => {
    if (!f.full_name.trim()) return toast.error('Enter the partner’s full name')
    if (f.status === 'ended' && !f.ended_on) return toast.error('Enter the date the agreement ended')
    try {
      const id = await save.mutateAsync({
        id: partner?.id,
        input: {
          full_name: f.full_name, email: f.email, phone: f.phone, country: f.country, address: f.address,
          bank_name: f.bank_name, account_name: f.account_name, account_number: f.account_number,
          commission_rate: Number(f.commission_rate) || 20, commission_months: Number(f.commission_months) || 12,
          ongoing_rate: f.ongoing_rate.trim() === '' || Number.isNaN(Number(f.ongoing_rate)) ? 12 : Number(f.ongoing_rate),
          conversion_window_months: Number(f.conversion_window_months) || 6,
          agreement_signed_on: f.agreement_signed_on || null, status: f.status,
          ended_on: f.status === 'ended' ? f.ended_on : null, forfeited: f.status === 'ended' && f.forfeited, notes: f.notes,
        },
      })
      toast.success(partner ? 'Partner updated' : 'Partner added')
      onOpenChange(false)
      onSaved?.(id)
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{partner ? 'Edit partner' : 'Add a referral partner'}</DialogTitle>
          <DialogDescription>Someone who has signed the Referral Partnership Agreement.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Full name" className="sm:col-span-2"><Input value={f.full_name} onChange={(e) => set('full_name', e.target.value)} /></Field>
          <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Phone / WhatsApp"><Input value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Country"><CountrySelect value={f.country} onChange={(v) => set('country', v)} /></Field>
          <Field label="Agreement signed on"><Input type="date" value={f.agreement_signed_on} onChange={(e) => set('agreement_signed_on', e.target.value)} /></Field>
          <Field label="Address" className="sm:col-span-2"><Input value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>

          <p className="pt-2 text-sm font-semibold sm:col-span-2">Bank details for commission</p>
          <Field label="Bank"><Input value={f.bank_name} onChange={(e) => set('bank_name', e.target.value)} /></Field>
          <Field label="Account number"><Input inputMode="numeric" value={f.account_number} onChange={(e) => set('account_number', e.target.value)} /></Field>
          <Field label="Account name" className="sm:col-span-2"><Input value={f.account_name} onChange={(e) => set('account_name', e.target.value)} /></Field>

          <p className="pt-2 text-sm font-semibold sm:col-span-2">Terms</p>
          <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:grid-cols-4">
            <Field label="First-year rate (%)"><Input inputMode="decimal" value={f.commission_rate} onChange={(e) => set('commission_rate', e.target.value)} /></Field>
            <Field label="For (months)"><Input inputMode="numeric" value={f.commission_months} onChange={(e) => set('commission_months', e.target.value)} /></Field>
            <Field label="Then (%)"><Input inputMode="decimal" value={f.ongoing_rate} onChange={(e) => set('ongoing_rate', e.target.value)} /></Field>
            <Field label="Must convert in (months)"><Input inputMode="numeric" value={f.conversion_window_months} onChange={(e) => set('conversion_window_months', e.target.value)} /></Field>
          </div>
          <Field label="Status">
            <Select value={f.status} onValueChange={(v) => set('status', v as PartnerStatus)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{MANUAL_STATUSES.map((k) => <SelectItem key={k} value={k}>{PARTNER_STATUS[k].label}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {f.status === 'ended' && <Field label="Ended on"><Input type="date" value={f.ended_on} onChange={(e) => set('ended_on', e.target.value)} /></Field>}
          {f.status === 'ended' && (
            <label className="flex items-start gap-2 rounded-md border p-3 text-sm sm:col-span-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={f.forfeited} onChange={(e) => set('forfeited', e.target.checked)} />
              <span>Ended for fraud or serious misconduct: no commission on payments after the end date (clause 13.4). Leave unticked for an ordinary 30-day notice.</span>
            </label>
          )}
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} loading={save.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Register a firm a partner has introduced: an existing lead, or a new firm. */
export function RegisterReferralDialog({ open, onOpenChange, partner }: { open: boolean; onOpenChange: (o: boolean) => void; partner: PartnerRow }) {
  const register = useRegisterReferral()
  const { data: leads = [] } = useLeads()
  const [mode, setMode] = React.useState<'existing' | 'new'>('new')
  const [leadId, setLeadId] = React.useState('')
  const [firm, setFirm] = React.useState({ name: '', city: '', contact: '', role: '', phone: '', email: '' })
  const [registeredOn, setRegisteredOn] = React.useState(today())
  const [consented, setConsented] = React.useState(false)
  const [notes, setNotes] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => {
    if (!open) return
    setMode('new'); setLeadId(''); setFirm({ name: '', city: '', contact: '', role: '', phone: '', email: '' })
    setRegisteredOn(today()); setConsented(false); setNotes('')
  }, [open])

  const submit = async () => {
    if (mode === 'existing' && !leadId) return toast.error('Choose the firm')
    if (mode === 'new' && !firm.name.trim()) return toast.error('Enter the firm’s name')
    if (!consented) return toast.error('Confirm the firm agreed to be contacted (clause 7.2)')
    setBusy(true)
    try {
      let id = leadId
      if (mode === 'new') {
        id = await growthService.createLead({
          firm: { name: firm.name, city: firm.city || null, country: partner.country ?? 'NG' },
          contact: firm.contact.trim() ? { full_name: firm.contact, job_title: firm.role || null, phone: firm.phone || null, email: firm.email || null } : null,
          lead: { stage: 'new', source: 'referral', source_detail: `Referral partner: ${partner.full_name}` },
        })
      }
      // Registered "now" when today is chosen, else midday on the chosen date (e.g. a WhatsApp message's date).
      const at = registeredOn === today() ? new Date().toISOString() : new Date(registeredOn + 'T12:00:00').toISOString()
      const ref = await register.mutateAsync({ partner_id: partner.id, lead_id: id, registered_at: at, prospect_consented: consented, notes })
      if (ref.warnings.length) toast.warning('Registered, with warnings to check', { description: ref.warnings.join(' · ') })
      else toast.success('Referral registered. Accept it within 5 business days.')
      onOpenChange(false)
    } catch (err) {
      toast.error('Could not register', { description: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Register a referral</DialogTitle>
          <DialogDescription>A firm {partner.full_name} has introduced. First to register a firm gets it (clause 7.6).</DialogDescription>
        </DialogHeader>
        <Segmented value={mode} onChange={setMode} options={[{ value: 'new', label: 'New firm' }, { value: 'existing', label: 'Firm already in Growth' }]} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {mode === 'existing' ? (
            <Field label="Firm" className="sm:col-span-2" hint="If we already know this firm, a warning is shown when you register.">
              <Select value={leadId || NONE} onValueChange={(v) => setLeadId(v === NONE ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value={NONE}>Choose a firm</SelectItem>
                  {leads
                    .filter((l) => isOpenStage(l.stage) || l.stage === 'customer')
                    .sort((a, b) => (a.firm?.name ?? '').localeCompare(b.firm?.name ?? ''))
                    .map((l) => <SelectItem key={l.id} value={l.id}>{l.firm?.name}{l.firm?.city ? ` · ${l.firm.city}` : ''}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          ) : (
            <>
              <Field label="Firm name" className="sm:col-span-2"><Input value={firm.name} onChange={(e) => setFirm({ ...firm, name: e.target.value })} /></Field>
              <Field label="City"><Input value={firm.city} onChange={(e) => setFirm({ ...firm, city: e.target.value })} /></Field>
              <Field label="Contact person"><Input value={firm.contact} onChange={(e) => setFirm({ ...firm, contact: e.target.value })} /></Field>
              <Field label="Their role"><Input value={firm.role} onChange={(e) => setFirm({ ...firm, role: e.target.value })} placeholder="e.g. Managing Partner" /></Field>
              <Field label="Phone"><Input value={firm.phone} onChange={(e) => setFirm({ ...firm, phone: e.target.value })} /></Field>
              <Field label="Email" className="sm:col-span-2"><Input type="email" value={firm.email} onChange={(e) => setFirm({ ...firm, email: e.target.value })} /></Field>
            </>
          )}
          <Field label="Date the partner sent it" hint="Use the date on their email or WhatsApp.">
            <Input type="date" max={today()} value={registeredOn} onChange={(e) => setRegisteredOn(e.target.value)} />
          </Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How they know the firm, best time to call, any conflict of interest" /></Field>
          <label className="flex items-start gap-2 rounded-md border p-3 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={consented} onChange={(e) => setConsented(e.target.checked)} />
            <span>The partner confirmed the firm is happy to be contacted by us.</span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} loading={busy}>Register</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PayoutDialog({ open, onOpenChange, partner, suggested, currency = 'NGN' }: { open: boolean; onOpenChange: (o: boolean) => void; partner: PartnerRow; suggested: number; currency?: string }) {
  const add = useAddPayout()
  const [f, setF] = React.useState({ amount: '', paid_on: today(), reference: '', note: '' })
  React.useEffect(() => {
    if (open) setF({ amount: suggested > 0 ? String(suggested) : '', paid_on: today(), reference: '', note: '' })
  }, [open, suggested])
  const submit = async () => {
    const amount = Number(f.amount)
    if (!(amount > 0)) return toast.error('Enter the amount paid')
    try {
      await add.mutateAsync({ partner_id: partner.id, amount, currency, paid_on: f.paid_on, reference: f.reference, note: f.note })
      toast.success('Payout recorded')
      onOpenChange(false)
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) })
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Record a payout</DialogTitle>
          <DialogDescription>Commission you have paid to {partner.full_name}{partner.bank_name ? ` (${partner.bank_name} ${partner.account_number ?? ''})` : ''}.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={`Amount (${currency})`}><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Paid on"><Input type="date" value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} /></Field>
          <Field label="Transfer reference" className="sm:col-span-2"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
          <Field label="Note" className="sm:col-span-2"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} loading={add.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** A payment the ledger missed (e.g. a bank transfer before the ledger existed). */
export function RecordPaymentDialog({ open, onOpenChange, firms }: { open: boolean; onOpenChange: (o: boolean) => void; firms: { organization_id: string; name: string }[] }) {
  const record = useRecordPayment()
  const [f, setF] = React.useState({ orgId: '', amount: '', paidOn: today(), note: '' })
  React.useEffect(() => {
    if (open) setF({ orgId: firms.length === 1 ? firms[0].organization_id : '', amount: '', paidOn: today(), note: '' })
  }, [open, firms])
  const submit = async () => {
    if (!f.orgId) return toast.error('Choose the firm')
    const amount = Number(f.amount)
    if (!(amount > 0)) return toast.error('Enter the amount received')
    try {
      await record.mutateAsync({ orgId: f.orgId, amount, paidAt: new Date(f.paidOn + 'T12:00:00').toISOString(), currency: 'NGN', note: f.note })
      toast.success('Payment recorded')
      onOpenChange(false)
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) })
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Record a payment</DialogTitle>
          <DialogDescription>Paystack and verified manual payments are recorded automatically. Use this only for a payment that is missing.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Firm" className="sm:col-span-2">
            <Select value={f.orgId || NONE} onValueChange={(v) => setF({ ...f, orgId: v === NONE ? '' : v })}>
              <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Choose a firm</SelectItem>
                {firms.map((x) => <SelectItem key={x.organization_id} value={x.organization_id}>{x.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Amount received (NGN)" hint="Excluding VAT"><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Received on"><Input type="date" max={today()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} /></Field>
          <Field label="Note" className="sm:col-span-2"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. bank transfer, ref 12345" /></Field>
        </div>
        {firms.length === 0 && (
          <p className="flex gap-2 rounded-md bg-warning/10 p-2 text-xs text-warning">
            <AlertTriangle className="h-4 w-4 shrink-0" /> None of this partner’s accepted referrals has signed up yet. Link the lead to its sign-up first.
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} loading={record.isPending} disabled={firms.length === 0}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
