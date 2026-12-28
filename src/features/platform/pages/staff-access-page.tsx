import * as React from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { format } from 'date-fns'
import { ArrowLeft, Crown, Hourglass, LifeBuoy, LogIn, ShieldAlert, ShieldCheck, ShieldOff, X } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePlatformOrganizations } from '@/features/platform/hooks/use-platform'
import { usePlatformAccess } from '@/features/platform/hooks/use-platform-access'
import { platformService } from '@/features/platform/services/platform.service'
import { trackPendingSupportRequest } from '@/features/platform/components/support-access-waiting-banner'
import { useEndSupportSession, useOpenSupportSessions, useOrgSupportSessions, useStaffAccessApprovers } from '@/features/support/hooks/use-support'
import { isLiveSession, sessionLengthLabel, type SupportSessionRow } from '@/features/support/types'
import { PageHeader } from '@/shared/components/page-header'
import { Card } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'

const when = (iso: string | null) => (iso ? format(new Date(iso), 'd MMM yyyy, h:mm a') : '—')

function statusOf(s: SupportSessionRow): { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' | 'warning' } {
  if (s.status === 'pending') return { label: 'Waiting', variant: 'warning' }
  if (s.status === 'denied') return { label: 'Not granted', variant: 'outline' }
  if (isLiveSession(s)) return { label: 'Open', variant: 'destructive' }
  if (s.status === 'ended') return { label: 'Ended', variant: 'secondary' }
  return { label: 'Ran out', variant: 'secondary' }
}

/** Platform Console → a firm → Staff access (0255). Staff see none of a
 * firm's data until the firm grants a session (30 min / 2 h / 1 day), or —
 * for a real emergency — an owner/admin opens 1 hour with a written reason,
 * which the firm is told about at once. Every request is kept. */
export function StaffAccessPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { userId, startSupport } = useAuth()
  const { full } = usePlatformAccess()
  const { data: orgs = [], isLoading: orgsLoading } = usePlatformOrganizations()
  const org = orgs.find((o) => o.id === id)
  const { data: history = [], isLoading } = useOrgSupportSessions(id)
  useOpenSupportSessions(id ?? null) // realtime: a grant shows up here at once
  const end = useEndSupportSession()
  const { data: approvers = [] } = useStaffAccessApprovers(id)

  const [reason, setReason] = React.useState('')
  const [emReason, setEmReason] = React.useState('')
  const [emConfirm, setEmConfirm] = React.useState(false)
  const [sending, setSending] = React.useState<'request' | 'emergency' | null>(null)

  const mine = history.filter((s) => s.admin_id === userId)
  const myLive = mine.find(isLiveSession)
  const myPending = mine.find((s) => s.status === 'pending')

  const enter = async (s: { id: string; organization_id: string; expires_at: string }) => {
    sessionStorage.setItem('counsel.support_session', s.id)
    sessionStorage.setItem('counsel.support_expires', s.expires_at)
    await startSupport(s.organization_id)
    navigate('/', { replace: true })
  }

  const request = async () => {
    if (!org) return
    if (reason.trim().length < 5) return toast.error('Say why you need access — the firm reads this')
    setSending('request')
    try {
      const s = await platformService.requestSupportSession(org.id, reason.trim())
      trackPendingSupportRequest(s.id, org.name)
      toast.success('Access requested', { description: `${org.name}'s owners and admins have been notified and emailed.` })
      setReason('')
    } catch (err) {
      toast.error('Could not request access', { description: errorMessage(err) })
    } finally {
      setSending(null)
    }
  }

  const emergency = async () => {
    if (!org) return
    if (emReason.trim().length < 20) return toast.error('Explain the emergency in at least 20 characters')
    if (!emConfirm) return toast.error('Tick the box to confirm')
    setSending('emergency')
    try {
      const s = await platformService.emergencySupportSession(org.id, emReason.trim())
      toast.success('Emergency access open for 1 hour', { description: `${org.name} has been told.` })
      await enter(s)
    } catch (err) {
      toast.error('Could not open emergency access', { description: errorMessage(err) })
    } finally {
      setSending(null)
    }
  }

  if (orgsLoading) return <Skeleton className="h-64 w-full" />
  if (!org) {
    return (
      <div>
        <PageHeader title="Firm not found" />
        <Button variant="outline" onClick={() => navigate('/platform/organizations')}><ArrowLeft /> Back to organizations</Button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl">
      <button
        type="button"
        onClick={() => navigate('/platform/organizations')}
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Organizations
      </button>
      <PageHeader
        title={`Staff access · ${org.name}`}
        description="You can't see this firm's matters, clients, documents, HR or finance records unless the firm lets you in."
      />

      <div className="space-y-6">
        {myLive ? (
          <Card className={myLive.emergency ? 'space-y-3 border-destructive p-5' : 'space-y-3 border-primary p-5'}>
            <div className="flex items-start gap-3">
              {myLive.emergency ? <ShieldAlert className="mt-0.5 h-5 w-5 text-destructive" /> : <LifeBuoy className="mt-0.5 h-5 w-5 text-primary" />}
              <div>
                <p className="font-medium">You have access until {format(new Date(myLive.expires_at), 'h:mm a, d MMM')}</p>
                <p className="text-sm text-muted-foreground">
                  {myLive.emergency ? 'Emergency access' : `Granted for ${sessionLengthLabel(myLive.duration_minutes)}`}
                  {myLive.reason ? ` · "${myLive.reason}"` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button
                variant="outline"
                loading={end.isPending}
                onClick={async () => {
                  try {
                    await end.mutateAsync(myLive.id)
                    toast.success('Session ended')
                  } catch (err) {
                    toast.error('Could not end the session', { description: errorMessage(err) })
                  }
                }}
              >
                <X className="h-4 w-4" /> End session
              </Button>
              <Button onClick={() => enter(myLive)}><LogIn className="h-4 w-4" /> Open workspace</Button>
            </div>
          </Card>
        ) : myPending ? (
          <Card className="space-y-3 border-warning p-5">
            <div className="flex items-start gap-3">
              <Hourglass className="mt-0.5 h-5 w-5 animate-pulse text-warning" />
              <div>
                <p className="font-medium">Waiting for {org.name} to answer</p>
                <p className="text-sm text-muted-foreground">Asked {when(myPending.created_at)} · "{myPending.reason}"</p>
              </div>
            </div>
            <div className="flex sm:justify-end">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                loading={end.isPending}
                onClick={async () => {
                  try {
                    await end.mutateAsync(myPending.id)
                    toast.success('Request withdrawn')
                  } catch (err) {
                    toast.error('Could not withdraw', { description: errorMessage(err) })
                  }
                }}
              >
                <X className="h-4 w-4" /> Withdraw request
              </Button>
            </div>
          </Card>
        ) : full ? (
          <>
            <Card className="space-y-4 p-5">
              <div>
                <h2 className="font-semibold">Ask the firm for access</h2>
                <p className="text-sm text-muted-foreground">
                  The people below are notified and emailed, and one yes from any of them is enough. They choose 30 minutes,
                  2 hours or 1 day, and can end it at any time. You'll be taken in as soon as they grant it.
                </p>
              </div>
              {approvers.length === 0 ? (
                <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
                  No one at {org.name} can approve right now (no active owner, Managing Partner, IT Administrator or Firm
                  Administrator). Message the firm first.
                </p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {approvers.map((a) => (
                    <li key={a.user_id} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs">
                      {a.is_owner ? <Crown className="h-3.5 w-3.5 text-primary" /> : <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />}
                      <span className="font-medium">{a.full_name ?? a.email}</span>
                      <span className="text-muted-foreground">· {a.is_owner ? 'Owner' : a.role_name}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="reason">Why do you need to look?</Label>
                <Textarea
                  id="reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Checking why invoice INV-0042 shows the wrong total (ticket #123)"
                />
              </div>
              <div className="flex sm:justify-end">
                <Button className="w-full sm:w-auto" loading={sending === 'request'} onClick={request}>Request access</Button>
              </div>
            </Card>

            {org.allow_emergency_access === false ? (
              <Card className="flex items-start gap-3 p-5">
                <ShieldOff className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                <div>
                  <h2 className="font-semibold">Emergency access is turned off</h2>
                  <p className="text-sm text-muted-foreground">
                    {org.name} has chosen not to allow emergency access. Ask for access above and wait for one of them to say yes.
                  </p>
                </div>
              </Card>
            ) : (
              <Card className="space-y-4 border-destructive/50 p-5">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                  <div>
                    <h2 className="font-semibold">Emergency access</h2>
                    <p className="text-sm text-muted-foreground">
                      Only for a real emergency, such as a fault that stops the firm working or a security incident, when you can't
                      wait for an answer. It opens for 1 hour. The firm's owners and admins are emailed at once with your reason,
                      see a red banner, and can end it. It stays in their history for good.
                    </p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="em-reason">What is the emergency?</Label>
                  <Textarea
                    id="em-reason"
                    rows={3}
                    value={emReason}
                    onChange={(e) => setEmReason(e.target.value)}
                    placeholder="At least 20 characters. The firm will read this."
                  />
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-0.5" checked={emConfirm} onChange={(e) => setEmConfirm(e.target.checked)} />
                  I understand {org.name} is told straight away and this is recorded permanently.
                </label>
                <div className="flex sm:justify-end">
                  <Button
                    variant="destructive"
                    className="w-full sm:w-auto"
                    disabled={emReason.trim().length < 20 || !emConfirm}
                    loading={sending === 'emergency'}
                    onClick={emergency}
                  >
                    Open emergency access for 1 hour
                  </Button>
                </div>
              </Card>
            )}
          </>
        ) : (
          <Card className="p-5 text-sm text-muted-foreground">
            Only platform owners and admins can ask a firm for access.
          </Card>
        )}

        <section className="space-y-3">
          <h2 className="text-sm font-semibold">History with this firm</h2>
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : history.length === 0 ? (
            <Card className="p-6 text-center text-sm text-muted-foreground">No requests yet.</Card>
          ) : (
            <Card className="divide-y divide-border">
              {history.map((s) => {
                const st = statusOf(s)
                return (
                  <div key={s.id} className="flex flex-col gap-1.5 p-4 sm:flex-row sm:items-start sm:gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-medium">
                        {s.admin?.full_name ?? s.admin?.email ?? 'Former staff'}
                        {s.emergency && <Badge variant="destructive" className="ml-2 align-middle">Emergency</Badge>}
                      </p>
                      {s.reason && <p className="text-sm text-muted-foreground">"{s.reason}"</p>}
                      <p className="text-xs text-muted-foreground">
                        Asked {when(s.created_at)}
                        {s.granted_at && !s.emergency && <> · granted by {s.granter?.full_name ?? s.granter?.email ?? 'the firm'} for {sessionLengthLabel(s.duration_minutes)}</>}
                      </p>
                    </div>
                    <Badge variant={st.variant} className="self-start">{st.label}</Badge>
                  </div>
                )
              })}
            </Card>
          )}
        </section>
      </div>
    </div>
  )
}
