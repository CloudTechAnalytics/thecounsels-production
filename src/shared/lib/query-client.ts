import { QueryClient } from '@tanstack/react-query'

/** Shared TanStack Query client with enterprise-friendly defaults. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      // Backup for live updates (0260): coming back to the tab refetches anything older than staleTime.
      refetchOnWindowFocus: true,
    },
    mutations: {
      retry: 0,
    },
  },
})
