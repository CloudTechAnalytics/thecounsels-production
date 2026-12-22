/** Small shared formatting helpers used across features. */
import { activeCurrency } from './firm-region'

export function initialsOf(name?: string | null, fallback = 'U'): string {
  if (!name) return fallback
  const parts = name.trim().split(/\s+/).slice(0, 2)
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || fallback
}

export function titleCase(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Locale for a currency: naira keeps the en-NG look the app always had. */
const localeFor = (currency: string) => (currency === 'NGN' ? 'en-NG' : 'en')

/** Format money with no decimals, e.g. ₦150,000 or $4,500. The name is
 * historical: without a currency it uses the firm's own (firm-region.ts). */
export function formatNaira(amount: number, currency: string = activeCurrency()): string {
  try {
    return new Intl.NumberFormat(localeFor(currency), { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(amount)
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString()}`
  }
}

/** Compact money for KPI cards, e.g. ₦1.2M or $12K. */
export function formatMoneyCompact(amount: number, currency: string = activeCurrency()): string {
  try {
    return new Intl.NumberFormat(localeFor(currency), {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(amount)
  } catch {
    return formatNaira(amount, currency)
  }
}

export function formatStorage(bytes: number): string {
  if (!bytes) return '0 GB'
  const gb = bytes / 1024 ** 3
  if (gb < 1) {
    const mb = bytes / 1024 ** 2
    if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`
    return `${mb < 10 ? mb.toFixed(1) : mb.toFixed(0)} MB`
  }
  if (gb >= 1024) return `${(gb / 1024).toFixed(1)} TB`
  return `${gb.toFixed(1)} GB`
}

export function daysUntil(date: string | null): number | null {
  if (!date) return null
  const ms = new Date(date).getTime() - Date.now()
  return Math.ceil(ms / (1000 * 60 * 60 * 24))
}

