import type { ServerReading } from '../../application/ports/serverProbe'
import type { SystemServerProbe } from './systemServerProbe'

/**
 * The system probe with the machine's **load** taken out, for the end-to-end suite alone: under
 * `E2E_HOOKS`, the gate the sequential ids use, which boot refuses in production
 * (`env.test.ts`, "E2E_HOOKS must not be enabled in production").
 *
 * The operator's health word (spec 44) reads four figures that belong to whatever machine runs the
 * server: the 1-minute load against the cores, the event loop's 99th percentile, the application's
 * memory against its cgroup ceiling, and the free disk. On a CI runner the first three describe the
 * runner, not the application: PR #799's "repeat changed specs" job ran the operator journey five
 * times on a 4-core runner at a load of 6 to 8, and the page said « À surveiller » every time, for a
 * box that was doing exactly what it should. A journey cannot assert « Tout va bien » on that, and
 * loosening it to "any of the three" leaves the journey unable to see the server say the wrong word.
 *
 * So the three are pinned to a box at rest: no load, no loop delay, no memory ceiling (a ratio needs
 * one). The whole page reads them, so under `E2E_HOOKS` the CPU tiles say 0 and the memory card shows
 * no ceiling. Everything else passes through: the disks, which the upload guard reads as well, so a
 * runner short of them fails the uploads long before this page; the memory figures; the database
 * files; the identity. The health word's fifth input, the 5xx answers of the last hour, is not the
 * machine's but the server's own, so a spec that provokes one on a worker's server turns the word to
 * « À surveiller » for that server, as it should.
 *
 * What the thresholds do with a busy reading is ring 1's (`serverHealth.test.ts`); what the real
 * probe measures is ring 3's (`systemServerProbe.test.ts`).
 */
export const pinMachineLoad = (probe: SystemServerProbe): SystemServerProbe => ({
  stop: () => probe.stop(),
  read: async (): Promise<ServerReading> => {
    const reading = await probe.read()
    return {
      ...reading,
      cpu: { load1x100: 0, load5x100: 0, load15x100: 0 },
      loop: { p99Ms: 0, maxMs: 0 },
      memory: { ...reading.memory, appLimitBytes: null },
    }
  },
})

/**
 * The probe the composition root hands the server monitor: the real one, untouched, unless the
 * end-to-end hooks are on. A function of its own so that "a production box reads its own load" is a
 * test and not a ternary in `container.ts`.
 */
export const serverProbeFor = (e2eHooks: boolean, probe: SystemServerProbe): SystemServerProbe =>
  e2eHooks ? pinMachineLoad(probe) : probe
