import { localeLoaders } from '../i18n/localeTables'
import { describe, expect, it, vi } from 'vitest'
import {
  isLocaleChunkPath,
  LOCALE_TABLE_SRC,
  planPrecache,
  respondFromLocaleCache,
  storeLocaleChunks,
  type Manifest,
} from './precachePlan'

/**
 * What the worker downloads at install versus what it keeps once a client has loaded it.
 *
 * `web/vite.sw.config.ts` belongs to no vitest project, so a wrong pattern there shipped
 * unnoticed once; the decision now lives in `planPrecache` and is tested here, on a manifest
 * shaped like the one Vite writes.
 */

const LANGS = ['de', 'en', 'es', 'it', 'nl', 'pt'] as const

const indexEntry = {
  file: 'assets/index-a1.js',
  src: 'index.html',
  isEntry: true,
  css: ['assets/index-a1.css'],
  imports: ['_react-b2.js', '_formatters-c3.js'],
}

const manifest: Manifest = {
  'index.html': indexEntry,
  '_react-b2.js': { file: 'assets/react-b2.js' },
  '_formatters-c3.js': { file: 'assets/formatters-c3.js', imports: ['_react-b2.js'] },
  'src/features/admin/AdminConsole.tsx': {
    file: 'assets/AdminConsole-d4.js',
    src: 'src/features/admin/AdminConsole.tsx',
  },
  ...Object.fromEntries(
    LANGS.map((lang) => [
      `src/lib/i18n/${lang}.ts`,
      {
        file: `assets/${lang}-h${lang}.js`,
        src: `src/lib/i18n/${lang}.ts`,
        imports: ['_formatters-c3.js'],
      },
    ]),
  ),
}

describe('planPrecache', () => {
  const plan = planPrecache(manifest)

  it('precaches the shell: the document, the entry chunk, its imports and its CSS', () => {
    expect([...plan.precache].sort()).toEqual(
      [
        '/',
        '/assets/index-a1.js',
        '/assets/index-a1.css',
        '/assets/react-b2.js',
        '/assets/formatters-c3.js',
      ].sort(),
    )
  })

  it('precaches none of the six non-French language tables', () => {
    for (const lang of LANGS) {
      expect(plan.precache).not.toContain(`/assets/${lang}-h${lang}.js`)
    }
  })

  it('lists exactly the six language tables for runtime caching', () => {
    expect([...plan.localeChunks].sort()).toEqual(LANGS.map((l) => `/assets/${l}-h${l}.js`).sort())
  })

  it('leaves other lazy chunks to the network', () => {
    expect(plan.precache).not.toContain('/assets/AdminConsole-d4.js')
    expect(plan.localeChunks).not.toContain('/assets/AdminConsole-d4.js')
  })

  it('does not runtime-cache a table the entry already imports statically', () => {
    const eagerPlan = planPrecache({
      ...manifest,
      'index.html': { ...indexEntry, imports: ['src/lib/i18n/de.ts'] },
    })

    expect(eagerPlan.precache).toContain('/assets/de-hde.js')
    expect(eagerPlan.localeChunks).not.toContain('/assets/de-hde.js')
  })

  it('runtime-caches a chunk only a language table imports, so the table is not cut off offline', () => {
    const withPrivate = planPrecache({
      ...manifest,
      'src/lib/i18n/it.ts': {
        file: 'assets/it-hit.js',
        src: 'src/lib/i18n/it.ts',
        imports: ['_formatters-c3.js', '_itonly-e5.js'],
      },
      '_itonly-e5.js': { file: 'assets/itonly-e5.js' },
    })

    expect(withPrivate.localeChunks).toContain('/assets/itonly-e5.js')
    expect(withPrivate.precache).not.toContain('/assets/itonly-e5.js')
    expect(withPrivate.localeChunks).not.toContain('/assets/formatters-c3.js')
  })

  it('survives an import cycle and a dangling import key', () => {
    const odd: Manifest = {
      'index.html': { file: 'a.js', isEntry: true, imports: ['_x.js', '_missing.js'] },
      '_x.js': { file: 'x.js', imports: ['index.html'] },
    }

    expect([...planPrecache(odd).precache].sort()).toEqual(['/', '/a.js', '/x.js'])
  })
})

describe('LOCALE_TABLE_SRC', () => {
  it.each(LANGS)('matches the %s table', (lang) => {
    expect(LOCALE_TABLE_SRC.test(`src/lib/i18n/${lang}.ts`)).toBe(true)
  })

  it.each([
    'src/lib/i18n/fr.ts',
    'src/lib/i18n/localeTables.ts',
    'src/lib/i18n/de.test.ts',
    'src/lib/i18n/xde.ts',
    'src/lib/i18n/sub/de.ts',
  ])('does not match %s', (src) => {
    expect(LOCALE_TABLE_SRC.test(src)).toBe(false)
  })

  it('matches every lazy language localeTables.ts loads, and only those', () => {
    // A language added to the loaders and not to the pattern would silently be neither
    // precached nor kept offline. Each loader imports `./<locale>`, so the key is the file name.
    const lazy = Object.keys(localeLoaders)

    expect([...lazy].sort()).toEqual([...LANGS])
    for (const lang of lazy) expect(LOCALE_TABLE_SRC.test(`src/lib/i18n/${lang}.ts`)).toBe(true)
  })
})

describe('isLocaleChunkPath', () => {
  it('recognises a listed table by its exact path only', () => {
    const list = ['/assets/it-h1.js']

    expect(isLocaleChunkPath('/assets/it-h1.js', list)).toBe(true)
    expect(isLocaleChunkPath('/assets/it-h2.js', list)).toBe(false)
    expect(isLocaleChunkPath('/assets/index-a1.js', list)).toBe(false)
  })
})

describe('respondFromLocaleCache', () => {
  const ORIGIN = 'https://photos.example'
  const request = (path: string): Request => new Request(`${ORIGIN}${path}`)
  const offline = async (): Promise<Response> => {
    throw new TypeError('Failed to fetch')
  }

  it('keeps a table the first time it is loaded online, then serves it with no network', async () => {
    const store = new Map<string, Response>()
    const put = async (r: Request, response: Response): Promise<void> => {
      store.set(r.url, response)
    }
    const match = async (r: Request): Promise<Response | undefined> => store.get(r.url)?.clone()

    const first = await respondFromLocaleCache(request('/assets/it-h1.js'), {
      fetch: async () => new Response('italian'),
      match,
      put,
    })
    expect(await first.text()).toBe('italian')

    const again = await respondFromLocaleCache(request('/assets/it-h1.js'), {
      fetch: offline,
      match,
      put,
    })
    expect(await again.text()).toBe('italian')
  })

  it('answers from the cache without touching the network (the name is hashed, so it is never stale)', async () => {
    const fetcher = vi.fn(async () => new Response('fresh'))

    const response = await respondFromLocaleCache(request('/assets/it-h1.js'), {
      fetch: fetcher,
      match: async () => new Response('cached'),
      put: async () => undefined,
    })

    expect(await response.text()).toBe('cached')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('fails like the network for a table never loaded, so the caller keeps its current language', async () => {
    await expect(
      respondFromLocaleCache(request('/assets/de-h1.js'), {
        fetch: offline,
        match: async () => undefined,
        put: async () => undefined,
      }),
    ).rejects.toThrow(TypeError)
  })

  it('does not keep an error response', async () => {
    const put = vi.fn(async () => undefined)

    const response = await respondFromLocaleCache(request('/assets/de-h1.js'), {
      fetch: async () => new Response('nope', { status: 404 }),
      match: async () => undefined,
      put,
    })

    expect(response.status).toBe(404)
    expect(put).not.toHaveBeenCalled()
  })

  it('returns the table without waiting for it to be written to the cache', async () => {
    const response = await respondFromLocaleCache(request('/assets/de-h1.js'), {
      fetch: async () => new Response('deutsch'),
      match: async () => undefined,
      put: () => new Promise<void>(() => {}),
    })

    expect(await response.text()).toBe('deutsch')
  })

  it('hands the background store to keepAlive so the worker is not stopped under it', async () => {
    const kept: Promise<void>[] = []

    await respondFromLocaleCache(request('/assets/de-h1.js'), {
      fetch: async () => new Response('deutsch'),
      match: async () => undefined,
      put: async () => undefined,
      keepAlive: (work) => kept.push(work),
    })

    expect(kept).toHaveLength(1)
  })

  it('still serves the table when the cache refuses to store it', async () => {
    const response = await respondFromLocaleCache(request('/assets/de-h1.js'), {
      fetch: async () => new Response('deutsch'),
      match: async () => undefined,
      put: async () => {
        throw new Error('QuotaExceededError')
      },
    })

    expect(await response.text()).toBe('deutsch')
  })
})

describe('storeLocaleChunks', () => {
  const ORIGIN = 'https://photos.example'
  const CHUNKS = ['/assets/it-h1.js', '/assets/de-h2.js']

  const aStore = () => {
    const store = new Map<string, Response>()
    return {
      store,
      match: async (r: Request): Promise<Response | undefined> => store.get(r.url)?.clone(),
      put: async (r: Request, response: Response): Promise<void> => {
        store.set(r.url, response)
      },
    }
  }

  it('fetches and keeps a table the page loaded before the worker controlled it', async () => {
    const { store, match, put } = aStore()
    const fetcher = vi.fn(async () => new Response('italian'))

    await storeLocaleChunks(['/assets/index-a1.js', '/assets/it-h1.js'], {
      origin: ORIGIN,
      localeChunks: CHUNKS,
      fetch: fetcher,
      match,
      put,
    })

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect([...store.keys()]).toEqual([`${ORIGIN}/assets/it-h1.js`])
  })

  it('leaves the other tables, the shell and a table already kept alone', async () => {
    const { match, put } = aStore()
    await put(new Request(`${ORIGIN}/assets/it-h1.js`), new Response('kept'))
    const fetcher = vi.fn(async () => new Response('x'))

    await storeLocaleChunks(['/assets/it-h1.js', '/assets/index-a1.js', '/other/de-h2.js'], {
      origin: ORIGIN,
      localeChunks: CHUNKS,
      fetch: fetcher,
      match,
      put,
    })

    expect(fetcher).not.toHaveBeenCalled()
  })

  it('does not keep an error response, and survives a failed fetch', async () => {
    const { store, match, put } = aStore()

    await storeLocaleChunks(['/assets/it-h1.js'], {
      origin: ORIGIN,
      localeChunks: CHUNKS,
      fetch: async () => new Response('nope', { status: 503 }),
      match,
      put,
    })
    await storeLocaleChunks(['/assets/de-h2.js'], {
      origin: ORIGIN,
      localeChunks: CHUNKS,
      fetch: async () => {
        throw new TypeError('Failed to fetch')
      },
      match,
      put,
    })

    expect(store.size).toBe(0)
  })
})
