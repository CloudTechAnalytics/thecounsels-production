import { format } from 'date-fns'
import type { jsPDF as JsPDF } from 'jspdf'
import { buildPrintDocument, type PrintDocumentOptions } from '@/shared/lib/print-document'

/**
 * Real-text PDFs from the branded print documents.
 *
 * The page is laid out by the browser exactly as it prints (same HTML and
 * CSS, in an off-screen A4-wide frame). We then walk the laid-out page and
 * redraw it with jsPDF: boxes, borders and pictures as shapes, and every line
 * of text as actual text in embedded Inter / Playfair Display. The result is
 * small and sharp, and its words can be selected, searched and copied.
 *
 * Page breaks fall between lines, table rows and small cards, never through
 * them. Every page gets the firm footer with "Page n of N".
 */

const A4_WIDTH_PX = 794 // 210mm at 96dpi
const MM = 25.4 / 96 // mm per CSS px
const PAGE_W = 210
const PAGE_H = 297
const TOP = 14 // top margin on pages after the first, mm
const FOOT = 17 // space kept at the bottom of each page for the footer, mm
const GOLD: RGB = [179, 138, 62]

type RGB = [number, number, number]
type FontKey = 'Inter-400' | 'Inter-400i' | 'Inter-500' | 'Inter-600' | 'Inter-700' | 'Playfair-600' | 'Playfair-700' | 'times' | 'courier'

const EMBEDDED: Record<string, { family: string; weight: number; style: string }> = {
  'Inter-400': { family: 'Inter', weight: 400, style: 'normal' },
  'Inter-400i': { family: 'Inter', weight: 400, style: 'italic' },
  'Inter-500': { family: 'Inter', weight: 500, style: 'normal' },
  'Inter-600': { family: 'Inter', weight: 600, style: 'normal' },
  'Inter-700': { family: 'Inter', weight: 700, style: 'normal' },
  'Playfair-600': { family: 'Playfair Display', weight: 600, style: 'normal' },
  'Playfair-700': { family: 'Playfair Display', weight: 700, style: 'normal' },
}

// Characters Inter has and Playfair Display doesn't (₦, ₵, some symbols):
// those are drawn in Inter, as the browser does.
const NOT_IN_PLAYFAIR = /[\u00b5\u0180-\u024f\u030f\u0313\u0315\u031b\u032c\u0342-\u036f\u1e00-\u1eff\u2000-\u200b\u2011\u2012\u2015-\u2017\u201b\u201f\u2023-\u2025\u2027\u202f\u2031\u2034-\u2038\u203b-\u2043\u2045-\u205f\u20a0-\u20ab\u20ad-\u20af\u20b1-\u20bf\u2100-\u215f\u2195\u25cf\u2713]/
// The PDF standard fonts (Times, Courier) only cover Western European text.
const NOT_IN_STANDARD = /[^\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201a\u201c\u201d\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac]/

const fontFiles = new Map<string, Promise<string>>()
function fontBase64(key: string): Promise<string> {
  let p = fontFiles.get(key)
  if (!p) {
    p = fetch(`/fonts/pdf/${key}.ttf`).then(async (r) => {
      if (!r.ok) throw new Error(`Font ${key} unavailable`)
      const bytes = new Uint8Array(await r.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return btoa(bin)
    })
    p.catch(() => fontFiles.delete(key))
    fontFiles.set(key, p)
  }
  return p
}

function parseColor(c: string): { rgb: RGB; a: number } | null {
  const m = c.match(/rgba?\(([^)]+)\)/)
  if (!m) return null
  const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
  const a = parts.length > 3 ? parts[3] : 1
  if (!(a > 0.01)) return null
  return { rgb: [parts[0], parts[1], parts[2]], a }
}

const px = (v: string) => parseFloat(v) || 0

function fontKeyFor(cs: CSSStyleDeclaration): FontKey {
  const fam = cs.fontFamily.toLowerCase()
  const w = parseInt(cs.fontWeight, 10) || 400
  const first = fam.split(',')[0].replace(/["']/g, '').trim()
  if (fam.includes('playfair')) return w >= 650 ? 'Playfair-700' : 'Playfair-600'
  if (/mono|courier|consolas/.test(first)) return 'courier'
  if (/^(serif|times|georgia|garamond|cambria|book antiqua|palatino|baskerville)/.test(first)) return 'times'
  if (cs.fontStyle === 'italic' && w < 500) return 'Inter-400i'
  return w <= 450 ? 'Inter-400' : w <= 550 ? 'Inter-500' : w <= 650 ? 'Inter-600' : 'Inter-700'
}

interface Box { top: number; bottom: number; left: number; right: number }

type Op =
  | ({ kind: 'box'; bg: { rgb: RGB; a: number } | null; radii: [number, number, number, number]; sides: ({ w: number; rgb: RGB; a: number } | null)[]; atom: boolean })
  & Box
  | ({ kind: 'text'; str: string; font: FontKey; center?: boolean; size: number; rgb: RGB; a: number; baseline: number; spacing: number; underline: boolean; italic: boolean; bold: boolean })
  & Box
  | ({ kind: 'img'; data: string | null; src: string; dx: number; dy: number; dw: number; dh: number }) & Box

interface Laid { ops: Op[]; atoms: Box[]; height: number }

/** Lays the document out in the frame and turns it into drawing operations. */
function collect(doc: Document, sheet: HTMLElement): Laid {
  const origin = sheet.getBoundingClientRect()
  const ops: Op[] = []
  const atoms: Box[] = []
  const baselineCache = new Map<string, number>()
  const range = doc.createRange()
  const rel = (r: DOMRect): Box => ({ top: r.top - origin.top, bottom: r.bottom - origin.top, left: r.left - origin.left, right: r.right - origin.left })

  // Distance from the top of a character's box to the baseline, per font.
  const baselineOffset = (cs: CSSStyleDeclaration) => {
    const key = `${cs.fontStyle}|${cs.fontWeight}|${cs.fontSize}|${cs.fontFamily}`
    let off = baselineCache.get(key)
    if (off === undefined) {
      const probe = doc.createElement('span')
      Object.assign(probe.style, { position: 'absolute', left: '0', top: '0', whiteSpace: 'nowrap', lineHeight: 'normal', fontStyle: cs.fontStyle, fontWeight: cs.fontWeight, fontSize: cs.fontSize, fontFamily: cs.fontFamily })
      probe.textContent = 'H'
      const mark = doc.createElement('span')
      Object.assign(mark.style, { display: 'inline-block', width: '0', height: '0', verticalAlign: 'baseline' })
      probe.appendChild(mark)
      doc.body.appendChild(probe)
      range.setStart(probe.firstChild!, 0)
      range.setEnd(probe.firstChild!, 1)
      off = mark.getBoundingClientRect().top - range.getBoundingClientRect().top
      probe.remove()
      baselineCache.set(key, off)
    }
    return off
  }

  const textNode = (node: Text, cs: CSSStyleDeclaration) => {
    const data = node.data
    if (!data.trim()) return
    const color = parseColor(cs.color)
    if (!color) return
    const font = fontKeyFor(cs)
    const size = px(cs.fontSize)
    const spacing = cs.letterSpacing === 'normal' ? 0 : px(cs.letterSpacing)
    const upper = cs.textTransform === 'uppercase'
    const lower = cs.textTransform === 'lowercase'
    const underline = cs.textDecorationLine.includes('underline')
    const base = baselineOffset(cs)
    type Ch = { c: string; l: number; r: number; t: number; b: number }
    const lines: Ch[][] = []
    let line: Ch[] = []
    for (let i = 0; i < data.length; i++) {
      // Keep surrogate pairs together.
      const code = data.charCodeAt(i)
      const len = code >= 0xd800 && code <= 0xdbff && i + 1 < data.length ? 2 : 1
      range.setStart(node, i)
      range.setEnd(node, i + len)
      const r = range.getBoundingClientRect()
      let c = data.slice(i, i + len)
      i += len - 1
      // Accent marks (e.g. the tones in "Ọlápọ̀") ride on the letter before them.
      if (/\p{M}/u.test(c)) { const prev = line[line.length - 1]; if (prev) prev.c += c; continue }
      if (r.width === 0 && r.height === 0) continue // collapsed whitespace
      if (/\s/.test(c)) { if (r.width === 0) continue; c = ' ' }
      const ch = { c, l: r.left - origin.left, r: r.right - origin.left, t: r.top - origin.top, b: r.bottom - origin.top }
      const prev = line[line.length - 1]
      if (prev && (Math.abs(ch.t - prev.t) > 1.5 || ch.l < prev.l - 0.5)) { lines.push(line); line = [] }
      line.push(ch)
    }
    if (line.length) lines.push(line)

    for (const ln of lines) {
      while (ln.length && ln[0].c === ' ') ln.shift()
      while (ln.length && ln[ln.length - 1].c === ' ') ln.pop()
      if (!ln.length) continue
      // Split where the font lacks a glyph, so those characters fall back to Inter.
      const lacks = (c: string) => (font.startsWith('Playfair') ? NOT_IN_PLAYFAIR.test(c) : (font === 'times' || font === 'courier') ? NOT_IN_STANDARD.test(c) : false)
      let seg: Ch[] = []
      let segFallback = false
      const w = parseInt(cs.fontWeight, 10) || 400
      const emit = (piece: Ch[], f: FontKey, center = false) => {
        if (!piece.length) return
        let str = piece.map((x) => x.c).join('')
        if (upper) str = str.toUpperCase()
        else if (lower) str = str.toLowerCase()
        const top = Math.min(...piece.map((x) => x.t))
        const bottom = Math.max(...piece.map((x) => x.b))
        ops.push({
          kind: 'text', str, size, rgb: color.rgb, a: color.a, spacing, underline: underline && !center, center,
          font: f, italic: cs.fontStyle === 'italic', bold: w >= 600,
          left: piece[0].l, right: piece[piece.length - 1].r, top, bottom, baseline: piece[0].t + base,
        })
        atoms.push({ top, bottom, left: piece[0].l, right: piece[piece.length - 1].r })
      }
      const flush = () => {
        if (!seg.length) return
        const f: FontKey = segFallback ? (w >= 650 ? 'Inter-700' : w >= 550 ? 'Inter-600' : 'Inter-400') : font
        // PDF text has no mark positioning: letters with a ready-made accented
        // form use it; any accent left over is drawn centred over its letter.
        let run: Ch[] = []
        for (const x of seg) {
          const nfc = x.c.normalize('NFC')
          if (!/\p{M}/u.test(nfc)) { run.push({ ...x, c: nfc }); continue }
          emit(run, f); run = []
          emit([{ ...x, c: nfc.replace(/\p{M}/gu, '') }], f)
          emit([{ ...x, c: nfc.replace(/\P{M}/gu, '') }], f, true)
        }
        emit(run, f)
        seg = []
      }
      for (const ch of ln) {
        const fb = ch.c !== ' ' && lacks(ch.c)
        if (seg.length && fb !== segFallback && ch.c !== ' ') flush()
        if (!seg.length) segFallback = fb
        seg.push(ch)
      }
      flush()
    }
  }

  const walk = (el: Element, listIndex: { n: number } | null) => {
    const cs = doc.defaultView!.getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || px(cs.opacity) === 0 && cs.opacity !== '') return
    const tag = el.tagName
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'svg' || tag === 'SVG') return
    const inline = cs.display === 'inline'
    const rects = inline ? Array.from(el.getClientRects()) : [el.getBoundingClientRect()]

    if (tag === 'IMG') {
      const img = el as HTMLImageElement
      const b = rel(rects[0])
      if (img.naturalWidth && b.right > b.left) {
        // object-fit: contain, centred; otherwise stretched to the box.
        let dw = b.right - b.left, dh = b.bottom - b.top, dx = 0, dy = 0
        if (cs.objectFit === 'contain') {
          const s = Math.min(dw / img.naturalWidth, dh / img.naturalHeight)
          dx = (dw - img.naturalWidth * s) / 2; dy = (dh - img.naturalHeight * s) / 2
          dw = img.naturalWidth * s; dh = img.naturalHeight * s
        }
        ops.push({ kind: 'img', data: null, src: img.currentSrc || img.src, dx, dy, dw, dh, ...b })
        atoms.push(b)
      }
      return
    }

    const bg = parseColor(cs.backgroundColor)
    const sides = (['Top', 'Right', 'Bottom', 'Left'] as const).map((s) => {
      const w = cs.getPropertyValue(`border-${s.toLowerCase()}-style`) === 'none' ? 0 : px(cs.getPropertyValue(`border-${s.toLowerCase()}-width`))
      const c = w > 0 ? parseColor(cs.getPropertyValue(`border-${s.toLowerCase()}-color`)) : null
      return c ? { w, rgb: c.rgb, a: c.a } : null
    })
    const isWhite = bg && bg.rgb.every((v) => v >= 254) && bg.a >= 1
    if ((bg && !isWhite) || sides.some(Boolean)) {
      const radii = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(px) as [number, number, number, number]
      for (const r of rects) {
        const b = rel(r)
        if (b.bottom - b.top < 0.5 || b.right - b.left < 0.5) continue
        // Small cards and table cells stay whole on one page.
        const atom = !inline && b.bottom - b.top < 220
        ops.push({ kind: 'box', bg: bg && !isWhite ? bg : null, radii, sides, atom, ...b })
        if (atom) atoms.push(b)
      }
    }
    if (!inline && (cs.breakInside === 'avoid' || tag === 'TR')) {
      const b = rel(rects[0])
      if (b.bottom - b.top < 600) atoms.push(b)
    }
    // A heading keeps a couple of lines of what follows it on its page.
    if (/^H[1-6]$/.test(tag) || el.classList.contains('sec')) {
      const b = rel(rects[0])
      atoms.push({ ...b, bottom: b.bottom + 45 })
    }

    if (cs.display === 'list-item' && cs.listStyleType !== 'none') {
      const first = (() => {
        const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) })
        return walker.nextNode() as Text | null
      })()
      if (first) {
        range.setStart(first, 0)
        range.setEnd(first, 1)
        const r = range.getBoundingClientRect()
        const pcs = doc.defaultView!.getComputedStyle(first.parentElement!)
        const n = listIndex ? ++listIndex.n : 1
        const ordered = /decimal|alpha|roman/.test(cs.listStyleType)
        const marker = ordered ? `${cs.listStyleType.includes('alpha') ? String.fromCharCode(96 + n) : n}.` : '•'
        const color = parseColor(cs.color) ?? { rgb: [28, 25, 23] as RGB, a: 1 }
        const size = px(pcs.fontSize)
        const box = rel(el.getBoundingClientRect())
        const right = box.left - size * (ordered ? 0.35 : 0.6)
        const width = ordered ? size * 0.6 * marker.length : size * 0.4
        ops.push({
          kind: 'text', str: marker, font: 'Inter-400', size, rgb: color.rgb, a: color.a, spacing: 0, underline: false, italic: false, bold: false,
          left: right - width, right, top: r.top - origin.top, bottom: r.bottom - origin.top, baseline: r.top - origin.top + baselineOffset(pcs),
        })
      }
    }

    const counter = tag === 'OL' ? { n: parseInt((el as HTMLOListElement).getAttribute('start') ?? '1', 10) - 1 } : tag === 'UL' ? { n: 0 } : listIndex
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) textNode(child as Text, cs)
      else if (child.nodeType === Node.ELEMENT_NODE) walk(child as Element, counter)
    }
  }

  walk(sheet, null)
  const painted = ops.filter((o) => o.kind !== 'box' || o.bg || o.sides.some(Boolean))
  const height = Math.max(0, ...painted.map((o) => o.bottom))
  return { ops, atoms, height }
}

/** Where each page starts and ends, in CSS px down the laid-out page. */
function paginate(laid: Laid): [number, number][] {
  const roomFor = (page: number) => (page === 0 ? PAGE_H - FOOT : PAGE_H - FOOT - TOP) / MM
  const lineAtoms = laid.ops.filter((o) => o.kind !== 'box')
  // The furthest point at or above `end` that doesn't cut through a line,
  // row or small card.
  const breakAt = (start: number, end: number, room: number) => {
    const fit = (atoms: Box[]) => {
      let cut = end
      for (let changed = true; changed;) {
        changed = false
        for (const a of atoms) {
          if (a.top > start + 0.5 && a.top < cut - 0.1 && a.bottom > cut + 0.1) { cut = a.top; changed = true }
        }
      }
      return cut
    }
    let cut = fit(laid.atoms)
    // A huge unbreakable block: fall back to breaking between lines only.
    if (cut < start + room * 0.35) cut = fit(lineAtoms)
    return cut <= start + 1 ? end : cut
  }

  const pages: [number, number][] = []
  let start = 0
  while (start < laid.height - 1 && pages.length < 200) {
    const room = roomFor(pages.length)
    if (start + room >= laid.height) { pages.push([start, laid.height + 1]); break }
    const end = breakAt(start, start + room, room)
    pages.push([start, end])
    start = end
  }
  // Don't leave a last page holding only a sliver (e.g. just the signatures):
  // break the page before it earlier so some real content comes along.
  if (pages.length > 1) {
    const last = pages[pages.length - 1]
    const prev = pages[pages.length - 2]
    if (last[1] - last[0] < 50 / MM) {
      const room = roomFor(pages.length - 2)
      const end = breakAt(prev[0], Math.max(prev[0] + room * 0.5, laid.height - 110 / MM), room)
      if (end > prev[0] + room * 0.4 && end < prev[1]) { prev[1] = end; last[0] = end }
    }
  }
  return pages.length ? pages : [[0, 1]]
}

async function imageData(src: string): Promise<string | null> {
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = src
    await img.decode()
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.naturalWidth * scale))
    c.height = Math.max(1, Math.round(img.naturalHeight * scale))
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/png')
  } catch {
    return null
  }
}

function roundedPath(pdf: JsPDF, x: number, y: number, w: number, h: number, r: [number, number, number, number]) {
  const k = 0.5523
  const cap = Math.min(w, h) / 2
  const [tl, tr, br, bl] = r.map((v) => Math.min(v, cap))
  pdf.moveTo(x + tl, y)
  pdf.lineTo(x + w - tr, y)
  if (tr) pdf.curveTo(x + w - tr + tr * k, y, x + w, y + tr - tr * k, x + w, y + tr)
  pdf.lineTo(x + w, y + h - br)
  if (br) pdf.curveTo(x + w, y + h - br + br * k, x + w - br + br * k, y + h, x + w - br, y + h)
  pdf.lineTo(x + bl, y + h)
  if (bl) pdf.curveTo(x + bl - bl * k, y + h, x, y + h - bl + bl * k, x, y + h - bl)
  pdf.lineTo(x, y + tl)
  if (tl) pdf.curveTo(x, y + tl - tl * k, x + tl - tl * k, y, x + tl, y)
  pdf.close()
}

export async function vectorPdf(opts: PrintDocumentOptions): Promise<Blob> {
  const { jsPDF, GState } = await import('jspdf')
  const origin = window.location.origin
  const faces = Object.entries(EMBEDDED).map(([key, f]) =>
    `@font-face{font-family:'${f.family}';font-weight:${f.weight};font-style:${f.style};src:url(${origin}/fonts/pdf/${key}.ttf) format('truetype')}`).join('')

  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: `${A4_WIDTH_PX}px`, height: '1200px', border: '0' })
  document.body.appendChild(frame)
  try {
    const doc = frame.contentDocument!
    doc.open()
    doc.write(buildPrintDocument(opts, false)
      // Lay out with exactly the font files the PDF embeds.
      .replace(/<link[^>]*fonts\.(googleapis|gstatic)[^>]*>/g, '')
      .replace('</head>', `<style>${faces}html,body{background:#fff}.sheet{margin:0!important;box-shadow:none!important;min-height:0!important}.foot{display:none!important}</style></head>`))
    doc.close()

    const images = Array.from(doc.images).map((img) =>
      img.complete ? Promise.resolve() : new Promise<void>((resolve) => { img.onload = img.onerror = () => resolve() }))
    const fontsUsed = Object.values(EMBEDDED).map((f) => `${f.style} ${f.weight} 16px '${f.family}'`)
    await Promise.race([
      Promise.all([...images, ...fontsUsed.map((f) => doc.fonts.load(f).catch(() => []))]).then(() => doc.fonts.ready),
      new Promise((resolve) => setTimeout(resolve, 6000)),
    ])
    await new Promise((resolve) => setTimeout(resolve, 50))

    const sheet = doc.querySelector('.sheet') as HTMLElement
    const laid = collect(doc, sheet)
    const pages = paginate(laid)

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
    // Embed only the faces this document actually uses.
    const keys = new Set<string>(['Inter-400', 'Inter-600'])
    for (const o of laid.ops) if (o.kind === 'text' && EMBEDDED[o.font]) keys.add(o.font)
    await Promise.all([...keys].map(async (k) => {
      pdf.addFileToVFS(`${k}.ttf`, await fontBase64(k))
      pdf.addFont(`${k}.ttf`, k, 'normal')
    }))
    await Promise.all(laid.ops.map(async (o) => { if (o.kind === 'img') o.data = await imageData(o.src) }))

    const setAlpha = (a: number) => pdf.setGState(new GState({ opacity: a, 'stroke-opacity': a }))
    const setFont = (o: Extract<Op, { kind: 'text' }>) => {
      if (o.font === 'times' || o.font === 'courier') pdf.setFont(o.font, o.bold && o.italic ? 'bolditalic' : o.bold ? 'bold' : o.italic ? 'italic' : 'normal')
      else pdf.setFont(o.font, 'normal')
    }

    pages.forEach(([start, end], index) => {
      if (index > 0) pdf.addPage()
      const yOff = index === 0 ? 0 : TOP
      const Y = (v: number) => (v - start) * MM + yOff
      const X = (v: number) => v * MM
      if (index > 0) { pdf.setFillColor(...GOLD); pdf.rect(0, 0, PAGE_W, 7 * MM, 'F') }

      for (const o of laid.ops) {
        if (o.kind === 'box') {
          if (o.bottom <= start || o.top >= end) continue
          const top = Math.max(o.top, start), bottom = Math.min(o.bottom, end)
          const cutTop = o.top < start, cutBottom = o.bottom > end
          const radii: [number, number, number, number] = [
            cutTop ? 0 : o.radii[0] * MM, cutTop ? 0 : o.radii[1] * MM, cutBottom ? 0 : o.radii[2] * MM, cutBottom ? 0 : o.radii[3] * MM,
          ]
          const x = X(o.left), y = Y(top), w = (o.right - o.left) * MM, h = (bottom - top) * MM
          if (o.bg) {
            setAlpha(o.bg.a)
            pdf.setFillColor(...o.bg.rgb)
            // A hair wider so neighbouring cells meet without a hairline seam.
            if (radii.some(Boolean)) { roundedPath(pdf, x, y, w + 0.08, h, radii); pdf.fill() } else pdf.rect(x, y, w + 0.08, h, 'F')
            setAlpha(1)
          }
          const [st, sr, sb, sl] = o.sides
          const same = st && sr && sb && sl && [sr, sb, sl].every((s) => s!.w === st.w && s!.a === st.a && s!.rgb.join() === st.rgb.join())
          if (same && radii.some(Boolean) && !cutTop && !cutBottom) {
            const bw = st!.w * MM
            setAlpha(st!.a)
            pdf.setDrawColor(...st!.rgb)
            pdf.setLineWidth(bw)
            roundedPath(pdf, x + bw / 2, y + bw / 2, w - bw, h - bw, radii.map((r) => Math.max(0, r - bw / 2)) as [number, number, number, number])
            pdf.stroke()
            setAlpha(1)
          } else {
            const side = (s: typeof st, rx: number, ry: number, rw: number, rh: number) => {
              if (!s) return
              setAlpha(s.a)
              pdf.setFillColor(...s.rgb)
              pdf.rect(rx, ry, rw, rh, 'F')
              setAlpha(1)
            }
            if (!cutTop) side(st, x, y, w, (st?.w ?? 0) * MM)
            if (!cutBottom) side(sb, x, y + h - (sb?.w ?? 0) * MM, w, (sb?.w ?? 0) * MM)
            side(sl, x, y, (sl?.w ?? 0) * MM, h)
            side(sr, x + w - (sr?.w ?? 0) * MM, y, (sr?.w ?? 0) * MM, h)
          }
        } else if (o.kind === 'img') {
          if (o.top < start - 0.5 || o.top >= end || !o.data) continue
          pdf.addImage(o.data, 'PNG', X(o.left + o.dx), Y(o.top + o.dy), o.dw * MM, o.dh * MM, undefined, 'FAST')
        } else {
          if (o.top < start - 0.5 || o.top >= end) continue
          setFont(o)
          pdf.setFontSize(o.size * 0.75)
          pdf.setTextColor(...o.rgb)
          const cs = o.spacing * MM
          pdf.setCharSpace(cs)
          // Fit the line to the width the browser gave it, so columns,
          // right-aligned figures and wrapped lines land where they print.
          const natural = pdf.getTextWidth(o.str) + cs * o.str.length
          const target = (o.right - o.left) * MM
          const scale = natural > 0 && o.str.length > 1 && !o.center ? Math.min(1.3, Math.max(0.7, target / natural)) : 1
          const tx = o.center ? X((o.left + o.right) / 2) - natural / 2 : X(o.left)
          if (o.a < 1) setAlpha(o.a)
          pdf.text(o.str, tx, Y(o.baseline), { baseline: 'alphabetic', horizontalScale: scale })
          if (o.underline) {
            pdf.setDrawColor(...o.rgb)
            pdf.setLineWidth(Math.max(0.15, o.size * 0.06 * MM))
            const uy = Y(o.baseline) + o.size * 0.12 * MM
            pdf.line(X(o.left), uy, X(o.right), uy)
          }
          if (o.a < 1) setAlpha(1)
        }
      }
      pdf.setCharSpace(0)
    })

    // Footer on every page.
    const firmName = opts.firm.legal_name || opts.firm.name
    const left = `${firmName} · ${opts.footNote ?? 'Computer-generated document'}`
    const generated = `Generated ${format(new Date(), 'd MMM yyyy, h:mm a')} · `
    const total = pdf.getNumberOfPages()
    for (let p = 1; p <= total; p++) {
      pdf.setPage(p)
      const fy = PAGE_H - 9
      pdf.setFillColor(231, 229, 228)
      pdf.rect(16, fy - 5, PAGE_W - 32, 0.26, 'F')
      pdf.setFontSize(9.5 * 0.75)
      pdf.setCharSpace(0)
      pdf.setFont('Inter-400', 'normal')
      pdf.setTextColor(168, 162, 158)
      const pageLabel = total > 1 ? ` · Page ${p} of ${total}` : ''
      const leftMax = PAGE_W - 32 - pdf.getTextWidth('Generated 00 Mmm 0000, 00:00 PM · The Counsel · Page 00 of 00') - 8
      const leftLines = (pdf.splitTextToSize(left, leftMax) as string[]).slice(0, 2)
      leftLines.forEach((t, i) => pdf.text(t, 16, fy + i * 3.3, { baseline: 'alphabetic', horizontalScale: 1 }))
      pdf.setFont('Inter-600', 'normal')
      const brandW = pdf.getTextWidth('The Counsel')
      pdf.setFont('Inter-400', 'normal')
      const tailW = pdf.getTextWidth(pageLabel)
      const genW = pdf.getTextWidth(generated)
      let x = PAGE_W - 16 - tailW - brandW - genW
      pdf.text(generated, x, fy, { baseline: 'alphabetic', horizontalScale: 1 })
      x += genW
      pdf.setFont('Inter-600', 'normal')
      pdf.setTextColor(...GOLD)
      pdf.text('The Counsel', x, fy, { baseline: 'alphabetic', horizontalScale: 1 })
      x += brandW
      if (pageLabel) {
        pdf.setFont('Inter-400', 'normal')
        pdf.setTextColor(168, 162, 158)
        pdf.text(pageLabel, x, fy, { baseline: 'alphabetic', horizontalScale: 1 })
      }
    }

    pdf.setProperties({ title: opts.title, creator: 'The Counsel' })
    return pdf.output('blob')
  } finally {
    frame.remove()
  }
}
