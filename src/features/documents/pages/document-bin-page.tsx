import * as React from 'react'
import { Link } from 'react-router-dom'
import { differenceInCalendarDays, format } from 'date-fns'
import { ArrowLeft, FileText, RotateCcw, Trash2 } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { useDocumentBin, usePurgeDocument, useRestoreDocument } from '@/features/documents/hooks/use-documents'
import type { BinDocument } from '@/features/documents/services/documents.service'
import { PageHeader } from '@/shared/components/page-header'
import { Card } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { formatStorage } from '@/shared/lib/format'
import { toast } from '@/shared/components/ui/sonner'

/** /documents/bin: deleted documents, kept for 30 days before they go for good. */
export function DocumentBinPage() {
  const { activeOrgId } = useAuth()
  const { data, isLoading } = useDocumentBin(activeOrgId)
  const restore = useRestoreDocument(activeOrgId)
  const purge = usePurgeDocument(activeOrgId)
  const [toPurge, setToPurge] = React.useState<BinDocument | null>(null)
  const [emptying, setEmptying] = React.useState(false)
  const [busy, setBusy] = React.useState<string | null>(null)

  const removable = (data ?? []).filter((d) => d.can_restore)

  const doRestore = async (d: BinDocument) => {
    setBusy(d.id)
    try {
      await restore.mutateAsync(d)
      toast.success('Document restored', { description: d.display_name })
    } catch (err) {
      toast.error('Could not restore', { description: err instanceof Error ? err.message : undefined })
    } finally {
      setBusy(null)
    }
  }

  const left = (d: BinDocument) => Math.max(0, differenceInCalendarDays(new Date(d.purge_on), new Date()))

  return (
    <div>
      <Link to="/documents" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Documents
      </Link>
      <PageHeader
        title="Recycle bin"
        description="Deleted documents stay here for 30 days. Restore one to put it back where it was, or delete it forever."
        actions={
          removable.length > 0 ? (
            <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setEmptying(true)}>
              <Trash2 className="h-4 w-4" /> Empty bin
            </Button>
          ) : undefined
        }
      />

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        ) : data && data.length > 0 ? (
          <ul className="divide-y divide-border">
            {data.map((d) => (
              <li key={d.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <FileText className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{d.display_name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[d.matter_number ?? 'General', d.size_bytes != null ? formatStorage(d.size_bytes) : null].filter(Boolean).join(' · ')}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Deleted {format(new Date(d.deleted_at), 'MMM d, yyyy')}
                      {d.deleted_by_name ? ` by ${d.deleted_by_name}` : ''} · {left(d) === 0 ? 'goes today' : `${left(d)} day${left(d) === 1 ? '' : 's'} left`}
                    </p>
                  </div>
                </div>
                {d.can_restore && (
                  <div className="flex shrink-0 gap-2 pl-[3.25rem] sm:pl-0">
                    <Button variant="outline" size="sm" loading={busy === d.id} onClick={() => doRestore(d)}>
                      <RotateCcw className="h-4 w-4" /> Restore
                    </Button>
                    <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setToPurge(d)}>
                      <Trash2 className="h-4 w-4" /> Delete forever
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/12 text-primary">
              <Trash2 className="h-7 w-7" />
            </span>
            <p className="font-display text-lg font-semibold">The recycle bin is empty</p>
            <p className="max-w-sm text-sm text-muted-foreground">Documents you delete come here first, so a mistake can be undone.</p>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(toPurge)}
        onOpenChange={(o) => !o && setToPurge(null)}
        title="Delete forever"
        destructive
        confirmLabel="Delete forever"
        loading={purge.isPending}
        description={<>This permanently removes <strong>{toPurge?.display_name}</strong>. It can’t be undone.</>}
        onConfirm={async () => {
          if (!toPurge) return
          try {
            await purge.mutateAsync(toPurge)
            toast.success('Deleted forever')
            setToPurge(null)
          } catch (err) {
            toast.error('Could not delete', { description: err instanceof Error ? err.message : undefined })
          }
        }}
      />

      <ConfirmDialog
        open={emptying}
        onOpenChange={setEmptying}
        title="Empty the recycle bin"
        destructive
        confirmLabel="Delete all forever"
        loading={purge.isPending}
        description={<>This permanently removes {removable.length} document{removable.length === 1 ? '' : 's'}. It can’t be undone.</>}
        onConfirm={async () => {
          let failed = 0
          for (const d of removable) {
            try {
              await purge.mutateAsync(d)
            } catch {
              failed++
            }
          }
          setEmptying(false)
          if (failed) toast.error(`${failed} document${failed === 1 ? '' : 's'} could not be deleted`)
          else toast.success('Recycle bin emptied')
        }}
      />
    </div>
  )
}
