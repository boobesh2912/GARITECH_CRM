import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/index.css'
import { App } from '@/app/App'
import { reloadOnceForNewVersion } from '@/app/ErrorBoundary'

// Vite fires this when a lazy page file is gone (the site was updated while this tab was open).
window.addEventListener('vite:preloadError', (e) => { if (reloadOnceForNewVersion('dynamically imported module')) e.preventDefault() })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// PWA: cache static assets only (see public/sw.js). Private API data is never cached.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* non-critical */ })
  })
}
