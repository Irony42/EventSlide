import { describe, expect, it, vi } from 'vitest'
import { createEvent, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { BookCropDialog } from './BookCropDialog'

const e = fr.bookEditor

/** A 3000 x 2000 photograph in a square box: the frame is 2000 x 2000 pixels, two thirds of the width. */
const PHOTO = { width: 3000, height: 2000 }

const setup = (focal: { x: number; y: number; zoom?: number } | null, aspect = 1) => {
  const onSave = vi.fn()
  const onClose = vi.fn()
  renderWithProviders(
    <BookCropDialog
      open
      imageUrl="/x.jpg"
      photo={PHOTO}
      aspect={aspect}
      focal={focal}
      busy={false}
      onSave={onSave}
      onClose={onClose}
    />,
  )
  return { onSave, onClose, user: userEvent.setup() }
}

const stage = (): HTMLElement => screen.getByRole('group', { name: e.cropPicture })
const frame = (): HTMLElement => screen.getByTestId('crop-frame')
const num = (value: string): number => Number.parseFloat(value)

/** jsdom has no layout: the stage measures 300 x 200 pixels, the photograph's shape. */
const measure = (): void => {
  stage().getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 300, height: 200, right: 300, bottom: 200, x: 0, y: 0 }) as DOMRect
}

const pointer = (
  type: 'pointerDown' | 'pointerMove' | 'pointerUp',
  id: number,
  x: number,
  y: number,
): void => {
  const event = createEvent[type](stage(), { pointerId: id, clientX: x, clientY: y })
  // jsdom's event lacks the pointer fields: set them where the component reads them.
  Object.defineProperties(event, {
    pointerId: { value: id },
    clientX: { value: x },
    clientY: { value: y },
  })
  fireEvent(stage(), event)
}

describe('BookCropDialog', () => {
  it('shows the frame of the box over the photograph, inside the photograph', async () => {
    setup(null)
    expect(await screen.findByText(e.cropHint)).toBeVisible()
    expect(num(frame().style.width)).toBeCloseTo(66.667, 2)
    expect(num(frame().style.height)).toBeCloseTo(100, 6)
    expect(num(frame().style.left)).toBeCloseTo(16.667, 2)
  })

  it('saves the crop it was opened on, unchanged, and with no zoom when there is none', async () => {
    const { onSave, user } = setup({ x: 0.2, y: 0.8 })
    await user.click(await screen.findByRole('button', { name: e.cropSave }))
    expect(onSave).toHaveBeenCalledWith({ x: 0.2, y: 0.8 })
  })

  it('saves nothing of its own when it is saved with no change on a book-chosen crop, but a moved one', async () => {
    const { onSave, user } = setup(null)
    await user.click(await screen.findByRole('button', { name: e.cropSave }))
    expect(onSave).toHaveBeenCalledWith(null)
    onSave.mockClear()
    stage().focus()
    await user.keyboard('+')
    await user.click(screen.getByRole('button', { name: e.cropSave }))
    expect(onSave).toHaveBeenCalledWith({ x: 0.5, y: 0.5, zoom: 1.1 })
  })

  it('ignores a right click, which opens a menu that would swallow the release', () => {
    setup({ x: 0.5, y: 0.5 })
    measure()
    const before = frame().style.left
    const event = createEvent.pointerDown(stage(), { button: 2 })
    Object.defineProperties(event, {
      pointerId: { value: 1 },
      clientX: { value: 150 },
      clientY: { value: 100 },
      pointerType: { value: 'mouse' },
      button: { value: 2 },
    })
    fireEvent(stage(), event)
    pointer('pointerMove', 1, 0, 100)
    expect(frame().style.left).toBe(before)
  })

  it('lets the book crop the photograph itself again, and cancels without saving', async () => {
    const { onSave, onClose, user } = setup({ x: 0.2, y: 0.8, zoom: 2 })
    await user.click(await screen.findByRole('button', { name: e.cropAuto }))
    expect(onSave).toHaveBeenCalledWith(null)
    await user.click(screen.getByRole('button', { name: e.cancel }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('moves the frame by dragging it with the mouse or a finger, and stops at the photograph’s edge', async () => {
    const { onSave, user } = setup({ x: 0.5, y: 0.5 })
    measure()
    pointer('pointerDown', 1, 150, 100)
    pointer('pointerMove', 1, 100, 100)
    // 50 px of 300 = a sixth of the width to the left.
    expect(num(frame().style.left)).toBeCloseTo(0, 6)
    pointer('pointerMove', 1, -500, 100)
    expect(num(frame().style.left)).toBeCloseTo(0, 6)
    pointer('pointerMove', 1, 900, 100)
    expect(num(frame().style.left)).toBeCloseTo(33.333, 2)
    pointer('pointerUp', 1, 900, 100)
    pointer('pointerMove', 1, 0, 100)
    expect(num(frame().style.left)).toBeCloseTo(33.333, 2)
    await user.click(screen.getByRole('button', { name: e.cropSave }))
    expect(onSave).toHaveBeenCalledWith({ x: 0.6667, y: 0.5 })
  })

  it('brings the frame to a touch outside it, then drags on from there', () => {
    setup({ x: 0.5, y: 0.5, zoom: 3 })
    measure()
    const before = num(frame().style.left)
    pointer('pointerDown', 1, 20, 20)
    expect(num(frame().style.left)).toBeLessThan(before)
    expect(num(frame().style.top)).toBeCloseTo(0, 1)
    pointer('pointerMove', 1, 20, 60)
    expect(num(frame().style.top)).toBeGreaterThan(0)
  })

  it('moves the zoom by a tenth with an arrow key, within 1 and 3 (the thumb itself drags by a hundredth)', () => {
    setup({ x: 0.5, y: 0.5 })
    measure()
    const slider = screen.getByLabelText(e.cropZoom) as HTMLInputElement
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider.value).toBe('1.1')
    fireEvent.keyDown(slider, { key: 'ArrowUp' })
    expect(slider.value).toBe('1.2')
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    fireEvent.keyDown(slider, { key: 'ArrowDown' })
    expect(slider.value).toBe('1')
    fireEvent.keyDown(slider, { key: 'ArrowDown' })
    expect(slider.value).toBe('1')
    fireEvent.keyDown(slider, { key: 'Tab' })
    expect(slider.value).toBe('1')
  })

  it('zooms with the slider, the wheel and a pinch, between 1 and 3', async () => {
    const { onSave, user } = setup({ x: 0.5, y: 0.5 })
    measure()
    const slider = screen.getByLabelText(e.cropZoom)
    fireEvent.change(slider, { target: { value: '2' } })
    expect(num(frame().style.width)).toBeCloseTo(33.333, 2)
    fireEvent.change(slider, { target: { value: '9' } })
    expect(num(frame().style.width)).toBeCloseTo(22.222, 2)
    fireEvent.wheel(stage(), { deltaY: 100 })
    expect((slider as HTMLInputElement).value).toBe('2.7273')
    fireEvent.wheel(stage(), { deltaY: -100 })
    expect((slider as HTMLInputElement).value).toBe('3')
    fireEvent.change(slider, { target: { value: '1' } })
    pointer('pointerDown', 1, 100, 100)
    pointer('pointerDown', 2, 200, 100)
    pointer('pointerMove', 2, 300, 100)
    expect((slider as HTMLInputElement).value).toBe('2')
    pointer('pointerMove', 2, 110, 100)
    expect((slider as HTMLInputElement).value).toBe('1')
    pointer('pointerMove', 2, 400, 100)
    expect((slider as HTMLInputElement).value).toBe('3')
    pointer('pointerUp', 2, 400, 100)
    // One finger left: the drag goes on from where it is.
    pointer('pointerMove', 1, 130, 100)
    // The wheel past the largest zoom does not go past it.
    fireEvent.wheel(stage(), { deltaY: -100 })
    await user.click(screen.getByRole('button', { name: e.cropSave }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ zoom: 3 }))
  })

  it('moves and zooms with the keyboard', async () => {
    const { onSave, user } = setup({ x: 0.5, y: 0.5 })
    stage().focus()
    await user.keyboard('{ArrowRight}')
    await user.keyboard('{Shift>}{ArrowLeft}{/Shift}')
    await user.keyboard('{ArrowDown}{ArrowUp}{ArrowUp}')
    await user.keyboard('+{+}-')
    await user.keyboard('x')
    await user.click(screen.getByRole('button', { name: e.cropSave }))
    // 0.5 + 0.02 - 0.2 would be 0.32, but the frame stops at 0.3333 (its left edge on the photograph's); it is as tall as the photograph, so it never moves up or down.
    expect(onSave).toHaveBeenCalledWith({ x: 0.3333, y: 0.5, zoom: 1.1 })
  })

  it('shows what the page will show: the preview is the box of the page with the crop', () => {
    setup({ x: 0.5, y: 0.5, zoom: 2 })
    const img = screen.getByTestId('crop-preview').querySelector('img')!
    expect(img.getAttribute('style')).not.toContain('object-view-box')
    // The preview's box is 1:1 on a 3:2 photograph: the zoom-1 frame is 2/3 wide, the 2x one a third, centred.
    expect(img.style.transform).toBe('scale(2)')
    expect(img.style.transformOrigin).toBe('50% 50%')
    expect(img.style.clipPath).toBe('inset(25%)')
    expect(screen.getByText(e.cropPreview)).toBeVisible()
  })

  it('ignores a pointer move that did not start on the photograph, and a stage with no size', () => {
    setup({ x: 0.5, y: 0.5 })
    const before = frame().style.left
    pointer('pointerMove', 7, 10, 10)
    pointer('pointerDown', 7, 10, 10)
    pointer('pointerUp', 7, 10, 10)
    expect(frame().style.left).toBe(before)
  })
})

describe('BookCropDialog, on a page cropped around the automatic point (spec 53, P2)', () => {
  const open = () => {
    const onSave = vi.fn()
    renderWithProviders(
      <BookCropDialog
        open
        imageUrl="/x.jpg"
        photo={PHOTO}
        aspect={1}
        focal={null}
        autoFocal={{ x: 0.7, y: 0.5 }}
        busy={false}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    )
    return { onSave, user: userEvent.setup() }
  }

  it('opens on the framing shown, and saves no point of the host’s when nothing moved', async () => {
    const { onSave, user } = open()
    await screen.findByText(e.cropHint)
    // A 2000 px frame aimed at 0.7 of 3000 px: it rests against the right edge, a third from the left.
    expect(num(frame().style.left)).toBeCloseTo(33.333, 2)
    await user.click(screen.getByRole('button', { name: e.cropSave }))
    expect(onSave).toHaveBeenCalledWith(null)
  })

  it('saves the host’s point once they move it', async () => {
    const { onSave, user } = open()
    await screen.findByText(e.cropHint)
    stage().focus()
    await user.keyboard('+')
    await user.click(screen.getByRole('button', { name: e.cropSave }))
    expect(onSave).toHaveBeenCalledWith({ x: 0.697, y: 0.5, zoom: 1.1 })
  })
})
