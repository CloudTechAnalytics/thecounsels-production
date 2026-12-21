import * as React from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound } from 'lucide-react'
import { PasswordStrength } from '@/features/auth/components/password-strength'
import { useAuth } from '@/features/auth/context/auth-provider'
import { authService } from '@/features/auth/services/auth.service'
import { changePasswordSchema, type ChangePasswordValues } from '@/features/auth/schemas'
import { Button } from '@/shared/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { PasswordInput } from '@/shared/components/ui/password-input'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form'
import { toast } from '@/shared/components/ui/sonner'
import { TurnstileWidget } from '@/shared/components/turnstile-widget'
import { env } from '@/shared/config/env'

export function ChangePasswordCard() {
  const { profile, updatePassword } = useAuth()

  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', password: '', confirm: '' },
    mode: 'onChange',
  })

  const passwordValue = form.watch('password')
  // Production protects every sign-in with Cloudflare Turnstile, and checking
  // the current password is a sign-in, so it needs a token too.
  const [captchaToken, setCaptchaToken] = React.useState<string | null>(null)
  const [captchaKey, setCaptchaKey] = React.useState(0)
  const resetCaptcha = () => { setCaptchaToken(null); setCaptchaKey((k) => k + 1) }

  const onSubmit = async (values: ChangePasswordValues) => {
    if (!profile?.email) return
    if (env.isTurnstileConfigured && !captchaToken) {
      toast.error('Please complete the security check first')
      return
    }
    try {
      // Supabase has no standalone "verify current password" call — re-authenticating
      // with it is the standard way to confirm it before swapping to the new one.
      await authService.signIn(profile.email, values.currentPassword, captchaToken ?? undefined)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (/captcha/i.test(msg)) toast.error('The security check expired. Please tick it again and retry.')
      else form.setError('currentPassword', { message: 'Current password is incorrect' })
      resetCaptcha()
      return
    } finally {
      // Tokens are single-use.
      if (captchaToken) resetCaptcha()
    }
    try {
      await updatePassword(values.password)
      toast.success('Password changed')
      form.reset({ currentPassword: '', password: '', confirm: '' })
    } catch (err) {
      toast.error('Could not change password', { description: err instanceof Error ? err.message : undefined })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Password</CardTitle>
        <p className="text-sm text-muted-foreground">Use a strong password you don't reuse anywhere else.</p>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <FormField
              control={form.control}
              name="currentPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Current password</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="current-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>New password</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" {...field} />
                  </FormControl>
                  <PasswordStrength value={passwordValue} />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="confirm"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Confirm new password</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {env.isTurnstileConfigured && <TurnstileWidget key={captchaKey} onToken={setCaptchaToken} />}
            <div className="flex justify-end">
              <Button type="submit" loading={form.formState.isSubmitting}>
                <KeyRound /> Change password
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  )
}
