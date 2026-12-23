/**
 * The rehearsal's key, kept in this tab so that a reload does not end the test (spec 54, 1.3).
 *
 * The key is a secret and leaves the address as soon as it is read, so `sessionStorage` is the only
 * place it may wait: this tab, and gone with it. It is erased as soon as it has served (the one
 * photograph is sent) or can serve no more (expired); what stays then is a word saying which, so the
 * page can tell the truth after a reload.
 */

/** The life of a rehearsal (`TEST_SESSION_MS` of the domain). The server remains the judge: this
 *  only erases a key that can no longer be right, counted from its arrival, which is after its birth. */
export const TEST_KEY_TTL_MS = 20 * 60 * 1000

export type TestLink =
  | { readonly status: 'key'; readonly key: string; readonly until: number }
  | { readonly status: 'sent' }
  | { readonly status: 'expired' }
  | { readonly status: 'none' }

const storageKey = (slug: string): string => `eventslide.guestTest.${slug}`

const write = (slug: string, link: TestLink): void => {
  try {
    window.sessionStorage.setItem(storageKey(slug), JSON.stringify(link))
  } catch {
    // A browser that refuses storage keeps the test working until the page is reloaded.
  }
}

export const saveTestKey = (slug: string, key: string, nowMs: number): void =>
  write(slug, { status: 'key', key, until: nowMs + TEST_KEY_TTL_MS })

export const markTestSent = (slug: string): void => write(slug, { status: 'sent' })

export const expireTestKey = (slug: string): void => write(slug, { status: 'expired' })

/** What this tab knows of the test. A read only: a key past its time is reported expired here and
 *  erased by the caller (`expireTestKey`). */
export const readTestLink = (slug: string, nowMs: number): TestLink => {
  try {
    const held: unknown = JSON.parse(window.sessionStorage.getItem(storageKey(slug)) ?? 'null')
    if (typeof held !== 'object' || held === null || !('status' in held)) return { status: 'none' }
    if (held.status === 'sent' || held.status === 'expired') return { status: held.status }
    if (
      held.status !== 'key' ||
      !('key' in held) ||
      typeof held.key !== 'string' ||
      !('until' in held) ||
      typeof held.until !== 'number'
    ) {
      return { status: 'none' }
    }
    return nowMs < held.until
      ? { status: 'key', key: held.key, until: held.until }
      : { status: 'expired' }
  } catch {
    return { status: 'none' }
  }
}
