import * as React from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { cleanReferralCode, saveReferralCode } from '@/shared/lib/referral-code'

/**
 * thecounsels.org/join/<code> — the link a referral partner gives to firms.
 * Remembers the code (30 days) and sends the firm to sign-up, which carries
 * it through to the firm setup step (0246).
 */
export function JoinReferralPage() {
  const { code } = useParams()
  const clean = cleanReferralCode(code)
  React.useEffect(() => {
    saveReferralCode(clean)
  }, [clean])
  return <Navigate to={clean ? `/auth/register?ref=${clean}` : '/auth/register'} replace />
}
