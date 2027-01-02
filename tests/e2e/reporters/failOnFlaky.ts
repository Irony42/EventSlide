import { appendFileSync } from 'node:fs'
import type { FullResult, Reporter, Suite, TestCase } from '@playwright/test/reporter'
import { onlyFirefoxCrashed } from './firefoxCrash'

/**
 * Fails the run when a test only passed on a retry.
 *
 * CI keeps `retries: 2` so that a browser losing a frame does not block a pull request, but a
 * retry also makes a flaky test invisible: Playwright reports it as "flaky" and exits 0. This
 * reporter turns that outcome into a failure, lists every such test in the job summary and in
 * the log, and leaves the verdict for tests that failed outright to Playwright itself.
 *
 * One exception, in the nightly run of every journey on Firefox (`E2E_FIREFOX=full`): a test that only
 * failed because Firefox died, then passed, is listed and does not fail the run (`firefoxCrash.ts`).
 */
export default class FailOnFlaky implements Reporter {
  private root: Suite | undefined

  onBegin(_config: unknown, suite: Suite): void {
    this.root = suite
  }

  async onEnd(_result: FullResult): Promise<{ status: 'failed' } | undefined> {
    this.reportStalls()
    const passedOnRetry = flakyTests(this.root)
    const excused =
      process.env['E2E_FIREFOX'] === 'full' ? passedOnRetry.filter(onlyFirefoxCrashed) : []
    tell('Firefox crashed, and the test passed on a retry', excused)
    const flaky = passedOnRetry.filter((test) => !excused.includes(test))
    if (flaky.length === 0) return undefined

    const lines = flaky.map(
      (test) =>
        `${test.titlePath().slice(1).join(' > ')} (${test.location.file}:${test.location.line})`,
    )
    console.error(
      `\n${flaky.length} flaky test(s): passed only on a retry, so the run fails.\n- ${lines.join('\n- ')}\n`,
    )

    const summary = process.env['GITHUB_STEP_SUMMARY']
    if (summary) {
      appendFileSync(
        summary,
        `### Flaky tests (passed only on retry): ${flaky.length}\n\n${lines.map((line) => `- \`${line}\``).join('\n')}\n`,
      )
    }
    return { status: 'failed' }
  }

  /** Says how often a WebKit navigation had to be asked again (`fixtures/webkitStall.ts`): never a failure by itself. */
  private reportStalls(): void {
    tell('WebKit first navigations asked again (bug 325840)', stalledTests(this.root))
  }
}

/** Lists `tests` under `what`, in the log and the job summary: a thing to know, not a failure. */
const tell = (what: string, tests: readonly TestCase[]): void => {
  if (tests.length === 0) return
  const lines = tests.map((test) => `- ${test.titlePath().slice(1).join(' > ')}`)
  const said = `${what}: ${tests.length} test(s)`
  console.warn(`\n${said}\n${lines.join('\n')}\n`)
  const summary = process.env['GITHUB_STEP_SUMMARY']
  if (summary) appendFileSync(summary, `### ${said}\n\n${lines.join('\n')}\n`)
}

/** Tests one of whose runs had a `webkit-stall` annotation. */
export const stalledTests = (root: Suite | undefined): TestCase[] =>
  root
    ? root
        .allTests()
        .filter((test) =>
          test.results.some((result) => result.annotations.some((a) => a.type === 'webkit-stall')),
        )
    : []

/** Tests whose final outcome is "flaky": failed at least once, then passed. */
export const flakyTests = (root: Suite | undefined): TestCase[] =>
  root ? root.allTests().filter((test) => test.outcome() === 'flaky') : []
