import * as React from 'react'
import { Briefcase, HelpCircle, Users2 } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { readStartChoice, saveStartChoice, useWorkspaceAccess, type StartChoice } from '@/features/workspace-choice/workspace-choice'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { cn } from '@/shared/lib/utils'

const OPTIONS: { value: StartChoice | null; label: string; icon: typeof Briefcase }[] = [
  { value: null, label: 'Ask me', icon: HelpCircle },
  { value: 'practice', label: 'Practice', icon: Briefcase },
  { value: 'hr', label: 'HR & Finance', icon: Users2 },
]

/** Where signing in takes this person on this device (only shown to people
 * who use both the practice and HR & Finance). */
export function StartPageCard() {
  const { userId } = useAuth()
  const access = useWorkspaceAccess()
  const [choice, setChoice] = React.useState<StartChoice | null>(() => readStartChoice(userId))
  if (!access.both) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">After signing in</CardTitle>
        <p className="text-sm text-muted-foreground">Where The Counsel opens on this device.</p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-3 gap-3">
          {OPTIONS.map(({ value, label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                saveStartChoice(userId, value)
                setChoice(value)
              }}
              className={cn(
                'flex flex-col items-center gap-2 rounded-lg border px-3 py-4 text-sm font-medium transition-colors',
                choice === value
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground',
              )}
            >
              <Icon className="h-5 w-5" />
              {label}
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
