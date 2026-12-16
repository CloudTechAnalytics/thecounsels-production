import type { BillingCycle } from '@/shared/types/database.types'

/**
 * Public pricing, shared by the landing page and /pricing. Mirrors the plans
 * table — keep in sync if pricing changes there. Anonymous visitors can't
 * read `plans` under RLS and we don't weaken RLS to expose it. Amounts are
 * per full billing period (what checkout charges): `prices` in naira for
 * Nigeria, `pricesUsd` in US dollars for everyone else (plan_prices, 0230).
 */
export interface PublicPlan {
  key: string
  name: string
  tagline: string
  users: string
  storage: string
  /** Null = contact sales. */
  prices: Record<BillingCycle, number> | null
  pricesUsd: Record<BillingCycle, number> | null
  features: string[]
  highlight?: boolean
}

export const PUBLIC_PLANS: PublicPlan[] = [
  {
    key: 'starter',
    name: 'Basic',
    tagline: 'For solo lawyers and small law firms',
    users: 'Up to 3 users',
    storage: '10 GB storage',
    prices: { monthly: 15000, quarterly: 41000, semiannual: 77000, yearly: 150000 },
    pricesUsd: { monthly: 79, quarterly: 216, semiannual: 406, yearly: 790 },
    features: ['Core matter management', 'Client management', 'Contacts', 'Documents, hearings & calendar'],
  },
  {
    key: 'professional',
    name: 'Professional',
    tagline: 'For growing and established law firms',
    users: 'Up to 10 users',
    storage: '250 GB storage',
    prices: { monthly: 50000, quarterly: 135000, semiannual: 258000, yearly: 500000 },
    pricesUsd: { monthly: 249, quarterly: 672, semiannual: 1285, yearly: 2490 },
    features: ['Everything in Basic', 'AI Workspace', 'HR Workspace', 'Team messaging & WhatsApp reminders'],
    highlight: true,
  },
  {
    key: 'business',
    name: 'Business',
    tagline: 'For larger law firms',
    users: 'Up to 25 users',
    storage: '500 GB storage',
    prices: { monthly: 100000, quarterly: 270000, semiannual: 516000, yearly: 1000000 },
    pricesUsd: { monthly: 499, quarterly: 1347, semiannual: 2575, yearly: 4990 },
    features: ['Everything in Professional', 'Advanced HR & People Management', 'Branch / multi-office support', 'Workflow automation'],
  },
  {
    key: 'enterprise',
    name: 'Enterprise',
    tagline: 'Tailored pricing — talk to sales',
    users: 'Custom number of users',
    storage: 'Custom storage',
    prices: null,
    pricesUsd: null,
    features: ['Everything in Business', 'Custom integrations', 'Custom workflows', 'Dedicated onboarding'],
  },
]

export const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`

export type PriceCurrency = 'USD' | 'NGN'

export const money = (n: number, currency: PriceCurrency) =>
  currency === 'NGN' ? naira(n) : `$${Math.round(n).toLocaleString('en-US')}`

export const pricesFor = (plan: PublicPlan, currency: PriceCurrency) => (currency === 'NGN' ? plan.prices : plan.pricesUsd)

/** Nigerian visitors see naira, everyone else US dollars. A guess from the
 * browser's time zone only; the pricing page has a switch either way. */
export function visitorCurrency(): PriceCurrency {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone === 'Africa/Lagos' ? 'NGN' : 'USD'
  } catch {
    return 'USD'
  }
}
