import { env } from '@/shared/config/env'

/** Calls the public partner-portal Edge Function (0232). No login involved. */
export async function portalCall<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${env.supabaseUrl}/functions/v1/partner-portal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: env.supabaseAnonKey },
    body: JSON.stringify(payload),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((j as { message?: string; error?: string }).message ?? (j as { error?: string }).error ?? 'Something went wrong. Please try again.')
  return j as T
}

export type ReferResult = { status: 'registered' | 'registered_known' | 'already_registered' | 'invalid_link' | 'invalid' | 'rate_limited' | 'error'; message?: string; firm_name?: string }
export type ApplyResult = { status: 'applied' | 'exists' | 'invalid' | 'rate_limited' | 'error'; message?: string }

export const AGREEMENT_PDF = '/partner-docs/Referral-Partnership-Agreement.pdf'
