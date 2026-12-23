import * as React from 'react'
import { setActiveCurrency } from '@/shared/lib/firm-region'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Menu, RefreshCw, ShieldCheck } from 'lucide-react'
import { PlatformSidebar } from '@/shared/components/layout/platform-sidebar'
import { SidebarCollapseToggle } from '@/shared/components/layout/sidebar-collapse-toggle'
import { PlatformNotifications } from '@/shared/components/layout/platform-notifications'
import { SupportAccessWaitingBanner } from '@/features/platform/components/support-access-waiting-banner'
import { UserMenu } from '@/shared/components/layout/user-menu'
import { PlatformMobileTabBar } from '@/shared/components/layout/platform-mobile-tab-bar'
import { ThemeToggle } from '@/shared/components/theme-toggle'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { useSidebarCollapsed } from '@/shared/hooks/use-sidebar-collapsed'
import { useAuth } from '@/features/auth/context/auth-provider'
import { PLATFORM_NAVIGATION, platformHomeFor } from '@/app/platform-navigation'
import { useMarkPlatformNavSeen } from '@/features/platform/components/nav-new-badge'

const NAV_ITEMS = PLATFORM_NAVIGATION.flatMap((s) => s.items)
import { isFullPlatformAdmin, platformCanOpen } from '@/features/platform/lib/platform-access'

/** Limited platform roles (Sales, Support…) only open their own pages; the
 * database enforces the same rule (migration 0224). */
function PlatformAreaGuard() {
  const { profile } = useAuth()
  const { pathname } = useLocation()
  const role = profile?.platform_role
  if (!platformCanOpen(role, pathname)) return <Navigate to={platformHomeFor(role)} replace />
  return <Outlet />
}

/** CloudTech Platform console shell. Entirely separate from the firm workspace. */
export function PlatformLayout() {
  // Subscriptions, commission and revenue here are in naira, whatever firm is active.
  setActiveCurrency('NGN')
  const [mobileOpen, setMobileOpen] = React.useState(false)
  // See organization-layout.tsx's own comment — same icon-rail collapse.
  // Platform owners/admins were missed entirely the first time this was
  // added (this layout doesn't share OrganizationLayout/HrLayout's shell
  // at all — its own sidebar, its own header), a real reported gap.
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('counsel.platform_sidebar_collapsed')
  const { profile } = useAuth()
  const fullAdmin = isFullPlatformAdmin(profile?.platform_role)
  useMarkPlatformNavSeen(NAV_ITEMS)

  return (
    <div className="flex min-h-full bg-background lg:h-full">
      <div className="relative hidden shrink-0 lg:block">
        <PlatformSidebar collapsed={collapsed} />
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
              <PlatformSidebar onNavigate={() => setMobileOpen(false)} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <SupportAccessWaitingBanner />
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/70 bg-background/85 px-4 backdrop-blur sm:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <Badge variant="default" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Platform Console
          </Badge>
          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="ghost" size="icon" onClick={() => window.location.reload()} aria-label="Refresh page" title="Refresh page">
              <RefreshCw className="h-5 w-5" />
            </Button>
            <ThemeToggle />
            <PlatformNotifications />
            <UserMenu settingsPath={fullAdmin ? '/platform/settings' : '/settings'} />
          </div>
        </header>

        {/* min-w-0 is load-bearing — see organization-layout.tsx's own
         * comment for why (this is the exact page the real bug was
         * reported on: the Platform Console's Organizations table). */}
        <main className="min-w-0 flex-1 lg:overflow-y-auto pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
          <div className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <PlatformAreaGuard />
          </div>
        </main>
      </div>
      <PlatformMobileTabBar onMore={() => setMobileOpen(true)} />
    </div>
  )
}
