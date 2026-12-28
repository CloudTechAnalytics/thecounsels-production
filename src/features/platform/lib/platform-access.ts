/**
 * What each Platform role may open in the Platform console.
 *
 * Mirrors public.platform_role_areas() in migration 0224 — the database is
 * what actually enforces it (a hidden menu item alone protects nothing).
 * Owner, Administrator and accounts with no role are full administrators.
 */
export type PlatformArea =
  | 'growth'
  | 'tasks'
  | 'support'
  | 'organizations'
  | 'subscriptions'
  | 'billing'
  | 'revenue'
  | 'errors'
  | 'health'
  | 'audit'

export const FULL_ADMIN_ROLES = ['owner', 'admin'] as const

export const ROLE_AREAS: Record<string, PlatformArea[]> = {
  sales: ['growth', 'tasks', 'organizations'],
  support: ['tasks', 'support', 'organizations', 'errors', 'health'],
  developer: ['tasks', 'errors', 'health', 'audit'],
  finance: ['tasks', 'billing', 'revenue', 'subscriptions'],
}

export const AREA_LABELS: Record<PlatformArea, string> = {
  growth: 'Sales & Growth',
  tasks: 'Tasks',
  support: 'Support & Messages',
  organizations: 'Organizations & their users (view)',
  subscriptions: 'Subscriptions (view)',
  billing: 'Billing & manual payments',
  revenue: 'Revenue Analytics',
  errors: 'Error Logs',
  health: 'System Health',
  audit: 'Platform Audit Logs',
}

export function isFullPlatformAdmin(role: string | null | undefined): boolean {
  return !role || (FULL_ADMIN_ROLES as readonly string[]).includes(role)
}

/** `area` undefined = owner/admin-only screen (Dashboard, Plans, Platform Users, Settings…). */
export function platformCan(role: string | null | undefined, area: PlatformArea | undefined): boolean {
  if (isFullPlatformAdmin(role)) return true
  if (!area) return false
  return (ROLE_AREAS[role!] ?? []).includes(area)
}

/** Which area a Platform console URL belongs to. Longest prefix wins. */
const ROUTE_AREAS: [prefix: string, area: PlatformArea | undefined][] = [
  ['/platform/growth/settings', undefined],
  ['/platform/growth/partners', undefined],
  ['/platform/growth', 'growth'],
  ['/platform/tasks', 'tasks'],
  ['/platform/tickets', 'support'],
  ['/platform/conversations', 'support'],
  ['/platform/organizations/', 'organizations'],
  ['/platform/organizations', 'organizations'],
  ['/platform/organization-users', 'organizations'],
  ['/platform/subscriptions', 'subscriptions'],
  ['/platform/billing', 'billing'],
  ['/platform/subscription-requests', 'billing'],
  ['/platform/payments', 'billing'],
  ['/platform/revenue', 'revenue'],
  ['/platform/errors', 'errors'],
  ['/platform/health', 'health'],
  ['/platform/audit', 'audit'],
]

export function areaForPath(pathname: string): PlatformArea | undefined {
  const path = pathname.replace(/\/+$/, '')
  let best: [string, PlatformArea | undefined] | null = null
  for (const entry of ROUTE_AREAS) {
    const [prefix] = entry
    if ((path === prefix || path.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)) && (!best || prefix.length > best[0].length)) best = entry
  }
  return best ? best[1] : undefined
}

/** Can this role open this Platform console URL? */
export function platformCanOpen(role: string | null | undefined, pathname: string): boolean {
  if (isFullPlatformAdmin(role)) return true
  // Personal pages (/settings = Profile & Settings, /support) borrow the
  // Platform shell but aren't console pages — every role may open them.
  if (!/^\/platform(\/|$)/.test(pathname)) return true
  // A message to a firm lives under /organizations/:id/message — support's job.
  if (/^\/platform\/organizations\/[^/]+\/message\/?$/.test(pathname)) return platformCan(role, 'support') || platformCan(role, 'organizations')
  return platformCan(role, areaForPath(pathname))
}
