import { SequentialIdGenerator } from '../../testing/sequentialIdGenerator'
import { anEvent } from '../../testing/builders'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  MODERATOR,
  OWNER,
  PARTY,
  WEDDING,
  guestInviteScene,
  type GuestInviteScene,
} from '../../testing/guestInviteScene'
import { makeEnableGuestInvite } from './enableGuestInvite'

describe('enableGuestInvite and disableGuestInvite (spec 29)', () => {
  let scene: GuestInviteScene

  beforeEach(async () => {
    scene = await guestInviteScene()
  })

  const lines = async () =>
    (await scene.audit.list({ limit: 10 })).items.map((l) => l.action).reverse()

  it('switches the link on once the invitation has a date', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })

    const enabled = await scene.enable({ eventId: WEDDING, actorId: OWNER })

    expect(enabled.ok && enabled.value.invite?.enabled).toBe(true)
    expect((await scene.invites.findByEvent(WEDDING))?.enabled).toBe(true)
    expect(await lines()).toEqual(['event.guestInviteSaved', 'event.guestInviteEnabled'])
  })

  /** The wedding with no date yet. */
  const undated = (): void => {
    scene.events.seed(
      anEvent({ id: WEDDING, ownerId: OWNER, slug: 'camille-et-sacha', joinCode: 'H7K2QM' }),
    )
  }

  it('writes nothing when no token can be made for the new row', async () => {
    const enable = makeEnableGuestInvite({
      ...scene,
      ids: Object.assign(new SequentialIdGenerator(), { bytes: () => new Uint8Array(1) }),
    })

    const enabled = await enable({ eventId: WEDDING, actorId: OWNER })

    expect(enabled.ok).toBe(false)
    expect(await scene.invites.findByEvent(WEDDING)).toBeNull()
  })

  it('switches on straight from the date of the event, creating the row (spec 54)', async () => {
    const enabled = await scene.enable({ eventId: WEDDING, actorId: OWNER })

    expect(enabled.ok && enabled.value.invite?.enabled).toBe(true)
    const stored = await scene.invites.findByEvent(WEDDING)
    expect(stored?.enabled).toBe(true)
    expect(stored?.content.startsAt?.toISOString()).toBe('2026-12-13T18:00:00.000Z')
    expect(await lines()).toEqual(['event.guestInviteEnabled'])
  })

  it('refuses to switch on an invitation with no date, and writes nothing', async () => {
    undated()
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête' })

    const enabled = await scene.enable({ eventId: WEDDING, actorId: OWNER })

    expect(!enabled.ok && enabled.error.code).toBe('guestInvite.needsDate')
    expect((await scene.invites.findByEvent(WEDDING))?.enabled).toBe(false)
  })

  it('refuses to switch on before anything was saved, and creates no row', async () => {
    undated()
    const enabled = await scene.enable({ eventId: WEDDING, actorId: OWNER })

    expect(!enabled.ok && enabled.error.code).toBe('guestInvite.needsDate')
    expect(await scene.invites.findByEvent(WEDDING)).toBeNull()
    expect(await lines()).toEqual([])
  })

  it('treats a second tap as no act: no write, no audit line', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })
    await scene.enable({ eventId: WEDDING, actorId: OWNER })

    const again = await scene.enable({ eventId: WEDDING, actorId: OWNER })

    expect(again.ok && again.value.invite?.enabled).toBe(true)
    expect(await lines()).toEqual(['event.guestInviteSaved', 'event.guestInviteEnabled'])
  })

  it('switches off and keeps the text and the token, so the same link comes back', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    const token = (await scene.invites.findByEvent(WEDDING))?.token.value

    const disabled = await scene.disable({ eventId: WEDDING, actorId: OWNER })
    const back = await scene.enable({ eventId: WEDDING, actorId: OWNER })

    expect(disabled.ok && disabled.value.invite?.enabled).toBe(false)
    expect(disabled.ok && disabled.value.invite?.content.title).toBe('Fête')
    expect(back.ok && back.value.invite?.token.value).toBe(token)
    expect(await lines()).toEqual([
      'event.guestInviteSaved',
      'event.guestInviteEnabled',
      'event.guestInviteDisabled',
      'event.guestInviteEnabled',
    ])
  })

  it('treats switching off what is already off as no act', async () => {
    await scene.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })

    const disabled = await scene.disable({ eventId: WEDDING, actorId: OWNER })

    expect(disabled.ok && disabled.value.invite?.enabled).toBe(false)
    expect(await lines()).toEqual(['event.guestInviteSaved'])
  })

  it('answers guestInvite.notFound when there is nothing to switch off', async () => {
    const disabled = await scene.disable({ eventId: WEDDING, actorId: OWNER })

    expect(!disabled.ok && disabled.error.code).toBe('guestInvite.notFound')
  })

  it('is the owner’s: a moderator is refused both ways', async () => {
    const on = await scene.enable({ eventId: WEDDING, actorId: MODERATOR })
    const off = await scene.disable({ eventId: WEDDING, actorId: MODERATOR })

    expect(!on.ok && on.error.code).toBe('auth.forbidden')
    expect(!off.ok && off.error.code).toBe('auth.forbidden')
  })
})
