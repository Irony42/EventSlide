import { useEffect, useState } from 'react'

/**
 * How far from the top a page still counts as "at the top". Hardly any: past it a guest is reading a
 * card, and an adoption above it would move the card (iOS Safari has no `overflow-anchor`).
 */
export const AT_TOP_PX = 8

export interface PageActivity {
  /** The tab is on screen (not hidden, not locked). */
  readonly visible: boolean
  /** The guest is looking at the top of the page. */
  readonly atTop: boolean
}

const readVisible = (): boolean => document.visibilityState !== 'hidden'
const readAtTop = (): boolean => window.scrollY <= AT_TOP_PX

/**
 * Whether the page is visible and scrolled to the top, for the live feed (ADR 0026).
 *
 * Two booleans and nothing else: each is set only when it flips, and the scroll listener is
 * passive, so a thumb moving down a long feed costs no render until it crosses the threshold.
 */
export const usePageActivity = (): PageActivity => {
  const [visible, setVisible] = useState(readVisible)
  const [atTop, setAtTop] = useState(readAtTop)

  useEffect(() => {
    let lastVisible = readVisible()
    let lastAtTop = readAtTop()
    const onVisibility = (): void => {
      const next = readVisible()
      if (next === lastVisible) return
      lastVisible = next
      setVisible(next)
    }
    const onScroll = (): void => {
      const next = readAtTop()
      if (next === lastAtTop) return
      lastAtTop = next
      setAtTop(next)
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('scroll', onScroll, { passive: true })
    // What changed between the first render and this effect.
    onVisibility()
    onScroll()
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  return { visible, atTop }
}
