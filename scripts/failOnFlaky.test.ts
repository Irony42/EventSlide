import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Suite, TestCase } from '@playwright/test/reporter'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FailOnFlaky, { flakyTests } from '../tests/e2e/reporters/failOnFlaky'

/**
 * The guard that turns "passed only on a retry" into a failed run (CI keeps `retries: 2`).
 *
 * Nothing else asserts it: a Playwright bump that renamed what `TestCase.outcome()` answers
 * would leave the reporter finding nothing, and every flaky test would go back to being
 * reported as a pass. These are fake suites with the outcomes Playwright documents.
 */

type Outcome = ReturnType<TestCase['outcome']>

const aTest = (title: string, outcome: Outcome, annotated: readonly string[] = []): TestCase =>
  ({
    outcome: () => outcome,
    results: [{ annotations: annotated.map((type) => ({ type })) }],
    titlePath: () => ['', 'chromium-desktop', 'spec.ts', title],
    location: { file: '/repo/tests/e2e/spec.ts', line: 12, column: 1 },
  }) as unknown as TestCase

/** One attempt at a test: how it ended, with which errors, and whether Firefox said it died. */
const attempt = (status: string, errors: readonly string[] = [], died = false) => ({
  status,
  errors: errors.map((message) => ({ message })),
  annotations: died ? [{ type: 'firefox-crash' }] : [],
})
const CLOSED = 'Error: page.goto: Target page, context or browser has been closed'
const CRASHED = 'Error: frame.evaluate: Page crashed'
const retried = (...results: ReturnType<typeof attempt>[]): TestCase =>
  Object.assign(aTest('crashes', 'flaky'), { results })

const aSuite = (...tests: TestCase[]): Suite => ({ allTests: () => tests }) as unknown as Suite

describe('flakyTests', () => {
  it('keeps only the tests that failed and then passed', () => {
    const flaky = aTest('flaky one', 'flaky')
    const suite = aSuite(
      aTest('passed', 'expected'),
      flaky,
      aTest('failed', 'unexpected'),
      aTest('skipped', 'skipped'),
    )

    expect(flakyTests(suite)).toEqual([flaky])
  })

  it('finds nothing before the run has begun', () => {
    expect(flakyTests(undefined)).toEqual([])
  })
})

describe('FailOnFlaky', () => {
  let directory: string
  let summary: string

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'fail-on-flaky-'))
    summary = join(directory, 'summary.md')
    vi.stubEnv('GITHUB_STEP_SUMMARY', summary)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    rmSync(directory, { recursive: true, force: true })
  })

  const run = async (...tests: TestCase[]) => {
    const reporter = new FailOnFlaky()
    reporter.onBegin(undefined, aSuite(...tests))
    return reporter.onEnd({ status: 'passed', startTime: new Date(0), duration: 0 })
  }

  it('lists the WebKit navigations asked again in the job summary, without failing the run', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    const verdict = await run(
      aTest('stalled', 'expected', ['webkit-stall']),
      aTest('other', 'expected', ['issue']),
    )

    expect(verdict).toBeUndefined()
    expect(readFileSync(summary, 'utf8')).toContain('chromium-desktop > spec.ts > stalled')
    expect(readFileSync(summary, 'utf8')).not.toContain('other')
  })

  it('fails the run and names the test in the job summary when one only passed on a retry', async () => {
    const verdict = await run(aTest('passed', 'expected'), aTest('wobbles', 'flaky'))

    expect(verdict).toEqual({ status: 'failed' })
    const written = readFileSync(summary, 'utf8')
    expect(written).toContain('Flaky tests (passed only on retry): 1')
    expect(written).toContain('chromium-desktop > spec.ts > wobbles (/repo/tests/e2e/spec.ts:12)')
  })

  describe('when Firefox died under a test that then passed', () => {
    beforeEach(() => {
      vi.stubEnv('E2E_FIREFOX', 'full')
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    })

    it.each([
      ['a page', CRASHED],
      ['a page, seen by its session', 'Error: page.evaluate: Target crashed '],
      [
        'a page that was going somewhere',
        'Error: page.waitForURL: Navigation failed because page crashed!',
      ],
      ['the whole browser', CLOSED],
    ])(
      'lists it in the job summary of the nightly run, without failing it: %s',
      async (_, error) => {
        const verdict = await run(retried(attempt('failed', [error], true), attempt('passed')))

        expect(verdict).toBeUndefined()
        const written = readFileSync(summary, 'utf8')
        expect(written).toContain('Firefox crashed, and the test passed on a retry: 1 test(s)')
        expect(written).toContain('chromium-desktop > spec.ts > crashes')
      },
    )

    it('still fails for another flaky test of the same run, and names only that one as flaky', async () => {
      const verdict = await run(
        retried(attempt('failed', [CLOSED], true), attempt('passed')),
        aTest('wobbles', 'flaky'),
      )

      expect(verdict).toEqual({ status: 'failed' })
      const flaky = readFileSync(summary, 'utf8').split('### Flaky tests')[1]
      expect(flaky).toContain('wobbles')
      expect(flaky).not.toContain('crashes')
    })

    it.each([
      ['the browser did not say it died', [attempt('failed', [CLOSED])]],
      ['an assertion failed as well', [attempt('failed', [CLOSED, 'Error: expect(x)'], true)]],
      ['the test ran out of time', [attempt('timedOut', [CLOSED], true)]],
      ['nothing says why it failed', [attempt('failed', [], true)]],
      [
        'another try failed otherwise',
        [attempt('failed', [CLOSED], true), attempt('failed', ['x'])],
      ],
    ])('fails the run when %s', async (_, failed) => {
      expect(await run(retried(...failed, attempt('passed')))).toEqual({ status: 'failed' })
    })

    it('fails the run outside the nightly one', async () => {
      vi.stubEnv('E2E_FIREFOX', '')

      expect(await run(retried(attempt('failed', [CLOSED], true), attempt('passed')))).toEqual({
        status: 'failed',
      })
    })
  })

  it.each<Outcome>(['expected', 'unexpected', 'skipped'])(
    'leaves the verdict to Playwright when the only outcomes are %s',
    async (outcome) => {
      expect(await run(aTest('t', outcome))).toBeUndefined()
      expect(() => readFileSync(summary, 'utf8')).toThrow(/ENOENT/)
    },
  )
})
