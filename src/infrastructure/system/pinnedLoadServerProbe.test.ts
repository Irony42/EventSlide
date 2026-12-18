import { describe, expect, it } from 'vitest'
import type { ServerReading } from '../../application/ports/serverProbe'
import { evaluateServerHealth } from '../../domain/site/serverHealth'
import { pinMachineLoad, serverProbeFor } from './pinnedLoadServerProbe'
import type { SystemServerProbe } from './systemServerProbe'

/** Ring 3: the decorator over a probe that reports what PR #799's CI runner measured. */

const GB = 1_000_000_000

/** A 4-core runner at a load of 7.68, a slow loop and a container nearly at its memory ceiling. */
const busyRunner: ServerReading = {
  nodeVersion: 'v22.11.0',
  appUptimeSeconds: 120,
  machineUptimeSeconds: 900,
  cores: 4,
  media: { freeBytes: 87 * GB, totalBytes: 155 * GB },
  database: { freeBytes: 87 * GB, totalBytes: 155 * GB, sameDiskAsMedia: true },
  memory: {
    appBytes: 19 * GB,
    appLimitBytes: 20 * GB,
    heapBytes: 68_000_000,
    rssBytes: 1_700_000_000,
    machineTotalBytes: 16 * GB,
    machineFreeBytes: 14 * GB,
  },
  cpu: { load1x100: 768, load5x100: 877, load15x100: 630 },
  loop: { p99Ms: 240, maxMs: 410 },
  databaseFiles: { fileBytes: 4096, walBytes: 2_600_000 },
  temp: null,
}

const probeReading = (reading: ServerReading) => {
  const calls = { stops: 0 }
  const probe: SystemServerProbe = {
    read: async () => reading,
    stop: () => {
      calls.stops += 1
    },
  }
  return { probe, calls }
}

const healthOf = (reading: ServerReading) =>
  evaluateServerHealth({
    mediaFreeBytes: reading.media?.freeBytes ?? null,
    minFreeDiskBytes: GB,
    appMemoryBytes: reading.memory.appBytes,
    appMemoryLimitBytes: reading.memory.appLimitBytes,
    load1x100: reading.cpu.load1x100,
    cores: reading.cores,
    loopP99Ms: reading.loop.p99Ms,
    serverErrorsLastHour: 0,
  })

describe('the probe with the machine load pinned (E2E_HOOKS)', () => {
  it('reads a box at rest where the runner is busy: no load, no loop delay, no memory ceiling', async () => {
    const pinned = await pinMachineLoad(probeReading(busyRunner).probe).read()

    expect(pinned.cpu).toEqual({ load1x100: 0, load5x100: 0, load15x100: 0 })
    expect(pinned.loop).toEqual({ p99Ms: 0, maxMs: 0 })
    expect(pinned.memory.appLimitBytes).toBeNull()
  })

  it('turns the busy runner the health watches and alerts on into a box that is ok', async () => {
    expect(healthOf(busyRunner)).toBe('alert')
    expect(healthOf({ ...busyRunner, memory: { ...busyRunner.memory, appLimitBytes: null } })).toBe(
      'watch',
    )

    expect(healthOf(await pinMachineLoad(probeReading(busyRunner).probe).read())).toBe('ok')
  })

  it('passes the disks, the memory figures, the files and the identity through unchanged', async () => {
    const pinned = await pinMachineLoad(probeReading(busyRunner).probe).read()

    expect(pinned).toEqual({
      ...busyRunner,
      cpu: pinned.cpu,
      loop: pinned.loop,
      memory: { ...busyRunner.memory, appLimitBytes: null },
    })
  })

  it('still reports a disk under the floor, which the upload guard refuses on as well', async () => {
    const full = { ...busyRunner, media: { freeBytes: GB - 1, totalBytes: 155 * GB } }

    expect(healthOf(await pinMachineLoad(probeReading(full).probe).read())).toBe('alert')
  })

  it('stops the probe it wraps', () => {
    const { probe, calls } = probeReading(busyRunner)

    pinMachineLoad(probe).stop()

    expect(calls.stops).toBe(1)
  })
})

describe('the probe the composition root picks', () => {
  it('hands a production box its own probe, load and all', async () => {
    const { probe } = probeReading(busyRunner)

    const picked = serverProbeFor(false, probe)

    expect(picked).toBe(probe)
    expect(healthOf(await picked.read())).toBe('alert')
  })

  it('pins the load only under the end-to-end hooks', async () => {
    const picked = serverProbeFor(true, probeReading(busyRunner).probe)

    expect(healthOf(await picked.read())).toBe('ok')
  })
})
