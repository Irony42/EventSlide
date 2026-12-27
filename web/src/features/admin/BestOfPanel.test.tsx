import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { BestOfPanel } from './BestOfPanel'
import type { Api } from '../../lib/api/client'

const SLUG = 'camille-et-sacha'

const render = (api: Api, canStar = true) =>
  renderWithProviders(<BestOfPanel slug={SLUG} canStar={canStar} />, { api })

describe('BestOfPanel', () => {
  it('invites the host to star photos, and offers no ZIP, when there is no favourite', async () => {
    render(fakeApi())

    expect(await screen.findByText(fr.admin.bestOfNone)).toBeVisible()
    expect(screen.getByRole('button', { name: fr.admin.bestOfDownload })).toBeDisabled()
  })

  it('shows the server count and links the ZIP of the favourites', async () => {
    render(fakeApi({ highlights: vi.fn(async () => ({ count: 12 })) }))

    expect(await screen.findByText(fr.admin.bestOfCount(12))).toBeVisible()
    expect(screen.getByRole('link', { name: fr.admin.bestOfDownload })).toHaveAttribute(
      'href',
      `/api/events/${SLUG}/best-of.zip`,
    )
  })

  it('pre-selects the twenty most liked, says so, and reads the count again', async () => {
    const highlights = vi.fn(async () => ({ count: 0 }))
    const preselectHighlights = vi.fn(async () => ({ added: 3 }))
    render(fakeApi({ highlights, preselectHighlights }))

    await userEvent.click(await screen.findByRole('button', { name: fr.admin.bestOfPreselect }))

    await waitFor(() => expect(preselectHighlights).toHaveBeenCalledWith(SLUG, 20))
    // The number that was really added, not the twenty that were asked for (spec 55, 4.3).
    expect(await screen.findByText(fr.admin.bestOfPreselected(3))).toBeVisible()
    await waitFor(() => expect(highlights).toHaveBeenCalledTimes(2))
  })

  it('says when the pre-selection had nothing to add', async () => {
    render(fakeApi({ preselectHighlights: vi.fn(async () => ({ added: 0 })) }))

    await userEvent.click(await screen.findByRole('button', { name: fr.admin.bestOfPreselect }))

    expect(await screen.findByText(fr.admin.bestOfPreselectNothing)).toBeVisible()
  })

  it('does not offer the pre-selection where the event can no longer be moderated', async () => {
    render(fakeApi(), false)

    await screen.findByText(fr.admin.bestOfNone)
    expect(screen.queryByRole('button', { name: fr.admin.bestOfPreselect })).toBeNull()
  })

  it('says why the pre-selection failed', async () => {
    render(
      fakeApi({
        preselectHighlights: vi.fn(async () => {
          throw new ApiError(409, 'photo.illegalTransition')
        }),
      }),
    )

    await userEvent.click(await screen.findByRole('button', { name: fr.admin.bestOfPreselect }))

    expect(await screen.findByText(fr.errors['photo.illegalTransition'])).toBeVisible()
  })

  it('renders nothing against a server that does not know the routes', async () => {
    const highlights = vi.fn(async () => {
      throw new ApiError(404, 'request.notFound')
    })
    render(fakeApi({ highlights }))

    await waitFor(() => expect(highlights).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('heading', { name: fr.admin.bestOf })).toBeNull())
    expect(screen.queryByText(fr.admin.bestOfHint)).toBeNull()
    expect(screen.queryByText(fr.admin.bestOfNone)).toBeNull()
  })

  it('keeps an absent event an error rather than hiding the panel', async () => {
    render(
      fakeApi({
        highlights: vi.fn(async () => {
          throw new ApiError(404, 'event.notFound')
        }),
      }),
    )

    expect(await screen.findByText(fr.errors['event.notFound'])).toBeVisible()
  })
})

describe('BestOfPanel, the highlight video', () => {
  const reel = (status: string, extra = {}) => ({
    status,
    photoCount: 5,
    updatedAt: '2026-11-02T10:00:00.000Z',
    ...extra,
  })
  const withReel = (r: unknown, more: Partial<Api> = {}) =>
    fakeApi({ highlights: vi.fn(async () => ({ count: 5, reel: r })), ...more } as Partial<Api>)

  it('offers no video without a favourite', async () => {
    render(fakeApi())
    await screen.findByText(fr.admin.bestOfNone)
    expect(screen.queryByText(fr.admin.reelTitle)).toBeNull()
  })

  it('asks for the video and says it was started', async () => {
    const requestReel = vi.fn(async () => reel('queued'))
    render(withReel(null, { requestReel } as Partial<Api>))

    await userEvent.click(await screen.findByRole('button', { name: fr.admin.reelCreate }))

    await waitFor(() => expect(requestReel).toHaveBeenCalledWith(SLUG))
    expect(await screen.findByText(fr.admin.reelAsked)).toBeVisible()
  })

  it.each([
    ['ready', null, reel('done', { updatedAt: '2026-11-02T10:01:00.000Z' })],
    ['ready again', reel('done'), reel('done', { updatedAt: '2026-11-02T10:05:00.000Z' })],
    ['failed', null, reel('failed', { updatedAt: '2026-11-02T10:01:00.000Z' })],
    ['out of date', null, reel('stale', { updatedAt: '2026-11-02T10:01:00.000Z' })],
  ])(
    'no longer says the video was started once it is %s',
    async (_, before, after) => {
      let current: unknown = before
      const requestReel = vi.fn(async () => {
        current = reel('queued', { updatedAt: '2026-11-02T10:00:30.000Z' })
        return current
      })
      const highlights = vi.fn(async () => ({ count: 5, reel: current }))
      const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
      try {
        render(fakeApi({ highlights, requestReel } as Partial<Api>))
        const name = before === null ? fr.admin.reelCreate : fr.admin.reelRedo
        await userEvent.click(await screen.findByRole('button', { name }))
        expect(await screen.findByText(fr.admin.reelAsked)).toBeVisible()

        current = after

        await waitFor(() => expect(screen.queryByText(fr.admin.reelAsked)).toBeNull(), {
          timeout: 5000,
        })
      } finally {
        visible.mockRestore()
      }
    },
    10000,
  )

  it.each([
    ['queued', fr.admin.reelQueued],
    ['running', fr.admin.reelRunning],
    ['stale', fr.admin.reelStale],
  ])('says the video is %s', async (status, text) => {
    render(withReel(reel(status)))
    expect(await screen.findByText(text)).toBeVisible()
  })

  it('disables the button while the video is made', async () => {
    render(withReel(reel('running')))
    await screen.findByText(fr.admin.reelRunning)
    expect(screen.getByRole('button', { name: fr.admin.reelRedo })).toBeDisabled()
  })

  it('reads the state again every three seconds while it is made', async () => {
    const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    try {
      const highlights = vi.fn(async () => ({ count: 5, reel: reel('running') }))
      render(fakeApi({ highlights } as Partial<Api>))
      await screen.findByText(fr.admin.reelRunning)
      await waitFor(() => expect(highlights.mock.calls.length).toBeGreaterThan(1), {
        timeout: 5000,
      })
    } finally {
      visible.mockRestore()
    }
  }, 10000)

  it('explains a failure with its own code, and a generic sentence for an unknown one', async () => {
    const { unmount } = render(withReel(reel('failed', { failureCode: 'reel.timedOut' })))
    expect(await screen.findByText(fr.errors['reel.timedOut'])).toBeVisible()
    unmount()
    render(withReel(reel('failed', { failureCode: 'who.knows' })))
    expect(await screen.findByText(fr.admin.reelFailed)).toBeVisible()
  })

  it('plays and links the finished video', async () => {
    const { container } = render(withReel(reel('done', { durationMs: 20000, byteSize: 9 })))

    expect(await screen.findByText(fr.admin.reelReady(5))).toBeVisible()
    expect(container.querySelector('video')).toHaveAttribute(
      'src',
      `/api/events/${SLUG}/highlights/reel.mp4`,
    )
    expect(screen.getByRole('link', { name: fr.admin.reelDownload })).toBeVisible()
  })

  it('says why a refusal happened', async () => {
    render(
      withReel(null, {
        requestReel: vi.fn(async () => {
          throw new ApiError(409, 'reel.notEnoughPhotos')
        }),
      } as Partial<Api>),
    )
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.reelCreate }))
    expect(await screen.findByText(fr.errors['reel.notEnoughPhotos'])).toBeVisible()
  })

  it('removes the video step when the server has no transcoder', async () => {
    render(
      withReel(null, {
        requestReel: vi.fn(async () => {
          throw new ApiError(500, 'reel.transcoderUnavailable')
        }),
      } as Partial<Api>),
    )
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.reelCreate }))
    await waitFor(() => expect(screen.queryByText(fr.admin.reelTitle)).toBeNull())
  })

  describe('the favourites themselves (spec 55, 4.3)', () => {
    const favourite = (id: string, caption: string | null = null) => ({
      id,
      thumbUrl: `/api/events/${SLUG}/photos/${id}/thumb`,
      caption,
    })
    const two = [favourite('p1', 'Les confettis'), favourite('p2')]

    it('shows their thumbnails, named by their caption or by their place', async () => {
      render(fakeApi({ highlights: vi.fn(async () => ({ count: 2, photos: two })) }))

      expect(await screen.findByRole('img', { name: 'Les confettis' })).toHaveAttribute(
        'src',
        two[0]?.thumbUrl,
      )
      expect(screen.getByRole('img', { name: fr.admin.bestOfPhoto(2) })).toBeVisible()
      expect(screen.queryByText(fr.admin.bestOfShown(2, 2))).toBeNull()
    })

    it('takes a star off with the star on the photograph, and reads the favourites again', async () => {
      const highlights = vi
        .fn<Api['highlights']>()
        .mockResolvedValueOnce({ count: 2, photos: two })
        .mockResolvedValue({ count: 1, photos: two.slice(1) })
      const api = fakeApi({ highlights })
      render(api)

      await userEvent.click(
        await screen.findByRole('button', { name: fr.admin.bestOfRemove('Les confettis') }),
      )

      expect(api.unhighlightPhoto).toHaveBeenCalledWith(SLUG, 'p1')
      expect(await screen.findByText(fr.admin.bestOfCount(1))).toBeVisible()
      expect(screen.queryByRole('img', { name: 'Les confettis' })).toBeNull()
      // The focus goes to the star that took its place, not to the top of the page.
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: fr.admin.bestOfRemove(fr.admin.bestOfPhoto(1)) }),
        ).toHaveFocus(),
      )
    })

    it('says why a star could not be taken off, and keeps the photograph', async () => {
      render(
        fakeApi({
          highlights: vi.fn(async () => ({ count: 2, photos: two })),
          unhighlightPhoto: vi.fn(async () => {
            throw new ApiError(409, 'event.notModeratable')
          }),
        }),
      )

      await userEvent.click(
        await screen.findByRole('button', { name: fr.admin.bestOfRemove('Les confettis') }),
      )

      expect(await screen.findByText(fr.errors['event.notModeratable'])).toBeVisible()
      expect(screen.getByRole('img', { name: 'Les confettis' })).toBeVisible()
    })

    it('gives the focus back to the star that could not be taken off', async () => {
      let refuse: (cause: unknown) => void = () => {}
      const unhighlightPhoto = vi.fn(
        () =>
          new Promise<void>((_, reject) => {
            refuse = reject
          }),
      )
      render(
        fakeApi({
          highlights: vi.fn(async () => ({ count: 2, photos: two })),
          unhighlightPhoto,
        }),
      )
      const name = fr.admin.bestOfRemove('Les confettis')
      const star = await screen.findByRole('button', { name })

      await userEvent.click(star)
      await waitFor(() => expect(star).toBeDisabled())
      // A browser drops the focus of a button that becomes disabled; jsdom does not.
      document.body.tabIndex = -1
      document.body.focus()
      document.body.removeAttribute('tabindex')
      expect(star).not.toHaveFocus()
      refuse(new ApiError(409, 'event.notModeratable'))

      await waitFor(() => expect(star).toHaveFocus())
    })

    it('shows them without a star where the evening can no longer be moderated', async () => {
      render(fakeApi({ highlights: vi.fn(async () => ({ count: 2, photos: two })) }), false)

      expect(await screen.findByRole('img', { name: 'Les confettis' })).toBeVisible()
      expect(
        screen.queryByRole('button', { name: fr.admin.bestOfRemove('Les confettis') }),
      ).toBeNull()
    })

    it('says how many it shows out of how many when there are more', async () => {
      render(fakeApi({ highlights: vi.fn(async () => ({ count: 30, photos: two })) }))

      expect(await screen.findByText(fr.admin.bestOfShown(2, 30))).toBeVisible()
    })

    it('keeps the focus on the pre-selection once the last favourite is taken off', async () => {
      const highlights = vi
        .fn<Api['highlights']>()
        .mockResolvedValueOnce({ count: 1, photos: two.slice(0, 1) })
        .mockResolvedValue({ count: 0, photos: [] })
      render(fakeApi({ highlights }))

      await userEvent.click(
        await screen.findByRole('button', { name: fr.admin.bestOfRemove('Les confettis') }),
      )

      await waitFor(() =>
        expect(screen.getByRole('button', { name: fr.admin.bestOfPreselect })).toHaveFocus(),
      )
    })

    it('still says a montage is out of date once the last star is off, and offers none', async () => {
      render(
        fakeApi({
          highlights: vi.fn(async () => ({
            count: 0,
            photos: [],
            reel: {
              status: 'stale' as const,
              photoCount: 3,
              updatedAt: '2026-12-02T12:00:00.000Z',
            },
          })),
        }),
      )

      expect(await screen.findByText(fr.admin.reelStale)).toBeVisible()
      expect(screen.getByRole('button', { name: fr.admin.reelRedo })).toBeDisabled()
    })
  })
})
