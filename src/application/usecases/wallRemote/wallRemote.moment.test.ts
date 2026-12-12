import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_EVENT_THEME, type ThemeAmbiance } from '../../../domain/events/eventTheme'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { AT, anEvent } from '../../testing/builders'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeClock } from '../../testing/fakeClock'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { FakeWallRemoteRepository } from '../../testing/fakeWallRemoteRepository'
import { FakeWallScreens } from '../../testing/fakeWallScreens'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { makeUpdateEventSettings } from '../events/updateEventSettings'
import { makeWallRemoteCommands } from './changeWallRemote'
import { makeGetWallRemote } from './getWallRemote'
import { makeEraseWallRemote } from './releaseWallRemote'

/** The host's moment on the wall remote: who, when, which refusals, what is announced, what the reading says. */

const OWNER = asUserId('owner')
const MODERATOR = asUserId('moderator')
const STRANGER = asUserId('stranger')
const SECOND = 1000

const CODES: Record<string, string> = {
  noces: 'H7K2QM',
  off: 'B4N9PT',
  champs: 'C5M8QR',
  minuit: 'D6P3RS',
  draftnoces: 'E7Q4ST',
}

const evt = (
  id: string,
  ambiance: ThemeAmbiance,
  momentEnabled?: boolean,
  status: 'live' | 'draft' = 'live',
) =>
  anEvent({
    id,
    ownerId: 'owner',
    slug: id,
    joinCode: CODES[id] ?? 'Z9Z9ZZ',
    status,
    settings: {
      theme: { ...DEFAULT_EVENT_THEME, ambiance },
      ...(momentEnabled === undefined ? {} : { wall: { momentEnabled } }),
    },
  })

describe('the host moment on the remote', () => {
  let events: FakeEventRepository
  let memberships: FakeMembershipRepository
  let wallRemote: FakeWallRemoteRepository
  let bus: RecordingEventBus
  let clock: FakeClock
  let remote: ReturnType<typeof makeWallRemoteCommands>
  let read: ReturnType<typeof makeGetWallRemote>
  let erase: ReturnType<typeof makeEraseWallRemote>
  let settings: ReturnType<typeof makeUpdateEventSettings>

  beforeEach(async () => {
    events = new FakeEventRepository()
    memberships = new FakeMembershipRepository()
    wallRemote = new FakeWallRemoteRepository()
    bus = new RecordingEventBus()
    clock = new FakeClock(AT)
    events.seed(
      evt('noces', 'noces'),
      evt('off', 'noces', false),
      evt('champs', 'champs'),
      evt('minuit', 'minuit'),
      evt('draftnoces', 'noces', undefined, 'draft'),
    )
    for (const id of ['noces', 'off', 'champs', 'minuit', 'draftnoces']) {
      const eventId = asEventId(id)
      await memberships.grant({ eventId, userId: OWNER, role: 'owner', grantedAt: AT })
      await memberships.grant({ eventId, userId: MODERATOR, role: 'moderator', grantedAt: AT })
    }
    const deps = {
      events,
      photos: new FakePhotoRepository(),
      memberships,
      wallRemote,
      screens: new FakeWallScreens(),
      bus,
      clock,
    }
    remote = makeWallRemoteCommands(deps)
    read = makeGetWallRemote(deps)
    erase = makeEraseWallRemote({ wallRemote, bus })
    settings = makeUpdateEventSettings({
      clock,
      events,
      clients: new FakeClientRepository(),
      memberships,
      bus,
      wallRemote,
    })
  })

  const remoteSignals = () => bus.published.filter((e) => e.type === 'wall.remoteChanged')

  const wear = async (id: string, ambiance: ThemeAmbiance) => {
    const changed = await settings({
      eventId: asEventId(id),
      actorId: OWNER,
      patch: { theme: { ...DEFAULT_EVENT_THEME, ambiance } },
    })
    if (!changed.ok) throw new Error(changed.error.code)
  }

  const switchMoments = async (id: string, momentEnabled: boolean) => {
    const changed = await settings({
      eventId: asEventId(id),
      actorId: OWNER,
      patch: { wall: { momentEnabled } },
    })
    if (!changed.ok) throw new Error(changed.error.code)
  }

  const as = (id: string, actorId = MODERATOR) => ({ eventId: asEventId(id), actorId })

  it('launches « Vive les mariés » for 18 s, announces it, and a moderator and the owner may', async () => {
    const result = await remote.launchHostMoment(as('noces'))
    expect(result.ok && result.value.view.moment).toEqual({
      kind: 'maries',
      startedAtMs: AT.getTime(),
      untilMs: AT.getTime() + 18 * SECOND,
    })
    expect(bus.published).toHaveLength(1)
    expect((await remote.launchHostMoment(as('noces', OWNER))).ok).toBe(true)
  })

  it('says, on the read, the button the remote may show and the moment playing, then nothing at the deadline', async () => {
    const before = await read(as('noces'))
    expect(before.ok && before.value.momentOffer).toEqual({ kind: 'maries', lengthSeconds: 18 })
    await remote.launchHostMoment(as('noces'))
    clock.advance(17 * SECOND)
    const during = await read(as('noces'))
    expect(during.ok && during.value.view.moment?.kind).toBe('maries')
    clock.advance(1 * SECOND)
    const over = await read(as('noces'))
    expect(over.ok && over.value.view.moment).toBeNull()
  })

  it('is idempotent while it plays: no restart, no second signal', async () => {
    await remote.launchHostMoment(as('noces'))
    clock.advance(5 * SECOND)
    const again = await remote.launchHostMoment(as('noces'))
    expect(again.ok && again.value.view.moment?.startedAtMs).toBe(AT.getTime())
    expect(bus.published).toHaveLength(1)
  })

  it('launches the same moment again once it is over: stored anew and announced', async () => {
    await remote.launchHostMoment(as('noces'))
    clock.advance(18 * SECOND)
    const second = await remote.launchHostMoment(as('noces'))
    expect(second.ok && second.value.view.moment?.startedAtMs).toBe(AT.getTime() + 18 * SECOND)
    expect(bus.published).toHaveLength(2)
    expect((await wallRemote.find(asEventId('noces'))).moment?.startedAtMs).toBe(
      AT.getTime() + 18 * SECOND,
    )
  })

  it('is refused with 409 wallRemote.momentDisabled when the setting is off, and nothing is stored', async () => {
    const result = await remote.launchHostMoment(as('off'))
    expect(!result.ok && result.error.code).toBe('wallRemote.momentDisabled')
    expect(!result.ok && result.error.kind).toBe('conflict')
    expect(wallRemote.has(asEventId('off'))).toBe(false)
    expect(bus.published).toEqual([])
  })

  it.each(['champs', 'minuit'])('is refused with 409 wallRemote.noMoment on %s', async (id) => {
    const result = await remote.launchHostMoment(as(id))
    expect(!result.ok && result.error.code).toBe('wallRemote.noMoment')
    expect(!result.ok && result.error.kind).toBe('conflict')
    expect(bus.published).toEqual([])
  })

  it('is refused when the event is not live, and to a stranger as an unknown event', async () => {
    const draft = await remote.launchHostMoment(as('draftnoces'))
    expect(!draft.ok && draft.error.code).toBe('wallRemote.eventNotOpen')
    const stranger = await remote.launchHostMoment(as('noces', STRANGER))
    expect(!stranger.ok && stranger.error.code).toBe('event.notFound')
    const ended = await remote.endHostMoment(as('noces', STRANGER))
    expect(!ended.ok && ended.error.code).toBe('event.notFound')
    expect(wallRemote.has(asEventId('noces'))).toBe(false)
  })

  it('offers no button when the setting is off or the ambiance has no host moment', async () => {
    for (const id of ['off', 'champs', 'minuit']) {
      const got = await read(as(id))
      expect(got.ok && got.value.momentOffer).toBeNull()
    }
  })

  it('stops showing a playing moment once the host switched the setting off', async () => {
    await remote.launchHostMoment(as('noces'))
    const noces = await events.findById(asEventId('noces'))
    if (noces === null) throw new Error('seeded')
    const off = noces.settings.with({ wall: { momentEnabled: false } })
    if (!off.ok) throw new Error('expected ok')
    await events.save(
      anEvent({
        id: 'noces',
        ownerId: 'owner',
        slug: 'noces',
        joinCode: 'H7K2QM',
        settings: off.value,
      }),
    )
    const got = await read(as('noces'))
    expect(got.ok && got.value.view.moment).toBeNull()
    expect(got.ok && got.value.momentOffer).toBeNull()
  })

  it('starts the new ambiance’s moment when the host changed the ambiance while one played', async () => {
    await remote.launchHostMoment(as('noces'))
    await wear('noces', 'cabaret')
    // The stored « Vive les mariés » is of an ambiance the event no longer wears: ended, read as none.
    const between = await read(as('noces'))
    expect(between.ok && between.value.view.moment).toBeNull()
    expect((await wallRemote.find(asEventId('noces'))).moment).toBeNull()
    clock.advance(5 * SECOND)
    const rideau = await remote.launchHostMoment(as('noces'))
    expect(rideau.ok && rideau.value.view.moment).toEqual({
      kind: 'rideau',
      startedAtMs: AT.getTime() + 5 * SECOND,
      untilMs: AT.getTime() + 16 * SECOND,
    })
    expect((await wallRemote.find(asEventId('noces'))).moment?.kind).toBe('rideau')
    // Launched, ended by the change of ambiance, launched: three signals.
    expect(remoteSignals()).toHaveLength(3)
  })

  it('does not bring a moment back halfway when the host switches the ambiance back within its window', async () => {
    await remote.launchHostMoment(as('noces'))
    await wear('noces', 'cabaret')
    clock.advance(3 * SECOND)
    await wear('noces', 'noces')
    const got = await read(as('noces'))
    expect(got.ok && got.value.view.moment).toBeNull()
  })

  it('ends the stored moment when the host switches moments off: back on, it does not resume', async () => {
    await remote.launchHostMoment(as('noces'))
    clock.advance(2 * SECOND)
    await switchMoments('noces', false)
    expect((await wallRemote.find(asEventId('noces'))).moment).toBeNull()
    expect(remoteSignals()).toHaveLength(2)
    clock.advance(2 * SECOND)
    await switchMoments('noces', true)
    const got = await read(as('noces'))
    expect(got.ok && got.value.view.moment).toBeNull()
    expect(got.ok && got.value.momentOffer).toEqual({ kind: 'maries', lengthSeconds: 18 })
  })

  it('ends a moment stored while moments were off (a row from before the rule) when they are switched on', async () => {
    wallRemote.seed(asEventId('off'), {
      pausedAtMs: null,
      featured: null,
      qrHiddenUntilMs: null,
      moment: { kind: 'maries', startedAtMs: AT.getTime(), untilMs: AT.getTime() + 18 * SECOND },
    })
    clock.advance(2 * SECOND)
    await switchMoments('off', true)
    const got = await read(as('off'))
    expect(got.ok && got.value.view.moment).toBeNull()
  })

  it('leaves the stored moment alone on a save that neither switches moments off nor the ambiance', async () => {
    await remote.launchHostMoment(as('noces'))
    await switchMoments('noces', true)
    await wear('noces', 'noces')
    expect((await wallRemote.find(asEventId('noces'))).moment?.kind).toBe('maries')
    expect(remoteSignals()).toHaveLength(1)
  })

  it('cuts it short, announcing once, and cutting nothing says nothing', async () => {
    await remote.launchHostMoment(as('noces'))
    const ended = await remote.endHostMoment(as('noces'))
    expect(ended.ok && ended.value.view.moment).toBeNull()
    expect(bus.published).toHaveLength(2)
    await remote.endHostMoment(as('noces'))
    expect(bus.published).toHaveLength(2)
  })

  it('is announced as a change when the event leaves live and the row is erased', async () => {
    await remote.launchHostMoment(as('noces'))
    bus.published.length = 0
    await erase(asEventId('noces'))
    expect(bus.published).toHaveLength(1)
    expect(wallRemote.has(asEventId('noces'))).toBe(false)
  })
})
