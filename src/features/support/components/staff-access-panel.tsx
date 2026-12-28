import * as React from 'react'
import { format, formatDistanceStrict } from 'date-fns'
import { Check, Crown, LifeBuoy, ShieldAlert, ShieldCheck, ShieldOff, UserCheck, X } from 'lucide-react'
import {
  useDenySupportSession,
  useEndSupportSession,
  useGrantSupportSession,
  useEmergencyAccessAllowed,
  useOrgSupportSessions,
  useSetEmergencyAccess,
  useStaffAccessApprovers,
} from '@/features/support/hooks/use-support'
import { SESSION_LENGTHS, isLiveSession, sessionLengthLabel, type SupportSessionRow } from '@/features/support/types'
import { Card } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { cn } from '@/shared/lib/utils'

const who = (s: SupportSessionRow) => s.admin?.full_name ?? s.admin?.email ?? 'The Counsel support'
const when = (iso: string | null) => (iso ? format(new Date(iso), 'd MMM yyyy, h:mm a') : '—')

/** How a past request or session finished, in plain words. */
function outcome(s: SupportSessionRow): { label: string; tone: 'default' | 'secondary' | 'outline' | 'destructive' } {
  if (s.status === 'pending') return { label: 'Waiting for you', tone: 'default' }
  if (s.status === 'denied') return { label: 'Not granted', tone: 'outline' }
  if (isLiveSession(s)) return { label: 'Open now', tone: 'destructive' }
  if (s.status === 'ended') return { label: 'Ended', tone: 'secondary' }
  return { label: 'Ran out', tone: 'secondary' }
}

/** Firm Settings → Staff access (0255, 0259). Firm owners and approvers decide who at The
 * Counsel can see their data and for how long, end any open session, and see
 * every request and session ever made — including emergency ones. */
export function StaffAccessPanel({ organizationId }: { organizationId: string }) {
  const { data: sessions = [], isLoading } = useOrgSupportSessions(organizationId)
  const grant = useGrantSupportSession()
  const deny = useDenySupportSession()
  const end = useEndSupportSession()
  const { data: approvers = [], isLoading: approversLoading } = useStaffAccessApprovers(organizationId)
  const { data: emergencyAllowed, isLoading: emergencyLoading } = useEmergencyAccessAllowed(organizationId)
  const setEmergency = useSetEmergencyAccess()
  const [lengths, setLengths] = React.useState<Record<string, number>>({})
  const [busy, setBusy] = React.useState<string | null>(null)

  const pending = sessions.filter((s) => s.status === 'pending')
  const live = sessions.filter(isLiveSession)
  const history = sessions.filter((s) => s.status !== 'pending' && !isLiveSession(s))

  const run = async (id: string, fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(id)
    try {
      await fn()
      toast.success(ok)
    } catch (err) {
      toast.error(fail, { description: errorMessage(err) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-6">
      <Card className="flex gap-3 p-4 sm:p-5">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="space-y-1.5 text-sm">
          <p className="font-medium">Staff at The Counsel can't see your firm's data unless you let them in.</p>
          <p className="text-muted-foreground">
            That covers your matters, clients, documents, HR and finance records. When support needs to look, they ask
            here and you choose how long: 30 minutes, 2 hours or 1 day. You can end it at any time.
          </p>
          <p className="text-muted-foreground">
            One yes from anyone listed under "Who can let staff in" is enough. Every request and session is kept below.
          </p>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="space-y-1 text-sm">
              <p className="font-medium">Who can let staff in</p>
              <p className="text-muted-foreground">
                Firm owners, and anyone whose role has "Approve staff access": Managing Partner, IT Administrator and Firm
                Administrator. They are the only people told about a request. To change who, change their role in Members.
              </p>
            </div>
          </div>
          {approversLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {approvers.map((a) => (
                <li key={a.user_id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  {a.is_owner ? <Crown className="h-4 w-4 shrink-0 text-primary" /> : <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1 truncate font-medium">{a.full_name ?? a.email}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{a.is_owner ? 'Owner' : a.role_name}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className={cn('space-y-3 p-4 sm:p-5', emergencyAllowed === false && 'border-primary')}>
          <div className="flex items-start gap-3">
            {emergencyAllowed === false ? <ShieldOff className="mt-0.5 h-5 w-5 shrink-0 text-primary" /> : <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />}
            <div className="space-y-1 text-sm">
              <p className="font-medium">Emergency access</p>
              <p className="text-muted-foreground">
                {emergencyAllowed === false
                  ? 'Turned off. The Counsel staff can only ask and wait for one of you to say yes, even if something stops your team working.'
                  : 'Allowed. In a real emergency, such as a fault that stops your team working, an owner or admin at The Counsel can open access for 1 hour with a written reason. Everyone listed is emailed at once and sees a red banner until it closes.'}
              </p>
            </div>
          </div>
          {emergencyLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:inline-grid sm:w-auto">
              {([true, false] as const).map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  disabled={setEmergency.isPending || emergencyAllowed === v}
                  onClick={() =>
                    setEmergency.mutate(
                      { organizationId, allowed: v },
                      {
                        onSuccess: () => toast.success(v ? 'Emergency access allowed' : 'Emergency access turned off'),
                        onError: (err) => toast.error('Could not change emergency access', { description: errorMessage(err) }),
                      },
                    )
                  }
                  className={cn(
                    'rounded-md border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-default',
                    emergencyAllowed === v ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted',
                  )}
                >
                  {v ? 'Allowed' : 'Turned off'}
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
      ) : (
        <>
          {pending.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Waiting for your answer</h3>
              {pending.map((s) => {
                const minutes = lengths[s.id] ?? 30
                return (
                  <Card key={s.id} className="space-y-4 border-warning p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <LifeBuoy className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                      <div className="min-w-0 space-y-1">
                        <p className="font-medium">{who(s)} is asking to see your workspace</p>
                        {s.reason && <p className="text-sm">"{s.reason}"</p>}
                        <p className="text-xs text-muted-foreground">Asked {when(s.created_at)}</p>
                      </div>
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-medium text-muted-foreground">Let them in for</p>
                      <div className="grid grid-cols-3 gap-2 sm:inline-grid sm:w-auto">
                        {SESSION_LENGTHS.map((l) => (
                          <button
                            key={l.minutes}
                            type="button"
                            onClick={() => setLengths((p) => ({ ...p, [s.id]: l.minutes }))}
                            className={cn(
                              'rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                              minutes === l.minutes ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted',
                            )}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                      <Button
                        variant="outline"
                        loading={busy === s.id && deny.isPending}
                        onClick={() => run(s.id, () => deny.mutateAsync(s.id), 'Request declined', 'Could not decline')}
                      >
                        <X className="h-4 w-4" /> Decline
                      </Button>
                      <Button
                        loading={busy === s.id && grant.isPending}
                        onClick={() =>
                          run(s.id, () => grant.mutateAsync({ id: s.id, minutes }),
                            `Access granted for ${sessionLengthLabel(minutes)}`, 'Could not grant access')
                        }
                      >
                        <Check className="h-4 w-4" /> Grant for {sessionLengthLabel(minutes)}
                      </Button>
                    </div>
                  </Card>
                )
              })}
            </section>
          )}

          {live.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Open now</h3>
              {live.map((s) => (
                <Card key={s.id} className={cn('space-y-3 p-4 sm:p-5', s.emergency ? 'border-destructive' : 'border-primary')}>
                  <div className="flex items-start gap-3">
                    {s.emergency ? <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" /> : <LifeBuoy className="mt-0.5 h-5 w-5 shrink-0 text-primary" />}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium">
                        {who(s)} can see your workspace until {format(new Date(s.expires_at), 'h:mm a, d MMM')}
                      </p>
                      {s.reason && <p className="text-sm">"{s.reason}"</p>}
                      <p className="text-xs text-muted-foreground">
                        {s.emergency
                          ? `Emergency access opened ${when(s.started_at)}`
                          : `Granted by ${s.granter?.full_name ?? s.granter?.email ?? 'your firm'} · ${when(s.granted_at)} · ${sessionLengthLabel(s.duration_minutes)}`}
                      </p>
                    </div>
                    {s.emergency && <Badge variant="destructive">Emergency</Badge>}
                  </div>
                  <div className="flex sm:justify-end">
                    <Button
                      variant="destructive"
                      className="w-full sm:w-auto"
                      loading={busy === s.id && end.isPending}
                      onClick={() => run(s.id, () => end.mutateAsync(s.id), 'Access ended', 'Could not end access')}
                    >
                      <X className="h-4 w-4" /> End now
                    </Button>
                  </div>
                </Card>
              ))}
            </section>
          )}

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">History</h3>
            {history.length === 0 ? (
              <Card className="p-6 text-center text-sm text-muted-foreground">
                No one at The Counsel has asked to see your workspace.
              </Card>
            ) : (
              <Card className="divide-y divide-border">
                {history.map((s) => {
                  const o = outcome(s)
                  const ranFor = s.granted_at
                    ? formatDistanceStrict(new Date(s.granted_at), new Date(Math.min(new Date(s.ended_at ?? s.expires_at).getTime(), Date.now())))
                    : null
                  return (
                    <div key={s.id} className="flex flex-col gap-1.5 p-4 sm:flex-row sm:items-start sm:gap-4">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-medium">
                          {who(s)}
                          {s.emergency && <Badge variant="destructive" className="ml-2 align-middle">Emergency</Badge>}
                        </p>
                        {s.reason && <p className="text-sm text-muted-foreground">"{s.reason}"</p>}
                        <p className="text-xs text-muted-foreground">
                          Asked {when(s.created_at)}
                          {s.granted_at && !s.emergency && <> · granted by {s.granter?.full_name ?? s.granter?.email ?? 'your firm'} for {sessionLengthLabel(s.duration_minutes)}</>}
                          {ranFor && <> · open for {ranFor}</>}
                        </p>
                      </div>
                      <Badge variant={o.tone} className="self-start">{o.label}</Badge>
                    </div>
                  )
                })}
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  )
}
