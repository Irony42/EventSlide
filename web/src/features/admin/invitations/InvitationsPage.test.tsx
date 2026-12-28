import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../../lib/http'
import { en } from '../../../lib/i18n/en'
import { fr } from '../../../lib/i18n/fr'
import {
  aGuestInviteHost,
  aRsvpSettings,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import type { Api } from '../../../lib/api/client'
import type { EventDateNoticeDto, GuestInviteDto } from '../../../lib/api/dto'
import { formatDateTime } from '../../../lib/format'
import { useNavigationType } from 'react-router-dom'
import { layOutCards } from '../../../testing/cardLayout'
import { deferred } from '../../../testing/deferred'
import { Outlet, Route, Routes } from 'react-router-dom'
import { InvitationsPage } from './InvitationsPage'
import { evictLocale, localeLoaders } from '../../../lib/i18n/localeTables'
import { TRANSLATIONS, registerAllTables } from '../../../lib/i18n/testing/allTables'
import type { UiText } from '../../../lib/i18n/translations'
import { holdTimers, passTime } from '../../../testing/fakeTime'
import { flushPromises } from '../../../testing/flushPromises'

const text = fr.guestInvite.host

/** The table writes French with no-break spaces, which Testing Library has already folded in the DOM. */
const NBSP = String.fromCodePoint(0x00a0)
const plain = (sentence: string): string => sentence.replaceAll(String.fromCodePoint(0x00a0), ' ')

const BLANK: GuestInviteDto = aGuestInviteHost({
  configured: false,
  url: null,
  title: null,
  startsAt: null,
  endsAt: null,
  timeZone: null,
  venueName: null,
  address: null,
  message: null,
  language: 'fr',
  defaultStartsAt: null,
})
const ON = aGuestInviteHost({ enabled: true })

const render = (api: Api, locale: 'fr' | 'en' = 'fr', search = '') =>
  renderWithProviders(<InvitationsPage />, {
    api,
    route: `/admin/events/camille-et-sacha/invitations${search}`,
    path: '/admin/events/:slug/invitations',
    locale,
  })

/** A text matcher for an element whose own text starts with the sentence (it ends in a button). */
const startingWith =
  (sentence: string) =>
  (content: string): boolean =>
    plain(content).startsWith(plain(sentence))

/** The browser is in Paris, so a typed time is Paris time unless the host says otherwise. */
const browserIn = (timeZone: string) =>
  vi
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions)

const answering = (invite: GuestInviteDto, extra: Partial<Api> = {}): Api =>
  fakeApi({ guestInvite: vi.fn(async () => ({ guestInvite: invite })), ...extra })

/** A change in the form: the text is saved as it is typed, there is no button to press. */
const touch = (form: HTMLElement) =>
  userEvent.type(within(form).getByLabelText(new RegExp(`^${text.titleLabel}`)), '!')

/** Opens the folded group of the address, the word and the language. */
const openMore = () => userEvent.click(screen.getByText(text.moreTitle))

/** Opens « Plus » in the link's bar and presses one of its acts, once the act is offered. */
const chooseInMore = async (name: string) => {
  const more = await screen.findByRole('button', { name: text.more })
  await userEvent.click(more)
  await userEvent.click(await screen.findByRole('button', { name }))
}
const statusBar = () => screen.getByRole('region', { name: text.statusBarLabel })
const activateNow = () => within(statusBar()).getByRole('button', { name: text.activate })
const activateButton = async () => {
  await screen.findByRole('region', { name: text.statusBarLabel })
  return activateNow()
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('InvitationsPage', () => {
  it('writes nothing until every language table is in, because the card is made in the invitation language', async () => {
    // The card, its image and its e-mail call `translationsFor(lang)` at once: a German invitation
    // read before the German table arrived would be written in French.
    const real = { ...localeLoaders }
    const held = deferred<UiText>()
    evictLocale('de')
    localeLoaders.de = () => held.promise
    try {
      const guestInvite = vi.fn(async () => ({ guestInvite: ON }))
      render(answering(ON, { guestInvite }))

      await flushPromises()
      expect(screen.getByRole('status')).toHaveTextContent(fr.admin.eventLoading)
      expect(guestInvite).not.toHaveBeenCalled()

      held.resolve(TRANSLATIONS.de)
      await waitFor(() => expect(guestInvite).toHaveBeenCalled())
    } finally {
      Object.assign(localeLoaders, real)
      registerAllTables()
    }
  })

  it('says the invitations are on their way while the answers are', () => {
    render(fakeApi({ getEvent: vi.fn(() => new Promise<never>(() => undefined)) }))

    expect(screen.getByRole('status')).toHaveTextContent(fr.admin.eventLoading)
  })

  it('offers the way out, and a retry, when the event could not be read', async () => {
    render(
      fakeApi({
        getEvent: vi.fn(async () => {
          throw ApiError.network()
        }),
      }),
    )

    expect(await screen.findByRole('button', { name: fr.app.retry })).toBeVisible()
  })

  it('tells a moderator that only the owner writes the invitation, and asks the server nothing', async () => {
    const api = fakeApi({ getEvent: vi.fn(async () => anEventDto({ role: 'moderator' })) })
    render(api)

    expect(await screen.findByText(text.ownerOnly)).toBeVisible()
    expect(api.guestInvite).not.toHaveBeenCalled()
    expect(screen.queryByRole('form')).toBeNull()
  })

  it('names the event in the trail and the page in its heading', async () => {
    render(answering(BLANK))

    expect(await screen.findByRole('heading', { level: 1, name: text.title })).toBeVisible()
    expect(screen.getByRole('navigation', { name: fr.admin.breadcrumbLabel })).toHaveTextContent(
      'Camille & Sacha',
    )
  })

  describe('the invitation not yet written', () => {
    it('starts from the event’s own name as a hint', async () => {
      render(answering(BLANK))

      const form = await screen.findByRole('form', { name: text.formTitle })
      expect(within(form).getByLabelText(new RegExp(`^${text.titleLabel}`))).toHaveValue('')
      expect(within(form).getByText(plain(text.titleHint('Camille & Sacha')))).toBeVisible()
      await openMore()
      expect(within(form).getByText(text.addressWarning)).toBeVisible()
    })

    it('keeps the link panel to one button, which waits for a saved date', async () => {
      render(answering(BLANK))

      const activate = await activateButton()
      expect(activate).toBeDisabled()
      // The panel beside says what to do once; the bar does not repeat it.
      expect(screen.queryByText(text.activateNeedsDate)).toBeNull()
      expect(screen.getAllByText(text.locked)).toHaveLength(1)
      expect(screen.getByText(text.statusOff)).toBeVisible()
    })

    it('reads the preparation checklist again once the link is on, so the bar does not stay at « to do »', async () => {
      const reload = vi.fn()
      const enable = vi.fn(async () => ({ guestInvite: ON }))
      const dated = aGuestInviteHost({ enabled: false })
      renderWithProviders(
        <Routes>
          <Route element={<Outlet context={{ preparation: { reload } }} />}>
            <Route path="/admin/events/:slug/invitations" element={<InvitationsPage />} />
          </Route>
        </Routes>,
        {
          api: answering(dated, { enableGuestInvite: enable }),
          route: '/admin/events/camille-et-sacha/invitations',
        },
      )

      const activate = await activateButton()
      expect(reload).not.toHaveBeenCalled()
      await userEvent.click(activate)

      await waitFor(() => expect(reload).toHaveBeenCalled())
    })

    it('offers to switch on from the locked panel once the evening is dated', async () => {
      render(answering(aGuestInviteHost({ enabled: false })), 'fr', '?panel=partage')

      const panel = (await screen.findByText(text.locked)).closest('[role="status"]') as HTMLElement
      expect(within(panel).getByRole('button', { name: text.activate })).toBeVisible()
      expect(within(panel).queryByRole('button', { name: text.lockedDateFocus })).toBeNull()
      expect(within(panel).getByText(text.lockedStepDate)).toHaveAttribute('data-done', 'true')
    })

    it('locks the panel with the two steps and the action of the first, and leaves the four tabs to look at', async () => {
      render(answering(BLANK), 'fr', '?panel=partage')

      expect(await screen.findByText(text.locked)).toBeVisible()
      expect(screen.getByRole('tabpanel')).toHaveTextContent(text.shareLocked)
      const panel = screen.getByText(text.locked).closest('[role="status"]') as HTMLElement
      expect(within(panel).getByText(text.lockedStepDate)).toBeVisible()
      expect(within(panel).getByText(text.lockedStepActivate)).toBeVisible()
      for (const name of [text.tabPrint, text.tabImage, text.tabEmail, text.tabGuest]) {
        expect(screen.getByRole('tab', { name })).not.toHaveAttribute('aria-disabled')
      }
      await userEvent.click(within(panel).getByRole('button', { name: text.lockedDateFocus }))
      await waitFor(() =>
        expect(screen.getByLabelText(new RegExp(`^${fr.eveningDate.dayLabel}`))).toHaveFocus(),
      )
    })
  })

  describe('saving', () => {
    it('sends the text and the language, and no date: the date is the evening’s', async () => {
      const save = vi.fn(async () => ({ guestInvite: aGuestInviteHost() }))
      render(answering(BLANK, { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })

      await userEvent.type(
        within(form).getByLabelText(new RegExp(`^${text.titleLabel}`)),
        'Léa fête',
      )
      await userEvent.type(
        within(form).getByLabelText(new RegExp(`^${text.venueLabel}`)),
        'La Guinguette',
      )
      await waitFor(() => expect(save).toHaveBeenCalled())
      expect(save).toHaveBeenCalledWith('camille-et-sacha', {
        title: 'Léa fête',
        venueName: 'La Guinguette',
        address: null,
        message: null,
        language: 'fr',
        practicalInfo: [],
        addressAfterReply: false,
      })
      expect(await screen.findByText(text.savedAuto)).toBeVisible()
    })

    it('says in words what the server refused, by its code', async () => {
      const save = vi.fn(async () => {
        throw new ApiError(400, 'guestInvite.titleTooLong')
      })
      render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })

      await touch(form)

      const title = within(form).getByLabelText(/^Titre/)
      await waitFor(() => expect(title).toHaveAttribute('aria-invalid', 'true'))
      expect(title).toHaveAccessibleDescription(
        new RegExp(plain(fr.errors['guestInvite.titleTooLong']).slice(0, 12)),
      )
      expect(screen.queryByText(text.savedAuto)).toBeNull()
    })

    it('says it is saving while the host types, then that it is saved, and the form never has a Save button', async () => {
      render(answering(aGuestInviteHost()))
      const form = await screen.findByRole('form', { name: text.formTitle })
      expect(within(form).queryByRole('button', { name: /^Enregistrer$/ })).toBeNull()

      await touch(form)
      expect(screen.getByText(text.saving)).toBeVisible()
      expect(await screen.findByText(text.savedAuto)).toBeVisible()

      await touch(form)
      expect(screen.queryByText(text.savedAuto)).toBeNull()
    })

    it('puts what is typed on the preview at once, before anything is saved', async () => {
      render(answering(ON, { saveGuestInvite: vi.fn(() => new Promise<never>(() => undefined)) }))
      const form = await screen.findByRole('form', { name: text.formTitle })

      await userEvent.type(within(form).getByLabelText(new RegExp(`^${text.titleLabel}`)), ' Bis')

      expect(document.querySelector('[data-format]')).toHaveTextContent('Léa fête ses 40 ans Bis')
    })

    it('shows the guest page from what is typed, in a frame the keyboard and the pointer cannot press', async () => {
      render(answering(ON, { saveGuestInvite: vi.fn(() => new Promise<never>(() => undefined)) }))
      const form = await screen.findByRole('form', { name: text.formTitle })
      await userEvent.type(within(form).getByLabelText(new RegExp(`^${text.titleLabel}`)), ' Bis')
      await userEvent.click(screen.getByRole('button', { name: new RegExp(fr.rsvp.host.title) }))

      const frame = screen.getByRole('group', { name: text.guestPreviewLabel })
      expect(frame).toHaveTextContent('Léa fête ses 40 ans Bis')
      expect(frame.querySelector('[inert]')).not.toBeNull()
      // Spec 42: it wears the event's look as a preview, so the host's own page is not re-skinned.
      expect(frame.querySelector('article')).toHaveAttribute('data-template-preview')
    })

    it('holds the phone to its own width, so a big screen does not leave the page in a corner of it', async () => {
      render(answering(ON))
      await screen.findByRole('form', { name: text.formTitle })
      await userEvent.click(screen.getByRole('button', { name: new RegExp(fr.rsvp.host.title) }))

      const frame = screen.getByRole('group', { name: text.guestPreviewLabel })
      const box = frame.closest<HTMLElement>('[style*="--ratio-w"]')
      expect(box?.style.getPropertyValue('--max-w')).toBe('375px')
    })

    it('sends what is still waiting when the page is left before the pause is over', async () => {
      const save = vi.fn(async () => ({ guestInvite: aGuestInviteHost() }))
      const view = render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })
      await touch(form)
      expect(save).not.toHaveBeenCalled()

      view.unmount()

      expect(save).toHaveBeenCalledWith(
        'camille-et-sacha',
        expect.objectContaining({ title: 'Léa fête ses 40 ans!' }),
      )
    })

    it('does not say "saved" while a key typed during a request is still waiting', async () => {
      let finish: () => void = () => undefined
      const save = vi.fn(
        () =>
          new Promise<{ guestInvite: GuestInviteDto }>((resolve) => {
            finish = () => resolve({ guestInvite: aGuestInviteHost() })
          }),
      )
      render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })
      await touch(form)
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))

      await touch(form)
      finish()

      await waitFor(() => expect(screen.getByText(text.saving)).toBeVisible())
      expect(screen.queryByText(text.savedAuto)).toBeNull()
    })

    it('says the last change was not saved, and tries again on request', async () => {
      const save = vi
        .fn<Api['saveGuestInvite']>()
        .mockRejectedValueOnce(ApiError.network())
        .mockResolvedValue({ guestInvite: aGuestInviteHost() })
      render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })
      await touch(form)

      await userEvent.click(await screen.findByRole('button', { name: text.saveRetry }))

      expect(await screen.findByText(text.savedAuto)).toBeVisible()
      expect(save).toHaveBeenCalledTimes(2)
    })

    it('counts the host’s word against the 500', async () => {
      render(answering(aGuestInviteHost({ message: 'Apéro' })))
      await screen.findByRole('form', { name: text.formTitle })
      await openMore()

      expect(
        await screen.findByText(plain(`${text.messageCount(5, 500)} · ${text.lineCount(1, 8)}`)),
      ).toBeVisible()
    })
  })

  describe('mistakes', () => {
    it.each([
      ['title', 'guestInvite.titleTooLong', /^Titre/],
      ['venue', 'guestInvite.venueTooLong', /^Lieu/],
      ['address', 'guestInvite.addressTooLong', /^Adresse/],
      ['message', 'guestInvite.messageTooLong', /^Votre mot/],
    ] as const)(
      'ties the server’s refusal of the %s to that field, which says it is invalid and takes the focus',
      async (_name, code, label) => {
        const save = vi.fn(async () => {
          throw new ApiError(400, code)
        })
        render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
        const form = await screen.findByRole('form', { name: text.formTitle })

        await touch(form)

        const field = within(form).getByLabelText(label)
        await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'))
        expect(field).toHaveAccessibleDescription(new RegExp(plain(fr.errors[code]).slice(0, 12)))
      },
    )

    it('says in the box above the button what is about no field: a language, a refusal of the whole', async () => {
      const save = vi.fn(async () => {
        throw new ApiError(400, 'guestInvite.badTimeZone')
      })
      render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })

      await touch(form)

      expect(await screen.findByRole('alert')).toHaveTextContent(
        fr.errors['guestInvite.badTimeZone'],
      )
      expect(form.querySelector('[aria-invalid="true"]')).toBeNull()
    })

    it('clears the error as soon as the host types again', async () => {
      render(
        answering(aGuestInviteHost(), {
          saveGuestInvite: vi.fn(async () => {
            throw new ApiError(400, 'guestInvite.titleTooLong')
          }),
        }),
      )
      const form = await screen.findByRole('form', { name: text.formTitle })
      await touch(form)
      const title = within(form).getByLabelText(/^Titre/)
      await waitFor(() => expect(title).toHaveAttribute('aria-invalid', 'true'))

      await userEvent.type(title, 'x')

      expect(title).not.toHaveAttribute('aria-invalid', 'true')
    })

    it('refuses a third line of address and a ninth of word without asking the server', async () => {
      const save = vi.fn()
      render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })
      fireEvent.change(within(form).getByLabelText(/^Adresse/), { target: { value: 'a\nb\nc' } })

      await touch(form)

      const address = within(form).getByLabelText(/^Adresse/)
      await waitFor(() => expect(address).toHaveAttribute('aria-invalid', 'true'))
      expect(address).toHaveAccessibleDescription(
        new RegExp(fr.errors['guestInvite.addressTooManyLines']),
      )
      expect(save).not.toHaveBeenCalled()
    })

    it('sends one request at a time: a change made while one is on its way goes after it', async () => {
      let finish: () => void = () => undefined
      const save = vi.fn(
        () =>
          new Promise<{ guestInvite: GuestInviteDto }>((resolve) => {
            finish = () => resolve({ guestInvite: aGuestInviteHost() })
          }),
      )
      render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })
      await touch(form)
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))

      holdTimers()
      await touch(form)
      await passTime(600)
      expect(save).toHaveBeenCalledTimes(1)
      finish()

      await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
      expect(save).toHaveBeenLastCalledWith(
        'camille-et-sacha',
        expect.objectContaining({ title: 'Léa fête ses 40 ans!!' }),
      )
    })

    it('has an address of two rows and a word of eight, and counts the lines', async () => {
      render(answering(aGuestInviteHost({ address: 'a\nb', message: 'x\ny\nz' })))
      const form = await screen.findByRole('form', { name: text.formTitle })
      await openMore()

      expect(within(form).getByLabelText(/^Adresse/)).toHaveAttribute('rows', '2')
      expect(within(form).getByLabelText(/^Votre mot/)).toHaveAttribute('rows', '8')
      expect(within(form).getByText(new RegExp(plain(text.lineCount(3, 8))))).toBeVisible()
    })
  })

  describe('the evening’s date (spec 54)', () => {
    // Before the party of these tests: once its day is behind, the page says other things.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T18:00:00.000Z') })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    const date = fr.eveningDate
    const DATED = anEventDto({
      startsAt: '2027-12-11T18:00:00.000Z',
      startTimeKnown: true,
      timeZone: 'Europe/Paris',
    })
    const dated = (extra: Partial<Api> = {}, event = DATED): Api =>
      answering(aGuestInviteHost(), { getEvent: vi.fn(async () => event), ...extra })
    const day = async () => {
      const form = await screen.findByRole('form', { name: text.formTitle })
      return within(form).getByLabelText(new RegExp(`^${date.dayLabel}`))
    }
    const moveTo = async (value: string) => fireEvent.change(await day(), { target: { value } })
    const notice = (
      willMail: number,
      reason: EventDateNoticeDto['reason'] = null,
      sendsAt: string | null = null,
    ) => vi.fn(async () => ({ willMail, reason, sendsAt }))
    const pageLeaves = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    const press = () => userEvent.click(screen.getByRole('button', { name: date.save }))

    it('shows the date on the clock of the venue, wherever the host is', async () => {
      browserIn('Asia/Tokyo')
      render(dated())

      expect(await day()).toHaveValue('2027-12-11')
      expect(screen.getByLabelText(new RegExp(`^${date.timeLabel}`))).toHaveValue('19:00')
      expect(screen.getByText(startingWith(date.zone('Europe/Paris')))).toBeVisible()
    })

    it('saves nothing while the host types or leaves a field, only on their press', async () => {
      const setEventDate = vi.fn(async () => anEventDto({ ...DATED }))
      const api = dated({ setEventDate })
      render(api)
      await day()
      holdTimers()
      await userEvent.click(await day())
      await moveTo('2027-12-18')
      await userEvent.tab()
      await userEvent.click(document.body)
      await passTime(600)
      expect(setEventDate).not.toHaveBeenCalled()
      expect(api.saveGuestInvite).not.toHaveBeenCalled()

      await press()

      expect(setEventDate).toHaveBeenCalledWith('camille-et-sacha', {
        startsAt: '2027-12-18T18:00:00.000Z',
        startTimeKnown: true,
        timeZone: 'Europe/Paris',
        endsAt: null,
      })
      expect(await screen.findByText(date.saved)).toBeVisible()
      // The invitation reads the evening's date: it is asked again.
      expect(api.guestInvite).toHaveBeenCalledTimes(2)
    })

    it('says who will be written to, on the button and beside it, before the press', async () => {
      render(dated({ eventDateNotice: notice(3) }))

      await moveTo('2027-12-18')

      expect(await screen.findByRole('button', { name: date.saveAndTell(3) })).toBeEnabled()
      expect(screen.getByText(plain(date.willMail(3)))).toBeVisible()
    })

    it.each([
      ['the cap of three change mails is reached', notice(0, 'capReached'), date.capReached],
      ['nobody left an address', notice(0, 'noAddress'), date.nobodyPage],
      ['the guests already know this date', notice(0, 'unchanged'), date.nobodyPage],
      ['the evening is too close', notice(0, 'tooClose'), date.tooClose],
      ['the new date is behind', notice(0, 'past'), date.pastDate],
    ] as const)('says nobody will be told when %s', async (_why, answer, sentence) => {
      render(dated({ eventDateNotice: answer }))

      await moveTo('2027-12-18')

      expect(await screen.findByText(plain(sentence))).toBeVisible()
      expect(screen.getByRole('button', { name: date.save })).toBeEnabled()
    })

    it('says from when the mail leaves if it is not the usual two hours', async () => {
      render(dated({ eventDateNotice: notice(3, null, '2027-01-05T09:00:00.000Z') }))

      await moveTo('2027-12-18')

      const when = formatDateTime('2027-01-05T09:00:00.000Z', 'fr') as string
      expect(await screen.findByText(plain(date.willMailLater(3, when)))).toBeVisible()
      expect(screen.getByRole('button', { name: date.saveAndTell(3) })).toBeEnabled()
    })

    it('asks again about each date typed', async () => {
      const eventDateNotice = notice(3)
      render(dated({ eventDateNotice }))

      await moveTo('2027-12-18')
      await moveTo('2027-12-19')

      await waitFor(() => expect(eventDateNotice).toHaveBeenCalledTimes(2))
      expect(eventDateNotice).toHaveBeenLastCalledWith(
        'camille-et-sacha',
        expect.objectContaining({ startsAt: '2027-12-19T18:00:00.000Z' }),
        expect.anything(),
      )
    })

    it('asks again when the invitation is switched on with a date typed', async () => {
      const eventDateNotice = vi
        .fn()
        .mockResolvedValueOnce({ willMail: 0, reason: 'inviteOff', sendsAt: null })
        .mockResolvedValue({ willMail: 3, reason: null, sendsAt: null })
      const off = aGuestInviteHost({ enabled: false })
      render(
        dated({
          eventDateNotice,
          guestInvite: vi.fn(async () => ({ guestInvite: off })),
          enableGuestInvite: vi.fn(async () => ({
            guestInvite: aGuestInviteHost({ enabled: true }),
          })),
        }),
      )
      await moveTo('2027-12-18')
      await waitFor(() => expect(eventDateNotice).toHaveBeenCalledTimes(1))

      await userEvent.click(await activateButton())

      expect(await screen.findByRole('button', { name: date.saveAndTell(3) })).toBeVisible()
    })

    it('asks again once the party is cancelled with a date typed', async () => {
      const eventDateNotice = notice(3)
      render(
        dated({
          eventDateNotice,
          guestInvite: vi.fn(async () => ({ guestInvite: ON })),
          guestInviteCancellation: vi.fn(async () => ({
            cancelled: false,
            cancellable: true,
            willMail: 3,
            reason: null,
          })),
          cancelGuestInvite: vi.fn(async () => undefined),
        }),
      )
      await moveTo('2027-12-18')
      await waitFor(() => expect(eventDateNotice).toHaveBeenCalledTimes(1))

      await chooseInMore(text.cancelParty)
      const dialog = await screen.findByRole('dialog', { name: text.cancelTitle })
      await userEvent.click(within(dialog).getByRole('button', { name: text.cancelConfirm }))

      await waitFor(() => expect(eventDateNotice).toHaveBeenCalledTimes(2))
    })

    it('holds the button until it is known who would be told', async () => {
      render(dated({ eventDateNotice: vi.fn(() => new Promise<EventDateNoticeDto>(() => {})) }))

      await moveTo('2027-12-18')

      expect(screen.getByRole('button', { name: date.save })).toBeDisabled()
    })

    it('holds the Enter key as it holds the button', async () => {
      let answer: (value: EventDateNoticeDto) => void = () => {}
      const eventDateNotice = vi.fn(
        () => new Promise<EventDateNoticeDto>((resolve) => (answer = resolve)),
      )
      const setEventDate = vi.fn(async () => anEventDto({ ...DATED }))
      render(dated({ eventDateNotice, setEventDate }))
      await moveTo('2027-12-18')

      fireEvent.keyDown(await day(), { key: 'Enter' })
      expect(setEventDate).not.toHaveBeenCalled()

      await act(async () => answer({ willMail: 3, reason: null, sendsAt: null }))
      fireEvent.keyDown(await day(), { key: 'Enter' })
      expect(setEventDate).toHaveBeenCalledTimes(1)
    })

    it('shows no number of an earlier date when the question fails for this one', async () => {
      const eventDateNotice = vi
        .fn()
        .mockResolvedValueOnce({ willMail: 3, reason: null, sendsAt: null })
        .mockRejectedValue(new Error('offline'))
      render(dated({ eventDateNotice }))
      await moveTo('2027-12-18')
      await screen.findByRole('button', { name: date.saveAndTell(3) })

      await moveTo('2027-12-19')

      expect(await screen.findByText(plain(date.noticeUnknown))).toBeVisible()
      expect(screen.getByRole('button', { name: date.save })).toBeEnabled()
    })

    it('brings the button into view in the narrow column once a date is typed', async () => {
      const scrolled: HTMLElement[] = []
      const before = HTMLElement.prototype.scrollIntoView
      HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
        scrolled.push(this)
      }
      try {
        render(dated())
        await moveTo('2027-12-18')

        const button = screen.getByRole('button', { name: date.save })
        await waitFor(() => expect(scrolled.some((node) => node.contains(button))).toBe(true))
      } finally {
        HTMLElement.prototype.scrollIntoView = before
      }
    })

    it('says nothing of e-mails while the invitation is off', async () => {
      render(dated({ eventDateNotice: notice(0, 'inviteOff') }))

      await moveTo('2027-12-18')

      await waitFor(() => expect(screen.getByRole('button', { name: date.save })).toBeEnabled())
      expect(screen.queryByText(plain(date.nobodyPage))).toBeNull()
    })

    it('says the reply deadline does not move, and leads to the replies', async () => {
      const rsvpForm = vi.fn(async () => ({
        rsvpForm: aRsvpSettings({ enabled: true, deadline: '2027-12-18' }),
      }))
      render(dated({ rsvpForm }))

      await moveTo('2027-12-18')
      const sentence = date.deadlineAfter('18 décembre 2027')
      expect(await screen.findByText(startingWith(sentence))).toBeVisible()
      await userEvent.click(screen.getByRole('button', { name: date.seeReplies }))

      expect(
        screen.getByRole('heading', { level: 2, name: fr.rsvp.host.title }),
      ).toBeInTheDocument()
    })

    it('says an opening programmed for the old day stays there', async () => {
      const event = anEventDto({
        ...DATED,
        status: 'draft',
        scheduledOpenAt: '2027-12-11T12:00:00.000Z',
      })
      render(dated({}, event))

      await moveTo('2027-12-18')

      expect(screen.getByText(startingWith('L’ouverture reste programmée le'))).toBeVisible()
    })

    it('asks before the page is left with a date not saved, and keeps it across the panels', async () => {
      render(dated())
      await day()
      expect(pageLeaves()).toBe(true)

      await moveTo('2027-12-18')
      expect(pageLeaves()).toBe(false)

      await userEvent.click(screen.getByRole('button', { name: new RegExp(fr.rsvp.host.title) }))
      await userEvent.click(screen.getByRole('button', { name: fr.app.close }))
      expect(await day()).toHaveValue('2027-12-18')
    })

    it('cancels back to what is saved', async () => {
      render(dated())
      await moveTo('2027-12-18')

      await userEvent.click(screen.getByRole('button', { name: fr.app.cancel }))

      expect(await day()).toHaveValue('2027-12-11')
      expect(screen.queryByRole('button', { name: date.save })).toBeNull()
    })

    it('says before the press that a switched-on invitation cannot lose its date', async () => {
      render(dated({ eventDateNotice: notice(0, 'needsDate') }))

      await moveTo('')

      expect(await screen.findByText(plain(date.removeWhileOn))).toBeVisible()
      expect(screen.getByRole('button', { name: date.save })).toBeVisible()
    })

    it('keeps the opening programmed for another day on screen after the save', async () => {
      const event = anEventDto({
        ...DATED,
        status: 'draft',
        scheduledOpenAt: '2027-12-11T12:00:00.000Z',
      })
      const setEventDate = vi.fn(async () => ({ ...event, startsAt: '2027-12-18T18:00:00.000Z' }))
      render(dated({ setEventDate }, event))
      await moveTo('2027-12-18')

      await press()

      expect(await screen.findByText(date.saved)).toBeVisible()
      expect(screen.getByText(startingWith('L’ouverture reste programmée le'))).toBeVisible()
    })

    it.each([
      ['steps back over a panel with nothing typed', null, 'POP'],
      ['replaces the panel’s address while a date is not saved', '2027-12-18', 'REPLACE'],
    ] as const)('%s', async (_name, typed, how) => {
      function Probe() {
        return <output data-testid="navigation">{useNavigationType()}</output>
      }
      renderWithProviders(
        <>
          <InvitationsPage />
          <Probe />
        </>,
        {
          api: dated(),
          route: '/admin/events/camille-et-sacha/invitations',
          path: '/admin/events/:slug/invitations',
        },
      )
      await day()
      if (typed !== null) await moveTo(typed)

      await userEvent.click(screen.getByRole('button', { name: new RegExp(fr.rsvp.host.title) }))
      await userEvent.click(screen.getByRole('button', { name: fr.app.close }))

      expect(screen.getByTestId('navigation')).toHaveTextContent(how)
    })

    it('says to switch the invitation off before taking the date away', async () => {
      const setEventDate = vi.fn(async () => {
        throw new ApiError(409, 'guestInvite.needsDate')
      })
      render(dated({ setEventDate }))
      await moveTo('')

      await press()

      expect(await screen.findByRole('alert')).toHaveTextContent(plain(date.removeWhileOn))
    })

    it('says the hour does not exist, and sends nothing, when the clocks skip it', async () => {
      const setEventDate = vi.fn()
      render(dated({ setEventDate }))
      await moveTo('2027-03-28')
      const time = screen.getByLabelText(new RegExp(`^${date.timeLabel}`))
      fireEvent.change(time, { target: { value: '02:30' } })

      await press()

      expect(time).toHaveAttribute('aria-invalid', 'true')
      expect(time).toHaveAccessibleDescription(text.nonexistentHour)
      expect(setEventDate).not.toHaveBeenCalled()
    })
  })

  describe('the link', () => {
    it('switches the invitation on, and shows the link and the formats', async () => {
      const enable = vi.fn(async () => ({ guestInvite: ON }))
      render(answering(aGuestInviteHost(), { enableGuestInvite: enable }))

      await userEvent.click(await activateButton())

      expect(enable).toHaveBeenCalledWith('camille-et-sacha')
      expect(await screen.findByLabelText(text.linkLabel)).toHaveValue(ON.url)
      expect(screen.getByText(text.statusOn)).toBeVisible()
      expect(screen.queryByText(text.locked)).toBeNull()
      expect(screen.getByRole('button', { name: new RegExp(text.sharePanelTitle) })).toBeVisible()
    })

    it('tells, on the guest page format, that opening the evening opens the way to the wall', async () => {
      render(answering(ON), 'fr', '?panel=partage')

      await userEvent.click(await screen.findByRole('tab', { name: text.tabGuest }))

      expect(screen.getByText(text.openNote)).toBeVisible()
    })

    it('says in words why a switch-on was refused', async () => {
      const enable = vi.fn(async () => {
        throw new ApiError(400, 'guestInvite.needsDate')
      })
      render(answering(aGuestInviteHost(), { enableGuestInvite: enable }))

      await userEvent.click(await activateButton())

      expect(await screen.findByText(fr.errors['guestInvite.needsDate'])).toBeVisible()
    })

    it('copies the link, and says so, or says the browser refused', async () => {
      render(answering(ON))
      const writeText = vi.fn(async () => undefined)
      Object.assign(navigator, { clipboard: { writeText } })

      await userEvent.click(await screen.findByRole('button', { name: text.copy }))
      expect(writeText).toHaveBeenCalledWith(ON.url)
      expect(await screen.findByText(text.copied)).toBeVisible()

      writeText.mockRejectedValueOnce(new Error('denied'))
      await userEvent.click(screen.getByRole('button', { name: text.copy }))
      expect(await screen.findByText(text.copyFailed)).toBeVisible()
    })

    it('puts the focus on the link once it is switched on, and on the button once it is switched off', async () => {
      render(
        answering(aGuestInviteHost(), {
          enableGuestInvite: vi.fn(async () => ({ guestInvite: ON })),
          disableGuestInvite: vi.fn(async () => ({ guestInvite: aGuestInviteHost() })),
        }),
      )

      await userEvent.click(await activateButton())
      await waitFor(() => expect(screen.getByLabelText(text.linkLabel)).toHaveFocus())
      // The whole address is selected for copying, the view kept at its start.
      const field = screen.getByLabelText<HTMLInputElement>(text.linkLabel)
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length])
      expect(field.scrollLeft).toBe(0)

      await chooseInMore(text.disable)
      await waitFor(() => expect(activateNow()).toHaveFocus())
    })

    it.each([text.rotate, text.disable])(
      'holds « Plus » while « %s » is on its way, so it cannot be sent twice',
      async (name) => {
        const never = () => new Promise<never>(() => undefined)
        render(answering(ON, { rotateGuestInviteToken: never, disableGuestInvite: never }))

        await chooseInMore(name)
        if (name === text.rotate) {
          const dialog = await screen.findByRole('dialog', { name: text.rotateTitle })
          await userEvent.click(within(dialog).getByRole('button', { name: text.rotateConfirm }))
        }

        // The dialog of a rotation hides the bar from the accessibility tree while it is open.
        const more = screen.getByRole('button', { name: text.more, hidden: true })
        expect(more).toBeDisabled()
        expect(more).toHaveAttribute('aria-busy', 'true')
      },
    )

    it('opens the page as a guest sees it in a tab of its own, with no opener and no referrer', async () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      render(answering(ON), 'fr', '?panel=partage')

      await userEvent.click(await screen.findByRole('tab', { name: text.tabGuest }))
      await userEvent.click(screen.getByRole('button', { name: text.guestOpen }))

      expect(open).toHaveBeenCalledWith(ON.url, '_blank', 'noopener,noreferrer')
    })

    it('asks before changing the link, and says what it costs', async () => {
      const rotate = vi.fn(async () => ({
        guestInvite: aGuestInviteHost({
          enabled: true,
          url: 'https://photos.example.test/i/NEWNEWNEWNEWNEWN',
        }),
      }))
      render(answering(ON, { rotateGuestInviteToken: rotate }))

      await chooseInMore(text.rotate)
      const dialog = await screen.findByRole('dialog', { name: text.rotateTitle })
      expect(within(dialog).getByText(text.rotateBody)).toBeVisible()
      expect(rotate).not.toHaveBeenCalled()

      await userEvent.click(within(dialog).getByRole('button', { name: text.rotateConfirm }))

      expect(rotate).toHaveBeenCalledWith('camille-et-sacha')
      expect(await screen.findByLabelText(text.linkLabel)).toHaveValue(
        'https://photos.example.test/i/NEWNEWNEWNEWNEWN',
      )
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('changes nothing when the host backs out of the dialog', async () => {
      const rotate = vi.fn()
      render(answering(ON, { rotateGuestInviteToken: rotate }))

      await chooseInMore(text.rotate)
      const dialog = await screen.findByRole('dialog', { name: text.rotateTitle })
      await userEvent.click(within(dialog).getByRole('button', { name: fr.app.cancel }))

      expect(rotate).not.toHaveBeenCalled()
      expect(screen.getByLabelText(text.linkLabel)).toHaveValue(ON.url)
    })

    it('switches off with no question, keeps the text, and locks the formats again', async () => {
      const disable = vi.fn(async () => ({ guestInvite: aGuestInviteHost() }))
      render(answering(ON, { disableGuestInvite: disable }))

      await chooseInMore(text.disable)

      expect(disable).toHaveBeenCalledWith('camille-et-sacha')
      expect(await screen.findByText(text.statusOff)).toBeVisible()
      expect(screen.getByText(text.locked)).toBeVisible()
      expect(screen.getByRole('textbox', { name: new RegExp(`^${text.titleLabel}`) })).toHaveValue(
        'Léa fête ses 40 ans',
      )
    })

    it('says in words why a change was refused, and leaves the link as it was', async () => {
      const rotate = vi.fn(async () => {
        throw new ApiError(409, 'guestInvite.eventArchived')
      })
      render(answering(ON, { rotateGuestInviteToken: rotate }))
      await chooseInMore(text.rotate)
      const dialog = await screen.findByRole('dialog', { name: text.rotateTitle })

      await userEvent.click(within(dialog).getByRole('button', { name: text.rotateConfirm }))

      expect(await screen.findByText(plain(fr.errors['guestInvite.eventArchived']))).toBeVisible()
      expect(screen.getByLabelText(text.linkLabel)).toHaveValue(ON.url)
    })
  })

  describe('the card first: two doors, two panels', () => {
    const asked = fr.rsvp.host
    const door = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}`) })

    it('shows the card’s column with the text, the look and two doors that say what they hold', async () => {
      render(answering(ON, { rsvpForm: vi.fn(async () => ({ rsvpForm: aRsvpSettings() })) }))

      expect(await screen.findByRole('form', { name: text.formTitle })).toBeVisible()
      expect(screen.getByRole('heading', { level: 2, name: text.lookTitle })).toBeVisible()
      expect(await door(asked.title)).toHaveAccessibleDescription('')
      // The door renders while the RSVP settings still load ("Réponses des invités…"): wait
      // for the state rather than reading it at once, which raced on a loaded CI runner.
      await waitFor(() =>
        expect(screen.getByRole('button', { name: new RegExp(asked.title) })).toHaveTextContent(
          asked.stateOff,
        ),
      )
      expect(
        screen.getByRole('button', { name: new RegExp(text.sharePanelTitle) }),
      ).toHaveTextContent(text.entryShareSummary)
      // The card is on the preview, and no panel is in the page.
      expect(document.querySelector('[data-format]')).not.toBeNull()
      expect(screen.queryByRole('button', { name: fr.app.close })).toBeNull()
    })

    it('says in the replies’ door when they close and how many options are on', async () => {
      render(
        answering(ON, {
          rsvpForm: vi.fn(async () => ({
            rsvpForm: aRsvpSettings({ enabled: true, state: 'open', deadline: '2027-12-06' }),
          })),
        }),
      )

      const entry = await door(asked.title)
      await waitFor(() => expect(entry).toHaveTextContent('6'))
      expect(entry).toHaveTextContent(/options/)
    })

    it('opens a panel in place of the column, then Fermer brings the column back with the focus on its door', async () => {
      render(answering(ON))
      await userEvent.click(await door(fr.guestInvite.host.sharePanelTitle))

      expect(
        await screen.findByRole('heading', { level: 2, name: text.sharePanelTitle }),
      ).toBeVisible()
      expect(screen.queryByRole('form', { name: text.formTitle })).toBeNull()
      expect(screen.getByRole('tab', { name: text.tabPrint })).toHaveAttribute(
        'aria-selected',
        'true',
      )

      await userEvent.click(screen.getByRole('button', { name: fr.app.close }))

      expect(await screen.findByRole('form', { name: text.formTitle })).toBeVisible()
      expect(screen.getByRole('button', { name: new RegExp(text.sharePanelTitle) })).toHaveFocus()
    })

    it('closes the panel with Escape, and gives the focus back to its door', async () => {
      render(answering(ON), 'fr', '?panel=reponses')
      await screen.findByRole('heading', { level: 2, name: asked.title })

      await userEvent.keyboard('{Escape}')

      expect(await screen.findByRole('form', { name: text.formTitle })).toBeVisible()
      expect(screen.getByRole('button', { name: new RegExp(asked.title) })).toHaveFocus()
    })

    it('puts the focus on the panel’s title when the host opens it', async () => {
      render(answering(ON))
      await userEvent.click(await door(asked.title))

      expect(await screen.findByRole('heading', { level: 2, name: asked.title })).toHaveFocus()
    })

    it('makes the preview follow the panel: the card, the guest’s page for the replies, the chosen format for sharing', async () => {
      render(answering(ON))
      await screen.findByRole('form', { name: text.formTitle })
      expect(document.querySelector('[data-format]')).not.toBeNull()
      expect(screen.queryByRole('group', { name: text.guestPreviewLabel })).toBeNull()

      await userEvent.click(await door(asked.title))
      expect(await screen.findByRole('group', { name: text.guestPreviewLabel })).toBeVisible()
      expect(document.querySelector('[data-format]')).toBeNull()

      await userEvent.click(screen.getByRole('button', { name: fr.app.close }))
      await userEvent.click(await door(text.sharePanelTitle))
      await userEvent.click(await screen.findByRole('tab', { name: text.tabGuest }))
      expect(await screen.findByRole('group', { name: text.guestPreviewLabel })).toBeVisible()
    })

    it('reads the panel and the format from the address, so a reload or Back returns to the same screen', async () => {
      render(answering(ON), 'fr', '?panel=partage&format=email')

      expect(await screen.findByRole('tab', { name: text.tabEmail })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      expect(screen.queryByRole('form', { name: text.formTitle })).toBeNull()
    })

    it('ignores a panel or a format the page does not know', async () => {
      render(answering(ON), 'fr', '?panel=autre&format=autre')

      expect(await screen.findByRole('form', { name: text.formTitle })).toBeVisible()
    })

    it('says what the folded group of the address, the word and the language holds', async () => {
      render(answering(aGuestInviteHost({ address: 'a\nb', message: 'Apéro' })))

      const summary = (await screen.findByText(text.moreTitle)).closest('summary') as HTMLElement
      expect(summary).toHaveTextContent(`${text.moreAddress}, ${text.moreMessage}, Français`)
    })

    it('opens the folded group of the text when the server refuses something inside it', async () => {
      const save = vi.fn(async () => {
        throw new ApiError(400, 'guestInvite.addressTooLong')
      })
      render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })

      await touch(form)

      const details = (await screen.findByText(text.moreTitle)).closest('details') as HTMLElement
      await waitFor(() => expect(details).toHaveAttribute('open'))
    })

    it('keeps a folded group open when the host comes back from a panel', async () => {
      render(answering(ON))
      await userEvent.click(await screen.findByText(text.moreTitle))
      await userEvent.click(await door(asked.title))
      await userEvent.click(await screen.findByRole('button', { name: fr.app.close }))

      const details = (await screen.findByText(text.moreTitle)).closest('details') as HTMLElement
      expect(details).toHaveAttribute('open')
    })
  })

  describe('the card first: what the review asked for', () => {
    const asked = fr.rsvp.host
    const door = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}`) })
    const withReplies = (form = {}) =>
      answering(ON, {
        rsvpForm: vi.fn(async () => ({ rsvpForm: aRsvpSettings(form) })),
      })

    it('shows one large card on the card’s screen, and the sheet of four only while sharing', async () => {
      render(withReplies())

      await screen.findByRole('form', { name: text.formTitle })
      const card = document.querySelector('[data-format][data-single]')
      expect(card).not.toBeNull()
      expect(within(card as HTMLElement).getAllByRole('img', { name: /QR/ })).toHaveLength(1)

      await userEvent.click(await door(text.sharePanelTitle))
      await screen.findByRole('tab', { name: text.tabPrint })
      expect(document.querySelector('[data-format][data-single]')).toBeNull()
      expect(
        within(document.querySelector('[data-format]') as HTMLElement).getAllByRole('img', {
          name: /QR/,
        }),
      ).toHaveLength(4)
    })

    it('does not make the doors disclosures: they navigate', async () => {
      render(withReplies())

      const entry = await door(asked.title)

      expect(entry).not.toHaveAttribute('aria-expanded')
      expect(entry).not.toHaveAttribute('aria-controls')
    })

    it('puts no-break spaces around the dot of the replies’ door', async () => {
      render(withReplies({ enabled: true, state: 'open', deadline: '2027-12-06' }))

      const entry = await door(asked.title)

      await waitFor(() => expect(entry.textContent).toContain(`${NBSP}·${NBSP}`))
    })

    it('says in the replies’ door that the settings could not be read, not nothing', async () => {
      render(
        answering(ON, {
          rsvpForm: vi.fn(async () => {
            throw ApiError.network()
          }),
        }),
      )

      const entry = await door(asked.title)
      await waitFor(() => expect(entry).toHaveTextContent(text.repliesUnavailable))
    })

    it('shows the invitation’s save status, with the field named, in the replies’ panel and in the share panel', async () => {
      const save = vi.fn(async () => {
        throw new ApiError(400, 'guestInvite.addressTooLong')
      })
      render(
        answering(ON, {
          saveGuestInvite: save,
          rsvpForm: vi.fn(async () => ({ rsvpForm: aRsvpSettings() })),
        }),
      )
      const form = await screen.findByRole('form', { name: text.formTitle })
      await touch(form)
      await waitFor(() => expect(save).toHaveBeenCalled())

      await userEvent.click(await door(asked.title))
      const named = await screen.findByRole('alert')
      expect(named).toHaveTextContent(text.addressLabel)
      expect(named).toHaveTextContent(plain(fr.errors['guestInvite.addressTooLong']).slice(0, 12))
      expect(screen.getByRole('button', { name: text.saveRetry })).toBeVisible()

      await userEvent.click(screen.getByRole('button', { name: fr.app.close }))
      await userEvent.click(await door(text.sharePanelTitle))
      expect(await screen.findByRole('alert')).toHaveTextContent(text.addressLabel)
    })

    it('keeps a question being written when the panel is closed and opened again', async () => {
      render(withReplies())
      await userEvent.click(await door(asked.title))
      await userEvent.click(await screen.findByText(asked.questionsTitle))
      await userEvent.click(screen.getByRole('button', { name: asked.questionAdd }))
      await userEvent.type(screen.getByLabelText(asked.questionLabelLabel), 'Un chant ?')

      await userEvent.click(screen.getByRole('button', { name: fr.app.close }))
      await userEvent.click(await door(asked.title))

      expect(await screen.findByLabelText(asked.questionLabelLabel)).toHaveValue('Un chant ?')
    })

    it('gives the focus to the title once: a redraw of the panel does not take it again', async () => {
      render(withReplies())
      await userEvent.click(await door(text.sharePanelTitle))
      const title = await screen.findByRole('heading', { level: 2, name: text.sharePanelTitle })
      expect(title).toHaveFocus()

      await userEvent.click(screen.getByRole('tab', { name: text.tabImage }))

      expect(screen.getByRole('tab', { name: text.tabImage })).toHaveFocus()
      expect(
        screen.getByRole('heading', { level: 2, name: text.sharePanelTitle }),
      ).not.toHaveFocus()
    })

    it('gives the workspace the rest of the window from where its head ends', async () => {
      render(withReplies())

      const head = (await screen.findByRole('heading', { level: 1, name: text.title }))
        .parentElement as HTMLElement
      // The head is measured in an effect, which may run just after the title is on screen.
      await waitFor(() =>
        expect(head.parentElement?.style.getPropertyValue('--invite-top')).toBe('0px'),
      )
    })
  })

  describe('the formats', () => {
    it('moves between the four tabs with the arrow keys, and lands on the one it names', async () => {
      render(answering(ON), 'fr', '?panel=partage')
      const print = await screen.findByRole('tab', { name: text.tabPrint })
      expect(print).toHaveAttribute('aria-selected', 'true')

      print.focus()
      await userEvent.keyboard('{ArrowRight}')
      expect(screen.getByRole('tab', { name: text.tabImage })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      expect(screen.getByRole('tab', { name: text.tabImage })).toHaveFocus()

      await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
      expect(screen.getByRole('tab', { name: text.tabPrint })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      await userEvent.keyboard('{ArrowLeft}')
      expect(screen.getByRole('tab', { name: text.tabGuest })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    })

    it('names its panel after the tab that is open', async () => {
      render(answering(ON), 'fr', '?panel=partage')

      await userEvent.click(await screen.findByRole('tab', { name: text.tabEmail }))

      expect(screen.getByRole('tabpanel')).toHaveAccessibleName(text.tabEmail)
    })

    it('lets a host look at each tab while locked, and the panel says why it is empty on each', async () => {
      render(answering(aGuestInviteHost()), 'fr', '?panel=partage')
      await screen.findByRole('tab', { name: text.tabPrint })

      await userEvent.click(screen.getByRole('tab', { name: text.tabEmail }))

      expect(screen.getByRole('tab', { name: text.tabEmail })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      expect(screen.getByRole('tabpanel')).toHaveTextContent(text.shareLocked)
    })

    it('goes to the first and the last tab with Home and End', async () => {
      render(answering(ON), 'fr', '?panel=partage')
      const print = await screen.findByRole('tab', { name: text.tabPrint })
      print.focus()

      await userEvent.keyboard('{End}')
      expect(screen.getByRole('tab', { name: text.tabGuest })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      expect(screen.getByRole('tab', { name: text.tabGuest })).toHaveFocus()
      await userEvent.keyboard('{Home}')
      expect(screen.getByRole('tab', { name: text.tabPrint })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    })

    it('says a tab controls a panel only for the tab whose panel is in the page', async () => {
      render(answering(ON), 'fr', '?panel=partage')
      await screen.findByRole('tabpanel')

      const controlling = screen
        .getAllByRole('tab')
        .filter((tab) => tab.hasAttribute('aria-controls'))
      expect(controlling).toHaveLength(1)
      expect(controlling[0]).toHaveAttribute('aria-selected', 'true')
      expect(document.getElementById(controlling[0]?.getAttribute('aria-controls') ?? '#')).toBe(
        screen.getByRole('tabpanel'),
      )
    })

    it('says what the card gave up in the footer that stays, over the print button, not among the options that scroll', async () => {
      const removeFonts = layOutCards(() => true)
      try {
        window.localStorage.setItem(
          'eventslide.invite.camille-et-sacha',
          JSON.stringify({ design: 'bocal' }),
        )
        render(answering(ON), 'fr', '?panel=partage')

        const told = await screen.findByText(plain(text.degradedTooLong))
        const print = screen.getByRole('button', { name: text.printButton })
        const footer = print.closest<HTMLElement>('[data-panel-footer]')
        expect(footer).toContainElement(told)
        expect(told.compareDocumentPosition(print)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
        expect(screen.getByRole('tabpanel')).not.toContainElement(told)
      } finally {
        removeFonts()
      }
    })

    it('keeps the formats locked for an invitation that is on but has lost its date', async () => {
      render(answering(aGuestInviteHost({ enabled: true, startsAt: null, endsAt: null })))

      expect(await screen.findByText(text.locked)).toBeVisible()
    })
  })

  describe('the guests’ replies (spec 30)', () => {
    const asked = fr.rsvp.host
    const guest = fr.rsvp.guest

    it('shows the panel under the look, and no answering block in the preview while replies are not asked', async () => {
      render(answering(ON), 'fr', '?panel=reponses')

      expect(await screen.findByRole('heading', { name: new RegExp(asked.title) })).toBeVisible()

      expect(screen.getByRole('group', { name: text.guestPreviewLabel })).not.toHaveTextContent(
        guest.title,
      )
    })

    it('puts the answering block in the preview, open on a "yes", as the host switches replies on and chooses what to ask', async () => {
      const saveRsvpForm = vi.fn(async () => ({ rsvpForm: aRsvpSettings({ enabled: true }) }))
      render(answering(ON, { saveRsvpForm }), 'fr', '?panel=reponses')
      const frame = await screen.findByRole('group', { name: text.guestPreviewLabel })

      await userEvent.click(await screen.findByRole('checkbox', { name: asked.askLabel }))

      expect(within(frame).getByRole('heading', { name: guest.title })).toBeVisible()
      expect(within(frame).getByLabelText(new RegExp(guest.nameLabel))).toHaveValue(
        asked.previewName,
      )
      expect(within(frame).getByRole('button', { name: guest.maybe })).toBeVisible()

      await userEvent.click(screen.getByRole('checkbox', { name: /Peut-être/ }))

      expect(within(frame).queryByRole('button', { name: guest.maybe })).not.toBeInTheDocument()
      expect(frame.querySelector('[inert]')).not.toBeNull()
    })

    it('says the invitation comes first while it has no date or no text of its own', async () => {
      render(
        answering(BLANK, {
          rsvpForm: vi.fn(async () => ({
            rsvpForm: aRsvpSettings({ invited: false, state: null, closesAt: null }),
          })),
        }),
        'fr',
        '?panel=reponses',
      )

      expect(
        await screen.findByText(asked.needsInvite.replaceAll(String.fromCharCode(160), ' ')),
      ).toBeVisible()
    })

    it('reads the settings again once the invitation is saved', async () => {
      const rsvpForm = vi.fn(async () => ({ rsvpForm: aRsvpSettings() }))
      const save = vi.fn(async () => ({ guestInvite: aGuestInviteHost() }))
      render(answering(BLANK, { rsvpForm, saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })

      await touch(form)

      await waitFor(() => expect(rsvpForm.mock.calls.length).toBeGreaterThanOrEqual(2))
    })

    it('reads the settings again when the party moves, as the day they close on moves with it', async () => {
      const rsvpForm = vi.fn(async () => ({ rsvpForm: aRsvpSettings() }))
      const moved = aGuestInviteHost({ enabled: true, startsAt: '2027-08-01T18:00:00.000Z' })
      const guestInvite = vi
        .fn()
        .mockResolvedValueOnce({ guestInvite: ON })
        .mockResolvedValue({ guestInvite: moved })
      const save = vi.fn(async () => ({ guestInvite: moved }))
      render(fakeApi({ guestInvite, rsvpForm, saveGuestInvite: save }))
      const form = await screen.findByRole('form', { name: text.formTitle })

      await touch(form)

      await waitFor(() => expect(rsvpForm.mock.calls.length).toBeGreaterThanOrEqual(2))
    })
  })

  describe('an archived event', () => {
    it('is a record: the form and the buttons are read-only', async () => {
      render(
        answering(ON, {
          getEvent: vi.fn(async () => anEventDto({ status: 'archived' })),
        }),
      )

      const form = await screen.findByRole('form', { name: text.formTitle })
      expect(within(form).getByLabelText(new RegExp(`^${text.titleLabel}`))).toBeDisabled()
      await userEvent.click(await screen.findByRole('button', { name: text.more }))
      expect(screen.getByRole('button', { name: text.rotate })).toBeDisabled()
      expect(screen.getByRole('button', { name: text.disable })).toBeDisabled()
      expect(await screen.findByRole('button', { name: text.cancelParty })).toBeDisabled()
    })
  })

  it('reads in the host’s own language', async () => {
    render(answering(BLANK), 'en')

    // The button comes with the invitation, a moment after the heading: wait for the later one.
    const bar = await screen.findByRole('region', { name: en.guestInvite.host.statusBarLabel })
    expect(
      await within(bar).findByRole('button', { name: en.guestInvite.host.activate }),
    ).toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: en.guestInvite.host.title })).toBeVisible()
  })

  it('offers a retry when the invitation itself could not be read', async () => {
    const read = vi
      .fn<Api['guestInvite']>()
      .mockRejectedValueOnce(ApiError.network())
      .mockResolvedValue({ guestInvite: BLANK })
    render(fakeApi({ guestInvite: read }))

    await userEvent.click(await screen.findByRole('button', { name: fr.app.retry }))

    expect(await activateButton()).toBeVisible()
  })
})

describe('cancelling the party (spec 45)', () => {
  const dialogOf = (title: string) => screen.findByRole('dialog', { name: title })

  it('asks first, says what the guests see and how many will be told, then cancels', async () => {
    const cancel = vi.fn(async () => undefined)
    const read = vi
      .fn()
      .mockResolvedValueOnce({ cancelled: false, willMail: 12 })
      .mockResolvedValueOnce({ cancelled: false, willMail: 12 })
      .mockResolvedValue({ cancelled: true, willMail: 12 })
    render(answering(ON, { guestInviteCancellation: read, cancelGuestInvite: cancel }))

    await chooseInMore(text.cancelParty)
    const dialog = await dialogOf(text.cancelTitle)
    expect(dialog).toHaveTextContent(text.cancelBody)
    expect(dialog).toHaveTextContent(text.cancelMail(12))
    expect(cancel).not.toHaveBeenCalled()

    await userEvent.click(within(dialog).getByRole('button', { name: text.cancelConfirm }))

    expect(cancel).toHaveBeenCalledWith('camille-et-sacha')
    expect(await screen.findByText(text.cancelledStatus)).toBeVisible()
    expect(screen.getByRole('button', { name: text.restoreParty })).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
    // Cancelled already: « Plus » no longer offers it.
    await userEvent.click(screen.getByRole('button', { name: text.more }))
    expect(screen.getByRole('button', { name: text.rotate })).toBeVisible()
    expect(screen.queryByRole('button', { name: text.cancelParty })).toBeNull()
  })

  it('cancels while the invitation is off, and moves the focus to « Rétablir » once « Plus » is gone', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce({ cancelled: false, willMail: 0 })
      .mockResolvedValueOnce({ cancelled: false, willMail: 0 })
      .mockResolvedValue({ cancelled: true, willMail: 0 })
    render(
      answering(aGuestInviteHost(), {
        guestInviteCancellation: read,
        cancelGuestInvite: vi.fn(async () => undefined),
      }),
    )

    await chooseInMore(text.cancelParty)
    const dialog = await dialogOf(text.cancelTitle)
    await userEvent.click(within(dialog).getByRole('button', { name: text.cancelConfirm }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: text.restoreParty })).toHaveFocus(),
    )
    expect(screen.queryByRole('button', { name: text.more })).toBeNull()
  })

  it.each([
    [0, text.cancelMailNone],
    [1, text.cancelMailOne],
  ])('says %s guest(s) will be told', async (count, line) => {
    render(
      answering(ON, {
        guestInviteCancellation: vi.fn(async () => ({ cancelled: false, willMail: count })),
      }),
    )

    await chooseInMore(text.cancelParty)

    expect(await dialogOf(text.cancelTitle)).toHaveTextContent(line)
  })

  it.each([
    ['noAddress', text.cancelMailNone],
    ['mailsOff', text.mailsOff],
    ['inviteOff', text.cancelMailInviteOff],
    ['noRelay', text.mailNoRelay],
    ['noStart', text.mailNoStart],
    ['unknown', text.mailUnknown],
  ] as const)('cancelling, a count of zero with the reason %s says it', async (reason, line) => {
    render(
      answering(ON, {
        guestInviteCancellation: vi.fn(async () => ({
          cancelled: false,
          willMail: 0,
          reason,
        })),
      }),
    )

    await chooseInMore(text.cancelParty)

    const dialog = await dialogOf(text.cancelTitle)
    expect(dialog).toHaveTextContent(line)
    // Cancelling stays allowed, whatever the reason.
    expect(within(dialog).getByRole('button', { name: text.cancelConfirm })).toBeEnabled()
  })

  it.each([
    ['noneTold', text.restoreMailNone],
    ['mailsOff', text.mailsOff],
    ['inviteOff', text.restoreMailInviteOff],
    ['begun', text.restoreMailBegun],
  ] as const)('restoring, a count of zero with the reason %s says it', async (reason, line) => {
    render(
      answering(ON, {
        guestInviteCancellation: vi.fn(async () => ({ cancelled: true, willMail: 0, reason })),
      }),
    )

    await userEvent.click(await screen.findByRole('button', { name: text.restoreParty }))

    expect(await dialogOf(text.restoreTitle)).toHaveTextContent(line)
  })

  it('changes nothing when the host backs out', async () => {
    const cancel = vi.fn()
    render(answering(ON, { cancelGuestInvite: cancel }))

    await chooseInMore(text.cancelParty)
    await userEvent.click(
      within(await dialogOf(text.cancelTitle)).getByRole('button', { name: fr.app.cancel }),
    )

    expect(cancel).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('reads the count again when the dialog opens: the mails of a cancellation leave after the page loaded', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce({ cancelled: true, willMail: 0, reason: 'noneTold' })
      .mockResolvedValue({ cancelled: true, willMail: 1 })
    render(answering(ON, { guestInviteCancellation: read }))

    await userEvent.click(await screen.findByRole('button', { name: text.restoreParty }))

    expect(await dialogOf(text.restoreTitle)).toHaveTextContent(text.restoreMailOne)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('restores: says the replies stay closed and how many who were told will hear it is back', async () => {
    const restore = vi.fn(async () => undefined)
    const read = vi
      .fn()
      .mockResolvedValueOnce({ cancelled: true, willMail: 3 })
      .mockResolvedValueOnce({ cancelled: true, willMail: 3 })
      .mockResolvedValue({ cancelled: false, willMail: 3 })
    render(answering(ON, { guestInviteCancellation: read, restoreGuestInvite: restore }))

    expect(await screen.findByText(text.cancelledStatus)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: text.restoreParty }))
    const dialog = await dialogOf(text.restoreTitle)
    expect(dialog).toHaveTextContent(text.restoreBody)
    expect(dialog).toHaveTextContent(text.restoreMail(3))

    await userEvent.click(within(dialog).getByRole('button', { name: text.restoreConfirm }))

    expect(restore).toHaveBeenCalledWith('camille-et-sacha')
    await waitFor(() => expect(screen.queryByText(text.cancelledStatus)).toBeNull())
    // « Rétablir » is gone with the cancellation: its focus goes to « Plus », not to the page.
    await waitFor(() => expect(screen.getByRole('button', { name: text.more })).toHaveFocus())
    await userEvent.click(screen.getByRole('button', { name: text.more }))
    expect(screen.getByRole('button', { name: text.cancelParty })).toBeVisible()
  })

  it.each([
    [0, text.restoreMailNone],
    [1, text.restoreMailOne],
  ])('restoring says %s guest(s) will hear it', async (count, line) => {
    render(
      answering(ON, {
        guestInviteCancellation: vi.fn(async () => ({ cancelled: true, willMail: count })),
      }),
    )

    await userEvent.click(await screen.findByRole('button', { name: text.restoreParty }))

    expect(await dialogOf(text.restoreTitle)).toHaveTextContent(line)
  })

  it('says why when the server refuses', async () => {
    render(
      answering(ON, {
        cancelGuestInvite: vi.fn(async () => {
          throw new ApiError(409, 'guestInvite.eventArchived')
        }),
      }),
    )

    await chooseInMore(text.cancelParty)
    await userEvent.click(
      within(await dialogOf(text.cancelTitle)).getByRole('button', { name: text.cancelConfirm }),
    )

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not offer to cancel a closed event, but still offers to take back a cancellation', async () => {
    const closed = render(
      answering(ON, {
        guestInviteCancellation: vi.fn(async () => ({
          cancelled: false,
          cancellable: false,
          willMail: 0,
          reason: null,
        })),
      }),
    )
    await userEvent.click(await screen.findByRole('button', { name: text.more }))
    expect(screen.getByRole('button', { name: text.rotate })).toBeVisible()
    expect(screen.queryByRole('button', { name: text.cancelParty })).toBeNull()
    closed.unmount()

    render(
      answering(ON, {
        guestInviteCancellation: vi.fn(async () => ({
          cancelled: true,
          cancellable: false,
          willMail: 0,
          reason: null,
        })),
      }),
    )
    expect(await screen.findByRole('button', { name: text.restoreParty })).toBeVisible()
  })

  it('offers nothing before the invitation is saved, and nothing the server cannot place', async () => {
    render(
      answering(aGuestInviteHost(), {
        guestInviteCancellation: vi.fn(async () => {
          throw new ApiError(404, 'guestInvite.notFound')
        }),
      }),
    )

    await screen.findByRole('region', { name: text.statusBarLabel })
    // Nothing rarer to offer at all: no menu.
    expect(screen.queryByRole('button', { name: text.more })).toBeNull()
  })

  it('shows one action beside the link, the others under « Plus » (spec 54, 5.9)', async () => {
    render(answering(ON))

    await screen.findByRole('button', { name: text.more })
    expect(
      within(statusBar())
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([text.copy, text.more])

    await chooseInMore(text.cancelParty)
    expect(await dialogOf(text.cancelTitle)).toBeVisible()
  })

  it('keeps « Annuler la fête » under « Plus » while the invitation is switched off', async () => {
    const cancel = vi.fn(async () => undefined)
    render(
      answering(aGuestInviteHost({ configured: true, url: ON.url }), {
        cancelGuestInvite: cancel,
      }),
    )

    await chooseInMore(text.cancelParty)

    expect(screen.queryByRole('button', { name: text.rotate })).toBeNull()
    expect(await dialogOf(text.cancelTitle)).toBeVisible()
  })
})
