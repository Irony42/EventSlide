import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './design-system/tokens.css'
import './design-system/base.css'
import { AboutProvider } from './lib/AboutProvider'
import { ApiProvider } from './lib/ApiProvider'
import { ErrorBoundary } from './app/ErrorBoundary'
import { AppRoutes } from './app/router'
import { api } from './lib/api/client'
import { LocaleProvider } from './lib/i18n/LocaleProvider'
import { startLocale } from './lib/i18n/startLocale'
import { resolveOfflineQueue } from './lib/offline/killSwitch'
import { watchForInstall } from './lib/pwa/install'
import { shareLoadedLocales } from './lib/pwa/shareLoadedLocales'
import { registerUploadWorker, removeUploadWorker } from './lib/offline/serviceWorker'

/**
 * The composition root of the web app: the one file that names the real API instance.
 *
 * Import order is load-bearing — tokens first, then the reset that consumes them.
 * Nothing else in the app imports a stylesheet globally.
 */
const container = document.getElementById('root')

if (container === null) {
  throw new Error('#root is missing from index.html; the app has nowhere to mount.')
}

/**
 * The upload worker, or its removal.
 *
 * The switch is read on every build, and only the *registration* is gated on a
 * production bundle. `/sw.js` is emitted by `web/vite.sw.config.ts` during
 * `npm run build`, so the dev server has nothing to serve and registering there would
 * fail on every reload — but `?offline=off` still has to work in development, because
 * the queue itself runs there (over the in-memory fallback) and a developer holding a
 * misbehaving build is exactly who needs to turn it off.
 *
 * The "off" path is not a no-op, and that is the point of having it: it unregisters a
 * worker already installed on the guest's phone and drops its caches. A kill switch that
 * only stopped new installations would leave the bad build running on exactly the devices
 * it was breaking. It deletes the outbox database only when no photo is waiting in it
 * (SEC-06: the switch arrives by URL, and a forwarded link must not cost a guest their
 * photos); otherwise the upload screen sends them from the page.
 *
 * The end-to-end suite runs against the built client, so it exercises the real
 * registration rather than a branch nothing takes.
 */
if (resolveOfflineQueue(window.location.search)) {
  if (import.meta.env.PROD) void registerUploadWorker()
} else {
  void removeUploadWorker()
}

/**
 * Started before anything renders, and that placement is the feature.
 *
 * `beforeinstallprompt` fires once per document load. A guest goes `/join/:code` then
 * `navigate` to `/e/:slug/upload` — one document — so Chromium fires it while the join
 * screen is up, long before the upload screen that wants it exists. Listening from a
 * component means never hearing it.
 */
watchForInstall()

/**
 * Rendered once the reader's language table is in memory (`startLocale`): French is in this
 * chunk and costs nothing, any other language is one more request, taken before the first
 * paint so the join screen never appears in French first.
 */
const start = await startLocale()

// The table just loaded may have been fetched before the worker controlled the page: the worker is told
// so it keeps it for the offline reload (a no-op in French, with no worker, or when already done).
if (import.meta.env.PROD && resolveOfflineQueue(window.location.search)) shareLoadedLocales()

createRoot(container).render(
  <StrictMode>
    {/* Above the crash boundary, and only for that: the boundary is the one screen a
        guest can reach that no layout owns, and "nothing is lost, your photos are on the
        server" is worth nothing in a language they do not read. It holds no state a
        crash could corrupt — a locale and a lookup table — so putting it outside costs
        nothing the boundary was protecting.

        It reads the locale where it sits, which is above the route table — so it speaks
        the reader's own language, which is right for the guest surface and for the host
        console and wrong for exactly one screen. A crash under /e/:slug/display would
        render here in the language of whichever laptop was plugged into the projector,
        in front of a room that was promised the event's. That is why WallLayout carries a
        boundary of its own, inside its DeferredLocale, and catches first; HostLayout
        carries one too, for a reason that is no longer about language and is written
        down there. This one covers what is left: the guest surface, and anything that
        fails above the router. */}
    <LocaleProvider initialLocale={start}>
      {/* Outermost of the rest, so a crash inside a provider is still caught and still
          shows a way back rather than a white screen on a projector. */}
      <ErrorBoundary>
        <ApiProvider api={api}>
          {/* Above the router, which reads it to know whether a client space exists. */}
          <AboutProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </AboutProvider>
        </ApiProvider>
      </ErrorBoundary>
    </LocaleProvider>
  </StrictMode>,
)
