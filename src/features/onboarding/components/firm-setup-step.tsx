import * as React from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Globe } from 'lucide-react'
import { firmSetupSchema, slugify, USER_COUNT_BANDS, REGISTRANT_ROLES, type FirmSetupValues } from '@/features/onboarding/schemas'
import { COUNTRIES } from '@/features/onboarding/countries'
import { PRACTICE_AREAS } from '@/features/matters/types'
import { Button } from '@/shared/components/ui/button'
import { HintInput } from '@/shared/components/hint-input'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { cn } from '@/shared/lib/utils'
import { APP } from '@/shared/config/env'
import { supabase } from '@/shared/lib/supabase'
import { cleanReferralCode, readReferralCode } from '@/shared/lib/referral-code'
import { onboardingService } from '@/features/onboarding/services/onboarding.service'

const TIMEZONES: string[] = (() => {
  try {
    if (typeof Intl.supportedValuesOf === 'function') return Intl.supportedValuesOf('timeZone')
  } catch {
    // fall through to the curated list below
  }
  return ['UTC', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Africa/Lagos', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Singapore', 'Australia/Sydney']
})()

const GUESSED_TIMEZONE = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
})()

/** Onboarding Step 2 — "Tell us about your firm." One screen, only 3 fields required. */
export function FirmSetupStep({
  defaultValues,
  onNext,
}: {
  defaultValues?: Partial<FirmSetupValues>
  onNext: (values: FirmSetupValues) => void
}) {
  const form = useForm<FirmSetupValues>({
    resolver: zodResolver(firmSetupSchema),
    defaultValues: {
      firmName: '',
      shortName: '',
      legalName: '',
      country: '',
      timezone: GUESSED_TIMEZONE,
      website: '',
      industry: '',
      practiceAreas: [],
      referralCode: readReferralCode(),
      ...defaultValues,
    },
  })

  // Referral code (0246): from /join/<code> on this device, else from the
  // account (sign-up finished in another browser).
  React.useEffect(() => {
    if (form.getValues('referralCode')) return
    let live = true
    supabase.auth.getUser().then(({ data }) => {
      const fromAccount = cleanReferralCode(data.user?.user_metadata?.referral_code as string | undefined)
      if (live && fromAccount && !form.getValues('referralCode')) form.setValue('referralCode', fromAccount)
    })
    return () => { live = false }
  }, [form])

  const referralCode = cleanReferralCode(form.watch('referralCode'))
  const [referrer, setReferrer] = React.useState<{ code: string; ok: boolean; name?: string } | null>(null)
  React.useEffect(() => {
    if (referralCode.length < 6) return
    let live = true
    const t = setTimeout(() => {
      onboardingService.checkReferralCode(referralCode).then((r) => {
        if (live) setReferrer({ code: referralCode, ok: r.ok, name: r.first_name })
      })
    }, 400)
    return () => { live = false; clearTimeout(t) }
  }, [referralCode])
  const referrerNow = referrer && referrer.code === referralCode ? referrer : null

  // Short name auto-follows the firm name until the user edits it directly —
  // same pattern as Platform Console's manual-creation slug field.
  const shortNameEdited = React.useRef(Boolean(defaultValues?.shortName))
  const onFirmNameChange = (value: string) => {
    form.setValue('firmName', value)
    if (!shortNameEdited.current) form.setValue('shortName', slugify(value), { shouldValidate: true })
  }
  const shortName = form.watch('shortName')

  // Whether the country field shows the free-text "Other" input — seeded
  // from a resumed draft's own country if it isn't one of COUNTRIES, so
  // reopening this step doesn't silently drop back to the dropdown.
  const [otherCountry, setOtherCountry] = React.useState(
    () => Boolean(defaultValues?.country) && !(COUNTRIES as readonly string[]).includes(defaultValues!.country!),
  )

  const practiceAreas = form.watch('practiceAreas')
  const toggleArea = (area: string) => {
    const set = new Set(practiceAreas)
    if (set.has(area)) set.delete(area)
    else set.add(area)
    form.setValue('practiceAreas', [...set], { shouldDirty: true })
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onNext)} className="space-y-5" noValidate>
        <FormField
          control={form.control}
          name="registrantRole"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Which best describes you?<span className="text-destructive"> *</span></FormLabel>
              <p className="text-xs text-muted-foreground">
                Most sign-ups are IT, HR, or office staff setting the account up on the firm's behalf, not the
                Managing Partner personally — that's completely normal, just tell us which one you are.
              </p>
              <div className="space-y-2">
                {REGISTRANT_ROLES.map((r) => {
                  const active = field.value === r.value
                  return (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => field.onChange(r.value)}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors',
                        active ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                          active ? 'border-primary' : 'border-border',
                        )}
                      >
                        {active && <span className="h-2 w-2 rounded-full bg-primary" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{r.label}</span>
                        <span className="block text-xs text-muted-foreground">{r.hint}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="firmName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Firm name<span className="text-destructive"> *</span></FormLabel>
              <FormControl>
                <HintInput
                  hint="A-Z"
                  placeholder="e.g. CloudTech Legal Firm"
                  autoFocus
                  {...field}
                  onChange={(e) => onFirmNameChange(e.target.value)}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="shortName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Firm short name<span className="text-destructive"> *</span></FormLabel>
              <FormControl>
                <HintInput
                  hint="A-Z"
                  placeholder="shortname"
                  {...field}
                  onChange={(e) => {
                    shortNameEdited.current = true
                    field.onChange(e.target.value.toLowerCase())
                  }}
                />
              </FormControl>
              {shortName && (
                <div className="flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2 text-sm">
                  <Globe className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="text-muted-foreground">
                    {APP.domain}/w/<span className="font-medium text-primary">{shortName}</span>
                  </span>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                This becomes your workspace's web address — not a login email. You'll always sign in
                with your own email address.
              </p>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="legalName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Legal name <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
              <FormControl>
                <HintInput hint="A-Z" placeholder="e.g. CloudTech Legal Practitioners LLP" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="country"
            render={({ field }) => {
              // "Other" is a UI-only sentinel, never the stored value — the
              // Select shows it while otherCountry is true, but the actual
              // form field holds whatever the firm typed underneath, and
              // that's what ends up in the database. Initialized from any
              // default value that isn't in COUNTRIES, so resuming a draft
              // with a typed-in country re-opens the text input instead of
              // silently showing a blank/mismatched Select.
              const knownCountry = (COUNTRIES as readonly string[]).includes(field.value)
              return (
                <FormItem>
                  <FormLabel>Country<span className="text-destructive"> *</span></FormLabel>
                  <Select
                    value={otherCountry ? 'Other' : field.value}
                    onValueChange={(v) => {
                      if (v === 'Other') {
                        setOtherCountry(true)
                        field.onChange('')
                      } else {
                        setOtherCountry(false)
                        field.onChange(v)
                      }
                    }}
                  >
                    <FormControl>
                      <SelectTrigger><SelectValue placeholder="Select country" /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {(otherCountry || !knownCountry) && (
                    <HintInput
                      hint="A-Z"
                      placeholder="Enter your country"
                      className="mt-2"
                      value={field.value}
                      onChange={(e) => field.onChange(e.target.value)}
                    />
                  )}
                  <FormMessage />
                </FormItem>
              )
            }}
          />
          <FormField
            control={form.control}
            name="timezone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Timezone<span className="text-destructive"> *</span></FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger><SelectValue placeholder="Select timezone" /></SelectTrigger>
                  </FormControl>
                  <SelectContent className="max-h-64">
                    {TIMEZONES.map((tz) => <SelectItem key={tz} value={tz}>{tz}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="website"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Website <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                <FormControl>
                  <HintInput hint="URL" placeholder="https://" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="userCount"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Number of users <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger><SelectValue placeholder="Select a range" /></SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {USER_COUNT_BANDS.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="industry"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Business / industry <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
              <FormControl>
                <HintInput hint="A-Z" placeholder="e.g. Full-service law firm" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="space-y-2">
          <p className="text-sm font-medium">Practice areas <span className="font-normal text-muted-foreground">(optional)</span></p>
          <div className="flex flex-wrap gap-2">
            {PRACTICE_AREAS.map((area) => {
              const active = practiceAreas.includes(area)
              return (
                <button
                  key={area}
                  type="button"
                  onClick={() => toggleArea(area)}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground',
                  )}
                >
                  {area}
                </button>
              )
            })}
          </div>
        </div>

        <FormField
          control={form.control}
          name="referralCode"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Referral code <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
              <FormControl>
                <HintInput hint="Code" placeholder="e.g. K7MQ2P" autoCapitalize="characters" autoComplete="off" {...field} value={field.value ?? ''} />
              </FormControl>
              {referralCode.length >= 6 && referrerNow?.ok && (
                <p className="flex items-center gap-1.5 text-xs text-success">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Referred by {referrerNow.name}
                </p>
              )}
              {referralCode.length >= 6 && referrerNow && !referrerNow.ok && (
                <p className="text-xs text-muted-foreground">We don’t recognise this code. Check it with the person who referred you, or leave it blank.</p>
              )}
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" size="lg" className="w-full">
          Continue
        </Button>
      </form>
    </Form>
  )
}
