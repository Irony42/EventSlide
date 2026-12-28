import { describe, expect, it } from 'vitest'
import type { Event } from '../../../domain/events/event'
import { DEFAULT_RSVP_FORM, type RsvpForm } from '../../../domain/guestRsvps/rsvpForm'
import type { RsvpSettings } from '../../../domain/guestRsvps/rsvpSettings'
import { ContentHash } from '../../../domain/photos/contentHash'
import { EVENT_LOGO, VENUE_GROUND } from '../../../domain/photos/mediaVariant'
import type { DomainError } from '../../../domain/shared/errors'
import { asClientId, asEventId, asUserId, type EventId } from '../../../domain/shared/ids'
import { Slug } from '../../../domain/shared/slug'
import type { Result } from '../../../domain/shared/result'
import {
  AT,
  aClient,
  aGuestInvite,
  aMission,
  aPhoto,
  anEventSettings,
  aUser,
  anEvent,
  atPlus,
} from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeEventMenuRepository } from '../../testing/fakeEventMenuRepository'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeUserRepository } from '../../testing/fakeUserRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import type { Mission } from '../../../domain/missions/mission'
import { makeCreateEvent } from './createEvent'
import { makeDuplicateEvent, type DuplicateEvent } from './duplicateEvent'

const OWNER = asUserId('user-host')
const MODERATOR = asUserId('user-moderator')
const STRANGER = asUserId('user-stranger')
const SOURCE = asEventId('event-source')
const GALA = asEventId('event-gala')
const CLIENT = asClientId('client-1')
const OTHER_CLIENT = asClientId('client-2')
const STARTS_AT = new Date('2027-06-19T17:00:00.000Z')

const hash = (digit: string): ContentHash => {
  const parsed = ContentHash.create(digit.repeat(ContentHash.hexLength))
  if (!parsed.ok) throw new Error('fixture hash refused')
  return parsed.value
}
const LOGO = hash('a')
const GROUND = hash('b')
const LOGO_BYTES = new Uint8Array([1, 2, 3])
const GROUND_BYTES = new Uint8Array([4, 5, 6, 7])

const CUSTOM_FORM: RsvpForm = {
  ...DEFAULT_RSVP_FORM,
  diet: false,
  questions: [{ id: 'q-allergies', label: 'Allergies ?', kind: 'text' }],
}

const unwrap = (result: Result<Event, DomainError>): Event => {
  if (!result.ok) throw new Error(`unexpected domain error: ${result.error.code}`)
  return result.value
}

const refusal = (result: Result<Event, DomainError>) =>
  result.ok ? null : [result.error.kind, result.error.code]

/** A mission store that cannot write, for the failure after the event exists. */
class FailingMissions extends FakeMissionRepository {
  override async save(mission: Mission): Promise<void> {
    void mission
    throw new Error('disk full')
  }
}

/** An invitation row whose RSVP settings read back as nothing. */
class SettingslessInvites extends FakeGuestInviteRepository {
  override async findRsvpSettings(eventId: EventId): Promise<RsvpSettings | null> {
    void eventId
    return null
  }
}

/** An event store whose delete throws, to show a failed cleanup neither hides nor skips the rest. */
class UndeletableEvents extends FakeEventRepository {
  override async delete(id: EventId): Promise<void> {
    void id
    throw new Error('database is locked')
  }
}

/** A media store whose `deleteEvent` throws. */
class UnpurgeableMedia extends InMemoryMediaStore {
  override async deleteEvent(eventId: EventId): Promise<void> {
    void eventId
    throw new Error('read-only file system')
  }
}

interface WorldOptions {
  readonly missionsOf?: (photos: FakePhotoRepository) => FakeMissionRepository
  readonly eventsOf?: (links: {
    memberships: FakeMembershipRepository
    clients: FakeClientRepository
  }) => FakeEventRepository
  readonly media?: InMemoryMediaStore
  readonly ids?: SequentialIdGenerator
  readonly allowCustomSlugs?: boolean
  readonly invites?: FakeGuestInviteRepository
  readonly clientId?: string
}

const worldOf = async (options: WorldOptions = {}) => {
  const memberships = new FakeMembershipRepository()
  const clients = new FakeClientRepository()
  const users = new FakeUserRepository()
  const events =
    options.eventsOf?.({ memberships, clients }) ??
    new FakeEventRepository({ memberships, clients })
  const photos = new FakePhotoRepository()
  const missions = options.missionsOf?.(photos) ?? new FakeMissionRepository(photos)
  const invites = options.invites ?? new FakeGuestInviteRepository()
  const menus = new FakeEventMenuRepository(events)
  const media = options.media ?? new InMemoryMediaStore()
  const ids = options.ids ?? new SequentialIdGenerator()
  const clock = new FakeClock()
  const logger = new CapturingLogger()
  const createEvent = makeCreateEvent({
    events,
    clients,
    users,
    eventCreation: 'anyAccount',
    ids,
    clock,
    defaultQuotaBytes: 5_000_000_000,
    maxQuotaBytes: null,
    slugSuffix: 'none',
    allowCustomSlugs: options.allowCustomSlugs ?? true,
    joinCodeLength: 6,
  })
  const duplicate: DuplicateEvent = makeDuplicateEvent({
    events,
    memberships,
    createEvent,
    media,
    missions,
    guestInvites: invites,
    menus,
    ids,
    clock,
    logger,
  })

  clients.seed(aClient({ id: CLIENT, ceilings: { maxEvents: 5 } }), aClient({ id: OTHER_CLIENT }))
  users.seed(
    aUser({ id: OWNER, email: 'host@example.test' }),
    aUser({ id: MODERATOR, email: 'moderator@example.test' }),
    aUser({ id: STRANGER, email: 'stranger@example.test' }),
  )
  events.seed(
    anEvent({
      id: SOURCE,
      ownerId: OWNER,
      ...(options.clientId === undefined ? {} : { clientId: options.clientId }),
      name: 'Noël 2026',
      slug: 'noel-2026',
      joinCode: 'SRC234',
      status: 'live',
      startsAt: new Date('2026-12-24T19:00:00.000Z'),
      scheduledOpenAt: new Date('2026-12-24T18:00:00.000Z'),
      scheduledCloseAt: new Date('2026-12-25T04:00:00.000Z'),
      quotaBytes: 777_000_000,
      settings: anEventSettings({
        moderation: 'auto',
        allowClips: false,
        welcomeMessage: 'Bienvenue chez nous',
        allowTelegram: true,
        reveal: { enabled: true, at: new Date('2026-12-25T01:00:00.000Z'), film: true },
        guestbookVoice: { enabled: true, sealed: true, opensAtMs: 1_800_000_000_000 },
        logo: LOGO,
        venuePhoto: GROUND,
      }),
    }),
    anEvent({ id: GALA, ownerId: STRANGER, slug: 'gala', joinCode: 'GAL234' }),
  )
  await memberships.grant({ eventId: SOURCE, userId: OWNER, role: 'owner', grantedAt: AT })
  await memberships.grant({ eventId: SOURCE, userId: MODERATOR, role: 'moderator', grantedAt: AT })
  await memberships.grant({ eventId: GALA, userId: STRANGER, role: 'owner', grantedAt: AT })
  await media.put(SOURCE, LOGO, EVENT_LOGO, LOGO_BYTES)
  await media.put(SOURCE, GROUND, VENUE_GROUND, GROUND_BYTES)

  const copyOf = async (slug: string): Promise<Event | null> => {
    const parsed = Slug.create(slug)
    if (!parsed.ok) throw new Error('fixture slug refused')
    return events.findBySlug(parsed.value)
  }

  return {
    memberships,
    clients,
    users,
    events,
    photos,
    missions,
    invites,
    menus,
    media,
    ids,
    logger,
    duplicate,
    copyOf,
    asOwner: (
      extra: {
        name?: string
        slug?: string
        startsAt?: Date | null
        startTimeKnown?: boolean
      } = {},
    ) => duplicate({ sourceId: SOURCE, actorId: OWNER, name: 'Noël 2027', ...extra }),
  }
}

describe('duplicateEvent', () => {
  describe('who may duplicate', () => {
    it('answers event.notFound to a stranger and creates nothing', async () => {
      const world = await worldOf()

      const result = await world.duplicate({ sourceId: SOURCE, actorId: STRANGER, name: 'Copie' })

      expect(refusal(result)).toEqual(['notFound', 'event.notFound'])
      expect(await world.copyOf('copie')).toBeNull()
      expect(await world.events.listForUser(STRANGER)).toHaveLength(1)
    })

    it('refuses a moderator of the source with a 403 and creates nothing', async () => {
      const world = await worldOf()

      const result = await world.duplicate({ sourceId: SOURCE, actorId: MODERATOR, name: 'Copie' })

      expect(refusal(result)).toEqual(['forbidden', 'auth.forbidden'])
      expect(await world.copyOf('copie')).toBeNull()
      expect(await world.events.listForUser(MODERATOR)).toHaveLength(1)
    })

    it('answers event.notFound for a source that does not exist', async () => {
      const world = await worldOf()

      const result = await world.duplicate({
        sourceId: asEventId('nope'),
        actorId: OWNER,
        name: 'Copie',
      })

      expect(refusal(result)).toEqual(['notFound', 'event.notFound'])
    })

    it('does not let the owner of another event duplicate this one', async () => {
      const world = await worldOf()

      const result = await world.duplicate({ sourceId: GALA, actorId: OWNER, name: 'Copie' })

      expect(refusal(result)).toEqual(['notFound', 'event.notFound'])
      expect(await world.copyOf('copie')).toBeNull()
    })

    it('refuses a source whose client is suspended', async () => {
      const world = await worldOf()
      world.events.seed(
        anEvent({ id: SOURCE, ownerId: OWNER, slug: 'noel-2026', clientSuspendedAt: AT }),
      )

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['forbidden', 'client.suspended'])
    })

    it('does not find an event the operator took down', async () => {
      const world = await worldOf()
      await world.events.setTakenDown(SOURCE, AT)

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['notFound', 'event.notFound'])
    })

    it('lets the owner repeat an archived event', async () => {
      const world = await worldOf()
      world.events.seed(
        anEvent({ id: SOURCE, ownerId: OWNER, slug: 'noel-2026', status: 'archived' }),
      )

      const copy = unwrap(await world.asOwner())

      expect(copy.status).toBe('draft')
    })
  })

  describe('the client', () => {
    const inClient = async (clientId: typeof CLIENT) => {
      const world = await worldOf({ clientId: CLIENT })
      await world.clients.grantMember({
        clientId,
        userId: OWNER,
        role: 'member',
        grantedAt: AT,
      })
      return world
    }

    it('puts the copy in the source’s client', async () => {
      const world = await inClient(CLIENT)

      const copy = unwrap(await world.asOwner())

      expect(copy.clientId).toBe(CLIENT)
    })

    it('puts the copy in the source’s client even for an owner who belongs to several', async () => {
      const world = await inClient(CLIENT)
      await world.clients.grantMember({
        clientId: OTHER_CLIENT,
        userId: OWNER,
        role: 'member',
        grantedAt: AT,
      })

      const copy = unwrap(await world.asOwner())

      expect(copy.clientId).toBe(CLIENT)
    })

    it('refuses with client.notFound an owner who has since left the source’s client', async () => {
      const world = await inClient(OTHER_CLIENT)

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['notFound', 'client.notFound'])
      expect(await world.copyOf('noel-2027')).toBeNull()
    })

    it('stops at the client’s ceiling for events, like any creation', async () => {
      const world = await inClient(CLIENT)
      world.clients.seed(aClient({ id: CLIENT, ceilings: { maxEvents: 1 } }))

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['conflict', 'client.ceilingReached'])
    })

    it('attaches a source with no client to no client', async () => {
      const world = await worldOf()

      const copy = unwrap(await world.asOwner())

      expect(copy.clientId).toBeNull()
    })
  })

  describe('what the copy is', () => {
    it('is a draft with a new join code and slug, no dates, and the default quota', async () => {
      const world = await worldOf()

      const copy = unwrap(await world.asOwner())

      expect(copy.status).toBe('draft')
      expect(copy.id).not.toBe(SOURCE)
      expect(copy.slug.value).toBe('noel-2027')
      expect(copy.joinCode.value).not.toBe('SRC234')
      expect(copy.startsAt).toBeNull()
      expect(copy.scheduledOpenAt).toBeNull()
      expect(copy.scheduledCloseAt).toBeNull()
      expect(copy.quotaBytes).toBe(5_000_000_000)
      expect(copy.ownerId).toBe(OWNER)
    })

    it('takes the name, slug and start the host typed', async () => {
      const world = await worldOf()

      const copy = unwrap(
        await world.asOwner({
          name: 'Noël chez Camille',
          slug: 'noel-camille',
          startsAt: STARTS_AT,
          startTimeKnown: true,
        }),
      )

      expect([copy.name.value, copy.slug.value, copy.startsAt]).toEqual([
        'Noël chez Camille',
        'noel-camille',
        STARTS_AT,
      ])
    })

    it('reads the typed start in the source’s zone when the copy names none, hour or day alone', async () => {
      const world = await worldOf()
      const source = await world.events.findById(SOURCE)
      if (source === null) throw new Error('no source')
      await world.events.saveDate(
        SOURCE,
        { startsAt: STARTS_AT, startTimeKnown: true, timeZone: 'America/Toronto', endsAt: null },
        STARTS_AT,
      )

      const timed = unwrap(await world.asOwner({ name: 'La suite', startsAt: STARTS_AT }))
      const dayOnly = unwrap(
        await world.asOwner({ name: 'Le jour', startsAt: STARTS_AT, startTimeKnown: false }),
      )

      expect(timed.date).toMatchObject({
        startsAt: STARTS_AT,
        startTimeKnown: true,
        timeZone: 'America/Toronto',
      })
      expect(dayOnly.date).toMatchObject({ startTimeKnown: false, timeZone: 'America/Toronto' })
    })

    it('makes the caller the owner of the new event', async () => {
      const world = await worldOf()

      const copy = unwrap(await world.asOwner())

      expect(await world.memberships.roleFor(copy.id, OWNER)).toBe('owner')
    })

    it('carries the configuration and none of the instants or channels', async () => {
      const world = await worldOf()

      const copy = unwrap(await world.asOwner())

      expect(copy.settings.moderation).toBe('auto')
      expect(copy.settings.allowClips).toBe(false)
      expect(copy.settings.welcomeMessage).toBe('Bienvenue chez nous')
      expect(copy.settings.reveal).toEqual({ enabled: true, at: null, film: true })
      expect(copy.settings.guestbookVoice).toEqual({
        enabled: true,
        sealed: true,
        opensAtMs: null,
      })
      expect(copy.settings.allowTelegram).toBe(false)
    })

    it('leaves the source exactly as it was', async () => {
      const world = await worldOf()
      const before = await world.events.findById(SOURCE)

      await world.asOwner()

      expect(await world.events.findById(SOURCE)).toEqual(before)
    })

    it('refuses to attach a slug the box already holds, creating nothing', async () => {
      const world = await worldOf()

      const result = await world.asOwner({ slug: 'gala' })

      expect(refusal(result)).toEqual(['conflict', 'event.slugUnavailable'])
    })

    it('refuses a custom slug where the box does not allow them', async () => {
      const world = await worldOf({ allowCustomSlugs: false })

      const result = await world.asOwner({ slug: 'noel-camille' })

      expect(refusal(result)).toEqual(['invalid', 'event.customSlugNotAllowed'])
    })
  })

  describe('the files', () => {
    it('copies the logo and the venue photo under the new event’s scope', async () => {
      const world = await worldOf()

      const copy = unwrap(await world.asOwner())

      expect(await world.media.read(copy.id, LOGO, EVENT_LOGO)).toEqual(LOGO_BYTES)
      expect(await world.media.read(copy.id, GROUND, VENUE_GROUND)).toEqual(GROUND_BYTES)
      expect(copy.settings.logo?.value).toBe(LOGO.value)
      expect(copy.settings.venuePhoto?.value).toBe(GROUND.value)
    })

    it('stores the hashes on the saved event, not only on the returned one', async () => {
      const world = await worldOf()

      const copy = unwrap(await world.asOwner())
      const stored = await world.events.findById(copy.id)

      expect(stored?.settings.logo?.value).toBe(LOGO.value)
      expect(stored?.settings.venuePhoto?.value).toBe(GROUND.value)
    })

    it('does not write under the source’s path, and purging the copy leaves the source’s files', async () => {
      const world = await worldOf()
      const copy = unwrap(await world.asOwner())
      expect((await world.media.list(SOURCE)).map((object) => object.hash.value).sort()).toEqual(
        [LOGO.value, GROUND.value].sort(),
      )

      await world.media.deleteEvent(copy.id)

      expect(await world.media.read(SOURCE, LOGO, EVENT_LOGO)).toEqual(LOGO_BYTES)
      expect(await world.media.read(SOURCE, GROUND, VENUE_GROUND)).toEqual(GROUND_BYTES)
    })

    it('yields a copy without a logo when the source’s file is missing, and says so', async () => {
      const world = await worldOf()
      await world.media.delete(SOURCE, LOGO)

      const copy = unwrap(await world.asOwner())

      expect(copy.settings.logo).toBeNull()
      expect(copy.settings.venuePhoto?.value).toBe(GROUND.value)
      expect(world.logger.lines.filter((line) => line.level === 'warn')).toHaveLength(1)
    })

    it('yields a copy with neither when both files are missing, and saves nothing extra', async () => {
      const world = await worldOf()
      await world.media.delete(SOURCE, LOGO)
      await world.media.delete(SOURCE, GROUND)

      const copy = unwrap(await world.asOwner())

      expect([copy.settings.logo, copy.settings.venuePhoto]).toEqual([null, null])
      expect(await world.media.list(copy.id)).toEqual([])
    })

    it('copies nothing from a source that has no files', async () => {
      const world = await worldOf()
      world.events.seed(anEvent({ id: SOURCE, ownerId: OWNER, slug: 'noel-2026' }))

      const copy = unwrap(await world.asOwner())

      expect(await world.media.list(copy.id)).toEqual([])
      expect(world.logger.lines).toEqual([])
    })
  })

  describe('the missions', () => {
    it('copies them in order and none of their progress', async () => {
      const world = await worldOf()
      world.missions.seed(
        aMission({ id: 'm-b', eventId: SOURCE, prompt: 'La danse', createdAt: atPlus(2000) }),
        aMission({
          id: 'm-a',
          eventId: SOURCE,
          prompt: 'Un selfie',
          scope: 'event',
          createdAt: atPlus(1000),
        }),
      )
      world.photos.seed(aPhoto({ id: 'p1', eventId: SOURCE, missionId: 'm-a' }))

      const copy = unwrap(await world.asOwner())
      const copied = await world.missions.listWithProgress(copy.id)

      expect(copied.map(({ mission }) => [mission.prompt.value, mission.scope])).toEqual([
        ['Un selfie', 'event'],
        ['La danse', 'guest'],
      ])
      expect(copied.every(({ mission }) => mission.eventId === copy.id)).toBe(true)
      expect(copied.every(({ mission }) => mission.id !== 'm-a' && mission.id !== 'm-b')).toBe(true)
      expect(JSON.stringify(copied.map(({ progress }) => progress))).not.toContain('p1')
      expect((await world.missions.listWithProgress(SOURCE)).length).toBe(2)
    })
  })

  describe('the menu (spec 52)', () => {
    const MENU = {
      courses: [{ label: 'Plat', dishes: ['Bœuf bourguignon', 'Risotto aux cèpes'] }],
      showOnInvite: false,
    }

    it('copies the menu, switch included, even when the source has no invitation', async () => {
      const world = await worldOf()
      await world.menus.save(SOURCE, MENU, AT)

      const copy = unwrap(await world.asOwner())

      expect(await world.menus.find(copy.id)).toEqual(MENU)
      expect(await world.menus.find(SOURCE)).toEqual(MENU)
      expect(await world.invites.findByEvent(copy.id)).toBeNull()
    })

    it('copies nothing, and writes no row, when the source has no menu', async () => {
      const world = await worldOf()

      const copy = unwrap(await world.asOwner())

      expect(await world.menus.find(copy.id)).toBeNull()
    })
  })

  describe('the invitation', () => {
    const seedInvite = async (world: Awaited<ReturnType<typeof worldOf>>, form = CUSTOM_FORM) => {
      world.invites.seed(
        aGuestInvite({
          eventId: SOURCE,
          tokenByte: 9,
          enabled: true,
          language: 'de',
          title: 'Noël chez nous',
          startsAt: '2026-12-24T19:00:00Z',
          timeZone: 'Europe/Paris',
          venueName: 'La grange',
          address: '1 chemin des Vignes',
          message: 'Venez nombreux',
          practicalInfo: [{ kind: 'dress', title: null, text: 'Tenue de soirée', url: null }],
        }),
      )
      await world.invites.saveRsvpSettings(SOURCE, {
        enabled: true,
        deadline: '2026-12-10',
        closedAt: null,
        form,
      })
      await world.invites.setRsvpClosedAt(SOURCE, AT)
    }

    it('copies practical info and the RSVP form with a new, switched-off token and no deadline', async () => {
      const world = await worldOf()
      await seedInvite(world)

      const copy = unwrap(await world.asOwner())
      const invite = await world.invites.findByEvent(copy.id)
      const source = await world.invites.findByEvent(SOURCE)

      expect(invite?.enabled).toBe(false)
      expect(invite?.token.equals(source!.token)).toBe(false)
      expect(invite?.content.practicalInfo).toEqual(source?.content.practicalInfo)
      expect(invite?.content.language).toBe('de')
      expect(await world.invites.findRsvpSettings(copy.id)).toEqual({
        enabled: false,
        deadline: null,
        closedAt: null,
        form: CUSTOM_FORM,
      })
    })

    it('does not copy a cancellation of the source (spec 45): the copy is a live draft', async () => {
      const world = await worldOf()
      await seedInvite(world)
      await world.invites.cancel(SOURCE, AT)

      const copy = unwrap(await world.asOwner())

      expect((await world.invites.findByEvent(copy.id))?.cancelledAt).toBeNull()
      expect((await world.invites.findByEvent(SOURCE))?.cancelledAt).toEqual(AT)
    })

    it('does not copy the title, dates, venue, address or message', async () => {
      const world = await worldOf()
      await seedInvite(world)

      const copy = unwrap(await world.asOwner())
      const content = (await world.invites.findByEvent(copy.id))?.content

      expect([
        content?.title,
        content?.startsAt,
        content?.endsAt,
        content?.timeZone,
        content?.venueName,
        content?.address,
        content?.message,
        content?.addressAfterReply,
      ]).toEqual([null, null, null, null, null, null, null, false])
    })

    it('leaves the source’s invitation and its settings as they were', async () => {
      const world = await worldOf()
      await seedInvite(world)

      await world.asOwner()

      expect((await world.invites.findByEvent(SOURCE))?.enabled).toBe(true)
      expect(await world.invites.findRsvpSettings(SOURCE)).toMatchObject({
        enabled: true,
        deadline: '2026-12-10',
        closedAt: AT,
      })
    })

    it('copies a custom RSVP form even when there is no practical info', async () => {
      const world = await worldOf()
      world.invites.seed(aGuestInvite({ eventId: SOURCE, title: 'Noël' }))
      await world.invites.saveRsvpSettings(SOURCE, {
        enabled: false,
        deadline: null,
        closedAt: null,
        form: CUSTOM_FORM,
      })

      const copy = unwrap(await world.asOwner())

      expect((await world.invites.findRsvpSettings(copy.id))?.form).toEqual(CUSTOM_FORM)
      expect((await world.invites.findByEvent(copy.id))?.content.practicalInfo).toEqual([])
    })

    it('copies practical info even when the form is the default one', async () => {
      const world = await worldOf()
      await seedInvite(world, DEFAULT_RSVP_FORM)

      const copy = unwrap(await world.asOwner())

      expect((await world.invites.findByEvent(copy.id))?.content.practicalInfo).toHaveLength(1)
    })

    it('reads a row with no RSVP settings as the default form and still copies the practical info', async () => {
      const world = await worldOf({ invites: new SettingslessInvites() })
      await seedInvite(world, DEFAULT_RSVP_FORM)

      const copy = unwrap(await world.asOwner())

      expect((await world.invites.findByEvent(copy.id))?.content.practicalInfo).toHaveLength(1)
    })

    it('creates no invitation row when there is nothing to carry', async () => {
      const world = await worldOf()
      world.invites.seed(aGuestInvite({ eventId: SOURCE, title: 'Noël', message: 'Venez' }))

      const copy = unwrap(await world.asOwner())

      expect(await world.invites.findByEvent(copy.id)).toBeNull()
    })

    it('creates no invitation row when the source has none', async () => {
      const world = await worldOf()

      const copy = unwrap(await world.asOwner())

      expect(await world.invites.findByEvent(copy.id)).toBeNull()
    })
  })

  describe('what is never copied', () => {
    it('copies nothing of photos, moderators or the source’s other people', async () => {
      const world = await worldOf()
      world.photos.seed(
        aPhoto({ id: 'p1', eventId: SOURCE }),
        aPhoto({ id: 'p2', eventId: SOURCE }),
      )

      const copy = unwrap(await world.asOwner())

      expect(world.photos.ofEvent(copy.id)).toEqual([])
      expect(await world.memberships.roleFor(copy.id, MODERATOR)).toBeNull()
      expect(world.photos.ofEvent(SOURCE)).toHaveLength(2)
    })
  })

  describe('when copying fails after the event exists', () => {
    const SEEDED_MISSION = () =>
      aMission({ id: 'm-a', eventId: SOURCE, prompt: 'Un selfie', createdAt: atPlus(1000) })

    it('removes the new event and its files if copying the missions fails', async () => {
      const world = await worldOf({ missionsOf: (photos) => new FailingMissions(photos) })
      world.missions.seed(SEEDED_MISSION())

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['unexpected', 'event.duplicateFailed'])
      expect(await world.copyOf('noel-2027')).toBeNull()
      expect(await world.events.listForUser(OWNER)).toHaveLength(1)
      const stored = await world.media.listEvents()
      expect(stored).toEqual([SOURCE])
    })

    it('removes the new event if the media write fails', async () => {
      const world = await worldOf()
      world.media.failWritesAfter(0)

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['unexpected', 'event.duplicateFailed'])
      expect(await world.copyOf('noel-2027')).toBeNull()
      expect(await world.media.listEvents()).toEqual([SOURCE])
    })

    it('removes the new event if the invitation token cannot be minted', async () => {
      // Entropy that comes up short only for the token (16 bytes), so the event itself is created.
      class ShortToken extends SequentialIdGenerator {
        override bytes(count: number): Uint8Array {
          const bytes = super.bytes(count)
          return count === 16 ? bytes.slice(1) : bytes
        }
      }
      const world = await worldOf({ ids: new ShortToken() })
      world.invites.seed(
        aGuestInvite({
          eventId: SOURCE,
          practicalInfo: [{ kind: 'dress', title: null, text: 'Tenue', url: null }],
        }),
      )

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['unexpected', 'event.duplicateFailed'])
      expect(await world.copyOf('noel-2027')).toBeNull()
      expect(await world.media.listEvents()).toEqual([SOURCE])
    })

    it('does not hide the failure or skip the files when deleting the event fails', async () => {
      const world = await worldOf({
        missionsOf: (photos) => new FailingMissions(photos),
        eventsOf: (links) => new UndeletableEvents(links),
      })
      world.missions.seed(SEEDED_MISSION())

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['unexpected', 'event.duplicateFailed'])
      expect(await world.media.listEvents()).toEqual([SOURCE])
      expect(
        world.logger.lines.filter((line) => line.message.startsWith('could not remove')),
      ).toHaveLength(1)
    })

    it('does not hide the failure or skip the event when deleting the files fails', async () => {
      const world = await worldOf({
        missionsOf: (photos) => new FailingMissions(photos),
        media: new UnpurgeableMedia(),
      })
      world.missions.seed(SEEDED_MISSION())

      const result = await world.asOwner()

      expect(refusal(result)).toEqual(['unexpected', 'event.duplicateFailed'])
      expect(await world.copyOf('noel-2027')).toBeNull()
    })
  })
})
