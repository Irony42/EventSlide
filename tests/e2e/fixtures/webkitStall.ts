import { test as base, type Browser, type Page, type Response } from '@playwright/test'

/**
 * The way round a WebKit defect that hangs a page's first navigation (docs/TESTING.md §9).
 *
 * The server sends `Cross-Origin-Opener-Policy: same-origin`, so the first document a blank page opens
 * makes WebKit change web process. On Linux, under load, a late message of the old process can cancel
 * the navigation it has just handed over: the server has answered, the page stays on `about:blank`, and
 * no event ever comes (https://bugs.webkit.org/show_bug.cgi?id=325840, fix WebKit/WebKit#75569 not
 * merged; microsoft/playwright#42957 and #44440 measure it on the build we run). The header stays: it is
 * a protection of the product, and it is tested as shipped.
 *
 * So the first `goto` of a WebKit page is asked again, once, when after {@link STALL_MS} it has had no
 * answer at all. Nothing else is retried: a page that answered and is slow, wrong or broken keeps its
 * own failure, a second silence is left to the test's timeout, and past {@link STALLS_A_WORKER} a worker
 * stops excusing them, because a server that no longer answers looks the same from here. Each one is
 * said in the log and on the test. To delete with the first Playwright whose WebKit holds the fix.
 */
export const STALL_MS = 8_000
export const STALLS_A_WORKER = 3

export interface StallOptions {
  readonly waitMs?: number
  /** Asked at each stall; `false` leaves it to the test's timeout. */
  readonly excuse: (url: string) => boolean
}

type StallingPage = Pick<Page, 'goto' | 'url' | 'mainFrame' | 'on' | 'off'>

/** Makes the first `goto` of `page` go past the stall. */
export const goPastTheStall = (
  page: StallingPage,
  { waitMs = STALL_MS, excuse }: StallOptions,
): void => {
  const goto = page.goto.bind(page)
  page.goto = async (url, options) => {
    page.goto = goto
    if (page.url() !== 'about:blank') return goto(url, options)

    let answered = false
    const onResponse = (response: Response) => {
      const request = response.request()
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) answered = true
    }
    page.on('response', onResponse)
    let timer: NodeJS.Timeout | undefined
    try {
      const first = goto(url, options)
      const silence = new Promise<'silence'>((resolve) => {
        timer = setTimeout(() => resolve('silence'), waitMs)
      })
      const outcome = await Promise.race([first.then(() => 'arrived' as const), silence])
      if (outcome === 'arrived' || answered || page.url() !== 'about:blank') return await first
      if (!excuse(url)) return await first
      // The second navigation ends the first, whose rejection says nothing more.
      first.catch(() => undefined)
      return await goto(url, options)
    } finally {
      clearTimeout(timer)
      page.off('response', onResponse)
    }
  }
}

/** Watches every page `browser` opens from now on; returns what puts it back. */
const watchPages = (browser: Browser): (() => void) => {
  let left = STALLS_A_WORKER
  const excuse = (url: string): boolean => {
    left -= 1
    const said = `WebKit never delivered the answer to the first navigation (${url}): asked again`
    if (left < 0) return false
    console.warn(said)
    base.info().annotations.push({ type: 'webkit-stall', description: said })
    return true
  }
  const newContext = browser.newContext.bind(browser)
  browser.newContext = async (options) => {
    const context = await newContext(options)
    context.on('page', (page) => goPastTheStall(page, { excuse }))
    return context
  }
  return () => {
    browser.newContext = newContext
  }
}

/** Playwright's `test`, whose WebKit pages go past the stall. The base of every `test` of this suite. */
export const test = base.extend<object, { browser: Browser }>({
  browser: [
    async ({ browser, browserName }, use) => {
      const restore = browserName === 'webkit' ? watchPages(browser) : () => undefined
      await use(browser)
      restore()
    },
    { scope: 'worker' },
  ],
})
