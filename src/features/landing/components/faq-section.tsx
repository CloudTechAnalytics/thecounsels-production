import { ChevronDown } from 'lucide-react'
import { MaskWords } from '@/features/landing/components/motion-kit'

/** Questions and answers shown on the page and described to search engines
 * and AI answer engines as FAQPage structured data (schema.org). */
export function FaqSection({ heading = 'Questions lawyers ask', faqs }: { heading?: string; faqs: { q: string; a: string }[] }) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }
  return (
    <section className="mx-auto max-w-3xl px-6 py-16">
      <MaskWords as="h2" text={heading} className="font-display text-2xl font-semibold sm:text-3xl" />
      <div className="mt-8 divide-y divide-border border-y border-border">
        {faqs.map((f) => (
          <details key={f.q} name="faq" className="group py-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium marker:content-none">
              {f.q}
              <ChevronDown className="h-4 w-4 shrink-0 text-primary transition-transform duration-300 group-open:rotate-180" />
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
          </details>
        ))}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
    </section>
  )
}
