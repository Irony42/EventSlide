import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext } from '@playwright/test'
import { describe, expect, it } from 'vitest'
import { noteDeaths, watchContexts } from '../tests/e2e/fixtures/base'
import { FIREFOX_CRASH } from '../tests/e2e/reporters/firefoxCrash'

type Listener = (event: unknown) => void

/** A browser whose contexts say which events are listened to, and let the test raise them. */
const aBrowser = () => {
  const contexts: Map<string, Listener>[] = []
  const own = new Map<string, Listener>()
  const browser = {
    on: (name: string, listener: Listener) => own.set(name, listener),
    off: (name: string) => own.delete(name),
    newContext: async () => {
      const listeners = new Map<string, Listener>()
      contexts.push(listeners)
      return {
        on: (name: string, listener: Listener) => listeners.set(name, listener),
      } as unknown as BrowserContext
    },
  }
  return { browser: browser as unknown as Browser, contexts, own }
}

const quiet = { onStall: () => undefined, onDeath: () => undefined }

const answer = (status: number, url: string, method = 'GET') => ({
  status: () => status,
  url: () => url,
  request: () => ({ method: () => method }),
})

describe('watchContexts', () => {
  it('collects the 500s of every context, and no other answer', async () => {
    const { browser, contexts } = aBrowser()
    const crashes: string[] = []
    const restore = watchContexts(browser, { ...quiet, crashes }, 'chromium')
    await browser.newContext()
    await browser.newContext()

    contexts[0]!.get('response')!(answer(500, 'http://a.test/api/book?x=1', 'POST'))
    contexts[0]!.get('response')!(answer(503, 'http://a.test/api/off'))
    contexts[1]!.get('response')!(answer(200, 'http://a.test/'))
    contexts[1]!.get('response')!(answer(500, 'http://a.test/api/events'))
    restore()
    await browser.newContext()

    expect(crashes).toEqual(['POST /api/book', 'GET /api/events'])
    expect(contexts[2]!.size).toBe(0)
  })

  it('takes the pages of WebKit past the stall, and leaves the other browsers alone', async () => {
    const watched = async (engine: string) => {
      const { browser, contexts } = aBrowser()
      watchContexts(browser, { ...quiet, crashes: [] }, engine)
      await browser.newContext()
      return contexts[0]!.has('page')
    }

    expect([await watched('webkit'), await watched('chromium')]).toEqual([true, false])
  })

  it('says that Firefox died, a page of it or the whole, and stops listening once put back', async () => {
    const { browser, contexts, own } = aBrowser()
    const deaths: string[] = []
    const onDeath = (said: string) => void deaths.push(said)
    const restore = watchContexts(browser, { ...quiet, crashes: [], onDeath }, 'firefox')
    await browser.newContext()
    const page = new Map<string, Listener>()
    contexts[0]!.get('page')!({
      on: (name: string, listener: Listener) => page.set(name, listener),
    })

    page.get('crash')!(undefined)
    own.get('disconnected')!(undefined)
    restore()

    expect(deaths).toEqual(['a page of Firefox crashed', 'Firefox closed by itself'])
    // The worker closes its browser at the end: that is not a death.
    expect(own.size).toBe(0)
  })

  it('does not watch the other browsers for that', () => {
    const { browser, own } = aBrowser()
    watchContexts(browser, { ...quiet, crashes: [] }, 'webkit')

    expect(own.size).toBe(0)
  })
})

describe('noteDeaths', () => {
  it('notes each death on the test it happened in, and none on the next one', () => {
    const deaths = ['a page of Firefox crashed']
    const notes = () => {
      const annotations: { type: string; description?: string }[] = []
      noteDeaths(deaths, annotations)
      return annotations
    }

    expect(notes()).toEqual([{ type: FIREFOX_CRASH, description: 'a page of Firefox crashed' }])
    expect(notes()).toEqual([])
  })
})

describe('the end-to-end suite', () => {
  it('takes its `test` from the fixtures, never bare from Playwright', () => {
    const root = join(process.cwd(), 'tests/e2e')
    const bare = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && statSync(join(root, file)).isFile())
      .filter((file) =>
        /import \{[^}]*(?<!type )\btest\b[^}]*\} from '@playwright\/test'/.test(
          readFileSync(join(root, file), 'utf8'),
        ),
      )
      .map((file) => file.replaceAll('\\', '/'))

    expect(bare).toEqual(['fixtures/base.ts'])
  })
})
