import { invokeEdgeFunction } from '@/shared/lib/edge-function'
import type { BillingCycle } from '@/shared/types/database.types'

export interface InitTransactionResult {
  authorizationUrl: string
  reference: string
}

/**
 * Org-subscription Paystack checkout — distinct from the existing
 * src/features/billing/ (time entries/expenses/invoices/client payments).
 * Never marks anything "paid" itself; only paystack-webhook does that,
 * server-side, after verifying the event with Paystack.
 */
export const paystackService = {
  /** context distinguishes two very different situations the same
   * callback page has to handle: 'onboarding' (no real session yet — the
   * existing "sign in fresh" behavior is correct there) vs 'existing' (an
   * already-authenticated user upgrading or resubscribing mid-session, who
   * should just land back in their workspace, not get signed out). */
  async initTransaction(
    organizationId: string,
    planId: string,
    billingCycle: BillingCycle = 'monthly',
    context: 'onboarding' | 'existing' = 'onboarding',
    currency = 'NGN',
  ): Promise<InitTransactionResult> {
    return invokeEdgeFunction<InitTransactionResult>('paystack-init-transaction', {
      organizationId,
      planId,
      billingCycle,
      currency,
      callbackUrl: `${window.location.origin}/subscription/callback?context=${context}`,
    })
  },
}

export interface TransferInvoiceResult {
  invoiceNo: string
  emailedTo: string | null
  emailed: boolean
}

/** Dollar invoice by email, for firms that pay by bank transfer (0252). */
export const transferInvoiceService = {
  request(organizationId: string, planId: string, billingCycle: BillingCycle) {
    return invokeEdgeFunction<TransferInvoiceResult>('transfer-invoice', { organizationId, planId, billingCycle })
  },
}

export function invoiceSentMessage(inv: TransferInvoiceResult): string {
  return inv.emailed
    ? `We've emailed invoice ${inv.invoiceNo} to ${inv.emailedTo}.`
    : `We've recorded invoice ${inv.invoiceNo}, but the email didn't go out. Contact us and we'll send it.`
}
