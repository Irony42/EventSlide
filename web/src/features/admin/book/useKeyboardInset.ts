import { useEffect } from 'react'

/**
 * Keeps `--book-kb` (px) on the document equal to what the virtual keyboard covers of the layout
 * viewport, so a bottom sheet can sit above it. Phones overlay the keyboard on the page without
 * resizing the layout viewport; `visualViewport` is the only place that says by how much.
 * Zero when there is no `visualViewport` (desktop, tests) or no keyboard.
 */
export function keyboardInset(
  layoutHeight: number,
  viewport: { readonly height: number; readonly offsetTop: number; readonly scale?: number },
): number {
  // A pinch-zoomed page shrinks the visual viewport without any keyboard.
  if ((viewport.scale ?? 1) > 1.01) return 0
  return Math.max(0, Math.round(layoutHeight - viewport.height - viewport.offsetTop))
}

export function useKeyboardInset(active: boolean): void {
  useEffect(() => {
    const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
    if (!active || viewport === null || viewport === undefined) return undefined
    const root = document.documentElement
    const update = (): void => {
      const inset = `${keyboardInset(root.clientHeight, viewport)}px`
      if (root.style.getPropertyValue('--book-kb') !== inset)
        root.style.setProperty('--book-kb', inset)
      const seen = `${Math.round(viewport.height)}px`
      if (root.style.getPropertyValue('--book-vv') !== seen)
        root.style.setProperty('--book-vv', seen)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      root.style.removeProperty('--book-kb')
      root.style.removeProperty('--book-vv')
    }
  }, [active])
}
