import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { removeName, moreName } from '../testing/removeNames'
import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OnScreenRemover, HOLD_AFTER_LIFT_MS } from './OnScreenRemover'
import { fr } from '../lib/i18n/fr'
import {
  aModerationClip,
  aModerationPhoto,
  renderWithProviders,
} from '../testing/renderWithProviders'
import type { ModerationPhotoDto } from '../lib/api/dto'

const lea = aModerationPhoto({ id: 'p-lea', status: 'published', authorName: 'Léa' })
const sacha = aModerationPhoto({ id: 'p-sacha', status: 'published', authorName: 'Sacha' })
const noa = aModerationPhoto({ id: 'p-noa', status: 'published', authorName: 'Noa' })

const props = (
  photos: readonly ModerationPhotoDto[],
  onRemove: (photo: ModerationPhotoDto) => void = vi.fn(),
) => ({
  title: 'Retirer de l’écran',
  hint: 'indice',
  emptyText: 'vide',
  photos,
  onRemove,
})

const removeButton = (author: string) => screen.getByRole('button', { name: removeName(author) })

describe('OnScreenRemover', () => {
  it('removes with one touch on the photo’s own button, no dialog', async () => {
    const onRemove = vi.fn()
    renderWithProviders(<OnScreenRemover {...props([lea, sacha], onRemove)} />)
    await userEvent.click(removeButton('Sacha'))
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(sacha)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not make the picture a button: scrolling past it removes nothing', async () => {
    const onRemove = vi.fn()
    renderWithProviders(<OnScreenRemover {...props([lea], onRemove)} />)
    await userEvent.click(screen.getByRole('img', { name: fr.moderation.photoAlt('Léa') }))
    expect(onRemove).not.toHaveBeenCalled()
    expect(screen.getAllByRole('button')).toHaveLength(2)
    expect(screen.getByRole('button', { name: removeName('Léa') })).toBeVisible()
    expect(screen.getByRole('button', { name: moreName('Léa') })).toBeVisible()
  })

  it('gives a burst of photos from one guest four different button names', () => {
    const burst = [0, 1, 2, 3].map((n) =>
      aModerationPhoto({
        id: `burst-${n}`,
        status: 'published',
        authorName: 'Léa',
        createdAt: new Date(Date.UTC(2026, 11, 1, 20, 42, 7 + n)).toISOString(),
      }),
    )
    renderWithProviders(<OnScreenRemover {...props(burst)} />)

    const names = screen
      .getAllByRole('button', { name: removeName('Léa') })
      .map((button) => button.getAttribute('aria-label'))

    expect(new Set(names).size).toBe(4)
  })

  it('moves focus to the next card’s button after a removal, then to the heading', async () => {
    const Harness = () => {
      const [photos, setPhotos] = useState([lea, sacha])
      return (
        <OnScreenRemover
          {...props(photos, (photo: ModerationPhotoDto) =>
            setPhotos((current) => current.filter((p) => p.id !== photo.id)),
          )}
        />
      )
    }
    renderWithProviders(<Harness />)

    await userEvent.click(screen.getByRole('button', { name: removeName('Léa') }))
    expect(screen.getByRole('button', { name: removeName('Sacha') })).toHaveFocus()

    await userEvent.click(screen.getByRole('button', { name: removeName('Sacha') }))
    expect(screen.getByRole('heading', { name: 'Retirer de l’écran' })).toHaveFocus()
  })

  it('names every button in full, with the author', () => {
    renderWithProviders(<OnScreenRemover {...props([lea])} />)
    expect(removeButton('Léa')).toBeVisible()
  })

  it('says an anonymous author as the console does', () => {
    renderWithProviders(
      <OnScreenRemover {...props([aModerationPhoto({ id: 'x', authorName: null })])} />,
    )
    expect(removeButton(fr.moderation.anonymousInName)).toBeVisible()
  })

  it('marks a clip with its badge and length', () => {
    renderWithProviders(<OnScreenRemover {...props([aModerationClip()])} />)
    expect(screen.getByText(fr.moderation.videoLength(8))).toBeVisible()
  })

  it('says there is nothing, rather than showing an empty grid', () => {
    renderWithProviders(<OnScreenRemover {...props([])} />)
    expect(screen.getByText('vide')).toBeVisible()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('is a labelled section holding a list', () => {
    renderWithProviders(<OnScreenRemover {...props([lea])} />)
    const region = screen.getByRole('region', { name: 'Retirer de l’écran' })
    expect(within(region).getByRole('list')).toBeVisible()
  })

  it('acts on the id of the button pressed after a photo arrived in front of it', async () => {
    const onRemove = vi.fn()
    const view = renderWithProviders(<OnScreenRemover {...props([lea, sacha], onRemove)} />)
    view.rerender(<OnScreenRemover {...props([noa, lea, sacha], onRemove)} />)
    await userEvent.click(removeButton('Léa'))
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(lea)
  })

  describe('while a finger is down', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('acts on the photo whose button is pressed, not on whatever now sits in its place', () => {
      const onRemove = vi.fn()
      const view = renderWithProviders(<OnScreenRemover {...props([lea, sacha], onRemove)} />)
      fireEvent.pointerDown(screen.getByRole('list'))
      view.rerender(<OnScreenRemover {...props([noa, lea, sacha], onRemove)} />)
      fireEvent.click(removeButton('Léa'))
      expect(onRemove).toHaveBeenCalledExactlyOnceWith(lea)
    })

    it('drops from a held grid a photo that left the screen meanwhile, so its button cannot act', () => {
      const onRemove = vi.fn()
      const view = renderWithProviders(<OnScreenRemover {...props([lea, sacha], onRemove)} />)
      fireEvent.pointerDown(screen.getByRole('list'))
      view.rerender(<OnScreenRemover {...props([sacha], onRemove)} />)

      expect(screen.queryByRole('button', { name: removeName('Léa') })).toBeNull()
      expect(screen.getByRole('button', { name: removeName('Sacha') })).toBeVisible()
    })

    it('keeps the grid still, says so, and follows once the finger has lifted', () => {
      const view = renderWithProviders(<OnScreenRemover {...props([lea, sacha])} />)
      const list = screen.getByRole('list')
      fireEvent.pointerDown(list)
      view.rerender(<OnScreenRemover {...props([noa, lea, sacha])} />)

      expect(screen.queryByRole('img', { name: fr.moderation.photoAlt('Noa') })).toBeNull()
      expect(screen.getByRole('status')).toHaveTextContent(fr.removeFromScreen.newPhotos(1))

      fireEvent.pointerUp(list)
      act(() => {
        vi.advanceTimersByTime(HOLD_AFTER_LIFT_MS - 10)
      })
      expect(screen.queryByRole('img', { name: fr.moderation.photoAlt('Noa') })).toBeNull()
      act(() => {
        vi.advanceTimersByTime(20)
      })
      expect(screen.getByRole('img', { name: fr.moderation.photoAlt('Noa') })).toBeVisible()
      expect(screen.queryByRole('status')).toBeNull()
    })
  })

  describe('more options', () => {
    it('opens the photo large with the removal, the refusal and the star', async () => {
      const onToggleHighlight = vi.fn()
      renderWithProviders(
        <OnScreenRemover
          {...props([lea])}
          onReject={vi.fn()}
          onToggleHighlight={onToggleHighlight}
        />,
      )
      await userEvent.click(screen.getByRole('button', { name: moreName('Léa') }))
      const dialog = screen.getByRole('dialog')
      expect(
        within(dialog).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }),
      ).toBeVisible()
      await userEvent.click(within(dialog).getByRole('button', { name: fr.moderation.highlight }))
      expect(onToggleHighlight).toHaveBeenCalledExactlyOnceWith(lea)
    })

    it('removes from the dialog too', async () => {
      const onRemove = vi.fn()
      renderWithProviders(<OnScreenRemover {...props([lea], onRemove)} />)
      await userEvent.click(screen.getByRole('button', { name: moreName('Léa') }))
      await userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: removeName('Léa'),
        }),
      )
      expect(onRemove).toHaveBeenCalledExactlyOnceWith(lea)
    })

    it('refuses only after its own confirmation', async () => {
      const onReject = vi.fn()
      renderWithProviders(<OnScreenRemover {...props([lea])} onReject={onReject} />)
      await userEvent.click(screen.getByRole('button', { name: moreName('Léa') }))
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }))
      expect(onReject).not.toHaveBeenCalled()
      await userEvent.click(screen.getByRole('button', { name: fr.removeFromScreen.rejectConfirm }))
      expect(onReject).toHaveBeenCalledExactlyOnceWith(lea)
    })

    it('offers no refusal when the owner gives none', async () => {
      renderWithProviders(<OnScreenRemover {...props([lea])} />)
      await userEvent.click(screen.getByRole('button', { name: moreName('Léa') }))
      expect(screen.queryByRole('button', { name: fr.moderation.rejectPhoto('Léa') })).toBeNull()
    })
  })

  it('waits while the owner takes one decision at a time', () => {
    renderWithProviders(<OnScreenRemover {...props([lea])} busy />)
    expect(removeButton('Léa')).toBeDisabled()
  })
})
