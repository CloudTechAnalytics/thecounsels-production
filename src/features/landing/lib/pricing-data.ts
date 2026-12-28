import { useEffect, useState } from 'react'
import { priceListForCountry, type PriceList } from '@/shared/lib/price-list'
import { COUNTRY_NAMES } from '@/shared/lib/country-currency'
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
  /** Lower dollar price for firms in most of Africa outside Nigeria (plan_prices price_list 'africa', 0253). */
  pricesUsdRegional: Record<BillingCycle, number> | null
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
    pricesUsdRegional: { monthly: 25, quarterly: 68, semiannual: 128, yearly: 250 },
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
    pricesUsdRegional: { monthly: 79, quarterly: 216, semiannual: 406, yearly: 790 },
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
    pricesUsdRegional: { monthly: 159, quarterly: 435, semiannual: 817, yearly: 1590 },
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
    pricesUsdRegional: null,
    features: ['Everything in Business', 'Custom integrations', 'Custom workflows', 'Dedicated onboarding'],
  },
]

export const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`

export type PriceCurrency = 'USD' | 'NGN'

export const money = (n: number, currency: PriceCurrency) =>
  currency === 'NGN' ? naira(n) : `$${Math.round(n).toLocaleString('en-US')}`

/** The prices a visitor pays: naira in Nigeria, else the dollar price for their region. */
export const pricesFor = (plan: PublicPlan, currency: PriceCurrency, list: PriceList = 'standard') =>
  currency === 'NGN' ? plan.prices : list === 'africa' ? (plan.pricesUsdRegional ?? plan.pricesUsd) : plan.pricesUsd

/** Nigerian visitors see naira, everyone else US dollars. A guess from the
 * browser's time zone only; the pricing page has a switch either way. */
export function visitorCurrency(): PriceCurrency {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone === 'Africa/Lagos' ? 'NGN' : 'USD'
  } catch {
    return 'USD'
  }
}

/** ISO codes of the countries on the regional (Africa) dollar price list, Nigeria included. */
const AFRICA_ISO = new Set(
  ('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ ' +
    'NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW').split(' '),
)

export interface VisitorRegion {
  /** ISO country code as the hosting sees it, when known. */
  iso: string | null
  /** The country's name as used in the app's country list, when it maps to one. */
  country: string | null
  currency: PriceCurrency
  list: PriceList
}

const REGION_KEY = 'counsel.visitor_region'

/** Map an ISO code to a name in COUNTRY_NAMES (the list the app and database use). */
function countryName(iso: string): string | null {
  try {
    const n = new Intl.DisplayNames(['en'], { type: 'region' }).of(iso) ?? ''
    const alias: Record<string, string> = { CI: 'Côte d’Ivoire', CD: 'Democratic Republic of the Congo', CG: 'Congo', CV: 'Cabo Verde', ST: 'São Tomé and Príncipe', SZ: 'Eswatini', US: 'United States', GB: 'United Kingdom' }
    const name = alias[iso] ?? n.replace(' & ', ' and ')
    return (COUNTRY_NAMES as readonly string[]).includes(name) ? name : null
  } catch {
    return null
  }
}

function regionFromIso(iso: string | null): VisitorRegion {
  const code = iso?.toUpperCase() ?? null
  const country = code ? countryName(code) : null
  if (code === 'NG') return { iso: code, country: 'Nigeria', currency: 'NGN', list: 'standard' }
  const list: PriceList = code && AFRICA_ISO.has(code) ? 'africa' : country ? priceListForCountry(country) : 'standard'
  return { iso: code, country, currency: 'USD', list }
}

/**
 * Where the visitor is, for prices: from the hosting's country header
 * (/api/geo), falling back to the browser's time zone. Prerendered pages start
 * on standard US dollar prices and switch once this resolves.
 */
export function useVisitorRegion(): VisitorRegion {
  const [region, setRegion] = useState<VisitorRegion>({ iso: null, country: null, currency: 'USD', list: 'standard' })
  useEffect(() => {
    let live = true
    try {
      const saved = sessionStorage.getItem(REGION_KEY)
      if (saved) {
        setRegion(regionFromIso(saved === '-' ? null : saved))
        return
      }
    } catch {
      /* storage unavailable */
    }
    // Quick guess first, so Nigerian visitors don't see dollars while we ask.
    if (visitorCurrency() === 'NGN') setRegion(regionFromIso('NG'))
    fetch('/api/geo')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { country?: string | null } | null) => {
        const iso = d?.country ?? (visitorCurrency() === 'NGN' ? 'NG' : null)
        try {
          sessionStorage.setItem(REGION_KEY, iso ?? '-')
        } catch {
          /* ignore */
        }
        if (live) setRegion(regionFromIso(iso))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  return region
}
