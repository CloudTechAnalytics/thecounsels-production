import { formatNaira } from '@/shared/lib/format'
import { esc, facts, letterhead, openPrintDocument, printDate, signatureBlock, type PrintFirm } from '@/shared/lib/print-document'
import type { TrustAccountRow, TrustReconciliationRow } from '@/shared/types/database.types'
import type { TrustTransaction } from '../hooks/use-trust'
import { ENTRY_LABEL } from './trust'

const CSS = `
  .lines td.neg{color:#b91c1c}
  .void td{color:#a8a29e;text-decoration:line-through}
  .void td.keep{text-decoration:none}
  .three{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:6mm 0}
  .three div{border:1px solid #E9E2D2;border-radius:8px;padding:10px 12px;background:#FBF8F1}
  .three dt{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#78716c}
  .three dd{margin:4px 0 0;font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
  .verdict{margin-top:4mm;padding:10px 12px;border-radius:8px;font-weight:600}
  .ok{background:#ecfdf3;color:#166534;border:1px solid #bbf7d0}
  .bad{background:#fef2f2;color:#991b1b;border:1px solid #fecaca}
`

const accountLine = (a: TrustAccountRow) => [a.name, a.bank_name, a.account_last4 ? `…${a.account_last4}` : null].filter(Boolean).join(' · ')

/** One client's trust ledger with a running balance (for the client or the file). */
export function printClientLedger(firm: PrintFirm, account: TrustAccountRow, clientName: string, rows: (TrustTransaction & { running: number })[]): void {
  const money = (n: number) => formatNaira(n, account.currency)
  const body = `
    <section class="parties">
      <div class="party"><h2 class="sec">Client</h2><div class="who">${esc(clientName)}</div><div class="sub">${esc(accountLine(account))}</div></div>
      ${facts([
        ['Statement date', esc(printDate(new Date().toISOString()))],
        ['Entries', String(rows.length)],
        ['Balance held', `<strong>${esc(money(rows.at(-1)?.running ?? 0))}</strong>`],
      ])}
    </section>
    <table class="lines">
      <thead><tr><th>Date</th><th>Entry</th><th>Details</th><th class="r">In</th><th class="r">Out</th><th class="r">Balance</th></tr></thead>
      <tbody>${
        rows
          .map(
            (t) => `<tr class="${t.voided_at ? 'void' : ''}">
              <td>${esc(printDate(t.entry_date, 'd MMM yyyy'))}</td>
              <td>${esc(ENTRY_LABEL[t.kind])}</td>
              <td>${esc([t.matter?.matter_number, t.counterparty, t.reference, t.invoice?.invoice_number ? `Invoice ${t.invoice.invoice_number}` : null, t.memo].filter(Boolean).join(' · '))}</td>
              <td class="r">${t.direction === 1 ? esc(money(Number(t.amount))) : ''}</td>
              <td class="r">${t.direction === -1 ? esc(money(Number(t.amount))) : ''}</td>
              <td class="r keep"><strong>${esc(money(t.running))}</strong></td>
            </tr>`,
          )
          .join('') || '<tr><td colspan="6" class="muted">No entries.</td></tr>'
      }</tbody>
    </table>`
  openPrintDocument({
    title: `Trust ledger — ${clientName}`,
    firm,
    head: letterhead(firm, { title: 'Client Trust Ledger', number: account.name }),
    body,
    footNote: 'Client trust ledger',
    css: CSS,
  })
}

/** Three-way reconciliation report, signed off by the person reconciling. */
export function printReconciliation(
  firm: PrintFirm,
  account: TrustAccountRow,
  rec: TrustReconciliationRow,
  clients: { name: string; balance: number }[],
  preparedBy: string | null,
): void {
  const money = (n: number) => formatNaira(n, account.currency)
  const body = `
    <section class="parties">
      <div class="party"><h2 class="sec">Trust account</h2><div class="who">${esc(account.name)}</div><div class="sub">${esc(accountLine(account))}</div></div>
      ${facts([
        ['Statement date', esc(printDate(rec.statement_date))],
        ['Reconciled on', esc(printDate(rec.created_at))],
      ])}
    </section>
    <dl class="three">
      <div><dt>Bank statement</dt><dd>${esc(money(Number(rec.statement_balance)))}</dd></div>
      <div><dt>Trust register</dt><dd>${esc(money(Number(rec.register_balance)))}</dd></div>
      <div><dt>Client ledgers total</dt><dd>${esc(money(Number(rec.client_ledgers_total)))}</dd></div>
    </dl>
    <div class="verdict ${rec.is_balanced ? 'ok' : 'bad'}">${
      rec.is_balanced
        ? 'Balanced: the bank statement, the trust register and the client ledgers agree.'
        : `Not balanced: difference ${esc(money(Number(rec.difference)))} between the bank statement and the register${rec.negative_ledgers ? `; ${rec.negative_ledgers} client ledger(s) below zero` : ''}.`
    }</div>
    ${rec.notes ? `<p style="margin-top:4mm"><strong>Notes:</strong> ${esc(rec.notes)}</p>` : ''}
    <h2 class="sec" style="margin-top:7mm">Client ledger balances at ${esc(printDate(rec.statement_date))}</h2>
    <table class="lines">
      <thead><tr><th>Client</th><th class="r">Balance</th></tr></thead>
      <tbody>${
        clients.map((c) => `<tr><td>${esc(c.name)}</td><td class="r ${c.balance < 0 ? 'neg' : ''}">${esc(money(c.balance))}</td></tr>`).join('') ||
        '<tr><td colspan="2" class="muted">No client money held.</td></tr>'
      }</tbody>
    </table>
    <div class="sigs">${signatureBlock('Reconciled by', preparedBy)}${signatureBlock('Reviewed by (partner)')}</div>`
  openPrintDocument({
    title: `Trust reconciliation — ${account.name} — ${rec.statement_date}`,
    firm,
    head: letterhead(firm, { title: 'Three-Way Reconciliation', number: printDate(rec.statement_date, 'MMMM yyyy'), badge: rec.is_balanced ? { label: 'Balanced', tone: 'green' } : { label: 'Not balanced', tone: 'red' } }),
    body,
    footNote: 'Trust account reconciliation',
    css: CSS,
  })
}
