import * as React from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { format, formatDistanceToNow, isPast } from 'date-fns'
import { ArrowLeft, Ban, Building2, CalendarClock, Check, Link2, Mail, Pencil, Phone, Plus, ShieldAlert, Trash2, Unlink, X, Search, MessageCircle, Linkedin } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { Input } from '@/shared/components/ui/input'
import { Textarea } from '@/shared/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { formatNaira } from '@/shared/lib/format'
import type { GrowthInterest, GrowthLostReason, GrowthSource, GrowthStage } from '@/shared/types/growth.types'
import { growthService } from '../services/growth.service'
import {
  isSuppressed,
  useActivities,
  useContacts,
  useDeleteLead,
  useDemos,
  useDoNotContact,
  useFollowups,
  useGrowthCanAdmin,
  useLead,
  useLinkedSubscriptions,
  usePlanOptions,
  usePlatformPeople,
  useSetFollowupStatus,
  useSuppressions,
  useUpdateLead,
} from '../hooks/use-growth'
import { ALL_STAGES, CHANNEL_LABEL, INTEREST_LABEL, LOST_REASON_LABEL, PAIN_POINTS, PRIORITY_META, SOURCES, SOURCE_LABEL, STAGE_META, countryName } from '../lib/constants'
import { ActivityComposer, ActivityTimeline } from '../components/activity-timeline'
import { ContactFormDialog, FollowupFormDialog, LostReasonDialog } from '../components/record-dialogs'
import { LeadAssistantCard } from '../components/assistant-ui'
import { LeadSequenceCard } from '../components/lead-sequence-card'
import { LeadTasksCard } from '../components/lead-tasks-card'
import { OutreachDialog, type OutreachChannel } from '../components/outreach-dialog'
import { LogCallDialog, telHref } from '../components/log-call-dialog'
import { DEMO_STATUS, DemoDialog } from './demos-page'
import type { DemoBookingRow } from '@/shared/types/growth.types'
import { ChipsInput, Field, NONE, OwnerSelect, ScoreBreakdown, StageBadge } from '../components/growth-ui'
import { SignupBadge } from './pipeline-page'
import type { FollowupWithRefs } from '../types'

function QualificationCard({ leadId }: { leadId: string }) {
  const { data: lead } = useLead(leadId)
  const { data: plans = [] } = usePlanOptions()
  const update = useUpdateLead()
  const [f, setF] = React.useState({
    source: 'other' as GrowthSource,
    source_detail: '',
    interest_level: 'none' as GrowthInterest,
    pain_points: [] as string[],
    expected_plan_id: null as string | null,
    expected_seats: '',
    estimated_mrr: '',
    tags: [] as string[],
    research_notes: '',
  })
  const [dirty, setDirty] = React.useState(false)
  React.useEffect(() => {
    if (!lead || dirty) return
    setF({
      source: lead.source,
      source_detail: lead.source_detail ?? '',
      interest_level: lead.interest_level,
      pain_points: lead.pain_points,
      expected_plan_id: lead.expected_plan_id,
      expected_seats: lead.expected_seats?.toString() ?? '',
      estimated_mrr: lead.estimated_mrr?.toString() ?? '',
      tags: lead.tags,
      research_notes: lead.research_notes ?? '',
    })
  }, [lead, dirty])
  const set = (patch: Partial<typeof f>) => {
    setF({ ...f, ...patch })
    setDirty(true)
  }
  const save = async () => {
    try {
      await update.mutateAsync({
        id: leadId,
        patch: {
          ...f,
          expected_seats: f.expected_seats ? Number(f.expected_seats) : null,
          estimated_mrr: f.estimated_mrr ? Number(f.estimated_mrr) : null,
        },
      })
      setDirty(false)
      toast.success('Saved — score updated')
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) })
    }
  }
  const plan = plans.find((p) => p.id === f.expected_plan_id)
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">Qualification</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <Field label="Interest shown">
          <Select value={f.interest_level} onValueChange={(v) => set({ interest_level: v as GrowthInterest })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(INTEREST_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Operational pain"><ChipsInput value={f.pain_points} onChange={(v) => set({ pain_points: v })} suggestions={PAIN_POINTS} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Source">
            <Select value={f.source} onValueChange={(v) => set({ source: v as GrowthSource })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{SOURCES.map((s) => <SelectItem key={s} value={s}>{SOURCE_LABEL[s]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Source detail"><Input value={f.source_detail} onChange={(e) => set({ source_detail: e.target.value })} /></Field>
          <Field label="Likely plan">
            <Select value={f.expected_plan_id ?? NONE} onValueChange={(v) => set({ expected_plan_id: v === NONE ? null : v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Not known</SelectItem>
                {plans.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Likely seats"><Input type="number" min={1} value={f.expected_seats} onChange={(e) => set({ expected_seats: e.target.value })} /></Field>
        </div>
        <Field
          label="Estimated monthly value (₦)"
          hint={f.estimated_mrr ? 'Your estimate.' : plan?.price_monthly ? `Blank uses the ${plan.name} list price, ${formatNaira(plan.price_monthly)} — an estimate.` : 'An estimate; leave blank if unknown.'}
        >
          <Input type="number" min={0} value={f.estimated_mrr} onChange={(e) => set({ estimated_mrr: e.target.value })} />
        </Field>
        <Field label="Tags"><ChipsInput value={f.tags} onChange={(v) => set({ tags: v })} /></Field>
        <Field label="Research notes"><Textarea rows={4} value={f.research_notes} onChange={(e) => set({ research_notes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2">
          {dirty && <Button variant="ghost" size="sm" onClick={() => setDirty(false)}>Discard</Button>}
          <Button size="sm" disabled={!dirty} loading={update.isPending} onClick={save}>Save</Button>
        </div>
      </CardContent>
    </Card>
  )
}

function FollowupRow({ f, onEdit }: { f: FollowupWithRefs; onEdit: () => void }) {
  const setStatus = useSetFollowupStatus()
  const overdue = f.status === 'pending' && isPast(new Date(f.due_at))
  const act = async (status: 'done' | 'skipped') => {
    try {
      await setStatus.mutateAsync({ id: f.id, status })
      toast.success(status === 'done' ? 'Marked done' : 'Skipped')
    } catch (err) {
      toast.error('Could not update', { description: errorMessage(err) })
    }
  }
  return (
    <li className="flex items-start justify-between gap-2 py-2.5">
      <button type="button" className="min-w-0 text-left" onClick={onEdit}>
        <p className={`text-sm ${f.status !== 'pending' ? 'text-muted-foreground line-through' : 'font-medium'}`}>{f.title}</p>
        <p className={`text-xs ${overdue ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>
          {CHANNEL_LABEL[f.channel]} · {format(new Date(f.due_at), 'EEE d MMM, HH:mm')}
          {overdue && ' · overdue'}
        </p>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        {f.auto_send && f.status === 'pending' && <Badge variant={f.send_error ? 'destructive' : 'default'} title={f.send_error ?? `Sends to ${f.email_to}`}>{f.send_error ? 'Send failed' : 'Auto-send'}</Badge>}
        {f.sent_at && <Badge variant="success">Sent</Badge>}
        {f.priority !== 'medium' && f.status === 'pending' && <Badge variant={PRIORITY_META[f.priority].variant}>{PRIORITY_META[f.priority].label}</Badge>}
        {f.status === 'pending' ? (
          <>
            <Button size="icon" variant="ghost" className="h-8 w-8" title="Done" onClick={() => act('done')}><Check className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" className="h-8 w-8" title="Skip" onClick={() => act('skipped')}><X className="h-4 w-4" /></Button>
          </>
        ) : (
          <Badge variant="muted">{f.status}</Badge>
        )}
      </div>
    </li>
  )
}

function SignupLinkCard({ leadId, organizationId }: { leadId: string; organizationId: string | null }) {
  const subs = useLinkedSubscriptions(organizationId ? [organizationId] : [])
  const update = useUpdateLead()
  const [term, setTerm] = React.useState('')
  const [results, setResults] = React.useState<{ id: string; name: string; created_at: string }[]>([])
  const [searching, setSearching] = React.useState(false)
  const sub = subs.data?.[0]

  const search = async () => {
    if (term.trim().length < 2) return
    setSearching(true)
    try {
      setResults(await growthService.searchOrganizations(term.trim()))
    } catch (err) {
      toast.error('Search failed', { description: errorMessage(err) })
    } finally {
      setSearching(false)
    }
  }
  const link = async (orgId: string | null) => {
    try {
      await update.mutateAsync({ id: leadId, patch: { organization_id: orgId } })
      setResults([])
      setTerm('')
      toast.success(orgId ? 'Linked to the sign-up' : 'Link removed')
    } catch (err) {
      toast.error('Could not update', { description: errorMessage(err) })
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">Sign-up on The Counsel</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {organizationId ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <SignupBadge sub={sub} />
              {sub?.plan_name && <span className="text-muted-foreground">{sub.plan_name}</span>}
              {sub?.status === 'trialing' && sub.trial_ends_at && (
                <span className="text-muted-foreground">· trial ends {format(new Date(sub.trial_ends_at), 'd MMM')}</span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Trial and paying status come from the firm's real subscription, not from this pipeline.</p>
            <div className="flex gap-2">
              <Button asChild size="sm" variant="outline"><Link to={`/platform/organizations/${organizationId}`}><Building2 className="h-4 w-4" /> Open organisation</Link></Button>
              <Button size="sm" variant="ghost" onClick={() => link(null)} loading={update.isPending}><Unlink className="h-4 w-4" /> Unlink</Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-muted-foreground">If this firm has signed up, link it to track its trial and subscription.</p>
            <div className="flex gap-2">
              <Input value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} placeholder="Organisation name" />
              <Button size="icon" variant="outline" onClick={search} loading={searching} aria-label="Search"><Search className="h-4 w-4" /></Button>
            </div>
            {results.length > 0 && (
              <ul className="divide-y rounded-md border">
                {results.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="min-w-0 truncate">{o.name}<span className="block text-xs text-muted-foreground">joined {format(new Date(o.created_at), 'd MMM yyyy')}</span></span>
                    <Button size="sm" variant="outline" onClick={() => link(o.id)}><Link2 className="h-4 w-4" /> Link</Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

export function LeadDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data: lead, isLoading, isError, error } = useLead(id)
  const { data: people = [] } = usePlatformPeople()
  const { data: canAdmin } = useGrowthCanAdmin()
  const activities = useActivities({ leadId: id })
  const { data: followups = [] } = useFollowups(id)
  const { data: firmContacts = [] } = useContacts(lead?.firm_id)
  const { data: suppressions = [] } = useSuppressions()
  const update = useUpdateLead()
  const del = useDeleteLead()
  const dnc = useDoNotContact()
  const [losing, setLosing] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [dncOpen, setDncOpen] = React.useState(false)
  const [dncReason, setDncReason] = React.useState('')
  const [followupOpen, setFollowupOpen] = React.useState(false)
  const [editingFollowup, setEditingFollowup] = React.useState<FollowupWithRefs | null>(null)
  const [contactOpen, setContactOpen] = React.useState(false)
  const [showDone, setShowDone] = React.useState(false)
  const { data: demos = [] } = useDemos(id)
  const [demoOpen, setDemoOpen] = React.useState(false)
  const [editingDemo, setEditingDemo] = React.useState<DemoBookingRow | null>(null)
  const [outreach, setOutreach] = React.useState<OutreachChannel | null>(null)
  const [callOpen, setCallOpen] = React.useState(false)
  const [draftPrefill, setDraftPrefill] = React.useState<{ title: string; email_subject: string; email_body: string } | null>(null)

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-96" /></div>
  if (isError) return <Card className="p-6 text-sm text-destructive">Could not load this lead: {errorMessage(error)}</Card>
  if (!lead) {
    return (
      <Card className="p-8 text-center">
        <p className="font-medium">Lead not found</p>
        <Button asChild variant="link"><Link to="/platform/growth/pipeline">Back to the pipeline</Link></Button>
      </Card>
    )
  }

  const contact = lead.contact
  const suppressed = isSuppressed(contact, suppressions)
  const pending = followups.filter((f) => f.status === 'pending')
  const done = followups.filter((f) => f.status !== 'pending')

  const patch = async (p: Parameters<typeof update.mutateAsync>[0]['patch'], msg: string) => {
    try {
      await update.mutateAsync({ id: lead.id, patch: p })
      toast.success(msg)
    } catch (err) {
      toast.error('Could not update', { description: errorMessage(err) })
    }
  }
  const changeStage = (s: GrowthStage) => (s === 'lost' ? setLosing(true) : patch({ stage: s }, `Moved to ${STAGE_META[s].label}`))
  const confirmLost = async (reason: GrowthLostReason, note: string) => {
    await patch({ stage: 'lost', lost_reason: reason, lost_note: note || null }, 'Marked lost')
    setLosing(false)
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/platform/growth/pipeline" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Pipeline
        </Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{lead.firm?.name}</h1>
              <StageBadge stage={lead.stage} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {[lead.firm?.city, lead.firm?.country && countryName(lead.firm.country)].filter(Boolean).join(', ') || 'Location not recorded'}
              {' · '}
              <Link to={`/platform/growth/firms/${lead.firm_id}`} className="underline-offset-2 hover:underline">Firm profile</Link>
              {' · '}in this stage {formatDistanceToNow(new Date(lead.stage_changed_at))}
              {lead.stage === 'lost' && lead.lost_reason && ` · ${LOST_REASON_LABEL[lead.lost_reason]}${lead.lost_note ? ` — ${lead.lost_note}` : ''}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={lead.stage} onValueChange={(v) => changeStage(v as GrowthStage)}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>{ALL_STAGES.map((s) => <SelectItem key={s} value={s}>{STAGE_META[s].label}</SelectItem>)}</SelectContent>
            </Select>
            <OwnerSelect className="w-44" value={lead.owner_id} people={people} onChange={(v) => patch({ owner_id: v }, 'Owner changed')} />
            {canAdmin && (
              <Button variant="ghost" size="icon" aria-label="Delete lead" onClick={() => setDeleting(true)}><Trash2 className="h-4 w-4" /></Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Follow-ups</CardTitle>
              <Button size="sm" variant="outline" disabled={suppressed} title={suppressed ? 'This contact asked not to be contacted' : undefined} onClick={() => { setEditingFollowup(null); setDraftPrefill(null); setFollowupOpen(true) }}>
                <Plus className="h-4 w-4" /> Schedule
              </Button>
            </CardHeader>
            <CardContent>
              {pending.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarClock className="h-4 w-4" /> Nothing scheduled.{lead.stage !== 'customer' && lead.stage !== 'lost' && lead.stage !== 'disqualified' && ' Every open lead should have a next step.'}</p>
              ) : (
                <ul className="divide-y">{pending.map((f) => <FollowupRow key={f.id} f={f} onEdit={() => { setEditingFollowup(f); setDraftPrefill(null); setFollowupOpen(true) }} />)}</ul>
              )}
              {done.length > 0 && (
                <button type="button" className="mt-2 text-xs text-muted-foreground hover:underline" onClick={() => setShowDone(!showDone)}>
                  {showDone ? 'Hide' : 'Show'} {done.length} completed
                </button>
              )}
              {showDone && <ul className="divide-y">{done.map((f) => <FollowupRow key={f.id} f={f} onEdit={() => { setEditingFollowup(f); setDraftPrefill(null); setFollowupOpen(true) }} />)}</ul>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Activity</CardTitle></CardHeader>
            <CardContent className="space-y-5">
              <ActivityComposer leadId={lead.id} firmId={lead.firm_id} contactId={lead.primary_contact_id} />
              <ActivityTimeline activities={activities.data ?? []} loading={activities.isLoading} people={people} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {!suppressed && (
            <LeadAssistantCard
              leadId={lead.id}
              onUseAsEmail={(r) => {
                setEditingFollowup(null)
                setDraftPrefill({ title: r.subject ? `Email: ${r.subject}` : 'Send the drafted email', email_subject: r.subject ?? '', email_body: r.text })
                setFollowupOpen(true)
              }}
            />
          )}
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Main contact</CardTitle>
              {contact && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Edit contact" onClick={() => setContactOpen(true)}><Pencil className="h-4 w-4" /></Button>}
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {contact ? (
                <>
                  <div>
                    <p className="font-medium">{contact.full_name}</p>
                    <p className="text-muted-foreground">{contact.job_title ?? 'Role not recorded'}{contact.is_decision_maker && ' · decision-maker'}</p>
                  </div>
                  {suppressed && (
                    <p className="flex items-center gap-1.5 rounded-md bg-destructive/10 p-2 text-xs font-medium text-destructive"><ShieldAlert className="h-4 w-4" /> Do not contact</p>
                  )}
                  {(contact.email || contact.phone) && <ul className="space-y-1.5">
                    {contact.email && <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-muted-foreground" /><span className="truncate">{contact.email}</span>{contact.email_verified && <Badge variant="success">verified</Badge>}</li>}
                    {contact.phone && <li className="flex items-center gap-2"><Phone className="h-4 w-4 text-muted-foreground" /><a className="hover:text-primary hover:underline" href={telHref(contact.phone)}>{contact.phone}</a>{contact.phone_verified && <Badge variant="success">verified</Badge>}</li>}
                  </ul>}
                  {!suppressed && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setCallOpen(true)}><Phone className="h-4 w-4" /> Log call</Button>
                      <Button size="sm" variant="outline" onClick={() => setOutreach('whatsapp')}><MessageCircle className="h-4 w-4" /> WhatsApp</Button>
                      <Button size="sm" variant="outline" onClick={() => setOutreach('linkedin')}><Linkedin className="h-4 w-4" /> LinkedIn</Button>
                    </div>
                  )}
                  {!suppressed && (
                    <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => { setDncReason(''); setDncOpen(true) }}>
                      <Ban className="h-4 w-4" /> Do not contact
                    </Button>
                  )}
                </>
              ) : (
                <p className="text-muted-foreground">No main contact yet.</p>
              )}
              {firmContacts.length > 0 && (
                <Field label="Change main contact">
                  <Select value={lead.primary_contact_id ?? NONE} onValueChange={(v) => patch({ primary_contact_id: v === NONE ? null : v }, 'Main contact changed')}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>None</SelectItem>
                      {firmContacts.map((c) => <SelectItem key={c.id} value={c.id}>{c.full_name}{c.job_title ? ` · ${c.job_title}` : ''}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              {!contact && (
                <Button size="sm" variant="outline" onClick={() => setContactOpen(true)}>
                  <Plus className="h-4 w-4" /> Add contact
                </Button>
              )}
              {contact?.email && (
                <p className="text-xs text-muted-foreground">Emails are drafted and sent by a person — nothing goes out from here automatically.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Lead score</CardTitle></CardHeader>
            <CardContent><ScoreBreakdown score={lead.score} breakdown={lead.score_breakdown} /></CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Demos</CardTitle>
              <Button size="sm" variant="outline" onClick={() => { setEditingDemo(null); setDemoOpen(true) }}><Plus className="h-4 w-4" /> Add</Button>
            </CardHeader>
            <CardContent>
              {demos.length === 0 ? (
                <p className="text-sm text-muted-foreground">No demo yet.</p>
              ) : (
                <ul className="divide-y">
                  {demos.map((d) => (
                    <li key={d.id}>
                      <button type="button" className="flex w-full items-center justify-between gap-2 py-2 text-left text-sm" onClick={() => { setEditingDemo(d); setDemoOpen(true) }}>
                        <span>{d.scheduled_at ? format(new Date(d.scheduled_at), 'EEE d MMM, HH:mm') : d.preferred_time ? `Prefers: ${d.preferred_time}` : 'Time not set'}</span>
                        <Badge variant={DEMO_STATUS[d.status].variant}>{DEMO_STATUS[d.status].label}</Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <LeadTasksCard leadId={lead.id} />

          <LeadSequenceCard leadId={lead.id} closed={lead.stage === 'customer' || lead.stage === 'lost' || lead.stage === 'disqualified' || suppressed} />

          <SignupLinkCard leadId={lead.id} organizationId={lead.organization_id} />
          <QualificationCard leadId={lead.id} />
        </div>
      </div>

      {outreach && (
        <OutreachDialog
          open
          onOpenChange={(o) => !o && setOutreach(null)}
          channel={outreach}
          leadId={lead.id}
          firmId={lead.firm_id}
          firmName={lead.firm?.name}
          savedWhatsapp={lead.whatsapp ?? null}
          contact={contact ? { id: contact.id, full_name: contact.full_name, phone: contact.phone, linkedin_url: contact.linkedin_url } : null}
        />
      )}
      <LogCallDialog open={callOpen} onOpenChange={setCallOpen} leadId={lead.id} firmName={lead.firm?.name ?? 'this firm'} phone={contact?.phone ?? lead.firm?.public_phone ?? null} whatsapp={lead.whatsapp ?? null} />
      <DemoDialog open={demoOpen} onOpenChange={setDemoOpen} demo={editingDemo} leadId={lead.id} />
      <LostReasonDialog open={losing} onOpenChange={setLosing} onConfirm={confirmLost} loading={update.isPending} />
      <FollowupFormDialog open={followupOpen} onOpenChange={setFollowupOpen} leadId={lead.id} contactId={lead.primary_contact_id} followup={editingFollowup} defaultEmail={contact?.email ?? lead.firm?.public_email ?? null} prefill={editingFollowup ? null : draftPrefill} />
      <ContactFormDialog
        open={contactOpen}
        onOpenChange={setContactOpen}
        contact={contact ? firmContacts.find((c) => c.id === contact.id) ?? null : null}
        firmId={lead.firm_id}
        onSaved={(cid) => { if (!lead.primary_contact_id) void patch({ primary_contact_id: cid }, 'Main contact set') }}
      />
      <ConfirmDialog
        open={dncOpen}
        onOpenChange={setDncOpen}
        title={`Stop contacting ${contact?.full_name ?? 'this person'}?`}
        description="Their email and phone go on the suppression list, pending follow-ups are cancelled, and future imports cannot make them contactable again. Only an administrator can lift this."
        confirmLabel="Do not contact"
        destructive
        loading={dnc.isPending}
        onConfirm={async () => {
          if (!contact) return
          try {
            await dnc.mutateAsync({ contactId: contact.id, reason: dncReason })
            setDncOpen(false)
            toast.success('Marked do not contact')
          } catch (err) {
            toast.error('Could not update', { description: errorMessage(err) })
          }
        }}
      >
        <Field label="Reason (optional)"><Input value={dncReason} onChange={(e) => setDncReason(e.target.value)} placeholder="e.g. Replied asking to be removed" /></Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this lead?"
        description="The lead, its follow-ups and its history are removed. The firm and contacts stay. Usually it is better to mark it Lost or Disqualified."
        confirmLabel="Delete lead"
        destructive
        loading={del.isPending}
        onConfirm={async () => {
          try {
            await del.mutateAsync(lead.id)
            toast.success('Lead deleted')
            navigate('/platform/growth/pipeline')
          } catch (err) {
            toast.error('Could not delete', { description: errorMessage(err) })
          }
        }}
      />
    </div>
  )
}
