import * as React from 'react'
import { Download, Printer, FileBarChart } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import type { MatterRow } from '@/features/matters/types'
import { loadMatterReport, matterReportDocument, matterReportPdf, printMatterReport, type MatterReportOptions } from '@/features/matters/lib/matter-report'
import { downloadFile } from '@/features/reports/lib/report-kit'
import { getSignatures, openBlankPrintWindow } from '@/shared/lib/signatures'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { toast } from '@/shared/components/ui/sonner'
import { errorMessage } from '@/shared/lib/errors'

function Option({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 hover:bg-muted/40">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  )
}

/** "Report" on a matter: a branded PDF of where the matter stands. */
export function MatterReportButton({ matter }: { matter: MatterRow }) {
  const { activeMembership, profile, userId } = useAuth()
  const { has } = usePermissions()
  const canBilling = has('billing.view')
  const [open, setOpen] = React.useState(false)
  const [busy, setBusy] = React.useState<'pdf' | 'print' | null>(null)
  const [opts, setOpts] = React.useState<MatterReportOptions>({ notes: true, tasks: true, activity: false, billing: false })

  const build = async () => {
    const data = await loadMatterReport(matter, canBilling && opts.billing)
    const sigs = userId ? await getSignatures([userId]) : {}
    return matterReportDocument(
      matter, data, activeMembership!.organization, { ...opts, billing: canBilling && opts.billing },
      { id: userId ?? '', name: profile?.full_name || profile?.email || 'Staff member', title: activeMembership?.title ?? activeMembership?.role?.name },
      userId ? sigs[userId] : null,
    )
  }

  const download = async () => {
    if (!activeMembership) return
    setBusy('pdf')
    try {
      const { blob, name } = await matterReportPdf(await build(), matter)
      downloadFile(blob, name)
      toast.success('Matter report downloaded')
      setOpen(false)
    } catch (err) {
      toast.error('Could not create the report', { description: errorMessage(err) })
    } finally { setBusy(null) }
  }

  const print = async () => {
    if (!activeMembership) return
    const win = openBlankPrintWindow()
    setBusy('print')
    try {
      printMatterReport(await build(), win)
      setOpen(false)
    } catch (err) {
      win?.close()
      toast.error('Could not create the report', { description: errorMessage(err) })
    } finally { setBusy(null) }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <FileBarChart className="h-4 w-4" /> Report
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Matter report</DialogTitle>
            <DialogDescription>
              A branded report on {matter.matter_number ?? 'this matter'}: details, the court record with outcomes and adjournments, notes and where things stand. Signed by you.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Option checked={opts.notes} onChange={(v) => setOpts((o) => ({ ...o, notes: v }))} title="Case notes" hint="Every note on the matter in full, with who wrote it and when. Untick for a client copy if they’re internal." />
            <Option checked={opts.tasks} onChange={(v) => setOpts((o) => ({ ...o, tasks: v }))} title="Work in progress" hint="Open tasks, who has them and when they’re due." />
            <Option checked={opts.activity} onChange={(v) => setOpts((o) => ({ ...o, activity: v }))} title="Recent activity" hint="The last 15 entries from the matter’s timeline." />
            {canBilling && (
              <Option checked={opts.billing} onChange={(v) => setOpts((o) => ({ ...o, billing: v }))} title="Fees" hint="Time value, invoiced, paid and outstanding. Leave off for client copies if you prefer." />
            )}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={print} disabled={busy !== null}>
              <Printer className="h-4 w-4" /> {busy === 'print' ? 'Preparing…' : 'Print'}
            </Button>
            <Button onClick={download} disabled={busy !== null}>
              <Download className="h-4 w-4" /> {busy === 'pdf' ? 'Creating PDF…' : 'Download PDF'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
