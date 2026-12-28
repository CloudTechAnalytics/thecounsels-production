/**
 * Website chat for The Counsel's public pages (Counsel Growth AI, Phase 3).
 *
 * Talks only to the growth-webchat Edge Function, which answers from the
 * published Knowledge Base and turns visitors who leave their details (with
 * consent) into leads. Renders nothing until it knows the chat is switched on,
 * and never on the server (prerender) — window/storage are only touched in effects.
 */
import * as React from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, Send, X, CalendarDays, UserRound, Sparkles } from 'lucide-react'
import { env } from '@/shared/config/env'
import { useConsentPrompt } from '@/shared/lib/analytics'
import { cn } from '@/shared/lib/utils'

type Msg = { role: 'visitor' | 'bot'; text: string }
type Mode = 'chat' | 'form'
type FormKind = 'demo' | 'human' | 'enquiry'

const TOKEN_KEY = 'counsel.chat.token'
const MSGS_KEY = 'counsel.chat.messages'
const CONFIG_KEY = 'counsel.chat.config'

const safe = {
  get(store: 'local' | 'session', k: string): string | null {
    try {
      return (store === 'local' ? localStorage : sessionStorage).getItem(k)
    } catch {
      return null
    }
  },
  set(store: 'local' | 'session', k: string, v: string) {
    try {
      ;(store === 'local' ? localStorage : sessionStorage).setItem(k, v)
    } catch {
      /* storage blocked — the chat still works for this page view */
    }
  },
}

function getToken(): string {
  let t = safe.get('local', TOKEN_KEY)
  if (!t || !/^[a-f0-9-]{20,64}$/i.test(t)) {
    t = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-chat`
    safe.set('local', TOKEN_KEY, t)
  }
  return t
}

async function call<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${env.supabaseUrl}/functions/v1/growth-webchat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: env.supabaseAnonKey },
    body: JSON.stringify(payload),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((j as { error?: string }).error ?? 'Something went wrong. Please try again.')
  return j as T
}

const SIZE_OPTIONS = [
  ['', 'Firm size (optional)'],
  ['solo', 'Just me'],
  ['2-5', '2–5 lawyers'],
  ['6-15', '6–15 lawyers'],
  ['16-50', '16–50 lawyers'],
  ['51-200', '51–200 lawyers'],
  ['200+', 'More than 200'],
] as const

const inputCls =
  'w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary'

function ContactForm({ kind, onDone, onCancel }: { kind: FormKind; onDone: (reply: string) => void; onCancel: () => void }) {
  const [f, setF] = React.useState({ name: '', email: '', firm: '', role: '', size_band: '', phone: '', need: '', preferred_time: '', website: '', consent: false })
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }))
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (!f.consent) return setErr('Please tick the box so we can contact you.')
    setBusy(true)
    try {
      const r = await call<{ ok: boolean; reply?: string }>({
        action: 'contact',
        token: getToken(),
        page: window.location.pathname,
        form: { ...f, wants_demo: kind === 'demo', wants_human: kind === 'human' },
      })
      onDone(r.reply ?? 'Thank you. We will be in touch soon.')
    } catch (er) {
      setErr(er instanceof Error ? er.message : 'Could not send. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="space-y-2 p-4">
      <p className="text-sm font-medium">
        {kind === 'demo' ? 'Book a short demo' : kind === 'human' ? 'Talk to our team' : 'Leave your details'}
      </p>
      <p className="text-xs text-muted-foreground">We only use these details to reply to you.</p>
      <input className={inputCls} placeholder="Your name *" value={f.name} onChange={(e) => set('name', e.target.value)} required maxLength={200} autoComplete="name" />
      <input className={inputCls} type="email" placeholder="Work email *" value={f.email} onChange={(e) => set('email', e.target.value)} required maxLength={254} autoComplete="email" />
      <input className={inputCls} placeholder="Law firm" value={f.firm} onChange={(e) => set('firm', e.target.value)} maxLength={200} autoComplete="organization" />
      <div className="grid grid-cols-2 gap-2">
        <input className={inputCls} placeholder="Your role" value={f.role} onChange={(e) => set('role', e.target.value)} maxLength={120} />
        <select className={inputCls} value={f.size_band} onChange={(e) => set('size_band', e.target.value)} aria-label="Firm size">
          {SIZE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <input className={inputCls} placeholder="Phone / WhatsApp (optional)" value={f.phone} onChange={(e) => set('phone', e.target.value)} maxLength={40} autoComplete="tel" />
      <textarea className={inputCls} rows={2} placeholder="What would you like help with?" value={f.need} onChange={(e) => set('need', e.target.value)} maxLength={500} />
      {kind === 'demo' && <input className={inputCls} placeholder="Good days / times for you" value={f.preferred_time} onChange={(e) => set('preferred_time', e.target.value)} maxLength={200} />}
      {/* Honeypot: hidden from people, filled in by bots. */}
      <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={f.website} onChange={(e) => set('website', e.target.value)} />
      <label className="flex items-start gap-2 text-xs text-muted-foreground">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} />
        <span>
          I agree that The Counsel (CloudTech Analytics) may contact me about my enquiry. See our{' '}
          <Link to="/privacy" className="underline underline-offset-2">privacy policy</Link>.
        </span>
      </label>
      {err && <p className="text-xs text-destructive">{err}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground">Back</button>
        <button type="submit" disabled={busy} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {busy ? 'Sending…' : 'Send'}
        </button>
      </div>
    </form>
  )
}

export function ChatWidget() {
  const [config, setConfig] = React.useState<{ enabled: boolean; greeting: string; suggestions: string[] } | null>(null)
  const [open, setOpen] = React.useState(false)
  const [mode, setMode] = React.useState<Mode>('chat')
  const [formKind, setFormKind] = React.useState<FormKind>('enquiry')
  const [msgs, setMsgs] = React.useState<Msg[]>([])
  const [suggestions, setSuggestions] = React.useState<string[]>([])
  const [text, setText] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [sent, setSent] = React.useState(false)
  const endRef = React.useRef<HTMLDivElement>(null)
  // The cookie banner sits along the bottom of the screen until the visitor
  // chooses; keep the chat button above it instead of hidden underneath.
  const cookieBanner = useConsentPrompt()

  // Load config (cached for 10 minutes) — client only.
  React.useEffect(() => {
    if (!env.isSupabaseConfigured) return
    const cached = safe.get('session', CONFIG_KEY)
    if (cached) {
      try {
        const c = JSON.parse(cached)
        if (Date.now() - c.at < 600_000) {
          setConfig(c.data)
          return
        }
      } catch {
        /* refetch */
      }
    }
    call<{ enabled: boolean; greeting: string; suggestions: string[] }>({ action: 'config' })
      .then((data) => {
        setConfig(data)
        safe.set('session', CONFIG_KEY, JSON.stringify({ at: Date.now(), data }))
      })
      .catch(() => setConfig({ enabled: false, greeting: '', suggestions: [] }))
  }, [])

  React.useEffect(() => {
    if (!config?.enabled) return
    const saved = safe.get('session', MSGS_KEY)
    if (saved) {
      try {
        setMsgs(JSON.parse(saved))
        return
      } catch {
        /* start fresh */
      }
    }
    setMsgs([{ role: 'bot', text: config.greeting }])
    setSuggestions(config.suggestions)
  }, [config])

  React.useEffect(() => {
    if (msgs.length) safe.set('session', MSGS_KEY, JSON.stringify(msgs.slice(-40)))
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [msgs, open, mode])

  if (!config?.enabled) return null

  const ask = async (q: string) => {
    const question = q.trim()
    if (!question || busy) return
    setText('')
    setSuggestions([])
    setMsgs((m) => [...m, { role: 'visitor', text: question }])
    setBusy(true)
    try {
      const r = await call<{ reply: string; offer_contact: boolean; suggestions: string[] }>({
        action: 'message',
        token: getToken(),
        text: question,
        page: window.location.pathname,
        referrer: document.referrer,
      })
      setMsgs((m) => [...m, { role: 'bot', text: r.reply }])
      setSuggestions(r.suggestions ?? [])
      if (r.offer_contact) {
        setFormKind('enquiry')
        setMode('form')
      }
    } catch (e) {
      setMsgs((m) => [...m, { role: 'bot', text: e instanceof Error ? e.message : 'Sorry, something went wrong.' }])
    } finally {
      setBusy(false)
    }
  }

  const openForm = (k: FormKind) => {
    setFormKind(k)
    setMode('form')
  }

  return (
    <div className={cn('fixed right-4 z-50 flex flex-col items-end gap-3 transition-[bottom] print:hidden', cookieBanner ? 'bottom-48 sm:bottom-28' : 'bottom-4')}>
      {open && (
        <div
          role="dialog"
          aria-label="Chat with The Counsel"
          className="flex h-[min(560px,calc(100dvh-6rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-2xl"
        >
          <div className="flex items-center justify-between bg-sidebar px-4 py-3 text-sidebar-foreground">
            <div>
              <p className="font-display text-base font-semibold">The Counsel</p>
              <p className="text-xs text-sidebar-muted">Ask about features, pricing or the free trial</p>
            </div>
            <button type="button" aria-label="Close chat" onClick={() => setOpen(false)} className="rounded p-1 text-sidebar-foreground/80 hover:bg-white/10">
              <X className="h-5 w-5" />
            </button>
          </div>

          {mode === 'form' && !sent ? (
            <div className="flex-1 overflow-y-auto">
              <ContactForm
                kind={formKind}
                onCancel={() => setMode('chat')}
                onDone={(reply) => {
                  setSent(true)
                  setMode('chat')
                  setMsgs((m) => [...m, { role: 'bot', text: reply }])
                }}
              />
            </div>
          ) : (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
                {msgs.map((m, i) => (
                  <div key={i} className={cn('flex', m.role === 'visitor' ? 'justify-end' : 'justify-start')}>
                    <p
                      className={cn(
                        'max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed',
                        m.role === 'visitor' ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted',
                      )}
                    >
                      {m.text}
                    </p>
                  </div>
                ))}
                {busy && <p className="text-xs text-muted-foreground">Typing…</p>}
                <div ref={endRef} />
              </div>

              <div className="space-y-2 border-t border-border px-3 py-3">
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((s) => (
                    <button key={s} type="button" onClick={() => void ask(s)} className="rounded-full border border-border px-2.5 py-1 text-xs hover:border-primary">
                      {s}
                    </button>
                  ))}
                  {!sent && (
                    <>
                      <button type="button" onClick={() => openForm('demo')} className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs hover:border-primary">
                        <CalendarDays className="h-3 w-3" /> Book a demo
                      </button>
                      <button type="button" onClick={() => openForm('human')} className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs hover:border-primary">
                        <UserRound className="h-3 w-3" /> Talk to a person
                      </button>
                    </>
                  )}
                  <Link to="/get-started" className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/15">
                    <Sparkles className="h-3 w-3" /> Start free trial
                  </Link>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void ask(text)
                  }}
                  className="flex gap-2"
                >
                  <input
                    className={inputCls}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Type your question…"
                    maxLength={1000}
                    aria-label="Your question"
                  />
                  <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="rounded-md bg-primary px-3 text-primary-foreground disabled:opacity-50">
                    <Send className="h-4 w-4" />
                  </button>
                </form>
                <p className="text-[11px] text-muted-foreground">
                  Answers come from our product information. This chat is stored so we can reply.{' '}
                  <Link to="/privacy" className="underline underline-offset-2">Privacy</Link>
                </p>
              </div>
            </>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close chat' : 'Chat with us'}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-gold transition-transform hover:scale-105"
      >
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
      </button>
    </div>
  )
}
