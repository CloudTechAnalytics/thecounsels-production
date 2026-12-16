import { useQuery } from '@tanstack/react-query'
import { fetchAllRows } from '@/shared/lib/fetch-all'
import { supabase } from '@/shared/lib/supabase'

export interface DashboardKpis {
  activeMatters: number
  openMatters: number
  mattersInCourt: number
  hearingsThisWeek: number
  activeClients: number
}

/** Firm-wide matter/hearing/client counts for the dashboard KPI tiles.
 * branchId is an optional client-side filter on top of whatever RLS
 * already authorizes ("All Branches" = branchId omitted = RLS alone
 * decides). Clients keep a single org-wide identity (never duplicated per
 * branch), but do carry the branch they were created under (migration
 * 0118) — filtered here the same way matters/hearings are. */
export function useDashboardKpis(organizationId: string | null, branchId?: string) {
  return useQuery({
    queryKey: ['dashboard', 'kpis', organizationId, branchId],
    enabled: Boolean(organizationId),
    queryFn: async (): Promise<DashboardKpis> => {
      // Rolling window: today 00:00 through the next 7 days.
      const weekStart = new Date()
      weekStart.setHours(0, 0, 0, 0)
      const weekEnd = new Date(weekStart)
      weekEnd.setDate(weekStart.getDate() + 7)

      let mattersQ = supabase.from('matters').select('status').eq('organization_id', organizationId!)
      let hearingsQ = supabase
        .from('hearings')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId!)
        // Only still-pending hearings count as "this week" — a 'held'
        // one already happened, even if its timestamp still falls
        // inside the rolling window.
        .in('status', ['scheduled', 'adjourned'])
        .gte('hearing_at', weekStart.toISOString())
        .lt('hearing_at', weekEnd.toISOString())
      let clientsQ = supabase
        .from('clients')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId!)
        .eq('status', 'active')
      if (branchId) {
        mattersQ = mattersQ.eq('branch_id', branchId)
        hearingsQ = hearingsQ.eq('branch_id', branchId)
        clientsQ = clientsQ.eq('branch_id', branchId)
      }

      const [matters, hearings, clients] = await Promise.all([
        // One query for all three matter-status KPIs; every page, so counts stay right past 1,000 matters.
        fetchAllRows(mattersQ),
        hearingsQ,
        clientsQ,
      ])
      if (matters.error) throw matters.error
      if (hearings.error) throw hearings.error
      if (clients.error) throw clients.error

      const statuses = (matters.data ?? []).map((m) => m.status)
      return {
        activeMatters: statuses.filter((s) => s === 'open' || s === 'pending' || s === 'in_court' || s === 'under_review').length,
        openMatters: statuses.filter((s) => s === 'open').length,
        mattersInCourt: statuses.filter((s) => s === 'in_court').length,
        hearingsThisWeek: hearings.count ?? 0,
        activeClients: clients.count ?? 0,
      }
    },
  })
}
