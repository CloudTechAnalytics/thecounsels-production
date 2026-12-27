import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/shared/lib/supabase'
import type { PriceList } from '@/shared/lib/price-list'

/** The price list this firm pays from (0253): 'africa' for a firm in Africa
 * outside Nigeria, otherwise 'standard'. The database decides, from the
 * firm's billing country. */
export function useFirmPriceList(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['billing', 'price-list', organizationId],
    enabled: Boolean(organizationId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PriceList> => {
      const { data, error } = await supabase.rpc('price_list_for_org', { p_org: organizationId! })
      if (error) throw error
      return data === 'africa' ? 'africa' : 'standard'
    },
  })
}
