import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext } from '@playwright/test'
import { describe, expect, it } from 'vitest'
import { watchContexts } from '../tests/e2e/fixtures/base'

type Listener = (event: unknown) => void

/** A browser whose contexts say which events are listened to, and let the test raise them. */
const aBrowser = () => {
  const contexts: Map<string, Listener>[] = []
  const browser = {
    newContext: async () => {
      const listeners = new Map<string, Listener>()
      contexts.push(listeners)
      return {
        on: (name: string, listener: Listener) => listeners.set(name, listener),
      } as unknown as BrowserContext
    },
  }
  return { browser: browser as unknown as Browser, contexts }
}

const answer = (status: number, url: string, method = 'GET') => ({
  status: () => status,
  url: () => url,
  request: () => ({ method: () => method }),
})

describe('watchContexts', () => {
  it('collects the 500s of every context, and no other answer', async () => {
    const { browser, contexts } = aBrowser()
    const crashes: string[] = []
    const restore = watchContexts(browser, { crashes, onStall: () => undefined }, false)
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
    const watched = async (webkit: boolean) => {
      const { browser, contexts } = aBrowser()
      watchContexts(browser, { crashes: [], onStall: () => undefined }, webkit)
      await browser.newContext()
      return contexts[0]!.has('page')
    }

    expect([await watched(true), await watched(false)]).toEqual([true, false])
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
