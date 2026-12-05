/**
 * What the service worker downloads at install, and what it only keeps once the page has asked.
 *
 * Pure and free of `node:` imports on purpose: `web/vite.sw.config.ts` imports it to turn the
 * build's manifest into the worker's lists, and `precachePlan.test.ts` runs it directly. The
 * config itself belongs to no vitest project, which is how a wrong pattern here went unnoticed
 * once already.
 *
 * Two lists come out of a manifest:
 *
 * - `precache`: the entry chunk, everything it imports statically, their CSS, and `/`. Downloaded
 *   by every visitor when the worker installs.
 * - `localeChunks`: the lazy language tables (`src/lib/i18n/<locale>.ts`, see `localeTables.ts`),
 *   ~60 kB gzipped each. **Not** downloaded at install: a guest reads one language, so five of the
 *   six would be dead weight on a saturated venue Wi-Fi. The worker caches the one the page
 *   actually requests (`respondFromLocaleCache`), cache-first because the file name is hashed.
 */

export interface ManifestEntry {
  readonly file: string
  readonly src?: string
  readonly css?: readonly string[]
  readonly imports?: readonly string[]
  readonly isEntry?: boolean
}

export type Manifest = Readonly<Record<string, ManifestEntry>>

export interface PrecachePlan {
  readonly precache: readonly string[]
  readonly localeChunks: readonly string[]
}

/** The manifest `src` of a lazy language table. French is eager and so is not matched. */
export const LOCALE_TABLE_SRC = /^src\/lib\/i18n\/(?:de|en|es|it|nl|pt)\.ts$/

export const planPrecache = (manifest: Manifest): PrecachePlan => {
  const precache = new Set<string>(['/'])
  const seen = new Set<string>()
  const add = (key: string): void => {
    if (seen.has(key)) return
    seen.add(key)
    const entry = manifest[key]
    if (entry === undefined) return
    precache.add(`/${entry.file}`)
    for (const style of entry.css ?? []) precache.add(`/${style}`)
    for (const imported of entry.imports ?? []) add(imported)
  }

  const localeChunks = new Set<string>()
  for (const [key, entry] of Object.entries(manifest)) {
    if (entry.isEntry === true) add(key)
    if (entry.src !== undefined && LOCALE_TABLE_SRC.test(entry.src)) {
      localeChunks.add(`/${entry.file}`)
    }
  }

  // A table that is also reachable statically is already downloaded at install; keeping it in
  // the runtime list too would only make the worker answer it from two places.
  return {
    precache: [...precache],
    localeChunks: [...localeChunks].filter((url) => !precache.has(url)),
  }
}

/** Whether a request path is one of the lazy language tables the build listed. */
export const isLocaleChunkPath = (pathname: string, localeChunks: readonly string[]): boolean =>
  localeChunks.includes(pathname)

export interface LocaleCacheOptions {
  readonly fetch: typeof fetch
  readonly match: (request: Request) => Promise<Response | undefined>
  readonly put: (request: Request, response: Response) => Promise<void>
}

/**
 * Answers a language-table request: the cached copy if this client has loaded that table
 * before, the network otherwise, keeping what the network returned.
 *
 * Cache-first is safe here, unlike for the rest of the shell: the file name carries a content
 * hash, so a new deploy asks for a new URL and a cached entry can never be stale. Only a
 * successful response is kept (a 404 or a 5xx would pin an error offline), and a failure to
 * store never fails the page's request.
 */
export const respondFromLocaleCache = async (
  request: Request,
  { fetch, match, put }: LocaleCacheOptions,
): Promise<Response> => {
  const cached = await match(request)
  if (cached !== undefined) return cached
  const response = await fetch(request)
  if (response.ok) {
    try {
      await put(request, response.clone())
    } catch {
      // Quota or a closed cache: the table is still served from the network this time.
    }
  }
  return response
}
