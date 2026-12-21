import type { BadgeProps } from '@/shared/components/ui/badge'
import type { NotificationCategory, NotificationPriority, NotificationRow, Profile } from '@/shared/types/database.types'

export interface NotificationItem extends NotificationRow {
  actor: Pick<Profile, 'id' | 'full_name' | 'avatar_url'> | null
}

export const NOTIFICATION_PRIORITY_META: Record<NotificationPriority, { label: string; variant: BadgeProps['variant'] }> = {
  info: { label: 'Info', variant: 'muted' },
  reminder: { label: 'Reminder', variant: 'secondary' },
  warning: { label: 'Warning', variant: 'warning' },
  urgent: { label: 'Urgent', variant: 'destructive' },
}

export const NOTIFICATION_CATEGORY_META: Record<NotificationCategory, { label: string }> = {
  matters: { label: 'Matters' },
  clients: { label: 'Clients' },
  hearings: { label: 'Hearings' },
  appointments: { label: 'Appointments' },
  billing: { label: 'Billing' },
  tasks: { label: 'Tasks' },
  documents: { label: 'Documents' },
  notes: { label: 'Notes' },
  messaging: { label: 'Messages' },
  hr: { label: 'HR' },
  support: { label: 'Support' },
}

/** Every trigger wired so far links to the parent matter; category-based fallbacks
 * cover future event types (e.g. a bare hearing/task reminder) that don't yet exist. */
export function resolveNotificationHref(n: Pick<NotificationRow, 'entity_type' | 'entity_id' | 'category'>): string {
  if (n.entity_type === 'matter' && n.entity_id) return `/matters/${n.entity_id}`
  // Trial/subscription reminders (notify_org_members, migration 0055) — send
  // to Firm Settings' Plan & Billing tab, not the time/expense billing page.
  if (n.entity_type === 'subscription') return '/administration'
  // Direct-message notifications (notify_dm_message, migration 0061) — deep
  // link straight into that conversation.
  if (n.entity_type === 'conversation' && n.entity_id) return `/messages?dm=${n.entity_id}`
  if (n.entity_type === 'support_ticket' && n.entity_id) return `/support/${n.entity_id}`
  // HR module (0075+) — each event type routes to where you'd actually act on it.
  if (n.entity_type === 'leave_request') return '/hr/leave'
  if (n.entity_type === 'hr_request') return '/hr/requests'
  if (n.entity_type === 'employee_onboarding') return '/hr/employees'
  if (n.entity_type === 'hr_announcement') return n.entity_id ? `/hr/announcements/${n.entity_id}` : '/hr/announcements'
  if (n.entity_type === 'fund_request' && n.entity_id) return `/hr/funds/${n.entity_id}`
  if (n.entity_type === 'inventory_item' && n.entity_id) return `/hr/inventory/${n.entity_id}`
  if (n.entity_type === 'inventory_request') return '/hr/inventory?tab=requests'
  if (n.entity_type === 'power_source') return '/hr/power'
  if (n.entity_type === 'survey' && n.entity_id) return `/hr/surveys/${n.entity_id}`
  if (n.entity_type === 'appraisal' && n.entity_id) return `/hr/appraisals/${n.entity_id}`
  if (n.entity_type === 'payroll_run') return '/hr/payslips'
  // 0242 — new client; expense waiting for approval / decided.
  if (n.entity_type === 'client' && n.entity_id) return `/clients/${n.entity_id}`
  if (n.entity_type === 'expense') return '/billing?tab=expenses'
  // Support-session request/grant/deny (0133) — the banner that actually
  // handles this is global (organization-layout.tsx), so any page works;
  // land on the dashboard rather than a dead-end settings tab.
  if (n.entity_type === 'support_session') return '/'
  // Data export ready (0134) — lands on Firm Settings; the Data Export
  // tab itself polls for the request, no need to deep-link a query param.
  if (n.entity_type === 'data_export_request') return '/administration'
  switch (n.category) {
    case 'clients': return '/clients'
    case 'hearings': return '/hearings'
    case 'tasks': return '/tasks'
    case 'documents': return '/documents'
    case 'billing': return '/billing'
    case 'notes': return '/matters'
    case 'messaging': return '/messages'
    case 'hr': return '/hr'
    default: return '/notifications'
  }
}
