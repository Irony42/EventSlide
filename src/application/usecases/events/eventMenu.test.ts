import { beforeEach, describe, expect, it } from 'vitest'
import {
  ARCHIVED,
  CLOSED,
  DRAFT,
  FROZEN,
  GALA,
  MODERATOR,
  OWNER,
  STRANGER,
  WEDDING,
  guestInviteScene,
  type GuestInviteScene,
} from '../../testing/guestInviteScene'
import { asUserId } from '../../../domain/shared/ids'
import { makeSaveEventMenu } from './eventMenu'

const MENU = {
  courses: [
    { label: 'Entrée', dishes: ['Velouté de potiron'] },
    { label: 'Plat', dishes: ['Bœuf bourguignon', 'Risotto aux cèpes'] },
  ],
  showOnInvite: true,
}

const failure = <T>(result: { ok: boolean; value?: T; error?: { code: string } }) =>
  result.ok ? null : result.error?.code

describe('getEventMenu and saveEventMenu (spec 52)', () => {
  let scene: GuestInviteScene

  beforeEach(async () => {
    scene = await guestInviteScene()
  })

  const lines = async () => (await scene.audit.list({ limit: 10 })).items

  it('reads the empty, shown menu of an event that has none, and creates nothing', async () => {
    const read = await scene.getMenu({ eventId: WEDDING, actorId: OWNER })

    expect(read).toEqual({ ok: true, value: { courses: [], showOnInvite: true } })
    expect(await scene.menus.find(WEDDING)).toBeNull()
  })

  it('saves the whole menu and reads it back', async () => {
    const saved = await scene.saveMenu({ eventId: WEDDING, actorId: OWNER, menu: MENU })

    expect(saved).toEqual({ ok: true, value: MENU })
    expect(await scene.getMenu({ eventId: WEDDING, actorId: OWNER })).toEqual({
      ok: true,
      value: MENU,
    })
  })

  it('audits one line, `event.menuSaved`, with no word of the menu', async () => {
    await scene.saveMenu({ eventId: WEDDING, actorId: OWNER, menu: MENU })

    const written = await lines()
    expect(written).toHaveLength(1)
    expect(written[0]).toMatchObject({
      action: 'event.menuSaved',
      actor: { kind: 'member', userId: OWNER },
      subject: { type: 'event', id: WEDDING },
      details: {},
    })
    expect(JSON.stringify(written)).not.toContain('Bœuf')
  })

  it('writes and audits nothing for a save that changes nothing', async () => {
    await scene.saveMenu({ eventId: WEDDING, actorId: OWNER, menu: MENU })
    await scene.saveMenu({ eventId: WEDDING, actorId: OWNER, menu: MENU })
    // Padding the same text is no change either: the menu is compared as the domain cleaned it.
    await scene.saveMenu({
      eventId: WEDDING,
      actorId: OWNER,
      menu: {
        ...MENU,
        courses: [{ label: ' Entrée ', dishes: [' Velouté de potiron '] }, MENU.courses[1]],
      },
    })

    expect(await lines()).toHaveLength(1)
  })

  it('writes and audits nothing when the empty menu is saved over no menu', async () => {
    const saved = await scene.saveMenu({
      eventId: WEDDING,
      actorId: OWNER,
      menu: { courses: [], showOnInvite: false },
    })

    expect(saved).toEqual({ ok: true, value: { courses: [], showOnInvite: true } })
    expect(await lines()).toHaveLength(0)
  })

  it('audits a change of the switch alone', async () => {
    await scene.saveMenu({ eventId: WEDDING, actorId: OWNER, menu: MENU })
    await scene.saveMenu({
      eventId: WEDDING,
      actorId: OWNER,
      menu: { ...MENU, showOnInvite: false },
    })

    expect(await lines()).toHaveLength(2)
    expect((await scene.menus.find(WEDDING))?.showOnInvite).toBe(false)
  })

  it('removes the menu when saved with no course, and audits that change', async () => {
    await scene.saveMenu({ eventId: WEDDING, actorId: OWNER, menu: MENU })
    const emptied = await scene.saveMenu({
      eventId: WEDDING,
      actorId: OWNER,
      menu: { courses: [], showOnInvite: true },
    })

    expect(emptied.ok && emptied.value.courses).toEqual([])
    expect(await scene.menus.find(WEDDING)).toBeNull()
    expect(await lines()).toHaveLength(2)
  })

  it('refuses a menu the domain refuses, with its code, and writes and audits nothing', async () => {
    const refused = await scene.saveMenu({
      eventId: WEDDING,
      actorId: OWNER,
      menu: { courses: [{ label: 'x'.repeat(31), dishes: ['a'] }] },
    })

    expect(failure(refused)).toBe('eventMenu.courseLabelInvalid')
    expect(await scene.menus.find(WEDDING)).toBeNull()
    expect(await lines()).toHaveLength(0)
  })

  it('is the owner’s and a co-organiser’s: a moderator is forbidden, on both the read and the write', async () => {
    const read = await scene.getMenu({ eventId: WEDDING, actorId: MODERATOR })
    const write = await scene.saveMenu({ eventId: WEDDING, actorId: MODERATOR, menu: MENU })

    expect(failure(read)).toBe('auth.forbidden')
    expect(failure(write)).toBe('auth.forbidden')
    expect(await scene.menus.find(WEDDING)).toBeNull()
  })

  it('tells a stranger the event is not there, as for an event that does not exist', async () => {
    expect(failure(await scene.getMenu({ eventId: WEDDING, actorId: STRANGER }))).toBe(
      'event.notFound',
    )
    expect(failure(await scene.saveMenu({ eventId: WEDDING, actorId: STRANGER, menu: MENU }))).toBe(
      'event.notFound',
    )
    expect(failure(await scene.getMenu({ eventId: GALA, actorId: OWNER }))).toBe('event.notFound')
    expect(
      failure(await scene.getMenu({ eventId: 'evt-ghost' as typeof WEDDING, actorId: OWNER })),
    ).toBe('event.notFound')
    expect(
      failure(await scene.getMenu({ eventId: WEDDING, actorId: asUserId('user-nobody') })),
    ).toBe('event.notFound')
  })

  it('asks the role before the state: a stranger is not told the event is archived', async () => {
    const refused = await scene.saveMenu({ eventId: ARCHIVED, actorId: STRANGER, menu: MENU })

    expect(failure(refused)).toBe('event.notFound')
  })

  it('reads and still edits a closed event, but writes nothing on an archived one', async () => {
    expect((await scene.saveMenu({ eventId: CLOSED, actorId: OWNER, menu: MENU })).ok).toBe(true)
    expect((await scene.getMenu({ eventId: ARCHIVED, actorId: OWNER })).ok).toBe(true)
    expect(failure(await scene.saveMenu({ eventId: ARCHIVED, actorId: OWNER, menu: MENU }))).toBe(
      'event.immutable',
    )
    expect(await scene.menus.find(ARCHIVED)).toBeNull()
  })

  it('freezes a suspended client’s host: neither read nor write', async () => {
    expect(failure(await scene.getMenu({ eventId: FROZEN, actorId: OWNER }))).toBe(
      'client.suspended',
    )
    expect(failure(await scene.saveMenu({ eventId: FROZEN, actorId: OWNER, menu: MENU }))).toBe(
      'client.suspended',
    )
    expect(await scene.menus.find(FROZEN)).toBeNull()
  })

  it('keeps one event’s menu apart from another’s', async () => {
    await scene.saveMenu({ eventId: WEDDING, actorId: OWNER, menu: MENU })

    expect(await scene.getMenu({ eventId: DRAFT, actorId: OWNER })).toEqual({
      ok: true,
      value: { courses: [], showOnInvite: true },
    })
  })

  it('writes nothing when the audit line cannot be made (a clock with no instant)', async () => {
    const save = makeSaveEventMenu({
      events: scene.events,
      memberships: scene.memberships,
      menus: scene.menus,
      audit: scene.audit,
      clock: { now: () => new Date(Number.NaN) },
    })

    const refused = await save({ eventId: WEDDING, actorId: OWNER, menu: MENU })

    expect(failure(refused)).toBe('audit.atInvalid')
    expect(await scene.menus.find(WEDDING)).toBeNull()
  })
})
