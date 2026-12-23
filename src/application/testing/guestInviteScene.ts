import { NO_EVENING_DATE } from '../../domain/events/eveningDate'
import { makeSetEventDate } from '../usecases/events/setEventDate'
import { RecordingEventBus } from './recordingEventBus'
import { asEventId, asUserId } from '../../domain/shared/ids'
import { makeDisableGuestInvite } from '../usecases/guestInvites/disableGuestInvite'
import { makeEnableGuestInvite } from '../usecases/guestInvites/enableGuestInvite'
import { makeGetGuestInvite } from '../usecases/guestInvites/getGuestInvite'
import { makeRotateGuestInviteToken } from '../usecases/guestInvites/rotateGuestInviteToken'
import { makeSaveGuestInvite } from '../usecases/guestInvites/saveGuestInvite'
import { makeGuestMailGateReader } from '../usecases/guestMail/guestMailGateReader'
import { makeGetEventMenu, makeSaveEventMenu } from '../usecases/events/eventMenu'
import { makeViewGuestInvite } from '../usecases/guestInvites/viewGuestInvite'
import { AT, aClient, anEvent } from './builders'
import { FakeAuditLog } from './fakeAuditLog'
import { FakeClientRepository } from './fakeClientRepository'
import { FakeClock } from './fakeClock'
import { FakeEventMenuRepository } from './fakeEventMenuRepository'
import { FakeEventRepository } from './fakeEventRepository'
import { FakeGuestInviteRepository } from './fakeGuestInviteRepository'
import { FakeGuestRsvpRepository } from './fakeGuestRsvpRepository'
import { FakeMembershipRepository } from './fakeMembershipRepository'
import { SequentialIdGenerator } from './sequentialIdGenerator'

/**
 * Events and the guest invitation use cases wired over fakes, for the tests that read like a
 * host's weeks before the party (spec 29): a live wedding with an owner and a moderator, a draft,
 * a closed event, an archived one, an event of a frozen client, and a stranger's gala.
 */

export const WEDDING = asEventId('evt-wedding')
export const DRAFT = asEventId('evt-draft')
export const CLOSED = asEventId('evt-closed')
export const ARCHIVED = asEventId('evt-archived')
export const FROZEN = asEventId('evt-frozen')
export const GALA = asEventId('evt-gala')
export const OWNER = asUserId('user-host')
export const MODERATOR = asUserId('user-mod')
export const STRANGER = asUserId('user-stranger')

/** The date of every evening of the scene (spec 54): a save that repeats it is taken as an echo. */
export const PARTY = { startsAt: '2026-12-13T18:00:00Z', timeZone: 'Europe/Paris' } as const

export interface GuestInviteScene {
  readonly events: FakeEventRepository
  readonly invites: FakeGuestInviteRepository
  readonly memberships: FakeMembershipRepository
  readonly audit: FakeAuditLog
  readonly menus: FakeEventMenuRepository
  readonly clock: FakeClock
  readonly get: ReturnType<typeof makeGetGuestInvite>
  readonly save: ReturnType<typeof makeSaveGuestInvite>
  readonly enable: ReturnType<typeof makeEnableGuestInvite>
  readonly disable: ReturnType<typeof makeDisableGuestInvite>
  readonly rotate: ReturnType<typeof makeRotateGuestInviteToken>
  readonly getMenu: ReturnType<typeof makeGetEventMenu>
  readonly saveMenu: ReturnType<typeof makeSaveEventMenu>
  readonly view: ReturnType<typeof makeViewGuestInvite>
  readonly setDate: ReturnType<typeof makeSetEventDate>
  /**
   * The wedding's date changes, through its own save; `startsAt: null` takes it from the invitation
   * whatever its switch says, as a row that lost its date would read.
   */
  readonly move: (date: { startsAt?: string | null; timeZone?: string }) => Promise<void>
}

export const guestInviteScene = async (): Promise<GuestInviteScene> => {
  const clients = new FakeClientRepository().seed(aClient({ id: 'client-frozen', suspendedAt: AT }))
  const invites = new FakeGuestInviteRepository()
  const events = new FakeEventRepository({ clients, invites })
  const menus = new FakeEventMenuRepository().withEvents(
    WEDDING,
    DRAFT,
    CLOSED,
    ARCHIVED,
    FROZEN,
    GALA,
  )
  const memberships = new FakeMembershipRepository()
  const audit = new FakeAuditLog().withAccounts(OWNER, MODERATOR, STRANGER)
  const clock = new FakeClock(AT)
  const ids = new SequentialIdGenerator()
  const dated = {
    startsAt: new Date(PARTY.startsAt),
    startTimeKnown: true,
    timeZone: PARTY.timeZone,
  }

  events.seed(
    anEvent({
      ...dated,
      id: WEDDING,
      ownerId: OWNER,
      slug: 'camille-et-sacha',
      joinCode: 'H7K2QM',
    }),
    anEvent({
      ...dated,
      id: DRAFT,
      ownerId: OWNER,
      slug: 'brouillon',
      joinCode: 'B4N9PT',
      status: 'draft',
    }),
    anEvent({
      ...dated,
      id: CLOSED,
      ownerId: OWNER,
      slug: 'termine',
      joinCode: 'C5M8QR',
      status: 'closed',
    }),
    anEvent({
      ...dated,
      id: ARCHIVED,
      ownerId: OWNER,
      slug: 'archive',
      joinCode: 'D6P7RS',
      status: 'archived',
    }),
    anEvent({
      ...dated,
      id: FROZEN,
      ownerId: OWNER,
      slug: 'gele',
      joinCode: 'E7Q6ST',
      clientId: 'client-frozen',
    }),
    anEvent({ ...dated, id: GALA, ownerId: STRANGER, slug: 'gala-annuel', joinCode: 'Z3N9PT' }),
  )
  for (const eventId of [WEDDING, DRAFT, CLOSED, ARCHIVED, FROZEN]) {
    await memberships.grant({ eventId, userId: OWNER, role: 'owner', grantedAt: AT })
  }
  await memberships.grant({ eventId: WEDDING, userId: MODERATOR, role: 'moderator', grantedAt: AT })
  await memberships.grant({ eventId: GALA, userId: STRANGER, role: 'owner', grantedAt: AT })

  const setDate = makeSetEventDate({
    events,
    memberships,
    invites,
    audit,
    bus: new RecordingEventBus(),
    clock,
  })

  return {
    events,
    invites,
    memberships,
    audit,
    menus,
    clock,
    get: makeGetGuestInvite({ events, memberships, invites }),
    save: makeSaveGuestInvite({ events, memberships, invites, audit, ids, clock }),
    enable: makeEnableGuestInvite({ events, memberships, invites, audit, ids, clock }),
    disable: makeDisableGuestInvite({ events, memberships, invites, audit, clock }),
    rotate: makeRotateGuestInviteToken({ events, memberships, invites, audit, ids, clock }),
    getMenu: makeGetEventMenu({ events, memberships, menus }),
    saveMenu: makeSaveEventMenu({ events, memberships, menus, audit, clock }),
    setDate,
    move: async (date) => {
      if (date.startsAt === null) {
        invites.applyEventDate(WEDDING, NO_EVENING_DATE)
        return
      }
      const held = await events.findById(WEDDING)
      const moved = await setDate({
        eventId: WEDDING,
        actorId: OWNER,
        startsAt: date.startsAt ?? held?.startsAt?.toISOString() ?? PARTY.startsAt,
        startTimeKnown: true,
        timeZone: date.timeZone ?? held?.timeZone ?? PARTY.timeZone,
        endsAt: null,
      })
      if (!moved.ok) throw new Error(`not moved: ${moved.error.code}`)
    },
    view: makeViewGuestInvite({
      menus,
      events,
      invites,
      rsvps: new FakeGuestRsvpRepository(),
      clock,
      gateReader: makeGuestMailGateReader({ events, invites, clients }),
    }),
  }
}
