import { beforeEach, describe, expect, it } from 'vitest'
import { asEventId } from '../../../domain/shared/ids'
import {
  ARCHIVED,
  FROZEN,
  guestInviteScene,
  MODERATOR,
  OWNER,
  PARTY,
  WEDDING,
  type GuestInviteScene,
} from '../../testing/guestInviteScene'
import { makeSetEventDate, type SetEventDateInput } from './setEventDate'
import { RecordingEventBus } from '../../testing/recordingEventBus'

describe('setEventDate (spec 54)', () => {
  let scene: GuestInviteScene
  let bus: RecordingEventBus
  let setDate: ReturnType<typeof makeSetEventDate>

  beforeEach(async () => {
    scene = await guestInviteScene()
    bus = new RecordingEventBus()
    setDate = makeSetEventDate({ ...scene, bus })
  })

  const input = (over: Partial<SetEventDateInput> = {}): SetEventDateInput => ({
    eventId: WEDDING,
    actorId: OWNER,
    startsAt: '2027-06-12T18:00:00+02:00',
    startTimeKnown: true,
    timeZone: 'Europe/Paris',
    endsAt: null,
    ...over,
  })
  const code = async (over: Partial<SetEventDateInput>): Promise<string | null> => {
    const saved = await setDate(input(over))
    return saved.ok ? null : saved.error.code
  }
  const audited = async () =>
    (await scene.audit.list({ limit: 10 })).items.map((line) => line.action)
  const stored = async () => await scene.events.findById(WEDDING)

  it('answers event.notFound for an event nobody has', async () => {
    expect(await code({ eventId: asEventId('evt-nobody') })).toBe('event.notFound')
  })

  it('writes nothing when the audit line cannot be written', async () => {
    const broken = makeSetEventDate({
      ...scene,
      bus,
      clock: { now: () => new Date(Number.NaN) },
    })

    const saved = await broken(input())

    expect(saved.ok).toBe(false)
    expect((await stored())?.startsAt).toEqual(new Date(PARTY.startsAt))
    expect(await audited()).toEqual([])
  })

  it('saves the date, stamps when, audits it without content and tells the screens', async () => {
    const saved = await setDate(input())

    expect(saved.ok && saved.value.startsAt).toEqual(new Date('2027-06-12T16:00:00Z'))
    expect((await stored())?.startsAt).toEqual(new Date('2027-06-12T16:00:00Z'))
    expect((await stored())?.dateSavedAt).toEqual(scene.clock.now())
    expect(await audited()).toEqual(['event.dateSaved'])
    expect(bus.published).toEqual([{ type: 'event.settingsChanged', eventId: WEDDING }])
  })

  it('writes, audits and announces nothing when nothing changes', async () => {
    await setDate(input())
    scene.clock.advance(60_000)
    const before = (await stored())?.dateSavedAt

    await setDate(input())

    expect((await stored())?.dateSavedAt).toEqual(before)
    expect(await audited()).toHaveLength(1)
    expect(bus.published).toHaveLength(1)
  })

  it('leaves a trace for the change mail when the day or hour of an invitation moves', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête' })
    scene.clock.advance(60_000)

    await setDate(input())

    expect(await scene.invites.findChangeState(WEDDING)).toMatchObject({
      detailsChangedAt: scene.clock.now(),
    })
  })

  it('tells nobody when only the hour is removed', async () => {
    await setDate(input())
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête' })

    await setDate(input({ startTimeKnown: false }))

    expect((await scene.invites.findChangeState(WEDDING))?.detailsChangedAt).toBeNull()
    expect((await stored())?.startTimeKnown).toBe(false)
  })

  it('cannot take the date from an invitation that is switched on', async () => {
    await scene.enable({ eventId: WEDDING, actorId: OWNER })

    expect(await code({ startsAt: null })).toBe('guestInvite.needsDate')
    expect((await stored())?.startsAt).not.toBeNull()

    await scene.disable({ eventId: WEDDING, actorId: OWNER })
    expect(await code({ startsAt: null })).toBeNull()
  })

  it('refuses a date the domain refuses, an archived event, a frozen client and a moderator', async () => {
    expect(await code({ startsAt: 'demain' })).toBe('guestInvite.startsAtInvalid')
    expect(await code({ eventId: ARCHIVED })).toBe('event.immutable')
    expect(await code({ eventId: FROZEN })).toBe('client.suspended')
    expect(await code({ actorId: MODERATOR })).toBe('auth.forbidden')
    expect(await audited()).toEqual([])
    expect(bus.published).toEqual([])
  })
})
