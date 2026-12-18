import { monitorEventLoopDelay } from 'node:perf_hooks'
import { readFile, stat, statfs } from 'node:fs/promises'
import { availableParallelism, freemem, loadavg, tmpdir, totalmem, uptime } from 'node:os'
import { dirname } from 'node:path'
import type { ServerProbe, ServerReading } from '../../application/ports/serverProbe'
import type { DiskGauge } from '../../domain/site/serverStatus'
import { setBackgroundInterval } from '../time/backgroundTimers'

/**
 * The real probe behind the operator's server monitor (spec 44, section 3.2): `statfs` on the folders of
 * the photographs, the database and the temporary files, the cgroup's memory when the process runs in a
 * container, `node:os` and `process` for the rest, and the size of the SQLite files.
 *
 * **Nothing it returns names a path or a host**: it is handed the folders, and gives back sizes.
 *
 * - Disks: `bavail` (what the unprivileged process can use, as the upload guard reads it) for the free
 *   space, `blocks` for the total. A `statfs` that fails is `null` for that disk, not an exception.
 * - Memory of the application: cgroup v2 `memory.current` minus the `inactive_file` line of `memory.stat`
 *   (what `docker stats` shows: `memory.current` counts the page cache, which the kernel gives back
 *   under pressure and which would otherwise read as a full box), against `memory.max` (`max` is no
 *   ceiling). It counts the tmpfs. Without `memory.stat` the whole of `memory.current` is used;
 *   without cgroup v2 (macOS, Windows, a host without it) the resident set and no ceiling.
 * - Event-loop delay: a histogram that is reset every minute. A read answers the worse of the last full
 *   minute and the one running, so a stall that ended seconds ago is still on the screen.
 */

export interface SystemServerProbeOptions {
  /** The folder of the photographs (`MEDIA_ROOT`). */
  readonly mediaRoot: string
  /** The database file (`DATABASE_PATH`). */
  readonly databasePath: string
  /** Where cgroup v2 is mounted; a parameter so a test can fake the files. */
  readonly cgroupRoot?: string
  /** The temporary folder; `os.tmpdir()` unless a test says otherwise. */
  readonly tempDir?: string
  /** The table of mounts; `/proc/mounts` unless a test says otherwise. */
  readonly mountsFile?: string
}

export interface SystemServerProbe extends ServerProbe {
  /** Stops the minute timer of the event-loop window. */
  stop(): void
}

const NS_PER_MS = 1_000_000

/** A whole, non-negative number: what the closed vocabulary calls a `count`. */
const whole = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0

const gaugeOf = async (path: string): Promise<DiskGauge | null> => {
  try {
    const { bavail, blocks, bsize } = await statfs(path)
    return { freeBytes: whole(bavail * bsize), totalBytes: whole(blocks * bsize) }
  } catch {
    return null
  }
}

const deviceOf = async (path: string): Promise<number | null> => {
  try {
    return (await stat(path)).dev
  } catch {
    return null
  }
}

const sizeOf = async (path: string): Promise<number | null> => {
  try {
    return (await stat(path)).size
  } catch {
    return null
  }
}

/** The `inactive_file` line of a cgroup v2 `memory.stat`: reclaimable page cache, in bytes; 0 when absent. */
const readInactiveFile = async (path: string): Promise<number> => {
  try {
    const line = (await readFile(path, 'utf8'))
      .split('\n')
      .find((l) => l.startsWith('inactive_file '))
    const value = line === undefined ? '' : line.slice('inactive_file '.length).trim()
    return /^\d+$/.test(value) ? Number(value) : 0
  } catch {
    return 0
  }
}

const readNumber = async (path: string): Promise<number | null> => {
  try {
    const text = (await readFile(path, 'utf8')).trim()
    return /^\d+$/.test(text) ? Number(text) : null
  } catch {
    return null
  }
}

/** `/proc/mounts` writes a space, a tab or a backslash in a path as `\\040`, `\\011`, `\\134`. */
const unescapeMount = (path: string): string =>
  path.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8)))

/**
 * Whether the folder sits on a tmpfs mount of its own: the mount point that holds it (the longest one) is a
 * tmpfs. Anywhere else `statfs` would measure another disk, the photographs' usually, and the card would show
 * its figure under the wrong name. Without a mount table (Windows, macOS) it is not.
 */
export const isOwnTmpfs = async (folder: string, mountsFile: string): Promise<boolean> => {
  let table: string
  try {
    table = await readFile(mountsFile, 'utf8')
  } catch {
    return false
  }
  let best: { readonly length: number; readonly type: string } | null = null
  for (const line of table.split('\n')) {
    const [, rawPoint, type] = line.split(' ')
    if (rawPoint === undefined || type === undefined) continue
    const point = unescapeMount(rawPoint)
    const inside = point === '/' || folder === point || folder.startsWith(point + '/')
    if (inside && (best === null || point.length >= best.length)) {
      best = { length: point.length, type }
    }
  }
  return best?.type === 'tmpfs'
}

export const createSystemServerProbe = ({
  mediaRoot,
  databasePath,
  cgroupRoot = '/sys/fs/cgroup',
  tempDir = tmpdir(),
  mountsFile = '/proc/mounts',
}: SystemServerProbeOptions): SystemServerProbe => {
  const loop = monitorEventLoopDelay({ resolution: 20 })
  loop.enable()
  let lastMinute = { p99Ms: 0, maxMs: 0 }
  const timer = setBackgroundInterval(() => {
    lastMinute = { p99Ms: loop.percentile(99) / NS_PER_MS, maxMs: loop.max / NS_PER_MS }
    loop.reset()
  }, 60_000)
  const databaseDir = dirname(databasePath)

  return {
    stop: () => {
      clearInterval(timer)
      loop.disable()
    },

    read: async (): Promise<ServerReading> => {
      const [
        media,
        databaseGauge,
        mediaDevice,
        databaseDevice,
        fileSize,
        walSize,
        temp,
        current,
        max,
        inactiveFile,
      ] = await Promise.all([
        gaugeOf(mediaRoot),
        gaugeOf(databaseDir),
        deviceOf(mediaRoot),
        deviceOf(databaseDir),
        sizeOf(databasePath),
        sizeOf(`${databasePath}-wal`),
        isOwnTmpfs(tempDir, mountsFile).then((own) => (own ? gaugeOf(tempDir) : null)),
        readNumber(`${cgroupRoot}/memory.current`),
        readNumber(`${cgroupRoot}/memory.max`),
        readInactiveFile(`${cgroupRoot}/memory.stat`),
      ])

      const usage = process.memoryUsage()
      // `memory.max` reads the word `max` when there is no ceiling: `readNumber` turns it into `null`.
      const inCgroup = current !== null
      const [load1, load5, load15] = loadavg()
      const nowLoop = { p99Ms: loop.percentile(99) / NS_PER_MS, maxMs: loop.max / NS_PER_MS }

      return {
        nodeVersion: process.version,
        appUptimeSeconds: whole(process.uptime()),
        machineUptimeSeconds: whole(uptime()),
        cores: Math.max(1, availableParallelism()),
        media,
        database:
          databaseGauge === null
            ? null
            : {
                ...databaseGauge,
                sameDiskAsMedia: mediaDevice !== null && mediaDevice === databaseDevice,
              },
        memory: {
          appBytes: whole(inCgroup ? Math.max(0, current - inactiveFile) : usage.rss),
          appLimitBytes: inCgroup && max !== null ? whole(max) : null,
          heapBytes: whole(usage.heapUsed),
          rssBytes: whole(usage.rss),
          machineTotalBytes: whole(totalmem()),
          machineFreeBytes: whole(freemem()),
        },
        cpu: {
          load1x100: whole((load1 ?? 0) * 100),
          load5x100: whole((load5 ?? 0) * 100),
          load15x100: whole((load15 ?? 0) * 100),
        },
        loop: {
          p99Ms: whole(Math.max(lastMinute.p99Ms, nowLoop.p99Ms)),
          maxMs: whole(Math.max(lastMinute.maxMs, nowLoop.maxMs)),
        },
        databaseFiles:
          fileSize === null ? null : { fileBytes: whole(fileSize), walBytes: whole(walSize ?? 0) },
        temp:
          temp === null
            ? null
            : { usedBytes: whole(temp.totalBytes - temp.freeBytes), totalBytes: temp.totalBytes },
      }
    },
  }
}
