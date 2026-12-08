import { useLayoutEffect, useState, type RefObject } from 'react'
import { missionPlace, type MissionPlace, type Size } from '../missionPlace'

interface Measure {
  readonly screen: Size
  readonly reserve: number
}

const UNMEASURED: Measure = { screen: { width: 0, height: 0 }, reserve: 0 }

/**
 * `missionPlace` for the photograph on screen, from what this screen measures.
 *
 * The reserve is read off the page rather than restated here: `probe` is an invisible element as wide
 * as the column plus its gutter, starting where the column starts, so its right edge is exactly how far
 * the column reaches. The column's width is CSS (`--wall-mission-column`, widened for a start corner card
 * at the host's scale), and a second copy of it in TypeScript would be the one that drifts.
 *
 * A layout effect, so the first frame the room sees is already the right one: the measure forces a
 * layout, and a `useEffect` would paint the list and then fold it on load.
 */
export function useMissionPlace(
  probe: RefObject<HTMLElement | null>,
  photo: Size | null,
  active: boolean,
): MissionPlace {
  const [measure, setMeasure] = useState<Measure>(UNMEASURED)

  useLayoutEffect(() => {
    if (!active) return undefined
    const read = (): void => {
      const element = probe.current
      const next: Measure = {
        screen: { width: window.innerWidth, height: window.innerHeight },
        reserve: element === null ? 0 : element.getBoundingClientRect().right,
      }
      setMeasure((previous) =>
        previous.reserve === next.reserve &&
        previous.screen.width === next.screen.width &&
        previous.screen.height === next.screen.height
          ? previous
          : next,
      )
    }
    read()
    // The window for the screen's size; the probe for the column's own width, which the host's card
    // scale and the root font size move without the window changing.
    window.addEventListener('resize', read)
    const observer = new ResizeObserver(read)
    if (probe.current !== null) observer.observe(probe.current)
    return () => {
      window.removeEventListener('resize', read)
      observer.disconnect()
    }
  }, [active, probe])

  return missionPlace(active ? photo : null, measure.screen, measure.reserve)
}
