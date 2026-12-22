import * as React from 'react'
import { useFirmCurrency } from '@/shared/hooks/use-firm-currency'
import { Outlet } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { HrSidebar } from '@/features/hr/components/hr-sidebar'
import { Topbar } from '@/shared/components/layout/topbar'
import { SidebarCollapseToggle } from '@/shared/components/layout/sidebar-collapse-toggle'
import { useAuth } from '@/features/auth/context/auth-provider'
import { useSidebarCollapsed } from '@/shared/hooks/use-sidebar-collapsed'
import { useLeaveBadgeRealtime, useAnnouncementBadgeRealtime } from '@/features/hr/hooks/use-hr'
import { useClearSectionOnVisit } from '@/features/notifications/components/section-badges'

/** HR workspace shell — a separate space behind the same login, same
 * pattern this app already uses for the Platform Console (PlatformLayout).
 * No Matters/Clients/practice-area nav here at all; Topbar is reused as-is
 * (search/notifications/profile are still useful in HR mode, and its
 * profile menu is what got you here — see topbar.tsx's "Back to Workspace"
 * link for the way back). */
export function HrLayout() {
  useFirmCurrency()
  const [mobileOpen, setMobileOpen] = React.useState(false)
  // See organization-layout.tsx's own comment — same icon-rail collapse,
  // separate persisted key since this is a different sidebar.
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('counsel.hr_sidebar_collapsed')
  const { activeOrgId } = useAuth()
  useLeaveBadgeRealtime(activeOrgId)
  useAnnouncementBadgeRealtime(activeOrgId)
  useClearSectionOnVisit()

  return (
    <div className="flex min-h-full bg-background lg:h-full">
      <div className="relative hidden shrink-0 lg:block">
        <HrSidebar collapsed={collapsed} />
        <SidebarCollapseToggle collapsed={collapsed} onToggle={toggleCollapsed} />
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              className="absolute inset-0 bg-foreground/40 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              className="absolute inset-y-0 left-0"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.25 }}
            >
              <HrSidebar onNavigate={() => setMobileOpen(false)} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenSidebar={() => setMobileOpen(true)} />
        {/* min-w-0 is load-bearing — see organization-layout.tsx's own
         * comment for why. */}
        <main className="min-w-0 flex-1 lg:overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
