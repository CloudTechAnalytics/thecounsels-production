import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { format } from 'date-fns'
import { LifeBuoy, ShieldAlert, X, ArrowRight } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { useDenySupportSession, useEndSupportSession, useOpenSupportSessions } from '@/features/support/hooks/use-support'
import { isLiveSession } from '@/features/support/types'
import { Button } from '@/shared/components/ui/button'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'

/** Firm side of staff access (0133 + 0255), shown to the firm's owners and
 * admins (RLS only returns sessions to them). Two states, hard to miss:
 *   - a request waiting → Deny, or Review (Firm Settings → Staff access,
 *     where the length is chosen);
 *   - a session open (granted or emergency) → who, why, until when, End now.
 * The RPCs re-check everything server-side; this banner is not the boundary. */
export function SupportAccessRequestBanner() {
  const { activeOrgId } = useAuth()
  const navigate = useNavigate()
  const { data: open = [] } = useOpenSupportSessions(activeOrgId)
  const deny = useDenySupportSession()
  const end = useEndSupportSession()
  const [, setTick] = React.useState(0)

  // Re-render every 30s so a session that runs out disappears on its own.
  React.useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000)
    return () => clearInterval(t)
  }, [])

  const live = open.filter(isLiveSession)
  const pending = open.filter((s) => s.status === 'pending')
  const nameOf = (s: (typeof open)[number]) => s.admin?.full_name ?? s.admin?.email ?? 'The Counsel support'

  if (live.length === 0 && pending.length === 0) return null

  return (
    <>
      {live.map((s) => (
        <div
          key={s.id}
          className={
            s.emergency
              ? 'flex flex-wrap items-center gap-3 bg-destructive px-4 py-2 text-destructive-foreground sm:px-6'
              : 'flex flex-wrap items-center gap-3 bg-primary px-4 py-2 text-primary-foreground sm:px-6'
          }
        >
          {s.emergency ? <ShieldAlert className="h-4 w-4 shrink-0" /> : <LifeBuoy className="h-4 w-4 shrink-0" />}
          <p className="min-w-0 flex-1 text-sm font-medium">
            {s.emergency ? 'Emergency access: ' : ''}
            {nameOf(s)} can see your workspace until {format(new Date(s.expires_at), 'h:mm a')}
            {s.reason ? <span className="font-normal opacity-90"> · "{s.reason}"</span> : null}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => navigate('/administration?tab=access')}>
              Details
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={end.isPending}
              onClick={async () => {
                try {
                  await end.mutateAsync(s.id)
                  toast.success('Access ended', { description: 'Staff can no longer see your workspace.' })
                } catch (err) {
                  toast.error('Could not end access', { description: errorMessage(err) })
                }
              }}
            >
              <X className="h-4 w-4" /> End now
            </Button>
          </div>
        </div>
      ))}

      {pending.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 bg-warning px-4 py-2 text-warning-foreground sm:px-6">
          <LifeBuoy className="h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1 text-sm font-medium">
            {nameOf(pending[0])} is asking to see your workspace for support
            {pending[0].reason ? `: "${pending[0].reason}"` : ''}.
            {pending.length > 1 && <span className="font-normal opacity-90"> (+{pending.length - 1} more waiting)</span>}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              loading={deny.isPending}
              onClick={async () => {
                try {
                  await deny.mutateAsync(pending[0].id)
                  toast.success('Request declined')
                } catch (err) {
                  toast.error('Could not decline', { description: errorMessage(err) })
                }
              }}
            >
              <X className="h-4 w-4" /> Decline
            </Button>
            <Button size="sm" onClick={() => navigate('/administration?tab=access')}>
              Review <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
