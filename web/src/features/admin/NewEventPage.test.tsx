import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { NewEventPage } from './NewEventPage'
import { ApiError } from '../../lib/http'
import { de } from '../../lib/i18n/de'
import { fr } from '../../lib/i18n/fr'
import {
  aClientLimits,
  aSessionUser,
  anAbout,
  anEventDto,
  anEventSummary,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { flushPromises } from '../../testing/flushPromises'
import type { Api } from '../../lib/api/client'
import type { EventSummaryDto } from '../../lib/api/dto'
import { DEFAULT_EVENT_THEME } from '../../design-system/eventTheme'

const openMore = () => userEvent.click(screen.getByText(fr.admin.moreOptions))

const WELCOME_PAGE = 'Écran de bienvenue'

const DECEMBER = new Date(2026, 11, 11, 12)

const renderPage = (api: Api, today: Date = DECEMBER) =>
  renderWithProviders(
    <Routes>
      <Route path="/admin/events/new" element={<NewEventPage today={today} />} />
      <Route path="/admin/events/:slug/welcome" element={<p>{WELCOME_PAGE}</p>} />
    </Routes>,
    { api, route: '/admin/events/new' },
  )

describe('NewEventPage, the in-season ambiances', () => {
  const row = () => screen.queryByRole('group', { name: fr.admin.seasonalAmbianceTitle })

  it('offers the ambiances in season today, under the templates', () => {
    renderPage(fakeApi())

    expect(row()).toBeVisible()
    for (const name of ['veillee', 'flocons', 'minuit'] as const) {
      expect(
        screen.getByRole('radio', { name: fr.admin.themeAmbianceNames[name] }),
      ).toBeInTheDocument()
    }
    expect(screen.queryByRole('radio', { name: fr.admin.themeAmbianceNames.sortilege })).toBeNull()
    const templates = screen.getByRole('group', { name: fr.admin.template })
    expect(templates.compareDocumentPosition(row() as HTMLElement)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('is not shown when nothing is in season', () => {
    renderPage(fakeApi(), new Date(2026, 5, 20, 12))

    expect(row()).toBeNull()
  })

  it('sends the ambiance picked, over the template, and nothing else of it', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Réveillon')
    await userEvent.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.templateNames.party) }),
    )
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.minuit }))
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({
      name: 'Réveillon',
      template: 'party',
      ambiance: 'minuit',
      wallLanguage: 'fr',
    })
  })

  it('sends none once the host went back to the usual one', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Réveillon')
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.minuit }))
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.seasonalAmbianceNone }))
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({ name: 'Réveillon', wallLanguage: 'fr' })
  })

  it('judges the season on the start date typed, and drops a choice that falls out of it', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Fête')
    await userEvent.click(screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.minuit }))

    // 20 June: nothing is in season, so the row is gone and the choice with it.
    const date = screen.getByLabelText(fr.admin.startsAtLabel)
    await userEvent.type(date, '2027-06-20')
    expect(row()).toBeNull()

    // Back to a winter date: the row is back and nothing is chosen.
    await userEvent.clear(date)
    await userEvent.type(date, '2026-12-20')
    expect(screen.getByRole('radio', { name: fr.admin.seasonalAmbianceNone })).toBeChecked()

    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))
    expect(api.createEvent).toHaveBeenCalledWith(
      expect.not.objectContaining({ ambiance: expect.anything() }),
    )
  })

  it('offers Sortilège for a party on 31 October, though it is December today', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Halloween')
    await userEvent.type(screen.getByLabelText(fr.admin.startsAtLabel), '2027-10-31')
    await userEvent.click(
      screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.sortilege }),
    )
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({ ambiance: 'sortilege', startsAt: expect.any(String) }),
    )
  })
})

// Spec 55, 3.5: the name, the date, then the kind of evening; what few hosts touch waits under
// « Plus d’options », which never hides a value or a refusal.
describe('NewEventPage, what is under « Plus d’options »', () => {
  const more = () => screen.getByText(fr.admin.moreOptions).closest('details') as HTMLElement

  it('asks the name, the date, then the kind of evening, and folds the end of the link after them', async () => {
    renderPage(fakeApi())

    const inOrder = [
      screen.getByLabelText(fr.admin.eventName),
      screen.getByLabelText(fr.admin.startsAtLabel),
      screen.getByRole('group', { name: fr.admin.template }),
      more(),
    ]
    inOrder.slice(1).forEach((element, index) => {
      expect(inOrder[index]?.compareDocumentPosition(element)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      )
    })
    expect(more()).not.toHaveAttribute('open')
    expect(more()).toContainElement(await screen.findByLabelText(fr.admin.slug))
    expect(more()).toContainElement(screen.getByText(fr.admin.slugPreviewLabel))
  })

  it('opens when the host asks, and stays open while it holds an address, emptied or not', async () => {
    renderPage(fakeApi())

    await userEvent.click(screen.getByText(fr.admin.moreOptions))
    expect(more()).toHaveAttribute('open')

    await userEvent.type(await screen.findByLabelText(fr.admin.slug), 'noces')
    // It holds a value: a press on the summary does not hide it.
    await userEvent.click(screen.getByText(fr.admin.moreOptions))
    expect(more()).toHaveAttribute('open')

    await userEvent.clear(screen.getByLabelText(fr.admin.slug))
    expect(more()).toHaveAttribute('open')
  })

  it('is open when the form arrives starting from an evening, or from one that is not theirs', async () => {
    const api = fakeApi({ listEvents: vi.fn(async () => ({ items: [aSummary()] })) })
    renderFrom(api, 'camille-et-sacha')
    await waitFor(() => expect(more()).toHaveAttribute('open'))
  })

  it('is open to show that a ?from= link names nothing of theirs', async () => {
    const api = fakeApi({ listEvents: vi.fn(async () => ({ items: [aSummary()] })) })
    renderFrom(api, 'nulle-part')

    expect(await screen.findByText(fr.admin.duplicate.unknownSource)).toBeVisible()
    expect(more()).toHaveAttribute('open')
  })
})

describe('NewEventPage', () => {
  it('says what a name made only of symbols is missing', async () => {
    renderPage(
      fakeApi({
        createEvent: vi.fn(async () => {
          throw new ApiError(400, 'eventName.malformed')
        }),
      }),
    )

    await userEvent.type(screen.getByLabelText(fr.admin.eventName), '♥ & ♥')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(await screen.findByText(fr.errors['eventName.malformed'])).toBeVisible()
    expect(screen.queryByText(fr.errors.unknown)).toBeNull()
    // Said under the field, which takes the focus: the end of the form is out of a phone's sight.
    const field = screen.getByLabelText(fr.admin.eventName)
    expect(field).toHaveAccessibleDescription(
      expect.stringContaining(fr.errors['eventName.malformed']),
    )
    expect(field).toBeInvalid()
    expect(field).toHaveFocus()

    await userEvent.type(field, ' 2026')
    expect(screen.queryByText(fr.errors['eventName.malformed'])).toBeNull()
  })

  it('previews the address as the host types the name', async () => {
    renderPage(fakeApi())
    await openMore()

    expect(screen.getByText(fr.admin.slugPreviewEmpty)).toBeVisible()

    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')

    expect(screen.getByText(`${window.location.origin}/e/camille-sacha`)).toBeVisible()
  })

  /**
   * The same input and the same output as `src/domain/shared/slug.test.ts`.
   *
   * If the two implementations ever diverge, the host sees one address and gets
   * another — and the address is what every QR code and every projector URL is built
   * from.
   */
  it('folds an accented name exactly as the server does', async () => {
    renderPage(fakeApi())
    await openMore()

    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha à Lyon')

    expect(screen.getByText(`${window.location.origin}/e/camille-sacha-a-lyon`)).toBeVisible()
  })

  it('previews a hand-written address folded the same way, since that is what is stored', async () => {
    renderPage(fakeApi())

    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')
    await userEvent.type(await screen.findByLabelText(fr.admin.slug), 'Fête des Voisins')

    expect(screen.getByText(`${window.location.origin}/e/fete-des-voisins`)).toBeVisible()
  })

  it('treats a space in the address box as no address: the preview and the submit follow the name', async () => {
    // A lone space is not an address, so the form sends none and the server derives one from
    // the name. The preview names that same address; it does not fold the space to nothing and
    // announce that there is none over a name that has one.
    const api = fakeApi()

    renderPage(api)
    await openMore()
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')
    await userEvent.type(await screen.findByLabelText(fr.admin.slug), ' ')

    expect(screen.getByText(`${window.location.origin}/e/camille-sacha`)).toBeVisible()
    expect(screen.queryByText(fr.admin.slugPreviewEmpty)).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({ name: 'Camille & Sacha', wallLanguage: 'fr' })
  })

  it('creates the event from the name alone and opens the screen that asks for the logo', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    // No slug key at all when the field is untouched: the server derives it, and an
    // empty string would be a validation failure instead of an omission.
    expect(api.createEvent).toHaveBeenCalledWith({ name: 'Camille & Sacha', wallLanguage: 'fr' })
    expect(await screen.findByText(WELCOME_PAGE)).toBeVisible()
  })

  // Revue UX 07/12, H11: the date of the party is asked (optional) and sent as the printed start.
  it('sends the day of the party as the printed start when the host gave one', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Noces')
    await userEvent.type(screen.getByLabelText(fr.admin.startsAtLabel), '2026-12-21')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    const sent = vi.mocked(api.createEvent).mock.calls[0]?.[0]
    expect(new Date(sent?.startsAt ?? '').getFullYear()).toBe(2026)
    expect(new Date(sent?.startsAt ?? '').getDate()).toBe(21)
    expect(sent?.startsAt).toMatch(/Z$/)
  })

  it('sends no printed start when the day is left empty', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Noces')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(vi.mocked(api.createEvent).mock.calls[0]?.[0]).not.toHaveProperty('startsAt')
  })

  it('sends the typed hour in the browser’s zone, and names that zone once an hour is typed', async () => {
    const api = fakeApi()
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Noces')
    const time = screen.getByLabelText(new RegExp(`^${fr.eveningDate.timeLabel}`))
    expect(time).toBeDisabled()
    await userEvent.type(screen.getByLabelText(fr.admin.startsAtLabel), '2026-12-21')
    expect(screen.queryByText(fr.eveningDate.zone(zone).replace(/\u00a0/g, ' '))).toBeNull()
    fireEvent.change(time, { target: { value: '19:30' } })
    expect(screen.getByText(fr.eveningDate.zone(zone).replace(/\u00a0/g, ' '))).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    const sent = vi.mocked(api.createEvent).mock.calls[0]?.[0]
    expect(sent).toMatchObject({ startTimeKnown: true, timeZone: zone })
    expect(new Date(sent?.startsAt ?? '').getHours()).toBe(19)
    expect(new Date(sent?.startsAt ?? '').getMinutes()).toBe(30)
  })

  it('says a day without an hour is one', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Noces')
    await userEvent.type(screen.getByLabelText(fr.admin.startsAtLabel), '2026-12-21')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(vi.mocked(api.createEvent).mock.calls[0]?.[0]).toMatchObject({ startTimeKnown: false })
  })

  it('names the end of the link, not an address, and shows the whole link', async () => {
    renderPage(fakeApi())
    await openMore()

    expect(await screen.findByLabelText(fr.admin.slug)).toBeVisible()
    expect(fr.admin.slug).not.toMatch(/adresse/i)
    expect(screen.getByText(fr.admin.slugPreviewLabel)).toBeVisible()
    expect(fr.admin.slugPreviewLabel).toMatch(/lien/i)
  })

  it('sends the chosen address when the host wrote one', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Noces')
    await userEvent.type(await screen.findByLabelText(fr.admin.slug), 'Noces d’Or')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({
      name: 'Noces',
      slug: 'noces-d-or',
      wallLanguage: 'fr',
    })
  })

  it('says an address is taken and keeps the form as it was', async () => {
    const api = fakeApi({
      createEvent: vi.fn(() => Promise.reject(new ApiError(409, 'event.slugUnavailable'))),
    })

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['event.slugUnavailable'])
    expect(screen.getByLabelText(fr.admin.eventName)).toHaveValue('Camille & Sacha')
    expect(screen.queryByText(WELCOME_PAGE)).toBeNull()
  })

  it('says an address is reserved in words the host can act on', async () => {
    const api = fakeApi({
      createEvent: vi.fn(() => Promise.reject(new ApiError(400, 'slug.reserved'))),
    })

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Settings')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['slug.reserved'])
  })

  // The request schema refuses a one-character address before the domain sees it (`request.invalid`).
  it('says a one-character address is too short, under its field', async () => {
    const api = fakeApi({
      createEvent: vi.fn(() =>
        Promise.reject(new ApiError(400, 'request.invalid', { fields: 'slug' })),
      ),
    })

    renderPage(api)
    await openMore()
    const address = screen.getByLabelText(fr.admin.slug)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Une autre fête')
    await userEvent.type(address, 'a')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    await waitFor(() => expect(address).toHaveAccessibleDescription(/deux caractères/))
    expect(address).toHaveFocus()
    expect(screen.queryByText(fr.errors['request.invalid'])).toBeNull()
  })

  it('keeps the general sentence when the refused request is not only about the address', async () => {
    const api = fakeApi({
      createEvent: vi.fn(() =>
        Promise.reject(new ApiError(400, 'request.invalid', { fields: 'name, slug' })),
      ),
    })

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Noces')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['request.invalid'])
  })

  it('tells the host when a name yields no usable address at all', async () => {
    renderPage(fakeApi())
    await openMore()

    await userEvent.type(screen.getByLabelText(fr.admin.eventName), '!!! ???')

    expect(screen.getByText(fr.admin.slugPreviewEmpty)).toBeVisible()
  })

  // ---------------------------------------------------------------- templates --

  it('sends no template when the host picked none, because absence is how it is said', async () => {
    // There is no "no template" value on the wire. A `null` here would be an unexpected
    // key and a `400 request.invalid` on the one form a host meets first.
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({ name: 'Camille & Sacha', wallLanguage: 'fr' })
  })

  it('sends the template the host picked', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')
    await userEvent.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.templateNames.wedding) }),
    )
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({
      name: 'Camille & Sacha',
      template: 'wedding',
      wallLanguage: 'fr',
    })
  })

  it('sends a template alongside a hand-written address', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Séminaire')
    await userEvent.type(await screen.findByLabelText(fr.admin.slug), 'Séminaire 2026')
    await userEvent.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.templateNames.conference) }),
    )
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({
      name: 'Séminaire',
      slug: 'seminaire-2026',
      template: 'conference',
      wallLanguage: 'fr',
    })
  })

  it('lets the host change their mind back to no template before creating', async () => {
    const api = fakeApi()

    renderPage(api)
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')
    await userEvent.click(
      screen.getByRole('radio', { name: new RegExp(fr.admin.templateNames.party) }),
    )
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(fr.admin.templateNone) }))
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({ name: 'Camille & Sacha', wallLanguage: 'fr' })
  })

  it('sends the language the host is reading, as the language the room will read', async () => {
    // The wall has nobody in front of it, so its language is decided here — once — from
    // the one signal that exists: what the person setting the event up is looking at.
    // There is no control for it on this form on purpose; the settings page is where a
    // host changes it, and a fifth decision in front of somebody creating an event at
    // 18:00 is a decision they would make wrongly.
    const api = fakeApi()

    renderWithProviders(<NewEventPage />, { api, route: '/admin/events/new', locale: 'de' })
    await userEvent.type(screen.getByLabelText(de.admin.eventName), 'Camille & Sacha')
    await userEvent.click(screen.getByRole('button', { name: de.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({
      name: 'Camille & Sacha',
      wallLanguage: 'de',
    })
  })
})

/**
 * How the box addresses a new event (P4-09 / D-14), as `GET /api/about` states it. The hosted
 * instance refuses an address the host typed (`400 event.customSlugNotAllowed`) and appends six
 * random characters to the one it derives, so the form neither offers the field nor previews the
 * bare name.
 */
describe('NewEventPage: the box’s address policy', () => {
  const onBox = (customSlugs: boolean, slugSuffix: 'none' | 'random') => {
    const about = anAbout()
    return fakeApi({
      about: vi.fn(async () =>
        anAbout({ features: { ...about.features, customSlugs, slugSuffix } }),
      ),
    })
  }

  it('offers no address field on a box that refuses one, and sends no slug', async () => {
    const api = onBox(false, 'none')

    renderPage(api)
    await waitFor(() => expect(api.about).toHaveBeenCalled())
    await flushPromises()
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')

    expect(screen.queryByLabelText(fr.admin.slug)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))
    expect(api.createEvent).toHaveBeenCalledWith({ name: 'Camille & Sacha', wallLanguage: 'fr' })
  })

  it('offers the field once the box says it takes one', async () => {
    renderPage(onBox(true, 'none'))
    await openMore()

    expect(await screen.findByLabelText(fr.admin.slug)).toBeVisible()
  })

  it('previews the random ending the box will add, and says why', async () => {
    const api = onBox(false, 'random')

    renderPage(api)
    await openMore()
    await waitFor(() => expect(api.about).toHaveBeenCalled())
    await flushPromises()
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')

    const note = await screen.findByText(fr.admin.slugRandomSuffixNote)
    expect(note).toBeVisible()
    // Outside the live region: each keystroke re-announces the address, not this sentence too.
    expect(note.closest('[aria-live]')).toBeNull()
    expect(
      screen.getByText(new RegExp(`^${window.location.origin}/e/camille-sacha-`)),
    ).toHaveTextContent(`${window.location.origin}/e/camille-sacha-······`)
  })

  it('says nothing about a random ending while there is no address yet', async () => {
    const api = onBox(false, 'random')

    renderPage(api)
    await openMore()
    await waitFor(() => expect(api.about).toHaveBeenCalled())
    await flushPromises()

    expect(screen.getByText(fr.admin.slugPreviewEmpty)).toBeVisible()
    expect(screen.queryByText(fr.admin.slugRandomSuffixNote)).toBeNull()
  })

  it('adds no random ending to an address the host typed, since the box keeps it as written', async () => {
    renderPage(onBox(true, 'random'))

    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille & Sacha')
    await userEvent.type(await screen.findByLabelText(fr.admin.slug), 'Noces d’Or')

    expect(screen.getByText(`${window.location.origin}/e/noces-d-or`)).toBeVisible()
    expect(screen.queryByText(fr.admin.slugRandomSuffixNote)).toBeNull()
  })
})

/** A client's limits on the new-event form (G2-16 / P3-17). */
describe('NewEventPage: a client’s limits', () => {
  const onBox = (clients: ReturnType<typeof aClientLimits>[]) =>
    fakeApi({
      about: vi.fn(async () =>
        anAbout({
          features: {
            siteAdmin: true,
            forgotPassword: false,
            hostMail: false,
            signup: 'off',
            customSlugs: true,
            slugSuffix: 'none',
          },
        }),
      ),
      myLimits: vi.fn(async () => ({ clients })),
      // The page is only reached signed in.
      session: vi.fn(async () => ({ authenticated: true as const, user: aSessionUser() })),
    })

  it('warns before the form, not after the refusal, when a ceiling is close', async () => {
    const limits = aClientLimits({
      meters: [{ kind: 'events', used: 9, max: 10, level: 'warning' }],
    })

    renderPage(onBox([limits]))

    const banner = await screen.findByRole('region', { name: fr.clientSpace.bannerLabel })
    expect(banner).toHaveTextContent(fr.clientSpace.eventsMeter(9, 10))
    expect(screen.getByLabelText(fr.admin.eventName)).toBeVisible()
  })

  it('disables the create button at the events ceiling, and says why beside it', async () => {
    const limits = aClientLimits({
      meters: [{ kind: 'events', used: 10, max: 10, level: 'reached' }],
    })

    renderPage(onBox([limits]))

    // The form is drawn before the limits arrive, so the button is first enabled.
    const button = screen.getByRole('button', { name: fr.admin.create })
    await waitFor(() => expect(button).toBeDisabled())
    expect(button).toHaveAccessibleDescription(fr.errors['client.ceilingReached'])
  })

  it('disables it at the per-period ceiling too', async () => {
    const limits = aClientLimits({
      meters: [{ kind: 'eventsPerPeriod', used: 3, max: 3, level: 'reached' }],
    })

    renderPage(onBox([limits]))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: fr.admin.create })).toBeDisabled(),
    )
  })

  it('leaves the button alone when only the storage ceiling is reached, or an events ceiling is merely close', async () => {
    renderPage(
      onBox([
        aClientLimits({
          meters: [
            { kind: 'storage', used: 10, max: 10, level: 'reached' },
            { kind: 'events', used: 9, max: 10, level: 'warning' },
          ],
        }),
      ]),
    )

    // The banner is what says the limits have arrived.
    await screen.findByRole('region', { name: fr.clientSpace.bannerLabel })
    expect(screen.getByRole('button', { name: fr.admin.create })).toBeEnabled()
    expect(screen.queryByText(fr.errors['client.ceilingReached'])).toBeNull()
  })

  it('keeps the button for a host who belongs to a second client that can still create', async () => {
    renderPage(
      onBox([
        aClientLimits({
          id: 'full',
          meters: [{ kind: 'events', used: 4, max: 4, level: 'reached' }],
        }),
        aClientLimits({ id: 'roomy', meters: [{ kind: 'events', used: 1, max: 4, level: 'ok' }] }),
      ]),
    )

    await screen.findByRole('region', { name: fr.clientSpace.bannerLabel })
    expect(screen.getByRole('button', { name: fr.admin.create })).toBeEnabled()
  })

  it('offers no form to a suspended account, and says why', async () => {
    renderPage(onBox([aClientLimits({ suspended: true })]))

    expect(await screen.findByText(fr.clientSpace.suspendedTitle)).toBeVisible()
    expect(screen.queryByLabelText(fr.admin.eventName)).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.create })).toBeNull()
  })

  const thirtyDays = () =>
    aClientLimits({ ceilings: { ...aClientLimits().ceilings, maxRetentionDays: 30 } })
  const noTemplate = () => screen.getByRole('radio', { name: fr.admin.templateNone })

  it('announces on the template cards the retention the client’s ceiling leaves', async () => {
    renderPage(onBox([thirtyDays()]))

    await waitFor(() =>
      expect(noTemplate()).toHaveAccessibleDescription(
        fr.admin.templateNoneSummaryCapped(fr.admin.retentionDays(30)),
      ),
    )
  })

  it('announces the templates as written to the operator, whose events take no client’s ceiling', async () => {
    const api = {
      ...onBox([thirtyDays()]),
      session: vi.fn(async () => ({
        authenticated: true as const,
        user: aSessionUser({ canOperateSite: true }),
      })),
    }

    renderPage(api)

    await waitFor(() => expect(screen.getByText(fr.admin.templateNoneSummary)).toBeVisible())
  })

  it('claims no duration when the account’s limits could not be read', async () => {
    const api = { ...onBox([]), myLimits: vi.fn(async () => Promise.reject(new Error('offline'))) }

    renderPage(api)

    await waitFor(() => expect(api.myLimits).toHaveBeenCalled())
    await flushPromises()
    expect(screen.getByText(fr.admin.templateNoneSummary)).not.toBeVisible()
  })

  const never = <T,>() => new Promise<T>(() => {})

  it.each([
    ['the box has not said what it can do', () => fakeApi({ about: vi.fn(() => never<never>()) })],
    [
      'nobody has said who is signed in',
      () => ({ ...onBox([thirtyDays()]), session: vi.fn(() => never<never>()) }),
    ],
    [
      'the account’s limits are still on their way',
      () => ({ ...onBox([]), myLimits: vi.fn(() => never<never>()) }),
    ],
  ])('claims no duration while %s', async (_pending, api) => {
    renderPage(api())
    await flushPromises()

    expect(screen.getByText(fr.admin.templateNoneSummary)).not.toBeVisible()
    expect(noTemplate()).toHaveAccessibleDescription(fr.admin.templateModerationManual)
    expect(
      screen.getByRole('radio', { name: fr.admin.templateNames.wedding }),
    ).not.toHaveAccessibleDescription(new RegExp(fr.admin.retentionDays(365)))
  })

  it('is the form it always was on a box with no client space', async () => {
    const api = fakeApi()

    renderPage(api)

    expect(screen.getByLabelText(fr.admin.eventName)).toBeVisible()
    await waitFor(() => expect(screen.getByText(fr.admin.templateNoneSummary)).toBeVisible())
    expect(api.myLimits).not.toHaveBeenCalled()
  })
})

const aSummary = (overrides: Partial<EventSummaryDto> = {}): EventSummaryDto => ({
  id: 'event-1',
  slug: 'camille-et-sacha',
  name: 'Camille & Sacha',
  status: 'closed',
  photoCount: 42,
  pendingCount: 0,
  publishedCount: 42,
  guestCount: 18,
  usedBytes: 2_400_000,
  createdAt: '2026-06-20T21:04:11.031Z',
  theme: DEFAULT_EVENT_THEME,
  role: 'owner',
  ...overrides,
})

const renderFrom = (api: Api, from?: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/admin/events/new" element={<NewEventPage today={DECEMBER} />} />
      <Route path="/admin/events/:slug/welcome" element={<p>{WELCOME_PAGE}</p>} />
    </Routes>,
    { api, route: from === undefined ? '/admin/events/new' : `/admin/events/new?from=${from}` },
  )

const withEvents = (items: readonly EventSummaryDto[], extra: Partial<Api> = {}) =>
  fakeApi({ listEvents: vi.fn(async () => ({ items })), ...extra })

describe('NewEventPage, starting from one of the host’s own evenings', () => {
  it('offers the evenings they own, and not those they only moderate', async () => {
    renderFrom(
      withEvents([
        aSummary(),
        aSummary({ id: 'e2', slug: 'autre', name: 'Autre', role: 'moderator' }),
      ]),
    )

    const select = await screen.findByLabelText(fr.admin.duplicate.fromLabel)
    const options = Array.from((select as HTMLSelectElement).options).map((o) => o.textContent)
    expect(options).toEqual([fr.admin.duplicate.fromScratch, 'Camille & Sacha'])
  })

  it('offers nothing when they have no evening yet', async () => {
    const api = withEvents([])
    renderFrom(api)

    await waitFor(() => expect(api.listEvents).toHaveBeenCalled())
    await flushPromises()
    expect(screen.queryByLabelText(fr.admin.duplicate.fromLabel)).toBeNull()
  })

  it('says there is nothing to start from when every evening is a moderator’s', async () => {
    renderFrom(withEvents([aSummary({ role: 'moderator' })]))
    await openMore()

    expect(await screen.findByText(fr.admin.duplicate.none)).toBeVisible()
    expect(screen.queryByLabelText(fr.admin.duplicate.fromLabel)).toBeNull()
  })

  it('preselects the evening named in the address, prefills the name and shows what is carried', async () => {
    renderFrom(withEvents([aSummary()]), 'camille-et-sacha')

    expect(await screen.findByLabelText(fr.admin.eventName)).toHaveValue(
      fr.admin.duplicate.copyName('Camille & Sacha'),
    )
    expect(screen.getByLabelText(fr.admin.duplicate.fromLabel)).toHaveValue('camille-et-sacha')
    expect(screen.getByText(fr.admin.duplicate.carried)).toBeVisible()
    expect(screen.getByText(fr.admin.duplicate.notCarried)).toBeVisible()
    // The look comes from the source: no template and no season to choose.
    expect(screen.queryByRole('group', { name: fr.admin.template })).toBeNull()
    expect(screen.getByRole('button', { name: fr.admin.duplicate.submit })).toBeVisible()
  })

  it('cuts a prefilled name at the length the server accepts', async () => {
    renderFrom(withEvents([aSummary({ name: 'x'.repeat(80) })]), 'camille-et-sacha')

    const box = (await screen.findByLabelText(fr.admin.eventName)) as HTMLInputElement
    expect(Array.from(box.value)).toHaveLength(80)
  })

  it('sends the name and the day only, and opens the welcome screen of the copy', async () => {
    const duplicateEvent = vi.fn(async () => anEventDto({ slug: 'la-copie' }))
    const api = withEvents([aSummary()], { duplicateEvent })
    renderFrom(api, 'camille-et-sacha')

    const box = await screen.findByLabelText(fr.admin.eventName)
    await userEvent.clear(box)
    await userEvent.type(box, 'Noces, la suite')
    await userEvent.type(screen.getByLabelText(fr.admin.startsAtLabel), '2026-12-21')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.duplicate.submit }))

    expect(duplicateEvent).toHaveBeenCalledWith('camille-et-sacha', {
      name: 'Noces, la suite',
      startsAt: expect.any(String),
      startTimeKnown: false,
      timeZone: expect.any(String),
    })
    expect(api.createEvent).not.toHaveBeenCalled()
    expect(await screen.findByText(WELCOME_PAGE)).toBeVisible()
  })

  it('keeps the form and says so when the copy could not be finished', async () => {
    const duplicateEvent = vi.fn(async () => {
      throw new ApiError(500, 'event.duplicateFailed')
    })
    renderFrom(withEvents([aSummary()], { duplicateEvent }), 'camille-et-sacha')

    await userEvent.click(await screen.findByRole('button', { name: fr.admin.duplicate.submit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['event.duplicateFailed'])
    expect(screen.getByLabelText(fr.admin.eventName)).toHaveValue(
      fr.admin.duplicate.copyName('Camille & Sacha'),
    )
  })

  it('does not let the form be sent while a ?from= link waits for the list, so no blank event is made', async () => {
    let arrive: (items: { items: readonly EventSummaryDto[] }) => void = () => undefined
    const listEvents = vi.fn(
      () => new Promise<{ items: readonly EventSummaryDto[] }>((resolve) => (arrive = resolve)),
    )
    const api = fakeApi({ listEvents })
    renderFrom(api, 'camille-et-sacha')

    await waitFor(() => expect(listEvents).toHaveBeenCalled())
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Trop vite')
    const press = screen.getByRole('button', { name: fr.admin.create })
    expect(press).toBeDisabled()
    await userEvent.click(press)
    expect(api.createEvent).not.toHaveBeenCalled()

    arrive({ items: [aSummary()] })
    expect(await screen.findByRole('button', { name: fr.admin.duplicate.submit })).toBeEnabled()
  })

  it('takes the copy failure off the screen once the host picks another source', async () => {
    const duplicateEvent = vi.fn(async () => {
      throw new ApiError(500, 'event.duplicateFailed')
    })
    renderFrom(withEvents([aSummary()], { duplicateEvent }), 'camille-et-sacha')
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.duplicate.submit }))
    expect(await screen.findByRole('alert')).toBeVisible()

    await userEvent.selectOptions(
      screen.getByLabelText(fr.admin.duplicate.fromLabel),
      fr.admin.duplicate.fromScratch,
    )

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says so, and stays a plain form, when the address names an evening that is not theirs', async () => {
    renderFrom(withEvents([aSummary()]), 'inconnue')

    expect(await screen.findByText(fr.admin.duplicate.unknownSource)).toBeVisible()
    expect(screen.getByRole('group', { name: fr.admin.template })).toBeVisible()
    expect(screen.getByLabelText(fr.admin.eventName)).toHaveValue('')
  })

  it('goes back to a plain form when the host picks “from scratch”', async () => {
    renderFrom(withEvents([aSummary()]), 'camille-et-sacha')

    await userEvent.selectOptions(
      await screen.findByLabelText(fr.admin.duplicate.fromLabel),
      fr.admin.duplicate.fromScratch,
    )

    expect(screen.getByRole('group', { name: fr.admin.template })).toBeVisible()
    expect(screen.getByRole('button', { name: fr.admin.create })).toBeVisible()
  })

  it('keeps a name the host typed when they change the evening to start from', async () => {
    renderFrom(
      withEvents([aSummary(), aSummary({ id: 'e2', slug: 'autre', name: 'Autre' })]),
      'camille-et-sacha',
    )

    const box = await screen.findByLabelText(fr.admin.eventName)
    await userEvent.clear(box)
    await userEvent.type(box, 'Mon nom')
    await userEvent.selectOptions(screen.getByLabelText(fr.admin.duplicate.fromLabel), 'autre')

    expect(screen.getByLabelText(fr.admin.eventName)).toHaveValue('Mon nom')
  })

  it('follows the evening picked while the name is untouched', async () => {
    renderFrom(withEvents([aSummary(), aSummary({ id: 'e2', slug: 'autre', name: 'Autre' })]))

    await userEvent.selectOptions(
      await screen.findByLabelText(fr.admin.duplicate.fromLabel),
      'autre',
    )

    expect(screen.getByLabelText(fr.admin.eventName)).toHaveValue(
      fr.admin.duplicate.copyName('Autre'),
    )
  })

  it('reads in German', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/admin/events/new" element={<NewEventPage today={DECEMBER} />} />
      </Routes>,
      {
        api: withEvents([aSummary()]),
        route: '/admin/events/new?from=camille-et-sacha',
        locale: 'de',
      },
    )

    expect(await screen.findByRole('button', { name: de.admin.duplicate.submit })).toBeVisible()
  })
})

describe('NewEventPage, the date given at signup', () => {
  const boxed = (firstEventDay: string | null, events: EventSummaryDto[] = []) => {
    const about = anAbout()
    return fakeApi({
      about: vi.fn(async () => anAbout({ features: { ...about.features, siteAdmin: true } })),
      listEvents: vi.fn(async () => ({ items: events })),
      myLimits: vi.fn(async () => ({
        clients: [aClientLimits({ meters: [], firstEventDay })],
      })),
    })
  }
  const dayBox = () => screen.getByLabelText(fr.admin.startsAtLabel)

  it('fills the first evening’s date with it, and sends it', async () => {
    const api = boxed('2027-06-12')
    renderPage(api)

    await waitFor(() => expect(dayBox()).toHaveValue('2027-06-12'))
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Léa et Hugo')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({ startsAt: new Date('2027-06-12T12:00:00').toISOString() }),
    )
  })

  it('leaves the field empty once the host emptied it, and sends no date', async () => {
    const api = boxed('2027-06-12')
    renderPage(api)
    await waitFor(() => expect(dayBox()).toHaveValue('2027-06-12'))

    await userEvent.clear(dayBox())
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Léa et Hugo')
    expect(dayBox()).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({ name: 'Léa et Hugo', wallLanguage: 'fr' })
  })

  it('offers nothing to an account that already has an evening, a shared one included', async () => {
    const api = boxed('2027-06-12', [
      anEventSummary({ slug: 'autre', name: 'La fête d’une amie', role: 'moderator' }),
    ])
    renderPage(api)

    await screen.findByText(fr.admin.duplicate.none)
    await flushPromises()

    expect(dayBox()).toHaveValue('')
  })

  const seasonal = () => screen.queryByTestId('seasonal-ambiances')

  /** A signup read the test lets through when it chooses, as on a slow connection. */
  const held = (firstEventDay: string) => {
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const api = boxed(firstEventDay)
    const answer = api.myLimits
    api.myLimits = vi.fn(async (signal?: AbortSignal) => {
      await gate
      return answer(signal)
    })
    return { api, release }
  }

  it('drops a season’s ambiance picked before the date of another season arrived', async () => {
    const { api, release } = held('2027-06-12')
    renderPage(api)
    const winter = screen.getByRole('radio', { name: fr.admin.themeAmbianceNames.veillee })
    await userEvent.click(winter)
    expect(winter).toBeChecked()

    release()
    await waitFor(() => expect(dayBox()).toHaveValue('2027-06-12'))
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Léa et Hugo')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.create }))

    expect(api.createEvent).toHaveBeenCalledWith({
      name: 'Léa et Hugo',
      startsAt: new Date('2027-06-12T12:00:00').toISOString(),
      startTimeKnown: false,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      wallLanguage: 'fr',
    })
  })

  it('judges the season on the date it filled, not on today', async () => {
    renderPage(boxed('2027-06-12'))
    expect(seasonal()).toBeInTheDocument()

    await waitFor(() => expect(dayBox()).toHaveValue('2027-06-12'))

    expect(seasonal()).not.toBeInTheDocument()
  })

  it('fills nothing while the list of evenings is not in', async () => {
    const api = boxed('2027-06-12')
    api.listEvents = vi.fn(() => new Promise<never>(() => {}))
    renderPage(api)

    await flushPromises()

    expect(api.myLimits).toHaveBeenCalled()
    expect(dayBox()).toHaveValue('')
  })

  it('takes the date from whichever of the account’s clients carries one', async () => {
    const api = boxed(null)
    api.myLimits = vi.fn(async () => ({
      clients: [
        aClientLimits({ id: 'asso', meters: [], firstEventDay: null, role: 'member' }),
        aClientLimits({ id: 'mine', meters: [], firstEventDay: '2027-06-12' }),
      ],
    }))
    renderPage(api)

    await waitFor(() => expect(dayBox()).toHaveValue('2027-06-12'))
  })
})

describe('NewEventPage, a refusal and a stale link are on screen (spec 55, 3.5)', () => {
  const more = () => screen.getByText(fr.admin.moreOptions).closest('details') as HTMLElement
  const submit = () => userEvent.click(screen.getByRole('button', { name: fr.admin.create }))
  const refusing = (status: number, code: string) =>
    fakeApi({ createEvent: vi.fn(() => Promise.reject(new ApiError(status, code))) })

  it.each([
    [409, 'event.slugUnavailable'],
    [400, 'slug.reserved'],
  ] as const)(
    'opens « Plus d’options » and focuses the address on a refusal about it (%i %s)',
    async (status, code) => {
      renderPage(refusing(status, code))
      await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille et Sacha')
      expect(more()).not.toHaveAttribute('open')

      await submit()

      const address = await screen.findByLabelText(fr.admin.slug)
      await waitFor(() => expect(address).toHaveFocus())
      expect(more()).toHaveAttribute('open')
      expect(address).toHaveAccessibleDescription(expect.stringContaining(fr.errors[code]))
      expect(screen.getAllByRole('alert')).toHaveLength(1)
      // It cannot be folded back over the refusal.
      await userEvent.click(screen.getByText(fr.admin.moreOptions))
      expect(more()).toHaveAttribute('open')
    },
  )

  it('lets go of the refusal once the address or the name is changed', async () => {
    renderPage(refusing(409, 'event.slugUnavailable'))
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille et Sacha')
    await submit()
    await screen.findByRole('alert')

    await userEvent.type(screen.getByLabelText(fr.admin.slug), 'x')

    expect(screen.queryByRole('alert')).toBeNull()

    await submit()
    await screen.findByRole('alert')
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'x')

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('brings the address back into focus on a second identical refusal', async () => {
    renderPage(refusing(409, 'event.slugUnavailable'))
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille et Sacha')
    await submit()
    await waitFor(() => expect(screen.getByLabelText(fr.admin.slug)).toHaveFocus())

    await submit()

    await waitFor(() => expect(screen.getByLabelText(fr.admin.slug)).toHaveFocus())
  })

  it('leaves another refusal by the button, with the block folded', async () => {
    renderPage(refusing(409, 'client.ceilingReached'))
    await userEvent.type(screen.getByLabelText(fr.admin.eventName), 'Camille et Sacha')

    await submit()

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(more()).not.toHaveAttribute('open')
  })

  it('says an unknown evening to start from above the kinds, outside the folded block', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/admin/events/new" element={<NewEventPage today={DECEMBER} />} />
      </Routes>,
      { api: fakeApi(), route: '/admin/events/new?from=inconnue' },
    )

    const warning = await screen.findByText(fr.admin.duplicate.unknownSource)
    expect(more()).not.toContainElement(warning)
    const kinds = screen.getByRole('group', { name: fr.admin.template })
    expect(warning.compareDocumentPosition(kinds) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(more()).toHaveAttribute('open')
  })
})
