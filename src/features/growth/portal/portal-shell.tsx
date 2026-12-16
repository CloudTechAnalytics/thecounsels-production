import * as React from 'react'
import { Link } from 'react-router-dom'
import { CounselMark } from '@/shared/components/counsel-mark'
import { useNoIndexWhenActive } from '@/shared/hooks/use-seo'

/** Letterhead-style frame for the public partner pages (not indexed). */
export function PortalShell({ title, kicker, children }: { title: string; kicker: string; children: React.ReactNode }) {
  useNoIndexWhenActive(true)
  React.useEffect(() => {
    const prev = document.title
    document.title = `${title} | The Counsel`
    return () => {
      document.title = prev
    }
  }, [title])
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b-2 border-primary/70 bg-card">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-4">
          <Link to="/" className="flex items-center gap-2.5">
            <CounselMark variant="small" className="h-8 w-8" />
            <span className="font-display text-lg font-semibold tracking-wide">The Counsel</span>
          </Link>
          <span className="text-right text-[11px] leading-tight text-muted-foreground">CloudTech Analytics<br />thecounsels.org</span>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8 sm:py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">{kicker}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl">{title}</h1>
        <div className="mt-6">{children}</div>
      </main>
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        CloudTech Analytics · The Counsel · <Link to="/privacy" className="hover:text-primary">Privacy</Link>
      </footer>
    </div>
  )
}
