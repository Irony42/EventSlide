import { useEffect, useState, type RefObject } from 'react'

/** How long the layer's size must hold still before the scene is rebuilt to fit it. */
export const RESIZE_SETTLE_MS = 400

/** The share of a dimension a resize must change by before a scene is rebuilt for it. */
export interface ResizeTolerance {
  readonly width: number
  readonly height: number
}

/** The wall: a window that grows (F11 adds a tenth of the height, a projector plugged in) rebuilds. */
export const WALL_RESIZE: ResizeTolerance = { width: 0.05, height: 0.05 }

/**
 * A phone: its URL bar shows and hides while the guest scrolls, so the height jitters by 6-8 % and
 * the width does not. Only a turn of the phone (or a real change of width) rebuilds.
 */
export const PHONE_RESIZE: ResizeTolerance = { width: 0.05, height: 0.25 }

/**
 * A counter that goes up each time the element's size has changed by more than `tolerance` and then
 * held still for `RESIZE_SETTLE_MS`: put it in the deps of the effect that builds the scene. Sprites
 * are placed in pixels when the scene is built, so a lasting resize rebuilds it, and a passing one
 * (a URL bar, a scrollbar) does not.
 */
export function useLastingResize(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  tolerance: ResizeTolerance,
): number {
  const [fit, setFit] = useState(0)
  const { width: dw, height: dh } = tolerance
  useEffect(() => {
    const layer = ref.current
    if (layer === null || !active || typeof ResizeObserver === 'undefined') return undefined
    let width = layer.clientWidth
    let height = layer.clientHeight
    let timer: ReturnType<typeof setTimeout> | null = null
    const watcher = new ResizeObserver(() => {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        const w = layer.clientWidth
        const h = layer.clientHeight
        if (Math.abs(w - width) <= width * dw && Math.abs(h - height) <= height * dh) return
        width = w
        height = h
        setFit((n) => n + 1)
      }, RESIZE_SETTLE_MS)
    })
    watcher.observe(layer)
    return () => {
      watcher.disconnect()
      if (timer !== null) clearTimeout(timer)
    }
  }, [ref, active, dw, dh])
  return fit
}

/**
 * The scenes of `key`, from a lazy registry (`loadAmbiance` / `loadGuestDecor`): at once when they
 * were already loaded (`peek`), else after the download, `undefined` meanwhile. The decor arrives a
 * moment after the page; a failed download leaves the page without it, never broken.
 */
export function useLoaded<K extends string, T>(
  key: K,
  active: boolean,
  peek: (key: K) => T | undefined,
  load: (key: K) => Promise<T>,
): T | undefined {
  const [, setArrived] = useState(0)
  const entry = active ? peek(key) : undefined
  const missing = active && entry === undefined
  useEffect(() => {
    if (!missing) return undefined
    let live = true
    load(key).then(
      () => {
        if (live) setArrived((n) => n + 1)
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [key, missing, load])
  return entry
}
