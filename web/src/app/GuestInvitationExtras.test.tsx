import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { ApiError } from '../lib/http'
import { fr } from '../lib/i18n/fr'
import type { Api } from '../lib/api/client'
import type { GuestInvitePageDto } from '../lib/api/dto'
import {
  forgetEditToken,
  forgetHouseholdToken,
  storeEditToken,
  storeHouseholdToken,
} from '../lib/rsvp/rsvpDevice'
import {
  aGuestInvitePage,
  aGuestOwnRsvp,
  aGuestRsvpPage,
  fakeApi,
  renderWithProviders,
} from '../testing/renderWithProviders'
import { GuestInvitation } from './GuestInvitation'

/**
 * What spec 33 adds to the guest's invitation: the programme of the moments, the host's practical
 * blocks with their link, and the address kept for those who answer "Je viens".
 */

const TOKEN = '7QX0M4TZ2KD9WB3H'
const LINK = 'AAAAAAAAAAAAAAAA'
const t = fr.guestInvite.page
const BEFORE = Date.parse('2026-11-21T10:00:00Z')
const ADDRESS = '12 quai de la Loire\n44000 Nantes'
/** What a reader sees: Testing Library folds the page's no-break spaces, not the expected text's. */
const plain = (sentence: string): string => sentence.replaceAll(String.fromCodePoint(0x00a0), ' ')

const CEREMONY = { id: 'aaaaaaaa', label: 'Cérémonie', time: '15:00', place: 'Mairie de Nantes' }
const DINNER = { id: 'bbbbbbbb', label: 'Dîner', time: '20:30' }

const render = (page: GuestInvitePageDto, api: Partial<Api> = {}) =>
  renderWithProviders(<GuestInvitation page={page} token={TOKEN} readAt={BEFORE} />, {
    api: fakeApi(api),
  })

beforeEach(() => {
  window.localStorage.clear()
  forgetEditToken(TOKEN)
  forgetHouseholdToken(TOKEN)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a party whose host gave no hour (spec 54)', () => {
  const dayOnly = () =>
    aGuestInvitePage({
      state: 'upcoming',
      // The default word names hours of its own, which are the host's.
      message: null,
      when: {
        startsAt: '2026-12-12T11:00:00.000Z',
        startTimeKnown: false,
        endsAt: null,
        timeZone: 'Europe/Paris',
      },
    })
  const at = (readAt: string) =>
    renderWithProviders(
      <GuestInvitation page={dayOnly()} token={TOKEN} readAt={Date.parse(readAt)} />,
      { api: fakeApi({}) },
    )

  it('says the day and no hour', () => {
    at('2026-11-21T10:00:00Z')

    expect(screen.getByText('samedi 12 décembre 2026')).toBeVisible()
    expect(document.body.textContent).not.toMatch(/\d\s?h\b/)
  })

  it('still announces the evening on the afternoon of the day, and not after it', () => {
    const { unmount } = at('2026-12-12T15:00:00Z')
    expect(screen.getByText(t.tonight)).toBeVisible()
    unmount()

    at('2026-12-12T23:30:00Z')
    expect(screen.getByText(t.notOpen)).toBeVisible()
  })
})

describe('the programme (spec 33)', () => {
  const withMoments = (moments: GuestInvitePageDto['rsvp']['form']['moments']) =>
    aGuestInvitePage({
      rsvp: aGuestRsvpPage({ state: 'off', form: { ...aGuestRsvpPage().form, moments } }),
    })

  it('lists each moment with its hour, its place and the way there', () => {
    render(withMoments([CEREMONY, DINNER]))

    expect(screen.getByText(t.programme)).toBeVisible()
    expect(screen.getByText('15 h · Cérémonie')).toBeVisible()
    expect(screen.getByText('Mairie de Nantes')).toBeVisible()
    expect(screen.getByText('20 h 30 · Dîner')).toBeVisible()
    const ways = screen.getAllByRole('link', { name: new RegExp(t.itinerary) })
    expect(ways.map((link) => link.getAttribute('href'))).toContain(
      'https://www.openstreetmap.org/search?query=Mairie%20de%20Nantes',
    )
  })

  it('is not drawn for moments with neither an hour nor a place', () => {
    render(withMoments([{ id: 'aaaaaaaa', label: 'Dîner' }]))

    expect(screen.queryByText(t.programme)).toBeNull()
  })

  it('shows a household only the moments it is invited to', async () => {
    storeHouseholdToken(TOKEN, LINK)
    render(withMoments([CEREMONY, DINNER]), {
      guestHousehold: vi.fn(async () => ({
        household: {
          name: 'Famille Martin',
          places: 4,
          moments: [{ id: DINNER.id, label: 'Dîner' }],
        },
      })),
    })

    expect(await screen.findByText('20 h 30 · Dîner')).toBeVisible()
    expect(screen.queryByText('15 h · Cérémonie')).toBeNull()
  })

  it('is gone once the party is over', () => {
    render({ ...withMoments([CEREMONY]), state: 'over' })

    expect(screen.queryByText(t.programme)).toBeNull()
  })
})

describe('the menu (spec 52)', () => {
  const MENU = [
    { label: 'Entrée', dishes: ['Velouté de potiron'] },
    { label: '', dishes: ['Bœuf bourguignon', 'Risotto aux cèpes'] },
  ]

  it('shows each course under its label, the dishes as a list, in the host’s words', () => {
    render(aGuestInvitePage({ menu: MENU }))

    const section = screen.getByRole('region', { name: t.menu })
    expect(within(section).getByRole('heading', { name: 'Entrée' })).toBeVisible()
    expect(within(section).getByText('Velouté de potiron')).toBeVisible()
    expect(within(section).getAllByRole('list')).toHaveLength(2)
    expect(
      within(section)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Velouté de potiron', 'Bœuf bourguignon', 'Risotto aux cèpes'])
  })

  it('draws no heading for a course with no label', () => {
    render(aGuestInvitePage({ menu: [{ label: '', dishes: ['Quiche'] }] }))

    const section = screen.getByRole('region', { name: t.menu })
    expect(within(section).queryByRole('heading', { level: 3 })).toBeNull()
  })

  it('comes after the practical blocks', () => {
    render(
      aGuestInvitePage({
        menu: MENU,
        practicalInfo: [{ kind: 'dress', title: null, text: 'Chic', url: null }],
      }),
    )

    const practical = screen.getByRole('region', { name: t.practical })
    const menu = screen.getByRole('region', { name: t.menu })
    expect(practical.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each([
    ['absent', {}],
    ['empty', { menu: [] }],
  ])(
    'draws no section when the menu is %s (hidden, over, cancelled or none: the server leaves it out)',
    (_name, extra) => {
      render(aGuestInvitePage(extra))

      expect(screen.queryByRole('region', { name: t.menu })).toBeNull()
    },
  )

  it('is named in the invitation’s language', () => {
    expect(t.menu).toBe('Au menu')
  })
})

describe('the practical blocks (spec 33)', () => {
  it('shows each block under its title, and a link with its site in clear, opened apart', () => {
    render(
      aGuestInvitePage({
        practicalInfo: [
          { kind: 'dress', title: null, text: 'Chic, pas de blanc', url: null },
          {
            kind: 'gifts',
            title: null,
            text: 'Une cagnotte en ligne',
            url: 'https://www.leetchi.com/c/lea',
          },
          { kind: 'other', title: 'Photos', text: 'Le mur ouvre à 20 h', url: null },
        ],
      }),
    )

    const section = screen.getByRole('region', { name: t.practical })
    expect(within(section).getByRole('heading', { name: t.practicalKinds.dress })).toBeVisible()
    expect(within(section).getByRole('heading', { name: 'Photos' })).toBeVisible()
    expect(within(section).getByText('Chic, pas de blanc')).toBeVisible()
    const link = within(section).getByRole('link', { name: t.openLink })
    expect(link).toHaveAttribute('href', 'https://www.leetchi.com/c/lea')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc')
    expect(within(section).getByText('www.leetchi.com')).toBeVisible()
  })

  it('draws no section without blocks', () => {
    render(aGuestInvitePage({ practicalInfo: [] }))

    expect(screen.queryByRole('region', { name: t.practical })).toBeNull()
  })
})

describe('the address kept for those who come (spec 33)', () => {
  const hiddenPage = (maybe = true) => {
    const { address: _address, ...page } = aGuestInvitePage({
      rsvp: aGuestRsvpPage({ state: 'open', form: { ...aGuestRsvpPage().form, maybe } }),
    })
    return { ...page, addressHidden: true as const }
  }

  it('says where the address will come from, with no way there, and asks the box for nothing', () => {
    const guestInviteAddress = vi.fn(async () => ({ address: ADDRESS }))
    render(hiddenPage(false), { guestInviteAddress })

    expect(screen.getByText('La Guinguette du Port')).toBeVisible()
    expect(screen.getByText(plain(t.addressAfterReply(false)))).toBeVisible()
    expect(screen.queryByText(/12 quai de la Loire/)).toBeNull()
    expect(screen.queryByRole('link', { name: new RegExp(t.itinerary) })).toBeNull()
    expect(guestInviteAddress).not.toHaveBeenCalled()
  })

  it('shows it, with the way there, once this device holds a reply the box opens it to', async () => {
    storeEditToken(TOKEN, 'held-token')
    const guestInviteAddress = vi.fn(async () => ({ address: ADDRESS }))
    render(hiddenPage(), {
      guestRsvp: vi.fn(async () => ({ rsvp: aGuestOwnRsvp({ answer: 'yes' }) })),
      guestInviteAddress,
    })

    expect(await screen.findByText(/12 quai de la Loire/)).toBeVisible()
    expect(guestInviteAddress).toHaveBeenCalledWith(
      TOKEN,
      { editToken: 'held-token' },
      expect.anything(),
    )
    expect(screen.queryByText(plain(t.addressAfterReply(true)))).toBeNull()
    expect(screen.getByRole('link', { name: new RegExp(t.itinerary) })).toBeVisible()
  })

  it('keeps saying it when the box refuses (a "no")', async () => {
    storeEditToken(TOKEN, 'held-token')
    const guestInviteAddress = vi.fn(async () => {
      throw new ApiError(403, 'guestInvite.addressForReplies')
    })
    render(hiddenPage(), {
      guestRsvp: vi.fn(async () => ({ rsvp: aGuestOwnRsvp({ answer: 'no' }) })),
      guestInviteAddress,
    })

    await waitFor(() => expect(guestInviteAddress).toHaveBeenCalled())
    expect(screen.getByText(plain(t.addressAfterReply(true)))).toBeVisible()
    expect(screen.queryByText(/12 quai de la Loire/)).toBeNull()
  })

  it('asks with the household’s link when that is the key', async () => {
    storeHouseholdToken(TOKEN, LINK)
    const guestInviteAddress = vi.fn(async () => ({ address: ADDRESS }))
    render(hiddenPage(), {
      guestHousehold: vi.fn(async () => ({
        household: {
          name: 'Famille Martin',
          places: 4,
          moments: [],
          rsvp: aGuestOwnRsvp({ answer: 'yes' }),
        },
      })),
      guestInviteAddress,
    })

    expect(await screen.findByText(/12 quai de la Loire/)).toBeVisible()
    expect(guestInviteAddress).toHaveBeenCalledWith(TOKEN, { household: LINK }, expect.anything())
  })
})

describe('what the review of spec 33 asked', () => {
  it('draws no link for a block whose link is not https, whatever the page is sent', () => {
    render(
      aGuestInvitePage({
        practicalInfo: [
          { kind: 'gifts', title: null, text: 'Cagnotte', url: 'javascript:alert(1)' },
        ],
      }),
    )

    expect(screen.getByText('Cagnotte')).toBeVisible()
    expect(screen.queryByRole('link', { name: t.openLink })).toBeNull()
  })

  it('shows no programme while a household’s link is being read', () => {
    storeHouseholdToken(TOKEN, LINK)
    render(
      aGuestInvitePage({
        rsvp: aGuestRsvpPage({
          state: 'off',
          form: { ...aGuestRsvpPage().form, moments: [CEREMONY, DINNER] },
        }),
      }),
      { guestHousehold: vi.fn(() => new Promise<never>(() => undefined)) },
    )

    expect(screen.queryByText(t.programme)).toBeNull()
  })

  it('tries the address again when the network lost it, and shows it then', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      storeEditToken(TOKEN, 'held-token')
      const guestInviteAddress = vi
        .fn<Api['guestInviteAddress']>()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValue({ address: ADDRESS })
      const { address: _address, ...page } = aGuestInvitePage({
        rsvp: aGuestRsvpPage({ state: 'open' }),
      })
      render(
        { ...page, addressHidden: true },
        {
          guestRsvp: vi.fn(async () => ({ rsvp: aGuestOwnRsvp({ answer: 'yes' }) })),
          guestInviteAddress,
        },
      )

      await waitFor(() => expect(guestInviteAddress).toHaveBeenCalledTimes(1))
      await vi.advanceTimersByTimeAsync(2_000)

      expect(await screen.findByText(/12 quai de la Loire/)).toBeVisible()
      expect(guestInviteAddress).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the invitation wears its event’s ambiance (spec 42, 2.8)', () => {
  const rivieraPage = (extra: Partial<GuestInvitePageDto['theme']> = {}) =>
    aGuestInvitePage({
      theme: { accentHue: 305, fonts: 'sans', frame: 'soft', ambiance: 'riviera', ...extra },
    })

  it('carries the ambiance marker on the page, so the ground, the font and the edges follow', () => {
    const { container } = renderWithProviders(
      <GuestInvitation page={rivieraPage()} token={TOKEN} readAt={BEFORE} />,
      { api: fakeApi({}) },
    )

    const article = container.querySelector('article')
    expect(article).toHaveAttribute('data-event-ambiance', 'riviera')
    expect(article).not.toHaveAttribute('data-template-preview')
  })

  it('never wears the host’s venue photograph, whatever the page is sent', () => {
    const leaky = rivieraPage({
      groundUrl: `/api/events/fete/venue-photo/${'a'.repeat(64)}`,
    } as never)
    const { container } = renderWithProviders(
      <GuestInvitation page={leaky} token={TOKEN} readAt={BEFORE} />,
      { api: fakeApi({}) },
    )

    expect(container.querySelector('[data-venue-ground]')).toBeNull()
    expect(container.innerHTML).not.toContain('venue-photo')
  })

  it('wears it as a preview in the host’s frame, so the host’s own page is not re-skinned', () => {
    const { container } = renderWithProviders(
      <GuestInvitation page={rivieraPage()} token="preview" readAt={BEFORE} preview />,
      { api: fakeApi({}) },
    )

    expect(container.querySelector('article')).toHaveAttribute('data-template-preview')
  })
})

describe('the invitation’s ambiance, the cases the first ones do not reach (spec 42)', () => {
  const customPage = () =>
    aGuestInvitePage({
      theme: {
        accentHue: 305,
        fonts: 'sans',
        frame: 'soft',
        ambiance: 'custom',
        custom: { ground: 'dark', groundHue: 140, faces: 'riviera' },
      } as GuestInvitePageDto['theme'],
    })

  it('names the product’s own ambiance in a preview, and nothing on the real page', () => {
    const own = aGuestInvitePage()
    const real = renderWithProviders(<GuestInvitation page={own} token={TOKEN} readAt={BEFORE} />, {
      api: fakeApi({}),
    })
    expect(real.container.querySelector('article')).not.toHaveAttribute('data-event-ambiance')
    real.unmount()

    const preview = renderWithProviders(
      <GuestInvitation page={own} token="preview" readAt={BEFORE} preview />,
      { api: fakeApi({}) },
    )
    expect(preview.container.querySelector('article')).toHaveAttribute(
      'data-event-ambiance',
      'eventslide',
    )
  })

  it('hands a custom ambiance’s ground hue to the page around it, and takes it back', () => {
    const { unmount, container } = renderWithProviders(
      <GuestInvitation page={customPage()} token={TOKEN} readAt={BEFORE} />,
      { api: fakeApi({}) },
    )

    expect(document.documentElement.style.getPropertyValue('--ground-hue')).toBe('140deg')
    expect(container.querySelector('[data-venue-ground]')).toBeNull()
    unmount()
    expect(document.documentElement.style.getPropertyValue('--ground-hue')).toBe('')
  })

  it('never hands it to the host’s page from a preview', () => {
    renderWithProviders(
      <GuestInvitation page={customPage()} token="preview" readAt={BEFORE} preview />,
      { api: fakeApi({}) },
    )

    expect(document.documentElement.style.getPropertyValue('--ground-hue')).toBe('')
  })
})
