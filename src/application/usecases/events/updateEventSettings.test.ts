import { beforeEach, describe, expect, it } from 'vitest'
import type { ClientCeilingsProps } from '../../../domain/clients/clientCeilings'
import { ContentHash } from '../../../domain/photos/contentHash'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { AT, aClient, anEvent, atPlus } from '../../testing/builders'
import { FakeClock } from '../../testing/fakeClock'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeEventRepository } from '../../testing/fakeEventRepository'
import { FakeMembershipRepository } from '../../testing/fakeMembershipRepository'
import { FakePreparationRepository } from '../../testing/fakePreparationRepository'
import { RecordingEventBus } from '../../testing/recordingEventBus'
import { makeUpdateEventSettings, type UpdateEventSettings } from './updateEventSettings'

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')
const OWNER = asUserId('user-host')
const MODERATOR = asUserId('user-mod')
const COHOST = asUserId('user-cohost')
const STRANGER = asUserId('user-stranger')

describe('updateEventSettings', () => {
  let events: FakeEventRepository
  let clients: FakeClientRepository
  let memberships: FakeMembershipRepository
  let bus: RecordingEventBus
  let updateEventSettings: UpdateEventSettings
  let clock: FakeClock

  beforeEach(async () => {
    clients = new FakeClientRepository()
    events = new FakeEventRepository({ clients })
    memberships = new FakeMembershipRepository()
    bus = new RecordingEventBus()
    clock = new FakeClock()
    updateEventSettings = makeUpdateEventSettings({
      clock,
      events,
      clients,
      memberships,
      bus,
    })

    events.seed(
      anEvent({ id: WEDDING, ownerId: OWNER, slug: 'camille-et-sacha', joinCode: 'H7K2QM' }),
      anEvent({ id: GALA, ownerId: STRANGER, slug: 'gala-annuel', joinCode: 'Z3N9PT' }),
    )
    await memberships.grant({ eventId: WEDDING, userId: OWNER, role: 'owner', grantedAt: AT })
    await memberships.grant({
      eventId: WEDDING,
      userId: MODERATOR,
      role: 'moderator',
      grantedAt: AT,
    })
    await memberships.grant({
      eventId: WEDDING,
      userId: COHOST,
      role: 'cohost',
      grantedAt: AT,
    })
    await memberships.grant({ eventId: GALA, userId: STRANGER, role: 'owner', grantedAt: AT })
  })

  describe("a co-host (retention is the owner's alone)", () => {
    const save = (patch: Parameters<UpdateEventSettings>[0]['patch']) =>
      updateEventSettings({ eventId: WEDDING, actorId: COHOST, patch })
    const stored = async () => (await events.findById(WEDDING))?.settings.retentionDays

    it('a co-host saves the appearance', async () => {
      const result = await save({ moderation: 'auto', allowCaptions: false })

      expect(result.ok && result.value.settings.moderation).toBe('auto')
      expect(result.ok && result.value.settings.allowCaptions).toBe(false)
    })

    it('a co-host cannot change retention', async () => {
      const result = await save({ retentionDays: 90 })

      expect(!result.ok && [result.error.kind, result.error.code, result.error.details]).toEqual([
        'forbidden',
        'auth.forbidden',
        { required: 'owner' },
      ])
      expect(await stored()).toBeNull()
    })

    it('a co-host cannot clear a retention the owner set either', async () => {
      await updateEventSettings({ eventId: WEDDING, actorId: OWNER, patch: { retentionDays: 90 } })

      const result = await save({ retentionDays: null })

      expect(!result.ok && result.error.code).toBe('auth.forbidden')
      expect(await stored()).toBe(90)
    })

    it('a co-host resubmitting the unchanged retention passes, whatever the stored value is', async () => {
      const unset = await save({ retentionDays: null, moderation: 'auto' })
      await updateEventSettings({ eventId: WEDDING, actorId: OWNER, patch: { retentionDays: 90 } })
      const set = await save({ retentionDays: 90, allowCaptions: false })

      expect(unset.ok).toBe(true)
      expect(set.ok).toBe(true)
      expect(await stored()).toBe(90)
    })

    it('the owner still changes it', async () => {
      const result = await updateEventSettings({
        eventId: WEDDING,
        actorId: OWNER,
        patch: { retentionDays: 45 },
      })

      expect(result.ok && result.value.settings.retentionDays).toBe(45)
    })

    it('a moderator is refused every save, retention or not', async () => {
      const result = await updateEventSettings({
        eventId: WEDDING,
        actorId: MODERATOR,
        patch: { moderation: 'auto' },
      })

      expect(!result.ok && [result.error.code, result.error.details]).toEqual([
        'auth.forbidden',
        { required: 'cohost' },
      ])
    })
  })

  it('applies the setting the host changed', async () => {
    const result = await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { moderation: 'auto' },
    })

    expect(result.ok && result.value.settings.moderation).toBe('auto')
  })

  /** Absent means "leave it alone": the settings form sends one field, not all seven. */
  it('leaves a setting the patch did not mention alone', async () => {
    const result = await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { moderation: 'auto' },
    })

    expect(result.ok && result.value.settings.allowCaptions).toBe(true)
  })

  it('merges the wall group key by key, without touching the rest (spec 13)', async () => {
    await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { wall: { layout: 'mosaic' } },
    })
    const result = await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { wall: { slideIntervalMs: 12_000 } },
    })

    expect(result.ok && result.value.settings.wall).toMatchObject({
      layout: 'mosaic',
      slideIntervalMs: 12_000,
      qrVisible: true,
      freshLane: true,
      tilt: true,
      showTime: false,
      souvenirCounter: false,
      newPhotoSignal: false,
      qrScale: 1,
      qrPlacement: 'bottom-end',
      soundEnabled: false,
      soundTone: 'chime',
      soundVolume: 50,
    })
    expect(result.ok && result.value.settings.allowCaptions).toBe(true)
  })

  describe('the voice messages (spec 25)', () => {
    const save = (guestbookVoice: Record<string, unknown>, actorId = OWNER) =>
      updateEventSettings({ eventId: WEDDING, actorId, patch: { guestbookVoice } })
    const stored = async () => (await events.findById(WEDDING))?.settings.guestbookVoice

    it('are off, not sealed and with no opening time on an event nobody changed', async () => {
      expect(await stored()).toEqual({ enabled: false, sealed: false, opensAtMs: null })
    })

    it('are turned on by the owner, and a patch of one field keeps the others', async () => {
      await save({ enabled: true, sealed: true })
      await save({ opensAtMs: AT.getTime() + 3_600_000 })

      expect(await stored()).toEqual({
        enabled: true,
        sealed: true,
        opensAtMs: AT.getTime() + 3_600_000,
      })
    })

    it('are the owner’s alone, like every setting: a moderator cannot change them', async () => {
      const result = await save({ enabled: true }, MODERATOR)

      expect(!result.ok && result.error.code).toBe('auth.forbidden')
      expect((await stored())?.enabled).toBe(false)
    })

    it('let the owner move an opening time that is still to come, and clear it', async () => {
      await save({ sealed: true, opensAtMs: AT.getTime() + 3_600_000 })

      expect((await save({ opensAtMs: AT.getTime() + 7_200_000 })).ok).toBe(true)
      expect((await save({ opensAtMs: null })).ok).toBe(true)
      expect((await stored())?.opensAtMs).toBeNull()
    })

    it('refuse to move an opening time into the future once it has passed: opening is one-way', async () => {
      await save({ sealed: true, opensAtMs: AT.getTime() })
      clock.advance(1_000)

      const later = await save({ opensAtMs: AT.getTime() + 3_600_000 })
      const cleared = await save({ opensAtMs: null })

      expect(!later.ok && later.error.code).toBe('eventSettings.voiceOpenDone')
      expect(!cleared.ok && cleared.error.code).toBe('eventSettings.voiceOpenDone')
      expect((await stored())?.opensAtMs).toBe(AT.getTime())
    })

    it('accept the form of an opened book sent back unchanged: that is not a move', async () => {
      await save({ sealed: true, opensAtMs: AT.getTime() })
      clock.advance(1_000)

      const same = await save({ enabled: true, sealed: true, opensAtMs: AT.getTime() })

      expect(same.ok).toBe(true)
    })
  })

  describe('the mixed wall anchor (spec 09)', () => {
    const save = (wall: Record<string, unknown>) =>
      updateEventSettings({ eventId: WEDDING, actorId: OWNER, patch: { wall } })
    const anchor = async () => (await events.findById(WEDDING))?.settings.wall.mixedAnchorMs

    it('starts the phases when the host turns the mode on', async () => {
      await save({ mixedEnabled: true })

      expect(await anchor()).toBe(AT.getTime())
    })

    it('restarts them when a duration changes, and only then', async () => {
      await save({ mixedEnabled: true })
      clock.advance(60_000)
      await save({ mixedWallSeconds: 90 })
      expect(await anchor()).toBe(AT.getTime() + 60_000)

      clock.advance(60_000)
      await save({ mixedSlideshowSeconds: 20 })
      expect(await anchor()).toBe(AT.getTime() + 120_000)
    })

    it('leaves them in step on any other save, the same form sent whole included', async () => {
      await save({ mixedEnabled: true })
      clock.advance(60_000)

      await save({ layout: 'collage' })
      await save({ mixedEnabled: true, mixedWallSeconds: 180, mixedSlideshowSeconds: 60 })
      await updateEventSettings({
        eventId: WEDDING,
        actorId: OWNER,
        patch: { moderation: 'auto' },
      })

      expect(await anchor()).toBe(AT.getTime())
    })

    it('does not start them for a duration changed while the mode is off', async () => {
      await save({ mixedWallSeconds: 90 })

      expect(await anchor()).toBeNull()
    })

    it('ignores an anchor sent in the patch: only the server sets it', async () => {
      await save({ mixedEnabled: true, mixedAnchorMs: 1 })
      expect(await anchor()).toBe(AT.getTime())

      await save({ mixedAnchorMs: 5 })
      expect(await anchor()).toBe(AT.getTime())
    })

    it('refuses a duration outside the bounds and stores nothing', async () => {
      const result = await save({ mixedEnabled: true, mixedWallSeconds: 10 })

      expect(!result.ok && result.error.code).toBe('wallMixed.wallTooShort')
      expect((await events.findById(WEDDING))?.settings.wall.mixedEnabled).toBe(false)
    })
  })

  it('refuses a rhythm outside the domain bounds', async () => {
    const result = await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { wall: { slideIntervalMs: 100 } },
    })

    expect(!result.ok && result.error.code).toBe('slideInterval.tooShort')
  })

  it('persists the change, so the next upload is moderated by the new rule', async () => {
    await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { allowReactions: false },
    })

    const stored = await events.findById(WEDDING)

    expect(stored?.settings.allowReactions).toBe(false)
  })

  it('announces the change, so an open console and the wall refetch the event', async () => {
    await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { moderation: 'auto' },
    })

    expect(bus.published).toEqual([{ type: 'event.settingsChanged', eventId: WEDDING }])
  })

  // ------------------------------------------------------------------ refusals --

  it('refuses a value outside the range the domain allows', async () => {
    const result = await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { retentionDays: 0 },
    })

    expect(!result.ok && result.error.code).toBe('eventSettings.retentionDaysInvalid')
  })

  it('announces nothing when the patch is refused', async () => {
    await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { retentionDays: 0 },
    })

    expect(bus.published).toEqual([])
  })

  it('refuses an archived event, whose media may already have been tiered off', async () => {
    events.seed(anEvent({ id: WEDDING, ownerId: OWNER, status: 'archived' }))

    const result = await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { moderation: 'auto' },
    })

    expect(!result.ok && result.error.code).toBe('event.immutable')
  })

  it('announces nothing when the event is archived', async () => {
    events.seed(anEvent({ id: WEDDING, ownerId: OWNER, status: 'archived' }))

    await updateEventSettings({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { moderation: 'auto' },
    })

    expect(bus.published).toEqual([])
  })

  /**
   * A moderator was handed a laptop to approve photos for the evening. Turning
   * moderation off, or setting retention to a day, is the host's decision — otherwise
   * lending out the console is the same thing as handing over the event.
   */
  it('refuses a moderator of the event', async () => {
    const result = await updateEventSettings({
      eventId: WEDDING,
      actorId: MODERATOR,
      patch: { moderation: 'auto' },
    })

    expect(!result.ok && result.error.kind).toBe('forbidden')
  })

  it('changes nothing when a moderator tries', async () => {
    await updateEventSettings({
      eventId: WEDDING,
      actorId: MODERATOR,
      patch: { moderation: 'auto' },
    })

    const stored = await events.findById(WEDDING)

    expect(stored?.settings.moderation).toBe('manual')
  })

  /**
   * `notFound`, not `forbidden`: confirming that an event exists to someone with no
   * part in it turns this into an enumeration oracle for other people's events.
   */
  it('answers notFound to a caller with no membership in the event', async () => {
    const result = await updateEventSettings({
      eventId: WEDDING,
      actorId: asUserId('user-nobody'),
      patch: { moderation: 'auto' },
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('cannot reach another event with the role the caller holds on their own', async () => {
    const result = await updateEventSettings({
      eventId: GALA,
      actorId: OWNER,
      patch: { moderation: 'auto' },
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('leaves another event untouched when the caller has no part in it', async () => {
    await updateEventSettings({ eventId: GALA, actorId: OWNER, patch: { moderation: 'auto' } })

    const stored = await events.findById(GALA)

    expect(stored?.settings.moderation).toBe('manual')
  })

  it('answers notFound for an event id that does not exist', async () => {
    const result = await updateEventSettings({
      eventId: asEventId('evt-nothing'),
      actorId: OWNER,
      patch: { moderation: 'auto' },
    })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  // ------------------------------------------------------ a client’s ceilings --

  /**
   * What a host may set on an event of a client (roadmap §10.5 / G2-05). Unlike creation,
   * where a value nobody chose is reduced, an edit is **refused**: shortening what a host
   * just typed would tell them they got what they asked for. The wedding belongs to
   * **client-1**; the gala to nobody.
   */
  describe('an event of a client with ceilings', () => {
    /** The client's own event: the wedding above has none, and an event keeps the client it was made with. */
    const CLIENT_EVENT = asEventId('evt-client')

    const withCeilings = async (
      ceilings: Partial<ClientCeilingsProps>,
      settings: Parameters<typeof anEvent>[0] = {},
    ): Promise<void> => {
      clients.seed(aClient({ id: 'client-1', ceilings }))
      events.seed(
        anEvent({
          id: CLIENT_EVENT,
          ownerId: OWNER,
          slug: 'soiree-cliente',
          joinCode: 'K8M3NP',
          clientId: 'client-1',
          ...settings,
        }),
      )
      await memberships.grant({
        eventId: CLIENT_EVENT,
        userId: OWNER,
        role: 'owner',
        grantedAt: AT,
      })
    }

    const update = (patch: Parameters<UpdateEventSettings>[0]['patch']) =>
      updateEventSettings({ eventId: CLIENT_EVENT, actorId: OWNER, patch })

    describe('retention', () => {
      it('accepts a retention exactly at max_retention_days', async () => {
        await withCeilings({ maxRetentionDays: 30 })

        const result = await update({ retentionDays: 30 })

        expect(result.ok && result.value.settings.retentionDays).toBe(30)
      })

      it('refuses a retention one day over it with 400 client.retentionAboveCeiling, naming the bound', async () => {
        await withCeilings({ maxRetentionDays: 30 })

        const result = await update({ retentionDays: 31 })

        expect(!result.ok && result.error.code).toBe('client.retentionAboveCeiling')
        expect(!result.ok && result.error.kind).toBe('invalid')
        expect(!result.ok && result.error.details).toEqual({ maxDays: 30 })
      })

      it('refuses “keep for ever” once a ceiling exists, because forever is what it is for', async () => {
        await withCeilings({ maxRetentionDays: 30 }, { settings: { retentionDays: 30 } })

        const result = await update({ retentionDays: null })

        expect(!result.ok && result.error.code).toBe('client.retentionAboveCeiling')
      })

      it('stores and announces nothing for a retention it refuses', async () => {
        await withCeilings({ maxRetentionDays: 30 })

        await update({ retentionDays: 31 })

        expect((await events.findById(CLIENT_EVENT))?.settings.retentionDays).toBeNull()
        expect(bus.published).toEqual([])
      })

      it('accepts a shorter retention than the ceiling', async () => {
        await withCeilings({ maxRetentionDays: 30 })

        expect((await update({ retentionDays: 7 })).ok).toBe(true)
      })

      it('does not refuse an edit that leaves retention alone, even though the stored value is now above a lowered ceiling', async () => {
        // The ceiling was lowered after the host chose. The purge already honours the lower
        // number, so refusing an unrelated edit — moderation — would only lock the host out
        // of their own settings for something they did not touch.
        await withCeilings({ maxRetentionDays: 30 }, { settings: { retentionDays: 90 } })

        const result = await update({ moderation: 'auto' })

        expect(result.ok).toBe(true)
      })

      it('does not refuse a value the form re-sends unchanged, because the form sends every field on every save', async () => {
        // The settings page posts the whole draft. A rule that asked about every field the
        // patch mentions would lock the host out of switching moderation at the party, because
        // the operator lowered two ceilings since they made the event.
        await withCeilings(
          { maxRetentionDays: 30, clipsAllowed: false },
          { settings: { retentionDays: 90, allowClips: true } },
        )

        const result = await update({ moderation: 'auto', retentionDays: 90, allowClips: true })

        expect(result.ok && result.value.settings.moderation).toBe('auto')
        expect(result.ok && result.value.settings.retentionDays).toBe(90)
      })

      it('still refuses the retention the host changed, when the form re-sends everything else', async () => {
        await withCeilings(
          { maxRetentionDays: 30, clipsAllowed: false },
          { settings: { retentionDays: 90, allowClips: true } },
        )

        const result = await update({ moderation: 'auto', retentionDays: 60, allowClips: true })

        expect(!result.ok && result.error.code).toBe('client.retentionAboveCeiling')
      })

      it('imposes nothing for a client with no max_retention_days', async () => {
        await withCeilings({ maxTotalBytes: 1_000 })

        expect((await update({ retentionDays: null })).ok).toBe(true)
        expect((await update({ retentionDays: 3_650 })).ok).toBe(true)
      })
    })

    describe('clips', () => {
      it('refuses switching allowClips on when the client may not have clips, 400 client.clipsNotAllowed', async () => {
        await withCeilings({ clipsAllowed: false })
        await update({ allowClips: false })

        const result = await update({ allowClips: true })

        expect(!result.ok && result.error.code).toBe('client.clipsNotAllowed')
        expect(!result.ok && result.error.kind).toBe('invalid')
      })

      it('lets the host leave it off, or switch it off, under such a client', async () => {
        await withCeilings({ clipsAllowed: false })

        const result = await update({ allowClips: false })

        expect(result.ok && result.value.settings.allowClips).toBe(false)
      })

      it('does not touch allowClips for a patch that does not mention it', async () => {
        await withCeilings({ clipsAllowed: false })

        expect((await update({ moderation: 'auto' })).ok).toBe(true)
      })

      it('refuses switching it on in a whole-form save, when the stored value was off', async () => {
        await withCeilings({ clipsAllowed: false }, { settings: { allowClips: false } })

        const result = await update({ moderation: 'auto', allowClips: true })

        expect(!result.ok && result.error.code).toBe('client.clipsNotAllowed')
      })

      it('lets a client that may have clips switch them on', async () => {
        await withCeilings({ clipsAllowed: true })
        await update({ allowClips: false })

        const result = await update({ allowClips: true })

        expect(result.ok && result.value.settings.allowClips).toBe(true)
      })
    })

    it('still answers an archived event with the lifecycle’s own conflict, before it asks about a ceiling', async () => {
      await withCeilings({ maxRetentionDays: 30 }, { status: 'archived' })

      const result = await update({ retentionDays: 90 })

      expect(!result.ok && result.error.code).toBe('event.immutable')
    })
  })

  describe('an event with no client', () => {
    it('is not limited by anything, whatever any client is held to', async () => {
      clients.seed(
        aClient({ id: 'client-1', ceilings: { maxRetentionDays: 1, clipsAllowed: false } }),
      )

      const result = await updateEventSettings({
        eventId: WEDDING,
        actorId: OWNER,
        patch: { retentionDays: 3_650, allowClips: true },
      })

      expect(result.ok && result.value.settings.retentionDays).toBe(3_650)
      expect(result.ok && result.value.settings.allowClips).toBe(true)
    })
  })

  describe('welcome message', () => {
    const update = (patch: Parameters<UpdateEventSettings>[0]['patch']) =>
      updateEventSettings({ eventId: WEDDING, actorId: OWNER, patch })

    it('stores the cleaned message', async () => {
      const result = await update({ welcomeMessage: '  Bienvenue   !  ' })

      expect(result.ok && result.value.settings.welcomeMessage).toBe('Bienvenue !')
    })

    it('refuses a message above the ceiling with its own code', async () => {
      const result = await update({ welcomeMessage: 'x'.repeat(281) })

      expect(!result.ok && result.error.code).toBe('eventSettings.welcomeTooLong')
    })

    it('leaves the message alone when the patch does not mention it', async () => {
      await update({ welcomeMessage: 'Bienvenue' })
      const result = await update({ moderation: 'auto' })

      expect(result.ok && result.value.settings.welcomeMessage).toBe('Bienvenue')
    })

    it('refuses to change the message while a purge hold is on, without naming the hold', async () => {
      await update({ welcomeMessage: 'Bienvenue' })
      await events.setPurgeHeld(WEDDING, AT)

      const changed = await update({ welcomeMessage: 'Autre' })
      const cleared = await update({ welcomeMessage: null })

      expect(!changed.ok && changed.error.code).toBe('eventSettings.saveFailed')
      expect(!cleared.ok && cleared.error.code).toBe('eventSettings.saveFailed')
    })

    it('accepts the same message and other settings under a purge hold', async () => {
      await update({ welcomeMessage: 'Bienvenue' })
      await events.setPurgeHeld(WEDDING, AT)

      const same = await update({ welcomeMessage: ' Bienvenue ', moderation: 'auto' })

      expect(same.ok && same.value.settings.welcomeMessage).toBe('Bienvenue')
      expect(same.ok && same.value.settings.moderation).toBe('auto')
    })
  })

  describe('a save that races another write to the same event', () => {
    const LOGO = ContentHash.create('ab'.repeat(32))

    /** A membership check that waits until the test lets it through: the window the race lives in. */
    const gated = () => {
      let release: () => void = () => {}
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      const waiting = new (class extends FakeMembershipRepository {
        override async roleFor(...args: Parameters<FakeMembershipRepository['roleFor']>) {
          await gate
          return super.roleFor(...args)
        }
      })()
      return { waiting, release }
    }

    it('does not erase a logo written after the settings were read, and keeps the patch', async () => {
      if (!LOGO.ok) throw new Error('fixture digest')
      const { waiting, release } = gated()
      await waiting.grant({ eventId: WEDDING, userId: OWNER, role: 'owner', grantedAt: AT })
      const racing = makeUpdateEventSettings({
        clock: new FakeClock(),
        events,
        clients,
        memberships: waiting,
        bus,
      })

      const pending = racing({ eventId: WEDDING, actorId: OWNER, patch: { moderation: 'auto' } })
      // The logo lands while the save is still waiting on its role check.
      const stored = await events.findById(WEDDING)
      if (stored === null) throw new Error('fixture event')
      const withLogo = stored.withSettings(stored.settings.withLogo(LOGO.value))
      if (!withLogo.ok) throw new Error('fixture event')
      await events.save(withLogo.value)
      release()
      const result = await pending

      expect(result.ok && result.value.settings.logo?.value).toBe(LOGO.value.value)
      expect((await events.findById(WEDDING))?.settings.logo?.value).toBe(LOGO.value.value)
      expect((await events.findById(WEDDING))?.settings.moderation).toBe('auto')
    })

    it('answers not found when the event is gone by the time it saves', async () => {
      const { waiting, release } = gated()
      await waiting.grant({ eventId: WEDDING, userId: OWNER, role: 'owner', grantedAt: AT })
      const racing = makeUpdateEventSettings({
        clock: new FakeClock(),
        events,
        clients,
        memberships: waiting,
        bus,
      })

      const pending = racing({ eventId: WEDDING, actorId: OWNER, patch: { moderation: 'auto' } })
      await events.delete(WEDDING)
      release()

      const result = await pending
      expect(!result.ok && result.error.code).toBe('event.notFound')
    })

    it('refuses when the event was archived by the time it saves', async () => {
      const { waiting, release } = gated()
      await waiting.grant({ eventId: WEDDING, userId: OWNER, role: 'owner', grantedAt: AT })
      const racing = makeUpdateEventSettings({
        clock: new FakeClock(),
        events,
        clients,
        memberships: waiting,
        bus,
      })

      const pending = racing({ eventId: WEDDING, actorId: OWNER, patch: { moderation: 'auto' } })
      events.seed(anEvent({ id: WEDDING, ownerId: OWNER, status: 'archived' }))
      release()

      const result = await pending
      expect(!result.ok && result.error.code).toBe('event.immutable')
    })
  })
})

describe('updateEventSettings: the preparation checklist (spec 38, line 2)', () => {
  const setup = async () => {
    const clients = new FakeClientRepository()
    const events = new FakeEventRepository({ clients })
    const memberships = new FakeMembershipRepository()
    const preparation = new FakePreparationRepository().withEvents(WEDDING)
    events.seed(anEvent({ id: WEDDING, ownerId: OWNER, status: 'draft' }))
    await memberships.grant({ eventId: WEDDING, userId: OWNER, role: 'owner', grantedAt: AT })
    const clock = new FakeClock()
    const update = makeUpdateEventSettings({
      clock,
      events,
      clients,
      memberships,
      bus: new RecordingEventBus(),
      preparation,
    })
    return { update, preparation, clock }
  }

  it('ticks the moderation line when the host changes the moderation mode', async () => {
    const { update, preparation } = await setup()
    await update({ eventId: WEDDING, actorId: OWNER, patch: { moderation: 'auto' } })
    expect((await preparation.find(WEDDING)).moderationAckAt).toEqual(AT)
  })

  it('makes the creation’s agreement the host’s once they change who sees first, away and back', async () => {
    const { update, preparation, clock } = await setup()
    // What the creation with a model writes: the agreement, at the event's own instant.
    await preparation.acknowledge(WEDDING, 'moderation', AT)
    clock.advance(60_000)

    await update({ eventId: WEDDING, actorId: OWNER, patch: { moderation: 'auto' } })
    await update({ eventId: WEDDING, actorId: OWNER, patch: { moderation: 'manual' } })

    expect((await preparation.find(WEDDING)).moderationAckAt).toEqual(atPlus(60_000))
  })

  it('does not tick it when the moderation sent back is the one already there', async () => {
    const { update, preparation } = await setup()
    await update({ eventId: WEDDING, actorId: OWNER, patch: { moderation: 'manual' } })
    expect((await preparation.find(WEDDING)).moderationAckAt).toBeNull()
  })

  it('ticks it when the host saves the reveal', async () => {
    const { update, preparation } = await setup()
    await update({
      eventId: WEDDING,
      actorId: OWNER,
      patch: { reveal: { enabled: true } },
    })
    expect((await preparation.find(WEDDING)).moderationAckAt).toEqual(AT)
  })

  it('does not tick it for a setting that has nothing to do with who sees first', async () => {
    const { update, preparation } = await setup()
    await update({ eventId: WEDDING, actorId: OWNER, patch: { allowCaptions: false } })
    expect((await preparation.find(WEDDING)).moderationAckAt).toBeNull()
  })

  it('does not tick it for a save that was refused', async () => {
    const { update, preparation } = await setup()
    const result = await update({
      eventId: WEDDING,
      actorId: STRANGER,
      patch: { moderation: 'auto' },
    })
    expect(result.ok).toBe(false)
    expect((await preparation.find(WEDDING)).moderationAckAt).toBeNull()
  })
})
