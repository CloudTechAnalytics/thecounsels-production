import * as React from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ShieldAlert } from 'lucide-react'
import { supabase } from '@/shared/lib/supabase'
import { Card } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'

export type PricingFlag = {
  organization_id: string
  firm: string
  declared_country: string | null
  currency: string
  price_list: string
  signup_ip_country: string | null
  signup_timezone: string | null
  card_country: string | null
  reasons: string[]
  reviewed_at: string | null
  review_note: string | null
}

/** Firms on naira or Africa pricing whose card or sign-up location points
 * elsewhere (0253). Only billing staff see these. */
export function usePricingFlags(enabled = true) {
  return useQuery({
    queryKey: ['platform', 'pricing-flags'],
    enabled,
    queryFn: async (): Promise<PricingFlag[]> => {
      const { data, error } = await supabase.rpc('platform_pricing_flags', { p_include_reviewed: false })
      if (error) throw error
      return (data ?? []) as PricingFlag[]
    },
  })
}

function useReviewFlag() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { org: string; note: string }) => {
      const { error } = await supabase.rpc('platform_review_pricing_flag', { p_org: v.org, p_note: v.note || null })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['platform', 'pricing-flags'] }),
  })
}

/** Subscriptions page: firms whose pricing may not match where they really are.
 * A flag never blocks anyone: check the firm (website, address, bar listing),
 * message them if needed, then mark it checked. */
export function PricingChecksCard() {
  const { data = [] } = usePricingFlags()
  const review = useReviewFlag()
  const [open, setOpen] = React.useState<string | null>(null)
  const [note, setNote] = React.useState('')
  if (!data.length) return null

  const markChecked = async (org: string) => {
    try {
      await review.mutateAsync({ org, note })
      toast.success('Marked as checked')
      setOpen(null)
      setNote('')
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) })
    }
  }

  return (
    <Card id="pricing-checks" className="mt-6 scroll-mt-20 overflow-hidden border-warning/40">
      <div className="flex items-center gap-2 border-b border-border bg-warning/10 px-5 py-3.5">
        <ShieldAlert className="h-4 w-4 text-warning" />
        <h2 className="text-sm font-semibold">Pricing checks ({data.length})</h2>
        <span className="text-xs text-muted-foreground">Firms on naira or Africa pricing whose card or sign-up location points elsewhere</span>
      </div>
      {data.map((f) => (
        <div key={f.organization_id} className="border-b border-border px-5 py-3.5 last:border-b-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {f.firm}
                <Badge variant="outline" className="font-normal">{f.declared_country ?? 'No country'}</Badge>
                <Badge variant="secondary" className="font-normal">
                  {f.currency === 'NGN' ? 'Naira pricing' : f.price_list === 'africa' ? 'Africa dollar pricing' : `${f.currency} pricing`}
                </Badge>
              </p>
              <ul className="mt-1 space-y-0.5">
                {f.reasons.map((r) => <li key={r} className="text-xs text-muted-foreground">• {r}</li>)}
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm"><Link to={`/platform/organizations/${f.organization_id}`}>Open firm</Link></Button>
              <Button asChild variant="outline" size="sm"><Link to={`/platform/organizations/${f.organization_id}/message`}>Message</Link></Button>
              <Button size="sm" onClick={() => { setOpen(open === f.organization_id ? null : f.organization_id); setNote('') }}>Mark checked</Button>
            </div>
          </div>
          {open === f.organization_id && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Input className="max-w-md flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you found, e.g. Lagos firm, partner was travelling" />
              <Button size="sm" loading={review.isPending} onClick={() => markChecked(f.organization_id)}>Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
            </div>
          )}
        </div>
      ))}
    </Card>
  )
}
