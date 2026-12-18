import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSystemServerProbe, isOwnTmpfs, type SystemServerProbe } from './systemServerProbe'

/** Ring 3: a real folder, a fake `/sys/fs/cgroup`, and the real `node:os` for what it alone knows. */

describe('the system server probe', () => {
  let root: string
  let media: string
  let mounts: string
  let cgroup: string
  let probes: SystemServerProbe[]

  const probe = (
    change: {
      cgroupRoot?: string
      mediaRoot?: string
      databasePath?: string
      mountsFile?: string
    } = {},
  ) => {
    const made = createSystemServerProbe({
      mediaRoot: change.mediaRoot ?? media,
      databasePath: change.databasePath ?? join(root, 'data', 'eventslide.sqlite'),
      cgroupRoot: change.cgroupRoot ?? cgroup,
      tempDir: root,
      mountsFile: change.mountsFile ?? mounts,
    })
    probes.push(made)
    return made
  }

  beforeEach(async () => {
    probes = []
    root = await mkdtemp(join(tmpdir(), 'es-probe-'))
    media = join(root, 'media')
    cgroup = join(root, 'cgroup')
    await mkdir(media)
    await mkdir(cgroup)
    mounts = join(root, 'mounts')
    await writeFile(mounts, `tmpfs ${root} tmpfs rw 0 0\n`)
    await mkdir(join(root, 'data'))
  })

  afterEach(async () => {
    for (const made of probes) made.stop()
    await rm(root, { recursive: true, force: true })
  })

  it('reads whole, non-negative numbers for every figure it can take', async () => {
    const reading = await probe().read()
    const numbers = [
      reading.appUptimeSeconds,
      reading.machineUptimeSeconds,
      reading.cores,
      reading.media?.freeBytes,
      reading.media?.totalBytes,
      reading.memory.heapBytes,
      reading.memory.rssBytes,
      reading.memory.machineTotalBytes,
      reading.memory.machineFreeBytes,
      reading.cpu.load1x100,
      reading.cpu.load5x100,
      reading.cpu.load15x100,
      reading.loop.p99Ms,
      reading.loop.maxMs,
      reading.temp?.usedBytes,
      reading.temp?.totalBytes,
    ]
    for (const value of numbers) {
      expect(Number.isSafeInteger(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
    }
    expect(reading.nodeVersion).toBe(process.version)
    expect(reading.cores).toBeGreaterThanOrEqual(1)
    expect(reading.media?.totalBytes).toBeGreaterThan(reading.media?.freeBytes ?? Infinity)
  })

  it("reads the container's memory and ceiling from cgroup v2", async () => {
    await writeFile(join(cgroup, 'memory.current'), '734003200\n')
    await writeFile(join(cgroup, 'memory.max'), '1073741824\n')
    const { memory } = await probe().read()
    expect(memory.appBytes).toBe(734_003_200)
    expect(memory.appLimitBytes).toBe(1_073_741_824)
  })

  it('leaves out the reclaimable page cache, as docker stats does', async () => {
    await writeFile(join(cgroup, 'memory.current'), '734003200\n')
    await writeFile(join(cgroup, 'memory.max'), '1073741824\n')
    await writeFile(
      join(cgroup, 'memory.stat'),
      'anon 100\nfile 300000000\ninactive_anon 5\ninactive_file 234003200\nactive_file 1\n',
    )
    const { memory } = await probe().read()
    expect(memory.appBytes).toBe(500_000_000)
  })

  it('uses the whole of memory.current when memory.stat is absent or holds no inactive_file', async () => {
    await writeFile(join(cgroup, 'memory.current'), '700')
    expect((await probe().read()).memory.appBytes).toBe(700)
    await writeFile(join(cgroup, 'memory.stat'), 'anon 1\ninactive_file nonsense\n')
    expect((await probe().read()).memory.appBytes).toBe(700)
  })

  it('never goes below zero when the page cache is larger than the counter', async () => {
    await writeFile(join(cgroup, 'memory.current'), '100')
    await writeFile(join(cgroup, 'memory.stat'), 'inactive_file 500\n')
    expect((await probe().read()).memory.appBytes).toBe(0)
  })

  it('has no ceiling when the cgroup says max', async () => {
    await writeFile(join(cgroup, 'memory.current'), '500')
    await writeFile(join(cgroup, 'memory.max'), 'max\n')
    const { memory } = await probe().read()
    expect(memory.appBytes).toBe(500)
    expect(memory.appLimitBytes).toBeNull()
  })

  it('falls back to the resident set, without a ceiling, when there is no cgroup', async () => {
    const { memory } = await probe({ cgroupRoot: join(root, 'absent') }).read()
    expect(memory.appLimitBytes).toBeNull()
    expect(memory.appBytes).toBeGreaterThan(0)
    expect(memory.rssBytes).toBeGreaterThan(0)
  })

  it('falls back when the cgroup file holds something that is not a number', async () => {
    await writeFile(join(cgroup, 'memory.current'), 'garbage')
    const { memory } = await probe().read()
    expect(memory.appLimitBytes).toBeNull()
    expect(memory.appBytes).toBeGreaterThan(0)
  })

  it('sizes the database file and its write-ahead log', async () => {
    await writeFile(join(root, 'data', 'eventslide.sqlite'), Buffer.alloc(2048))
    await writeFile(join(root, 'data', 'eventslide.sqlite-wal'), Buffer.alloc(512))
    expect((await probe().read()).databaseFiles).toEqual({ fileBytes: 2048, walBytes: 512 })
  })

  it('counts a missing write-ahead log as empty, and a missing database as unknown', async () => {
    await writeFile(join(root, 'data', 'eventslide.sqlite'), Buffer.alloc(10))
    expect((await probe().read()).databaseFiles).toEqual({ fileBytes: 10, walBytes: 0 })
    await rm(join(root, 'data', 'eventslide.sqlite'))
    expect((await probe().read()).databaseFiles).toBeNull()
  })

  it('says the database shares the photographs disk when both folders sit on one device', async () => {
    expect((await probe().read()).database?.sameDiskAsMedia).toBe(true)
  })

  it('answers null for a disk it cannot read, and still answers the rest', async () => {
    const reading = await probe({
      mediaRoot: join(root, 'gone'),
      databasePath: join(root, 'gone-too', 'db.sqlite'),
    }).read()
    expect(reading.media).toBeNull()
    expect(reading.database).toBeNull()
    expect(reading.databaseFiles).toBeNull()
    expect(reading.memory.rssBytes).toBeGreaterThan(0)
  })

  it('reports no sameDiskAsMedia when the media device cannot be read', async () => {
    const reading = await probe({ mediaRoot: join(root, 'gone') }).read()
    expect(reading.database?.sameDiskAsMedia).toBe(false)
  })

  describe('the temporary folder', () => {
    const table = (lines: string[]) => async () => {
      await writeFile(mounts, lines.join('\n') + '\n')
    }

    it('is measured when it is a tmpfs of its own', async () => {
      expect((await probe().read()).temp).not.toBeNull()
    })

    it('is measured under a longer mount point than the one that holds the data', async () => {
      await table(['/dev/sda1 / ext4 rw 0 0', `tmpfs ${root} tmpfs rw 0 0`])()
      expect((await probe().read()).temp).not.toBeNull()
    })

    it('is not measured when it sits on a disk of the data (an ext4 or overlay root)', async () => {
      await table(['overlay / overlay rw 0 0', 'tmpfs /dev/shm tmpfs rw 0 0'])()
      expect((await probe().read()).temp).toBeNull()
    })

    it('is not measured when a disk is mounted inside a tmpfs that holds it', async () => {
      await table([`tmpfs ${dirname(root)} tmpfs rw 0 0`, `/dev/sdb1 ${root} ext4 rw 0 0`])()
      expect((await probe().read()).temp).toBeNull()
    })

    it('is not measured when the machine has no mount table', async () => {
      expect((await probe({ mountsFile: join(root, 'absent') }).read()).temp).toBeNull()
    })

    it('reads a mount point that has a space in its name', async () => {
      const spaced = join(root, 'a b')
      await mkdir(spaced)
      await table([
        `tmpfs ${spaced.replaceAll(' ', '\\040')} tmpfs rw 0 0`,
        '/dev/sda1 / ext4 rw 0 0',
      ])()
      expect(await isOwnTmpfs(spaced, mounts)).toBe(true)
    })
  })

  it('stops its minute timer', () => {
    const made = probe()
    expect(() => made.stop()).not.toThrow()
  })
})
