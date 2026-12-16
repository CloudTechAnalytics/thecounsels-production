import { COUNTRY_NAMES } from '@/shared/lib/country-currency'

/** Firm-setup step's country list: every country A–Z, "Other" last (see the
 * free-text fallback in firm-setup-step.tsx). The same list as Firm Settings,
 * so the country picked here maps to the firm's currency (0229). */
export const COUNTRIES: readonly string[] = COUNTRY_NAMES
