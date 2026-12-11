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
import { between, pickOf, ringSparks, type Pool } from './particles'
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

/** The ground an effect draws on: pixels, and the scale (1 at 1280 px wide) sizes follow. */
export interface Stage {
  readonly width: number
  readonly height: number
  readonly unit: number
  readonly rnd: () => number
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
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const life1 = between(rnd, life[0], life[1])
    const angle = between(rnd, 0, Math.PI * 2)
    const distance = between(rnd, speed[0], speed[1]) * unit * (life1 / 1000)
    const dx = Math.cos(angle) * distance
    const dy = Math.sin(angle) * distance
    const fall = gravity * unit * (life1 / 1000) ** 2 * 0.5
    const s = between(rnd, size[0], size[1]) * 2.4 * unit
    const node =
      rnd() < (options.star ?? 0.35)
        ? star4(s, pickOf(rnd, colours))
        : disc(s, pickOf(rnd, colours))
    const done = pool.add(
      node,
      [
        frame(at(cx, cy, 0.3), 0),
        frame(at(cx + dx * 0.12, cy + dy * 0.12, 1.1), 1, 0.06),
        frame(at(cx + dx * 0.62, cy + dy * 0.62 + fall * 0.3, 0.9), 0.95, 0.55),
        frame(at(cx + dx, cy + dy + fall, 0.15), 0),
      ],
      {
        duration: life1,
        delay: (options.delayMs ?? 0) + between(rnd, 0, 120),
        easing: 'cubic-bezier(.12,.7,.3,1)',
      },
    )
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
