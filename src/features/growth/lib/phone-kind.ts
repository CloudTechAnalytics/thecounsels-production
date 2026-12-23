/**
 * Is a phone number a mobile (can have WhatsApp) or an office landline (can't)?
 * Worked out from the dialling code and the first digit after it. "unknown"
 * when we can't tell (e.g. US/Canada, where mobiles and landlines look alike).
 * Numbers missing digits are caught on the server (growth.phone_incomplete).
 */
export type PhoneKind = 'mobile' | 'landline' | 'unknown'

// country code → first digits of mobile numbers (after the country code)
const MOBILE: [code: string, mobile: RegExp][] = [
  ['234', /^[789][01]/], // Nigeria: 070, 080, 081, 090, 091…
  ['233', /^[25]/], // Ghana: 02x, 05x
  ['254', /^[71]/], // Kenya: 07xx, 01xx
  ['250', /^7/], // Rwanda
  ['260', /^[79]/], // Zambia
  ['255', /^[67]/], // Tanzania
  ['256', /^7/], // Uganda
  ['263', /^7/], // Zimbabwe
  ['267', /^7/], // Botswana
  ['27', /^[678]/], // South Africa
  ['44', /^7/], // United Kingdom
]

export function phoneKind(phone: string | null | undefined): PhoneKind {
  if (!phone) return 'unknown'
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('0') && d.length === 11) d = '234' + d.slice(1)
  for (const [code, mobile] of MOBILE) {
    if (d.startsWith(code)) return mobile.test(d.slice(code.length)) ? 'mobile' : 'landline'
  }
  return 'unknown'
}

/** The number WhatsApp should use: the one they gave us, else the listed number if it's not a landline. */
export function whatsappTarget(saved: string | null | undefined, listed: string | null | undefined): string | null {
  if (saved?.trim()) return saved.trim()
  if (listed && phoneKind(listed) !== 'landline') return listed
  return null
}
