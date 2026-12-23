import { beforeEach, describe, expect, it } from 'vitest'
import {
  ARCHIVED,
  CLOSED,
  DRAFT,
  FROZEN,
  GALA,
  MODERATOR,
  OWNER,
  PARTY,
  STRANGER,
  WEDDING,
  guestInviteScene,
  type GuestInviteScene,
} from '../../testing/guestInviteScene'
import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import { makeSaveGuestInvite } from './saveGuestInvite'

describe('saveGuestInvite (spec 29)', () => {
  let scene: GuestInviteScene

  beforeEach(async () => {
    scene = await guestInviteScene()
  })

  const lines = async () => (await scene.audit.list({ limit: 10 })).items

  it('writes nothing when the audit line cannot be written', async () => {
    const broken = makeSaveGuestInvite({
      ...scene,
      ids: new SequentialIdGenerator(),
      clock: { now: () => new Date(Number.NaN) },
    })

    const saved = await broken({ eventId: WEDDING, actorId: OWNER, title: 'Fête' })

    expect(saved.ok).toBe(false)
    expect(await scene.invites.findByEvent(WEDDING)).toBeNull()
  })

  it('creates the invitation on the first save: switched off, with a token and the wall language', async () => {
    const saved = await scene.save({
      eventId: WEDDING,
      actorId: OWNER,
      title: 'Léa fête ses 40 ans',
      ...PARTY,
    })

    expect(saved.ok && saved.value.invite?.enabled).toBe(false)
    expect(saved.ok && saved.value.invite?.token.value).toHaveLength(16)
    expect(saved.ok && saved.value.invite?.content.language).toBe('fr')
    expect((await scene.invites.findByEvent(WEDDING))?.content.title).toBe('Léa fête ses 40 ans')
  })

  it('takes the language the save names on the first save', async () => {
    const saved = await scene.save({ eventId: WEDDING, actorId: OWNER, language: 'de' })

    expect(saved.ok && saved.value.invite?.content.language).toBe('de')
  })

  it('leaves what a later save does not name as it was, and keeps the switch and the token', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    const before = await scene.invites.findByEvent(WEDDING)

    await scene.save({ eventId: WEDDING, actorId: OWNER, message: 'Venez' })

    const after = await scene.invites.findByEvent(WEDDING)
    expect(after?.content).toMatchObject({ title: 'Fête', message: 'Venez' })
    expect(after?.enabled).toBe(true)
    expect(after?.token.value).toBe(before?.token.value)
  })

  it('writes nothing, dates nothing and audits nothing for a save that changes nothing', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })
    const before = await scene.invites.findByEvent(WEDDING)
    scene.clock.advance(60_000)

    const again = await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })
    const empty = await scene.save({ eventId: WEDDING, actorId: OWNER })

    expect(again.ok && again.value.invite).toBe(before)
    expect(empty.ok && empty.value.invite).toBe(before)
    expect((await scene.invites.findByEvent(WEDDING))?.updatedAt).toEqual(before?.updatedAt)
    expect(await lines()).toHaveLength(1)
  })

  it('creates no row for a save with nothing in it: it answers what a read would', async () => {
    const empty = await scene.save({ eventId: WEDDING, actorId: OWNER })

    expect(empty.ok && empty.value.invite).toBeNull()
    expect(await scene.invites.findByEvent(WEDDING)).toBeNull()
    expect(await lines()).toEqual([])
  })

  it.each([
    { startsAt: '2026-12-13T19:00:00Z' },
    { startsAt: null, timeZone: null },
    { endsAt: '2026-12-14T02:00:00Z' },
    { timeZone: 'Europe/London' },
  ])(
    'refuses a tab older than spec 54 that says another date (%o), and writes nothing at all',
    async (date) => {
      await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête' })
      const before = await scene.invites.findByEvent(WEDDING)

      const saved = await scene.save({
        eventId: WEDDING,
        actorId: OWNER,
        title: 'Autre',
        guestMails: false,
        ...date,
      })

      expect(!saved.ok && saved.error.code).toBe('guestInvite.dateBelongsToEvent')
      expect(await scene.invites.findByEvent(WEDDING)).toBe(before)
      expect((await scene.invites.findMailSettings(WEDDING))?.guestMails).toBe(true)
      expect(await lines()).toHaveLength(1)
    },
  )

  it('ignores the date such a tab repeats to the minute, and writes the rest', async () => {
    const saved = await scene.save({
      eventId: WEDDING,
      actorId: OWNER,
      title: 'Fête',
      startsAt: '2026-12-13T19:00:30+01:00',
      endsAt: null,
      timeZone: 'europe/paris',
    })

    expect(saved.ok && saved.value.invite?.content).toMatchObject({
      title: 'Fête',
      startsAt: new Date('2026-12-13T18:00:00Z'),
    })
  })

  it('never puts an older switch or token back over what changed since it was read', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })
    const racing = await scene.invites.findByEvent(WEDDING)
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.rotate({ eventId: WEDDING, actorId: OWNER })
    const current = await scene.invites.findByEvent(WEDDING)
    // A save that read the row before the two acts above and writes after them.
    const edited = racing?.withContent({ title: 'Après' }, scene.clock.now())
    if (!edited?.ok) throw new Error('edit')
    await scene.invites.saveContent(edited.value)

    const after = await scene.invites.findByEvent(WEDDING)
    expect(after?.enabled).toBe(true)
    expect(after?.token.value).toBe(current?.token.value)
    expect(after?.content.title).toBe('Après')
  })

  it('writes one audit line that says it happened and carries no content', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Secret', address: '1 rue X' })

    const written = await lines()
    expect(written).toHaveLength(1)
    expect(written[0]).toMatchObject({
      action: 'event.guestInviteSaved',
      subject: { type: 'event', id: WEDDING },
      details: {},
    })
    expect(JSON.stringify(written[0])).not.toContain('Secret')
    expect(JSON.stringify(written[0])).not.toContain('rue X')
  })

  it('refuses an invalid field with its own code, writes nothing and leaves no audit line', async () => {
    const saved = await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'x'.repeat(81) })

    expect(!saved.ok && saved.error.code).toBe('guestInvite.titleTooLong')
    expect(await scene.invites.findByEvent(WEDDING)).toBeNull()
    expect(await lines()).toEqual([])
  })

  it('may edit a draft and a closed event, whose invitation is still the host’s text', async () => {
    for (const eventId of [DRAFT, CLOSED]) {
      const saved = await scene.save({ eventId, actorId: OWNER, title: 'Fête' })
      expect(saved.ok, eventId).toBe(true)
    }
  })

  it('refuses an archived event: it is a record', async () => {
    const saved = await scene.save({ eventId: ARCHIVED, actorId: OWNER, title: 'Fête' })

    expect(!saved.ok && saved.error.code).toBe('guestInvite.eventArchived')
    expect(await scene.invites.findByEvent(ARCHIVED)).toBeNull()
  })

  it('refuses the host of a suspended client: they read, they do not write', async () => {
    const saved = await scene.save({ eventId: FROZEN, actorId: OWNER, title: 'Fête' })

    expect(!saved.ok && saved.error.code).toBe('client.suspended')
  })

  it('is the owner’s: a moderator is told auth.forbidden, a stranger event.notFound', async () => {
    const moderator = await scene.save({ eventId: WEDDING, actorId: MODERATOR, title: 'x' })
    const stranger = await scene.save({ eventId: WEDDING, actorId: STRANGER, title: 'x' })

    expect(!moderator.ok && moderator.error.code).toBe('auth.forbidden')
    expect(!stranger.ok && stranger.error.code).toBe('event.notFound')
    expect(await scene.invites.findByEvent(WEDDING)).toBeNull()
  })

  it('cannot reach the invitation of another event', async () => {
    await scene.save({ eventId: GALA, actorId: STRANGER, title: 'Gala' })

    const ours = await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Mariage' })
    const theirs = await scene.save({ eventId: GALA, actorId: OWNER, title: 'Piraté' })

    expect(ours.ok).toBe(true)
    expect(!theirs.ok && theirs.error.code).toBe('event.notFound')
    expect((await scene.invites.findByEvent(GALA))?.content.title).toBe('Gala')
  })

  it('is event.notFound for an event that does not exist', async () => {
    const saved = await scene.save({
      eventId: 'evt-nowhere' as typeof WEDDING,
      actorId: OWNER,
      title: 'x',
    })

    expect(!saved.ok && saved.error.code).toBe('event.notFound')
  })
})

describe('saveGuestInvite and the change tracking of G4 (spec 45)', () => {
  let scene: GuestInviteScene
  const HOUR = 3_600_000

  beforeEach(async () => {
    scene = await guestInviteScene()
    await scene.save({
      eventId: WEDDING,
      actorId: OWNER,
      title: 'Fête',
      venueName: 'Salle',
      address: '1 rue du Four',
      ...PARTY,
    })
  })

  const edit = (patch: Record<string, unknown>) =>
    scene.save({ eventId: WEDDING, actorId: OWNER, ...patch })
  /** The date is the event’s (spec 54): its own save moves the trace too. */
  const move = async (date: { startsAt?: string; timeZone?: string }) => {
    const moved = await scene.setDate({
      eventId: WEDDING,
      actorId: OWNER,
      startTimeKnown: true,
      endsAt: null,
      ...PARTY,
      ...date,
    })
    expect(moved.ok).toBe(true)
  }
  const state = async () => await scene.invites.findChangeState(WEDDING)

  it('seeds the baseline from the content it replaces, and dates the change, on the first edit', async () => {
    scene.clock.advance(HOUR)
    await edit({ venueName: 'Moulin' })

    expect(await state()).toMatchObject({
      mailedDetails: {
        startsAt: '2026-12-13T18:00:00.000Z',
        startsLocal: '2026-12-13T19:00',
        venueName: 'Salle',
        address: '1 rue du Four',
      },
      detailsChangedAt: scene.clock.now(),
    })
  })

  it('writes the baseline and no change for an edit that moves no tracked detail', async () => {
    await edit({ message: 'Venez' })

    expect(await state()).toMatchObject({
      mailedDetails: { startsLocal: '2026-12-13T19:00', venueName: 'Salle' },
      detailsChangedAt: null,
    })
  })

  it('dates every change: the mail waits after the last one', async () => {
    scene.clock.advance(HOUR)
    await edit({ venueName: 'Moulin' })
    scene.clock.advance(HOUR)
    await move({ startsAt: '2026-12-13T19:00:00Z' })

    expect((await state())?.detailsChangedAt).toEqual(scene.clock.now())
  })

  it('keeps the date of the change when a later edit touches only the programme', async () => {
    scene.clock.advance(HOUR)
    await edit({ venueName: 'Moulin' })
    const changedAt = scene.clock.now()
    scene.clock.advance(HOUR)
    await edit({ message: 'Venez' })

    expect((await state())?.detailsChangedAt).toEqual(changedAt)
  })

  it('clears the change when the details are put back before anything was mailed', async () => {
    scene.clock.advance(HOUR)
    await edit({ venueName: 'Moulin' })
    scene.clock.advance(HOUR)
    await edit({ venueName: 'Salle' })

    expect((await state())?.detailsChangedAt).toBeNull()
  })

  it('does not take a zone change that shows the same hour for a change, and takes one that does not', async () => {
    await move({ timeZone: 'Europe/Berlin' })
    expect((await state())?.detailsChangedAt).toBeNull()

    await move({ timeZone: 'Europe/London' })
    expect((await state())?.detailsChangedAt).not.toBeNull()
  })

  it('writes the content and its trace in one call to the store, from the state read there', async () => {
    scene.clock.advance(HOUR)
    await edit({ venueName: 'Moulin' })
    const trace = await state()
    const baseline = {
      startsAt: '2026-12-13T18:00:00.000Z',
      startsLocal: '2026-12-13T19:00',
      venueName: 'Salle',
      address: '1 rue du Four',
    }
    expect(trace?.mailedDetails).toEqual(baseline)
    const save = scene.invites.saveContent.bind(scene.invites)
    const calls: boolean[] = []
    scene.invites.saveContent = async (invite, track) => {
      calls.push(track !== undefined)
      // A sweep settles the round between the save's read of the invitation and its write: the Moulin was mailed.
      await scene.invites.setChangeTracking(WEDDING, {
        mailed: { ...baseline, venueName: 'Moulin' },
        changedAt: null,
      })
      return save(invite, track)
    }
    scene.clock.advance(HOUR)

    await edit({ venueName: 'Salle' })

    // Back to the Salle after the Moulin was mailed: that is a change from what was mailed, dated now.
    expect(calls).toEqual([true])
    expect(await state()).toMatchObject({
      mailedDetails: { venueName: 'Moulin' },
      detailsChangedAt: scene.clock.now(),
    })
  })

  it('starts the count of mails that could not leave over when the day or the hour moves, and only then', async () => {
    await scene.invites.addUnsentGuestMails(WEDDING, 4)
    scene.clock.advance(HOUR)

    await edit({ venueName: 'Moulin' })
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(4)

    await move({ startsAt: '2026-12-13T19:00:00Z' })
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)

    await scene.invites.addUnsentGuestMails(WEDDING, 2)
    await move({ timeZone: 'Asia/Tokyo' })
    expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)
  })

  it('writes no tracking for a save that changes nothing, nor for the first save', async () => {
    expect(await state()).toMatchObject({ mailedDetails: null, detailsChangedAt: null })
    await edit({ title: 'Fête' })

    expect(await state()).toMatchObject({ mailedDetails: null, detailsChangedAt: null })
  })
})
