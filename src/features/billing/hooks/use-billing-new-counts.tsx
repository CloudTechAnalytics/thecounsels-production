import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import { CountPill, useUnreadNotificationItems } from '@/features/notifications/components/section-badges'
import { supabase } from '@/shared/lib/supabase'

/**
 * "New since you last looked" on Billing (0261): invoices, payments, trust,
 * expenses and time entries a colleague added since you last opened that
 * tab. Live updates (0260) refetch it, so the number appears without a
 * refresh. Opening the tab clears it.
 */
export type BillingTab = 'invoices' | 'payments' | 'trust' | 'expenses' | 'time'

const keyFor = (orgId: string | null) => ['firm-nav-counts', orgId ?? 'none'] as const

export function useFirmNavCounts() {
  const { activeOrgId, supportOrgId } = useAuth()
  return useQuery({
    queryKey: keyFor(activeOrgId),
    // Staff in a support session aren't part of the firm's own workflow.
    enabled: Boolean(activeOrgId) && !supportOrgId,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('firm_nav_counts', { p_org: activeOrgId! })
      if (error) throw error
      return (data ?? {}) as Record<string, number>
    },
  })
}

/** The Billing tabs this person can open (mirrors the Billing page). */
export function useVisibleBillingTabs(): BillingTab[] {
  const { has } = usePermissions()
  const canInvoice = has('invoices.manage')
  const canTrust = has('trust.manage') || has('reports.financial')
  return [
    ...(canInvoice ? (['invoices', 'payments'] as BillingTab[]) : []),
    ...(canTrust ? (['trust'] as BillingTab[]) : []),
    'expenses',
    'time',
  ]
}

export function useBillingTabCount(tab: BillingTab): number {
  const { data } = useFirmNavCounts()
  return data?.[`billing.${tab}`] ?? 0
}

/** Marks a Billing tab as seen when you open it and again when you leave. */
export function useMarkBillingTabSeen(tab: string) {
  const { activeOrgId, supportOrgId } = useAuth()
  const qc = useQueryClient()
  React.useEffect(() => {
    if (!activeOrgId || supportOrgId || tab === 'overview') return
    const key = `billing.${tab}`
    const mark = () => {
      qc.setQueryData<Record<string, number>>(keyFor(activeOrgId), (old) => {
        if (!old?.[key]) return old
        const next = { ...old }
        delete next[key]
        return next
      })
      // .then() is what actually sends the request (Supabase requests are lazy).
      void supabase.rpc('firm_nav_mark_seen', { p_org: activeOrgId, p_key: key }).then(() => undefined)
    }
    mark()
    return mark
  }, [activeOrgId, supportOrgId, tab, qc])
}

/** Sidebar badge for Billing: new entries on the tabs you can open, or
 * unread billing notifications — whichever is larger (never added twice). */
export function BillingNavBadge() {
  const { data } = useFirmNavCounts()
  const tabs = useVisibleBillingTabs()
  const { data: unread = [] } = useUnreadNotificationItems()
  const entries = tabs.reduce((sum, t) => sum + (data?.[`billing.${t}`] ?? 0), 0)
  const notices = unread.filter((n) => n.section === '/billing' || n.section?.startsWith('/billing/')).length
  return <CountPill count={Math.max(entries, notices)} />
}
