import { useAuth } from '@/features/auth/context/auth-provider'
import { firmCurrency, setActiveCurrency } from '@/shared/lib/firm-region'

/** Make every money amount on screen use the active firm's currency.
 * Called at the top of the firm workspace and HR layouts, during render, so
 * it is in place before any child formats a number. */
export function useFirmCurrency(): string {
  const { activeMembership } = useAuth()
  const code = firmCurrency(activeMembership?.organization)
  setActiveCurrency(code)
  return code
}
