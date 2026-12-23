import * as React from 'react'
import { format } from 'date-fns'
import { ChevronDown, Phone } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'
import type { CallListRow } from '@/shared/types/growth.types'
import { useFirm, useLead } from '../hooks/use-growth'
import { telHref } from './log-call-dialog'

/**
 * A call guide written for THIS firm: what we know before dialling, then
 * what to say, step by step. Spoken to the firm (whoever picks up), never
 * to a named person we may not have. Every product fact and price here comes
 * from the published Knowledge Base ("What The Counsel does", "Plans and
 * prices", the objection notes); change them there and here together.
 */

type Topic = 'dates' | 'billing' | 'staff' | 'documents'

/** Map the lead's recorded pain points onto the 3 + 1 talk tracks. */
function topicOf(pains: string[]): Topic | null {
  const p = pains.join(' ').toLowerCase()
  if (/hearing|court|date|adjourn/.test(p)) return 'dates'
  if (/bill|invoice|unbilled|time/.test(p)) return 'billing'
  if (/hr|leave|payroll|staff|appraisal/.test(p)) return 'staff'
  if (/document|email|drive/.test(p)) return 'documents'
  return null
}

const TRACKS: Record<Topic, { label: string; ask: string; say: string[] }> = {
  dates: {
    label: '1 · Court dates',
    ask: 'How does the firm keep track of hearing dates and adjournments today? Who updates everyone when a date moves?',
    say: [
      'With The Counsel, each hearing is recorded on the case itself: the court, the judge, the courtroom, the date and the outcome.',
      'Everyone in the firm sees the same date, so when it moves, it moves for everybody. Reminders go out before the day, and there is a firm calendar.',
    ],
  },
  billing: {
    label: '2 · Unbilled hours',
    ask: 'How does the firm record time spent on a matter today, and how do those hours become an invoice?',
    say: [
      'In The Counsel, lawyers log time and expenses against the case as they work.',
      'Unbilled work turns into a numbered invoice in a few clicks, payments are recorded, and you always see what is earned, collected and still owed.',
    ],
  },
  staff: {
    label: '3 · Staff admin',
    ask: 'How are leave requests and staff records handled today: paper, Excel, WhatsApp?',
    say: [
      'The Counsel has an HR workspace: staff records, departments, leave and HR requests, from the Professional plan.',
      'On the Business plan it also runs appraisals, payroll and payslips, so the firm and the HR side live in one place.',
    ],
  },
  documents: {
    label: 'Documents',
    ask: 'When someone needs a filing or a contract, where do they look for it today?',
    say: [
      'In The Counsel, contracts, filings and evidence are stored against the case in private storage.',
      'So finding a document never means searching through someone’s email.',
    ],
  },
}

/** The plan that fits, from the Knowledge Base price list. */
function planFor(people: number | null): string | null {
  if (!people) return null
  if (people <= 3) return 'Basic at ₦15,000 a month for the whole firm (up to 3 users)'
  if (people <= 10) return 'Professional at ₦50,000 a month for the whole firm (up to 10 users)'
  if (people <= 25) return 'Business at ₦100,000 a month for the whole firm (up to 25 users)'
  return 'Enterprise, priced for the firm (more than 25 users)'
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

const Say = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-md border-l-4 border-primary bg-primary/5 px-3 py-2 text-[15px] leading-relaxed">“{children}”</p>
)
const Tip = ({ children }: { children: React.ReactNode }) => <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>

function Step({ n, title, children, open, onToggle }: { n: number; title: string; children: React.ReactNode; open: boolean; onToggle: () => void }) {
  return (
    <li className="rounded-lg border">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
        <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold', open ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{n}</span>
        <span className="flex-1 text-sm font-semibold">{title}</span>
        <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="space-y-2 px-3 pb-3">{children}</div>}
    </li>
  )
}

export function CallGuide({ call }: { call: CallListRow }) {
  const { profile } = useAuth()
  const { data: lead } = useLead(call.lead_id)
  const { data: firm } = useFirm(lead?.firm?.id)
  const me = (profile?.full_name ?? '').trim().split(/\s+/)[0] || 'your name'
  const F = call.firm_name
  const where = call.city ?? firm?.city ?? null
  const pains = lead?.pain_points ?? []
  const known = topicOf(pains)
  const [topic, setTopic] = React.useState<Topic | null>(known)
  const [step, setStep] = React.useState(1)
  React.useEffect(() => { setTopic(known); setStep(1) }, [call.lead_id, known])
  const people = firm?.lawyer_count ?? lead?.expected_seats ?? null
  const plan = planFor(people)
  const emailed = call.last_email_at ? format(new Date(call.last_email_at), 'd MMMM') : null
  const called = call.last_call_at ? format(new Date(call.last_call_at), 'd MMMM') : null
  const toggle = (n: number) => setStep(step === n ? 0 : n)

  return (
    <div className="space-y-3">
      {/* What we know: read this, don't read it out. */}
      <div className="rounded-lg bg-muted/50 p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold leading-snug">{F}</p>
            <p className="text-xs text-muted-foreground">{[where, firm?.practice_areas?.length ? firm.practice_areas.join(', ') : null, people ? `${people} lawyers` : null].filter(Boolean).join(' · ') || 'No details recorded yet'}</p>
          </div>
          <Button asChild size="sm" className="shrink-0"><a href={telHref(call.phone)}><Phone className="h-3.5 w-3.5" /> Call</a></Button>
        </div>
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          <li>Why now: <span className="text-foreground">{call.reason}</span></li>
          {emailed && <li>We emailed them on {emailed}.</li>}
          {called && <li>Last called {called}.</li>}
          {call.contact_name && <li>Named contact: {call.contact_name}{call.job_title ? `, ${call.job_title}` : ''} (they may not be the one who answers).</li>}
          {pains.length > 0 && <li>They told us: <span className="text-foreground">{pains.join('; ')}</span></li>}
          {firm?.website && <li>Website: {firm.website.replace(/^https?:\/\//, '')}</li>}
        </ul>
        {(lead?.research_notes || firm?.notes) && (
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer text-primary">Our notes on this firm</summary>
            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{[lead?.research_notes, firm?.notes].filter(Boolean).join('\n\n')}</p>
          </details>
        )}
      </div>

      <ol className="space-y-2">
        <Step n={1} title="Greet the firm" open={step === 1} onToggle={() => toggle(1)}>
          <Say>{greeting()}, is this {F}?</Say>
          <Say>My name is {me}, I’m calling from The Counsel. We make software for law firms{where ? ` here in ${where}` : ''}. Please, who am I speaking with?</Say>
          <Tip>Write down their name and use it from here on. Smile while you talk: it can be heard.</Tip>
          <Button size="sm" variant="outline" onClick={() => setStep(2)}>Next</Button>
        </Step>

        <Step n={2} title="Ask for the person who runs the firm" open={step === 2} onToggle={() => toggle(2)}>
          <Say>Thank you. I’d like to speak with whoever looks after how the firm runs: the principal partner, the head of chambers or the office manager. Is that you, or could you kindly connect me?</Say>
          <Tip>If they put you through, start step 1 again with the new person. If that person isn’t available:</Tip>
          <Say>No problem at all. Could you let them know {me} from The Counsel called? When is a good time to call back, and is there an email or a WhatsApp number I can send a short note to?</Say>
          <Tip>Log it as “Call back later” with the time they give you, and add the email to the notes.</Tip>
          <Button size="sm" variant="outline" onClick={() => setStep(3)}>I’m speaking to the right person</Button>
        </Step>

        <Step n={3} title="Say why you’re calling" open={step === 3} onToggle={() => toggle(3)}>
          {emailed ? (
            <Say>I’m following up on an email we sent {F} on {emailed}. I’ll be quick: do you have two minutes?</Say>
          ) : (
            <Say>I’ll be quick: do you have two minutes?</Say>
          )}
          <Tip>If not: “When is better?” Log “Call back later”.</Tip>
          <Say>The Counsel is software that runs a law firm from one place: your cases, court dates, clients, documents, billing and staff. Firms like {F} use it so nobody has to ask where a case stands or chase a date on WhatsApp.</Say>
          <Button size="sm" variant="outline" onClick={() => setStep(4)}>Next</Button>
        </Step>

        <Step n={4} title="Ask one question, then listen" open={step === 4} onToggle={() => toggle(4)}>
          {known ? (
            <Say>When we last spoke, {F} mentioned {pains[0].toLowerCase()}. Is that still the biggest headache?</Say>
          ) : (
            <Say>Which takes up most of {F}’s time: one, court dates and adjournments that keep shifting; two, hours worked that never make it onto an invoice; or three, staff admin like leave and payroll?</Say>
          )}
          <Tip>Pick what they said. Let them talk; don’t interrupt.</Tip>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(TRACKS) as Topic[]).map((t) => (
              <Button key={t} size="sm" variant={topic === t ? 'default' : 'outline'} onClick={() => { setTopic(t); setStep(5) }}>{TRACKS[t].label}</Button>
            ))}
          </div>
        </Step>

        <Step n={5} title="Show how it helps them" open={step === 5} onToggle={() => toggle(5)}>
          {topic ? (
            <>
              <Tip>First ask, and listen:</Tip>
              <Say>{TRACKS[topic].ask}</Say>
              <Tip>Then:</Tip>
              {TRACKS[topic].say.map((s) => <Say key={s}>{s}</Say>)}
              <Say>And it’s all in one place: cases, clients, court dates, documents, billing and staff, so {F} isn’t paying for several tools.</Say>
            </>
          ) : (
            <Tip>Go back to step 4 and choose what they said.</Tip>
          )}
          <Say>Roughly how many people work at {F}, lawyers and staff together?</Say>
          <Button size="sm" variant="outline" onClick={() => setStep(6)}>Next</Button>
        </Step>

        <Step n={6} title="Make the offer" open={step === 6} onToggle={() => toggle(6)}>
          <Say>Could I show you how it works for {F} in 15 minutes this week? What day suits you?</Say>
          <Tip>Yes → log “Wants a demo” and write the day and time in the notes. Not ready for a demo:</Tip>
          <Say>Then you can try it free for 30 days, no card needed, at thecounsels.org. Shall I email {F} the link?</Say>
          <Tip>Yes → confirm the email address, log “Spoke to them”.</Tip>
          <Say>And what’s the best mobile or WhatsApp number to send the details to?</Say>
          <Tip>Always ask: the number on the list is usually the office landline, which has no WhatsApp. Type it into “Their mobile / WhatsApp number” when you log the call.</Tip>
          <Tip>
            If they ask the price: it’s per firm, not per person, in naira.{' '}
            {plan ? <>For {people} people that’s <strong className="text-foreground">{plan}</strong>. </> : 'Ask how many people first: up to 3 is ₦15,000 a month, up to 10 is ₦50,000, up to 25 is ₦100,000. '}
            Paying yearly gives two months free. Never offer a discount on the call.
          </Tip>
          <Button size="sm" variant="outline" onClick={() => setStep(7)}>Next</Button>
        </Step>

        <Step n={7} title="If they push back" open={step === 7} onToggle={() => toggle(7)}>
          <p className="text-xs font-semibold">“We already use something.”</p>
          <Say>That’s good to hear. What do you like about it, and what do you wish it did better?</Say>
          <Tip>Never criticise the other product. If true for them: The Counsel covers cases, court dates, billing and HR in one place, priced per firm, and the trial is free.</Tip>
          <p className="text-xs font-semibold">“It’s too expensive.”</p>
          <Say>It’s priced for the whole firm, not per person. What does one missed court date or one unbilled week cost {F}?</Say>
          <p className="text-xs font-semibold">“Not now.”</p>
          <Say>Understood, thank you for telling me. Would it be all right if I checked back in a few months? The free trial is there whenever it suits you.</Say>
          <Tip>Log “Not interested” and write “OK to check back in 3 months” in the notes if they agreed. If they ask not to be called again, log “Asked not to be called”: they will never be contacted again.</Tip>
          <p className="text-xs font-semibold">“Is our data safe?”</p>
          <Say>Each firm’s data is kept completely separate from every other firm’s, each person only sees what their role allows, and documents are in private storage, not public links.</Say>
          <Tip>Don’t promise anything else (hosting, certifications) until it’s in the Knowledge Base.</Tip>
        </Step>

        <Step n={8} title="Close and log it" open={step === 8} onToggle={() => toggle(8)}>
          <Say>Thank you for your time. I’ll send you the details on WhatsApp now, and a short email to {F}. Have a great day.</Say>
          <Tip>Tap “Log call” straight away, while it’s fresh. The next step is set for you.</Tip>
        </Step>
      </ol>
      <Badge variant="muted" className="font-normal">Facts and prices come from the Knowledge Base</Badge>
    </div>
  )
}
