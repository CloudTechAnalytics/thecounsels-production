import type { BadgeProps } from '@/shared/components/ui/badge'
import type { SupportSessionStatus, TicketPriority, TicketStatus } from '@/shared/types/database.types'

/** A support-access request/session (0133) — request_support_session()
 * creates it 'pending'; the firm's own admin grants or denies it. */
export interface SupportSessionRow {
  id: string
  organization_id: string
  admin_id: string | null
  reason: string | null
  status: SupportSessionStatus
  granted_by: string | null
  granted_at: string | null
  denied_at: string | null
  started_at: string
  expires_at: string
  ended_at: string | null
  created_at: string
  /** Opened by staff without the firm's grant (0255) — 1 hour, firm told at once. */
  emergency: boolean
  /** Length the firm granted: 30, 120 or 1440 minutes (60 for emergency). */
  duration_minutes: number | null
  admin: { id: string; full_name: string | null; email: string } | null
  granter?: { id: string; full_name: string | null; email: string } | null
}

/** Live = granted (or emergency) and not yet ended or run out. */
export function isLiveSession(s: Pick<SupportSessionRow, 'status' | 'ended_at' | 'expires_at'>): boolean {
  return s.status === 'active' && !s.ended_at && new Date(s.expires_at).getTime() > Date.now()
}

export const SESSION_LENGTHS = [
  { minutes: 30, label: '30 minutes' },
  { minutes: 120, label: '2 hours' },
  { minutes: 1440, label: '1 day' },
] as const

export function sessionLengthLabel(minutes: number | null | undefined): string {
  if (!minutes) return '30 minutes'
  if (minutes === 60) return '1 hour'
  return SESSION_LENGTHS.find((l) => l.minutes === minutes)?.label ?? `${minutes} minutes`
}

export interface TicketPerson {
  id: string
  full_name: string | null
  email: string
  avatar_url: string | null
}

export interface TicketRow {
  id: string
  organization_id: string
  ticket_number: string | null
  subject: string
  status: TicketStatus
  priority: TicketPriority
  created_by: string | null
  assignee_id: string | null
  support_session_id: string | null
  resolved_at: string | null
  created_at: string
  updated_at: string
  /** 'platform_message' = a conversation The Counsel started with the firm (0210). */
  kind: 'support' | 'platform_message'
  recipient_user_ids: string[]
  extra_emails: string[]
  organization: { id: string; name: string; slug: string; logo_url: string | null } | null
  creator: TicketPerson | null
  assignee: TicketPerson | null
}

export interface TicketMessage {
  id: string
  ticket_id: string
  author_id: string | null
  from_platform: boolean
  body: string
  created_at: string
  emailed_at: string | null
  author: TicketPerson | null
}

export interface TicketDetail extends TicketRow {
  messages: TicketMessage[]
}

export const TICKET_STATUSES: TicketStatus[] = ['open', 'in_progress', 'waiting', 'resolved', 'closed']
export const TICKET_PRIORITIES: TicketPriority[] = ['low', 'medium', 'high', 'urgent']

export const TICKET_STATUS_META: Record<TicketStatus, { label: string; variant: BadgeProps['variant'] }> = {
  open: { label: 'Open', variant: 'default' },
  in_progress: { label: 'In progress', variant: 'warning' },
  waiting: { label: 'Waiting on customer', variant: 'muted' },
  resolved: { label: 'Resolved', variant: 'success' },
  closed: { label: 'Closed', variant: 'muted' },
}

export const TICKET_PRIORITY_META: Record<TicketPriority, { label: string; variant: BadgeProps['variant'] }> = {
  low: { label: 'Low', variant: 'muted' },
  medium: { label: 'Medium', variant: 'secondary' },
  high: { label: 'High', variant: 'warning' },
  urgent: { label: 'Urgent', variant: 'destructive' },
}

/** Statuses that count as "needs attention" for KPI purposes. */
export const OPEN_TICKET_STATUSES: TicketStatus[] = ['open', 'in_progress', 'waiting']

/** Someone at a firm who can let The Counsel staff in (0259). */
export interface StaffAccessApprover {
  user_id: string
  full_name: string | null
  email: string | null
  role_name: string | null
  is_owner: boolean
}
