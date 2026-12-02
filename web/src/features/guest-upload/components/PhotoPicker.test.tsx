import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PhotoPicker } from './PhotoPicker'
import { fr } from '../../../lib/i18n/fr'

/**
 * The two ways a photo gets into the queue, from the guest's side of the phone.
 *
 * `GuestUploadPage.test.tsx` covers picking photos and seeing them queue. What is left
 * here is the change events a picker fires when the guest does *not* pick anything —
 * the common case, because a picker is opened and closed by mistake constantly on a
 * phone, and each of those must not reach the queue.
 */

const libraryInput = (): HTMLInputElement => {
  const input = screen.getByTestId('photo-input')
  if (!(input instanceof HTMLInputElement)) throw new Error('the picker rendered no file input')
  return input
}

describe('PhotoPicker', () => {
  it('leaves the real file input in the tab order, so a keyboard can open it', () => {
    // 1.0 used a <div onClick> calling input.click(): unreachable by keyboard and
    // invisible to a screen reader.
    render(<PhotoPicker onPick={vi.fn()} />)

    expect(screen.getByLabelText(fr.upload.addPhotos)).toBe(libraryInput())
    expect(libraryInput()).not.toHaveAttribute('tabindex', '-1')
  })

  it('draws both gestures as the carton’s ring tiles: a glyph over the word, on the real input', () => {
    // Spec 42: the tile is a label stretched over the input, so the role, the name and the events are
    // the input's; what changes is the look, a ring with its glyph above the word.
    render(<PhotoPicker onPick={vi.fn()} />)

    for (const name of [fr.upload.addPhotos, fr.upload.takePhoto]) {
      const input = screen.getByLabelText(name)
      const tile = input.closest('label')
      expect(tile, name).not.toBeNull()
      expect(tile?.querySelector('[aria-hidden="true"] svg'), name).not.toBeNull()
      expect(tile).toHaveTextContent(name)
    }
  })

  it('keeps the library tile for many photos, and the camera’s for one shot, without the camera', () => {
    render(<PhotoPicker onPick={vi.fn()} />)

    expect(screen.getByLabelText(fr.upload.addPhotos)).toHaveAttribute('multiple')
    expect(screen.getByLabelText(fr.upload.addPhotos)).not.toHaveAttribute('capture')
  })

  it('queues nothing when the guest opens the picker and closes it again', () => {
    const onPick = vi.fn()
    render(<PhotoPicker onPick={onPick} />)

    fireEvent.change(libraryInput(), { target: { files: [] } })

    expect(onPick).not.toHaveBeenCalled()
  })

  it('ignores a change event from a browser that reports no file list', () => {
    // `files` is nullable in the DOM spec, and some in-app browsers — the ones a guest
    // reaches this page through after scanning a QR code from a message — do report it
    // as null. A crash here costs the photo.
    const onPick = vi.fn()
    render(<PhotoPicker onPick={onPick} />)

    fireEvent.change(libraryInput(), { target: { files: null } })

    expect(onPick).not.toHaveBeenCalled()
  })

  it('clears the input so the same photo can be picked again after a mistake', () => {
    // Without this, re-selecting a photo the guest removed by mistake fires no change
    // event at all and the photo simply cannot be sent.
    const onPick = vi.fn()
    render(<PhotoPicker onPick={onPick} />)
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'confettis.jpg', {
      type: 'image/jpeg',
    })

    fireEvent.change(libraryInput(), { target: { files: [file] } })

    expect(onPick).toHaveBeenCalledWith([file])
    expect(libraryInput().value).toBe('')
  })

  describe('on a disposable-camera evening', () => {
    it('is one button, and it opens the camera', () => {
      render(<PhotoPicker onPick={vi.fn()} cameraFirst />)

      expect(libraryInput()).toHaveAttribute('capture', 'environment')
      expect(screen.getByLabelText(fr.upload.takePhoto)).toBe(libraryInput())
      expect(screen.queryByLabelText(fr.upload.addPhotos)).toBeNull()
      expect(screen.getAllByLabelText(/./)).toHaveLength(1)
    })

    it('still hands the picked files to the queue', () => {
      const onPick = vi.fn()
      render(<PhotoPicker onPick={onPick} cameraFirst />)
      const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' })

      fireEvent.change(libraryInput(), { target: { files: [file] } })

      expect(onPick).toHaveBeenCalledWith([file])
    })

    it('keeps the library and the camera as two buttons otherwise', () => {
      render(<PhotoPicker onPick={vi.fn()} />)

      expect(libraryInput()).not.toHaveAttribute('capture')
      expect(screen.getByLabelText(fr.upload.takePhoto)).toHaveAttribute('capture', 'environment')
    })
  })
})
