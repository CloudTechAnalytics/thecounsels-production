import { formatNaira } from '@/shared/lib/format'
import { esc, facts, letterhead, openPrintDocument, printDate, signatureBlock, type PrintFirm } from '@/shared/lib/print-document'
import type { PartnerRow } from '@/shared/types/growth.types'
import { minPayout, monthLabel, termsLabel, type Statement } from './commission'

/** The Counsel's own letterhead (CloudTech Analytics is the contracting company). */
export function counselLetterhead(): PrintFirm {
  return {
    name: 'The Counsel',
    legal_name: 'CloudTech Analytics',
    logo_url: `${window.location.origin}/brand/counsel-symbol-gold.svg`,
    billing_email: 'cloudtechanalytics.consultant@gmail.com',
    website: 'thecounsels.org',
  }
}

const CSS = `
  .partner-to .who{font-size:15px}
  .lines td.firm{font-weight:600}
  .note{margin-top:6mm;font-size:11px;color:#57534e;line-height:1.55;background:#FBF8F1;border:1px solid #E9E2D2;border-radius:8px;padding:3.5mm 4mm}
  .neg{color:#b91c1c}
`

/** Monthly commission statement (clause 8.2), opened for Save as PDF. */
export function printPartnerStatement(partner: PartnerRow, st: Statement, opts: { win?: Window | null; preparedBy?: string | null } = {}): void {
  const money = (n: number) => formatNaira(n, st.currency)
  const firm = counselLetterhead()
  const number = `CS-${st.month.replace('-', '')}-${partner.full_name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase()}`

  const rows = st.lines
    .map(
      (l, i) => `<tr>
        <td class="muted">${i + 1}</td>
        <td class="firm">${esc(l.firm_name)}</td>
        <td>${esc(printDate(l.occurred_at, 'd MMM yyyy'))}</td>
        <td>${l.kind === 'clawback' ? 'Refund (clawback)' : 'Subscription payment'}</td>
        <td class="r">${money(Number(l.payment_amount))}</td>
        <td class="r">${Number(l.rate)}%</td>
        <td class="r ${l.kind === 'clawback' ? 'neg' : ''}"><strong>${l.kind === 'clawback' ? '−' : ''}${money(Math.abs(Number(l.commission)))}</strong></td>
      </tr>`,
    )
    .join('')

  const payouts = st.payouts
    .map((p) => `<div><span class="muted">Paid ${esc(printDate(p.paid_on, 'd MMM'))}${p.reference ? ` · ${esc(p.reference)}` : ''}</span><span>−${money(Number(p.amount))}</span></div>`)
    .join('')

  const due = st.closingBalance
  const carry = due > 0 && due < minPayout(st.currency)

  const body = `
    <section class="parties">
      <div class="party partner-to">
        <h2 class="sec">Referral partner</h2>
        <div class="who">${esc(partner.full_name)}</div>
        ${partner.email ? `<div class="sub">${esc(partner.email)}</div>` : ''}
        ${partner.bank_name || partner.account_number ? `<div class="sub">${esc([partner.bank_name, partner.account_name, partner.account_number].filter(Boolean).join(' · '))}</div>` : ''}
      </div>
      ${facts([
        ['Statement', esc(number)],
        ['Period', esc(monthLabel(st.month))],
        ['Commission rate', esc(termsLabel(partner))],
        ['Balance due', `<strong>${esc(money(Math.max(due, 0)))}</strong>`],
      ])}
    </section>
    <table class="lines">
      <thead><tr><th style="width:24px">#</th><th>Referred firm</th><th>Date</th><th>Item</th><th class="r">Received</th><th class="r">Rate</th><th class="r">Commission</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="muted">No eligible payments this month.</td></tr>'}</tbody>
    </table>
    <div class="sum-row">
      <div></div>
      <div class="sum">
        <div><span class="muted">Brought forward</span><span>${money(st.broughtForward)}</span></div>
        <div><span class="muted">Commission earned</span><span>${money(st.earned)}</span></div>
        ${st.clawedBack ? `<div><span class="muted">Refund clawbacks</span><span>−${money(st.clawedBack)}</span></div>` : ''}
        ${payouts}
        <div class="strong"><span>Balance due</span><span>${money(due)}</span></div>
      </div>
    </div>
    <div class="note">
      Commission is ${Number(partner.commission_rate)}% of subscription fees actually received from each referred firm in the
      ${partner.commission_months} months from its first payment${Number(partner.ongoing_rate) > 0 ? `, and ${Number(partner.ongoing_rate)}% of fees received after that while
      this agreement is in force` : ''}, excluding taxes, refunds and chargebacks (Referral Partnership Agreement, clause 5).${carry ? ` The balance is below ${money(minPayout(st.currency))} and may be carried forward to the next statement (clause 8.3).` : ''}
      Please raise any query within 30 days of receiving this statement (clause 8.7).
    </div>
    <div class="sigs">${signatureBlock('For CloudTech Analytics', opts.preparedBy ?? 'John Adeleke', 'Founder & CEO')}</div>
  `

  openPrintDocument({
    title: `Commission statement ${monthLabel(st.month)} — ${partner.full_name}`,
    firm,
    head: letterhead(firm, { title: 'Commission Statement', number }),
    body,
    footNote: 'Referral partner commission statement',
    css: CSS,
    win: opts.win,
  })
}
