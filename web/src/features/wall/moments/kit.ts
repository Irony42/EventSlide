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
import {
  between,
  createPool,
  pickOf,
  scaledCap,
  type FxLevel,
  type Pool,
} from '../../../lib/particles/particles'
import { at, frame, stageOf, type Stage } from '../../../lib/particles/effects'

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

/** The 1280 px wide mock-up scale of the stage, and its size. */
export interface Ground extends Stage {
  readonly pool: Pool
}

export const groundOf = (stage: MomentStage, ceiling: number): Ground => {
  const base = stageOf(stage.layer, stage.rnd)
  return { ...base, pool: createPool(stage.layer, scaledCap(ceiling, stage.level)) }
}

export interface Timeline {
  /** Runs `step` when the moment reaches `ms`; at once, wound forward, when it is already past. */
  readonly at: (ms: number, step: () => void) => void
  readonly stop: () => void
}

/** The animations running under `root`, or none where the browser (jsdom) cannot list them. */
const runningUnder = (root: HTMLElement): Animation[] =>
  typeof root.getAnimations === 'function' ? root.getAnimations({ subtree: true }) : []

export const createTimeline = (stage: MomentStage, offsetMs: number): Timeline => {
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let stopped = false
  return {
    at: (ms, step) => {
      if (stopped) return
      if (ms > offsetMs) {
        const timer = setTimeout(() => {
          timers.delete(timer)
          if (!stopped) step()
        }, ms - offsetMs)
        timers.add(timer)
        return
      }
      const known = new Set(runningUnder(stage.root))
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
  },
})

const NB = String.fromCharCode(160)

/** Writes `text` letter by letter into `box`; each letter pops in `step` ms after the one before. */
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
    box.appendChild(span)
    if (typeof span.animate !== 'function') return
    span.animate(
      flicker
        ? [
            { opacity: 0, transform: 'translateY(40px) scale(.6)' },
            { opacity: 1, transform: 'none', offset: 0.4 },
            { opacity: 0.45, transform: 'none', offset: 0.55 },
            { opacity: 1, transform: 'none', offset: 0.7 },
            { opacity: 0.7, transform: 'none', offset: 0.82 },
            { opacity: 1, transform: 'none' },
          ]
        : [
            { opacity: 0, transform: 'translateY(70px) scale(.5) rotate(-10deg)' },
            {
              opacity: 1,
              transform: 'translateY(-12px) scale(1.1) rotate(3deg)',
              offset: 0.6,
            },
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
