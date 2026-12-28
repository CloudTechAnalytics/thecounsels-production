import type { ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useSeo } from '@/shared/hooks/use-seo'
import { SiteHeader } from '@/features/landing/components/site-header'
import { SiteFooter } from '@/features/landing/components/site-footer'
import { SeoCtaBand } from '@/features/landing/components/seo-cta-band'
import { POSTS, getPost, type PostBlock } from '@/features/blog/posts'
import { AUTHOR, CategoryChip, PostCard, PostMeta } from '@/features/blog/components/post-card'
import { MaskWords, Rise, StaggerGrid } from '@/features/landing/components/motion-kit'

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

const INLINE = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*/g
const linkClass = 'font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary'

/** Renders **bold** and [text](href) inside block text. Everything else stays plain text. */
function Inline({ text }: { text: string }) {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0
    if (at > last) out.push(text.slice(last, at))
    if (m[1] !== undefined) {
      const href = m[2]
      out.push(
        href.startsWith('/') ? (
          <Link key={at} to={href} className={linkClass}>{m[1]}</Link>
        ) : (
          <a key={at} href={href} className={linkClass}>{m[1]}</a>
        ),
      )
    } else {
      // Recurse so a link can sit inside bold.
      out.push(<strong key={at} className="font-semibold text-foreground"><Inline text={m[3]} /></strong>)
    }
    last = at + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return <>{out}</>
}

function Block({ block }: { block: PostBlock }) {
  switch (block.type) {
    case 'h2':
      return (
        <h2 id={slugify(block.text)} className="mt-10 scroll-mt-6 font-display text-2xl font-semibold">
          {block.text}
        </h2>
      )
    case 'h3':
      return (
        <h3 id={slugify(block.text)} className="mt-8 scroll-mt-6 font-display text-xl font-semibold">
          {block.text}
        </h3>
      )
    case 'p':
      return (
        <p className="mt-4 text-base leading-[1.8] text-foreground/90">
          <Inline text={block.text} />
        </p>
      )
    case 'ul':
      return (
        <ul className="mt-4 list-disc space-y-2 pl-6 text-base leading-[1.8] text-foreground/90">
          {block.items.map((item, n) => (
            <li key={n}>
              <Inline text={item} />
            </li>
          ))}
        </ul>
      )
    case 'ol':
      return (
        <ol className="mt-4 list-decimal space-y-2 pl-6 text-base leading-[1.8] text-foreground/90">
          {block.items.map((item, n) => (
            <li key={n}>
              <Inline text={item} />
            </li>
          ))}
        </ol>
      )
    case 'quote':
      return (
        <blockquote className="mt-8 border-l-4 border-primary bg-primary/5 px-6 py-4 font-display text-xl italic leading-snug">
          {block.text}
        </blockquote>
      )
    case 'table': {
      const cell = (c: number) =>
        `px-4 py-2.5 align-top ${block.align?.[c] === 'right' ? 'text-right tabular-nums whitespace-nowrap' : 'text-left'}`
      return (
        <div className="mt-6 overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-[0.95rem] leading-relaxed text-foreground/90">
            <thead className="bg-card">
              <tr>
                {block.head.map((h, c) => (
                  <th key={c} scope="col" className={`${cell(c)} font-semibold text-foreground`}>
                    {h ? <Inline text={h} /> : <span className="sr-only">Item</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t border-border">
                  {row.map((v, c) =>
                    c === 0 ? (
                      <th key={c} scope="row" className={`${cell(c)} font-normal`}>
                        <Inline text={v} />
                      </th>
                    ) : (
                      <td key={c} className={cell(c)}>
                        <Inline text={v} />
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
  }
}

/** One article at /blog/:slug. Unknown slugs fall back to the blog index. */
export function BlogPostPage() {
  const { slug } = useParams()
  const post = getPost(slug)

  useSeo({
    title: post ? (post.seoTitle ?? (post.title.length <= 46 ? `${post.title} | The Counsel` : post.title)) : 'The Counsel Journal',
    description: post?.excerpt ?? 'Practice management articles for law firms.',
    canonicalPath: post ? `/blog/${post.slug}` : '/blog',
  })

  if (!post) return <Navigate to="/blog" replace />

  const headings = post.body.filter((b): b is Extract<PostBlock, { type: 'h2' }> => b.type === 'h2')
  const more = POSTS.filter((p) => p.slug !== post.slug && p.category === post.category)
    .concat(POSTS.filter((p) => p.slug !== post.slug && p.category !== post.category))
    .slice(0, 3)

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: post.title,
            description: post.excerpt,
            image: `https://www.thecounsels.org${post.cover}`,
            datePublished: post.date,
            dateModified: post.date,
            author: { '@type': 'Organization', name: 'The Counsel', url: 'https://www.thecounsels.org/' },
            publisher: { '@type': 'Organization', name: 'CloudTech Analytics', url: 'https://www.thecounsels.org/' },
            mainEntityOfPage: `https://www.thecounsels.org/blog/${post.slug}`,
          }),
        }}
      />

      <main>
        <article className="mx-auto max-w-[100rem] lg:px-10 px-6 pb-16 pt-12">
          <Link
            to="/blog"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" /> All articles
          </Link>

          <header className="mx-auto mt-6 max-w-3xl text-center">
            <CategoryChip category={post.category} />
            <MaskWords as="h1" play text={post.title} className="mt-4 font-display text-[2.1rem] font-semibold leading-tight sm:text-5xl lg:text-6xl" />
            <Rise as="p" delay={0.35} className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">{post.excerpt}</Rise>
            <div className="mt-5 flex justify-center">
              <PostMeta post={post} />
            </div>
          </header>

          <img
            src={post.cover}
            alt=""
            width={1200}
            height={675}
            className="mx-auto mt-10 aspect-video w-full max-w-4xl rounded-2xl border border-border object-cover shadow-card"
          />

          <div className="mx-auto mt-10 grid max-w-4xl gap-10 lg:max-w-5xl lg:grid-cols-[1fr_15rem]">
            <div className="max-w-3xl">
              {post.body.map((b, i) => (
                <Block key={i} block={b} />
              ))}

              <div className="mt-12 flex items-center gap-4 rounded-xl border border-border bg-card p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/15 font-display text-lg font-semibold text-primary">
                  C
                </div>
                <div>
                  <p className="text-sm font-semibold">{AUTHOR}</p>
                  <p className="text-sm text-muted-foreground">
                    Practical notes for law firms from the team building The Counsel.
                  </p>
                </div>
              </div>
            </div>

            {headings.length > 1 && (
              <aside className="hidden lg:block">
                <nav aria-label="In this article" className="sticky top-8 rounded-xl border border-border bg-card p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    In this article
                  </p>
                  <ul className="mt-3 space-y-2.5 text-sm">
                    {headings.map((h) => (
                      <li key={h.text}>
                        <a
                          href={`#${slugify(h.text)}`}
                          className="text-muted-foreground transition-colors hover:text-primary"
                        >
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              </aside>
            )}
          </div>
        </article>

        {more.length > 0 && (
          <section className="border-t border-border bg-card/40">
            <div className="mx-auto max-w-[100rem] lg:px-10 px-6 py-16">
              <MaskWords as="h2" text="Keep reading" className="font-display text-2xl font-semibold" />
              <StaggerGrid className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {more.map((p) => (
                  <PostCard key={p.slug} post={p} />
                ))}
              </StaggerGrid>
            </div>
          </section>
        )}

        <SeoCtaBand heading="Run your firm on one system" />
      </main>

      <SiteFooter />
    </div>
  )
}
