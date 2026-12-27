import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AFRICAN_COUNTRIES, priceListForCountry } from './price-list'
import { pricesIn } from './billing-cycle'

describe('priceListForCountry (0253)', () => {
  it('gives the Africa list to African countries other than Nigeria', () => {
    expect(priceListForCountry('Ghana')).toBe('africa')
    expect(priceListForCountry('Kenya')).toBe('africa')
    expect(priceListForCountry('Côte d’Ivoire')).toBe('africa')
    expect(priceListForCountry('Nigeria')).toBe('standard')
    expect(priceListForCountry('United States')).toBe('standard')
    expect(priceListForCountry(null)).toBe('standard')
  })

  it('matches the database list exactly', () => {
    const sql = readFileSync('supabase/migrations/0253_africa_prices_and_pricing_checks.sql', 'utf-8')
    const arr = sql.match(/= any \(array\[(.*?)\]::text\[\]\)/)![1]
    const dbList = [...arr.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"))
    expect([...dbList].sort()).toEqual([...AFRICAN_COUNTRIES].sort())
  })
})

describe('pricesIn with price lists', () => {
  const plan = {
    price_monthly: 50000, price_quarterly: null, price_semiannual: null, price_yearly: 500000, currency: 'NGN',
    plan_prices: [
      { currency: 'USD', price_list: 'africa', price_monthly: 79, price_quarterly: 216, price_semiannual: 406, price_yearly: 790 },
      { currency: 'USD', price_list: 'standard', price_monthly: 249, price_quarterly: 672, price_semiannual: 1285, price_yearly: 2490 },
    ],
  }
  it('defaults to the standard price even when an Africa row comes first', () => {
    expect(pricesIn(plan, 'USD')?.price_monthly).toBe(249)
  })
  it('uses the Africa price when asked', () => {
    expect(pricesIn(plan, 'USD', 'africa')?.price_monthly).toBe(79)
  })
  it('falls back to standard when a plan has no Africa price', () => {
    const noAfrica = { ...plan, plan_prices: [plan.plan_prices[1]] }
    expect(pricesIn(noAfrica, 'USD', 'africa')?.price_monthly).toBe(249)
  })
})
