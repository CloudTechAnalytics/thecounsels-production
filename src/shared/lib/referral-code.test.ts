import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanReferralCode, clearReferralCode, readReferralCode, saveReferralCode } from './referral-code'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
})

describe('referral code', () => {
  afterEach(() => clearReferralCode())

  it('cleans what people type', () => {
    expect(cleanReferralCode(' k7m-q2p ')).toBe('K7MQ2P')
    expect(cleanReferralCode(null)).toBe('')
  })

  it('remembers a code for 30 days', () => {
    saveReferralCode('k7mq2p')
    expect(readReferralCode()).toBe('K7MQ2P')
    expect(readReferralCode(Date.now() + 29 * 86_400_000)).toBe('K7MQ2P')
    expect(readReferralCode(Date.now() + 31 * 86_400_000)).toBe('')
    expect(readReferralCode()).toBe('')
  })

  it('ignores empty codes', () => {
    saveReferralCode('  ')
    expect(readReferralCode()).toBe('')
  })
})
