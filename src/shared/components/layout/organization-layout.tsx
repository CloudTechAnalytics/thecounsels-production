import { useClearSectionOnVisit } from '@/features/notifications/components/section-badges'
import * as React from 'react'
import { useFirmCurrency } from '@/shared/hooks/use-firm-currency'
import { useNavigate, Outlet } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Sidebar } from '@/shared/components/layout/sidebar'
import { Topbar } from '@/shared/components/layout/topbar'
import { SidebarCollapseToggle } from '@/shared/components/layout/sidebar-collapse-toggle'
import { NoOrganizationState } from '@/shared/components/layout/no-organization-state'
import { SupportModeBanner } from '@/shared/components/layout/support-mode-banner'
import { SupportAccessRequestBanner } from '@/shared/components/layout/support-access-request-banner'
import { MobileTabBar } from '@/shared/components/layout/mobile-tab-bar'
import { InstallAppBanner } from '@/shared/components/install-app'
import { useAuth } from '@/features/auth/context/auth-provider'
import { useSidebarCollapsed } from '@/shared/hooks/use-sidebar-collapsed'
import { useMessagingBadgeRealtime } from '@/features/messaging/hooks/use-messaging'
import { useNotificationPreferences } from '@/features/notifications/hooks/use-notifications'
import { fireBrowserNotification } from '@/features/notifications/lib/browser-push'
import { toast } from '@/shared/components/ui/sonner'

/** Law-firm workspace shell. Scoped entirely to the signed-in user's firm. */
export function OrganizationLayout() {
  useFirmCurrency()
  useClearSectionOnVisit()
  const [mobileOpen, setMobileOpen] = React.useState(false)
  // Desktop sidebar collapses to an icon-only rail rather than hiding
  // entirely — still navigable, just narrow. Previously there was no way
  // at all to reclaim that width.
  const [collapsed, toggleCollapsed] = useSidebarCollapsed('counsel.sidebar_collapsed')
  const { memberships, activeOrgId, supportOrgId, profile } = useAuth()
  const navigate = useNavigate()
  const { data: prefs } = useNotificationPreferences(profile?.id ?? null)

  // Mounted once, here, regardless of which page is open — a WhatsApp-style
  // pop (in-app toast always; a real OS-level push too when the user has
  // browser notifications enabled) for any new channel/DM message that
  // isn't your own. Was previously written but never actually mounted
  // anywhere, so the sidebar's unread badge only ever updated on the next
  // manual refetch instead of live.
  useMessagingBadgeRealtime(activeOrgId, profile?.id ?? null, (info) => {
    toast.message(info.title, {
      description: info.body,
      action: { label: 'View', onClick: () => navigate(info.href) },
    })
    if (prefs?.browser_enabled) {
      fireBrowserNotification(info.title, { body: info.body, tag: info.href, url: info.href, onClick: () => navigate(info.href) })
    }
  })

  const hasWorkspace = (memberships.length > 0 || Boolean(supportOrgId)) && Boolean(activeOrgId)

  return (
    <div className="flex min-h-full bg-background lg:h-full">
      <div className="relative hidden shrink-0 lg:block">
        <Sidebar collapsed={collapsed} />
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
              <Sidebar onNavigate={() => setMobileOpen(false)} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <SupportModeBanner />
        {/* Not while a platform admin is browsing via support mode — this
            is for the firm's own members deciding whether to let someone
            in, not something to show a visitor mid-session. */}
        {!supportOrgId && <SupportAccessRequestBanner />}
        <Topbar onOpenSidebar={() => setMobileOpen(true)} />
        {/* min-w-0 is load-bearing here, not decorative: without it, a flex
         * item's default min-width is "auto" (its content's intrinsic
         * width), so a wide table further down (which already has its own
         * overflow-x-auto wrapper, see ui/table.tsx) never actually gets
         * constrained — main just grows wider than the viewport instead,
         * taking the whole page with it. A real reported bug: "can't even
         * scroll" on a wide Platform Console table, because there was
         * nothing to scroll — the page had silently blown out past the
         * screen edge instead of the table's own scroll container
         * engaging. */}
        {/* Bottom padding on phones keeps the last row clear of the tab bar
         * (4rem) and the iPhone home indicator. On phones the page itself
         * scrolls (main only becomes the scroll box on desktop): an inner
         * scroll box gets stuck in iPhone home-screen apps. */}
        <main className="min-w-0 flex-1 lg:overflow-y-auto pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
          <InstallAppBanner />
          <div className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {hasWorkspace ? <Outlet /> : <NoOrganizationState />}
          </div>
        </main>
      </div>

      {hasWorkspace && <MobileTabBar onMore={() => setMobileOpen(true)} />}
    </div>
  )
}
