/**
 * The rule every arrival burst keeps (art review 12/12): nothing it draws leaves the area it was given.
 * On the wall that area is the arriving photograph, clear of its caption bar, of the join card and of
 * the neighbouring tiles (`features/wall/burstArea.ts`), so a seed never falls on a caption, a star
 * never sits on the QR code and a warm wash never tints the next tile.
 *
 * The registry wraps every ambiance's `fire` with `confineBurst` (`index.ts`): an ambiance that draws
 * a path too long for the area keeps its motion, shortened around its start; a node too big for it is
 * scaled down; a node that cannot be measured in pixels (a full-layer wash) is not drawn. Designing
 * the burst for the area stays the builder's job; this is the guarantee the room sees.
 */
import type { FxArea, Stage } from '../effects'
import type { Pool, PoolTiming } from '../particles'
import type { BurstArea, BurstContext } from './types'

/** How far a node's drawn box reaches from its anchor (the translate point), in pixels. */
export interface Reach {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

interface Pose {
  readonly x: number
  readonly y: number
  readonly sx: number
  readonly sy: number
  readonly deg: number
}

interface Shape {
  /** The node's box before any transform, relative to the layer's corner. */
  readonly x0: number
  readonly y0: number
  readonly w: number
  readonly h: number
  /** The transform origin, relative to the layer's corner. */
  readonly ox: number
  readonly oy: number
}

const NUMBER = String.raw`-?\d*\.?\d+(?:e-?\d+)?`
const TRANSLATE = new RegExp(String.raw`translate(?:3d)?\(\s*(${NUMBER})px\s*,\s*(${NUMBER})px`)
const SCALE = new RegExp(String.raw`scale\(\s*(${NUMBER})(?:\s*,\s*(${NUMBER}))?\s*\)`)
const ROTATE = new RegExp(String.raw`rotate\(\s*(${NUMBER})deg\s*\)`)

const pixels = (value: string): number | null => {
  if (value === '' || value === '0') return 0
  const match = /^(-?\d*\.?\d+)px$/.exec(value.trim())
  return match === null ? null : Number(match[1])
}

/** `'50% 100%'`, `'100% 50%'`, `'center'`... as fractions of the box (the default is its centre). */
const originOf = (value: string): { readonly fx: number; readonly fy: number } => {
  const words = value.trim().split(/\s+/).filter(Boolean)
  const fraction = (word: string | undefined, axis: 'x' | 'y'): number => {
    if (word === undefined || word === 'center') return 0.5
    if (word === 'left' || word === 'top') return 0
    if (word === 'right' || word === 'bottom') return 1
    if (word.endsWith('%')) return Number.parseFloat(word) / 100
    // A length origin is rare here: read it as the start of the box (`0`) rather than guess.
    return axis === 'x' ? 0 : 0
  }
  return { fx: fraction(words[0], 'x'), fy: fraction(words[1], 'y') }
}

/** The node's own box and origin, or null when it is not sized in pixels (a full-layer wash). */
export const shapeOf = (node: HTMLElement): Shape | null => {
  const s = node.style
  const w = pixels(s.width)
  const h = pixels(s.height)
  if (w === null || h === null || s.inset !== '' || w <= 0 || h <= 0) return null
  const left = (pixels(s.left) ?? Number.NaN) + (pixels(s.marginLeft) ?? Number.NaN)
  const top = (pixels(s.top) ?? Number.NaN) + (pixels(s.marginTop) ?? Number.NaN)
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null
  const { fx, fy } = originOf(s.transformOrigin)
  return { x0: left, y0: top, w, h, ox: left + fx * w, oy: top + fy * h }
}

const poseOf = (transform: string): Pose => {
  const t = TRANSLATE.exec(transform)
  const s = SCALE.exec(transform)
  const r = ROTATE.exec(transform)
  const sx = s === null ? 1 : Number(s[1])
  return {
    x: t === null ? 0 : Number(t[1]),
    y: t === null ? 0 : Number(t[2]),
    sx,
    sy: s === null ? 1 : Number(s[2] ?? s[1]),
    deg: r === null ? 0 : Number(r[1]),
  }
}

/** Where the drawn box of `shape` reaches from the anchor of `pose`, its scale multiplied by `k`. */
const reachOf = (shape: Shape, pose: Pose, k: number): Reach => {
  const rad = (pose.deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const sx = Math.abs(pose.sx * k)
  const sy = Math.abs(pose.sy * k)
  const xs: number[] = []
  const ys: number[] = []
  for (const cx of [shape.x0, shape.x0 + shape.w]) {
    for (const cy of [shape.y0, shape.y0 + shape.h]) {
      // `translate scale rotate` applies the rotation first, then the scale, around the origin.
      const vx = cx - shape.ox
      const vy = cy - shape.oy
      xs.push(shape.ox + sx * (vx * cos - vy * sin))
      ys.push(shape.oy + sy * (vx * sin + vy * cos))
    }
  }
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  }
}

/** Every keyframe's drawn box, in layer pixels: what a test checks against the area. */
export const drawnBoxes = (node: HTMLElement, keyframes: readonly Keyframe[]): Reach[] | null => {
  const shape = shapeOf(node)
  if (shape === null) return null
  return keyframes.map((key) => {
    const pose = poseOf(String(key['transform'] ?? ''))
    const reach = reachOf(shape, pose, 1)
    return {
      left: pose.x + reach.left,
      right: pose.x + reach.right,
      top: pose.y + reach.top,
      bottom: pose.y + reach.bottom,
    }
  })
}

export interface Bounds {
  readonly x0: number
  readonly x1: number
  readonly y0: number
  readonly y1: number
}

/** The start `a` and the share `f` of each move that keep every box in `b`, or null when none does. */
const fitAxis = (
  starts: readonly number[],
  lo: readonly number[],
  hi: readonly number[],
  f: number,
): { readonly min: number; readonly max: number } | null => {
  let min = -Infinity
  let max = Infinity
  const first = starts[0] ?? 0
  starts.forEach((at, i) => {
    const d = (at - first) * f
    min = Math.max(min, (lo[i] ?? 0) - d)
    max = Math.min(max, (hi[i] ?? 0) - d)
  })
  return min <= max + 1e-6 ? { min, max } : null
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

/**
 * The keyframes of `node` fitted into `b`: the path shortened around its (clamped) start, and the
 * node scaled down when even a still one would not fit. Null when nothing fits.
 */
export const fitKeyframes = (
  node: HTMLElement,
  keyframes: readonly Keyframe[],
  b: Bounds,
): Keyframe[] | null => {
  const shape = shapeOf(node)
  if (shape === null || b.x1 <= b.x0 || b.y1 <= b.y0) return null
  const moving = keyframes.filter((key) => typeof key['transform'] === 'string')
  const poses = (moving.length > 0 ? moving : [{ transform: '' }]).map((key) =>
    poseOf(String(key['transform'] ?? '')),
  )
  const xs = poses.map((p) => p.x)
  const ys = poses.map((p) => p.y)
  for (let k = 1; k > 0.05; k *= 0.85) {
    const reaches = poses.map((pose) => reachOf(shape, pose, k))
    const lx = reaches.map((r) => b.x0 - r.left)
    const hx = reaches.map((r) => b.x1 - r.right)
    const ly = reaches.map((r) => b.y0 - r.top)
    const hy = reaches.map((r) => b.y1 - r.bottom)
    const fits = (f: number): boolean =>
      fitAxis(xs, lx, hx, f) !== null && fitAxis(ys, ly, hy, f) !== null
    if (!fits(0)) continue
    // The largest share of the motion that still fits: the path keeps its shape, only shorter.
    let low = 0
    let high = 1
    if (fits(1)) low = 1
    else
      for (let step = 0; step < 24; step += 1) {
        const mid = (low + high) / 2
        if (fits(mid)) low = mid
        else high = mid
      }
    const f = low
    const ax = fitAxis(xs, lx, hx, f)
    const ay = fitAxis(ys, ly, hy, f)
    if (ax === null || ay === null) continue
    const x0 = xs[0] ?? 0
    const y0 = ys[0] ?? 0
    const sx = clamp(x0, ax.min, ax.max)
    const sy = clamp(y0, ay.min, ay.max)
    return keyframes.map((key) => {
      if (typeof key['transform'] !== 'string' && moving.length > 0) return { ...key }
      const transform = String(key['transform'] ?? '')
      const pose = poseOf(transform)
      const nx = (sx + (pose.x - x0) * f).toFixed(1)
      const ny = (sy + (pose.y - y0) * f).toFixed(1)
      let next = TRANSLATE.test(transform)
        ? transform.replace(TRANSLATE, (whole) =>
            whole.replace(
              new RegExp(String.raw`\(\s*${NUMBER}px\s*,\s*${NUMBER}px`),
              `(${nx}px, ${ny}px`,
            ),
          )
        : `translate3d(${nx}px, ${ny}px, 0) ${transform}`.trim()
      if (k < 1) {
        next = SCALE.test(next)
          ? next.replace(
              SCALE,
              (_whole, a: string, c: string | undefined) =>
                `scale(${(Number(a) * k).toFixed(3)}${c === undefined ? '' : `, ${(Number(c) * k).toFixed(3)}`})`,
            )
          : `${next} scale(${k.toFixed(3)})`
      }
      return { ...key, transform: next }
    })
  }
  return null
}

const holds = (b: Bounds, x: number, y: number): boolean =>
  x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1

const distance = (b: Bounds, x: number, y: number): number =>
  Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1))

/**
 * The place a node was drawn for: the one that holds most of its path (the arriving photograph on a
 * tie), or, when none holds any of it, the nearest to its middle. A node drawn for the ground under the
 * tiles stays there; a gust drawn across the whole wall is brought onto the photograph.
 */
const homeOf = (anchors: readonly Pose[], places: readonly Bounds[]): number => {
  if (anchors.length === 0) return 0
  const counts = places.map((place) => anchors.filter((p) => holds(place, p.x, p.y)).length)
  const most = Math.max(...counts)
  if (most > 0) return counts.indexOf(most)
  const mx = anchors.reduce((sum, p) => sum + p.x, 0) / anchors.length
  const my = anchors.reduce((sum, p) => sum + p.y, 0) / anchors.length
  const gaps = places.map((place) => distance(place, mx, my))
  return gaps.indexOf(Math.min(...gaps))
}

/**
 * The keyframes of `node` fitted into the one place it was drawn for (`homeOf`), its path shortened
 * and moved as little as it takes. A node never straddles two places, since what lies between them is
 * a caption, a card or another tile; one that fits nowhere is not drawn.
 */
export const fitInto = (
  node: HTMLElement,
  keyframes: readonly Keyframe[],
  places: readonly Bounds[],
): Keyframe[] | null => {
  const anchors = keyframes
    .filter((key) => typeof key['transform'] === 'string')
    .map((key) => poseOf(String(key['transform'])))
  const home = places[homeOf(anchors, places)]
  const order = home === undefined ? places : [home, ...places.filter((p) => p !== home)]
  for (const place of order) {
    const fitted = fitKeyframes(node, keyframes, place)
    if (fitted !== null) return fitted
  }
  return null
}

/** A pool that fits every node it is given into one of `places` before it animates it. */
const confinedPool = (pool: Pool, places: readonly Bounds[]): Pool => {
  const confined = {
    get layer() {
      return pool.layer
    },
    get cap() {
      return pool.cap
    },
    get live() {
      return pool.live
    },
    get peak() {
      return pool.peak
    },
    get room() {
      return pool.room
    },
    add(node: HTMLElement, keyframes: Keyframe[], timing: PoolTiming): Animation | null {
      const fitted = fitInto(node, keyframes, places)
      return fitted === null ? null : pool.add(node, fitted, timing)
    },
    place: (node: HTMLElement) => pool.place(node),
    pause: () => pool.pause(),
    resume: () => pool.resume(),
    clear: () => pool.clear(),
  }
  // The same public face as a `Pool`; the class's private bookkeeping stays the wrapped pool's.
  return confined as unknown as Pool
}

/** An area of a burst, in pixels of its stage. */
export const boundsOf = (area: FxArea, stage: Stage): Bounds => ({
  x0: area.x0 * stage.width,
  x1: area.x1 * stage.width,
  y0: area.y0 * stage.height,
  y1: area.y1 * stage.height,
})

/** The places of a burst, in pixels: the arriving photograph's clear part first, then the others. */
export const placesOf = (area: BurstArea, stage: Stage): Bounds[] =>
  [area, ...(area.also ?? [])].map((place) => boundsOf(place, stage))

/** The burst context of `fire`, its front pool confined to its places. */
export const confineBurst = (ctx: BurstContext): BurstContext => ({
  ...ctx,
  front: confinedPool(ctx.front, placesOf(ctx.area, ctx.stage)),
})
