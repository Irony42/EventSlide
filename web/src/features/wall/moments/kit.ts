/**
 * What the seven moment scripts share: the stage a script draws on, a timeline that can start in the
 * middle (a screen opened mid-moment joins it where it is), the letters that pop in, and the little
 * geometry of a pooled node.
 *
 * A script (`<key>.ts`) is a function `(stage, offsetMs) => MomentRun`. It lays its whole timeline out with
 * `timeline.at(ms, ...)`: a step whose time has already passed runs at once and whatever it started is
 * wound forward by the time it missed. Every motion is `transform` or `opacity`, through the Web
 * Animations API (the particle `Pool` for the swarm, `animate` for the words), so a stylesheet carries no
 * keyframe and no duration. Colours are the `--fx-*` tokens, never a raw value.
 */
import { between, pickOf, scaledCap, type FxLevel } from '../../../lib/particles/particles'
import {
  at,
  frame,
  KeepClearPool,
  stageOf,
  type Rect,
  type Stage,
} from '../../../lib/particles/effects'

/** The sentences a script writes on its stage, already in the room's language. */
export interface MomentWords {
  readonly title: string
  readonly sub: string
  /** The small line above the clock (Halloween's date) or above the letter (Saint-Valentin's « pour vous deux »). */
  readonly caption: string
}

export interface MomentStage {
  /** The moment's own element: the timeline reads its running animations to wind a late step forward. */
  readonly root: HTMLElement
  /** The particle layer, the size of the wall. */
  readonly layer: HTMLElement
  /** Where a script builds its props (curtains, rings, envelope, sun, clock). */
  readonly extra: HTMLElement
  /** The big words, and the line under them. A script fills them. */
  readonly big: HTMLElement
  readonly sub: HTMLElement
  readonly words: MomentWords
  /** `full` or `half` here: the still levels never reach a script. */
  readonly level: FxLevel
  readonly rnd: () => number
}

export interface MomentRun {
  readonly stop: () => void
  /** The most particles the script held at once, and the cap it was given. */
  readonly peak: () => number
  readonly cap: number
}

export type MomentScript = (stage: MomentStage, offsetMs: number) => MomentRun

export interface Timeline {
  /** Runs `step` when the moment reaches `ms`; at once, wound forward, when it is already past. */
  readonly at: (ms: number, step: () => void) => void
  /** The time of the moment the step being run is due at (0 before the first). */
  readonly now: () => number
  readonly stop: () => void
}

/**
 * Something on the stage the particles keep clear of, while the moment is between `fromMs` (0 by
 * default) and `untilMs` (its end by default): an element, measured where it is laid out (`text` is
 * written into it for the measure while it is still empty, so the words' room is kept before the first
 * letter is typed), or a box of the stage.
 */
export type ClearSource = {
  readonly fromMs?: number
  readonly untilMs?: number
} & ({ readonly element: HTMLElement; readonly text?: string } | { readonly rect: Rect })

/** The 1280 px wide mock-up scale of the stage, and its size. */
export interface Ground extends Stage {
  /** Draws nothing over what `keepClear` names (`KeepClearPool`). */
  readonly pool: KeepClearPool
  readonly keepClear: (source: ClearSource) => void
}

/** The margin kept around a measured element: a little of the stage, and a share of its type. */
const MARGIN_UNITS = 14
const MARGIN_EM = 0.14

/** Where `source` is now, in pixels of the layer, with its margin; null when it is not laid out. */
const boxOf = (source: ClearSource, layer: HTMLElement, unit: number): Rect | null => {
  if ('rect' in source) return source.rect
  const { element, text } = source
  const empty = element.childNodes.length === 0 && text !== undefined && text !== ''
  if (empty) element.textContent = text
  const box = element.getBoundingClientRect()
  if (empty) element.replaceChildren()
  if (box.width <= 0 || box.height <= 0) return null
  const origin = layer.getBoundingClientRect()
  const em = Number.parseFloat(getComputedStyle(element).fontSize) || 0
  const margin = MARGIN_UNITS * unit + MARGIN_EM * em
  return {
    x0: box.left - origin.left - margin,
    y0: box.top - origin.top - margin,
    x1: box.right - origin.left + margin,
    y1: box.bottom - origin.top + margin,
  }
}

/**
 * The stage of a script and its pool. Its particles keep clear of the words (`big` and `sub`, unless
 * `words` is false: a script whose words are not there says what to keep clear itself), measured again at
 * each step of the timeline so a face that loads late moves the room with it.
 */
export const groundOf = (
  stage: MomentStage,
  ceiling: number,
  timeline: Timeline,
  options: {
    readonly words?: boolean
    readonly wordsUntilMs?: number
    /** How far a particle must have gone to fade out before the words rather than move aside (`clearPath`). */
    readonly fadeAfter?: number
  } = {},
): Ground => {
  const base = stageOf(stage.layer, stage.rnd)
  const sources: ClearSource[] = []
  let measuredAt = Number.NaN
  let boxes: Rect[] = []
  const keepOut = (): readonly Rect[] => {
    const now = timeline.now()
    if (now === measuredAt) return boxes
    measuredAt = now
    boxes = sources
      .filter((source) => (source.fromMs ?? 0) <= now && now < (source.untilMs ?? Infinity))
      .map((source) => boxOf(source, stage.layer, base.unit))
      .filter((box): box is Rect => box !== null)
    return boxes
  }
  const keepClear = (source: ClearSource): void => {
    sources.push(source)
    measuredAt = Number.NaN
  }
  if (options.words !== false) {
    const until = options.wordsUntilMs === undefined ? {} : { untilMs: options.wordsUntilMs }
    keepClear({ element: stage.big, text: stage.words.title, ...until })
    keepClear({ element: stage.sub, text: stage.words.sub, ...until })
  }
  const ground = { ...base, keepOut }
  return {
    ...ground,
    keepClear,
    pool: new KeepClearPool(
      stage.layer,
      scaledCap(ceiling, stage.level),
      ground,
      options.fadeAfter,
    ),
  }
}

/** The animations running under `root`, or none where the browser (jsdom) cannot list them. */
const runningUnder = (root: HTMLElement): Animation[] =>
  typeof root.getAnimations === 'function' ? root.getAnimations({ subtree: true }) : []

export const createTimeline = (stage: MomentStage, offsetMs: number): Timeline => {
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let stopped = false
  let current = 0
  return {
    now: () => current,
    at: (ms, step) => {
      if (stopped) return
      if (ms > offsetMs) {
        const timer = setTimeout(() => {
          timers.delete(timer)
          if (stopped) return
          current = ms
          step()
        }, ms - offsetMs)
        timers.add(timer)
        return
      }
      const known = new Set(runningUnder(stage.root))
      current = ms
      step()
      const missed = offsetMs - ms
      if (missed <= 0) return
      for (const animation of runningUnder(stage.root)) {
        if (!known.has(animation))
          animation.currentTime = Number(animation.currentTime ?? 0) + missed
      }
    },
    stop: () => {
      stopped = true
      timers.forEach((timer) => clearTimeout(timer))
      timers.clear()
    },
  }
}

/**
 * A script's run. Stopping it leaves the stage as it found it, empty: the props, the words and the particles
 * go with their animations. A run is stopped mid-moment when the budget changes rung or the tab is hidden,
 * and the next one starts again at the right second on the same layers: props left behind would sit there
 * frozen, under a second set.
 */
export const runOf = (
  timeline: Timeline,
  ground: Ground | null,
  stage: MomentStage,
): MomentRun => ({
  cap: ground?.pool.cap ?? 0,
  peak: () => ground?.pool.peak ?? 0,
  stop: () => {
    timeline.stop()
    ground?.pool.clear()
    stage.root.getAnimations?.({ subtree: true }).forEach((animation) => animation.cancel())
    for (const layer of [stage.extra, stage.big, stage.sub]) layer.replaceChildren()
  },
})

const NB = String.fromCharCode(160)

/** The most a letter is moved while it pops in, in pixels: it appears where it stands. */
export const LETTER_DRIFT = 0

/**
 * Writes `text` letter by letter into `box`; each letter pops in `step` ms after the one before, in its
 * own place: it grows from its foot and fades in on the line, never travels to it. Letters once rose 70 px
 * from below, tilted: mid-typing, one sat under the line and a faint one floated apart from the word
 * (art review of 12/12, Cabaret). No keyframe moves a letter more than `LETTER_DRIFT` px.
 */
export const letters = (
  box: HTMLElement,
  text: string,
  options: { readonly step?: number; readonly flicker?: boolean } = {},
): void => {
  const { step = 70, flicker = false } = options
  box.replaceChildren()
  ;[...text].forEach((character, index) => {
    const span = document.createElement('span')
    span.textContent = character === ' ' ? NB : character
    span.style.display = 'inline-block'
    span.style.transformOrigin = '50% 78%'
    box.appendChild(span)
    if (typeof span.animate !== 'function') return
    span.animate(
      flicker
        ? [
            { opacity: 0, transform: 'scale(.82)' },
            { opacity: 1, transform: 'none', offset: 0.4 },
            { opacity: 0.45, transform: 'none', offset: 0.55 },
            { opacity: 1, transform: 'none', offset: 0.7 },
            { opacity: 0.7, transform: 'none', offset: 0.82 },
            { opacity: 1, transform: 'none' },
          ]
        : [
            { opacity: 0, transform: 'scale(.6)' },
            { opacity: 1, transform: 'scale(1.08)', offset: 0.6 },
            { opacity: 1, transform: 'none' },
          ],
      {
        duration: flicker ? 1100 : 800,
        delay: index * step,
        easing: 'cubic-bezier(.2,.8,.3,1)',
        fill: 'backwards',
      },
    )
  })
}

/** The line under the words rises into place. */
export const subIn = (sub: HTMLElement, text: string): void => {
  sub.textContent = text
  sub.animate?.(
    [
      { opacity: 0, transform: 'translateY(14px)' },
      { opacity: 1, transform: 'none' },
    ],
    {
      duration: 800,
      fill: 'backwards',
    },
  )
}

/** The words leave: fast, once, and stay gone. */
export const wordsOut = (stage: MomentStage, ms = 800): void => {
  for (const node of [stage.big, stage.sub]) {
    node.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: 'forwards' })
  }
}

/** A prop of the stage, positioned by the script: a plain `div` styled through the CSSOM. */
export const prop = (parent: HTMLElement, style: Partial<CSSStyleDeclaration>): HTMLElement => {
  const node = document.createElement('div')
  Object.assign(node.style, { position: 'absolute', pointerEvents: 'none' }, style)
  parent.appendChild(node)
  return node
}

/** Where a node lands, as a keyframe at a fraction of its animation. */
export const key = (
  x: number,
  y: number,
  scale: number,
  rotate: number,
  opacity: number,
  offset?: number,
): Keyframe => frame(at(x, y, scale, rotate), opacity, offset)

export { between, pickOf }
