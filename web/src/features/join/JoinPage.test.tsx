import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { JoinPage } from './JoinPage'
import { readRememberedGuestSession, rememberGuestSession } from '../../lib/guestSession'
import { ApiError } from '../../lib/http'
import { writeJoinNamePrefill } from '../../lib/rsvp/rsvpDevice'
import { fr } from '../../lib/i18n/fr'
import buttonStyles from '../../design-system/components/Button.module.css'
import { DEFAULT_EVENT_THEME } from '../../design-system/eventTheme'
import notice from '../../design-system/components/Notice.module.css'
import { classesOf, cls } from '../../testing/classesOf'
import { openOutbox } from '../../lib/offline/openOutbox'
import {
  aJoinResponse,
  aPrivacyNoticeState,
  aPublicEvent,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import type { JoinResponse } from '../../lib/api/dto'
import { installDialogStub } from '../../testing/dialogStub'

installDialogStub()

/** Stands in for features/guest-upload, so "joined" is observable as a guest sees it. */
const UPLOAD_SCREEN = 'Vos photos sont attendues'

const renderJoin = (route: string, api: Api) =>
  renderWithProviders(
    <Routes>
      <Route path="/join" element={<JoinPage />} />
      <Route path="/join/:code" element={<JoinPage />} />
      <Route path="/e/:slug/upload" element={<h1>{UPLOAD_SCREEN}</h1>} />
    </Routes>,
    { route, api },
  )

describe('JoinPage', () => {
  it('resolves a scanned code without the guest pressing anything', async () => {
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })

    renderJoin('/join/H7K2QM', api)

    expect(await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })).toBeVisible()
    expect(api.join).toHaveBeenCalledWith('H7K2QM', null, undefined, 'fr')
  })

  it('shows the host welcome message as plain text, keeping its line breaks', async () => {
    const api = fakeApi({
      join: vi.fn(async () =>
        aJoinResponse({
          event: aPublicEvent({
            name: 'Kermesse',
            brand: { logoUrl: null, welcomeMessage: '<b>Bienvenue</b>\nUne photo du gâteau ?' },
          }),
        }),
      ),
    })

    renderJoin('/join/H7K2QM', api)

    const greeting = await screen.findByTestId('host-greeting')
    expect(greeting.textContent).toBe('<b>Bienvenue</b>\nUne photo du gâteau ?')
    expect(greeting.querySelector('b')).toBeNull()
    expect(greeting).toHaveAttribute('dir', 'auto')
  })

  it('draws no greeting when the host wrote none', async () => {
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })

    renderJoin('/join/H7K2QM', api)

    await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })
    expect(screen.queryByTestId('host-greeting')).toBeNull()
  })

  it('never offers the name field while a scanned code is being resolved', async () => {
    // The first committed render used to be the code form, so a guest could type a name into
    // a field that the full-screen wait then removed. The field seen from inside the first
    // request is the field a guest could have typed into.
    const seen: boolean[] = []
    const api = fakeApi({
      join: vi.fn(async () => {
        seen.push(screen.queryByLabelText(/Votre prénom/) !== null)
        return aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })
      }),
    })

    renderJoin('/join/H7K2QM', api)

    await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })
    expect(seen).toEqual([false])
  })

  it('says it is working while a scanned code is being resolved', async () => {
    // A guest who scanned a QR code pressed nothing, so an unexplained blank screen
    // reads as a broken link and they put the phone away.
    const api = fakeApi({ join: vi.fn(() => new Promise<JoinResponse>(() => {})) })

    renderJoin('/join/H7K2QM', api)

    expect(await screen.findByRole('status')).toHaveTextContent(fr.join.submitting)
  })

  it('lets a scanned guest in through the seal, the way the upload page sends', async () => {
    renderJoin('/join/H7K2QM', fakeApi())
    await screen.findByLabelText(/Votre prénom/)

    const submit = screen.getByRole('button', { name: fr.join.submit })
    expect(classesOf(submit)).toContain(cls(buttonStyles, 'seal'))
    expect(submit.querySelector(`.${cls(buttonStyles, 'sealDisc')} svg`)).not.toBeNull()
  })

  it('records the name a scanned guest adds, then hands them to the upload screen', async () => {
    const api = fakeApi()
    renderJoin('/join/H7K2QM', api)

    await userEvent.type(await screen.findByLabelText(/Votre prénom/), 'Léa')
    await userEvent.click(screen.getByRole('button', { name: fr.join.submit }))

    await waitFor(() => expect(api.join).toHaveBeenLastCalledWith('H7K2QM', 'Léa', undefined, 'fr'))
    expect(await screen.findByRole('heading', { name: UPLOAD_SCREEN })).toBeVisible()
  })

  it('asks the server nothing more when a scanned guest gives no name', async () => {
    const api = fakeApi()
    renderJoin('/join/H7K2QM', api)

    await userEvent.click(await screen.findByRole('button', { name: fr.join.submit }))

    expect(await screen.findByRole('heading', { name: UPLOAD_SCREEN })).toBeVisible()
    expect(api.join).toHaveBeenCalledTimes(1)
  })

  it('accepts a code typed in the wrong case with a stray dash', async () => {
    // The tolerance is the server's, and the client must not second-guess it: a guest
    // reading a printed card in a dark room typing `h7k-2qm` is the common case, and
    // rejecting it locally is how they give up on the code.
    const api = fakeApi()
    renderJoin('/join', api)

    await userEvent.type(screen.getByLabelText(fr.join.codeLabel), 'h7k-2qm')
    await userEvent.click(screen.getByRole('button', { name: fr.join.submit }))

    expect(api.join).toHaveBeenCalledWith('h7k-2qm', null, undefined, 'fr')
    expect(await screen.findByRole('heading', { name: UPLOAD_SCREEN })).toBeVisible()
  })

  it('keeps an unknown code on screen and editable instead of blaming the guest', async () => {
    const api = fakeApi({
      join: vi.fn(async () => {
        throw new ApiError(404, 'event.notFound')
      }),
    })
    renderJoin('/join', api)

    await userEvent.type(screen.getByLabelText(fr.join.codeLabel), 'ZZZZZZ')
    await userEvent.click(screen.getByRole('button', { name: fr.join.submit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['event.notFound'])
    const field = screen.getByLabelText(fr.join.codeLabel)
    expect(field).toHaveValue('ZZZZZZ')
    expect(field).toBeEnabled()
  })

  it('frames the welcome step’s failure the way the host’s forms frame theirs, not as a bare red line', async () => {
    // The same kind of failure on the guest's phone and on the host's laptop: one look. (A
    // refused code is told on the code box itself, which is the field's own error.)
    let attempt = 0
    const api = fakeApi({
      join: vi.fn(async () => {
        attempt += 1
        if (attempt === 1) return aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })
        throw ApiError.network()
      }),
    })
    renderJoin('/join/H7K2QM', api)

    await userEvent.type(await screen.findByLabelText(/Votre prénom/), 'Léa')
    await userEvent.click(screen.getByRole('button', { name: fr.join.submit }))

    expect(classesOf(await screen.findByRole('alert'))).toContain(cls(notice, 'boxed'))
  })

  it('lets a guest stay anonymous on purpose', async () => {
    const api = fakeApi({ join: vi.fn(async () => aJoinResponse({ displayName: null })) })
    renderJoin('/join', api)

    await userEvent.type(screen.getByLabelText(fr.join.codeLabel), 'H7K2QM')
    // Typed and then abandoned: choosing anonymity is explicit, so it wins over what
    // is left in the field rather than being something the guest has to erase.
    await userEvent.type(screen.getByLabelText(/Votre prénom/), 'Léa')
    await userEvent.click(screen.getByRole('button', { name: fr.join.anonymous }))

    expect(api.join).toHaveBeenCalledWith('H7K2QM', null, undefined, 'fr')
    expect(await screen.findByRole('heading', { name: UPLOAD_SCREEN })).toBeVisible()
  })

  it('never sends the name this device filled in from the invitation when the guest stays anonymous', async () => {
    writeJoinNamePrefill('Camille', '/join/H7K2QM')
    const api = fakeApi({ join: vi.fn(async () => aJoinResponse({ displayName: null })) })
    renderJoin('/join/H7K2QM', api)

    expect(await screen.findByLabelText(/Votre prénom/)).toHaveValue('Camille')
    await userEvent.click(screen.getByRole('button', { name: fr.join.anonymous }))

    expect(await screen.findByRole('heading', { name: UPLOAD_SCREEN })).toBeVisible()
    expect(vi.mocked(api.join).mock.calls.map((call) => call[1])).toEqual([null])
  })

  it('offers nothing to send until a code has been typed, and keeps "stay anonymous" legible', async () => {
    const api = fakeApi()
    renderJoin('/join', api)

    // Both keep their look and say the same thing: they wait for the code, and a press takes the guest to it.
    const submit = screen.getByRole('button', { name: fr.join.submit })
    expect(submit).not.toBeDisabled()
    expect(submit).toHaveAttribute('aria-disabled', 'true')
    // Not `disabled`: faded grey reads as broken, and pressing it takes the guest to the field
    // that is missing.
    const anonymous = screen.getByRole('button', { name: fr.join.anonymous })
    expect(anonymous).not.toBeDisabled()
    expect(anonymous).toHaveAttribute('aria-disabled', 'true')
    // A discreet link, not a second button of the weight of "Rejoindre" (spec 54, 5.12).
    expect(anonymous.className).not.toContain(buttonStyles['button'])

    await userEvent.click(anonymous)

    expect(api.join).not.toHaveBeenCalled()
    expect(screen.getByLabelText(fr.join.codeLabel)).toHaveFocus()

    await userEvent.click(screen.getByLabelText(/Votre prénom/))
    await userEvent.click(submit)
    expect(api.join).not.toHaveBeenCalled()
    expect(screen.getByLabelText(fr.join.codeLabel)).toHaveFocus()
  })

  it('suggests no length for the code: the empty field draws no placeholder', () => {
    // JOIN_CODE_LENGTH is a setting (6 by default, 8 on the hosted instance): six dots would tell a guest
    // holding an eight-character card that they are reading it wrong.
    renderJoin('/join', fakeApi())

    expect(screen.getByLabelText(fr.join.codeLabel)).not.toHaveAttribute('placeholder')
  })

  it("wears the event's own accent on the arrival, as the upload page does", async () => {
    const api = fakeApi({
      join: vi.fn(async () =>
        aJoinResponse({
          event: aPublicEvent({
            name: 'Kermesse',
            theme: { ...DEFAULT_EVENT_THEME, accentHue: 345, ambiance: 'noces' },
          }),
        }),
      ),
    })

    renderJoin('/join/H7K2QM', api)

    const title = await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })
    const surface = title.closest('[data-event-accent]')
    expect(surface).not.toBeNull()
    expect(surface).toHaveAttribute('data-event-accent', '345')
    expect(surface).toHaveAttribute('data-event-ambiance', 'noces')
    expect((surface as HTMLElement).style.getPropertyValue('--accent-hue')).toBe('345')
  })

  it('adds nothing for an event that kept the product accent', async () => {
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })

    renderJoin('/join/H7K2QM', api)

    const title = await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })
    expect(title.closest('[data-event-accent]')).toBeNull()
  })

  it('keeps a scanned guest on the welcome step when recording their name fails', async () => {
    let attempt = 0
    const api = fakeApi({
      join: vi.fn(async () => {
        attempt += 1
        if (attempt === 1) return aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })
        throw ApiError.network()
      }),
    })
    renderJoin('/join/H7K2QM', api)

    await userEvent.type(await screen.findByLabelText(/Votre prénom/), 'Léa')
    await userEvent.click(screen.getByRole('button', { name: fr.join.submit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    // The code has already resolved, so sending them back to type it again would be
    // punishing the guest for the venue's Wi-Fi.
    expect(screen.getByRole('heading', { name: fr.join.welcome('Kermesse') })).toBeVisible()
  })

  it('hands a scanned guest who wants no name straight to the upload screen', async () => {
    // The code has already resolved on mount, so there is nothing left to ask the
    // server: a guest who chooses anonymity here should not pay a second round trip
    // for it on venue Wi-Fi.
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })
    renderJoin('/join/H7K2QM', api)
    await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })

    await userEvent.click(screen.getByRole('button', { name: fr.join.anonymous }))

    expect(api.join).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('heading', { name: UPLOAD_SCREEN })).toBeVisible()
  })

  it('sends a code read wrong across a room to the server exactly as typed', async () => {
    // The alphabet is Crockford base32: the server maps I and L to 1 and O to 0,
    // because a guest reading a projected code from the back of a room types the glyph
    // they see. Normalising or rejecting it here is how that mapping stops working.
    const api = fakeApi()
    renderJoin('/join', api)

    await userEvent.type(screen.getByLabelText(fr.join.codeLabel), 'HOIK2L')
    await userEvent.click(screen.getByRole('button', { name: fr.join.submit }))

    expect(api.join).toHaveBeenCalledWith('HOIK2L', null, undefined, 'fr')
    expect(await screen.findByRole('heading', { name: UPLOAD_SCREEN })).toBeVisible()
  })

  it('still says something useful when the failure is not one the server described', async () => {
    const api = fakeApi({
      join: vi.fn(async () => {
        throw new Error('boom')
      }),
    })
    renderJoin('/join', api)

    await userEvent.type(screen.getByLabelText(fr.join.codeLabel), 'H7K2QM')
    await userEvent.click(screen.getByRole('button', { name: fr.join.submit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.unknown)
  })
})

/** What a browser answers when the page is running from the home-screen icon. */
const asInstalledApp = (): void => {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('display-mode: standalone'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  )
}

const aPendingPhoto = (slug: string) => ({
  slug,
  bytes: new Uint8Array([0xff, 0xd8, 0xff]).buffer,
  fileName: 'avant.jpg',
  fileType: 'image/jpeg',
  caption: null,
  missionId: null,
})

const havingJoined = (slug: string): void => {
  rememberGuestSession({
    event: aPublicEvent({ slug, name: 'Kermesse' }),
    displayName: 'Léa',
    privacyNotice: aPrivacyNoticeState(),
  })
  // The tab is gone; the device remembers.
  sessionStorage.clear()
}

describe('JoinPage: the installed app reopens the event (A1)', () => {
  it('goes straight back to the event the phone joined last, asking the server nothing', async () => {
    havingJoined('kermesse')
    asInstalledApp()
    const api = fakeApi()

    renderJoin('/join', api)

    expect(await screen.findByRole('heading', { name: UPLOAD_SCREEN })).toBeVisible()
    expect(api.join).not.toHaveBeenCalled()
  })

  it('stays an empty code entry in an ordinary browser tab', () => {
    // A guest typing tomorrow's code in a tab must not be carried to last night's event.
    havingJoined('kermesse')

    renderJoin('/join', fakeApi())

    expect(screen.getByLabelText(fr.join.codeLabel)).toHaveValue('')
  })

  it('asks for a code when the installed app has nothing remembered', () => {
    asInstalledApp()

    renderJoin('/join', fakeApi())

    expect(screen.getByLabelText(fr.join.codeLabel)).toHaveValue('')
  })

  it('prefers a scanned code over what it remembers', async () => {
    havingJoined('kermesse')
    asInstalledApp()
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Gala' }) })),
    })

    renderJoin('/join/H7K2QM', api)

    expect(await screen.findByRole('heading', { name: fr.join.welcome('Gala') })).toBeVisible()
    expect(api.join).toHaveBeenCalledWith('H7K2QM', null, undefined, 'fr')
  })
})

describe('JoinPage: a way out of the wrong event (A10)', () => {
  it('goes back to an empty code entry and forgets the event it had just resolved', async () => {
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })
    renderJoin('/join/H7K2QM', api)
    await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })

    await userEvent.click(screen.getByRole('button', { name: fr.join.notYourEvening }))

    await userEvent.click(await screen.findByRole('button', { name: fr.join.leaveConfirm }))

    expect(await screen.findByLabelText(fr.join.codeLabel)).toHaveValue('')
    expect(readRememberedGuestSession()).toBeNull()
    expect(api.join).toHaveBeenCalledTimes(1)
  })

  it('takes the photos waiting on this phone for that event with it (QUAL-06)', async () => {
    const store = await openOutbox()
    await store.add(aPendingPhoto('camille-et-sacha'), 1)
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })
    renderJoin('/join/H7K2QM', api)
    await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })

    await userEvent.click(screen.getByRole('button', { name: fr.join.notYourEvening }))

    await userEvent.click(await screen.findByRole('button', { name: fr.join.leaveConfirm }))

    await waitFor(async () => expect(await store.list('camille-et-sacha')).toEqual([]))
  })

  it('does not offer it while the code is still being resolved or typed', () => {
    renderJoin('/join', fakeApi())

    expect(screen.queryByRole('button', { name: fr.join.notYourEvening })).toBeNull()
  })
})

describe('JoinPage: a code that opens nothing (A9)', () => {
  it('says the evening may not be open yet, or may be over, and what to do', async () => {
    const api = fakeApi({
      join: vi.fn(async () => {
        throw new ApiError(404, 'event.notFound')
      }),
    })
    renderJoin('/join/H7K2QM', api)

    const hint = await screen.findByText(fr.join.notOpenHint)
    // Spec 55, 4.6: said whatever the code is, so it tells nothing about it.
    expect(screen.getByText(fr.join.albumHint)).toBeVisible()
    expect(hint).toBeVisible()
    // The dead album's carton in small: the moon and the rule sit with the line.
    expect(hint.parentElement?.querySelector('[data-ornament]')).not.toBeNull()
    // Still the code box, still editable: one answer for every cause, so nothing more specific.
    expect(screen.getByLabelText(fr.join.codeLabel)).toHaveValue('H7K2QM')
  })

  it('says nothing of the kind for a failure that is the network’s', async () => {
    const api = fakeApi({
      join: vi.fn(async () => {
        throw ApiError.network()
      }),
    })
    renderJoin('/join/H7K2QM', api)

    await screen.findByRole('alert')
    expect(screen.queryByText(fr.join.notOpenHint)).toBeNull()
  })
})

describe('JoinPage: the organiser’s way in (H1)', () => {
  it('links the code entry to the sign-in page, and asks the server nothing for it', () => {
    const api = fakeApi()
    renderJoin('/join', api)

    expect(screen.getByRole('link', { name: fr.join.organiserLink })).toHaveAttribute(
      'href',
      '/login',
    )
    expect(api.session).not.toHaveBeenCalled()
    expect(api.join).not.toHaveBeenCalled()
  })
})

describe('JoinPage: the first name taken from the invitation (spec 30, section 9.1)', () => {
  afterEach(() => {
    window.sessionStorage.clear()
  })

  it('offers the first name this device gave on the invitation, editable, and clears it once read', async () => {
    window.sessionStorage.setItem(
      'eventslide.joinNamePrefill',
      JSON.stringify({ code: 'H7K2QM', name: 'Léa', at: Date.now() }),
    )
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })
    renderJoin('/join/H7K2QM', api)

    await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })
    const field = screen.getByLabelText(/Votre prénom/)
    expect(field).toHaveValue('Léa')
    await userEvent.clear(field)
    await userEvent.type(field, 'Léa M.')
    expect(window.sessionStorage.getItem('eventslide.joinNamePrefill')).toBeNull()
  })

  it('offers nothing when the device holds no name', () => {
    renderJoin('/join', fakeApi())

    expect(screen.getByLabelText(/Votre prénom/)).toHaveValue('')
  })

  it('does not offer a name given for another event’s link', async () => {
    window.sessionStorage.setItem(
      'eventslide.joinNamePrefill',
      JSON.stringify({ code: 'ZZZZZZ', name: 'Léa', at: Date.now() }),
    )
    const api = fakeApi({
      join: vi.fn(async () => aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) })),
    })
    renderJoin('/join/H7K2QM', api)

    await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })
    expect(screen.getByLabelText(/Votre prénom/)).toHaveValue('')
  })
})

describe('JoinPage, the carton (spec 42)', () => {
  const welcomed = async (event: Parameters<typeof aPublicEvent>[0]) => {
    const api = fakeApi({ join: vi.fn(async () => aJoinResponse({ event: aPublicEvent(event) })) })
    renderJoin('/join/H7K2QM', api)
    return screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })
  }

  it('draws no date when the host gave no start', async () => {
    await welcomed({ name: 'Kermesse' })

    expect(document.querySelector('[class*="date"]')).toBeNull()
  })

  it('draws the day of the start when there is one, in the reader’s language', async () => {
    await welcomed({ name: 'Kermesse', startsAt: '2026-12-13T19:00:00Z' })

    expect(document.querySelector('[class*="date"]')).toHaveTextContent(/décembre 2026/)
  })

  it('reads that day in the evening’s zone, never the guest’s (spec 54)', async () => {
    // 19:00 UTC on the 13th is already the 14th in Auckland.
    await welcomed({
      name: 'Kermesse',
      startsAt: '2026-12-13T19:00:00Z',
      timeZone: 'Pacific/Auckland',
    })

    expect(document.querySelector('[class*="date"]')).toHaveTextContent('lundi 14 décembre 2026')
  })

  it('reads the title as it always was and draws the eyebrow and the name apart from it', async () => {
    const heading = await welcomed({ name: 'Kermesse' })

    expect(heading).toHaveTextContent(fr.join.welcome('Kermesse'))
    const drawn = document.querySelector('[aria-hidden="true"] > p')
    expect(drawn).toHaveTextContent(fr.carton.eyebrowWelcome)
    expect(drawn?.parentElement).toHaveTextContent('Kermesse')
  })

  it('draws the host’s logo in the medallion, named, and the initials otherwise', async () => {
    const logoUrl = `/api/events/kermesse/logo/${'a'.repeat(64)}`
    await welcomed({ name: 'Kermesse', brand: { logoUrl, welcomeMessage: null } })

    expect(screen.getByRole('img', { name: fr.join.logoAlt('Kermesse') })).toHaveAttribute(
      'src',
      logoUrl,
    )
  })
})

describe('JoinPage: a right code on an event that has not opened (G8b)', () => {
  const notOpenYet = (details: Record<string, unknown> = {}) =>
    vi.fn(async () => {
      throw new ApiError(404, 'event.notOpenYet', details)
    })

  it('says so calmly, with no red field error and no button that leads nowhere', async () => {
    const api = fakeApi({ join: notOpenYet() })
    renderJoin('/join/H7K2QM', api)

    expect(await screen.findByRole('heading', { name: fr.join.notOpenYetTitle })).toBeVisible()
    expect(screen.getByText(fr.join.notOpenYetLater)).toBeVisible()
    expect(screen.queryByText(fr.errors['event.notFound'])).toBeNull()
    expect(screen.queryByRole('button', { name: fr.join.submit })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.join.anonymous })).toBeNull()
    expect(screen.queryByLabelText(fr.join.codeLabel)).toBeNull()
  })

  it('names the scheduled opening when the server gave one', async () => {
    const api = fakeApi({ join: notOpenYet({ opensAt: '2026-12-21T15:00:00.000Z' }) })
    renderJoin('/join/H7K2QM', api)

    const line = await screen.findByText(/Ouverture prévue/)
    expect(line).toBeVisible()
    expect(line.textContent).toMatch(/21/)
  })

  it('asks the server again on "Réessayer", and welcomes the guest once the event is open', async () => {
    const join = vi
      .fn<Api['join']>()
      .mockRejectedValueOnce(new ApiError(404, 'event.notOpenYet'))
      .mockResolvedValueOnce(aJoinResponse({ event: aPublicEvent({ name: 'Kermesse' }) }))
    renderJoin('/join/H7K2QM', fakeApi({ join }))

    await userEvent.click(await screen.findByRole('button', { name: fr.join.tryAgain }))

    expect(await screen.findByRole('heading', { name: fr.join.welcome('Kermesse') })).toBeVisible()
    expect(join).toHaveBeenCalledTimes(2)
  })

  it('goes back to an empty code entry with "Saisir un autre code"', async () => {
    renderJoin('/join/H7K2QM', fakeApi({ join: notOpenYet() }))

    await userEvent.click(await screen.findByRole('button', { name: fr.join.otherCode }))

    expect(await screen.findByLabelText(fr.join.codeLabel)).toHaveValue('')
    expect(screen.queryByRole('heading', { name: fr.join.notOpenYetTitle })).toBeNull()
  })
})

describe('the first name has a limit the guest sees before sending', () => {
  /** The server's figure, read from the domain: the field must stop where the server refuses. */
  const server = readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../../src/domain/guests/displayName.ts',
    ),
    'utf8',
  )
  const serverMax = Number(/const MAX_LENGTH = (\d+)/.exec(server)?.[1])

  it('says the limit under the field and stops the name there', async () => {
    const join = vi.fn<Api['join']>(async () => aJoinResponse({}))
    renderJoin('/join', fakeApi({ join }))
    const field = screen.getByLabelText(fr.join.nameLabel, { exact: false })

    expect(field).toHaveAccessibleDescription(fr.join.nameHint(serverMax))
    expect(fr.join.nameHint(serverMax)).toContain(String(serverMax))

    await userEvent.type(screen.getByLabelText(fr.join.codeLabel), 'H7K2QM')
    // 130 characters: past the field's limit and past the request's own bound.
    await userEvent.type(field, 'a'.repeat(130))
    await userEvent.click(screen.getByRole('button', { name: fr.join.submit }))

    expect(field).toHaveValue('a'.repeat(serverMax))
    await waitFor(() =>
      expect(join).toHaveBeenCalledWith('H7K2QM', 'a'.repeat(serverMax), undefined, 'fr'),
    )
  })

  it('counts an emoji as one character, as the server does, and never cuts one in two', async () => {
    renderJoin('/join', fakeApi())
    const field = screen.getByLabelText(fr.join.nameLabel, { exact: false })

    await userEvent.click(field)
    await userEvent.paste('🎉'.repeat(serverMax + 3))

    expect(field).toHaveValue('🎉'.repeat(serverMax))
  })
})
