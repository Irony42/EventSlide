import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * **Every background job is started by `index.ts`, and only these.**
 *
 * `index.ts` cannot be imported without listening (it calls `bootstrap()` at module load), and
 * `container.test.ts` builds the jobs without starting them, so a deleted `container.x.start()`
 * line leaves every behavioural test green: the sweep, the worker or the daily
 * `PRAGMA optimize` is then built, stopped by `dispose()`, and never runs. This reads the source,
 * as the `*.guard.test.ts` files beside it do, and pins the closed list in both directions: a job
 * of the list that is not started fails, and a job started that is not on the list fails, so a
 * new one is added here on purpose.
 */

const BOOT_JOBS = [
  'retention',
  'mediaReconciliation',
  'schedule',
  'testSessions',
  'autoFocals',
  'clipWorker',
  'telegram',
  'albumBookWorker',
  'albumExportWorker',
  'pushNotifier',
  'reservationReaper',
  'dbOptimizer',
  'serverSampler',
] as const

/** The jobs `source` starts, as `container.<name>.start()` or `container.<name>?.start()`. */
export const startedJobs = (source: string): string[] =>
  [...source.matchAll(/^\s*container\.(\w+)\??\.start\(\)/gm)].map((match) => match[1] ?? '')

const INDEX = readFileSync(join(__dirname, 'index.ts'), 'utf8')

describe('the jobs index.ts starts at boot', () => {
  it.each(BOOT_JOBS)('starts %s', (job) => {
    expect(startedJobs(INDEX)).toContain(job)
  })

  it('starts no job that is not on the list above', () => {
    expect(
      startedJobs(INDEX).filter((job) => !(BOOT_JOBS as readonly string[]).includes(job)),
    ).toEqual([])
  })

  it('sees a start that was deleted, so the guard itself bites', () => {
    const without = INDEX.replace(/^\s*container\.dbOptimizer\.start\(\)\n/m, '')

    expect(startedJobs(without)).not.toContain('dbOptimizer')
    expect(startedJobs(INDEX)).toContain('dbOptimizer')
  })
})
