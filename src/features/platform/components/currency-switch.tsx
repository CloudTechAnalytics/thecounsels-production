import { cn } from '@/shared/lib/utils'

/** USD / NGN … chips for revenue views that show one currency at a time. */
export function CurrencySwitch({ currencies, value, onChange, className }: {
  currencies: string[]
  value: string
  onChange: (c: string) => void
  className?: string
}) {
  if (currencies.length < 2) return null
  return (
    <div className={cn('inline-flex rounded-md border border-border p-0.5', className)} role="group" aria-label="Currency">
      {currencies.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={cn(
            'rounded px-2.5 py-1 text-xs font-semibold transition-colors',
            c === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {c}
        </button>
      ))}
    </div>
  )
}
