import { useEffect, useState } from 'react'
import {
  coverCrop,
  halftoneDiscs,
  halftoneSize,
  luminanceOf,
  type Disc,
} from '../../../lib/print/halftone'

/**
 * The halftone of Fanzine's halftone for a photograph (spec 46 §5.4): the browser decodes the picture
 * and reads a 100-column luminance grid off a canvas (the one thing only it can do); the arithmetic
 * is `halftone.ts`'s, pure. The picture is the host's own `data:` URL (`printPhoto`), so the canvas
 * is never tainted and nothing leaves the browser.
 *
 * `null` while it is being computed, and for a picture the browser cannot read. The result is kept by
 * (photograph, frame, framing): a card typed into again does not compute it again.
 */
export interface Halftone {
  readonly discs: readonly Disc[]
  /** The picture's own size, which the drag-to-frame needs to know how much of it is cropped. */
  readonly natural: { readonly width: number; readonly height: number }
}

const CACHE = new Map<string, Halftone>()
const CACHE_LIMIT = 12

/** A short key for a long `data:` URL: its length and a hash of it. */
const keyOf = (url: string, aspect: number, focusX: number, focusY: number): string => {
  let hash = 2166136261
  for (let i = 0; i < url.length; i++) hash = Math.imul(hash ^ url.charCodeAt(i), 16777619)
  return `${url.length}:${hash >>> 0}:${aspect.toFixed(3)}:${focusX}:${focusY}`
}

const compute = (
  image: HTMLImageElement,
  aspect: number,
  fx: number,
  fy: number,
): readonly Disc[] => {
  const { columns, rows } = halftoneSize(aspect)
  const canvas = document.createElement('canvas')
  canvas.width = columns
  canvas.height = rows
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context === null) return []
  const crop = coverCrop(
    { width: image.naturalWidth, height: image.naturalHeight },
    aspect,
    fx / 100,
    fy / 100,
  )
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, columns, rows)
  const { data } = context.getImageData(0, 0, columns, rows)
  return halftoneDiscs(luminanceOf(data), columns, rows)
}

export function useHalftone(
  url: string | null,
  aspect: number,
  focusX: number,
  focusY: number,
): Halftone | null {
  const [done, setDone] = useState<{ key: string; halftone: Halftone } | null>(null)
  const key = url === null ? '' : keyOf(url, aspect, focusX, focusY)

  useEffect(() => {
    if (url === null) return
    if (CACHE.has(key)) return
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (cancelled) return
      let discs: readonly Disc[] = []
      try {
        discs = compute(image, aspect, focusX, focusY)
      } catch {
        // A picture the canvas cannot read leaves the frame empty rather than the page broken.
      }
      if (CACHE.size >= CACHE_LIMIT) CACHE.delete(CACHE.keys().next().value ?? '')
      const halftone = {
        discs,
        natural: { width: image.naturalWidth, height: image.naturalHeight },
      }
      CACHE.set(key, halftone)
      setDone({ key, halftone })
    }
    image.src = url
    return () => {
      cancelled = true
    }
  }, [url, key, aspect, focusX, focusY])

  // A picture already read comes back at once, with no state to set.
  const known = CACHE.get(key)
  if (known !== undefined) return known
  return done !== null && done.key === key ? done.halftone : null
}
