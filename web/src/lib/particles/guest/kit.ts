/**
 * The little geometry the nine phone scenes share (guest/<key>.ts). Same engine as the wall
 * (`Pool`, `effects`, `sprites`), tuned for a 390 px wide screen: the stage's `unit` is 1, so a
 * size written here is a size in CSS pixels.
 *
 * Every helper takes the pool of one declared family: a pool that is full draws less, never more.
 */
import { between, pickOf, type Pool } from '../particles'
import { at, frame, type Stage } from '../effects'
import { star4 } from '../sprites'

/** The root font size in pixels (`1rem`): 16 unless the guest's browser or the page raised it. */
export const rootRem = (): number => {
  if (typeof document === 'undefined') return 16
  const size = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  return Number.isFinite(size) && size > 0 ? size : 16
}

/** The root font size each phone stage was measured with (`phoneStage`), read by the margins. */
const remOfStage = new WeakMap<object, number>()

/** The phone's stage: what the layer measures, else a common handset (390 x 844), one unit per pixel. */
export const phoneStage = (layer: HTMLElement, rnd: () => number): Stage => {
  const stage: Stage = {
    width: layer.clientWidth > 0 ? layer.clientWidth : 390,
    height: layer.clientHeight > 0 ? layer.clientHeight : 844,
    unit: 1,
    rnd,
  }
  remOfStage.set(stage, rootRem())
  return stage
}

/* ------------------------------------------------------------------ the margins
   The decor sits behind a page whose column is transparent: a small bright mark (a grain of pollen, a
   firefly, a twinkle, a petal) that crosses the column ends up on a word, a field, a button or a
   divider, and reads as a stray bullet (art review 12/12: a pollen disc right after « Soirée champs »).
   So a mark keeps to the margins, the places no page of the guest's draws in: the two side margins
   outside the column, the band at the very top where the garlands hang, and the fringe at the foot
   (grass, sea, embers). Only the broad soft washes (veils, glows, mist, beams, a ray) pass behind the
   column, and they are faint there. The margins hold when the page scrolls, since they are the
   screen's and not the page's (the band at the top excepted: a long page slides under it). */

/**
 * The guest pages' column (`AppShell.module.css` `.guest`): `--container-guest` (30rem) at most, in
 * rem. In pixels it follows the root font size, so a guest who raised their text size gets a wider
 * column and narrower margins: `laneWidth` measures it, never a constant 480 px.
 */
export const GUEST_COLUMN_REM = 30
/** The column's own inline padding (`--space-4`, 1rem): nothing of the page is drawn in it. */
export const GUEST_PADDING_REM = 1
/** The band at the top of the screen above every page's first line, where the garlands hang. */
export const TOP_FRINGE = 44
/** The fringe at the foot, under every page's last line (the footer links end above it). */
export const FOOT_FRINGE = 30
/** A node wider or taller than this is a wash (a veil, a glow, a beam), not a mark. */
export const MARK_MAX = 48

/**
 * How wide each side margin is on this stage: the padding, plus what a wide screen leaves of the
 * column, at the root font size the stage was measured with (`phoneStage`; else read now).
 */
export const laneWidth = (stage: Pick<Stage, 'width'>): number => {
  const rem = remOfStage.get(stage) ?? rootRem()
  return GUEST_PADDING_REM * rem + Math.max(0, (stage.width - GUEST_COLUMN_REM * rem) / 2)
}

export interface Box {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

export type Margin = 'left' | 'right' | 'top' | 'foot'

/** The margins a box lies wholly in (none: it crosses the column). */
export const marginsOf = (stage: Pick<Stage, 'width' | 'height'>, box: Box): Margin[] => {
  const lane = laneWidth(stage)
  const out: Margin[] = []
  if (box.right <= lane) out.push('left')
  if (box.left >= stage.width - lane) out.push('right')
  if (box.bottom <= TOP_FRINGE) out.push('top')
  if (box.top >= stage.height - FOOT_FRINGE) out.push('foot')
  return out
}

/**
 * The centre x of a mark in a side margin (`side` 0 left, 1 right), `reach` being how far it spreads
 * from its centre (half its size, plus its sway): clear of the column inside, at most half cut by the
 * screen's edge outside.
 */
export const laneX = (stage: Stage, reach: number, side: number): number => {
  const lane = laneWidth(stage)
  const inner = lane - reach
  const x = between(stage.rnd, Math.min(inner, Math.max(0, reach * 0.15)), inner)
  return side % 2 === 0 ? x : stage.width - x
}

/** Where a still decor rests when nothing moves. */
export interface Rest {
  readonly x: number
  readonly y: number
  readonly opacity: number
  readonly scale?: number
  readonly rotate?: number
}

export interface Loop {
  readonly frames: Keyframe[]
  readonly duration: number
  /** Negative to start mid-way, so the layer is alive from the first frame. */
  readonly delay?: number
  readonly easing?: string
}

/**
 * One piece of the ambient decor: it loops while the scene may move, and rests at `rest` when it
 * may not (reduced motion). Both count against the pool's cap. Returns whether it was drawn.
 */
export const hang = (
  pool: Pool,
  node: HTMLElement,
  moving: boolean,
  rest: Rest,
  loop: Loop,
): boolean => {
  if (!moving) {
    node.style.transform = at(rest.x, rest.y, rest.scale ?? 1, rest.rotate ?? 0)
    node.style.opacity = String(rest.opacity)
    return pool.place(node)
  }
  return (
    pool.add(node, loop.frames, {
      duration: loop.duration,
      delay: loop.delay ?? 0,
      iterations: Infinity,
      easing: loop.easing ?? 'ease-in-out',
    }) !== null
  )
}

/** A four-point star that blooms and fades now and then (twinkle). */
export const twinkleLoop = (x: number, y: number, peak: number, durationS: number): Loop => ({
  frames: [
    frame(at(x, y, 0.2, 0), 0, 0),
    frame(at(x, y, 0.2, 0), 0, 0.55),
    frame(at(x, y, 1, 30), peak, 0.7),
    frame(at(x, y, 0.3, 70), 0, 0.85),
    frame(at(x, y, 0.2, 0), 0, 1),
  ],
  duration: durationS * 1000,
})

/** A light that climbs the screen, dimming and brightening on the way (dust, pollen, embers). */
export const riseLoop = (
  stage: Stage,
  x: number,
  size: number,
  sway: number,
  peak: number,
  durationS: number,
  fromY = stage.height + size,
): Loop => ({
  frames: [
    frame(at(x, fromY), 0, 0),
    frame(at(x + sway * 0.5, fromY - (fromY + size) * 0.35), peak, 0.12),
    frame(at(x + sway, fromY - (fromY + size) * 0.6), peak * 0.35, 0.35),
    frame(at(x + sway * 0.4, fromY - (fromY + size) * 0.8), peak, 0.58),
    frame(at(x - sway * 0.6, -size), 0, 1),
  ],
  duration: durationS * 1000,
  easing: 'linear',
})

/** Something falling the height of the screen with a sway and a turn (petals). */
export const fallLoop = (
  stage: Stage,
  x: number,
  sway: number,
  turns: number,
  peak: number,
  durationS: number,
): Loop => {
  const frames: Keyframe[] = []
  const steps = 6
  const phase = between(stage.rnd, 0, 6.28)
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps
    frames.push(
      frame(
        at(
          x + Math.sin(phase + t * 6.28 * 1.6) * sway,
          -30 + (stage.height + 60) * t,
          1,
          turns * t,
        ),
        s === 0 || s === steps ? 0 : peak,
        t,
      ),
    )
  }
  return { frames, duration: durationS * 1000, easing: 'linear' }
}

/** A slow wander round a point, out and back (fireflies, bokeh). */
export const wanderLoop = (
  x: number,
  y: number,
  dx: number,
  dy: number,
  peak: number,
  durationS: number,
): Loop => ({
  frames: [
    frame(at(x, y, 0.8), peak * 0.15, 0),
    frame(at(x + dx * 0.5, y + dy * 0.4, 1.2), peak, 0.25),
    frame(at(x + dx, y + dy, 0.9), peak * 0.2, 0.5),
    frame(at(x + dx * 0.4, y + dy * 1.2, 1.15), peak * 0.9, 0.75),
    frame(at(x, y, 0.8), peak * 0.15, 1),
  ],
  duration: durationS * 1000,
})

/** A ring of star glints round a point (the crown of a send). Returns how many were drawn. */
export const starRing = (
  front: Pool,
  stage: Stage,
  cx: number,
  cy: number,
  count: number,
  radius: number,
  colours: readonly string[],
): number => {
  const { rnd } = stage
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2
    const x = cx + Math.cos(a) * radius
    const y = cy + Math.sin(a) * radius * 0.7
    const out = (k: number): [number, number] => [x + Math.cos(a) * k, y + Math.sin(a) * k * 0.7]
    const [mx, my] = out(24)
    const [ex, ey] = out(60)
    if (
      front.add(
        star4(between(rnd, 14, 26), pickOf(rnd, colours)),
        [frame(at(x, y, 0, 0), 0), frame(at(mx, my, 1.1, 40), 1, 0.4), frame(at(ex, ey, 0, 90), 0)],
        { duration: 1200, delay: i * 40 },
      ) !== null
    )
      added += 1
  }
  return added
}

/** Things dropped from above along both edges (petals, confetti), with a sway and a turn. */
export const edgeShower = (
  front: Pool,
  stage: Stage,
  count: number,
  make: (index: number) => HTMLElement,
  options: {
    readonly durationMs: readonly [number, number]
    readonly sway: readonly [number, number]
    readonly turns: readonly [number, number]
    readonly delayMs: number
    readonly opacity?: number
  },
): number => {
  const { rnd, width, height } = stage
  const columns: readonly (readonly [number, number])[] = [
    [8, 70],
    [width - 70, width - 8],
  ]
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const col = columns[i % 2] ?? columns[0]!
    const x0 = between(rnd, col[0], col[1])
    const sway = between(rnd, options.sway[0], options.sway[1])
    const phase = between(rnd, 0, 6.28)
    const turn = between(rnd, options.turns[0], options.turns[1]) * (rnd() < 0.5 ? -1 : 1)
    const peak = options.opacity ?? 0.96
    const frames: Keyframe[] = []
    for (let s = 0; s <= 6; s += 1) {
      const t = s / 6
      frames.push(
        frame(
          at(x0 + Math.sin(phase + t * 9) * sway, -30 + (height + 50) * t, 1, turn * t),
          s === 0 || s === 6 ? 0 : peak,
          t,
        ),
      )
    }
    if (
      front.add(make(i), frames, {
        duration: between(rnd, options.durationMs[0], options.durationMs[1]),
        delay: between(rnd, 0, options.delayMs),
        easing: 'linear',
      }) !== null
    )
      added += 1
  }
  return added
}

/** How many of `n` a burst draws: all at `full`, half at `half` (the pool would refuse the rest anyway). */
export const share = (n: number, level: string): number =>
  level === 'full' ? n : Math.max(1, Math.ceil(n / 2))
