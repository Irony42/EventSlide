import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { GalleryViewer } from './GalleryViewer'
import type { GalleryPhotoDto } from '../../../lib/api/dto'

/** Spec 55, 4.5: a finger dragged across the photograph changes it; scrolling and zooming do not. */

const photo: GalleryPhotoDto = {
  id: 'p2',
  kind: 'photo',
  caption: null,
  width: 800,
  height: 600,
  viewUrl: '/view.jpg',
  downloadUrl: '/download.jpg',
} as GalleryPhotoDto

const show = () => {
  const onPrevious = vi.fn()
  const onNext = vi.fn()
  renderWithProviders(
    <GalleryViewer
      photo={photo}
      position={2}
      total={3}
      onClose={vi.fn()}
      onPrevious={onPrevious}
      onNext={onNext}
    />,
  )
  return { image: screen.getByRole('img'), onPrevious, onNext }
}

const at = (x: number, y: number) => ({ clientX: x, clientY: y })
const drag = (element: Element, from: [number, number], to: [number, number]) => {
  fireEvent.touchStart(element, { touches: [at(...from)] })
  fireEvent.touchEnd(element, { touches: [], changedTouches: [at(...to)] })
}

describe('GalleryViewer, swiping (spec 55, 4.5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('goes to the next photograph when the finger moves left, to the one before when it moves right', () => {
    const { image, onNext, onPrevious } = show()

    drag(image, [300, 200], [180, 210])
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(onPrevious).not.toHaveBeenCalled()

    drag(image, [100, 200], [240, 190])
    expect(onPrevious).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a vertical scroll', [200, 100], [130, 400]],
    ['a diagonal drag', [200, 100], [130, 160]],
    ['a tap that wobbles', [200, 100], [170, 100]],
  ] as const)('leaves %s alone', (_name, from, to) => {
    const { image, onNext, onPrevious } = show()

    drag(image, [...from], [...to])

    expect(onNext).not.toHaveBeenCalled()
    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('leaves a two-finger pinch alone', () => {
    const { image, onNext } = show()

    fireEvent.touchStart(image, { touches: [at(300, 200)] })
    fireEvent.touchStart(image, { touches: [at(300, 200), at(100, 200)] })
    fireEvent.touchEnd(image, { touches: [at(100, 200)], changedTouches: [at(150, 200)] })
    fireEvent.touchEnd(image, { touches: [], changedTouches: [at(100, 200)] })

    expect(onNext).not.toHaveBeenCalled()
  })

  it('leaves a zoomed photograph to be panned', () => {
    vi.stubGlobal('visualViewport', { scale: 2 })
    const { image, onNext } = show()

    drag(image, [300, 200], [100, 200])

    expect(onNext).not.toHaveBeenCalled()
  })

  it('forgets a drag the browser took over', () => {
    const { image, onNext } = show()

    fireEvent.touchStart(image, { touches: [at(300, 200)] })
    fireEvent.touchCancel(image, { touches: [], changedTouches: [at(300, 200)] })
    fireEvent.touchEnd(image, { touches: [], changedTouches: [at(100, 200)] })

    expect(onNext).not.toHaveBeenCalled()
  })
})
