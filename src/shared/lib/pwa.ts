/**
 * Installable-app (PWA) plumbing: service worker registration and the
 * "Add to Home Screen" prompt.
 *
 * Android/Chrome fires `beforeinstallprompt`, which we hold on to so a button
 * can trigger the native install sheet later. iOS Safari has no such event —
 * installing is only ever Share → Add to Home Screen — so for iOS we just
 * detect the platform and show instructions instead.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function subscribeInstall(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function canPromptInstall(): boolean {
  return deferred !== null && !installed
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  // iPadOS reports itself as a Mac; the touch check tells them apart.
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isAndroid(): boolean {
  return typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
}

/** Opens the native install sheet (Android/desktop Chrome). Resolves true if the user installed. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const ev = deferred
  deferred = null
  emit()
  await ev.prompt()
  const { outcome } = await ev.userChoice
  return outcome === 'accepted'
}

export function setupPwa(): void {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()                       // keep Chrome's mini-infobar quiet; we show our own button
    deferred = e as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    emit()
  })
  if (import.meta.env.PROD) watchForNewRelease()
  // Dev server rebuilds constantly; a caching worker there only gets in the way.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    })
  }
}

/**
 * Picks up a new release without the user having to close the app.
 *
 * A phone app (installed PWA) left in the background keeps running the code
 * it first loaded — for days — so new features never appear. Each time the
 * app comes back to the front (and every 15 minutes while open) we compare
 * the page's main bundle with the live one. When a new release is out:
 *  - coming back to the app, we reload straight away, unless the person is
 *    mid-way through something (a dialog open, typing in a field, a new/edit
 *    page) — then
 *  - the next link or menu tap loads the new version instead of the old one.
 */
function watchForNewRelease(): void {
  const entry = (doc: Document | string) => {
    if (typeof doc === 'string') return doc.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null
    const el = doc.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')
    return el ? new URL(el.src).pathname : null
  }
  const current = entry(document)
  if (!current) return
  let outdated = false
  let checking = false

  const check = async () => {
    if (outdated || checking || !navigator.onLine) return outdated
    checking = true
    try {
      const res = await fetch('/', { cache: 'no-store', headers: { Accept: 'text/html' } })
      const live = res.ok ? entry(await res.text()) : null
      if (live && live !== current) outdated = true
    } catch { /* offline — try again later */ } finally { checking = false }
    return outdated
  }

  const busy = () => {
    const a = document.activeElement as HTMLElement | null
    return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'))
      || Boolean(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))
      || /\/(new|edit)(\/|$)/.test(location.pathname)
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    void check().then((isOld) => { if (isOld && !busy()) location.reload() })
  })
  setInterval(() => { if (document.visibilityState === 'visible') void check() }, 15 * 60_000)

  // Once outdated, a tap on any in-app link loads the page fresh (new code).
  document.addEventListener('click', (e) => {
    if (!outdated || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
    const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return
    const url = new URL(link.href, location.href)
    if (url.origin !== location.origin) return
    e.preventDefault()
    e.stopPropagation()
    location.assign(url.href)
  }, true)
}
