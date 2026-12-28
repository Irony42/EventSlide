import { expect, test as playwright, type Browser, type Response } from '@playwright/test'
import { goPastTheStall, STALLS_A_WORKER } from './webkitStall'

/** What every context of the worker's browser reports to, whoever opens it. */
export interface Watch {
  /** The `500`s answered since the current test began. */
  readonly crashes: string[]
  readonly onStall: (said: string) => void
}

type WatchedBrowser = Pick<Browser, 'newContext'>

/**
 * Whether an answer is a defect of the server whatever the test was looking at: a `500`, and only
 * that. The other `5xx` are answers it means (`503 book.unavailable`).
 */
export const isCrash = (response: Pick<Response, 'status'>): boolean => response.status() === 500

/** Watches every context `browser` opens from now on; returns what puts it back. */
export const watchContexts = (
  browser: WatchedBrowser,
  { crashes, onStall }: Watch,
  webkit: boolean,
): (() => void) => {
  let left = STALLS_A_WORKER
  const excuse = (url: string): boolean => {
    if (left === 0) return false
    left -= 1
    onStall(`WebKit never delivered the answer to the first navigation (${url}): asked again`)
    return true
  }
  const newContext = browser.newContext
  browser.newContext = async (options) => {
    const context = await newContext.call(browser, options)
    context.on('response', (response) => {
      if (!isCrash(response)) return
      crashes.push(`${response.request().method()} ${new URL(response.url()).pathname}`)
    })
    if (webkit) context.on('page', (page) => goPastTheStall(page, { excuse }))
    return context
  }
  return () => {
    browser.newContext = newContext
  }
}

const crashes: string[] = []

/**
 * Playwright's `test` with the two things this suite adds to every page, whichever fixture or spec
 * opened it (docs/TESTING.md §9): a WebKit page goes past the stall of its first navigation, and a
 * `500` fails the test, even when the page recovered from it before an assertion could see it.
 */
export const test = playwright.extend<{ noServerCrash: void }, { browser: Browser }>({
  browser: [
    async ({ browser, browserName }, use) => {
      const onStall = (said: string) => {
        console.warn(said)
        playwright.info().annotations.push({ type: 'webkit-stall', description: said })
      }
      const restore = watchContexts(browser, { crashes, onStall }, browserName === 'webkit')
      await use(browser)
      restore()
    },
    { scope: 'worker' },
  ],
  noServerCrash: [
    // eslint-disable-next-line no-empty-pattern -- Playwright's API requires a destructuring pattern.
    async ({}, use) => {
      crashes.length = 0
      await use()
      expect(crashes, 'the server answered 500 to a page of this test').toEqual([])
    },
    { auto: true },
  ],
})
