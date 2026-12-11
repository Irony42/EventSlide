/**
 * The effects and the scenes of the festive ambiances (see `particles.ts` for the module as a
 * whole, its rules and the API list).
 *
 * Effects (`firework`, `sparkBurst`, `bubbleRush`, `confetti`, `gust`, `lightChase`, `sheenSweep`,
 * `glint`, `edgeFlash`) draw into a `Pool` on a `Stage`, once, with every delay expressed as an
 * animation delay: they create no timer, so a burst is its cap by construction and a test counts
 * `pool.peak`. A pool that is full simply draws less.
 *
 * Scenes are what a layer plays:
 * - `createAmbientScene`: behind the photos. Stars and shooting stars and a back firework every
 *   8 to 14 s (minuit), slow bubbles and gold glints (champagne), a string of fairy lights, bokeh
 *   and gold dust (veillee), snow in three depths (flocons).
 * - `createBurstScene`: in front. `fire()` plays the arrival burst of the ambiance: a ~3 s salvo
 *   (minuit), a rush of bubbles and a sheen (champagne), a light chase and a gold star burst
 *   (veillee), a gust of flakes (flocons). The throttle is the caller's (`gateAt`).
 */
import {
  animates,
  between,
  createPool,
  createScheduler,
  jitterMs,
  pickOf,
  ringSparks,
  scaledCap,
  type FxAmbiance,
  type FxLevel,
  type Pool,
} from './particles'
import {
  BULB_COLOURS,
  CONFETTI_COLOURS,
  GOLD_SPARKS,
  NEW_YEAR_SPARKS,
  bokeh,
  bubble,
  bulb,
  confettiPiece,
  disc,
  flake,
  glow,
  ring,
  sheen,
  star4,
  streak,
  wash,
} from './sprites'

/** Live nodes each family may hold on the wall, at `full`. A phone takes `GUEST_SHARE` of them. */
export const AMBIENT_CAPS = {
  minuit: { stars: 56, sky: 46 },
  champagne: { bubbles: 24, glints: 10 },
  veillee: { lights: 30, bokeh: 10, dust: 16 },
  flocons: { snow: 36 },
} as const

/** The front layer's cap per ambiance, sized to hold exactly one burst of that ambiance. */
export const BURST_CAPS = { minuit: 111, champagne: 32, veillee: 70, flocons: 40 } as const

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

const at = (x: number, y: number, scale = 1, rotate = 0): string =>
  `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(2)}) rotate(${rotate.toFixed(0)}deg)`

const frame = (transform: string, opacity: number, offset?: number): Keyframe => ({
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

/* ------------------------------------------------------------------ scenes */

export interface FxScene {
  readonly pools: readonly Pool[]
  /** Plays the arrival burst; returns how many effects were drawn (0 when nothing could be). */
  readonly fire: (area?: FxArea) => number
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
}

export interface SceneOptions {
  readonly level: FxLevel
  /** The share of the wall's caps: 1 on the wall, `GUEST_SHARE` on a phone. */
  readonly share?: number
  readonly rnd?: () => number
}

const NO_FIRE = (): number => 0

const rise = (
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

const makeScene = (
  layer: HTMLElement,
  pools: Pool[],
  scheduler: ReturnType<typeof createScheduler>,
  extra: HTMLElement[],
  fire: (area?: FxArea) => number,
): FxScene => ({
  pools,
  fire,
  pause: () => {
    scheduler.pause()
    pools.forEach((pool) => pool.pause())
  },
  resume: () => {
    scheduler.resume()
    pools.forEach((pool) => pool.resume())
  },
  stop: () => {
    scheduler.stop()
    pools.forEach((pool) => pool.clear())
    extra.forEach((node) => node.remove())
    void layer
  },
})

/** The scene behind the photographs. Draws nothing at level `off`. */
export const createAmbientScene = (
  ambiance: FxAmbiance,
  layer: HTMLElement,
  { level, share = 1, rnd = Math.random }: SceneOptions,
): FxScene => {
  const stage = stageOf(layer, rnd)
  const scheduler = createScheduler()
  const pools: Pool[] = []
  const extra: HTMLElement[] = []
  const make = (cap: number): Pool => {
    const pool = createPool(layer, scaledCap(cap, level, share))
    pools.push(pool)
    return pool
  }
  const moving = animates(level)
  const scene = (): FxScene => makeScene(layer, pools, scheduler, extra, NO_FIRE)
  if (level === 'off') return scene()
  const { unit, height } = stage

  if (ambiance === 'minuit') {
    const stars = make(AMBIENT_CAPS.minuit.stars)
    const sky = make(AMBIENT_CAPS.minuit.sky)
    for (let i = 0; i < stars.cap; i += 1) {
      const cross = i % 9 === 0
      const size = (cross ? between(rnd, 9, 14) : between(rnd, 3, 7)) * unit
      const node = cross ? star4(size, 'var(--fx-ivory)') : disc(size, 'var(--fx-white)')
      node.style.left = `${(rnd() * 100).toFixed(1)}%`
      node.style.top = `${(rnd() * 78).toFixed(1)}%`
      if (moving) {
        const dur = between(rnd, 2600, 6000)
        stars.add(node, [{ opacity: 0.12 }, { opacity: 0.95 }, { opacity: 0.12 }], {
          duration: dur,
          delay: -rnd() * dur,
          iterations: Infinity,
          easing: 'ease-in-out',
        })
      } else {
        node.style.opacity = '0.6'
        stars.place(node)
      }
    }
    if (moving) {
      scheduler.every(
        () => jitterMs(7000, 13000, rnd),
        () => {
          const x = between(rnd, 0.35, 0.8) * stage.width
          const y = between(rnd, 0.04, 0.24) * height
          const node = streak(150 * unit, 2 * unit, 'var(--fx-ivory)')
          node.style.transform = 'rotate(24deg)'
          sky.add(
            node,
            [
              frame(`translate3d(${x}px, ${y}px, 0) rotate(24deg)`, 0),
              frame(
                `translate3d(${x - 40 * unit}px, ${y + 18 * unit}px, 0) rotate(24deg)`,
                1,
                0.12,
              ),
              frame(`translate3d(${x - 330 * unit}px, ${y + 150 * unit}px, 0) rotate(24deg)`, 0),
            ],
            { duration: 1500, easing: 'ease-in' },
          )
        },
      )
      scheduler.every(
        () => jitterMs(8000, 14000, rnd),
        () => {
          firework(sky, stage, {
            x: between(rnd, 0.1, 0.9) * stage.width,
            y: between(rnd, 0.1, 0.45) * height,
            back: true,
            colours: GOLD_SPARKS,
          })
        },
      )
    }
  } else if (ambiance === 'champagne') {
    const bubbles = make(AMBIENT_CAPS.champagne.bubbles)
    const glints = make(AMBIENT_CAPS.champagne.glints)
    for (let i = 0; i < bubbles.cap; i += 1) {
      const size = between(rnd, 8, 30) * unit
      const node = bubble(size)
      const x = rnd() * stage.width
      if (moving) {
        rise(
          bubbles,
          stage,
          node,
          x,
          size,
          between(rnd, 16000, 30000),
          0.9,
          between(rnd, 8, 24) * unit,
        )
      } else {
        node.style.transform = at(x, rnd() * height)
        node.style.opacity = '0.55'
        bubbles.place(node)
      }
    }
    if (moving) {
      scheduler.every(
        () => jitterMs(1500, 3000, rnd),
        () => {
          glint(
            glints,
            stage,
            between(rnd, 0.1, 0.9) * stage.width,
            between(rnd, 0.1, 0.8) * height,
          )
        },
      )
    }
  } else if (ambiance === 'veillee') {
    const lights = make(AMBIENT_CAPS.veillee.lights)
    const bokehs = make(AMBIENT_CAPS.veillee.bokeh)
    const dust = make(AMBIENT_CAPS.veillee.dust)
    const svgNs = 'http://www.w3.org/2000/svg'
    const wire = document.createElementNS(svgNs, 'svg')
    wire.setAttribute('viewBox', '0 0 1280 120')
    wire.setAttribute('preserveAspectRatio', 'none')
    wire.style.position = 'absolute'
    wire.style.left = '0'
    wire.style.top = '0'
    wire.style.width = '100%'
    wire.style.height = `${(120 * unit).toFixed(0)}px`
    wire.style.pointerEvents = 'none'
    for (let s = 0; s < 5; s += 1) {
      const path = document.createElementNS(svgNs, 'path')
      const x0 = s * 256
      path.setAttribute('d', `M${x0} 34 Q${x0 + 128} 86 ${x0 + 256} 34`)
      path.setAttribute('fill', 'none')
      path.setAttribute('stroke-width', '2.2')
      path.setAttribute('stroke-linecap', 'round')
      path.style.stroke = 'var(--fx-wire)'
      wire.appendChild(path)
    }
    layer.appendChild(wire)
    extra.push(wire as unknown as HTMLElement)
    const every = Math.max(1, Math.ceil(AMBIENT_CAPS.veillee.lights / Math.max(1, lights.cap)))
    lightString(stage).forEach((point, i) => {
      if (i % every !== 0) return
      const node = bulb(13 * unit, BULB_COLOURS[(i * 2) % BULB_COLOURS.length] ?? 'var(--fx-gold)')
      if (moving) {
        lights.add(
          node,
          [
            frame(at(point.x, point.y + 8 * unit, 0.9), 0.55),
            frame(at(point.x, point.y + 8 * unit, 1.25), 1),
            frame(at(point.x, point.y + 8 * unit, 0.9), 0.55),
          ],
          { duration: 5000, delay: -i * 240, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.transform = at(point.x, point.y + 8 * unit)
        node.style.opacity = '0.85'
        lights.place(node)
      }
    })
    const hues = ['var(--fx-gold)', 'var(--fx-amber)', 'var(--fx-ember)', 'var(--fx-gold)'] as const
    for (let i = 0; i < bokehs.cap; i += 1) {
      const size = between(rnd, 70, 210) * unit
      const node = bokeh(size, pickOf(rnd, hues))
      const x = between(rnd, 0.03, 0.97) * stage.width
      const opacity = between(rnd, 0.22, 0.5)
      if (moving)
        rise(
          bokehs,
          stage,
          node,
          x,
          size,
          between(rnd, 30000, 56000),
          opacity,
          between(rnd, -60, 60) * unit,
        )
      else {
        node.style.transform = at(x, between(rnd, 0.1, 0.9) * height)
        node.style.opacity = opacity.toFixed(2)
        bokehs.place(node)
      }
    }
    if (moving) {
      for (let i = 0; i < dust.cap; i += 1) {
        const size = between(rnd, 5, 10) * unit
        rise(
          dust,
          stage,
          disc(size, 'var(--fx-gold)'),
          between(rnd, 0.02, 0.98) * stage.width,
          size,
          between(rnd, 14000, 26000),
          0.9,
          between(rnd, -80, 80) * unit,
        )
      }
    }
  } else {
    const snow = make(AMBIENT_CAPS.flocons.snow)
    const depths = [
      { share: 0.45, size: [3, 5], dur: [22000, 34000], opacity: 0.7, sway: 20 },
      { share: 0.33, size: [6, 10], dur: [12000, 18000], opacity: 0.85, sway: 34 },
      { share: 0.22, size: [14, 22], dur: [7000, 11000], opacity: 0.95, sway: 50 },
    ] as const
    depths.forEach((depth, index) => {
      const count = Math.ceil(snow.cap * depth.share)
      for (let i = 0; i < count && snow.room > 0; i += 1) {
        const size = between(rnd, depth.size[0], depth.size[1]) * unit
        const node = flake(size)
        const x = rnd() * stage.width
        if (moving) {
          const dur = between(rnd, depth.dur[0], depth.dur[1])
          const sway = depth.sway * unit
          snow.add(
            node,
            [
              frame(at(x, -size), depth.opacity),
              frame(at(x + sway, height * 0.25), depth.opacity, 0.25),
              frame(at(x - sway, height * 0.5), depth.opacity, 0.5),
              frame(at(x + sway, height * 0.75), depth.opacity, 0.75),
              frame(at(x, height + size), depth.opacity),
            ],
            { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'linear' },
          )
        } else if (index < 2) {
          node.style.transform = at(x, rnd() * height)
          node.style.opacity = depth.opacity.toFixed(2)
          snow.place(node)
        }
      }
    })
  }
  return scene()
}

/** The scene in front, fired by an arrival. Draws nothing unless the level lets particles move. */
export const createBurstScene = (
  ambiance: FxAmbiance,
  layer: HTMLElement,
  { level, share = 1, rnd = Math.random }: SceneOptions,
): FxScene => {
  const stage = stageOf(layer, rnd)
  const scheduler = createScheduler()
  const front = createPool(
    layer,
    animates(level) ? scaledCap(BURST_CAPS[ambiance], level, share) : 0,
  )
  const fire = (area: FxArea = PHOTO_AREA): number => {
    if (!animates(level) || scheduler.isPaused) return 0
    const { width, height } = stage
    const spot = (): { x: number; y: number } => ({
      x: between(rnd, area.x0, area.x1) * width,
      y: between(rnd, area.y0, area.y1) * height,
    })
    if (ambiance === 'minuit') {
      // The glows (full-layer wash, sheen band, light halos) are the paint-heavy sprites: the `still` rung drops them.
      const glows = level === 'full'
      let drawn = glows ? edgeFlash(front, 'var(--fx-gold)') : 0
      ;[0, 450, 900, 1500, 2200].forEach((delayMs) => {
        const { x, y } = spot()
        drawn +=
          firework(front, stage, { x, y, delayMs, durationMs: 2600, colours: NEW_YEAR_SPARKS }) > 0
            ? 1
            : 0
      })
      return drawn
    }
    if (ambiance === 'champagne') {
      return (
        bubbleRush(front, stage, 22, area.x0 - 0.1, area.x1 + 0.1) +
        (level === 'full' ? sheenSweep(front, stage, 'var(--fx-ivory)', 200) : 0) +
        Array.from({ length: 6 }, (_unused, i) => {
          const { x, y } = spot()
          return glint(front, stage, x, y, 400 + i * 220)
        }).reduce((a, b) => a + b, 0)
      )
    }
    if (ambiance === 'veillee') {
      const centre = { x: ((area.x0 + area.x1) / 2) * width, y: ((area.y0 + area.y1) / 2) * height }
      let drawn = level === 'full' ? lightChase(front, stage) : 0
      if (
        front.add(
          ring(300 * stage.unit, 'var(--fx-gold)'),
          [frame(at(centre.x, centre.y, 0.15), 0.9), frame(at(centre.x, centre.y, 2.9), 0)],
          { duration: 1500, easing: 'cubic-bezier(.2,.7,.3,1)' },
        ) !== null
      )
        drawn += 1
      if (
        front.add(
          star4(130 * stage.unit, 'var(--fx-gold)'),
          [
            frame(at(centre.x, centre.y, 0, -140), 0),
            frame(at(centre.x, centre.y, 1.35, 12), 1, 0.16),
            frame(at(centre.x, centre.y, 1, 0), 1, 0.5),
            frame(at(centre.x, centre.y, 0.5, 40), 0),
          ],
          { duration: 3000, easing: 'ease-in-out' },
        ) !== null
      )
        drawn += 1
      drawn += sparkBurst(front, stage, centre.x, centre.y, 30, { colours: GOLD_SPARKS })
      for (let i = 0; i < 6; i += 1) {
        const { x, y } = spot()
        drawn += glint(front, stage, x, y, 200 + i * 150)
      }
      return drawn
    }
    return gust(front, stage, 36, level === 'full')
  }
  return makeScene(layer, [front], scheduler, [], fire)
}

/** The sheen and gust colours, exported so a moment can build its own. */
export { CONFETTI_COLOURS, GOLD_SPARKS, NEW_YEAR_SPARKS, BULB_COLOURS } from './sprites'
