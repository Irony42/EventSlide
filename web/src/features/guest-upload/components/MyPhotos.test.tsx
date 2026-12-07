import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { aGuestPhoto, renderWithProviders } from '../../../testing/renderWithProviders'
import notice from '../../../design-system/components/Notice.module.css'
import { fr } from '../../../lib/i18n/fr'
import { classesOf, cls } from '../../../testing/classesOf'
import { MyPhotos } from './MyPhotos'
import type { Developed } from '../hooks/useMyPhotos'
import styles from './MyPhotos.module.css'

describe('MyPhotos', () => {
  const renderPhotos = (...photos: Parameters<typeof aGuestPhoto>[0][]) =>
    renderWithProviders(
      <MyPhotos
        photos={photos.map((photo) => aGuestPhoto(photo))}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onDelete={vi.fn(() => Promise.resolve())}
      />,
    )

  it('labels a photo with the mission it was filed under, next to its status', () => {
    renderPhotos({ id: 'photo-1', missionPrompt: 'un selfie avec les mariés' })

    const row = screen.getByRole('listitem')
    expect(within(row).getByText(fr.upload.mineMission('un selfie avec les mariés'))).toBeVisible()
    expect(within(row).getByRole('img', { name: fr.upload.statusPending })).toBeVisible()
  })

  it('shows each photo its own mission, and none for a photo without one', () => {
    renderPhotos(
      { id: 'photo-1', missionPrompt: 'un selfie' },
      { id: 'photo-2', missionPrompt: 'la piste de danse' },
      { id: 'photo-3', missionPrompt: null },
    )

    const [first, second, third] = screen.getAllByRole('listitem')
    expect(first).toHaveTextContent(fr.upload.mineMission('un selfie'))
    expect(second).toHaveTextContent(fr.upload.mineMission('la piste de danse'))
    expect(third).not.toHaveTextContent(fr.upload.mineMission(''))
    expect(third).not.toHaveTextContent(fr.upload.mineChallenge)
  })

  it('labels a photo that answers a challenge, and no other', () => {
    renderPhotos({ id: 'photo-1', answeredChallenge: true }, { id: 'photo-2' })

    const [first, second] = screen.getAllByRole('listitem')
    expect(first).toHaveTextContent(fr.upload.mineChallenge)
    expect(second).not.toHaveTextContent(fr.upload.mineChallenge)
  })

  it('shows a photo awaiting the host in black and white, and only that one (ADR 0010)', () => {
    renderWithProviders(
      <MyPhotos
        photos={[
          aGuestPhoto({ id: 'photo-1', status: 'pending' }),
          aGuestPhoto({ id: 'photo-2', status: 'published' }),
        ]}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onDelete={vi.fn(() => Promise.resolve())}
      />,
    )

    const thumbs = [...document.querySelectorAll('img')]
    expect(thumbs.map((thumb) => classesOf(thumb))).toEqual([
      [cls(styles, 'thumb'), cls(styles, 'undeveloped')],
      [cls(styles, 'thumb')],
    ])
    // The filter is never the only signal: the words are still there.
    expect(screen.getByRole('img', { name: fr.upload.statusPending })).toBeInTheDocument()
  })

  it('gives a clip’s row its own class after the row class, and a photo’s row only the row class', () => {
    renderWithProviders(
      <MyPhotos
        photos={[
          aGuestPhoto({ id: 'photo-1' }),
          aGuestPhoto({ id: 'clip-1', kind: 'clip', videoUrl: '/api/clips/clip-1.mp4' }),
        ]}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onDelete={vi.fn(() => Promise.resolve())}
      />,
    )

    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => classesOf(row))).toEqual([
      [cls(styles, 'photo')],
      [cls(styles, 'photo'), cls(styles, 'clipRow')],
    ])
  })

  it('shows a failed refresh above the thumbnails it kept, framed like the host’s failures, with a retry', async () => {
    // The list is the one screen that tells a guest their photos arrived. A refresh that
    // fails says so; it does not take the proof away.
    const onRetry = vi.fn()
    renderWithProviders(
      <MyPhotos
        photos={[aGuestPhoto({ id: 'photo-1' })]}
        loading={false}
        error={fr.upload.mineFailed}
        onRetry={onRetry}
        onDelete={vi.fn(() => Promise.resolve())}
      />,
    )

    const failure = screen.getByRole('alert')
    expect(failure).toHaveTextContent(fr.upload.mineFailed)
    expect(classesOf(failure)).toContain(cls(notice, 'boxed'))
    const list = screen.getByRole('list')
    expect(failure.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('listitem')).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: fr.app.retry }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  describe('when the host has just published one', () => {
    const renderWith = (arrival: { readonly whileAway: boolean } | null) =>
      renderWithProviders(
        <MyPhotos
          photos={[aGuestPhoto({ id: 'photo-1', status: 'published' })]}
          loading={false}
          error={null}
          onRetry={vi.fn()}
          onDelete={vi.fn(() => Promise.resolve())}
          arrival={arrival}
        />,
      )

    it('tells the guest to look up, politely', () => {
      renderWith({ whileAway: false })

      const line = screen.getByRole('status')
      expect(line).toHaveTextContent(fr.upload.photoDeveloped)
    })

    it('says it has gone when the guest was not looking', () => {
      renderWith({ whileAway: true })

      expect(screen.getByRole('status')).toHaveTextContent(fr.upload.photoDevelopedAway)
    })

    it('says nothing the rest of the time', () => {
      renderWith(null)

      expect(screen.queryByRole('status')).toBeNull()
    })

    it('takes its colours once published: a published photo carries no undeveloped class', () => {
      renderWith({ whileAway: false })

      expect(classesOf(document.querySelector('img'))).toEqual([cls(styles, 'thumb')])
    })
  })
})

describe('MyPhotos on a disposable-camera evening (spec 23)', () => {
  const renderList = (
    photos: Parameters<typeof aGuestPhoto>[0][],
    developed: Developed | null = null,
  ) =>
    renderWithProviders(
      <MyPhotos
        photos={photos.map((photo) => aGuestPhoto(photo))}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onDelete={vi.fn(() => Promise.resolve())}
        developed={developed}
      />,
    )

  it('draws a published photograph of a held evening undeveloped, and says in words it will be developed', () => {
    renderList([{ id: 'photo-1', status: 'published', awaitsReveal: true }])

    expect(classesOf(document.querySelector('img'))).toEqual([
      cls(styles, 'thumb'),
      cls(styles, 'undeveloped'),
    ])
    const row = screen.getByRole('listitem')
    expect(within(row).getByText(fr.reveal.undeveloped)).toBeVisible()
    // "À l'écran" would be false: the room cannot see it yet.
    expect(within(row).queryByRole('img', { name: fr.upload.statusPublished })).toBeNull()
  })

  it('draws a published photograph of an evening that is not held in colour, with "À l’écran"', () => {
    renderList([{ id: 'photo-1', status: 'published', awaitsReveal: false }])

    expect(classesOf(document.querySelector('img'))).toEqual([cls(styles, 'thumb')])
    expect(screen.getByRole('img', { name: fr.upload.statusPublished })).toBeVisible()
    expect(screen.queryByText(fr.reveal.undeveloped)).toBeNull()
  })

  it('shows a refusal as a refusal, in words: the server does not lie about what the host decided', () => {
    renderList([{ id: 'photo-1', status: 'rejected', awaitsReveal: false }])

    const row = screen.getByRole('listitem')
    expect(within(row).getByText(fr.upload.statusRejected)).toBeVisible()
    expect(within(row).queryByText(fr.reveal.undeveloped)).toBeNull()
  })

  it('does not turn a refusal into a promise, even if a server sent it as awaiting', () => {
    renderList([{ id: 'photo-1', status: 'rejected', awaitsReveal: true }])

    expect(screen.getByText(fr.upload.statusRejected)).toBeVisible()
    expect(screen.queryByText(fr.reveal.undeveloped)).toBeNull()
  })

  it('keeps a photograph waiting for the host as it was: waiting, and veiled', () => {
    renderList([{ id: 'photo-1', status: 'pending', awaitsReveal: false }])

    expect(screen.getByRole('img', { name: fr.upload.statusPending })).toBeVisible()
    expect(classesOf(document.querySelector('img'))).toContain(cls(styles, 'undeveloped'))
  })

  it('writes "En attente de validation" beside the clock of a photo that waits for the host, and only then (UX pass 07/12, H5)', () => {
    renderList([
      { id: 'photo-1', status: 'pending', awaitsReveal: false },
      { id: 'photo-2', status: 'published', awaitsReveal: false },
    ])

    expect(
      screen.getAllByText(fr.upload.statusPending, { selector: 'span[aria-hidden]' }),
    ).toHaveLength(1)
  })

  describe('when the evening is revealed', () => {
    it('says how many photographs were developed, politely, in a status region', () => {
      renderList([{ id: 'photo-1', status: 'published' }], { count: 14, whileAway: false })

      expect(screen.getByRole('status')).toHaveTextContent(fr.reveal.developedNow(14))
    })

    it('says it in the singular for one photograph', () => {
      renderList([{ id: 'photo-1', status: 'published' }], { count: 1, whileAway: false })

      expect(screen.getByRole('status')).toHaveTextContent(fr.reveal.developedNow(1))
    })

    it('says nothing the rest of the time', () => {
      renderList([{ id: 'photo-1', status: 'published' }])

      expect(screen.queryByRole('status')).toBeNull()
    })
  })
})

describe('MyPhotos, the carton (spec 42)', () => {
  const renderList = (photos: Parameters<typeof aGuestPhoto>[0][]) =>
    renderWithProviders(
      <MyPhotos
        photos={photos.map((photo) => aGuestPhoto(photo))}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onDelete={vi.fn(() => Promise.resolve())}
      />,
    )

  it('draws the two accepted states as seals, named by their words, and the others as badges', () => {
    renderList([
      { id: 'a', status: 'published', awaitsReveal: false },
      { id: 'b', status: 'pending', awaitsReveal: false },
      { id: 'c', status: 'rejected', awaitsReveal: false },
    ])

    expect(screen.getByRole('img', { name: fr.upload.statusPublished })).toHaveAttribute(
      'data-state',
      'done',
    )
    expect(screen.getByRole('img', { name: fr.upload.statusPending })).toHaveAttribute(
      'data-state',
      'pending',
    )
    expect(screen.getByText(fr.upload.statusRejected)).toBeVisible()
    expect(screen.queryByRole('img', { name: fr.upload.statusRejected })).toBeNull()
  })

  it('keeps the heading’s name and draws its eyebrow apart from it', () => {
    renderList([{ id: 'a', status: 'published', awaitsReveal: false }])

    expect(screen.getByRole('heading', { name: fr.upload.mine })).toBeInTheDocument()
    expect(screen.getAllByText(fr.upload.mine)).toHaveLength(2)
  })
})
