import { useEffect } from 'react'

/**
 * Keeps `--book-kb` (px) on the document equal to what the virtual keyboard covers of the layout
 * viewport, so a bottom sheet can sit above it. Phones overlay the keyboard on the page without
 * resizing the layout viewport; `visualViewport` is the only place that says by how much.
 * Zero when there is no `visualViewport` (desktop, tests) or no keyboard.
 */
export function keyboardInset(
  layoutHeight: number,
  viewport: { readonly height: number; readonly offsetTop: number },
): number {
  return Math.max(0, Math.round(layoutHeight - viewport.height - viewport.offsetTop))
}

export function useKeyboardInset(active: boolean): void {
  useEffect(() => {
    const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
    if (!active || viewport === null || viewport === undefined) return undefined
    const root = document.documentElement
    const update = (): void => {
      root.style.setProperty('--book-kb', `${keyboardInset(window.innerHeight, viewport)}px`)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      root.style.removeProperty('--book-kb')
    }
  }, [active])
}
