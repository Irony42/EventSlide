import {
  expect,
  test as playwright,
  type Browser,
  type Response,
  type TestInfo,
} from '@playwright/test'
import { FIREFOX_CRASH } from '../reporters/firefoxCrash'
import { goPastTheStall, STALLS_A_WORKER } from './webkitStall'

/** What every context of the worker's browser reports to, whoever opens it. */
export interface Watch {
  /** The `500`s answered since the current test began. */
  readonly crashes: string[]
  readonly onStall: (said: string) => void
  /** Firefox itself died: one of its pages, or the whole browser. */
  readonly onDeath: (said: string) => void
}

type WatchedBrowser = Pick<Browser, 'newContext' | 'on' | 'off'>

/**
 * Whether an answer is a defect of the server whatever the test was looking at: a `500`, and only
 * that. The other `5xx` are answers it means (`503 book.unavailable`).
 */
export const isCrash = (response: Pick<Response, 'status'>): boolean => response.status() === 500

/** Watches `browser` and every context it opens from now on; returns what puts it back. */
export const watchContexts = (
  browser: WatchedBrowser,
  { crashes, onStall, onDeath }: Watch,
  engine: string,
): (() => void) => {
  let left = STALLS_A_WORKER
  const excuse = (url: string): boolean => {
    if (left === 0) return false
    left -= 1
    onStall(`WebKit never delivered the answer to the first navigation (${url}): asked again`)
    return true
  }
  const onDisconnected = () => onDeath('Firefox closed by itself')
  if (engine === 'firefox') browser.on('disconnected', onDisconnected)
  const newContext = browser.newContext
  browser.newContext = async (options) => {
    const context = await newContext.call(browser, options)
    context.on('response', (response) => {
      if (!isCrash(response)) return
      crashes.push(`${response.request().method()} ${new URL(response.url()).pathname}`)
    })
    if (engine === 'webkit') context.on('page', (page) => goPastTheStall(page, { excuse }))
    if (engine === 'firefox') {
      context.on('page', (page) => page.on('crash', () => onDeath('a page of Firefox crashed')))
    }
    return context
  }
  return () => {
    browser.newContext = newContext
    browser.off('disconnected', onDisconnected)
  }
}

/** Notes on the test what died during it, once: the next test starts with nothing to say. */
export const noteDeaths = (said: string[], annotations: TestInfo['annotations']): void => {
  for (const description of said.splice(0)) annotations.push({ type: FIREFOX_CRASH, description })
}

const crashes: string[] = []
/** What died since a test last said it: one that happens between two tests is the next one's. */
const deaths: string[] = []

/**
 * Playwright's `test` with the three things this suite adds to every page, whichever fixture or spec
 * opened it (docs/TESTING.md §9): a WebKit page goes past the stall of its first navigation, a `500`
 * fails the test, even when the page recovered from it before an assertion could see it, and a Firefox
 * that died is noted on the test (`reporters/failOnFlaky.ts` reads it).
 */
export const test = playwright.extend<
  { noServerCrash: void; firefoxDeaths: void },
  { browser: Browser }
>({
  browser: [
    async ({ browser, browserName }, use) => {
      const onStall = (said: string) => {
        console.warn(said)
        playwright.info().annotations.push({ type: 'webkit-stall', description: said })
      }
      const onDeath = (said: string) => void deaths.push(said)
      const restore = watchContexts(browser, { crashes, onStall, onDeath }, browserName)
      await use(browser)
      restore()
    },
    { scope: 'worker' },
  ],
  firefoxDeaths: [
    // eslint-disable-next-line no-empty-pattern -- Playwright's API requires a destructuring pattern.
    async ({}, use, testInfo) => {
      await use()
      noteDeaths(deaths, testInfo.annotations)
    },
    { auto: true },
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
