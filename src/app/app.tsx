import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { AppProviders } from '@/app/providers'
import { router } from '@/app/router'
import { CookieConsent } from '@/shared/components/cookie-consent'

/** Scroll to the #hash target on in-page links, otherwise to the top on every new page. */
function useScrollOnNavigate() {
  useEffect(() => {
    let last = router.state.location.pathname + router.state.location.search
    return router.subscribe((state) => {
      if (state.navigation.state !== 'idle') return
      const { pathname, search, hash } = state.location
      const key = pathname + search
      const samePage = key === last
      last = key
      if (hash) {
        // The target page may still be loading, so keep looking for the anchor for a moment.
        const id = decodeURIComponent(hash.slice(1))
        let tries = 0
        const find = () => {
          const el = document.getElementById(id)
          if (el) el.scrollIntoView({ behavior: samePage ? 'smooth' : 'auto' })
          else if (++tries < 40) setTimeout(find, 50)
        }
        requestAnimationFrame(find)
      } else if (!samePage) {
        window.scrollTo(0, 0)
      }
    })
  }, [])
}

export function App() {
  useScrollOnNavigate()
  // The live app has now replaced any prerendered markup; reveal the root (see index.html).
  useEffect(() => {
    document.getElementById('root')?.removeAttribute('data-prerendered')
    document.documentElement.classList.remove('ssr-hide')
  }, [])
  return (
    <AppProviders>
      <RouterProvider router={router} />
      <CookieConsent />
    </AppProviders>
  )
}
