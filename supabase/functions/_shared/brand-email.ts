// Branded HTML email layout for The Counsel (referral programme emails).
// Table-based with inline styles so it renders the same in Gmail, Outlook
// and phone mail apps. Callers escape their own values; strings here are HTML.

export interface BrandEmail {
  /** Hidden preview line shown next to the subject in the inbox. */
  preheader?: string
  /** Small gold label above the title, e.g. "Referral programme". */
  eyebrow?: string
  title: string
  /** Paragraphs before the details. */
  intro?: string[]
  /** Label / value rows in a panel. */
  details?: [string, string][]
  /** A highlighted block, e.g. a referral code. */
  highlight?: { label: string; value: string; note?: string }
  /** Amber notices (warnings). */
  notices?: string[]
  cta?: { label: string; url: string }
  /** Paragraphs after the button. */
  after?: string[]
  /** Sign-off, e.g. "John Adeleke<br>Founder &amp; CEO". */
  signoff?: string
}

const GOLD = '#B38A3E'
const INK = '#232838'
const MUTED = '#6E6A60'
const IVORY = '#F7F4EE'
const LINE = '#E7E1D6'
const SERIF = "Georgia,'Times New Roman',serif"
const SANS = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

const para = (html: string) => `<p style="margin:0 0 14px;font:15px/1.6 ${SANS};color:${INK}">${html}</p>`

export function brandEmail(e: BrandEmail, site = 'https://www.thecounsels.org'): string {
  const logo = `${site}/icons/icon-192.png`
  const parts: string[] = []

  if (e.eyebrow) parts.push(`<p style="margin:0 0 6px;font:600 11px/1.4 ${SANS};letter-spacing:1.4px;text-transform:uppercase;color:${GOLD}">${e.eyebrow}</p>`)
  parts.push(`<h1 style="margin:0 0 18px;font:600 24px/1.3 ${SERIF};color:${INK}">${e.title}</h1>`)
  for (const p of e.intro ?? []) parts.push(para(p))

  if (e.highlight) {
    parts.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px"><tr><td align="center" style="padding:18px 14px;background:${IVORY};border:1px dashed ${GOLD};border-radius:10px">
      <p style="margin:0 0 6px;font:600 11px/1.4 ${SANS};letter-spacing:1.4px;text-transform:uppercase;color:${MUTED}">${e.highlight.label}</p>
      <p style="margin:0;font:700 28px/1.2 'Courier New',monospace;letter-spacing:4px;color:${INK}">${e.highlight.value}</p>
      ${e.highlight.note ? `<p style="margin:8px 0 0;font:13px/1.5 ${SANS};color:${MUTED}">${e.highlight.note}</p>` : ''}
    </td></tr></table>`)
  }

  if (e.details?.length) {
    const rows = e.details
      .map(([k, v], i) => `<tr><td style="padding:10px 14px;${i ? `border-top:1px solid ${LINE};` : ''}font:13px/1.5 ${SANS};color:${MUTED};width:38%;vertical-align:top">${k}</td><td style="padding:10px 14px;${i ? `border-top:1px solid ${LINE};` : ''}font:600 14px/1.5 ${SANS};color:${INK};vertical-align:top">${v}</td></tr>`)
      .join('')
    parts.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;background:${IVORY};border:1px solid ${LINE};border-radius:10px;border-collapse:separate">${rows}</table>`)
  }

  for (const n of e.notices ?? []) {
    parts.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr><td style="padding:10px 14px;background:#FFF6E5;border-left:3px solid #D99A22;border-radius:6px;font:14px/1.5 ${SANS};color:#7A5410">⚠ ${n}</td></tr></table>`)
  }

  if (e.cta) {
    parts.push(`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="border-radius:8px;background:${GOLD}"><a href="${e.cta.url}" style="display:inline-block;padding:13px 26px;font:600 15px/1 ${SANS};color:#ffffff;text-decoration:none;border-radius:8px">${e.cta.label}</a></td></tr></table>`)
  }

  for (const p of e.after ?? []) parts.push(para(p))
  if (e.signoff) parts.push(`<p style="margin:22px 0 0;font:15px/1.6 ${SANS};color:${INK}">${e.signoff}</p>`)

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:${IVORY}">
${e.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e.preheader}</div>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${IVORY}"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px">
    <tr><td style="padding:0 4px 16px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="vertical-align:middle"><img src="${logo}" width="34" height="34" alt="" style="display:block;border:0"></td>
        <td style="vertical-align:middle;padding-left:10px;font:600 19px/1 ${SERIF};color:${INK}">The Counsel</td>
      </tr></table>
    </td></tr>
    <tr><td style="background:#ffffff;border:1px solid ${LINE};border-top:4px solid ${GOLD};border-radius:12px;padding:30px 28px">
      ${parts.join('\n      ')}
    </td></tr>
    <tr><td style="padding:18px 4px 0;font:12px/1.6 ${SANS};color:${MUTED}">
      The Counsel · CloudTech Analytics · <a href="${site}" style="color:${MUTED}">thecounsels.org</a><br>
      Practice management software for law firms.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`
}
