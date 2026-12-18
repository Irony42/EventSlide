import { describe, expect, it } from 'vitest'
import { evaluateServerHealth, gaugeIsWarning, type ServerHealthReading } from './serverHealth'

const GB = 1_000_000_000
const calm: ServerHealthReading = {
  mediaFreeBytes: 20 * GB,
  minFreeDiskBytes: 2 * GB,
  appMemoryBytes: 100,
  appMemoryLimitBytes: 1000,
  load1x100: 50,
  cores: 2,
  loopP99Ms: 20,
  serverErrorsLastHour: 0,
}
const health = (change: Partial<ServerHealthReading>) =>
  evaluateServerHealth({ ...calm, ...change })

describe('the server health', () => {
  it('is ok when nothing is near a limit', () => {
    expect(health({})).toBe('ok')
  })

  it('is an alert when the photographs disk is under the floor the uploads are refused at', () => {
    expect(health({ mediaFreeBytes: 2 * GB - 1 })).toBe('alert')
    expect(health({ mediaFreeBytes: 2 * GB })).toBe('watch')
  })

  it('watches a disk under twice the floor, and says ok at exactly twice', () => {
    expect(health({ mediaFreeBytes: 4 * GB - 1 })).toBe('watch')
    expect(health({ mediaFreeBytes: 4 * GB })).toBe('ok')
  })

  it('watches a disk it could not read, without raising an alert on a guess', () => {
    expect(health({ mediaFreeBytes: null })).toBe('watch')
  })

  it('alerts from 90 % of the memory ceiling and watches from 75 %', () => {
    expect(health({ appMemoryBytes: 899 })).toBe('watch')
    expect(health({ appMemoryBytes: 900 })).toBe('alert')
    expect(health({ appMemoryBytes: 749 })).toBe('ok')
    expect(health({ appMemoryBytes: 750 })).toBe('watch')
  })

  it('has no memory verdict without a ceiling, nor with a ceiling of zero', () => {
    expect(health({ appMemoryLimitBytes: null, appMemoryBytes: 10 ** 12 })).toBe('ok')
    expect(health({ appMemoryLimitBytes: 0, appMemoryBytes: 10 })).toBe('ok')
  })

  it('watches a 1-minute load that reaches the number of cores', () => {
    expect(health({ load1x100: 199 })).toBe('ok')
    expect(health({ load1x100: 200 })).toBe('watch')
  })

  it('watches an event loop whose 99th percentile reaches 200 ms', () => {
    expect(health({ loopP99Ms: 199 })).toBe('ok')
    expect(health({ loopP99Ms: 200 })).toBe('watch')
  })

  it('watches a server error in the last hour', () => {
    expect(health({ serverErrorsLastHour: 1 })).toBe('watch')
  })

  it('lets an alert win over a watch', () => {
    expect(health({ serverErrorsLastHour: 3, mediaFreeBytes: 1 })).toBe('alert')
  })
})

describe('the gauge colour', () => {
  it('warns from 80 % and never on an empty total', () => {
    expect(gaugeIsWarning(79, 100)).toBe(false)
    expect(gaugeIsWarning(80, 100)).toBe(true)
    expect(gaugeIsWarning(0, 0)).toBe(false)
  })
})
