import type { TestCase } from '@playwright/test/reporter'

/** The annotation `fixtures/base.ts` puts on a test during which Firefox itself died. */
export const FIREFOX_CRASH = 'firefox-crash'

/** What Playwright throws at a test whose page, or whole browser, died under it. */
const DIED = /(page|target) crashed|Target page, context or browser has been closed/i

/**
 * Whether a flaky test failed for no other reason than Firefox dying.
 *
 * Both proofs are asked of every attempt that failed: the browser said it died (the annotation), and each
 * error is the one a dead page gives. The message alone is not enough, since a page the test or the app
 * closed gives the same one; the annotation alone is not either, since an assertion can fail before the
 * crash. A time-out, a `500` or an assertion therefore keeps the run red.
 */
export const onlyFirefoxCrashed = (test: TestCase): boolean => {
  const failed = test.results.filter((result) => result.status !== 'passed')
  return (
    failed.length > 0 &&
    failed.every(
      (result) =>
        result.status === 'failed' &&
        result.annotations.some((each) => each.type === FIREFOX_CRASH) &&
        result.errors.length > 0 &&
        result.errors.every((error) => DIED.test(error.message ?? '')),
    )
  )
}
