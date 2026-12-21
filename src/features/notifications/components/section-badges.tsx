import * as React from 'react'
import { useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/context/auth-provider'
import { resolveNotificationHref } from '@/features/notifications/types'
import { supabase } from '@/shared/lib/supabase'
import { cn } from '@/shared/lib/utils'
import type { NotificationRow } from '@/shared/types/database.types'

/**
 * "New since you last looked" counts on the menu items: an unread
 * notification counts against the section it belongs to (a new client →
 * Clients, a fund request → Fund Requests…) until the person opens that
 * section, which marks those notifications read.
 */

type Item = Pick<NotificationRow, 'id' | 'category' | 'action' | 'entity_type' | 'entity_id'>

/** The menu path a notification belongs under, or null when another badge
 * already covers it (messages, The Counsel's own messages). */
export function notificationSection(n: Item): string | null {
  switch (n.category) {
    case 'messaging':
    case 'support':
      return null
    case 'matters':
    case 'notes':
      return '/matters'
    case 'clients': return '/clients'
    case 'hearings': return '/hearings'
    case 'tasks': return '/tasks'
    case 'documents': return '/documents'
    case 'appointments': return '/appointments'
  }
  if (n.entity_type === 'subscription' || n.entity_type === 'data_export_request') return '/administration'
  if (n.category === 'billing') return '/billing'
  if (n.category === 'hr') {
    // /hr/funds/123 → /hr/funds — the menu item, not the record.
    const path = resolveNotificationHref(n).split('?')[0]
    return path.split('/').slice(0, 3).join('/') || '/hr'
  }
  return null
}

/** Items the HR & Finance entry already counts its own way (leave to review,
 * unread circulars, surveys, appraisals) — not counted twice. */
const HR_COUNTED_ELSEWHERE = /^(leave\.(requested|escalated|reminder)|hr\.(announcement|circular_sent|announcement_sent)|survey\.|appraisal)/

export function useUnreadNotificationItems() {
  const { activeOrgId, userId } = useAuth()
  return useQuery({
    queryKey: ['notifications', activeOrgId ?? 'none', 'unread-items'],
    enabled: Boolean(activeOrgId && userId),
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('notifications')
        .select('id, category, action, entity_type, entity_id')
        .eq('organization_id', activeOrgId!).eq('user_id', userId!)
        .eq('is_read', false).eq('is_archived', false)
        // Recent news only — not a backlog of months-old unread items.
        .gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
        .order('created_at', { ascending: false }).limit(500)
      if (error) throw error
      return ((data ?? []) as Item[]).map((n) => ({ ...n, section: notificationSection(n) }))
    },
  })
}

export function CountPill({ count, className }: { count: number; className?: string }) {
  if (!count) return null
  return (
    <span className={cn('ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground', className)}
      title={`${count} new`}>
      {count > 99 ? '99+' : count}
    </span>
  )
}

const cache = new Map<string, React.ComponentType>()
/** A badge component for a menu item: unread notifications under `prefix`. */
export function sectionBadge(prefix: string): React.ComponentType {
  let C = cache.get(prefix)
  if (!C) {
    C = function SectionBadge() {
      const { data = [] } = useUnreadNotificationItems()
      return <CountPill count={data.filter((n) => n.section === prefix || n.section?.startsWith(prefix + '/')).length} />
    }
    cache.set(prefix, C)
  }
  return C
}

/** HR & Finance notifications not already counted by the HR entry's own badge. */
export function useHrNotificationCount(): number {
  const { data = [] } = useUnreadNotificationItems()
  return data.filter((n) => n.section?.startsWith('/hr') && !HR_COUNTED_ELSEWHERE.test(n.action)).length
}

/** Mounted in the workspace layouts: opening a section marks its new
 * notifications read, so its count clears. */
export function useClearSectionOnVisit() {
  const { pathname } = useLocation()
  const { activeOrgId } = useAuth()
  const qc = useQueryClient()
  const { data } = useUnreadNotificationItems()
  const pending = React.useRef(new Set<string>())

  React.useEffect(() => {
    if (!data?.length || !activeOrgId) return
    const ids = data
      .filter((n) => n.section && (pathname === n.section || pathname.startsWith(n.section + '/')))
      .map((n) => n.id)
      .filter((id) => !pending.current.has(id))
    if (!ids.length) return
    ids.forEach((id) => pending.current.add(id))
    void supabase.from('notifications').update({ is_read: true, read_at: new Date().toISOString() }).in('id', ids)
      .then(() => qc.invalidateQueries({ queryKey: ['notifications', activeOrgId] }))
  }, [pathname, data, activeOrgId, qc])
}
