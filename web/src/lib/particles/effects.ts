/**
 * The effects of the particle engine (see `particles.ts` for the module as a whole, its rules and
 * the API list), and the little geometry they share.
 *
 * Effects (`firework`, `sparkBurst`, `bubbleRush`, `confetti`, `gust`, `lightChase`, `sheenSweep`,
 * `glint`, `edgeFlash`) draw into a `Pool` on a `Stage`, once, with every delay expressed as an
 * animation delay: they create no timer, so a burst is its cap by construction and a test counts
 * `pool.peak`. A pool that is full simply draws less.
 *
 * Nothing here knows an ambiance: each ambiance's scenes live in `ambiances/<key>.ts` and import
 * from this file. `scenes.ts` re-exports all of it, so a caller outside the engine imports one place.
 */
import { between, pickOf, Pool, ringSparks, type PoolTiming } from './particles'
import {
  BULB_COLOURS,
  CONFETTI_COLOURS,
  GOLD_SPARKS,
  bubble,
  confettiPiece,
  disc,
  flake,
  glow,
  sheen,
  star4,
  streak,
  wash,
} from './sprites'

/** The size of the sparks per firework ring. 20 sparks, a rocket and a flash: 22 nodes. */
export const FIREWORK_SPARKS = 20

/** A box of the stage, in its pixels: what the particles keep clear of (the words of a moment). */
export interface Rect {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

/** The ground an effect draws on: pixels, and the scale (1 at 1280 px wide) sizes follow. */
export interface Stage {
  readonly width: number
  readonly height: number
  readonly unit: number
  readonly rnd: () => number
  /** The boxes no particle may cross while it is seen (the words of a moment), read when a particle is drawn. */
  readonly keepOut?: () => readonly Rect[]
}

export const stageOf = (layer: HTMLElement, rnd: () => number = Math.random): Stage => {
  const width = layer.clientWidth > 0 ? layer.clientWidth : 1280
  const height = layer.clientHeight > 0 ? layer.clientHeight : 720
  return { width, height, unit: width / 1280, rnd }
}

/** Where a burst may land, as fractions of the layer. */
export interface FxArea {
  readonly x0: number
  readonly x1: number
  readonly y0: number
  readonly y1: number
}

/** The photo area of the wall: the middle, clear of the very top (where the string of lights hangs). */
export const PHOTO_AREA: FxArea = { x0: 0.15, x1: 0.85, y0: 0.14, y1: 0.55 }

export const at = (x: number, y: number, scale = 1, rotate = 0): string =>
  `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(2)}) rotate(${rotate.toFixed(0)}deg)`

export const frame = (transform: string, opacity: number, offset?: number): Keyframe => ({
  transform,
  opacity,
  ...(offset === undefined ? {} : { offset }),
})

/* ------------------------------------------------------------------ keeping the words clear
   A moment's words are never crossed by a particle (art review of 12/12: petals on the « V » of « Vive les
   mariés », embers on Bivouac's line, confetti on the Tournée's). The rule is geometric: a node's path is
   the polyline of its keyframes' `translate3d` (every transform of a pool node is interpolated with one
   progress, so the path between two keyframes is straight whatever the easing), its body a circle of half
   its largest side times its scale, and it counts only where its opacity says it is seen. */

/** Below this opacity a node is not seen: it may pass behind the words. */
const SEEN = 0.04
/** A node wider than this many mock-up pixels is light (a glow, a beam, a wash), not a particle. */
export const LIGHT_SIZE = 100
/** By default a traveller fades out before the words when it has gone this share of its way. */
export const FADE_AFTER = 0.5
/** A path is a traveller (it may be moved aside) when it crosses this share of the stage. */
const TRAVEL = 0.25

/** Half the sampling step: a point between two samples is never further than this from one. */
const SLACK = 2

interface PathPoint {
  readonly x: number
  readonly y: number
  readonly scale: number
  readonly opacity: number
  readonly offset: number
}

const NUMBER = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g
const TRANSLATE = /translate3d\(\s*(-?[\d.e-]+)px,\s*(-?[\d.e-]+)px/
const SCALE = /scale\(\s*(-?[\d.]+)(?:,\s*(-?[\d.]+))?\s*\)/

/** The offsets of `keyframes` as the Web Animations API reads them: missing ones spaced evenly. */
const offsetsOf = (keyframes: readonly Keyframe[]): number[] => {
  const given = keyframes.map((k) => (typeof k.offset === 'number' ? k.offset : null))
  const last = given.length - 1
  if (given[0] === null) given[0] = last === 0 ? 1 : 0
  if (given[last] === null) given[last] = 1
  let from = 0
  for (let i = 1; i <= last; i += 1) {
    if (given[i] === null) continue
    const a = given[from]!
    const b = given[i]!
    for (let j = from + 1; j < i; j += 1) given[j] = a + ((b - a) * (j - from)) / (i - from)
    from = i
  }
  return given.map((offset) => offset ?? 0)
}

/** Where a pool node is at each keyframe, or null for a node that is not placed by `translate3d`. */
const pointsOf = (keyframes: readonly Keyframe[]): PathPoint[] | null => {
  if (keyframes.length < 2) return null
  const offsets = offsetsOf(keyframes)
  const points: PathPoint[] = []
  for (const [i, frame] of keyframes.entries()) {
    const transform = typeof frame['transform'] === 'string' ? frame['transform'] : ''
    const place = TRANSLATE.exec(transform)
    if (place === null) return null
    const scaled = SCALE.exec(transform)
    const scale =
      scaled === null
        ? 1
        : Math.max(Math.abs(Number(scaled[1])), Math.abs(Number(scaled[2] ?? scaled[1])))
    points.push({
      x: Number(place[1]),
      y: Number(place[2]),
      scale,
      opacity: typeof frame['opacity'] === 'number' ? frame['opacity'] : 1,
      offset: offsets[i]!,
    })
  }
  return points
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** The path sampled every few pixels, so a small node cannot step over the corner of a box. */
const sampled = (points: readonly PathPoint[]): PathPoint[] => {
  const out: PathPoint[] = [points[0]!]
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!
    const b = points[i]!
    const steps = Math.min(
      480,
      Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / (2 * SLACK)),
    )
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps
      out.push({
        x: lerp(a.x, b.x, t),
        y: lerp(a.y, b.y, t),
        scale: lerp(a.scale, b.scale, t),
        opacity: lerp(a['opacity'], b['opacity'], t),
        offset: lerp(a.offset, b.offset, t),
      })
    }
  }
  return out
}

const touches = (point: PathPoint, radius: number, rect: Rect): boolean => {
  const r = radius * point.scale + SLACK
  const dx = Math.max(rect.x0 - point.x, 0, point.x - rect.x1)
  const dy = Math.max(rect.y0 - point.y, 0, point.y - rect.y1)
  return dx * dx + dy * dy < r * r
}

/** The first progress at which a node of `radius` on this path is seen over one of `rects`, or null. */
export const firstHit = (
  keyframes: readonly Keyframe[],
  radius: number,
  rects: readonly Rect[],
): number | null => {
  const points = pointsOf(keyframes)
  if (points === null || rects.length === 0) return null
  for (const point of sampled(points)) {
    if (point.opacity <= SEEN) continue
    if (rects.some((rect) => touches(point, radius, rect))) return point.offset
  }
  return null
}

/** Every number of `b`'s transform moved `t` of the way from `a`'s (the two have the same functions). */
const between2 = (a: string, b: string, t: number): string => {
  const from = a.match(NUMBER) ?? []
  let i = 0
  return b.replace(NUMBER, (value) => {
    const start = Number(from[i] ?? value)
    i += 1
    return Number(lerp(start, Number(value), t).toFixed(2)).toString()
  })
}

/** The keyframe at progress `at` of the path (transform and opacity), with that offset. */
const frameAt = (keyframes: readonly Keyframe[], offsets: readonly number[], at: number) => {
  let i = 1
  while (i < offsets.length - 1 && offsets[i]! < at) i += 1
  const a = keyframes[i - 1]!
  const b = keyframes[i]!
  const span = offsets[i]! - offsets[i - 1]!
  const t = span <= 0 ? 1 : Math.min(1, Math.max(0, (at - offsets[i - 1]!) / span))
  const opacityA = typeof a['opacity'] === 'number' ? a['opacity'] : 1
  const opacityB = typeof b['opacity'] === 'number' ? b['opacity'] : 1
  return {
    transform: between2(String(a['transform']), String(b['transform']), t),
    opacity: lerp(opacityA, opacityB, t),
  }
}

/** The same path, fading out over its last stretch before `hit` and gone from there on. */
const fadedBefore = (keyframes: readonly Keyframe[], start: number, hit: number): Keyframe[] => {
  const offsets = offsetsOf(keyframes)
  const fade = start + (hit - start) * 0.7
  const kept = keyframes
    .map((frame, i) => ({ ...frame, offset: offsets[i]! }))
    .filter((frame) => frame.offset < fade)
  const from = frameAt(keyframes, offsets, fade)
  const end = frameAt(keyframes, offsets, hit)
  return [
    ...kept,
    { transform: from.transform, opacity: from.opacity, offset: fade },
    { transform: end.transform, opacity: 0, offset: hit },
    { transform: end.transform, opacity: 0, offset: 1 },
  ]
}

/** The same path, `dx`, `dy` pixels away. */
const moved = (keyframes: readonly Keyframe[], dx: number, dy: number): Keyframe[] =>
  keyframes.map((frame) => ({
    ...frame,
    transform: String(frame['transform']).replace(
      TRANSLATE,
      (_all, x: string, y: string) =>
        `translate3d(${(Number(x) + dx).toFixed(1)}px, ${(Number(y) + dy).toFixed(1)}px`,
    ),
  }))

/**
 * Keeps one path clear of `rects`: returned as is when it never crosses them; when it does, a traveller
 * (a petal falling, an ember rising, a bat crossing) either fades out before the words, when it has already
 * gone `fadeAfter` of its way (half, by default), or is moved aside, across its own course, to a free place of the stage; a node
 * tied to its place (a spark of a burst) is not drawn (null).
 */
export const clearPath = (
  keyframes: readonly Keyframe[],
  radius: number,
  rects: readonly Rect[],
  stage: Pick<Stage, 'width' | 'height' | 'rnd'>,
  fadeAfter = FADE_AFTER,
): Keyframe[] | null => {
  const hit = firstHit(keyframes, radius, rects)
  if (hit === null) return [...keyframes]
  const points = sampled(pointsOf(keyframes) ?? []).filter((p) => p.opacity > SEEN)
  if (points.length === 0) return [...keyframes]
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const box = {
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
  }
  const upright = box.y1 - box.y0 >= box.x1 - box.x0
  const travels = upright
    ? (box.y1 - box.y0) / stage.height >= TRAVEL
    : (box.x1 - box.x0) / stage.width >= TRAVEL
  if (!travels) return null
  const start = points[0]!.offset
  const end = points.at(-1)!.offset
  if (end > start && (hit - start) / (end - start) >= fadeAfter) {
    return fadedBefore(keyframes, start, hit)
  }
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const shift = upright
      ? between(stage.rnd, -box.x0, stage.width - box.x1)
      : between(stage.rnd, -box.y0, stage.height - box.y1)
    const candidate = upright ? moved(keyframes, shift, 0) : moved(keyframes, 0, shift)
    if (firstHit(candidate, radius, rects) === null) return candidate
  }
  return null
}

const pxOf = (value: string): number | null =>
  value.endsWith('px') ? Number.parseFloat(value) : null

/**
 * A pool that keeps its particles clear of `keepOut` (see `clearPath`, and its `fadeAfter`). Light (a
 * node wider than `LIGHT_SIZE` mock-up pixels, or one not sized in pixels) is drawn as asked.
 */
export class KeepClearPool extends Pool {
  private readonly stage: Stage
  private readonly fadeAfter: number

  constructor(layer: HTMLElement, cap: number, stage: Stage, fadeAfter = FADE_AFTER) {
    super(layer, cap)
    this.stage = stage
    this.fadeAfter = fadeAfter
  }

  override add(node: HTMLElement, keyframes: Keyframe[], timing: PoolTiming): Animation | null {
    const rects = this.stage.keepOut?.() ?? []
    const width = pxOf(node.style.width)
    const height = pxOf(node.style.height)
    if (rects.length === 0 || width === null || height === null) {
      return super.add(node, keyframes, timing)
    }
    const size = Math.max(width, height)
    if (size > LIGHT_SIZE * this.stage.unit) return super.add(node, keyframes, timing)
    const clear = clearPath(keyframes, size / 2, rects, this.stage, this.fadeAfter)
    return clear === null ? null : super.add(node, clear, timing)
  }
}

/* ------------------------------------------------------------------ effects */

export interface SparkBurstOptions {
  readonly speed?: readonly [number, number]
  readonly size?: readonly [number, number]
  readonly life?: readonly [number, number]
  readonly gravity?: number
  readonly colours?: readonly string[]
  readonly delayMs?: number
  readonly star?: number
}

/** Sparks flying out of a point and falling a little: the gold burst of an arrival. */
export const sparkBurst = (
  pool: Pool,
  stage: Stage,
  cx: number,
  cy: number,
  count: number,
  options: SparkBurstOptions = {},
): number => {
  const { speed = [150, 340], size = [5, 10], life = [1000, 1900], gravity = 160 } = options
  const colours = options.colours ?? GOLD_SPARKS
  const { rnd, unit } = stage
  const keepOut = stage.keepOut?.() ?? []
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const life1 = between(rnd, life[0], life[1])
    const angle = between(rnd, 0, Math.PI * 2)
    const distance = between(rnd, speed[0], speed[1]) * unit * (life1 / 1000)
    const fall = gravity * unit * (life1 / 1000) ** 2 * 0.5
    const s = between(rnd, size[0], size[1]) * 2.4 * unit
    const path = (angle: number): Keyframe[] => {
      const dx = Math.cos(angle) * distance
      const dy = Math.sin(angle) * distance
      return [
        frame(at(cx, cy, 0.3), 0),
        frame(at(cx + dx * 0.12, cy + dy * 0.12, 1.1), 1, 0.06),
        frame(at(cx + dx * 0.62, cy + dy * 0.62 + fall * 0.3, 0.9), 0.95, 0.55),
        frame(at(cx + dx, cy + dy + fall, 0.15), 0),
      ]
    }
    // A spark aimed at the words is aimed again, a few times, then left out: the burst keeps its count
    // away from them instead of being cut into a hole.
    let frames = path(angle)
    for (let aim = 0; aim < 8 && firstHit(frames, s / 2, keepOut) !== null; aim += 1) {
      frames = path(between(rnd, 0, Math.PI * 2))
    }
    if (firstHit(frames, s / 2, keepOut) !== null) continue
    const node =
      rnd() < (options.star ?? 0.35)
        ? star4(s, pickOf(rnd, colours))
        : disc(s, pickOf(rnd, colours))
    const done = pool.add(node, frames, {
      duration: life1,
      delay: (options.delayMs ?? 0) + between(rnd, 0, 120),
      easing: 'cubic-bezier(.12,.7,.3,1)',
    })
    if (done !== null) added += 1
  }
  return added
}

export interface FireworkOptions {
  readonly x: number
  readonly y: number
  readonly radius?: number
  readonly sparks?: number
  readonly colours?: readonly string[]
  readonly durationMs?: number
  readonly delayMs?: number
  /** A back firework: dimmer, a little smaller, so the photographs stay the subject. */
  readonly back?: boolean
}

/**
 * A rocket, a flash and a ring of sparks, at (x, y) in pixels. Draws `sparks + 2` nodes at most
 * and fewer when the pool is short of room; below six sparks nothing is drawn. Returns the nodes drawn.
 */
export const firework = (pool: Pool, stage: Stage, options: FireworkOptions): number => {
  const { rnd, unit } = stage
  const wanted = options.sparks ?? FIREWORK_SPARKS
  const sparks = Math.min(wanted, pool.room - 2)
  if (sparks < 6) return 0
  const duration = options.durationMs ?? 2800
  const delay = options.delayMs ?? 0
  const radius =
    (options.radius ?? between(rnd, 120, 200)) * unit * (options.back === true ? 0.85 : 1)
  const dim = options.back === true ? 0.75 : 1
  const colours = options.colours ?? GOLD_SPARKS
  const main = pickOf(rnd, colours)
  const rise = stage.height - options.y + 40 * unit
  let added = 0

  const rocket = streak(90 * unit, 2 * unit, main)
  rocket.style.transformOrigin = '50% 100%'
  rocket.style.transform = 'rotate(90deg)'
  if (
    pool.add(
      rocket,
      [
        frame(`translate3d(${options.x}px, ${options.y + rise}px, 0) rotate(90deg)`, 0),
        frame(`translate3d(${options.x}px, ${options.y + rise * 0.8}px, 0) rotate(90deg)`, 1, 0.1),
        frame(`translate3d(${options.x}px, ${options.y}px, 0) rotate(90deg)`, 0.8, 0.95),
        frame(`translate3d(${options.x}px, ${options.y}px, 0) rotate(90deg)`, 0),
      ],
      { duration: duration * 0.26, delay, easing: 'ease-out' },
    ) !== null
  )
    added += 1

  const flash = disc(160 * unit, main)
  if (
    pool.add(
      flash,
      [
        frame(at(options.x, options.y, 0.2), 0),
        frame(at(options.x, options.y, 0.9), 0.9 * dim, 0.3),
        frame(at(options.x, options.y, 1.6), 0),
      ],
      { duration: duration * 0.3, delay: delay + duration * 0.24, easing: 'ease-out' },
    ) !== null
  )
    added += 1

  ringSparks(sparks, radius, rnd).forEach((spark) => {
    const node = disc(spark.size * 2.2 * unit, spark.tone === 1 ? pickOf(rnd, colours) : main)
    const x = options.x
    const y = options.y
    if (
      pool.add(
        node,
        [
          frame(at(x, y, 0.3), 0),
          frame(at(x + spark.dx * 0.55, y + spark.dy * 0.55, 1.1), dim, 0.18),
          frame(at(x + spark.dx * 0.9, y + spark.dy * 0.9 + 18 * unit, 0.9), 0.85 * dim, 0.7),
          frame(at(x + spark.dx, y + spark.dy + 46 * unit, 0.2), 0),
        ],
        {
          duration: duration * 0.74,
          delay: delay + duration * 0.24 + spark.delayMs,
          easing: 'cubic-bezier(.12,.8,.25,1)',
        },
      ) !== null
    )
      added += 1
  })
  return added
}

/** A full-layer flash of light that fades. */
export const edgeFlash = (pool: Pool, colour: string, delayMs = 0): number =>
  pool.add(wash(colour), [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 0 }], {
    duration: 1400,
    delay: delayMs,
    easing: 'ease-out',
  }) === null
    ? 0
    : 1

/** A four-point glint that pops and goes. */
export const glint = (pool: Pool, stage: Stage, x: number, y: number, delayMs = 0): number => {
  const size = between(stage.rnd, 14, 34) * stage.unit
  return pool.add(
    star4(size, 'var(--fx-gold)'),
    [frame(at(x, y, 0.2, 0), 0), frame(at(x, y, 1, 45), 1, 0.5), frame(at(x, y, 0.1, 90), 0)],
    { duration: 1800 + stage.rnd() * 900, delay: delayMs, easing: 'ease-in-out' },
  ) === null
    ? 0
    : 1
}

/** Bubbles rising once from the foot: the champagne rush. `x0`..`x1` are fractions of the width. */
export const bubbleRush = (
  pool: Pool,
  stage: Stage,
  count: number,
  x0 = 0.05,
  x1 = 0.95,
  spreadMs = 900,
): number => {
  const { rnd, unit, width, height } = stage
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const size = between(rnd, 6, 17) * unit
    const x = between(rnd, x0, x1) * width
    const sway = between(rnd, -26, 26) * unit
    const dur = between(rnd, 1700, 3400)
    if (
      pool.add(
        bubble(size),
        [
          frame(at(x, height + size), 0),
          frame(at(x + sway, height * 0.8), 1, 0.1),
          frame(at(x - sway, height * 0.35), 0.9, 0.7),
          frame(at(x + sway * 0.5, -size - 40 * unit), 0),
        ],
        { duration: dur, delay: between(rnd, 0, spreadMs), easing: 'cubic-bezier(.3,.1,.5,1)' },
      ) !== null
    )
      added += 1
  }
  return added
}

/** A band of light that crosses the layer once. */
export const sheenSweep = (
  pool: Pool,
  stage: Stage,
  colour = 'var(--fx-white)',
  delayMs = 0,
): number => {
  const w = 160 * stage.unit
  const h = stage.height * 1.2
  const node = sheen(w, h, colour)
  const y = stage.height / 2
  return pool.add(
    node,
    [
      frame(`translate3d(0px, ${y}px, 0) skewX(-18deg)`, 0),
      frame(`translate3d(${stage.width * 0.2}px, ${y}px, 0) skewX(-18deg)`, 1, 0.15),
      frame(`translate3d(${stage.width + w * 2}px, ${y}px, 0) skewX(-18deg)`, 0),
    ],
    { duration: 1500, delay: delayMs, easing: 'ease-in-out' },
  ) === null
    ? 0
    : 1
}

/** Foil confetti falling the height of the layer. */
export const confetti = (
  pool: Pool,
  stage: Stage,
  count: number,
  colours: readonly string[] = CONFETTI_COLOURS,
  spreadMs = 3000,
): number => {
  const { rnd, unit, width, height } = stage
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const w = between(rnd, 6, 13) * unit
    const x = rnd() * width
    const dx = between(rnd, -width * 0.06, width * 0.06)
    const turn = between(rnd, 360, 900)
    if (
      pool.add(
        confettiPiece(w, pickOf(rnd, colours)),
        [
          frame(at(x, -30 * unit, 1, 0), 0),
          frame(at(x + dx * 0.1, height * 0.05, 1, turn * 0.1), 1, 0.06),
          frame(at(x + dx, height + 40 * unit, 1, turn), 1),
        ],
        { duration: between(rnd, 3600, 6400), delay: between(rnd, 0, spreadMs), easing: 'linear' },
      ) !== null
    )
      added += 1
  }
  return added
}

/** A gust of flakes swirling across the layer, left to right (and now and then the other way). */
export const gust = (pool: Pool, stage: Stage, count: number, whoosh: boolean): number => {
  const { rnd, unit, width, height } = stage
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const size = between(rnd, 10, 28) * unit
    const y0 = between(rnd, 0.08, 0.9) * height
    const amp = between(rnd, 40, 130) * unit
    const phase = between(rnd, 0, 6.28)
    const turns = between(rnd, 1.2, 2.6)
    const dir = rnd() < 0.85 ? 1 : -1
    const frames: Keyframe[] = []
    for (let s = 0; s <= 8; s += 1) {
      const t = s / 8
      const x =
        dir > 0
          ? -80 * unit + t * (width + 160 * unit)
          : width + 80 * unit - t * (width + 160 * unit)
      const y = y0 + Math.sin(phase + t * turns * 6.28) * amp * (0.4 + t) + t * 70 * unit
      frames.push(frame(at(x, y, 1, t * 500 * dir), s === 0 || s === 8 ? 0 : 0.95, t))
    }
    if (
      pool.add(flake(size), frames, {
        duration: between(rnd, 2600, 4400),
        delay: between(rnd, 0, 1000),
        easing: 'ease-in-out',
      }) !== null
    )
      added += 1
  }
  if (whoosh) {
    for (let i = 0; i < 2; i += 1) {
      const y = height * (0.3 + i * 0.35)
      const node = sheen(980 * unit, 150 * unit, 'var(--fx-white)')
      if (
        pool.add(
          node,
          [
            frame(`translate3d(${-200 * unit}px, ${y}px, 0) scaleX(.7)`, 0),
            frame(`translate3d(${width * 0.5}px, ${y - 20 * unit}px, 0) scaleX(1.1)`, 0.8, 0.5),
            frame(`translate3d(${width + 1000 * unit}px, ${y + 30 * unit}px, 0) scaleX(1.3)`, 0),
          ],
          { duration: 1700, delay: i * 260, easing: 'cubic-bezier(.3,.5,.4,1)' },
        ) !== null
      )
        added += 1
    }
  }
  return added
}

/** Where the bulbs of the string hang: five swags of six, in pixels of the stage. */
export const lightString = (
  stage: Stage,
): readonly { readonly x: number; readonly y: number }[] => {
  const swags = 5
  const per = 6
  const span = 1280 / swags
  const points: { x: number; y: number }[] = []
  for (let s = 0; s < swags; s += 1) {
    for (let k = 1; k <= per; k += 1) {
      const t = k / (per + 1)
      points.push({
        x: (s * span + span * t) * stage.unit,
        y: (34 + 2 * 26 * t * (1 - t)) * stage.unit,
      })
    }
  }
  return points
}

/** A flash that runs along the string of lights, once. */
export const lightChase = (pool: Pool, stage: Stage, passes = 1): number => {
  const points = lightString(stage)
  let added = 0
  for (let pass = 0; pass < passes; pass += 1) {
    points.forEach((point, i) => {
      const index = pass % 2 === 0 ? i : points.length - 1 - i
      const node = glow(
        52 * stage.unit,
        BULB_COLOURS[(i * 2) % BULB_COLOURS.length] ?? 'var(--fx-gold)',
      )
      if (
        pool.add(
          node,
          [
            frame(at(point.x, point.y + 6 * stage.unit, 0.8), 0.3),
            frame(at(point.x, point.y + 6 * stage.unit, 2.4), 1, 0.3),
            frame(at(point.x, point.y + 6 * stage.unit, 1.3), 1, 0.6),
            frame(at(point.x, point.y + 6 * stage.unit, 0.9), 0),
          ],
          {
            duration: 760,
            delay: pass * (points.length * 34 + 300) + index * 34,
            easing: 'ease-out',
          },
        ) !== null
      )
        added += 1
    })
  }
  return added
}

/**
 * A node that loops from the foot to the top of the layer (bubbles, bokeh, dust, embers), each on
 * its own phase so the layer is full from the first frame. `x` and `sway` in pixels.
 */
export const rise = (
  pool: Pool,
  stage: Stage,
  node: HTMLElement,
  x: number,
  size: number,
  durationMs: number,
  peakOpacity: number,
  sway: number,
): void => {
  const { height, rnd } = stage
  pool.add(
    node,
    [
      frame(at(x, height + size), 0),
      frame(at(x + sway, height * 0.62), peakOpacity, 0.12),
      frame(at(x - sway * 0.5, height * 0.3), peakOpacity, 0.6),
      frame(at(x, -size), 0),
    ],
    { duration: durationMs, delay: -rnd() * durationMs, iterations: Infinity, easing: 'linear' },
  )
}
