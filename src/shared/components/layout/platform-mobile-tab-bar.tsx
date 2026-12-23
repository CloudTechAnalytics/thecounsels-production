import type { ComponentType } from 'react'
import { NavLink } from 'react-router-dom'
import { CalendarClock, Gauge, KanbanSquare, Menu, PhoneCall, type LucideIcon } from 'lucide-react'
import { GrowthFollowupsNavBadge } from '@/features/growth/components/growth-nav-badge'
import { platformNavFor } from '@/app/platform-navigation'
import { useAuth } from '@/features/auth/context/auth-provider'
import { platformCan } from '@/features/platform/lib/platform-access'
import { cn } from '@/shared/lib/utils'
import { NavNewBadge } from '@/features/platform/components/nav-new-badge'

/** The Platform console's daily-use screens on a phone are the sales ones. */
const TABS: { to: string; label: string; icon: LucideIcon; end?: boolean; badge?: ComponentType; newKey?: string }[] = [
  { to: '/platform/growth', label: 'Sales', icon: Gauge, end: true },
  { to: '/platform/growth/calls', label: 'Calls', icon: PhoneCall, newKey: 'calls' },
  { to: '/platform/growth/pipeline', label: 'Pipeline', icon: KanbanSquare, newKey: 'pipeline' },
  { to: '/platform/growth/followups', label: 'Follow-ups', icon: CalendarClock, badge: GrowthFollowupsNavBadge },
]

/** Phone-only bottom navigation for the Platform console — the same look and
 * behaviour as the firm app's MobileTabBar. Hidden from lg up, where the
 * sidebar is always visible. Sits above the iPhone home indicator. */
export function PlatformMobileTabBar({ onMore }: { onMore: () => void }) {
  const { profile } = useAuth()
  const role = profile?.platform_role
  // Sales screens when the role has them; otherwise the role's own first pages.
  const tabs = platformCan(role, 'growth')
    ? TABS
    : platformNavFor(role).flatMap((s) => s.items).slice(0, 4).map(({ to, label, icon, end, badge, newKey }) => ({ to, label, icon, end, badge, newKey }))
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
        {tabs.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground active:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cn('relative flex h-7 w-12 items-center justify-center rounded-full transition-colors', isActive && 'bg-primary/12')}>
                    <item.icon className="h-[20px] w-[20px]" />
                    {item.badge && (
                      <span className="absolute -right-1 -top-1 [&>span]:ml-0">
                        <item.badge />
                      </span>
                    )}
                    {!item.badge && item.newKey && !isActive && (
                      <span className="absolute -right-1 -top-1 [&>span]:ml-0">
                        <NavNewBadge navKey={item.newKey} />
                      </span>
                    )}
                  </span>
                  <span className="max-w-full truncate px-1">{item.label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={onMore}
            className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors active:text-foreground"
          >
            <span className="flex h-7 w-12 items-center justify-center rounded-full">
              <Menu className="h-[20px] w-[20px]" />
            </span>
            <span>More</span>
          </button>
        </li>
      </ul>
    </nav>
  )
}
