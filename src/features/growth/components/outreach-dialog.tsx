import * as React from 'react'
import { ExternalLink, Linkedin, MessageCircle } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Textarea } from '@/shared/components/ui/textarea'
import { Input } from '@/shared/components/ui/input'
import { phoneKind, whatsappTarget } from '../lib/phone-kind'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'
import { useAskAssistant, useLogActivity, useSetLeadWhatsapp } from '../hooks/use-growth'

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

/** A short video that works on a phone (Ad A "Your law firm runs on group chats?"). */
const WA_VIDEO = 'https://youtube.com/shorts/2nW8erOckMA'

/** "Good morning/afternoon/evening" by the sender's clock. */
function greeting(now = new Date()): string {
  const h = now.getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** The next two working days, e.g. ["Thursday", "Friday"] (never today). */
export function nextTwoWorkdays(now = new Date()): [string, string] {
  const out: string[] = []
  const d = new Date(now)
  while (out.length < 2) {
    d.setDate(d.getDate() + 1)
    const day = d.getDay()
    if (day !== 0 && day !== 6) out.push(d.toLocaleDateString('en-US', { weekday: 'long' }))
  }
  return [out[0], out[1]]
}

type TemplateVars = { first: string; me: string; firm: string }

/**
 * Ready-made WhatsApp messages. Each one says what problem goes away, gives
 * something to look at on a phone, and ends with a question that takes one
 * word to answer (two set times). Only real features; global copy.
 */
export const WHATSAPP_TEMPLATES: { key: WhatsAppTemplateKey; label: string; text: (v: TemplateVars) => string }[] = [
  {
    key: 'asked',
    label: 'They asked for WhatsApp',
    text: ({ first, me, firm }) => {
      const [a, b] = nextTwoWorkdays()
      return [
        `${greeting()} ${first},`,
        `This is ${me} from The Counsel. Thank you for speaking with me earlier. As promised, here are the details.`,
        `The Counsel is practice management software for law firms. With it, ${firm} gets:`,
        [
          '• Every matter in one place, with its client, documents, deadlines and status',
          '• One firm calendar for court dates, with reminders by email and WhatsApp before each hearing',
          '• Time recorded as the work is done, approved, and turned into invoices',
          '• Tasks with an owner and a due date, so nobody has to chase',
          '• It works on the computer and on the phone',
        ].join('\n'),
        `It is one price for the whole firm, not per lawyer, and you can try it free for 30 days: https://www.thecounsels.org`,
        `Here is a 2-minute look: ${WA_VIDEO}`,
        `I'd be glad to walk you through it in 15 minutes. Would ${a} at 11am or ${b} at 2pm suit you?`,
      ].join('\n\n')
    },
  },
  {
    key: 'intro',
    label: 'First message',
    text: ({ first, me, firm }) => {
      const [a, b] = nextTwoWorkdays()
      return [
        `${greeting()} ${first},`,
        `My name is ${me}, from The Counsel. We make practice management software for law firms.`,
        `Most firms we speak with keep court dates in diaries, files in email and billing in spreadsheets, and things slip through. The Counsel puts ${firm}'s matters, court dates, documents, time and invoices in one place, with reminders before every hearing.`,
        `Here is a 2-minute look: ${WA_VIDEO}`,
        `Would you be open to a 15-minute walkthrough? ${a} at 11am or ${b} at 2pm?`,
      ].join('\n\n')
    },
  },
  {
    key: 'followup',
    label: 'Follow-up',
    text: ({ first, me }) => {
      const [a, b] = nextTwoWorkdays()
      return [
        `Hello ${first}, it's ${me} from The Counsel again.`,
        `In case my earlier message got buried: The Counsel keeps your matters, court dates, documents and billing in one place, and your whole team can try it free for 30 days: https://www.thecounsels.org`,
        `If now isn't a good time, just say so and I won't keep messaging. Otherwise, would a 15-minute call on ${a} or ${b} work for you?`,
      ].join('\n\n')
    },
  },
  { key: 'own', label: 'Write my own', text: ({ first, me }) => `${greeting()} ${first}, this is ${me} from The Counsel. ` },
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
  savedWhatsapp = null,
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
  /** The mobile / WhatsApp number they gave us (growth.leads.whatsapp). */
  savedWhatsapp?: string | null
}) {
  const { userId, profile } = useAuth()
  const ask = useAskAssistant()
  const log = useLogActivity()
  const saveWa = useSetLeadWhatsapp()
  const listed = contact?.phone ?? null
  const listedIsLandline = !savedWhatsapp && phoneKind(listed) === 'landline'
  const [number, setNumber] = React.useState('')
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
    setNumber(whatsappTarget(savedWhatsapp, listed) ?? '')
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

  const wa = waNumber(channel === 'whatsapp' ? number : contact?.phone)
  const target = channel === 'whatsapp' ? (wa ? `https://wa.me/${wa}?text=${encodeURIComponent(text)}` : null) : contact?.linkedin_url ? safeUrl(contact.linkedin_url) : null

  const openAndCopy = async () => {
    if (channel === 'whatsapp') {
      // Open first (a pop-up must follow the click directly), then keep a new
      // number they gave us on the lead for next time.
      if (target) window.open(target, '_blank', 'noopener,noreferrer')
      if (number.trim() && number.trim() !== (savedWhatsapp ?? '').trim()) {
        saveWa.mutate(
          { leadId, number },
          {
            onSuccess: () => toast.success('WhatsApp number saved on the lead'),
            onError: (err) => toast.error('Number not saved', { description: errorMessage(err) }),
          },
        )
      }
      return
    }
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
          <div className="space-y-1.5">
            <label className="text-xs font-medium" htmlFor="wa-number">Their WhatsApp number</label>
            <Input id="wa-number" type="tel" inputMode="tel" placeholder="+234 803 123 4567" value={number} onChange={(e) => setNumber(e.target.value)} />
            {listedIsLandline && !number.trim() ? (
              <p className="text-xs text-warning">
                {listed} is the office landline, which can't receive WhatsApp. Ask for a mobile on the call and enter it here; it's saved on the lead.
              </p>
            ) : savedWhatsapp && number.trim() === savedWhatsapp.trim() ? (
              <p className="text-xs text-muted-foreground">The number they gave us.</p>
            ) : (
              <p className="text-xs text-muted-foreground">Use the full number with the country code. A new number is saved on the lead when you open WhatsApp.</p>
            )}
          </div>
        )}
        {channel === 'whatsapp' && (
          <div className="flex flex-wrap gap-1.5">
            {WHATSAPP_TEMPLATES.map((t) => (
              <Button key={t.key} type="button" size="sm" variant={template === t.key ? 'default' : 'outline'} className="h-8" onClick={() => pickTemplate(t.key)}>
                {t.label}
              </Button>
            ))}
          </div>
        )}
        {ask.isPending ? <Skeleton className="h-32" /> : <Textarea rows={channel === 'whatsapp' ? 14 : 7} value={text} onChange={(e) => setText(e.target.value)} />}
        {!target && channel !== 'whatsapp' && (
          <p className="text-xs text-warning">
            No LinkedIn profile URL on this contact. Add it to the contact first.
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
