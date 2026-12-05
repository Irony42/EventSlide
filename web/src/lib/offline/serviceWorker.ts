import { deleteOutboxDb, outboxHoldsPhotos } from './indexedDbOutbox'
import { ownCacheNames } from '../pwa/appShell'
import { resolveOfflineQueue } from './killSwitch'
import { shareLoadedLocales } from '../pwa/shareLoadedLocales'
import { KILL_MESSAGE, OUTBOX_SYNC_TAG, PUSH_ONLY_MESSAGE, QUEUE_ON_MESSAGE } from './names'

/**
 * Registering — and, just as importantly, un-registering — the upload worker.
 *
 * The worker has two jobs: finishing an upload the guest is no longer watching, and
 * answering for the app shell when the network will not. The second is what lets an
 * installed EventSlide open with no connection, and it is also what makes Chromium
 * willing to fire `beforeinstallprompt` at all.
 *
 * Both are narrow, and the shell answer is network-first, so a bug in the worker can
 * delay a photo or serve one stale document to somebody with no network — it cannot put
 * a working deploy behind a cache. This module is the undo button for when it does
 * something worse than that.
 */

export { KILL_MESSAGE, OUTBOX_SYNC_TAG, PUSH_ONLY_MESSAGE, QUEUE_ON_MESSAGE }

/**
 * `ServiceWorkerRegistration.sync` is a living-standard addition TypeScript's DOM
 * library does not declare, so the capability is described here rather than asserted
 * away with a cast. Present on Chromium, absent on WebKit, which is exactly why the
 * foreground drain is the primary path and this is the bonus.
 */
interface SyncCapableRegistration extends ServiceWorkerRegistration {
  readonly sync?: { register(tag: string): Promise<void> }
}

const supported = (): boolean => typeof navigator !== 'undefined' && 'serviceWorker' in navigator

/**
 * Installs the worker, or does nothing at all.
 *
 * Never rejects. A guest whose browser refuses the registration — an insecure origin,
 * a locked-down webview, a quota refusal — must still get the upload screen, and the
 * foreground drain works without a worker.
 */
export const registerUploadWorker = async (url = '/sw.js'): Promise<boolean> => {
  if (!supported()) return false
  try {
    const registration = await navigator.serviceWorker.register(url, { scope: '/' })
    // A worker that was put in push-only mode serves again now that the queue is on.
    postWhenActive(registration, { type: QUEUE_ON_MESSAGE })
    // The table the page loaded before this worker controlled it is kept once it does.
    shareLoadedLocales()
    return true
  } catch (cause) {
    // Warned rather than swallowed: a registration failing in production is worth
    // seeing in a console someone eventually opens, and `no-console` allows warn.
    console.warn('the upload worker could not be registered', cause)
    return false
  }
}

/**
 * Posts a message to the registration's worker **once it is active**: a worker still installing or
 * waiting has no `active` yet, and a message posted to nothing is lost. Never throws.
 */
export const postWhenActive = (
  registration: ServiceWorkerRegistration,
  message: { readonly type: string },
): void => {
  if (registration.active !== null) {
    registration.active.postMessage(message)
    return
  }
  const pending = registration.installing ?? registration.waiting
  if (pending === null) return
  const send = (): void => {
    if (pending.state !== 'activated') return
    pending.removeEventListener('statechange', send)
    registration.active?.postMessage(message)
  }
  pending.addEventListener('statechange', send)
}

/** Whether a browser notification is subscribed on this registration. Never rejects. */
const holdsPushSubscription = async (registration: ServiceWorkerRegistration): Promise<boolean> => {
  try {
    return (await registration.pushManager.getSubscription()) !== null
  } catch {
    return false
  }
}

/**
 * Registers the worker for a host who asked for browser notifications (spec 30, lot 4), whether or not
 * the offline queue is on: the push handlers live in the same worker, and a page that turned the queue
 * off registered none. Resolves to the ready registration, or `null` when the browser cannot (an
 * insecure origin, no worker bundle in a development build). Never rejects.
 */
export const ensurePushWorker = async (
  url = '/sw.js',
  queueOn: boolean = resolveOfflineQueue(window.location.search),
): Promise<ServiceWorkerRegistration | null> => {
  if (!supported()) return null
  try {
    const registration = await navigator.serviceWorker.register(url, { scope: '/' })
    // The queue is off: the worker is here for the notification only, and is told so (once it is active,
    // and again at every load: a worker that has been stopped and started keeps it, in its own storage).
    if (!queueOn) postWhenActive(registration, { type: PUSH_ONLY_MESSAGE })
    return await navigator.serviceWorker.ready
  } catch (cause) {
    console.warn('the notification worker could not be registered', cause)
    return null
  }
}

/**
 * Removes every worker this origin has (but one a browser notification is subscribed on, which only stops serving the shell and the outbox) and the cached shell, and the outbox database once it is empty.
 *
 * Unregistering the worker is what stops it re-creating a database on the next sync. The database
 * itself is deleted only when no photo is waiting in it (SEC-06): the switch arrives by URL, a join
 * link is forwarded in group chats, and a guest must not lose photos they believe are queued to a
 * query string they never typed. With photos waiting the database stays, and the upload screen of
 * the event drains it from the page (`useOutbox`, with no worker and no new entry accepted); the
 * emptied database is deleted by the next load. A database that cannot be opened counts as empty,
 * so the switch still gets a broken outbox out of the way.
 */
export const removeUploadWorker = async (): Promise<void> => {
  if (supported()) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations()
      for (const registration of registrations) {
        // A browser notification (spec 30, lot 4) lives on the registration: unregistering it would
        // silently end a host's notifications. The worker is told to stop doing the rest instead.
        if (await holdsPushSubscription(registration)) {
          postWhenActive(registration, { type: PUSH_ONLY_MESSAGE })
          continue
        }
        registration.active?.postMessage({ type: KILL_MESSAGE })
        await registration.unregister()
      }
    } catch (cause) {
      console.warn('the upload worker could not be removed', cause)
    }
  }
  // The page deletes the caches as well as asking the worker to. A worker that was
  // already dead, or one killed before its message handler ran, leaves them behind
  // otherwise — and a stale shell cache with no worker to update it is the one failure
  // a kill switch exists to prevent.
  await dropShellCaches()
  if (!(await outboxHoldsPhotos())) await deleteOutboxDb()
}

/** Deletes every cache this app's worker has ever made, from the page. */
const dropShellCaches = async (): Promise<void> => {
  if (typeof caches === 'undefined') return
  try {
    const names = await caches.keys()
    await Promise.all(ownCacheNames(names).map((name) => caches.delete(name)))
  } catch (cause) {
    console.warn('the cached app shell could not be removed', cause)
  }
}

/**
 * Asks the browser to finish the outbox later, even if this tab is gone.
 *
 * Best-effort by construction: `sync` is absent on WebKit, and a `register` call can be
 * refused outright when the user has denied background activity. Resolves to whether
 * the browser took the job, which the caller uses for nothing but a log — the page
 * drains on `online` regardless, and that is the path every guest gets.
 */
export const requestBackgroundSync = async (): Promise<boolean> => {
  if (!supported()) return false
  try {
    const registration: SyncCapableRegistration = await navigator.serviceWorker.ready
    if (registration.sync === undefined) return false
    await registration.sync.register(OUTBOX_SYNC_TAG)
    return true
  } catch {
    return false
  }
}

/**
 * Whether this browser can finish an upload with no page open (Background Sync).
 *
 * The guest screen reads it to choose a sentence: where it is `true`, "you can close this page"
 * is honest; where it is `false` (every iPhone, and any browser with no worker) the photos
 * leave only while a page of the app is open, and that sentence would cost the guest their
 * evening's photos. The answer is the registration's own `sync` member, the same test
 * {@link requestBackgroundSync} makes before it registers.
 *
 * Resolves `false` and never rejects. It also resolves `false` when no worker has been
 * registered yet, because `navigator.serviceWorker.ready` would then wait for ever: the
 * registration is looked up with `getRegistration`, and a page nothing registered a worker for
 * has nothing that could finish an upload without it.
 */
export const supportsBackgroundSync = async (): Promise<boolean> => {
  if (!supported()) return false
  try {
    const registration: SyncCapableRegistration | undefined =
      await navigator.serviceWorker.getRegistration()
    return registration !== undefined && 'sync' in registration
  } catch {
    return false
  }
}
