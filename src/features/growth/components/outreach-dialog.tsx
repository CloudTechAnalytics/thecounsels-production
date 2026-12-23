import * as React from 'react'
import { ExternalLink, Linkedin, MessageCircle } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Textarea } from '@/shared/components/ui/textarea'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { useAskAssistant, useLogActivity } from '../hooks/use-growth'

export type OutreachChannel = 'whatsapp' | 'linkedin'

/** wa.me wants digits only, with the country code. Nigerian 080… numbers become 23480…. */
export function waNumber(phone: string | null | undefined): string | null {
  if (!phone) return null
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('0') && d.length === 11) d = '234' + d.slice(1)
  return d.length >= 10 ? d : null
}

const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)

export type WhatsAppTemplateKey = 'asked' | 'intro' | 'followup' | 'own'

/** Ready-made WhatsApp messages. Plain, short, global copy; the link is fine on WhatsApp. */
export const WHATSAPP_TEMPLATES: { key: WhatsAppTemplateKey; label: string; text: (v: { first: string; me: string; firm: string }) => string }[] = [
  {
    key: 'asked',
    label: 'They asked for WhatsApp',
    text: ({ first, me, firm }) =>
      `Hello ${first}, this is ${me} from The Counsel. Thank you for your time earlier. As you asked, here are the details on WhatsApp.\n\nThe Counsel is software that runs a law firm from one place: matters, court dates, clients, documents, billing and staff, on the computer and on the phone.\n\n${firm} can try it free for 30 days: https://www.thecounsels.org\n\nWould a short walkthrough this week suit you?`,
  },
  {
    key: 'intro',
    label: 'First message',
    text: ({ first, me, firm }) =>
      `Hello ${first}, this is ${me} from The Counsel. We make software that helps law firms like ${firm} keep matters, court dates, documents and billing in one place, with reminders so no date is missed.\n\nWould you be open to a 15-minute walkthrough this week?`,
  },
  {
    key: 'followup',
    label: 'Follow-up',
    text: ({ first, me }) =>
      `Hello ${first}, it's ${me} from The Counsel again, following up on my earlier message. I'd be happy to show you how it works in 15 minutes, or you can try it free for 30 days: https://www.thecounsels.org\n\nWhat day and time suits you?`,
  },
  { key: 'own', label: 'Write my own', text: ({ first, me }) => `Hello ${first}, this is ${me} from The Counsel. ` },
]

/**
 * Human-controlled LinkedIn / WhatsApp messages: draft (from the approved
 * template or by hand), then the person sends it from their own account —
 * the app only opens the chat/profile and logs that it was sent.
 */
export function OutreachDialog({
  open,
  onOpenChange,
  channel,
  leadId,
  firmId,
  contact,
  firmName,
  defaultTemplate = 'intro',
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  channel: OutreachChannel
  leadId: string
  firmId: string | null
  contact: { id: string | null; full_name: string; phone: string | null; linkedin_url?: string | null } | null
  /** For the WhatsApp templates ("…law firms like {firm}"). */
  firmName?: string
  defaultTemplate?: WhatsAppTemplateKey
}) {
  const { userId, profile } = useAuth()
  const ask = useAskAssistant()
  const log = useLogActivity()
  const [text, setText] = React.useState('')
  const first = contact?.full_name.trim() ? contact.full_name.trim().split(/\s+/)[0] : 'there'
  const me = profile?.full_name?.trim().split(/\s+/)[0] || 'John'
  const firm = firmName?.trim() || 'your firm'
  const [template, setTemplate] = React.useState<WhatsAppTemplateKey>(defaultTemplate)
  const pickTemplate = (k: WhatsAppTemplateKey) => {
    setTemplate(k)
    setText(WHATSAPP_TEMPLATES.find((t) => t.key === k)!.text({ first, me, firm }))
  }

  React.useEffect(() => {
    if (!open) return
    if (channel === 'whatsapp') pickTemplate(defaultTemplate)
    else setText('')
    if (channel === 'linkedin') {
      ask
        .mutateAsync({ task: 'draft', lead_id: leadId, template_key: 'linkedin_note' })
        .then((r) => setText(r.status === 'no_answer' ? `Hello ${first}, ` : r.text))
        .catch(() => setText(`Hello ${first}, `))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, channel, leadId])

  const wa = waNumber(contact?.phone)
  const target = channel === 'whatsapp' ? (wa ? `https://wa.me/${wa}?text=${encodeURIComponent(text)}` : null) : contact?.linkedin_url ? safeUrl(contact.linkedin_url) : null

  const openAndCopy = async () => {
    if (channel === 'linkedin') {
      try {
        await navigator.clipboard.writeText(text)
        toast.success('Message copied — paste it into LinkedIn')
      } catch {
        toast.message('Copy the message, then paste it into LinkedIn')
      }
    }
    if (target) window.open(target, '_blank', 'noopener,noreferrer')
  }

  const markSent = async () => {
    if (!userId || !text.trim()) return
    try {
      await log.mutateAsync({ lead_id: leadId, firm_id: firmId, contact_id: contact?.id ?? null, type: channel, direction: 'outbound', body: text.trim(), actor_id: userId })
      toast.success('Logged on the lead')
      onOpenChange(false)
    } catch (err) {
      toast.error('Could not log it', { description: errorMessage(err) })
    }
  }

  const Icon = channel === 'whatsapp' ? MessageCircle : Linkedin
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Icon className="h-5 w-5 text-primary" /> {channel === 'whatsapp' ? 'WhatsApp' : 'LinkedIn'} message to {contact?.full_name ?? 'this contact'}</DialogTitle>
          <DialogDescription>
            You send it yourself from {channel === 'whatsapp' ? 'your WhatsApp Business app' : 'your LinkedIn account'}. Nothing is sent automatically.
          </DialogDescription>
        </DialogHeader>
        {channel === 'whatsapp' && (
          <div className="flex flex-wrap gap-1.5">
            {WHATSAPP_TEMPLATES.map((t) => (
              <Button key={t.key} type="button" size="sm" variant={template === t.key ? 'default' : 'outline'} className="h-8" onClick={() => pickTemplate(t.key)}>
                {t.label}
              </Button>
            ))}
          </div>
        )}
        {ask.isPending ? <Skeleton className="h-32" /> : <Textarea rows={channel === 'whatsapp' ? 9 : 7} value={text} onChange={(e) => setText(e.target.value)} />}
        {!target && (
          <p className="text-xs text-warning">
            {channel === 'whatsapp' ? 'No usable phone number on this contact. Add one with the country code.' : 'No LinkedIn profile URL on this contact. Add it to the contact first.'}
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="outline" disabled={!target || !text.trim()} onClick={openAndCopy}>
            <ExternalLink className="h-4 w-4" /> {channel === 'whatsapp' ? 'Open in WhatsApp' : 'Copy & open profile'}
          </Button>
          <Button disabled={!text.trim()} loading={log.isPending} onClick={markSent}>I sent it — log it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
