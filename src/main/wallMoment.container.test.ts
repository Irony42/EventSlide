import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_EVENT_THEME } from '../domain/events/eventTheme'
import { loadConfig } from '../infrastructure/config/env'
import { asUserId } from '../domain/shared/ids'
import { createContainer, type Container } from './container'

/**
 * **The host's moment when the host switches moments off, through the real composition root and a
 * real SQLite file** (spec 40, brief of 11/12).
 *
 * `updateEventSettings` ends the stored moment through an optional `wallRemote` dependency: the use
 * case is tested over fakes, and only the container can show that the real repository is the one it
 * is handed (a composition that forgot it would pass every other test and let the moment come back
 * halfway when the setting is switched on again).
 */

const OWNER = 'hote@example.org'
const PASSWORD = 'un-mot-de-passe-solide'

let workDir: string | null = null
let container: Container | null = null

afterEach(async () => {
  await container?.dispose()
  container = null
  if (workDir !== null) await rm(workDir, { recursive: true, force: true })
  workDir = null
})

const boot = async (): Promise<Container> => {
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-moment-'))
  container = await createContainer(
    loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      DATABASE_PATH: join(workDir, 'eventslide.sqlite'),
      MEDIA_ROOT: join(workDir, 'media'),
      FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
      FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
    }),
  )
  return container
}

const must = <T>(result: { ok: true; value: T } | { ok: false; error: { code: string } }): T => {
  if (!result.ok) throw new Error(`fixture rejected: ${result.error.code}`)
  return result.value
}

describe('the host moment, composed', () => {
  it('is over once the host switched moments off, and does not come back when they are on again', async () => {
    const booted = await boot()
    const owner = booted.db
      .prepare<[string], { readonly id: string }>('SELECT id FROM users WHERE email = ?')
      .get(OWNER)
    const actorId = asUserId(owner?.id ?? '')
    const created = must(await booted.usecases.createEvent({ ownerId: actorId, name: 'Mariage' }))
    const eventId = created.id
    must(
      await booted.usecases.updateEventSettings({
        eventId,
        actorId,
        patch: { theme: { ...DEFAULT_EVENT_THEME, ambiance: 'noces' } },
      }),
    )
    must(await booted.usecases.changeEventStatus({ eventId, actorId, status: 'live' }))

    const launched = must(await booted.usecases.launchHostMoment({ eventId, actorId }))
    expect(launched.view.moment?.kind).toBe('maries')

    const momentEnabled = async (on: boolean) =>
      must(
        await booted.usecases.updateEventSettings({
          eventId,
          actorId,
          patch: { wall: { momentEnabled: on } },
        }),
      )
    await momentEnabled(false)
    await momentEnabled(true)

    const read = must(await booted.usecases.getWallRemote({ eventId, actorId }))
    expect(read.view.moment).toBeNull()
  })
})
