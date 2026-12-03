import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig } from '../infrastructure/config/env'
import { asUserId, type EventId } from '../domain/shared/ids'
import { createContainer, type Container } from './container'

/**
 * **The preparation checklist, through the real composition root and a real SQLite file** (spec 38).
 *
 * The use cases are tested over fakes; what only the container can show is that the real repository
 * is the one handed to `createEvent` and `updateEventSettings` (their dependency is optional, so a
 * composition that forgot it would pass every other test and tick nothing).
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
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-preparation-'))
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

const lineOf = async (
  booted: Container,
  ownerId: ReturnType<typeof asUserId>,
  eventId: EventId,
) => {
  const view = await booted.usecases.getPreparation({ eventId, actorId: ownerId })
  if (!view.ok) throw new Error(`fixture rejected: ${view.error.code}`)
  return (key: string) => view.value.items.find((item) => item.key === key)?.state
}

describe('the preparation checklist, composed', () => {
  const setup = async () => {
    const booted = await boot()
    const owner = booted.db
      .prepare<[string], { readonly id: string }>('SELECT id FROM users WHERE email = ?')
      .get(OWNER)
    return { booted, ownerId: asUserId(owner?.id ?? '') }
  }

  it('ticks the moderation line when the host chooses a model at the creation', async () => {
    const { booted, ownerId } = await setup()
    const created = await booted.usecases.createEvent({
      ownerId,
      name: 'Mariage',
      template: 'wedding',
    })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)

    const state = await lineOf(booted, ownerId, created.value.id)
    expect(state('moderation')).toBe('done')
  })

  it('leaves it to do when the host chose nothing', async () => {
    const { booted, ownerId } = await setup()
    const created = await booted.usecases.createEvent({ ownerId, name: 'Mariage' })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)

    const state = await lineOf(booted, ownerId, created.value.id)
    expect(state('moderation')).toBe('todo')
  })

  it('ticks it when the host saves the moderation mode, and never for a stranger', async () => {
    const { booted, ownerId } = await setup()
    const created = await booted.usecases.createEvent({ ownerId, name: 'Mariage' })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)

    await booted.usecases.updateEventSettings({
      eventId: created.value.id,
      actorId: ownerId,
      patch: { moderation: 'auto' },
    })

    const state = await lineOf(booted, ownerId, created.value.id)
    expect(state('moderation')).toBe('done')
    expect(
      await booted.usecases.getPreparation({
        eventId: created.value.id,
        actorId: asUserId('nobody'),
      }),
    ).toMatchObject({ ok: false })
  })

  it('reads the invitation, the households and the replies of each event from its own rows (real SQLite)', async () => {
    const { booted, ownerId } = await setup()
    const make = async (name: string): Promise<EventId> => {
      const created = await booted.usecases.createEvent({ ownerId, name })
      if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)
      return created.value.id
    }
    const [withHousehold, withReply, withNothing] = [
      await make('Foyer'),
      await make('Réponse'),
      await make('Rien'),
    ] as const
    const at = '2026-12-02T20:00:00.000Z'
    for (const [n, id] of [withHousehold, withReply, withNothing].entries()) {
      booted.db
        .prepare(
          `INSERT INTO guest_invites (event_id, token, enabled, language, updated_at) VALUES (?, ?, 1, 'fr', ?)`,
        )
        .run(id, `7QX0M4TZ2KD9WB3${n}`, at)
    }
    booted.db
      .prepare(
        `INSERT INTO guest_households (id, event_id, token, name, places, created_at, updated_at)
         VALUES ('h1', ?, '7QX0M4TZ2KD9WB3H', 'Famille Martin', 2, ?, ?)`,
      )
      .run(withHousehold, at, at)
    booted.db
      .prepare(
        `INSERT INTO guest_rsvps (id, event_id, name, answer, source, created_at, updated_at)
         VALUES ('r1', ?, 'Léa', 'yes', 'open', ?, ?)`,
      )
      .run(withReply, at, at)

    // A household alone ticks the line, a reply alone ticks it, and an event with neither does not:
    // swapping the two ports, or reading across events, would flip one of these three.
    expect((await lineOf(booted, ownerId, withHousehold))('rsvps')).toBe('done')
    expect((await lineOf(booted, ownerId, withReply))('rsvps')).toBe('done')
    expect((await lineOf(booted, ownerId, withNothing))('rsvps')).toBe('todo')
    expect((await lineOf(booted, ownerId, withNothing))('invitations')).toBe('done')
  })

  it('records a fact once, and erases it with the event', async () => {
    const { booted, ownerId } = await setup()
    const created = await booted.usecases.createEvent({ ownerId, name: 'Mariage' })
    if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)
    await booted.usecases.markWallSeen(created.value.id)
    await booted.usecases.markWallSeen(created.value.id)

    const view = await booted.usecases.getPreparation({
      eventId: created.value.id,
      actorId: ownerId,
    })
    const rehearsal = view.ok
      ? view.value.items.find((item) => item.key === 'rehearsal')
      : undefined
    // The wall seen is the rehearsal's first half: it ticks nothing alone.
    expect(rehearsal).toMatchObject({ state: 'todo' })
    expect(rehearsal?.wallSeenAt).toBeInstanceOf(Date)

    booted.db.prepare('DELETE FROM events WHERE id = ?').run(created.value.id)
    expect(booted.db.prepare('SELECT COUNT(*) AS n FROM event_preparation').get()).toEqual({ n: 0 })
  })
})
