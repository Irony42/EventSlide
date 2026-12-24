import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GuestUploadPage } from './GuestUploadPage'
import { installFakeMicrophone } from './testing/fakeMicrophone'
import { openNoticeDetail } from './testing/guestUploadHarness'
import { rememberGuestSession } from '../../lib/guestSession'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import {
  aPrivacyNotice,
  aPrivacyNoticeState,
  aPublicEvent,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import type { GuestbookEntryDto, MyGuestbookDto, PrivacyNoticeState } from '../../lib/api/dto'

/**
 * The guestbook card on the guest screen (spec 01, PR 2): offered only when the host switched it
 * on, only behind the notice, hidden by any refusal to answer, and driven by the server's
 * `accepting` and `canDelete` rather than by anything this screen works out.
 */

const SLUG = 'camille-et-sacha'

const anEntry = (overrides: Partial<GuestbookEntryDto> = {}): GuestbookEntryDto => ({
  id: 'entry-1',
  text: 'Une belle soirée',
  status: 'pending',
  createdAt: '2026-06-20T21:04:11.031Z',
  canDelete: true,
  voice: null,
  ...overrides,
})

const mineWith = (
  items: readonly GuestbookEntryDto[] = [],
  overrides: Partial<MyGuestbookDto> = {},
): Partial<Api> => ({
  myGuestbook: vi.fn(async () => ({
    items,
    accepting: true,
    onWall: true,
    voiceAvailable: false,
    voiceMaxSeconds: 60,
    ...overrides,
  })),
})

const havingJoined = (
  guestbook = true,
  privacyNotice: PrivacyNoticeState | null = aPrivacyNoticeState(),
): void => {
  rememberGuestSession({
    event: aPublicEvent(guestbook ? { allowGuestbook: true, guestbookMaxLength: 500 } : {}),
    displayName: 'Léa',
    privacyNotice,
  })
}

const renderUpload = (api: Api) =>
  renderWithProviders(<GuestUploadPage />, {
    api,
    route: `/e/${SLUG}/upload`,
    path: '/e/:slug/upload',
  })

const openCard = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole('button', { name: fr.guestbook.open }))
}

describe('GuestUploadPage, the guestbook', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  describe('one send button while a message is written (spec 55, 3.9)', () => {
    const composer = () => screen.getByTestId('upload-composer')

    it('folds the photo pane away while the form is open, and gives it back on cancel', async () => {
      havingJoined()
      renderUpload(fakeApi(mineWith()))
      await screen.findByRole('button', { name: fr.guestbook.open })
      expect(composer()).not.toHaveAttribute('data-writing')

      await openCard()
      expect(composer()).toHaveAttribute('data-writing')

      await userEvent.click(screen.getByRole('button', { name: fr.guestbook.cancel }))
      expect(composer()).not.toHaveAttribute('data-writing')
    })

    it('gives the pane back once the message is sent', async () => {
      havingJoined()
      renderUpload(
        fakeApi({
          ...mineWith(),
          writeGuestbookEntry: vi.fn(async () => ({ ...anEntry(), duplicate: false })),
        }),
      )
      await openCard()
      await userEvent.type(screen.getByLabelText(fr.guestbook.label), 'Merci')
      await userEvent.click(screen.getByRole('button', { name: fr.guestbook.send }))

      await waitFor(() => expect(composer()).not.toHaveAttribute('data-writing'))
    })

    it('keeps the chosen photo and its caption while the message is written', async () => {
      havingJoined()
      renderUpload(fakeApi(mineWith()))
      await screen.findByRole('button', { name: fr.guestbook.open })
      await userEvent.upload(
        screen.getByLabelText(fr.upload.addPhotosOrClips),
        new File([new Uint8Array([0xff, 0xd8, 0xff])], 'confettis.jpg', { type: 'image/jpeg' }),
      )
      const caption = await screen.findByPlaceholderText(fr.upload.captionPlaceholder)
      await userEvent.type(caption, 'Les confettis')

      await openCard()
      await userEvent.click(screen.getByRole('button', { name: fr.guestbook.cancel }))

      expect(screen.getByPlaceholderText(fr.upload.captionPlaceholder)).toBe(caption)
      expect(caption).toHaveValue('Les confettis')
      expect(screen.getByRole('button', { name: fr.upload.sendCount(1) })).toBeEnabled()
    })

    const chooseOnePhoto = () =>
      userEvent.upload(
        screen.getByLabelText(fr.upload.addPhotosOrClips),
        new File([new Uint8Array([0xff, 0xd8, 0xff])], 'confettis.jpg', { type: 'image/jpeg' }),
      )

    it('names the way back to the photos in the line that stands for the pane', async () => {
      havingJoined()
      renderUpload(fakeApi(mineWith()))
      await openCard()

      expect(screen.getByRole('button', { name: fr.upload.writingBack })).toBeEnabled()
      expect(screen.queryByTestId('photo-input')).not.toBeVisible()
    })

    it('says what is chosen on that line, and touching it ends the writing with the text kept', async () => {
      havingJoined()
      renderUpload(fakeApi(mineWith()))
      await screen.findByRole('button', { name: fr.guestbook.open })
      await chooseOnePhoto()
      await openCard()
      await userEvent.type(screen.getByLabelText(fr.guestbook.label), 'Bravo')

      await userEvent.click(screen.getByRole('button', { name: fr.upload.writingPhotos(1) }))

      expect(composer()).not.toHaveAttribute('data-writing')
      expect(screen.queryByRole('button', { name: fr.guestbook.send })).toBeNull()
      await waitFor(() =>
        expect(screen.getByRole('button', { name: fr.upload.sendCount(1) })).toHaveFocus(),
      )
      await openCard()
      expect(screen.getByLabelText(fr.guestbook.label)).toHaveValue('Bravo')
    })

    it('leaves one send button when the pane was folded before the writing', async () => {
      havingJoined()
      renderUpload(fakeApi(mineWith()))
      await screen.findByRole('button', { name: fr.guestbook.open })
      await chooseOnePhoto()
      await userEvent.click(screen.getByRole('button', { name: fr.upload.foldPane }))
      await openCard()

      expect(screen.queryByRole('button', { name: fr.upload.sendCount(1) })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: fr.upload.writingPhotos(1) }))

      expect(screen.getByTestId('folded-bar')).toBeVisible()
    })

    it('gives focus to the end of the roll when the line leads back to no control to press', async () => {
      havingJoined()
      renderUpload(
        fakeApi({
          ...mineWith(),
          myPhotos: vi.fn(async () => ({ items: [], shots: { max: 1, taken: 1 } })),
        }),
      )
      await screen.findByText(fr.reveal.rollEmpty)
      await openCard()

      await userEvent.click(screen.getByRole('button', { name: fr.upload.writingBack }))

      await waitFor(() => expect(document.activeElement).toHaveTextContent(fr.reveal.rollEmpty))
      expect(document.activeElement).not.toBe(document.body)
    })

    it('keeps a photo that waits for the network said while the guest writes', async () => {
      havingJoined()
      renderUpload(
        fakeApi({
          ...mineWith(),
          uploadPhotos: vi.fn(async () => {
            throw ApiError.network()
          }),
        }),
      )
      await screen.findByRole('button', { name: fr.guestbook.open })
      await chooseOnePhoto()
      await userEvent.click(screen.getByRole('button', { name: fr.upload.sendCount(1) }))
      await screen.findByTestId('offline-notice')

      await openCard()

      const warning = within(screen.getByTestId('writing-bar')).getByTestId('offline-waiting')
      expect(warning).toBeVisible()
      expect(warning).toHaveTextContent(fr.upload.offlineTitle(1))
      expect(warning.parentElement).toHaveTextContent(fr.upload.offlineHintNoSync)
      expect(screen.queryByRole('button', { name: fr.upload.offlineRetry })).toBeNull()
    })

    it('keeps a failed send said while the guest writes', async () => {
      havingJoined()
      renderUpload(
        fakeApi({
          ...mineWith(),
          uploadPhotos: vi.fn(async () => ({
            results: [{ index: 0, status: 'rejected' as const, code: 'image.corrupt' }],
          })),
        }),
      )
      await screen.findByRole('button', { name: fr.guestbook.open })
      await chooseOnePhoto()
      await userEvent.click(screen.getByRole('button', { name: fr.upload.sendCount(1) }))
      await waitFor(() =>
        expect(screen.getByTestId('upload-item-0')).toHaveAttribute('data-state', 'failed'),
      )

      await openCard()

      expect(
        within(screen.getByTestId('writing-bar')).getByText(fr.upload.queueFailed(1)),
      ).toBeVisible()
    })

    it('folds it away for the voice recorder too', async () => {
      havingJoined()
      vi.stubGlobal(
        'MediaRecorder',
        Object.assign(function () {}, { isTypeSupported: () => true }),
      )
      vi.stubGlobal('isSecureContext', true)
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: vi.fn() },
      })
      renderUpload(fakeApi(mineWith([], { voiceAvailable: true })))

      await userEvent.click(await screen.findByRole('button', { name: fr.guestbookVoice.open }))

      expect(composer()).toHaveAttribute('data-writing')
      vi.unstubAllGlobals()
      Reflect.deleteProperty(navigator, 'mediaDevices')
    })

    it('does not let that line close a recording in hand', async () => {
      const microphone = installFakeMicrophone()
      havingJoined()
      renderUpload(fakeApi(mineWith([], { voiceAvailable: true })))
      await userEvent.click(await screen.findByRole('button', { name: fr.guestbookVoice.open }))
      const line = screen.getByRole('button', { name: fr.upload.writingBack })
      expect(line).toBeEnabled()

      await userEvent.click(screen.getByRole('button', { name: fr.guestbookVoice.record }))
      await screen.findByRole('button', { name: fr.guestbookVoice.stop })

      expect(line).toBeDisabled()
      microphone.uninstall()
    })

    // The pane is out of the way, so only the screen's own edge can cover the send button.
    const rects = (formTop: number, formBottom: number) =>
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const [top, bottom] = this.tagName === 'FORM' ? [formTop, formBottom] : [0, 0]
        return {
          top,
          bottom,
          left: 0,
          right: 0,
          width: 0,
          height: bottom - top,
          x: 0,
          y: top,
        } as DOMRect
      })

    it.each([
      ['scrolls the send button onto the screen', 100, window.innerHeight + 90, 90],
      ['never scrolls the top of the form off the screen', 40, window.innerHeight + 300, 40],
    ])('%s', async (_name, top, bottom, expected) => {
      const scrollBy = vi.fn()
      vi.stubGlobal('scrollBy', scrollBy)
      havingJoined()
      renderUpload(fakeApi(mineWith()))
      rects(top, bottom)

      await openCard()

      expect(scrollBy).toHaveBeenCalledWith({ top: expected, behavior: 'auto' })
      vi.unstubAllGlobals()
    })

    it('does not scroll when the form is already on screen', async () => {
      const scrollBy = vi.fn()
      vi.stubGlobal('scrollBy', scrollBy)
      havingJoined()
      renderUpload(fakeApi(mineWith()))
      rects(100, 250)

      await openCard()

      expect(scrollBy).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
    })
  })

  it('offers no card, and asks the server nothing, when the host has not switched it on', async () => {
    havingJoined(false)
    const api = fakeApi(mineWith())
    renderUpload(api)

    await waitFor(() => expect(api.myPhotos).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: fr.guestbook.title })).toBeNull()
    expect(api.myGuestbook).not.toHaveBeenCalled()
  })

  it('asks its question about the evening, under an eyebrow, and keeps the title’s name (spec 42)', async () => {
    havingJoined()
    renderUpload(fakeApi(mineWith()))

    expect(await screen.findByRole('heading', { name: fr.guestbook.title })).toBeInTheDocument()
    expect(screen.getAllByText(fr.guestbook.title)).toHaveLength(2)
    expect(screen.getByText(/^Un petit mot pour Camille & Sacha/)).toBeVisible()
  })

  it('writes a message and thanks the guest in the words of a moderated event', async () => {
    havingJoined()
    const api = fakeApi(mineWith())
    renderUpload(api)

    await openCard()
    await userEvent.type(screen.getByLabelText(fr.guestbook.label), 'Bravo les mariés')
    await userEvent.click(screen.getByRole('button', { name: fr.guestbook.send }))

    await waitFor(() =>
      expect(api.writeGuestbookEntry).toHaveBeenCalledWith(SLUG, 'Bravo les mariés'),
    )
    expect(await screen.findByText(fr.guestbook.thanksManual)).toBeVisible()
    // The heart seal on the thanks (spec 42), drawn only.
    expect(screen.getByRole('img', { name: fr.guestbook.title, hidden: true })).toBeInTheDocument()
    // One done signal, in the event's palette: the thanks are a plain sentence, not a green success box.
    const thanks = screen.getByText(fr.guestbook.thanksManual)
    expect(thanks).toHaveAttribute('role', 'status')
    expect(thanks.closest('[class*="success"]')).toBeNull()
    // The form folds away and the list is read again.
    expect(screen.queryByLabelText(fr.guestbook.label)).toBeNull()
    await waitFor(() => expect(api.myGuestbook).toHaveBeenCalledTimes(2))
  })

  it('thanks the guest in the words of an event that publishes on arrival, from what the server decided', async () => {
    havingJoined()
    const api = fakeApi({
      ...mineWith(),
      writeGuestbookEntry: vi.fn(async (_slug: string, text: string) => ({
        id: 'entry-9',
        text,
        status: 'published' as const,
        createdAt: '2026-06-20T21:04:11.031Z',
        duplicate: false,
        voice: null,
      })),
    })
    renderUpload(api)

    await openCard()
    await userEvent.type(screen.getByLabelText(fr.guestbook.label), 'Merci')
    await userEvent.click(screen.getByRole('button', { name: fr.guestbook.send }))

    expect(await screen.findByText(fr.guestbook.thanksAuto)).toBeVisible()
  })

  it('does not press send on an empty message', async () => {
    havingJoined()
    renderUpload(fakeApi(mineWith()))

    await openCard()
    await userEvent.type(screen.getByLabelText(fr.guestbook.label), '   ')

    expect(screen.getByRole('button', { name: fr.guestbook.send })).toBeDisabled()
  })

  it('keeps the text and says the limit the server stated when it refuses a long message', async () => {
    havingJoined()
    const api = fakeApi({
      ...mineWith(),
      writeGuestbookEntry: vi.fn(async () => {
        throw new ApiError(400, 'guestbook.tooLong', { max: 500 })
      }),
    })
    renderUpload(api)

    await openCard()
    await userEvent.type(screen.getByLabelText(fr.guestbook.label), 'Trop long')
    await userEvent.click(screen.getByRole('button', { name: fr.guestbook.send }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.guestbook.tooLong(500))
    expect(screen.getByLabelText(fr.guestbook.label)).toHaveValue('Trop long')
  })

  it('says the ceiling in words when the server refuses a fourth message', async () => {
    havingJoined()
    const api = fakeApi({
      ...mineWith(),
      writeGuestbookEntry: vi.fn(async () => {
        throw new ApiError(409, 'guestbook.limitReached', { already: 3 })
      }),
    })
    renderUpload(api)

    await openCard()
    await userEvent.type(screen.getByLabelText(fr.guestbook.label), 'Encore')
    await userEvent.click(screen.getByRole('button', { name: fr.guestbook.send }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.guestbook.errors['guestbook.limitReached'],
    )
  })

  it('announces the counter only at four fifths of the limit and at the limit, not on every key', async () => {
    rememberGuestSession({
      event: aPublicEvent({ allowGuestbook: true, guestbookMaxLength: 10 }),
      displayName: 'Léa',
      privacyNotice: aPrivacyNoticeState(),
    })
    renderUpload(fakeApi(mineWith()))
    await openCard()
    const box = screen.getByLabelText(fr.guestbook.label)
    const live = () => screen.getByTestId('guestbook-announcement').textContent ?? ''

    await userEvent.type(box, 'abcde')
    expect(live()).toBe('')
    await userEvent.type(box, 'fgh')
    expect(live()).toBe(fr.guestbook.counterNear(2))
    await userEvent.type(box, 'i')
    // Still the sentence of the threshold: nothing is announced for the key.
    expect(live()).toBe(fr.guestbook.counterNear(2))
    await userEvent.type(box, 'j')
    expect(live()).toBe(fr.guestbook.counterFull)
    expect(screen.getByText(fr.guestbook.counter(10, 10))).toBeVisible()
  })

  it('keeps the card behind the privacy notice, as the photo picker is', async () => {
    const unread = aPrivacyNoticeState({ acknowledgement: 'none' })
    havingJoined(true, unread)
    renderUpload(fakeApi({ ...mineWith(), privacyNotice: vi.fn(async () => unread) }))

    expect(await screen.findByRole('button', { name: fr.upload.noticeAcknowledge })).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.guestbook.open })).toBeNull()
  })

  it('keeps a closed evening’s card behind the notice too, and offers it once read', async () => {
    const unread = aPrivacyNoticeState({ acknowledgement: 'none' })
    havingJoined(true, unread)
    renderUpload(
      fakeApi({
        ...mineWith(),
        privacyNotice: vi.fn(async () => unread),
        myPhotos: vi.fn(async () => ({ items: [], acceptingUploads: false })),
      }),
    )

    expect(await screen.findByTestId('evening-ended')).toBeVisible()
    expect(await screen.findByRole('button', { name: fr.upload.noticeAcknowledge })).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.guestbook.open })).toBeNull()
  })

  it('still takes a message on a closed evening when the server says it is accepting', async () => {
    havingJoined()
    renderUpload(
      fakeApi({
        ...mineWith([anEntry()]),
        myPhotos: vi.fn(async () => ({ items: [], acceptingUploads: false })),
      }),
    )

    expect(await screen.findByTestId('evening-ended')).toBeVisible()
    expect(await screen.findByRole('button', { name: fr.guestbook.open })).toBeVisible()
  })

  it('lists the messages without the card when the server says it is not accepting', async () => {
    havingJoined()
    renderUpload(fakeApi(mineWith([anEntry()], { accepting: false })))

    expect(await screen.findByText('Une belle soirée')).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.guestbook.open })).toBeNull()
  })

  it.each([404, 403, 401])('hides the whole guestbook, with no error, on a %d', async (status) => {
    havingJoined()
    const api = fakeApi({
      myGuestbook: vi.fn(async () => {
        throw new ApiError(status, 'event.notFound')
      }),
    })
    renderUpload(api)

    await waitFor(() => expect(api.myGuestbook).toHaveBeenCalled())
    await waitFor(() => expect(api.myPhotos).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: fr.guestbook.open })).toBeNull()
    expect(screen.queryByRole('heading', { name: fr.guestbook.mine })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says each status in words, and says a published message is not on the wall when it is not', async () => {
    havingJoined()
    renderUpload(
      fakeApi(
        mineWith(
          [
            anEntry({ id: 'a', status: 'pending', canDelete: false }),
            anEntry({ id: 'b', status: 'published', canDelete: false }),
            anEntry({ id: 'c', status: 'rejected', canDelete: false }),
            anEntry({ id: 'd', status: 'hidden', canDelete: false }),
          ],
          { onWall: false },
        ),
      ),
    )

    expect(await screen.findByText(fr.guestbook.statusPending)).toBeVisible()
    expect(screen.getByText(fr.guestbook.statusPublishedNotOnWall)).toBeVisible()
    expect(screen.getByText(fr.guestbook.statusRejected)).toBeVisible()
    expect(screen.getByText(fr.guestbook.statusHidden)).toBeVisible()
    expect(screen.queryByText(fr.guestbook.statusPublished)).toBeNull()
  })

  it('says a published message is on the screen when the wall shows messages', async () => {
    havingJoined()
    renderUpload(fakeApi(mineWith([anEntry({ status: 'published', canDelete: false })])))

    expect(await screen.findByText(fr.guestbook.statusPublished)).toBeVisible()
  })

  it('offers “Retirer ce message” only on a message the server says can be taken back', async () => {
    havingJoined()
    renderUpload(
      fakeApi(
        mineWith([
          anEntry({ id: 'a', text: 'Retirable', canDelete: true }),
          anEntry({ id: 'b', text: 'Pas retirable', canDelete: false }),
        ]),
      ),
    )

    await screen.findByText('Retirable')
    expect(screen.getAllByRole('button', { name: fr.guestbook.remove })).toHaveLength(1)
  })

  it('asks before taking a message back, then says it is gone and reads the list again', async () => {
    havingJoined()
    const api = fakeApi(mineWith([anEntry()]))
    renderUpload(api)

    await userEvent.click(await screen.findByRole('button', { name: fr.guestbook.remove }))
    const dialog = await screen.findByRole('dialog', { name: fr.guestbook.removeTitle })
    await userEvent.click(within(dialog).getByRole('button', { name: fr.guestbook.removeConfirm }))

    await waitFor(() => expect(api.deleteMyGuestbookEntry).toHaveBeenCalledWith(SLUG, 'entry-1'))
    expect(await screen.findByText(fr.guestbook.removed)).toBeVisible()
    await waitFor(() => expect(api.myGuestbook).toHaveBeenCalledTimes(2))
  })

  it('keeps the message and says why when the server refuses the removal', async () => {
    havingJoined()
    const api = fakeApi({
      ...mineWith([anEntry()]),
      deleteMyGuestbookEntry: vi.fn(async () => {
        throw new ApiError(403, 'guestbook.deleteForbidden')
      }),
    })
    renderUpload(api)

    await userEvent.click(await screen.findByRole('button', { name: fr.guestbook.remove }))
    const dialog = await screen.findByRole('dialog', { name: fr.guestbook.removeTitle })
    await userEvent.click(within(dialog).getByRole('button', { name: fr.guestbook.removeConfirm }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.guestbook.errors['guestbook.deleteForbidden'],
    )
    expect(screen.getByText('Une belle soirée')).toBeVisible()
    expect(screen.queryByText(fr.guestbook.removed)).toBeNull()
  })

  it('names the messages in the confirmation of “delete everything” when there is a guestbook', async () => {
    havingJoined()
    renderUpload(fakeApi(mineWith([anEntry()])))

    await userEvent.click(await screen.findByRole('button', { name: fr.upload.eraseOpen }))
    const dialog = await screen.findByRole('dialog', { name: fr.upload.eraseTitle })

    expect(dialog).toHaveTextContent(fr.guestbook.eraseBody)
  })

  it('words the privacy notice for messages too once the notice carries the guestbook', async () => {
    const unread = aPrivacyNoticeState({
      acknowledgement: 'none',
      notice: aPrivacyNotice({ guestbook: true }),
    })
    havingJoined(true, unread)
    renderUpload(fakeApi({ ...mineWith(), privacyNotice: vi.fn(async () => unread) }))

    await screen.findByText(fr.upload.noticeGist.selfRemovalMinutes(15))
    await openNoticeDetail()
    expect(await screen.findByText(fr.guestbook.noticeWhatHappens)).toBeVisible()
    expect(screen.getByText(fr.guestbook.noticeMessageAudience)).toBeVisible()
  })

  it('shows the text of a message as text, never as markup', async () => {
    havingJoined()
    renderUpload(fakeApi(mineWith([anEntry({ text: '<img src=x onerror=alert(1)>' })])))

    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeVisible()
    expect(document.querySelector('img[src="x"]')).toBeNull()
  })
})
