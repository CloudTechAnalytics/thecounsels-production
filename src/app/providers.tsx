import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { TooltipProvider } from '@/shared/components/ui/tooltip'
import { Toaster } from '@/shared/components/ui/sonner'
import { AuthProvider } from '@/features/auth/context/auth-provider'
import { ThemeProvider } from '@/shared/context/theme-provider'
import { queryClient } from '@/shared/lib/query-client'
import { LiveUpdates } from '@/shared/lib/live-updates'

/** Global providers: theme, data, auth/session, tooltips and toasts. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <LiveUpdates />
          <TooltipProvider delayDuration={200}>
            {children}
            <Toaster />
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
