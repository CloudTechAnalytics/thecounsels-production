import type { ComponentType } from 'react'
import {
  LayoutDashboard,
  Users,
  Briefcase,
  FolderOpen,
  Gavel,
  CalendarDays,
  CalendarClock,
  CheckSquare,
  Receipt,
  BarChart3,
  Bell,
  MessageSquare,
  Settings,
  Users2,
  Megaphone,
  FileText,
  type LucideIcon,
} from 'lucide-react'
import { CounselMessagesNavBadge } from '@/features/support/components/counsel-nav-badges'
import type { PermissionKey } from '@/shared/lib/permissions'
import type { PlanFeatureKey } from '@/features/administration/lib/plan-features'
import { MessagesNavBadge } from '@/features/messaging/components/messages-nav-badge'
import { HrWorkspaceNavBadge } from '@/features/hr/components/hr-workspace-entry'
import { sectionBadge } from '@/features/notifications/components/section-badges'

export interface NavItem {
  label: string
  to: string
  icon: LucideIcon
  /** Any of these permissions grants visibility. */
  permission?: PermissionKey | PermissionKey[]
  /** Additionally requires the org's plan to include this feature. */
  planFeature?: PlanFeatureKey
  end?: boolean
  /** Rendered inline after the label, e.g. an unread-count pill. */
  badge?: ComponentType
}

export interface NavSection {
  heading?: string
  items: NavItem[]
}

/** Primary navigation for the firm's practice workspace. HR lives in its
 * own separate shell (see src/features/hr/navigation.ts + HrLayout),
 * reached from "HR & Finance" just above Settings (and the profile menu). */
export const NAVIGATION: NavSection[] = [
  {
    items: [{ label: 'Dashboard', to: '/', icon: LayoutDashboard, permission: 'dashboard.view', end: true }],
  },
  {
    heading: 'Practice',
    items: [
      { label: 'Matters', to: '/matters', icon: Briefcase, permission: 'matters.view', badge: sectionBadge('/matters') },
      { label: 'Clients', to: '/clients', icon: Users, permission: 'clients.view', badge: sectionBadge('/clients') },
      { label: 'Documents', to: '/documents', icon: FolderOpen, permission: 'documents.view', badge: sectionBadge('/documents') },
      { label: 'Hearings', to: '/hearings', icon: Gavel, permission: 'hearings.view', badge: sectionBadge('/hearings') },
      { label: 'Appointments', to: '/appointments', icon: CalendarClock, permission: 'appointments.view', planFeature: 'appointments', badge: sectionBadge('/appointments') },
      { label: 'Calendar', to: '/calendar', icon: CalendarDays, permission: 'calendar.view' },
      { label: 'Tasks', to: '/tasks', icon: CheckSquare, permission: 'tasks.view', badge: sectionBadge('/tasks') },
    ],
  },
  {
    heading: 'Firm',
    items: [
      { label: 'Lawyers & Staff', to: '/staff', icon: Users, permission: 'staff.view' },
      { label: 'Billing', to: '/billing', icon: Receipt, permission: 'billing.view', badge: sectionBadge('/billing') },
      { label: 'Reports', to: '/reports', icon: BarChart3, permission: 'reports.view' },
      { label: 'Monthly Report', to: '/my-report', icon: FileText, permission: 'matters.view' },
      { label: 'Notifications', to: '/notifications', icon: Bell, permission: 'notifications.view' },
      { label: 'Messages', to: '/messages', icon: MessageSquare, permission: 'messaging.view', planFeature: 'messaging', badge: MessagesNavBadge },
    ],
  },
  {
    heading: 'Workspace',
    items: [
      { label: 'HR & Finance', to: '/hr', icon: Users2, planFeature: 'hr_module', badge: HrWorkspaceNavBadge },
      // Messages from The Counsel team (0210/0211) — the number is what this person hasn't opened yet.
      { label: 'From The Counsel', to: '/support', icon: Megaphone, badge: CounselMessagesNavBadge },
    ],
  },
  {
    heading: 'Settings',
    items: [
      {
        label: 'Firm Settings',
        to: '/administration',
        icon: Settings,
        permission: ['organization.view', 'members.view'],
        badge: sectionBadge('/administration'),
      },
    ],
  },
]
