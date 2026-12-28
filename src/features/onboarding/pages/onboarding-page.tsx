import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { PartyPopper } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { FirmSetupStep } from '@/features/onboarding/components/firm-setup-step'
import { PlanStep } from '@/features/onboarding/components/plan-step'
import { useRegisterOrganization, useRequestManualPayment } from '@/features/onboarding/hooks/use-onboarding'
import { useRequestTransferInvoice, useStartCheckout } from '@/features/subscription-billing/hooks/use-paystack'
import { invoiceSentMessage } from '@/features/subscription-billing/services/paystack.service'
import { cardPayable } from '@/shared/lib/currencies'
import type { FirmSetupValues } from '@/features/onboarding/schemas'
import type { BillingCycle } from '@/shared/types/database.types'
import { GetStartedShell } from '@/shared/components/get-started-shell'
import { Button } from '@/shared/components/ui/button'
import { toast } from '@/shared/components/ui/sonner'
import { APP } from '@/shared/config/env'
import { errorMessage } from '@/shared/lib/errors'
import { logClientError } from '@/shared/lib/error-log'
import { clearSignupDoor, readSignupDoor } from '@/shared/lib/signup-door'
import { supabase } from '@/shared/lib/supabase'

type Step = 'firm' | 'plan' | 'welcome'
const STEP_INDEX: Record<Step, number> = { firm: 0, plan: 1, welcome: 2 }
const TOTAL_STEPS = 3

const STEP_COPY: Record<Step, { label: string; description: string }> = {
  firm: { label: 'Organisation Details', description: 'Tell us about your firm' },
  plan: { label: 'Choose Your Plan', description: 'No payment required to start a trial' },
  welcome: { label: "You're All Set", description: 'Your workspace is ready' },
}

/**
 * Trial registration doesn't drop the new admin straight into the app —
 * it confirms the account/firm were created and sends them to sign in
 * properly with the credentials they just set. Navigation only ever
 * happens when they click through — no auto-redirect, so they have time
 * to actually read the confirmation.
 */
function WelcomeStep({
  firstName,
  onDone,
  message = "You're registered — your account and firm workspace are ready. Sign in with your email and password to get started.",
}: {
  firstName: string
  onDone: () => void
  message?: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="flex flex-col items-center py-4 text-center"
    >
      <motion.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.15, type: 'spring', stiffness: 200, damping: 14 }}
        className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/12 text-primary"
      >
        <PartyPopper className="h-8 w-8" />
      </motion.span>
      <motion.h2
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.3 }}
        className="mt-6 font-display text-2xl font-semibold"
      >
        Welcome to {APP.product}, {firstName}!
      </motion.h2>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
        className="mt-2 max-w-sm text-sm text-muted-foreground"
      >
        {message}
      </motion.p>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="mt-8 w-full space-y-3"
      >
        <Button size="lg" className="w-full" onClick={onDone}>
          Go to sign in
        </Button>
      </motion.div>
    </motion.div>
  )
}

/**
 * The self-service org-creation wizard, reached at /onboarding by any
 * authenticated user with no active membership yet (see route-guards
 * and no-organization-state.tsx). "Account" is already done by the time
 * anyone lands here — see /auth/register.
 */
export function OnboardingPage() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const register = useRegisterOrganization()
  const checkout = useStartCheckout()
  const manualPayment = useRequestManualPayment()
  const transferInvoice = useRequestTransferInvoice()
  const [step, setStep] = React.useState<Step>('firm')
  const [firmValues, setFirmValues] = React.useState<FirmSetupValues | null>(null)
  const [pendingAction, setPendingAction] = React.useState<'trial' | 'subscribe' | 'manual' | null>(null)
  const [welcomeMessage, setWelcomeMessage] = React.useState<string | undefined>(undefined)

  // 0154 — the registrant isn't necessarily the Managing Partner anymore
  // (very often IT/HR/office staff registering on the firm's behalf). When
  // that's the case, say so plainly on the confirmation screen instead of
  // leaving it to the checklist alone to mention later.
  const mpReminder =
    firmValues && firmValues.registrantRole !== 'managing_partner'
      ? ' Since you signed up on the firm\'s behalf, remember to invite the Managing Partner once you\'re in — Firm Settings → Team.'
      : ''

  // The /get-started door (0256). Saved on the firm right after it's created
  // (recorded only — the trial plan is the same either way, 0257). Never blocks sign-up.
  const door = React.useMemo(() => readSignupDoor() ?? 'firm', [])
  const saveDoor = async (org: unknown) => {
    const id = (org as { id?: string } | null)?.id
    if (!id) return
    const { error } = await supabase.rpc('set_signup_door', { p_org: id, p_door: door })
    if (error) logClientError(error, { source: 'onboarding.setSignupDoor', context: { organizationId: id, door } })
    else clearSignupDoor()
  }

  const startTrial = async (planId: string, currency: string) => {
    if (!firmValues) return
    setPendingAction('trial')
    try {
      await saveDoor(await register.mutateAsync({ values: firmValues, planId, currency }))
      // Deliberately doesn't stay signed in — the trial account/firm exist
      // now, but the flow sends them to a fresh sign-in instead of
      // continuing straight into the workspace.
      if (mpReminder) {
        setWelcomeMessage(
          `You're registered — your account and firm workspace are ready. Sign in with your email and password to get started.${mpReminder}`,
        )
      }
      setStep('welcome')
    } catch (err) {
      toast.error('Could not set up your firm', {
        description: errorMessage(err, 'Please try again.'),
      })
    } finally {
      setPendingAction(null)
    }
  }

  const subscribeNow = async (planId: string, billingCycle: BillingCycle, currency: string) => {
    if (!firmValues) return
    setPendingAction('subscribe')

    let org: { id: string } | null = null
    try {
      org = (await register.mutateAsync({ values: firmValues, planId, currency })) as { id: string }
      await saveDoor(org)
    } catch (err) {
      // Registration itself never happened — nothing was created, just
      // stay on this screen so they can retry.
      toast.error('Could not set up your firm', {
        description: errorMessage(err, 'Please try again.'),
      })
      setPendingAction(null)
      return
    }

    try {
      // On success this leaves the SPA entirely (Paystack's hosted
      // checkout) and never resolves normally — the browser navigates away.
      await checkout.mutateAsync({ organizationId: org.id, planId, billingCycle, currency })
    } catch (err) {
      // Checkout failed to even start, but register_organization() already
      // created the org + a trial subscription unconditionally (same as
      // the Trial path) — leaving them here would mean a stray refresh or
      // navigation silently drops them into the dashboard as an
      // unintended trial user, since RequireNoOrganization now sees an
      // active membership. Route through the same "sign in to continue"
      // screen instead, so nothing happens silently.
      const reason = errorMessage(err, 'Unknown error')
      console.error('Checkout failed to start:', err)
      logClientError(err, { source: 'onboarding.subscribeNow', context: { organizationId: org.id, planId, billingCycle } })
      toast.error('Could not start checkout', { description: reason })
      setWelcomeMessage(
        `We couldn't start checkout (${reason}), so your workspace was created on a free 30-day trial instead. ` +
          `Sign in to continue — you can subscribe any time from Firm Settings.${mpReminder}`,
      )
      setStep('welcome')
      setPendingAction(null)
    }
  }

  const payManually = async (planId: string, billingCycle: BillingCycle, currency: string) => {
    if (!firmValues) return
    setPendingAction('manual')

    let org: { id: string } | null = null
    try {
      org = (await register.mutateAsync({ values: firmValues, planId, currency })) as { id: string }
      await saveDoor(org)
    } catch (err) {
      toast.error('Could not set up your firm', {
        description: errorMessage(err, 'Please try again.'),
      })
      setPendingAction(null)
      return
    }

    // Paying in dollars: the invoice goes out by email and the firm keeps its
    // free trial while the transfer travels. Nothing is locked (0252).
    if (!cardPayable(currency)) {
      try {
        const inv = await transferInvoice.mutateAsync({ organizationId: org.id, planId, billingCycle })
        setWelcomeMessage(
          `Your workspace is ready on the free trial. ${invoiceSentMessage(inv)} Sign in to get started.${mpReminder}`,
        )
      } catch (err) {
        logClientError(err, { source: 'onboarding.transferInvoice', context: { organizationId: org.id, planId, billingCycle } })
        toast.error('Could not send your invoice', { description: errorMessage(err, 'Please try again.') })
        setWelcomeMessage(
          `Your workspace is ready on the free trial, but we couldn't send your invoice. Sign in and ask for it again from Firm Settings.${mpReminder}`,
        )
      }
      setStep('welcome')
      setPendingAction(null)
      return
    }

    try {
      // Never a fake success — this only moves the subscription to
      // payment_status='pending' / status='awaiting_payment'. The org
      // stays fully blocked (RequireActiveSubscription) until a platform
      // admin verifies and activates it from the Platform Console.
      await manualPayment.mutateAsync({ organizationId: org.id, planId, currency, billingCycle, country: firmValues.country })
      setWelcomeMessage(
        "Your workspace is ready and we've received your payment request. We'll verify it and activate your " +
          `subscription shortly — you'll get full access as soon as that's done. Sign in any time to check on it.${mpReminder}`,
      )
      setStep('welcome')
    } catch (err) {
      const reason = errorMessage(err, 'Unknown error')
      console.error('Manual payment request failed:', err)
      logClientError(err, { source: 'onboarding.payManually', context: { organizationId: org.id, planId, billingCycle } })
      toast.error('Could not submit your payment request', { description: reason })
    } finally {
      setPendingAction(null)
    }
  }

  const goToSignIn = async () => {
    await signOut()
    navigate('/auth/login', { replace: true })
  }

  return (
    <GetStartedShell
      title="Set Up Your Workspace"
      stepLabel={STEP_COPY[step].label}
      stepDescription={STEP_COPY[step].description}
      step={STEP_INDEX[step]}
      totalSteps={TOTAL_STEPS}
      onBack={step === 'plan' ? { onClick: () => setStep('firm') } : undefined}
      maxWidthClassName={step === 'plan' ? 'max-w-5xl' : 'max-w-lg'}
    >
      {step === 'firm' && (
        <FirmSetupStep
          defaultValues={firmValues ?? undefined}
          onNext={(values) => {
            setFirmValues(values)
            setStep('plan')
          }}
        />
      )}

      {step === 'plan' && (
        <PlanStep
          door={door}
          country={firmValues?.country}
          onStartTrial={startTrial}
          onSubscribeNow={subscribeNow}
          onPayManually={payManually}
          trialLoading={pendingAction === 'trial'}
          subscribeLoading={pendingAction === 'subscribe'}
          manualLoading={pendingAction === 'manual'}
        />
      )}

      {step === 'welcome' && (
        <WelcomeStep
          firstName={profile?.full_name?.split(' ')[0] ?? 'there'}
          onDone={goToSignIn}
          message={welcomeMessage}
        />
      )}
    </GetStartedShell>
  )
}
