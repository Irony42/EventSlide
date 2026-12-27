import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { anEvent } from '../application/testing/builders'
import { SqliteEventRepository } from '../infrastructure/db/sqliteEventRepository'
import { loadConfig } from '../infrastructure/config/env'
import { createContainer, type Container } from './container'

/**
 * What an upload that never finished leaves behind, and what takes it back (docs/SECURITY.md §4
 * and §4.1): two lines of the composition root that no use case over fakes can reach.
 */

let workDir: string | null = null
let container: Container | null = null

afterEach(async () => {
  await container?.dispose()
  container = null
  if (workDir !== null) await rm(workDir, { recursive: true, force: true })
  workDir = null
})

const boot = (dir: string): Promise<Container> =>
  createContainer(
    loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      DATABASE_PATH: join(dir, 'eventslide.sqlite'),
      MEDIA_ROOT: join(dir, 'media'),
      // No encoder on a path that does not exist: video is not the subject.
      FFMPEG_PATH: join(dir, 'no-ffmpeg-here'),
      FFPROBE_PATH: join(dir, 'no-ffprobe-here'),
    }),
  )

describe('createContainer: an upload that never finished', () => {
  it('empties both scratch directories at boot', async () => {
    workDir = await mkdtemp(join(tmpdir(), 'eventslide-interrupted-'))
    const staging = join(workDir, 'media', '.uploads')
    const scratch = join(workDir, 'media', '.scratch')
    for (const directory of [staging, scratch]) {
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, 'left-by-a-killed-process'), 'bytes')
    }

    container = await boot(workDir)

    expect(await readdir(staging)).toEqual([])
    expect(await readdir(scratch)).toEqual([])
  })

  it('wires the reservation reaper to the clips: a stale reservation goes, a fresh one stays', async () => {
    workDir = await mkdtemp(join(tmpdir(), 'eventslide-interrupted-'))
    container = await boot(workDir)
    const { db } = container
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
       VALUES ('u-host', 'hote@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
    ).run()
    await new SqliteEventRepository(db).save(
      anEvent({ id: 'evt-clips', ownerId: 'u-host', slug: 'mariage-clips', joinCode: 'CL1PS2' }),
    )
    const reserve = (id: string, at: Date, sourceHash: string): void => {
      db.prepare(
        `INSERT INTO clip_jobs (id, event_id, photo_id, author_user_id, status, source_hash,
                                source_byte_size, created_at, updated_at, not_before)
         VALUES (?, 'evt-clips', ?, 'u-host', 'reserved', ?, 9, ?, ?, ?)`,
      ).run(id, `photo-${id}`, sourceHash, at.toISOString(), at.toISOString(), at.toISOString())
    }
    reserve('stale', new Date(Date.now() - 5 * 60_000 - 1_000), 'a'.repeat(64))
    reserve('fresh', new Date(), 'b'.repeat(64))

    const outcome = await container.reservationReaper.runOnce()

    expect(outcome.status).toBe('completed')
    expect(db.prepare(`SELECT id FROM clip_jobs ORDER BY id`).all()).toEqual([{ id: 'fresh' }])
  })
})
