import { COUNTRY_CURRENCY } from './country-currency'

/**
 * A firm's country and billing currency (organizations.settings, migration
 * 0229). Every existing firm is NGN; new firms get their country's currency.
 *
 * The money formatter (formatNaira / formatMoneyCompact in format.ts) uses the
 * ACTIVE currency by default, set once by the layout that is on screen:
 * the firm workspace sets its firm's currency, the Platform console sets NGN
 * (subscriptions are charged in naira). So the 250+ places that format money
 * follow the firm without each one being told.
 */

type OrgLike = { settings?: unknown } | null | undefined

function settingsOf(org: OrgLike): Record<string, unknown> {
  const s = org?.settings
  return s && typeof s === 'object' && !Array.isArray(s) ? (s as Record<string, unknown>) : {}
}

export function currencyForCountry(country: string | null | undefined): string {
  return (country && COUNTRY_CURRENCY[country.trim()]) || 'USD'
}

export function firmCountry(org: OrgLike): string | null {
  const c = settingsOf(org).country
  return typeof c === 'string' && c.trim() ? c.trim() : null
}

export function firmCurrency(org: OrgLike): string {
  const c = settingsOf(org).currency
  if (typeof c === 'string' && /^[A-Z]{3}$/.test(c)) return c
  // Firms created before 0229 were all naira.
  return 'NGN'
}

/** Payroll follows Nigerian tax law (PAYE, pension, NHF) and runs in naira. */
export function payrollSupported(org: OrgLike): boolean {
  return firmCurrency(org) === 'NGN'
}

let active = 'NGN'
export function setActiveCurrency(code: string): void {
  active = /^[A-Z]{3}$/.test(code) ? code : 'NGN'
}
export function activeCurrency(): string {
  return active
}

/** Currency names for the Firm Settings picker, e.g. "USD — US Dollar". */
export function currencyLabel(code: string): string {
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'currency' }).of(code)
    return name && name !== code ? `${code} — ${name}` : code
  } catch {
    return code
  }
}

export const CURRENCY_CODES: string[] = [...new Set(Object.values(COUNTRY_CURRENCY))].sort()

/** Major / minor unit words for "amount in words" on receipts and vouchers. */
const UNIT_WORDS: Record<string, [string, string]> = {
  NGN: ['naira', 'kobo'],
  USD: ['dollars', 'cents'],
  CAD: ['dollars', 'cents'],
  AUD: ['dollars', 'cents'],
  NZD: ['dollars', 'cents'],
  SGD: ['dollars', 'cents'],
  HKD: ['dollars', 'cents'],
  GBP: ['pounds', 'pence'],
  EUR: ['euros', 'cents'],
  GHS: ['cedis', 'pesewas'],
  KES: ['shillings', 'cents'],
  UGX: ['shillings', 'cents'],
  TZS: ['shillings', 'cents'],
  ZAR: ['rand', 'cents'],
  INR: ['rupees', 'paise'],
  AED: ['dirhams', 'fils'],
  XOF: ['CFA francs', 'centimes'],
  XAF: ['CFA francs', 'centimes'],
}

export function currencyWords(code = active): [string, string] {
  return UNIT_WORDS[code] ?? [code, 'cents']
}

/** Just the symbol, for field labels like "Amount ($)". */
export function currencySymbol(code = active): string {
  try {
    const part = new Intl.NumberFormat(code === 'NGN' ? 'en-NG' : 'en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0)
      .find((p) => p.type === 'currency')
    return part?.value ?? code
  } catch {
    return code
  }
}
