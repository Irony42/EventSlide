import { afterEach, describe, expect, it, vi } from 'vitest'
import { aWallMission, renderWithProviders } from '../../../testing/renderWithProviders'
import { WallMissions } from './WallMissions'

/** The panel tells the wall how tall it is, so the scene can start below it (front audit, leftovers). */
describe('WallMissions height', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reports the measured height of its box, and zero once it is gone', () => {
    let notify: () => void = () => undefined
    class FakeObserver {
      constructor(callback: () => void) {
        notify = callback
      }
      observe = vi.fn()
      disconnect = vi.fn()
    }
    vi.stubGlobal('ResizeObserver', FakeObserver)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      height: 222,
    } as DOMRect)
    const onHeight = vi.fn()

    const { unmount } = renderWithProviders(
      <WallMissions missions={[aWallMission()]} onHeight={onHeight} />,
    )
    expect(onHeight).toHaveBeenLastCalledWith(222)

    notify()
    expect(onHeight).toHaveBeenLastCalledWith(222)

    unmount()
    expect(onHeight).toHaveBeenLastCalledWith(0)
  })
})
