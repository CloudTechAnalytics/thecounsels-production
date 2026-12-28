import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { LifeBuoy, LogOut } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { platformService } from '@/features/platform/services/platform.service'
import { supabase } from '@/shared/lib/supabase'
import { toast } from '@/shared/components/ui/sonner'
import { Button } from '@/shared/components/ui/button'

/** Persistent banner shown while a platform admin is inside a firm via
 * Support Mode. Counts down to the session's real end (the length the firm
 * granted, or 1 hour for emergency access), and leaves the workspace as soon
 * as the firm ends the session early — the database has already cut access
 * by then (0255); this just stops showing empty pages. */
export function SupportModeBanner() {
  const { supportOrgId, activeMembership, exitSupport } = useAuth()
  const navigate = useNavigate()
  const [remaining, setRemaining] = React.useState<number>(0)
  const [ending, setEnding] = React.useState(false)

  const end = React.useCallback(async () => {
    if (ending) return
    setEnding(true)
    const sessionId = sessionStorage.getItem('counsel.support_session')
    try {
      if (sessionId) await platformService.endSupportSession(sessionId)
    } catch {
      /* best effort */
    }
    await exitSupport()
    navigate('/platform', { replace: true })
  }, [ending, exitSupport, navigate])

  React.useEffect(() => {
    if (!supportOrgId) return
    const expiresAt = sessionStorage.getItem('counsel.support_expires')
    const expiry = expiresAt ? new Date(expiresAt).getTime() : Date.now() + 30 * 60 * 1000
    const tick = () => {
      const secs = Math.max(0, Math.round((expiry - Date.now()) / 1000))
      setRemaining(secs)
      if (secs <= 0) void end()
    }
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [supportOrgId, end])

  // Has the firm ended it early? Check every 20 seconds.
  React.useEffect(() => {
    if (!supportOrgId) return
    const sessionId = sessionStorage.getItem('counsel.support_session')
    if (!sessionId) return
    const check = async () => {
      const { data } = await supabase.from('support_sessions').select('status, ended_at, expires_at').eq('id', sessionId).maybeSingle()
      if (!data) return
      if (data.expires_at) sessionStorage.setItem('counsel.support_expires', data.expires_at)
      if (data.status !== 'active' || data.ended_at) {
        toast.message('The firm ended your access')
        void end()
      }
    }
    void check()
    const t = setInterval(check, 20000)
    return () => clearInterval(t)
  }, [supportOrgId, end])

  if (!supportOrgId) return null
  const hh = Math.floor(remaining / 3600)
  const mm = Math.floor((remaining % 3600) / 60)
  const ss = String(remaining % 60).padStart(2, '0')

  return (
    <div className="flex items-center gap-3 bg-destructive px-4 py-2 text-destructive-foreground sm:px-6">
      <LifeBuoy className="h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1 truncate text-sm font-medium">
        Support Mode · {activeMembership?.organization.name ?? 'Firm workspace'}
        <span className="ml-2 hidden font-normal opacity-90 sm:inline">
          The firm let you in and can end this at any time. All activity is audited.
        </span>
      </p>
      <span className="shrink-0 font-mono text-sm tabular-nums">{hh > 0 ? `${hh}:${String(mm).padStart(2, '0')}` : mm}:{ss}</span>
      <Button
        size="sm"
        variant="secondary"
        className="shrink-0"
        loading={ending}
        onClick={end}
      >
        <LogOut className="h-4 w-4" /> Exit
      </Button>
    </div>
  )
}
