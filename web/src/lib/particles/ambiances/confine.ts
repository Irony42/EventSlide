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

/**
 * A keyframe's transform as the affine map it composes to, the way a browser without perspective draws
 * it: `m` turns, skews and scales (a 3 x 3 matrix, by rows) around the node's origin, and `x, y, z` is
 * where it moves that origin (its anchor). The node is flat, so only the first two columns of `m` ever
 * reach the screen, and only its first two rows.
 */
interface Pose {
  readonly m: readonly number[]
  readonly x: number
  readonly y: number
  readonly z: number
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
/** The translate a transform starts with, its two lengths in pixels (or a bare `0`). */
const LEADING_TRANSLATE = new RegExp(
  String.raw`^\s*translate(?:3d)?\(\s*(${NUMBER})(?:px)?\s*,\s*(${NUMBER})(?:px)?`,
)
const SCALE = new RegExp(String.raw`scale\(\s*(${NUMBER})(?:\s*,\s*(${NUMBER}))?\s*\)`)
const FUNCTION = /([a-zA-Z0-9]+)\(([^()]*)\)/y
const IDENTITY: Pose = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], x: 0, y: 0, z: 0 }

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

/** `p` then `q`, as CSS composes a transform list: `p q` is the product p·q. */
const compose = (p: Pose, q: Pose): Pose => {
  const at = (pose: Pose, row: number, column: number): number => pose.m[row * 3 + column] ?? 0
  const m = [0, 1, 2].flatMap((row) =>
    [0, 1, 2].map((column) =>
      [0, 1, 2].reduce((sum, k) => sum + at(p, row, k) * at(q, k, column), 0),
    ),
  )
  const t = [q.x, q.y, q.z]
  const moved = [0, 1, 2].map((row) =>
    [0, 1, 2].reduce((sum, k) => sum + at(p, row, k) * (t[k] ?? 0), 0),
  )
  return { m, x: (moved[0] ?? 0) + p.x, y: (moved[1] ?? 0) + p.y, z: (moved[2] ?? 0) + p.z }
}

const exact = (text: string, unit: RegExp): number | null => {
  const match = new RegExp(String.raw`^(${NUMBER})(${unit.source})$`).exec(text.trim())
  return match === null ? null : Number(match[1])
}

/** A length in pixels: `12px`, or a bare `0`; null for any other unit (a percentage, an em). */
const lengthOf = (text: string): number | null => (text.trim() === '0' ? 0 : exact(text, /px/))

/** An angle in radians: `deg`, `rad`, `turn`, or a bare `0`. */
const angleOf = (text: string): number | null => {
  if (text.trim() === '0') return 0
  const deg = exact(text, /deg/)
  if (deg !== null) return (deg * Math.PI) / 180
  const turn = exact(text, /turn/)
  if (turn !== null) return turn * 2 * Math.PI
  return exact(text, /rad/)
}

/** A bare number (a scale factor, an axis). */
const factorOf = (text: string): number | null => exact(text, /(?:)/)

const linear = (m: readonly number[]): Pose => ({ m, x: 0, y: 0, z: 0 })

/** A turn by `angle` around the axis `(ax, ay, az)` (Rodrigues; the CSS `rotate3d` matrix). */
const turnAround = (ax: number, ay: number, az: number, angle: number): Pose | null => {
  const length = Math.hypot(ax, ay, az)
  if (length === 0) return null
  const [x, y, z] = [ax / length, ay / length, az / length]
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const v = 1 - c
  return linear([
    c + x * x * v,
    x * y * v - z * s,
    x * z * v + y * s,
    y * x * v + z * s,
    c + y * y * v,
    y * z * v - x * s,
    z * x * v - y * s,
    z * y * v + x * s,
    c + z * z * v,
  ])
}

/** The map of one transform function, or null for a function or an argument it cannot place. */
const stepOf = (name: string, args: readonly string[]): Pose | null => {
  const read = (
    low: number,
    high: number,
    as: (text: string) => number | null,
  ): number[] | null => {
    if (args.length < low || args.length > high) return null
    const values = args.map(as)
    return values.every((value) => value !== null) ? (values as number[]) : null
  }
  const move = (x: number, y: number, z: number): Pose => ({ ...IDENTITY, x, y, z })
  const stretch = (sx: number, sy: number, sz: number): Pose =>
    linear([sx, 0, 0, 0, sy, 0, 0, 0, sz])
  const shear = (tx: number, ty: number): Pose => linear([1, tx, 0, ty, 1, 0, 0, 0, 1])
  switch (name) {
    case 'translate': {
      const v = read(1, 2, lengthOf)
      return v === null ? null : move(v[0] ?? 0, v[1] ?? 0, 0)
    }
    case 'translate3d': {
      const v = read(3, 3, lengthOf)
      return v === null ? null : move(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0)
    }
    case 'translateX':
    case 'translateY':
    case 'translateZ': {
      const v = read(1, 1, lengthOf)
      if (v === null) return null
      const d = v[0] ?? 0
      return name === 'translateX'
        ? move(d, 0, 0)
        : name === 'translateY'
          ? move(0, d, 0)
          : move(0, 0, d)
    }
    case 'scale': {
      const v = read(1, 2, factorOf)
      return v === null ? null : stretch(v[0] ?? 1, v[1] ?? v[0] ?? 1, 1)
    }
    case 'scale3d': {
      const v = read(3, 3, factorOf)
      return v === null ? null : stretch(v[0] ?? 1, v[1] ?? 1, v[2] ?? 1)
    }
    case 'scaleX':
    case 'scaleY':
    case 'scaleZ': {
      const v = read(1, 1, factorOf)
      if (v === null) return null
      const f = v[0] ?? 1
      return name === 'scaleX'
        ? stretch(f, 1, 1)
        : name === 'scaleY'
          ? stretch(1, f, 1)
          : stretch(1, 1, f)
    }
    case 'rotate':
    case 'rotateZ':
    case 'rotateX':
    case 'rotateY': {
      const v = read(1, 1, angleOf)
      if (v === null) return null
      const a = v[0] ?? 0
      return name === 'rotateX'
        ? turnAround(1, 0, 0, a)
        : name === 'rotateY'
          ? turnAround(0, 1, 0, a)
          : turnAround(0, 0, 1, a)
    }
    case 'rotate3d': {
      if (args.length !== 4) return null
      const axis = args.slice(0, 3).map(factorOf)
      const angle = angleOf(args[3] ?? '')
      if (angle === null || axis.some((value) => value === null)) return null
      const [ax = 0, ay = 0, az = 0] = axis as number[]
      return turnAround(ax, ay, az, angle)
    }
    case 'skew': {
      const v = read(1, 2, angleOf)
      return v === null ? null : shear(Math.tan(v[0] ?? 0), Math.tan(v[1] ?? 0))
    }
    case 'skewX':
    case 'skewY': {
      const v = read(1, 1, angleOf)
      if (v === null) return null
      const t = Math.tan(v[0] ?? 0)
      return name === 'skewX' ? shear(t, 0) : shear(0, t)
    }
    default:
      return null
  }
}

/**
 * The map a keyframe's transform composes to, or null when it holds a function (or a unit) this cannot
 * place (`perspective`, `matrix`, a percentage): a node it would size wrong is not drawn rather than let
 * out of its area. It once read only `translate`, `scale` and `rotate` and took the rest for nothing, so
 * Riviera's foam band, stretched by a `scaleX`, was fitted at its unstretched width and ran over the
 * caption.
 */
const poseOf = (transform: string): Pose | null => {
  const text = transform.trim()
  if (text === '' || text === 'none') return IDENTITY
  let pose = IDENTITY
  let at = 0
  while (at < text.length) {
    while (at < text.length && /\s/.test(text.charAt(at))) at += 1
    if (at >= text.length) break
    FUNCTION.lastIndex = at
    const match = FUNCTION.exec(text)
    if (match === null) return null
    const step = stepOf(match[1] ?? '', (match[2] ?? '').split(','))
    if (step === null) return null
    pose = compose(pose, step)
    at = FUNCTION.lastIndex
  }
  return pose
}

/**
 * The functions that may follow a uniform `scale(k)` without the order mattering: linear maps of the
 * plane, which commute with it. After one of them, shrinking the first `scale()` is the same as shrinking
 * the whole node; after a translate or a 3D turn it is not, and the shrink goes at the end instead.
 */
const COMMUTES_WITH_SCALE = new Set([
  'scale',
  'scaleX',
  'scaleY',
  'rotate',
  'rotateZ',
  'skew',
  'skewX',
  'skewY',
])

/** `transform` with its drawn size multiplied by `k` around its anchor. */
const shrunk = (transform: string, k: number): string => {
  const match = SCALE.exec(transform)
  const after =
    match === null
      ? []
      : [...transform.slice(match.index + match[0].length).matchAll(/([a-zA-Z0-9]+)\(/g)]
  if (match === null || !after.every(([, name]) => COMMUTES_WITH_SCALE.has(name ?? '')))
    return `${transform} scale(${k.toFixed(3)})`.trim()
  return transform.replace(
    SCALE,
    (_whole, a: string, c: string | undefined) =>
      `scale(${(Number(a) * k).toFixed(3)}${c === undefined ? '' : `, ${(Number(c) * k).toFixed(3)}`})`,
  )
}

/** Where the drawn box of `shape` reaches from the anchor of `pose`, its scale multiplied by `k`. */
const reachOf = (shape: Shape, pose: Pose, k: number): Reach => {
  const xs: number[] = []
  const ys: number[] = []
  for (const cx of [shape.x0, shape.x0 + shape.w]) {
    for (const cy of [shape.y0, shape.y0 + shape.h]) {
      // The matrix turns, skews and scales the box around its origin; `k` scales the result.
      const vx = cx - shape.ox
      const vy = cy - shape.oy
      const [a = 1, c = 0, , b = 0, d = 1] = pose.m
      xs.push(shape.ox + k * (a * vx + c * vy))
      ys.push(shape.oy + k * (b * vx + d * vy))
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
  const poses = keyframes.map((key) => poseOf(String(key['transform'] ?? '')))
  if (poses.some((pose) => pose === null)) return null
  return (poses as Pose[]).map((pose) => {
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
  const read = (moving.length > 0 ? moving : [{ transform: '' }]).map((key) =>
    poseOf(String(key['transform'] ?? '')),
  )
  // A transform it cannot place: not drawn, rather than drawn at a size it does not know.
  if (read.some((pose) => pose === null)) return null
  const poses = read as Pose[]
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
      const pose = poseOf(transform) ?? IDENTITY
      // How far the anchor moves; a leading translate takes it, anything else is moved by one put first.
      const dx = sx + (pose.x - x0) * f - pose.x
      const dy = sy + (pose.y - y0) * f - pose.y
      const lead = LEADING_TRANSLATE.exec(transform)
      let next =
        lead === null
          ? `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) ${transform}`.trim()
          : transform.replace(
              LEADING_TRANSLATE,
              (whole) =>
                `${whole.slice(0, whole.indexOf('('))}(${(Number(lead[1]) + dx).toFixed(1)}px, ${(Number(lead[2]) + dy).toFixed(1)}px`,
            )
      if (k < 1) next = shrunk(next, k)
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
    .filter((pose): pose is Pose => pose !== null)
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
