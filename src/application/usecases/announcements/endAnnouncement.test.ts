import { beforeEach, describe, expect, it } from 'vitest'
import { asAnnouncementId } from '../../../domain/shared/ids'
import { AT, anAnnouncement } from '../../testing/builders'
import { FakeAnnouncementRepository } from '../../testing/fakeAnnouncementRepository'
import { makeEndAnnouncement } from './endAnnouncement'
import {
  announcementScene,
  CLOSED,
  DRAFT,
  GALA,
  MODERATOR,
  OWNER,
  STRANGER,
  WEDDING,
  type AnnouncementScene,
} from '../../testing/announcementScene'

const SECOND = 1000
const at = (seconds: number): Date => new Date(AT.getTime() + seconds * SECOND)

describe('endAnnouncement (spec 40): "Couper l’annonce"', () => {
  let s: AnnouncementScene

  beforeEach(async () => {
    s = await announcementScene()
  })

  const end = (id: string, actorId = MODERATOR, eventId = WEDDING) =>
    s.end({ eventId, actorId, announcementId: asAnnouncementId(id) })

  const stored = async (id: string) => s.announcements.findById(WEDDING, asAnnouncementId(id))

  it('ends a card on screen now, as a moderator: over at once, moment and duration untouched', async () => {
    s.announcements.seed(
      anAnnouncement({ id: 'card', eventId: 'evt-wedding', at: at(-5), durationSeconds: 60 }),
    )

    const result = await end('card')

    expect(result.ok && result.value.state).toBe('over')
    const card = await stored('card')
    expect(card?.endedAt).toEqual(AT)
    expect(card?.at).toEqual(at(-5))
    expect(card?.durationSeconds).toBe(60)
    expect(s.bus.published).toEqual([{ type: 'announcement.changed', eventId: WEDDING }])
  })

  it('ends a card during its countdown, before it appears', async () => {
    s.announcements.seed(
      anAnnouncement({ id: 'card', eventId: 'evt-wedding', at: at(120), countdownSeconds: 300 }),
    )

    const result = await end('card')

    expect(result.ok && result.value.state).toBe('over')
    expect((await stored('card'))?.phaseAt(at(121)).phase).toBe('over')
  })

  it('refuses one that has not begun counting, and one that is over, naming notShowing', async () => {
    s.announcements.seed(
      anAnnouncement({ id: 'later', eventId: 'evt-wedding', at: at(3600), countdownSeconds: 300 }),
      anAnnouncement({ id: 'done', eventId: 'evt-wedding', at: at(-600) }),
    )

    const later = await end('later')
    const done = await end('done')

    expect(!later.ok && later.error.code).toBe('announcement.notShowing')
    expect(!done.ok && done.error.code).toBe('announcement.notShowing')
    expect((await stored('later'))?.endedAt).toBeNull()
    expect(s.bus.published).toEqual([])
  })

  it('lets the next card of the same kind launch right after the cut', async () => {
    s.announcements.seed(
      anAnnouncement({ id: 'on-screen', eventId: 'evt-wedding', at: at(-5) }),
      anAnnouncement({ id: 'next', eventId: 'evt-wedding', at: at(3600) }),
    )
    expect(
      (
        await s.launch({
          eventId: WEDDING,
          actorId: OWNER,
          announcementId: asAnnouncementId('next'),
        })
      ).ok,
    ).toBe(false)

    await end('on-screen')
    const launched = await s.launch({
      eventId: WEDDING,
      actorId: OWNER,
      announcementId: asAnnouncementId('next'),
    })

    expect(launched.ok && launched.value.state).toBe('showing')
  })

  it('is relaunched by "Lancer maintenant" for its original duration, the cut cleared', async () => {
    s.announcements.seed(
      anAnnouncement({ id: 'card', eventId: 'evt-wedding', at: at(-5), durationSeconds: 60 }),
    )
    await end('card')
    s.clock.advance(120 * SECOND)

    const relaunched = await s.launch({
      eventId: WEDDING,
      actorId: MODERATOR,
      announcementId: asAnnouncementId('card'),
    })

    expect(relaunched.ok && relaunched.value.state).toBe('showing')
    const card = await stored('card')
    expect(card?.endedAt).toBeNull()
    expect(card?.durationSeconds).toBe(60)
    expect(card?.phaseAt(new Date(s.clock.now().getTime() + 59 * SECOND)).phase).toBe('showing')
  })

  it('answers announcement.notFound for an unknown identifier and another event identifier', async () => {
    s.announcements.seed(anAnnouncement({ id: 'a-gala', eventId: 'evt-gala', at: at(-5) }))

    const unknown = await end('nope')
    const foreign = await end('a-gala')

    expect(!unknown.ok && unknown.error.code).toBe('announcement.notFound')
    expect(!foreign.ok && foreign.error.code).toBe('announcement.notFound')
    expect((await s.announcements.findById(GALA, asAnnouncementId('a-gala')))?.endedAt).toBeNull()
  })

  it('answers announcement.notFound when another moderator deleted it between the read and the write', async () => {
    const racing = new (class extends FakeAnnouncementRepository {
      override async trySave(): ReturnType<FakeAnnouncementRepository['trySave']> {
        return 'notFound'
      }
    })().seed(anAnnouncement({ id: 'card', eventId: 'evt-wedding', at: at(-5) }))
    const endRacing = makeEndAnnouncement({
      events: s.events,
      announcements: racing,
      memberships: s.memberships,
      bus: s.bus,
      clock: s.clock,
    })

    const result = await endRacing({
      eventId: WEDDING,
      actorId: MODERATOR,
      announcementId: asAnnouncementId('card'),
    })

    expect(!result.ok && result.error.code).toBe('announcement.notFound')
    expect(s.bus.published).toEqual([])
  })

  it('refuses a stranger, a closed event, and a draft that has nothing on screen', async () => {
    s.announcements.seed(anAnnouncement({ id: 'old', eventId: 'evt-closed', at: at(-5) }))

    const stranger = await end('old', STRANGER)
    const closed = await end('old', OWNER, CLOSED)
    const draft = await end('old', OWNER, DRAFT)

    expect(!stranger.ok && stranger.error.code).toBe('event.notFound')
    expect(!closed.ok && closed.error.code).toBe('announcement.eventNotOpen')
    expect(!draft.ok && draft.error.code).toBe('announcement.notFound')
  })
})
