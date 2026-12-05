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

  // A table's own static imports must be offline too, or the table loads and then fails on its
  // import. Today they are all shared with the entry graph and so already precached.
  const privateImports = (key: string, into: Set<string>): void => {
    for (const imported of manifest[key]?.imports ?? []) {
      const entry = manifest[imported]
      if (entry === undefined || precache.has(`/${entry.file}`) || into.has(`/${entry.file}`)) {
        continue
      }
      into.add(`/${entry.file}`)
      privateImports(imported, into)
    }
  }
  for (const [key, entry] of Object.entries(manifest)) {
    if (entry.src !== undefined && LOCALE_TABLE_SRC.test(entry.src))
      privateImports(key, localeChunks)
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
  /** Keeps the worker alive until the background store finishes (`event.waitUntil`). */
  readonly keepAlive?: (work: Promise<void>) => void
}

/**
 * Answers a language-table request: the cached copy if this client has loaded that table
 * before, the network otherwise, keeping what the network returned.
 *
 * Cache-first is safe here, unlike for the rest of the shell: the file name carries a content
 * hash, so a new deploy asks for a new URL and a cached entry can never be stale. Only a
 * successful response is kept (a 404 or a 5xx would pin an error offline), the store happens in
 * the background, and a failure to store never fails the page's request.
 */
export const respondFromLocaleCache = async (
  request: Request,
  { fetch, match, put, keepAlive }: LocaleCacheOptions,
): Promise<Response> => {
  const cached = await match(request)
  if (cached !== undefined) return cached
  const response = await fetch(request)
  if (response.ok) {
    // Stored in the background: `put` settles only once the whole body is read, and the page's
    // import must not wait for the table to be written before it can start parsing it.
    // A failure to store (quota, a closed cache) leaves the table served from the network this time.
    const stored = put(request, response.clone()).catch(() => undefined)
    keepAlive?.(stored)
  }
  return response
}

export interface StoreLocaleChunksOptions {
  readonly origin: string
  readonly localeChunks: readonly string[]
  readonly fetch: typeof fetch
  readonly match: (request: Request) => Promise<Response | undefined>
  readonly put: (request: Request, response: Response) => Promise<void>
}

/**
 * Fetches and keeps the language tables a page says it loaded, for the first visit where the page
 * fetched them before this worker controlled it (see `shareLoadedLocales.ts`). `paths` is whatever
 * the page names; only paths that are in the build's own table list are touched, one request
 * each, and one already cached is not fetched. A failed fetch or store is skipped: the next load
 * online tries again through `respondFromLocaleCache`.
 */
export const storeLocaleChunks = async (
  paths: readonly string[],
  { origin, localeChunks, fetch, match, put }: StoreLocaleChunksOptions,
): Promise<void> => {
  const wanted = [...new Set(paths)].filter((path) => isLocaleChunkPath(path, localeChunks))
  await Promise.all(
    wanted.map(async (path) => {
      try {
        const request = new Request(new URL(path, origin))
        if ((await match(request)) !== undefined) return
        const response = await fetch(request)
        if (response.ok) await put(request, response)
      } catch {
        // Offline again, or the cache is closed: the table is simply not kept this time.
      }
    }),
  )
}
