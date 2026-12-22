/**
 * Referral sign-up code (0246). A firm arrives through
 * thecounsels.org/join/<code>; we keep the code for 30 days so it still
 * applies if the firm comes back later to sign up, and also store it on
 * the new account (auth metadata) so it survives the email-confirmation
 * link being opened in another browser.
 */
const KEY = 'counsel.referral'
const DAYS = 30

/** "k7m-q2p " -> "K7MQ2P". Empty input gives ''. */
export function cleanReferralCode(code: string | null | undefined): string {
  return (code ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12)
}

export function saveReferralCode(code: string | null | undefined): void {
  const c = cleanReferralCode(code)
  if (!c) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ code: c, at: Date.now() }))
  } catch {
    // storage blocked (private mode): the code still travels in the URL and the account metadata
  }
}

export function readReferralCode(now = Date.now()): string {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return ''
    const v = JSON.parse(raw) as { code?: string; at?: number }
    if (!v.code || !v.at || now - v.at > DAYS * 86_400_000) {
      localStorage.removeItem(KEY)
      return ''
    }
    return cleanReferralCode(v.code)
  } catch {
    return ''
  }
}

export function clearReferralCode(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nothing to clear
  }
}
