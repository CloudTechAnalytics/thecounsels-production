import { afterEach, describe, expect, it } from 'vitest'
import { formatMoneyCompact, formatNaira } from './format'
import { amountInWords } from './print-document'
import { COUNTRY_CURRENCY, COUNTRY_NAMES } from './country-currency'
import { currencyForCountry, currencySymbol, firmCurrency, payrollSupported, setActiveCurrency } from './firm-region'

afterEach(() => setActiveCurrency('NGN'))

describe('firm currency', () => {
  it('keeps naira for firms created before currencies existed', () => {
    expect(firmCurrency({ settings: { country: 'Nigeria' } })).toBe('NGN')
    expect(firmCurrency({ settings: {} })).toBe('NGN')
    expect(firmCurrency(null)).toBe('NGN')
  })
  it('uses the stored currency', () => {
    expect(firmCurrency({ settings: { country: 'United States', currency: 'USD' } })).toBe('USD')
  })
  it('maps countries, USD when unknown', () => {
    expect(currencyForCountry('United Kingdom')).toBe('GBP')
    expect(currencyForCountry('Nigeria')).toBe('NGN')
    expect(currencyForCountry('Other')).toBe('USD')
    expect(currencyForCountry(null)).toBe('USD')
  })
  it('offers payroll to naira firms only', () => {
    expect(payrollSupported({ settings: { currency: 'NGN' } })).toBe(true)
    expect(payrollSupported({ settings: { currency: 'USD' } })).toBe(false)
  })
  it('lists every mapped country once, Other last', () => {
    expect(COUNTRY_NAMES.at(-1)).toBe('Other')
    expect(new Set(COUNTRY_NAMES).size).toBe(COUNTRY_NAMES.length)
    expect(COUNTRY_NAMES).toContain('United States')
    expect(Object.values(COUNTRY_CURRENCY).every((c) => /^[A-Z]{3}$/.test(c))).toBe(true)
  })
})

describe('money follows the active currency', () => {
  it('naira looks exactly as before', () => {
    expect(formatNaira(150000)).toBe('₦150,000')
    expect(currencySymbol()).toBe('₦')
    expect(amountInWords(1500.5)).toBe('One thousand, five hundred naira, fifty kobo only')
  })
  it('a US firm sees dollars everywhere', () => {
    setActiveCurrency('USD')
    expect(formatNaira(4500)).toBe('$4,500')
    expect(formatMoneyCompact(12000)).toBe('$12K')
    expect(currencySymbol()).toBe('$')
    expect(amountInWords(20)).toBe('Twenty dollars only')
  })
  it('an explicit currency still wins', () => {
    setActiveCurrency('USD')
    expect(formatNaira(1000, 'NGN')).toBe('₦1,000')
  })
})
