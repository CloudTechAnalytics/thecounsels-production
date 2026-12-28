import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/context/auth-provider'
import { supabase } from '@/shared/lib/supabase'

/**
 * "New since you last looked" numbers on the Platform sidebar (0250).
 * Someone else adds a firm, a lead, a payment… and the page's sidebar item
 * shows how many. Opening the page clears it.
 */
const KEY = ['platform', 'nav-counts'] as const

export function usePlatformNavCounts() {
  const { isPlatformAdmin } = useAuth()
  return useQuery({
    queryKey: KEY,
    enabled: isPlatformAdmin,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('platform_nav_counts')
      if (error) throw error
      return (data ?? {}) as Record<string, number>
    },
  })
}

/** Small number pill, same look as the other sidebar badges. */
export function NavNewBadge({ navKey }: { navKey: string }) {
  const { data } = usePlatformNavCounts()
  const count = data?.[navKey] ?? 0
  if (!count) return null
  return (
    <span
      className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground"
      title={`${count} new since you last looked`}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

/** Marks the page you are on as seen, when you open it and again when you leave. */
export function useMarkPlatformNavSeen(items: { to: string; newKey?: string }[]) {
  const { pathname } = useLocation()
  const qc = useQueryClient()
  const key = React.useMemo(() => {
    let best: { to: string; newKey?: string } | undefined
    for (const i of items) {
      if (!i.newKey) continue
      if ((pathname === i.to || pathname.startsWith(`${i.to}/`)) && (!best || i.to.length > best.to.length)) best = i
    }
    return best?.newKey
  }, [items, pathname])

  React.useEffect(() => {
    if (!key) return
    const mark = () => {
      qc.setQueryData<Record<string, number>>(KEY, (old) => {
        if (!old?.[key]) return old
        const next = { ...old }
        delete next[key]
        return next
      })
      // Supabase requests are lazy: nothing is sent until .then() is called.
      // Without it the page was never marked seen, so numbers came back on refresh.
      void supabase.rpc('platform_nav_mark_seen', { p_key: key }).then(() => undefined)
    }
    mark()
    return mark
  }, [key, qc])
}
