import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { Link, Route, Routes, useNavigate } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { en } from '../../lib/i18n/en'
import notice from '../../design-system/components/Notice.module.css'
import { classesOf, cls } from '../../testing/classesOf'
import {
  aGallery,
  aGalleryPhoto,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { GALLERY_REFRESH_MS } from './hooks/useGallery'
import { GalleryPage } from './GalleryPage'
import type { Api } from '../../lib/api/client'

const TOKEN = 'Q'.repeat(43)

const render = (api: Api, locale: 'fr' | 'en' = 'fr') =>
  renderWithProviders(<GalleryPage />, {
    api,
    route: `/g/${TOKEN}`,
    path: '/g/:token',
    locale,
  })

const refusing = (code: string, status: number): Partial<Api> => ({
  gallery: vi.fn(async () => {
    throw new ApiError(status, code)
  }),
})

describe('GalleryPage', () => {
  it('says the album is opening while the first answer is on its way', () => {
    render(fakeApi({ gallery: vi.fn(() => new Promise<never>(() => undefined)) }))

    expect(screen.getByRole('status')).toHaveTextContent(fr.gallery.opening)
  })

  it('opens onto the event, its size and its expiry, with the token it was given', async () => {
    const api = fakeApi()
    render(api)

    expect(await screen.findByRole('heading', { level: 1, name: 'Camille & Sacha' })).toBeVisible()
    expect(screen.getByText(fr.gallery.photoCount(2))).toBeVisible()
    expect(screen.getByText(fr.gallery.privacyNote)).toBeVisible()
    expect(api.gallery).toHaveBeenCalledWith(TOKEN, expect.anything())
  })

  it('reads the day of the evening in its own zone, never the reader’s (spec 54)', async () => {
    const gallery = vi.fn(async () =>
      aGallery({ startsAt: '2026-12-12T13:00:00.000Z', timeZone: 'Pacific/Auckland' }),
    )
    render(fakeApi({ gallery }))

    expect(await screen.findByText(/^13 décembre 2026 ·/)).toBeVisible()
  })

  it('writes the expiry as a long date with no time, in the reader’s language', async () => {
    const gallery = vi.fn(async () => aGallery({ expiresAt: '2027-01-02T12:00:00.000Z' }))
    const { unmount } = render(fakeApi({ gallery }))

    expect(await screen.findByText('Disponible jusqu’au 2 janvier 2027')).toBeVisible()
    unmount()
    render(fakeApi({ gallery }), 'en')
    expect(await screen.findByText(en.gallery.availableUntil('January 2, 2027'))).toBeVisible()
  })

  it('shows one tile per published photograph, each named for what it does', async () => {
    render(fakeApi())

    const tiles = await screen.findAllByRole('button', { name: /Agrandir la photo/ })
    expect(tiles.map((tile) => tile.getAttribute('aria-label'))).toEqual([
      fr.gallery.openPhoto(1),
      fr.gallery.openPhoto(2),
    ])
  })

  it('offers the whole album as one download, by a plain link the browser saves', async () => {
    render(
      fakeApi({
        gallery: vi.fn(async () =>
          aGallery({ archiveUrl: '/api/gallery-media/l/album.zip?e=1&s=x' }),
        ),
      }),
    )

    const link = await screen.findByRole('link', { name: fr.gallery.downloadAll })
    expect(link).toHaveAttribute('href', '/api/gallery-media/l/album.zip?e=1&s=x')
    expect(link).toHaveAttribute('download')
  })

  describe('when the server refuses the archive', () => {
    const ZIP = '/api/gallery-media/l/album.zip?e=1&s=x'
    const answers = (status: number, headers: Record<string, string> = {}) => {
      const fetchMock = vi.fn(
        async (_url: string, _init?: RequestInit) => new Response(null, { status, headers }),
      )
      vi.stubGlobal('fetch', fetchMock)
      return fetchMock
    }
    const started = () => {
      const clicked = vi.fn()
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        clicked(this.getAttribute('href'), this.hasAttribute('download'))
      })
      return clicked
    }
    afterEach(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })

    const open = async (locale: 'fr' | 'en' = 'fr') => {
      render(fakeApi({ gallery: vi.fn(async () => aGallery({ archiveUrl: ZIP })) }), locale)
      const table = locale === 'fr' ? fr : en
      return screen.findByRole('link', { name: table.gallery.downloadAll })
    }

    it.each([
      [429, { 'Retry-After': '30' }, fr.gallery.downloadBusy(30)],
      [503, { 'Retry-After': '30' }, fr.gallery.downloadNotReady(30)],
      [404, {}, fr.gallery.downloadFailed],
    ])('says a sentence on %i and starts no download', async (status, headers, sentence) => {
      const fetchMock = answers(status, headers as Record<string, string>)
      const link = await open()
      const clicked = started()

      await userEvent.click(link)

      expect(await screen.findByText(sentence)).toBeVisible()
      expect(fetchMock).toHaveBeenCalledWith(ZIP, expect.objectContaining({ method: 'HEAD' }))
      expect(clicked).not.toHaveBeenCalled()
    })

    it('says it in the reader’s language', async () => {
      answers(429)
      const link = await open('en')

      await userEvent.click(link)

      expect(await screen.findByText(en.gallery.downloadBusy(null))).toBeVisible()
    })

    it('lets the browser save the archive itself when the server agrees', async () => {
      answers(204)
      const link = await open()
      const clicked = started()

      await userEvent.click(link)

      await waitFor(() => expect(clicked).toHaveBeenCalledExactlyOnceWith(ZIP, true))
    })
  })

  it('tells the grid how many tiles it holds, so a short album is centred (spec 55, 4.7)', async () => {
    render(
      fakeApi({
        galleryPhotos: vi.fn(async () => ({
          items: [aGalleryPhoto({ id: 'p1' }), aGalleryPhoto({ id: 'p2' })],
          nextCursor: null,
        })),
      }),
    )

    const tile = await screen.findByRole('button', { name: fr.gallery.openPhoto(1) })

    expect(tile.closest('ul')?.style.getPropertyValue('--tiles')).toBe('2')
  })

  it('opens a photograph larger, with its caption and its full-resolution download', async () => {
    render(
      fakeApi({
        galleryPhotos: vi.fn(async () => ({
          items: [aGalleryPhoto({ id: 'p1', caption: 'Les confettis !' })],
          nextCursor: null,
        })),
      }),
    )

    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.openPhoto(1) }))

    const dialog = screen.getByRole('dialog', { name: fr.gallery.viewerTitle(1, 2) })
    // The caption is read once, as the figcaption. The image beside it is `alt=""`: with the
    // same words as its alt a screen reader said the caption twice, as image and as caption.
    expect(within(dialog).getByText('Les confettis !')).toBeVisible()
    expect(within(dialog).queryByRole('img')).toBeNull()
    expect(within(dialog).getByRole('presentation')).toHaveAttribute(
      'src',
      '/api/gallery-media/link-1/p1/display?e=1&s=b',
    )
    const download = within(dialog).getByRole('link', { name: fr.gallery.download })
    expect(download).toHaveAttribute('href', '/api/gallery-media/link-1/p1/original?e=1&s=c')
    expect(download).toHaveAttribute('download')
  })

  it('walks the album from the viewer, by the buttons and by the arrow keys, and stops at the ends', async () => {
    render(fakeApi())

    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.openPhoto(1) }))
    const previous = screen.getByRole('button', { name: fr.gallery.previousPhoto })
    const next = screen.getByRole('button', { name: fr.gallery.nextPhoto })
    expect(screen.getByRole('dialog', { name: fr.gallery.viewerTitle(1, 2) })).toBeVisible()
    expect(previous).toBeDisabled()

    await userEvent.click(next)
    expect(screen.getByRole('dialog', { name: fr.gallery.viewerTitle(2, 2) })).toBeVisible()
    expect(screen.getByRole('button', { name: fr.gallery.nextPhoto })).toBeDisabled()

    // The button the keyboard was on is disabled now: the focus moves to the other one.
    expect(screen.getByRole('button', { name: fr.gallery.previousPhoto })).toHaveFocus()

    await userEvent.keyboard('{ArrowLeft}')
    expect(screen.getByRole('dialog', { name: fr.gallery.viewerTitle(1, 2) })).toBeVisible()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('dialog', { name: fr.gallery.viewerTitle(2, 2) })).toBeVisible()
    // Past the last one the arrow does nothing, it does not wrap.
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('dialog', { name: fr.gallery.viewerTitle(2, 2) })).toBeVisible()
  })

  it('gives the focus back to the thumbnail that opened the viewer when it closes', async () => {
    render(fakeApi())
    const tile = await screen.findByRole('button', { name: fr.gallery.openPhoto(1) })

    await userEvent.click(tile)
    await userEvent.click(screen.getByRole('button', { name: fr.ui.dialogClose }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(tile).toHaveFocus()
  })

  it('names a photograph with no caption by its place in the album', async () => {
    render(fakeApi())

    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.openPhoto(2) }))

    // No caption, so no figcaption to carry the name: the alt is all a screen reader has.
    expect(screen.getByRole('img', { name: fr.gallery.photoAlt(2) })).toBeVisible()
    expect(document.querySelector('figcaption')).toBeNull()
  })

  it('marks a clip as a video and downloads it as one', async () => {
    render(
      fakeApi({
        galleryPhotos: vi.fn(async () => ({
          items: [aGalleryPhoto({ id: 'c1', kind: 'clip' })],
          nextCursor: null,
        })),
      }),
    )

    expect(await screen.findByText(fr.gallery.clipBadge)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: fr.gallery.openPhoto(1) }))
    expect(screen.getByRole('link', { name: fr.gallery.downloadClip })).toBeVisible()
  })

  it('says so when nothing has been published yet, and offers no empty download', async () => {
    render(
      fakeApi({
        gallery: vi.fn(async () => aGallery({ photoCount: 0 })),
        galleryPhotos: vi.fn(async () => ({ items: [], nextCursor: null })),
      }),
    )

    expect(await screen.findByRole('heading', { name: fr.gallery.empty })).toBeVisible()
    expect(screen.queryByRole('link', { name: fr.gallery.downloadAll })).toBeNull()
  })

  it('loads the next page with the cursor the server sealed, and keeps what is on screen', async () => {
    const galleryPhotos = vi
      .fn<Api['galleryPhotos']>()
      .mockResolvedValueOnce({ items: [aGalleryPhoto({ id: 'p1' })], nextCursor: 'sealed.1' })
      .mockResolvedValueOnce({ items: [aGalleryPhoto({ id: 'p2' })], nextCursor: null })
    render(fakeApi({ galleryPhotos }))

    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.loadMore }))

    await waitFor(() => expect(screen.getAllByRole('button', { name: /Agrandir/ })).toHaveLength(2))
    expect(galleryPhotos).toHaveBeenLastCalledWith(TOKEN, 'sealed.1')
    expect(screen.queryByRole('button', { name: fr.gallery.loadMore })).toBeNull()
  })

  it('says why the next page could not be loaded, and keeps what is on screen', async () => {
    const galleryPhotos = vi
      .fn<Api['galleryPhotos']>()
      .mockResolvedValueOnce({ items: [aGalleryPhoto({ id: 'p1' })], nextCursor: 'sealed.1' })
      .mockRejectedValueOnce(ApiError.network())
    render(fakeApi({ galleryPhotos }))

    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.loadMore }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    expect(screen.getAllByRole('button', { name: /Agrandir/ })).toHaveLength(1)
  })

  it('frames the failure of the next page, like the host’s failures, not as a bare red line', async () => {
    const galleryPhotos = vi
      .fn<Api['galleryPhotos']>()
      .mockResolvedValueOnce({ items: [aGalleryPhoto({ id: 'p1' })], nextCursor: 'sealed.1' })
      .mockRejectedValueOnce(ApiError.network())
    render(fakeApi({ galleryPhotos }))

    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.loadMore }))

    expect(classesOf(await screen.findByRole('alert'))).toContain(cls(notice, 'boxed'))
  })

  it('answers a dead link with one neutral screen', async () => {
    render(fakeApi(refusing('gallery.notAvailable', 404)))

    expect(
      await screen.findByRole('heading', { level: 1, name: fr.gallery.unavailableTitle }),
    ).toBeVisible()
    expect(screen.getByText(fr.gallery.unavailableHint)).toBeVisible()
  })

  it('asks for the password, then opens the album with it', async () => {
    let unlocked = false
    const api = fakeApi({
      gallery: vi.fn(async () => {
        if (!unlocked) throw new ApiError(401, 'gallery.passwordRequired')
        return aGallery()
      }),
      unlockGallery: vi.fn(async () => {
        unlocked = true
      }),
    })
    render(api)

    await userEvent.type(
      await screen.findByLabelText(fr.gallery.passwordLabel),
      'les mariés de juin',
    )
    await userEvent.click(screen.getByRole('button', { name: fr.gallery.unlock }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Camille & Sacha' })).toBeVisible()
    expect(api.unlockGallery).toHaveBeenCalledWith(TOKEN, 'les mariés de juin')
  })

  it('says the password is wrong, on the field, and keeps the form', async () => {
    render(
      fakeApi({
        ...refusing('gallery.passwordRequired', 401),
        unlockGallery: vi.fn(async () => {
          throw new ApiError(401, 'gallery.wrongPassword')
        }),
      }),
    )

    await userEvent.type(
      await screen.findByLabelText(fr.gallery.passwordLabel),
      'mauvais mot de passe',
    )
    await userEvent.click(screen.getByRole('button', { name: fr.gallery.unlock }))

    expect(await screen.findByText(fr.errors['gallery.wrongPassword'])).toBeVisible()
    expect(screen.getByLabelText(fr.gallery.passwordLabel)).toBeVisible()
  })

  it('shows the neutral screen when the link dies while the password form is open', async () => {
    render(
      fakeApi({
        ...refusing('gallery.passwordRequired', 401),
        unlockGallery: vi.fn(async () => {
          throw new ApiError(404, 'gallery.notAvailable')
        }),
      }),
    )

    await userEvent.type(
      await screen.findByLabelText(fr.gallery.passwordLabel),
      'les mariés de juin',
    )
    await userEvent.click(screen.getByRole('button', { name: fr.gallery.unlock }))

    expect(await screen.findByRole('heading', { name: fr.gallery.unavailableTitle })).toBeVisible()
  })

  it('offers a retry for a failure that is not the link’s', async () => {
    const gallery = vi
      .fn<Api['gallery']>()
      .mockRejectedValueOnce(ApiError.network())
      .mockResolvedValue(aGallery())
    render(fakeApi({ gallery }))

    const failure = await screen.findByRole('alert')
    expect(failure).toHaveTextContent(fr.errors.network)
    expect(classesOf(failure)).toContain(cls(notice, 'boxed'))
    await userEvent.click(screen.getByRole('button', { name: fr.app.retry }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Camille & Sacha' })).toBeVisible()
  })

  it('tells a crawler reading the markup not to index or follow the page', async () => {
    render(fakeApi())
    await screen.findByRole('heading', { level: 1 })

    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex,nofollow',
    )
  })

  it('speaks the reader’s language and leaves the host’s words alone', async () => {
    render(fakeApi(), 'en')

    expect(await screen.findByRole('heading', { level: 1, name: 'Camille & Sacha' })).toBeVisible()
    expect(screen.getByText(en.gallery.photoCount(2))).toBeVisible()
  })
})

/** The browser's Back, which is what a phone's gesture does. */
function BackGesture() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(-1)}>
      back gesture
    </button>
  )
}

describe('GalleryPage: Back from a photograph (A6)', () => {
  const renderWithBack = (api: Api) =>
    renderWithProviders(
      <>
        <GalleryPage />
        <BackGesture />
      </>,
      { api, route: `/g/${TOKEN}`, path: '/g/:token' },
    )

  it('closes the photograph and stays on the album, with its place kept', async () => {
    renderWithBack(fakeApi())
    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.openPhoto(2) }))
    expect(screen.getByRole('dialog')).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: 'back gesture' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { level: 1, name: 'Camille & Sacha' })).toBeVisible()
    expect(screen.getAllByRole('button', { name: /Agrandir/ })).toHaveLength(2)
  })

  it('is closed by its own close button the same way, leaving nothing behind it', async () => {
    renderWithBack(fakeApi())
    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.openPhoto(1) }))

    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: fr.ui.dialogClose }),
    )

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // A second Back would leave the album, which is the page's first entry: nothing is
    // left in between for it to stop on.
    expect(screen.getByRole('heading', { level: 1, name: 'Camille & Sacha' })).toBeVisible()
  })
})

describe('GalleryPage: closing a photograph twice in a row (A6)', () => {
  it('goes back once, so a double tap does not leave the album', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/" element={<Link to={`/g/${TOKEN}`}>to album</Link>} />
        <Route path="/g/:token" element={<GalleryPage />} />
      </Routes>,
      { api: fakeApi(), route: '/' },
    )
    await userEvent.click(screen.getByRole('link', { name: 'to album' }))
    await userEvent.click(await screen.findByRole('button', { name: fr.gallery.openPhoto(1) }))

    // Two taps before React has re-rendered: the second sees the same handler as the first.
    const close = within(screen.getByRole('dialog')).getByRole('button', {
      name: fr.ui.dialogClose,
    })
    act(() => {
      close.click()
      close.click()
    })

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { level: 1, name: 'Camille & Sacha' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'to album' })).toBeNull()
  })
})

describe('GalleryPage: the open photograph through a refresh (BUG-25)', () => {
  const caption = (id: string) => `Photo ${id}`

  it('keeps showing the same photograph when a refresh changes the list under it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      let items = ['p1', 'p2', 'p3']
      const galleryPhotos = vi.fn(async () => ({
        items: items.map((id) => aGalleryPhoto({ id, caption: caption(id) })),
        nextCursor: null,
      }))
      render(fakeApi({ galleryPhotos }))
      await act(async () => vi.advanceTimersByTimeAsync(0))
      fireEvent.click(screen.getByRole('button', { name: fr.gallery.openPhoto(2) }))
      expect(within(screen.getByRole('dialog')).getByText(caption('p2'))).toBeVisible()

      // The host hides p1 while a guest has p2 open: p2 is now the first of the list.
      items = ['p2', 'p3']
      await act(async () => vi.advanceTimersByTimeAsync(GALLERY_REFRESH_MS))

      expect(within(screen.getByRole('dialog')).getByText(caption('p2'))).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it('closes the viewer when the photograph it showed is gone, rather than showing another', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      let items = ['p1', 'p2', 'p3']
      const galleryPhotos = vi.fn(async () => ({
        items: items.map((id) => aGalleryPhoto({ id, caption: caption(id) })),
        nextCursor: null,
      }))
      render(fakeApi({ galleryPhotos }))
      await act(async () => vi.advanceTimersByTimeAsync(0))
      fireEvent.click(screen.getByRole('button', { name: fr.gallery.openPhoto(2) }))

      items = ['p1', 'p3']
      await act(async () => vi.advanceTimersByTimeAsync(GALLERY_REFRESH_MS))

      expect(screen.queryByText(caption('p3'), { selector: 'figcaption' })).toBeNull()
      expect(screen.queryByText(caption('p2'))).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
