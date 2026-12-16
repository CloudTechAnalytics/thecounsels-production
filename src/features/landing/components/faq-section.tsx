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
      <dl className="mt-8 divide-y divide-border border-y border-border">
        {faqs.map((f) => (
          <div key={f.q} className="py-5">
            <dt className="font-medium">{f.q}</dt>
            <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.a}</dd>
          </div>
        ))}
      </dl>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
    </section>
  )
}
