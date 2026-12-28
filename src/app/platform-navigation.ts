import {
  LayoutDashboard,
  Building2,
  UsersRound,
  CreditCard,
  Receipt,
  LineChart,
  BarChart3,
  LifeBuoy,
  ScrollText,
  Bug,
  Activity,
  Tags,
  ShieldCheck,
  Settings2,
  Gauge,
  KanbanSquare,
  Contact,
  CalendarClock,
  SlidersHorizontal,
  BookOpen,
  Sparkles,
  MessagesSquare,
  Presentation,
  Megaphone,
  PhoneCall,
  ListOrdered,
  FileBarChart,
  ClipboardList,
  Handshake,
  Inbox,
  type LucideIcon,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { platformCan, type PlatformArea } from '@/features/platform/lib/platform-access'
import { SupportNeedsReplyNavBadge } from '@/features/support/components/counsel-nav-badges'
import { SubscriptionRequestsNavBadge } from '@/features/platform/pages/subscription-requests-page'
import { GrowthFollowupsNavBadge, GrowthChatsNavBadge, TeamTasksNavBadge } from '@/features/growth/components/growth-nav-badge'

export interface PlatformNavItem {
  label: string
  to: string
  icon: LucideIcon
  end?: boolean
  /** Rendered after the label, e.g. a "needs a reply" count. */
  badge?: ComponentType
  /** "New since you last looked" number (migration 0250 platform_nav_keys). */
  newKey?: string
  /** Which limited roles see it (platform-access.ts). Unset = owner/admin only. */
  area?: PlatformArea
}

export interface PlatformNavSection {
  heading?: string
  items: PlatformNavItem[]
}

/** CloudTech Platform console navigation — SaaS administration only, never firm data. */
export const PLATFORM_NAVIGATION: PlatformNavSection[] = [
  {
    items: [{ label: 'Dashboard', to: '/platform', icon: LayoutDashboard, end: true }],
  },
  {
    heading: 'Tenancy',
    items: [
      { label: 'Organizations', to: '/platform/organizations', newKey: 'organizations', icon: Building2, area: 'organizations' },
      { label: 'Organization Users', to: '/platform/organization-users', newKey: 'organization-users', icon: UsersRound, area: 'organizations' },
      { label: 'Subscriptions', to: '/platform/subscriptions', newKey: 'subscriptions', icon: CreditCard, area: 'subscriptions' },
    ],
  },
  {
    // Counsel Growth AI — CloudTech's own sales CRM for selling The Counsel.
    heading: 'Sales & Growth',
    items: [
      { label: 'Growth Overview', to: '/platform/growth', icon: Gauge, end: true, area: 'growth' },
      { label: 'Lead Pipeline', to: '/platform/growth/pipeline', newKey: 'pipeline', icon: KanbanSquare, area: 'growth' },
      { label: 'Firms & Contacts', to: '/platform/growth/firms', newKey: 'firms', icon: Contact, area: 'growth' },
      { label: 'Follow-ups', to: '/platform/growth/followups', icon: CalendarClock, badge: GrowthFollowupsNavBadge, area: 'growth' },
      { label: 'Calls', to: '/platform/growth/calls', newKey: 'calls', icon: PhoneCall, area: 'growth' },
      { label: 'Sequences', to: '/platform/growth/sequences', newKey: 'sequences', icon: ListOrdered, area: 'growth' },
      { label: 'Campaigns', to: '/platform/growth/campaigns', newKey: 'campaigns', icon: Megaphone, area: 'growth' },
      { label: 'Conversations', to: '/platform/growth/conversations', icon: MessagesSquare, badge: GrowthChatsNavBadge, area: 'growth' },
      { label: 'Demo Bookings', to: '/platform/growth/demos', newKey: 'demos', icon: Presentation, area: 'growth' },
      { label: 'AI Sales Assistant', to: '/platform/growth/assistant', icon: Sparkles, area: 'growth' },
      { label: 'Knowledge Base', to: '/platform/growth/knowledge', newKey: 'knowledge', icon: BookOpen, area: 'growth' },
      { label: 'Growth Reports', to: '/platform/growth/reports', icon: FileBarChart, area: 'growth' },
      // Bank details and commission: owner / administrator only (no area).
      { label: 'Referral Partners', to: '/platform/growth/partners', newKey: 'partners', icon: Handshake },
      { label: 'Growth Settings', to: '/platform/growth/settings', icon: SlidersHorizontal },
    ],
  },
  {
    heading: 'Revenue',
    items: [
      { label: 'Billing & Payments', to: '/platform/billing', newKey: 'billing', icon: Receipt, area: 'billing' },
      { label: 'Subscription Requests', to: '/platform/subscription-requests', icon: Inbox, badge: SubscriptionRequestsNavBadge, area: 'billing' },
      { label: 'Revenue Analytics', to: '/platform/revenue', icon: LineChart, area: 'revenue' },
      { label: 'Platform Analytics', to: '/platform/analytics', icon: BarChart3 },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { label: 'Tasks', to: '/platform/tasks', icon: ClipboardList, badge: TeamTasksNavBadge, area: 'tasks' },
      { label: 'Support & Messages', to: '/platform/tickets', icon: LifeBuoy, badge: SupportNeedsReplyNavBadge, area: 'support' },
      { label: 'Audit Logs', to: '/platform/audit', newKey: 'audit', icon: ScrollText, area: 'audit' },
      { label: 'Error Logs', to: '/platform/errors', newKey: 'errors', icon: Bug, area: 'errors' },
      { label: 'System Health', to: '/platform/health', icon: Activity, area: 'health' },
    ],
  },
  {
    heading: 'Configuration',
    items: [
      { label: 'Plans & Pricing', to: '/platform/plans', icon: Tags },
      { label: 'Platform Users', to: '/platform/users', icon: ShieldCheck },
      { label: 'Platform Settings', to: '/platform/settings', icon: Settings2 },
    ],
  },
]

/** The navigation a platform role may see; empty sections dropped. */
export function platformNavFor(role: string | null | undefined): PlatformNavSection[] {
  return PLATFORM_NAVIGATION.map((s) => ({ ...s, items: s.items.filter((i) => platformCan(role, i.area)) })).filter((s) => s.items.length > 0)
}

/** Where a platform role lands: the Dashboard for admins, else their first page. */
export function platformHomeFor(role: string | null | undefined): string {
  return platformNavFor(role)[0]?.items[0]?.to ?? '/settings'
}
