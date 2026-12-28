import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '..')
const DAY_MS = 86_400_000

/** What a process started with the shim reads: `Date.now()`, `new Date()`, a written date, `Date()`, a copy's constructor. */
const readIn = (days: string) => {
  const before = Date.now()
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [
      '--import=./tools/shiftClock.mjs',
      '-p',
      'JSON.stringify([Date.now(), new Date().getTime(), new Date("2020-02-03T00:00:00Z").getTime(), Date.parse(Date()), new (new Date(0).constructor)().getTime(), new Date() instanceof Date])',
    ],
    { cwd: ROOT, encoding: 'utf8', env: { ...process.env, CLOCK_SHIFT_DAYS: days } },
  )
  return { status, stderr, before, after: Date.now(), read: stdout.trim() }
}

describe('tools/shiftClock.mjs', () => {
  it('moves every way of asking for now, and leaves a written date alone', () => {
    const { read, before, after } = readIn('60')
    const [now, constructed, written, called, reconstructed, isDate] = JSON.parse(read) as [
      number,
      number,
      number,
      number,
      number,
      boolean,
    ]

    for (const value of [now, constructed, reconstructed]) {
      expect(value).toBeGreaterThanOrEqual(before + 60 * DAY_MS)
      expect(value).toBeLessThanOrEqual(after + 60 * DAY_MS)
    }
    // `Date()` says seconds, not milliseconds.
    expect(Math.abs(called - now)).toBeLessThan(2_000)
    expect(written).toBe(Date.parse('2020-02-03T00:00:00Z'))
    expect(isDate).toBe(true)
  })

  it.each(['sixty', ''])('refuses %j for a shift, rather than running on today', (days) => {
    const { status, stderr } = readIn(days)

    expect(status).not.toBe(0)
    expect(stderr).toContain('CLOCK_SHIFT_DAYS')
  })

  it('is what the nightly run loads, on the web project, some days ahead', () => {
    const nightly = readFileSync(join(ROOT, '.github/workflows/nightly.yml'), 'utf8')

    expect(nightly).toContain('NODE_OPTIONS: --import=./tools/shiftClock.mjs')
    expect(nightly).toMatch(/CLOCK_SHIFT_DAYS: '[1-9]\d*'/)
    expect(nightly).toContain('npx vitest run --project web')
  })
})
