import * as React from 'react'
import { AlertTriangle, Camera, Loader2 } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import {
  useUpdateOrganization,
  useUpdateOrganizationSlug,
  useUploadOrganizationLogo,
} from '@/features/administration/hooks/use-administration'
import { Card } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/components/ui/avatar'
import { initialsOf } from '@/shared/lib/format'
import { toast } from '@/shared/components/ui/sonner'
import { APP } from '@/shared/config/env'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { administrationService } from '@/features/administration/services/administration.service'
import { COUNTRY_NAMES } from '@/shared/lib/country-currency'
import { timezoneForCountry, timezoneOptions } from '@/shared/lib/country-timezone'
import { CURRENCY_CODES, currencyForCountry, currencyLabel, firmCountry, firmCurrency } from '@/shared/lib/firm-region'

export function OrganizationSettings() {
  const { activeMembership, activeOrgId, refresh } = useAuth()
  const { has } = usePermissions()
  const org = activeMembership?.organization
  const update = useUpdateOrganization(activeOrgId)
  const updateSlug = useUpdateOrganizationSlug(activeOrgId)
  const uploadLogo = useUploadOrganizationLogo(activeOrgId)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const canManage = has('organization.manage')

  const [slug, setSlug] = React.useState('')
  React.useEffect(() => {
    setSlug(org?.slug ?? '')
  }, [org?.slug])
  const slugChanged = slug.trim().toLowerCase() !== (org?.slug ?? '')

  const saveSlug = async () => {
    try {
      await updateSlug.mutateAsync(slug)
      await refresh()
      toast.success('Workspace address updated')
    } catch (err) {
      toast.error('Could not update workspace address', { description: err instanceof Error ? err.message : undefined })
    }
  }

  const [form, setForm] = React.useState({
    name: '', legal_name: '', industry: '', website: '', phone: '', billing_email: '', timezone: '',
  })
  const [logo, setLogo] = React.useState<string | null>(null)
  const [country, setCountry] = React.useState('')
  const [currency, setCurrency] = React.useState('NGN')
  const savedCountry = firmCountry(org) ?? ''
  const savedCurrency = firmCurrency(org)
  React.useEffect(() => {
    setCountry(firmCountry(org) ?? '')
    setCurrency(firmCurrency(org))
  }, [org])
  const regionChanged = country !== savedCountry || currency !== savedCurrency
  const onCountry = (c: string) => {
    setCountry(c)
    // Suggest the country's currency; the firm can still pick another.
    if (c !== 'Other') setCurrency(currencyForCountry(c))
    // …and its main time zone (saved with the rest when they press Save).
    const tz = timezoneForCountry(c)
    if (tz) setForm((f) => ({ ...f, timezone: tz }))
  }

  React.useEffect(() => {
    if (org) {
      setForm({
        name: org.name ?? '', legal_name: org.legal_name ?? '', industry: org.industry ?? '',
        website: org.website ?? '', phone: org.phone ?? '', billing_email: org.billing_email ?? '',
        timezone: org.timezone ?? '',
      })
      setLogo(org.logo_url ?? null)
    }
  }, [org])

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const save = async () => {
    if (!form.name.trim()) { toast.error('Firm name is required'); return }
    try {
      await update.mutateAsync({
        name: form.name.trim(),
        legal_name: form.legal_name || null,
        industry: form.industry || null,
        website: form.website || null,
        phone: form.phone || null,
        billing_email: form.billing_email || null,
        timezone: form.timezone || undefined,
      })
      if (regionChanged && country && activeOrgId) await administrationService.setFirmRegion(activeOrgId, country, currency)
      await refresh()
      toast.success('Firm profile saved')
    } catch (err) {
      toast.error('Could not save', { description: err instanceof Error ? err.message : undefined })
    }
  }

  const onLogo = async (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error('Choose an image'); return }
    try {
      const url = await uploadLogo.mutateAsync(file)
      setLogo(url)
      await refresh()
      toast.success('Logo updated')
    } catch (err) {
      toast.error('Could not upload logo', { description: err instanceof Error ? err.message : undefined })
    }
  }

  return (
    <Card className="p-6">
      <div className="flex items-center gap-4 border-b border-border pb-6">
        <div className="relative">
          <Avatar className="h-16 w-16 rounded-xl">
            {logo && <AvatarImage src={logo} alt="" className="rounded-xl" />}
            <AvatarFallback className="rounded-xl">{initialsOf(form.name, 'OR')}</AvatarFallback>
          </Avatar>
          {canManage && (
            <>
              <button type="button" onClick={() => fileRef.current?.click()} className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground hover:opacity-90" aria-label="Change logo">
                {uploadLogo.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Camera className="h-3 w-3" />}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { onLogo(e.target.files?.[0]); e.target.value = '' }} />
            </>
          )}
        </div>
        <div>
          <p className="font-display text-lg font-semibold">{form.name || 'Your firm'}</p>
          <p className="text-sm text-muted-foreground">{APP.domain}/w/{org?.slug}</p>
        </div>
      </div>

      <fieldset disabled={!canManage} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Firm name</Label><Input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Legal name</Label><Input value={form.legal_name} onChange={(e) => set('legal_name', e.target.value)} /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Industry</Label><Input value={form.industry} onChange={(e) => set('industry', e.target.value)} placeholder="Corporate Law" /></div>
          <div className="space-y-1.5">
            <Label>Timezone</Label>
            <Select value={form.timezone || undefined} onValueChange={(v) => set('timezone', v)}>
              <SelectTrigger><SelectValue placeholder="Select timezone" /></SelectTrigger>
              <SelectContent className="max-h-64">
                {timezoneOptions(form.timezone).map((tz) => <SelectItem key={tz} value={tz}>{tz}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Website</Label><Input value={form.website} onChange={(e) => set('website', e.target.value)} placeholder="https://" /></div>
          <div className="space-y-1.5"><Label>Phone</Label><Input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        </div>
        <div className="space-y-1.5"><Label>Billing email</Label><Input type="email" value={form.billing_email} onChange={(e) => set('billing_email', e.target.value)} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Country</Label>
            <Select value={country || undefined} onValueChange={onCountry}>
              <SelectTrigger><SelectValue placeholder="Select country" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {country && !COUNTRY_NAMES.includes(country) && <SelectItem value={country}>{country}</SelectItem>}
                {COUNTRY_NAMES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-72">
                {CURRENCY_CODES.map((c) => <SelectItem key={c} value={c}>{currencyLabel(c)}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Invoices, fees and reports use this currency.</p>
          </div>
        </div>
        {currency !== savedCurrency && (
          <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>
              Amounts already recorded are not converted: an invoice for {savedCurrency} 100,000 will read {currency} 100,000.
              {savedCurrency === 'NGN' && ' Payroll (Nigerian PAYE, pension and NHF) is only available to firms using naira.'}
            </span>
          </p>
        )}
      </fieldset>

      {canManage && (
        <div className="mt-6 flex justify-end">
          <Button onClick={save} loading={update.isPending}>Save changes</Button>
        </div>
      )}

      <div className="mt-6 border-t border-border pt-6">
        <p className="text-sm font-semibold">Workspace address</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Your firm's own web address — not a login email. Everyone still signs in with their own
          email address.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center overflow-hidden rounded-md border border-input">
            <span className="shrink-0 bg-muted px-3 py-2 text-sm text-muted-foreground">{APP.domain}/w/</span>
            <input
              value={slug}
              disabled={!canManage}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              className="min-w-0 flex-1 bg-card px-2 py-2 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
          {canManage && (
            <Button variant="outline" disabled={!slugChanged || !slug.trim()} loading={updateSlug.isPending} onClick={saveSlug}>
              Update address
            </Button>
          )}
        </div>
        {canManage && slugChanged && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            Changing this changes your workspace's web address. Your matters, clients, documents,
            tasks, billing, users and everything else stay exactly as they are — this only affects
            the address people use to reach your sign-in page.
          </p>
        )}
      </div>
    </Card>
  )
}
