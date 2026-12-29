import * as React from 'react'
import { CYCLE_MONTHS, monthlyEquivalent } from '@/shared/lib/billing-cycle'
import type { BillingCycle } from '@/shared/types/database.types'
import { formatMoneyCompact, formatNaira } from '@/shared/lib/format'

/**
 * Platform revenue is kept per currency. A firm in the US pays dollars, a
 * firm in Lagos pays naira — adding them together (as the console used to,
 * treating every plan as its naira price) makes the totals meaningless.
 */
export type MoneyByCurrency = Record<string, number>

type PlanPrices = Parameters<typeof monthlyEquivalent>[1]

type SubLike = {
  amount?: number | string | null
  currency?: string | null
  billing_cycle: BillingCycle
  plan?: PlanPrices | null
}

/** What a subscription is worth per month, in its own currency. Uses the
 * amount the firm is actually charged per billing period; falls back to the
 * plan's naira price only for naira subscriptions with no amount set. */
export function subMonthly(s: SubLike): { value: number; currency: string } {
  const currency = (s.currency || 'NGN').toUpperCase()
  const amount = Number(s.amount)
  if (s.amount != null && amount > 0) return { value: amount / (CYCLE_MONTHS[s.billing_cycle] ?? 1), currency }
  if (currency === 'NGN' && s.plan) return { value: monthlyEquivalent(s.billing_cycle, s.plan), currency }
  return { value: 0, currency }
}

export function addMoney(into: MoneyByCurrency, currency: string, value: number): MoneyByCurrency {
  into[currency] = (into[currency] ?? 0) + value
  return into
}

export function sumByCurrency(subs: SubLike[]): MoneyByCurrency {
  return subs.reduce<MoneyByCurrency>((acc, s) => {
    const m = subMonthly(s)
    return addMoney(acc, m.currency, m.value)
  }, {})
}

export function scaleMoney(m: MoneyByCurrency, by: number): MoneyByCurrency {
  return Object.fromEntries(Object.entries(m).map(([c, v]) => [c, v * by]))
}

/** Dollars first, then naira, then the rest — a stable order on every page. */
const ORDER = ['USD', 'NGN', 'GBP', 'EUR']
export function currenciesOf(m: MoneyByCurrency): string[] {
  return Object.keys(m).sort((a, b) => {
    const ia = ORDER.indexOf(a) === -1 ? 99 : ORDER.indexOf(a)
    const ib = ORDER.indexOf(b) === -1 ? 99 : ORDER.indexOf(b)
    return ia - ib || a.localeCompare(b)
  })
}

/** "$249 · ₦50K" — each currency on its own, never added together. */
export function formatMoneyMix(m: MoneyByCurrency | undefined, opts: { compact?: boolean; empty?: string } = {}): string {
  const fmt = opts.compact === false ? formatNaira : formatMoneyCompact
  const parts = currenciesOf(m ?? {}).filter((c) => Math.round((m ?? {})[c]) !== 0).map((c) => fmt((m ?? {})[c], c))
  return parts.length ? parts.join(' · ') : (opts.empty ?? fmt(0, 'NGN'))
}

const KEY = 'counsel.platform_revenue_currency'

const subscribers = new Set<() => void>()

/** The currency revenue charts are shown in, remembered on this device and
 * shared by every card on the page. null = not chosen yet (the view picks
 * the first currency with revenue). */
export function useStoredRevenueCurrency(): [string | null, (c: string) => void] {
  const picked = React.useSyncExternalStore(
    (cb) => {
      subscribers.add(cb)
      return () => subscribers.delete(cb)
    },
    () => localStorage.getItem(KEY),
    () => null,
  )
  const set = React.useCallback((c: string) => {
    localStorage.setItem(KEY, c)
    subscribers.forEach((cb) => cb())
  }, [])
  return [picked, set]
}

/** Pick the currency to show from what exists, honouring the stored choice. */
export function pickCurrency(stored: string | null, available: string[]): string {
  return stored && available.includes(stored) ? stored : (available[0] ?? 'NGN')
}
