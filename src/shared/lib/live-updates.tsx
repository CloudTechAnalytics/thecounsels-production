import * as React from 'react'
import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/context/auth-provider'
import { supabase } from '@/shared/lib/supabase'

/**
 * Live updates (0260). The database sends a tiny private broadcast —
 * { table, op }, never row data — to `org:<firm id>` whenever that firm's data
 * changes, and to `platform` for console tables. When one arrives we refetch
 * what is on screen (and mark everything else stale), so nobody has to
 * refresh to see a colleague's change, a granted access request, a new
 * payment, etc.
 *
 * Kept cheap: bursts are merged and screens refetch at most once every
 * THROTTLE_MS; a hidden tab waits until it is looked at again.
 */
const THROTTLE_MS = 2500

/** Queries that must never refetch on their own. */
const SKIP_ROOTS = new Set(['global-search', 'matter-ai-chat', 'billing-callback-subscription', 'workspace-by-slug'])
const skip = (key: QueryKey) =>
  SKIP_ROOTS.has(String(key[0])) || (key[0] === 'platform' && key[1] === 'health')

export type LiveChange = { topic: string; table: string; op: string }
const listeners = new Set<(c: LiveChange) => void>()

/** For code that needs more than a refetch (e.g. entering a firm once access is granted). */
export function onLiveChange(listener: (c: LiveChange) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function useLiveChannel(topic: string | null) {
  const qc = useQueryClient()

  React.useEffect(() => {
    if (!topic) return
    let pending = false
    let timer: ReturnType<typeof setTimeout> | null = null
    let lastFlush = 0
    let wasDown = false

    const flush = () => {
      timer = null
      if (document.hidden) return // picked up by the visibility listener
      pending = false
      lastFlush = Date.now()
      void qc.invalidateQueries({ predicate: (q) => !skip(q.queryKey) })
    }
    const schedule = () => {
      pending = true
      if (timer || document.hidden) return
      timer = setTimeout(flush, Math.max(300, lastFlush + THROTTLE_MS - Date.now()))
    }
    const onVisible = () => {
      if (!document.hidden && pending) schedule()
    }

    const channel = supabase
      .channel(topic, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, ({ payload }) => {
        const change = { topic, table: String(payload?.table ?? ''), op: String(payload?.op ?? '') }
        listeners.forEach((l) => l(change))
        schedule()
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // Back after a dropped connection: we may have missed changes.
          if (wasDown) schedule()
          wasDown = false
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          wasDown = true
        }
      })

    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      if (timer) clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [topic, qc])
}

/** Mounted once for the whole app (providers.tsx). */
export function LiveUpdates() {
  const { status, activeOrgId, profile } = useAuth()
  const signedIn = status === 'authenticated'
  useLiveChannel(signedIn && activeOrgId ? `org:${activeOrgId}` : null)
  useLiveChannel(signedIn && profile?.is_platform_admin ? 'platform' : null)
  return null
}
