import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { planPrecache, type Manifest, type PrecachePlan } from './src/lib/pwa/precachePlan'
import { noThirdPartyCode } from './thirdPartyNotices'

const here = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))

const CLIENT_DIR = here('../dist/client')

/**
 * What the worker precaches and what it caches at runtime, read from the build that just finished.
 *
 * Vite hashes asset file names, so the lists cannot be written by hand and cannot be
 * discovered at runtime — the worker has no directory listing. `build.manifest` in
 * `web/vite.config.ts` writes the mapping, and this reads it back. The decision itself
 * (entry graph precached, lazy language tables runtime-cached) is `planPrecache`, a pure function
 * tested in `web/src/lib/pwa/precachePlan.test.ts`; this file only reads the manifest and injects.
 */
const plan = (): PrecachePlan =>
  planPrecache(JSON.parse(readFileSync(`${CLIENT_DIR}/.vite/manifest.json`, 'utf8')) as Manifest)

/**
 * Injects the precache list, the language-table list and a cache name derived from both.
 *
 * The cache name has to change when the build does, or a guest keeps yesterday's bundle
 * for as long as their browser keeps the cache. Hashing the lists gives that for free:
 * same build, same name; new build, new name, and `activate` deletes the old one — language
 * tables kept at runtime go with it, so a deploy never leaves a stale table behind.
 */
const injectPrecache = (): Plugin => ({
  name: 'eventslide:inject-precache',
  config() {
    const { precache, localeChunks } = plan()
    const version = createHash('sha256')
      .update(JSON.stringify([precache, localeChunks]))
      .digest('hex')
      .slice(0, 12)
    return {
      define: {
        __PRECACHE_URLS__: JSON.stringify(precache),
        __LOCALE_CHUNK_URLS__: JSON.stringify(localeChunks),
        __PRECACHE_VERSION__: JSON.stringify(version),
      },
    }
  },
})

/**
 * The upload worker's own build.
 *
 * A second config rather than a second entry in the app's, because a service worker
 * cannot be a hashed asset: the browser fetches it by a fixed URL, and a worker at
 * `/sw-a1b2c3d4.js` would be a new worker on every deploy with the old one never
 * removed. `entryFileNames: 'sw.js'` is the whole reason this file exists.
 *
 * `format: 'iife'` — a classic worker script, not a module one. Module service workers
 * are Chromium-and-recent-Safari only, and the browsers that lack them are exactly the
 * ones whose guests are on the worst Wi-Fi.
 *
 * Runs after the app build, reads its manifest, and must not empty the directory it
 * writes into. See `build:web` in package.json.
 */
export default defineConfig({
  root: here('.'),
  // `sw.js` bundles no third-party code, so it has no notices to ship. The check turns the
  // day that stops being true into a failed build instead of an unlicensed download.
  plugins: [injectPrecache(), noThirdPartyCode('sw.js')],

  build: {
    outDir: CLIENT_DIR,
    emptyOutDir: false,
    sourcemap: true,
    // The worker is served to phones and is small; a warning here would mean something
    // large was imported by accident, which is worth hearing about immediately.
    chunkSizeWarningLimit: 40,
    rollupOptions: {
      input: here('./sw/serviceWorker.ts'),
      output: {
        entryFileNames: 'sw.js',
        // A classic worker script, not a module one. `iife` also means one file, which
        // a worker needs by definition: it has no loader to fetch a chunk with.
        format: 'iife',
      },
    },
  },
})
