import { useEffect, type RefObject } from 'react'

/**
 * Tells the pinned canvas how far the page has scrolled past its place (spec 54, 5.15): on a phone the
 * preview is tall on the first screen and gives that height back as the settings come up, so they keep
 * their room once it is pinned. The stylesheet does the rest; nothing under the canvas moves.
 *
 * `before` is what sits just above the canvas in the flow: the canvas itself is sticky, so its own box
 * says where it is pinned and not where it would be.
 */
export function useShrinkOnScroll(
  active: boolean,
  before: RefObject<HTMLElement | null>,
  canvas: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!active) return
    const follow = () => {
      const above = before.current?.getBoundingClientRect().bottom ?? 0
      canvas.current?.style.setProperty('--fit-scrolled', `${Math.max(0, -above)}px`)
    }
    follow()
    window.addEventListener('scroll', follow, { passive: true })
    window.addEventListener('resize', follow)
    return () => {
      window.removeEventListener('scroll', follow)
      window.removeEventListener('resize', follow)
    }
  }, [active, before, canvas])
}
