import { supabase } from '@/shared/lib/supabase'
import { esc, printDate } from '@/shared/lib/print-document'
import type { BadgeTone } from '@/shared/lib/print-document'

/** Shared pieces for the matter report and the monthly work report. */

export async function profileNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))]
  if (!unique.length) return new Map()
  const { data } = await supabase.from('profiles').select('id, full_name, email').in('id', unique)
  return new Map((data ?? []).map((p) => [p.id, p.full_name || p.email || 'Staff member']))
}

export const HEARING_TYPE_LABEL: Record<string, string> = {
  mention: 'Mention', hearing: 'Hearing', trial: 'Trial', ruling: 'Ruling', motion: 'Motion', conference: 'Conference', other: 'Other',
}

export const HEARING_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  scheduled: { label: 'Scheduled', tone: 'grey' },
  adjourned: { label: 'Adjourned', tone: 'gold' },
  held: { label: 'Held', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
}

/** The adjourn flow writes "Adjourned to 15 Jan 2027, 09:00: reason" lines
 * into the hearing's notes — newest first. Split them from the free notes. */
export function splitHearingNotes(notes: string | null | undefined): { adjournments: string[]; rest: string } {
  const parts = (notes ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  return {
    adjournments: parts.filter((p) => /^Adjourned to /i.test(p)),
    rest: parts.filter((p) => !/^Adjourned to /i.test(p)).join('\n'),
  }
}

export const pill = (label: string, tone: BadgeTone) => `<span class="pill ${tone}">${esc(label)}</span>`

export const hours = (minutes: number) => {
  const h = minutes / 60
  return `${h % 1 === 0 ? h.toFixed(0) : h.toFixed(1)}h`
}

export const dt = (iso: string | null | undefined, pattern = 'd MMM yyyy') => esc(printDate(iso, pattern))

export const multiline = (s: string | null | undefined) => esc(s ?? '').replace(/\n/g, '<br>')

/** Extra styles both reports use on top of the letterhead kit. */
export const REPORT_CSS = `
  h2.sec{margin-top:7mm}
  .pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:9.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}
  .pill.gold{background:#F5ECDA;color:#8A6420}.pill.green{background:#E3F1E7;color:#1F6B3A}.pill.red{background:#FBE6E3;color:#A23B2A}.pill.grey{background:#F1EFEC;color:#57534e}
  .tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:6mm 0 0}
  .tiles>div{border:1px solid #EFE6D4;background:#FAF7F1;border-radius:10px;padding:10px 12px}
  .tiles .k{font-size:9px;letter-spacing:.09em;text-transform:uppercase;color:#8a817a}
  .tiles .v{font-family:'Playfair Display',Georgia,serif;font-size:21px;font-weight:700;margin-top:2px;font-variant-numeric:lining-nums}
  .tiles .l{font-size:10.5px;color:#57534e}
  .tiles .dark{background:#1c1917;border-color:#1c1917;color:#fff}
  .tiles .dark .k{color:#D9B56E}.tiles .dark .l{color:#d6d3d1}
  table.lines td .sub{color:#57534e;font-size:11px;margin-top:3px}
  table.lines td .adj{color:#8A6420;font-size:11px;margin-top:3px}
  table.lines tr{break-inside:avoid}
  .empty{color:#a8a29e;font-style:italic;padding:6px 0}
  .matter{border:1px solid #EEEAE4;border-radius:10px;padding:10px 14px;margin-top:8px;break-inside:avoid}
  .matter .t{font-weight:700}
  .matter .m{color:#78716c;font-size:11px}
  .matter ul{margin:6px 0 0;padding-left:16px}
  .matter li{margin:2px 0}
  .desc{margin-top:5mm;color:#292524}
  .cnote{border-left:3px solid #E7DCC6;padding:4px 0 4px 12px;margin:0 0 9px;break-inside:avoid;color:#292524}
  .cnote .h{font-size:10.5px;color:#8a817a;margin-bottom:2px}
  .matter .nt{margin:6px 0 0;padding:6px 10px;background:#FAF7F1;border-radius:6px;font-size:11.5px;color:#292524}
  .matter .nt .h{font-size:10px;color:#8a817a}
`

/** Saves a file through the browser's normal download. */
export function downloadFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const safeFileName = (s: string) => s.replace(/[^\w.\- ]+/g, '').replace(/\s+/g, ' ').trim()
