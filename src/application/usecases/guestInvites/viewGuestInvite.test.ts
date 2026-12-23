import { beforeEach, describe, expect, it } from 'vitest'
import { FakeEventMenuRepository } from '../../testing/fakeEventMenuRepository'
import { Event } from '../../../domain/events/event'
import { ContentHash } from '../../../domain/photos/contentHash'
import { DEFAULT_EVENT_THEME } from '../../../domain/events/eventTheme'
import { JoinCode } from '../../../domain/shared/joinCode'
import { DEFAULT_RSVP_SETTINGS } from '../../../domain/guestRsvps/rsvpSettings'
import { FakeGuestRsvpRepository } from '../../testing/fakeGuestRsvpRepository'
import { aGuestInvite, anEvent } from '../../testing/builders'
import { makeViewGuestInvite } from './viewGuestInvite'
import {
  CLOSED,
  DRAFT,
  FROZEN,
  WEDDING,
  guestInviteScene,
  type GuestInviteScene,
} from '../../testing/guestInviteScene'

describe('viewGuestInvite (spec 29)', () => {
  let scene: GuestInviteScene

  const publish = (
    eventId: typeof WEDDING,
    extra: Parameters<typeof aGuestInvite>[0] = {},
  ): void => {
    scene.invites.seed(
      aGuestInvite({
        eventId,
        tokenByte: 7,
        enabled: true,
        title: 'Léa fête ses 40 ans',
        startsAt: '2026-12-13T18:00:00Z',
        endsAt: '2026-12-14T02:00:00Z',
        timeZone: 'Europe/Paris',
        venueName: 'Salle des fêtes',
        address: '1 rue de la Gare',
        message: 'Venez comme vous êtes.',
        language: 'it',
        ...extra,
      }),
    )
  }
  const tokenOfSeven = '7777777777777777'
  const view = (token: unknown = tokenOfSeven) => scene.view({ token })

  beforeEach(async () => {
    scene = await guestInviteScene()
  })

  it('shows an upcoming party its details and no join code', async () => {
    publish(DRAFT)

    const seen = await view()

    expect(seen.ok && seen.value).toMatchObject({
      state: 'upcoming',
      title: 'Léa fête ses 40 ans',
      venueName: 'Salle des fêtes',
      address: '1 rue de la Gare',
      message: 'Venez comme vous êtes.',
      language: 'it',
      hasLogo: false,
    })
    expect(seen.ok && seen.value.schedule).toEqual({
      startsAt: new Date('2026-12-13T18:00:00Z'),
      startTimeKnown: true,
      endsAt: new Date('2026-12-14T02:00:00Z'),
      timeZone: 'Europe/Paris',
    })
    expect(seen.ok && 'joinCode' in seen.value).toBe(false)
  })

  it('tells the page whether the invitation offers mails to guests: on by default, off when the host switched it off', async () => {
    publish(WEDDING)

    const before = await view()
    await scene.invites.setGuestMails(WEDDING, false)
    const after = await view()

    expect(before.ok && before.value.rsvp.mailOffered).toBe(true)
    expect(after.ok && after.value.rsvp.mailOffered).toBe(false)
  })

  describe('mailOffered follows the send gate', () => {
    const open = {
      invitationSwitchOn: true,
      invitationCancelled: false,
      eventTakenDown: false,
      clientSuspended: false,
      clientClosing: false,
    }
    const offered = async (facts: typeof open | null): Promise<boolean | undefined> => {
      publish(WEDDING)
      const run = makeViewGuestInvite({
        menus: new FakeEventMenuRepository(),
        events: scene.events,
        invites: scene.invites,
        rsvps: new FakeGuestRsvpRepository(),
        clock: scene.clock,
        gateReader: async () => facts,
      })
      const seen = await run({ token: tokenOfSeven })
      return seen.ok ? seen.value.rsvp.mailOffered : undefined
    }

    it('is on when every fact of the gate is open', async () => {
      expect(await offered(open)).toBe(true)
    })

    it.each([
      ['the invitation switch is off', { ...open, invitationSwitchOn: false }],
      ['the invitation is cancelled', { ...open, invitationCancelled: true }],
      ['the event is taken down', { ...open, eventTakenDown: true }],
      ['the client is suspended', { ...open, clientSuspended: true }],
      ['the client is closing', { ...open, clientClosing: true }],
      ['the gate reads nothing', null],
    ])('is off when %s', async (_label, facts) => {
      expect(await offered(facts)).toBe(false)
    })
  })

  it('hands the current join code over only while the evening is on', async () => {
    publish(WEDDING)

    const seen = await view()

    expect(seen.ok && seen.value.state).toBe('joinable')
    expect(seen.ok && seen.value.joinCode).toBe('H7K2QM')
  })

  it('follows a rotation of the join code the next time the page is read', async () => {
    publish(WEDDING)
    const event = await scene.events.findById(WEDDING)
    const code = JoinCode.create('Z9Z9Z9')
    if (event === null || !code.ok) throw new Error('setup')
    const rotated = event.rotateJoinCode(code.value)
    if (!rotated.ok) throw new Error('rotate')
    await scene.events.save(rotated.value)

    const seen = await view()

    expect(seen.ok && seen.value.joinCode).toBe('Z9Z9Z9')
  })

  it('serves a closed event’s title, date and place, and neither the address nor the word', async () => {
    publish(CLOSED)

    const seen = await view()

    expect(seen.ok && seen.value.state).toBe('over')
    expect(seen.ok && seen.value.title).toBe('Léa fête ses 40 ans')
    expect(seen.ok && seen.value.venueName).toBe('Salle des fêtes')
    expect(seen.ok && 'address' in seen.value).toBe(false)
    expect(seen.ok && 'message' in seen.value).toBe(false)
    expect(seen.ok && 'joinCode' in seen.value).toBe(false)
    expect(JSON.stringify(seen)).not.toContain('rue de la Gare')
    expect(JSON.stringify(seen)).not.toContain('comme vous êtes')
  })

  it('serves a cancelled party like a finished one: date and place, the state saying so, no address, no word, no join code', async () => {
    publish(WEDDING)
    await scene.invites.cancel(WEDDING, scene.clock.now())

    const seen = await view()

    expect(seen.ok && seen.value.state).toBe('cancelled')
    expect(seen.ok && seen.value.venueName).toBe('Salle des fêtes')
    expect(seen.ok && 'address' in seen.value).toBe(false)
    expect(seen.ok && 'message' in seen.value).toBe(false)
    expect(seen.ok && 'joinCode' in seen.value).toBe(false)
    expect(JSON.stringify(seen)).not.toContain('rue de la Gare')
  })

  describe('the menu (spec 52)', () => {
    const MENU = {
      courses: [
        { label: 'Entrée', dishes: ['Velouté de potiron'] },
        { label: 'Plat', dishes: ['Bœuf bourguignon', 'Risotto aux cèpes'] },
      ],
      showOnInvite: true,
    }

    it('serves the courses, and not the switch, while the party is ahead', async () => {
      publish(WEDDING)
      await scene.menus.save(WEDDING, MENU, scene.clock.now())

      const seen = await view()

      expect(seen.ok && seen.value.menu).toEqual(MENU.courses)
      expect(JSON.stringify(seen)).not.toContain('showOnInvite')
    })

    it('serves it with the join code while the evening is on, and while it is upcoming', async () => {
      publish(WEDDING)
      publish(DRAFT)
      await scene.menus.save(WEDDING, MENU, scene.clock.now())
      await scene.menus.save(DRAFT, MENU, scene.clock.now())

      const joinable = await view()
      expect(joinable.ok && joinable.value.joinCode).toBe('H7K2QM')
      expect(joinable.ok && joinable.value.menu).toEqual(MENU.courses)
    })

    it('says nothing of it when the host has none', async () => {
      publish(WEDDING)

      const seen = await view()

      expect(seen.ok && 'menu' in seen.value).toBe(false)
    })

    it('says nothing of it when the host switched it off for the invitation', async () => {
      publish(WEDDING)
      await scene.menus.save(WEDDING, { ...MENU, showOnInvite: false }, scene.clock.now())

      const seen = await view()

      expect(seen.ok && 'menu' in seen.value).toBe(false)
      expect(JSON.stringify(seen)).not.toContain('Bœuf')
    })

    it('drops it once the party is over', async () => {
      publish(CLOSED)
      await scene.menus.save(CLOSED, MENU, scene.clock.now())

      const seen = await view()

      expect(seen.ok && seen.value.state).toBe('over')
      expect(seen.ok && 'menu' in seen.value).toBe(false)
      expect(JSON.stringify(seen)).not.toContain('Bœuf')
    })

    it('drops it when the party is cancelled', async () => {
      publish(WEDDING)
      await scene.menus.save(WEDDING, MENU, scene.clock.now())
      await scene.invites.cancel(WEDDING, scene.clock.now())

      const seen = await view()

      expect(seen.ok && seen.value.state).toBe('cancelled')
      expect(seen.ok && 'menu' in seen.value).toBe(false)
      expect(JSON.stringify(seen)).not.toContain('Bœuf')
    })
  })

  it('falls back to the event’s name when the host wrote no title', async () => {
    publish(WEDDING, { title: null })

    const seen = await view()

    expect(seen.ok && seen.value.title).toBe('Camille & Sacha')
  })

  it('hands over the event’s accent hue and its look, but never its venue photograph', async () => {
    scene.events.seed(
      anEvent({
        id: 'evt-rose',
        slug: 'rose',
        joinCode: 'F8R5TV',
        settings: { theme: { ...DEFAULT_EVENT_THEME, accentHue: 345, ambiance: 'guinguette' } },
      }),
    )
    publish('evt-rose' as typeof WEDDING)

    const seen = await view()

    expect(seen.ok && seen.value.accentHue).toBe(345)
    expect(seen.ok && seen.value.theme).toEqual({
      ...DEFAULT_EVENT_THEME,
      accentHue: 345,
      ambiance: 'guinguette',
    })
    expect(JSON.stringify(seen)).not.toContain('venuePhoto')
  })

  it('says the product’s own hue for an event nobody themed', async () => {
    publish(WEDDING)

    const seen = await view()

    expect(seen.ok && seen.value.accentHue).toBe(DEFAULT_EVENT_THEME.accentHue)
  })

  it('says whether the event has a logo', async () => {
    const hash = ContentHash.create('a'.repeat(64))
    if (!hash.ok) throw new Error('hash')
    const withLogo = anEvent({ id: 'evt-logo', slug: 'logo', joinCode: 'F8R5TV' })
    scene.events.seed(
      Event.restore({
        ...withLogo.toProps(),
        settings: withLogo.settings.withLogo(hash.value),
      }),
    )
    publish('evt-logo' as typeof WEDDING)

    const seen = await view()

    expect(seen.ok && seen.value.hasLogo).toBe(true)
  })

  describe('one refusal for everything that is not a page', () => {
    const refusal = async (token: unknown = tokenOfSeven) => {
      const seen = await scene.view({ token })
      return seen.ok ? 'served' : `${seen.error.kind} ${seen.error.code}`
    }
    const NOT_AVAILABLE = 'notFound guestInvite.notAvailable'

    it('is the same for an unknown token and a malformed one', async () => {
      publish(WEDDING)

      expect(await refusal('AAAAAAAAAAAAAAAA')).toBe(NOT_AVAILABLE)
      expect(await refusal('short')).toBe(NOT_AVAILABLE)
      expect(await refusal(null)).toBe(NOT_AVAILABLE)
      expect(await refusal(42)).toBe(NOT_AVAILABLE)
    })

    it('is the same for an invitation switched off', async () => {
      publish(WEDDING, { enabled: false })

      expect(await refusal()).toBe(NOT_AVAILABLE)
    })

    it('is the same for an invitation with no date', async () => {
      publish(WEDDING, { startsAt: null, timeZone: null, endsAt: null })

      expect(await refusal()).toBe(NOT_AVAILABLE)
    })

    it('is the same for an archived event', async () => {
      publish('evt-archived' as typeof WEDDING)

      expect(await refusal()).toBe(NOT_AVAILABLE)
    })

    it('is the same for an event the operator took down', async () => {
      publish(WEDDING)
      await scene.events.setTakenDown(WEDDING, new Date('2026-11-21T10:00:00Z'))

      expect(await refusal()).toBe(NOT_AVAILABLE)
    })

    it('is the same for an event of a suspended client, read by id so the freeze is seen', async () => {
      publish(FROZEN)

      expect(await refusal()).toBe(NOT_AVAILABLE)
    })

    it('is the same for an invitation whose event is gone', async () => {
      publish('evt-vanished' as typeof WEDDING)

      expect(await refusal()).toBe(NOT_AVAILABLE)
    })

    it('reads the token the way a join code is read: case and look-alikes folded', async () => {
      publish(WEDDING)

      expect(await refusal('7777-7777 7777 7777')).toBe('served')
    })
  })

  describe('practical information and the address kept for those who come (spec 33)', () => {
    const BLOCKS = [{ kind: 'gifts', text: 'Une cagnotte', url: 'https://www.leetchi.com/c/lea' }]
    const repliesOn = (eventId: typeof WEDDING, enabled = true) =>
      scene.invites.saveRsvpSettings(eventId, { ...DEFAULT_RSVP_SETTINGS, enabled })

    it('serves the practical blocks while the party is ahead', async () => {
      publish(DRAFT, { practicalInfo: BLOCKS })

      const seen = await view()

      expect(seen.ok && seen.value.practicalInfo).toEqual([
        { kind: 'gifts', title: null, text: 'Une cagnotte', url: 'https://www.leetchi.com/c/lea' },
      ])
    })

    it('drops them, with the address and the word, once the party is over', async () => {
      publish(CLOSED, { practicalInfo: BLOCKS, addressAfterReply: true })
      await repliesOn(CLOSED)

      const seen = await view()

      expect(seen.ok && 'practicalInfo' in seen.value).toBe(false)
      expect(seen.ok && 'addressHidden' in seen.value).toBe(false)
    })

    it('keeps the address back, and says so, while replies are on', async () => {
      publish(DRAFT, { addressAfterReply: true })
      await repliesOn(DRAFT)

      const seen = await view()

      expect(seen.ok && 'address' in seen.value).toBe(false)
      expect(seen.ok && seen.value.addressHidden).toBe(true)
      expect(seen.ok && seen.value.venueName).toBe('Salle des fêtes')
    })

    it('shows it once the host closed replies: a guest who had not answered could no longer read it', async () => {
      publish(DRAFT, { addressAfterReply: true })
      await repliesOn(DRAFT)
      await scene.invites.setRsvpClosedAt(DRAFT, scene.clock.now())

      const seen = await view()

      expect(seen.ok && seen.value.address).toBe('1 rue de la Gare')
      expect(seen.ok && 'addressHidden' in seen.value).toBe(false)
    })

    it('shows the address while replies are off: nobody could answer to read it', async () => {
      publish(DRAFT, { addressAfterReply: true })
      await repliesOn(DRAFT, false)

      const seen = await view()

      expect(seen.ok && seen.value.address).toBe('1 rue de la Gare')
      expect(seen.ok && 'addressHidden' in seen.value).toBe(false)
    })

    it('shows it when the host did not ask to keep it back', async () => {
      publish(DRAFT)
      await repliesOn(DRAFT)

      const seen = await view()

      expect(seen.ok && seen.value.address).toBe('1 rue de la Gare')
    })
  })
})
