import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { APP } from '@/shared/config/env'
import { CounselMark } from '@/shared/components/counsel-mark'
import { ThemeToggle } from '@/shared/components/theme-toggle'

/**
 * Two-panel page: dark brand panel on the left (from 1024px), the task on
 * the right. Used by /get-started (choose a door) and /start (choose where
 * to go after signing in). On phones only the right side shows, logo on top.
 */
export function SplitShell({
  headline,
  text,
  children,
  logoTo = '/',
}: {
  headline: ReactNode
  text?: ReactNode
  children: ReactNode
  logoTo?: string
}) {
  return (
    <div className="relative grid min-h-screen lg:grid-cols-2">
      <ThemeToggle className="absolute right-4 top-4 z-10" />

      <div className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{ backgroundImage: 'radial-gradient(60rem 60rem at 80% -10%, hsl(var(--sidebar-accent) / 0.5), transparent 60%)' }}
        />
        <Link to={logoTo} className="relative flex items-center gap-3 transition-opacity hover:opacity-80">
          <CounselMark className="h-11 w-11" />
          <p className="font-display text-lg font-semibold">{APP.product}</p>
        </Link>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="relative max-w-md"
        >
          <h2 className="font-display text-4xl font-semibold leading-tight xl:text-5xl">{headline}</h2>
          {text && <p className="mt-4 text-sm leading-relaxed text-sidebar-muted">{text}</p>}
        </motion.div>
        <p className="relative text-xs text-sidebar-muted">© {new Date().getFullYear()} {APP.brand}</p>
      </div>

      <div className="flex items-center justify-center px-5 py-10 sm:px-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="w-full max-w-md"
        >
          <Link to={logoTo} className="mb-8 flex items-center justify-center gap-2.5 transition-opacity hover:opacity-80 lg:hidden">
            <CounselMark className="h-9 w-9" />
            <p className="font-display text-lg font-semibold">{APP.product}</p>
          </Link>
          {children}
        </motion.div>
      </div>
    </div>
  )
}

/** A choice card: chip, title, line of text, optional note, one button. */
export function ChoiceCard({
  chip,
  icon: Icon,
  title,
  text,
  note,
  action,
}: {
  chip: string
  icon: React.ComponentType<{ className?: string }>
  title: string
  text: string
  note?: ReactNode
  action: ReactNode
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 text-left shadow-sm transition-colors hover:border-primary/40">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium">
        <Icon className="h-3.5 w-3.5 text-primary" /> {chip}
      </span>
      <h2 className="mt-2.5 font-display text-xl font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      {note && <p className="mt-2 text-sm font-medium text-primary">{note}</p>}
      <div className="mt-4">{action}</div>
    </div>
  )
}
