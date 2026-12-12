import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { seeded } from '../../../lib/particles/particles'
import { MOMENTS, type ScriptMomentKind } from '../../../lib/wallMoments'
import { SCRIPTS } from '.'
import type { MomentStage } from './kit'
import { RIDEAU_WORDS_GONE_MS } from './rideau'
import { VALENTINE_WORDS_MS } from './valentine'

/**
 * Art review of 12/12: no particle of a moment (petal, heart, ember, confetti, spark, bat) is ever seen
 * on its words. Seen before the rule: Noces petals on the « V » and next to the « ! », Billet doux hearts on
 * the letter, Bivouac embers on its line, the Tournée's confetti on its line.
 *
 * Each script plays its whole window on a stage of a given size, with seeded randomness, its words laid
 * out where the wall lays them (a wide title in the middle, a narrower line under it); every node its pool
 * draws is read back as the polyline of its keyframes, with its own arithmetic, and must never be seen
 * over the words. Light (a glow or a beam wider than `LIGHT` mock-up pixels) is not a particle.
 */
const NOW = 1_800_000_000_000
const LIGHT = 100
const VIEWPORTS = [
  [1920, 1080],
  [1280, 720],
  [1024, 768],
  [3840, 2160],
] as const
const SEEDS = [1, 2, 3, 4] as const
const KINDS = Object.keys(SCRIPTS) as ScriptMomentKind[]

interface Box {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

interface Drawn {
  readonly node: HTMLElement
  readonly keyframes: Keyframe[]
  readonly endMs: number
  readonly atMs: number
}

const titleOf = (w: number, h: number): Box => ({
  x0: w * 0.13,
  y0: h * 0.38,
  x1: w * 0.87,
  y1: h * 0.54,
})
const subOf = (w: number, h: number): Box => ({
  x0: w * 0.33,
  y0: h * 0.57,
  x1: w * 0.67,
  y1: h * 0.62,
})

const rectOf = (box: Box): DOMRect =>
  ({
    left: box.x0,
    top: box.y0,
    right: box.x1,
    bottom: box.y1,
    x: box.x0,
    y: box.y0,
    width: box.x1 - box.x0,
    height: box.y1 - box.y0,
    toJSON: () => ({}),
  }) as DOMRect

const ZERO: Box = { x0: 0, y0: 0, x1: 0, y1: 0 }

/** The stage `WallMoment` builds: a veil, the props, the particle layer, and the words. */
const stageFor = (kind: ScriptMomentKind, width: number, height: number, seed: number) => {
  const root = document.createElement('section')
  const veil = document.createElement('div')
  const extra = document.createElement('div')
  const layer = document.createElement('div')
  const body = document.createElement('div')
  const big = document.createElement('h2')
  const sub = document.createElement('p')
  body.append(big, sub)
  root.append(veil, extra, layer, body)
  document.body.append(root)
  Object.defineProperty(layer, 'clientWidth', { value: width })
  Object.defineProperty(layer, 'clientHeight', { value: height })
  const boxes = new Map<Element, Box>([
    [root, { x0: 0, y0: 0, x1: width, y1: height }],
    [layer, { x0: 0, y0: 0, x1: width, y1: height }],
    [big, titleOf(width, height)],
    [sub, subOf(width, height)],
  ])
  const copy = fr.wall.moments
  const stage: MomentStage = {
    root,
    layer,
    extra,
    big,
    sub,
    words: {
      title: copy.title[kind],
      sub: copy.sub[kind],
      caption:
        kind === 'halloween'
          ? copy.caption.halloween
          : kind === 'valentine'
            ? copy.caption.valentine
            : '',
    },
    level: 'full',
    rnd: seeded(seed),
  }
  return { stage, boxes, layer, root }
}

const pixels = (value: string): number => Number.parseFloat(value) || 0

/**
 * Where the Saint-Valentin's words are, read off the stage the script built, not off the room the script
 * keeps clear (`valentineRoom`, which the test would then only be comparing with itself): the card that
 * carries them, as its inline style places it in its envelope, over the whole of its rise out of it.
 */
const letterOf = (extra: HTMLElement, rises: ReadonlyMap<Element, number>): Box => {
  const card = extra.querySelector('small')?.parentElement
  const envelope = card?.parentElement
  expect(card, 'the card that carries the words').toBeInstanceOf(HTMLElement)
  expect(envelope, 'its envelope').toBeInstanceOf(HTMLElement)
  const e = (envelope as HTMLElement).style
  const c = (card as HTMLElement).style
  const left = pixels(e.left)
  const top = pixels(e.top) + pixels(c.top)
  const rise = rises.get(card as HTMLElement) ?? 0
  expect(rise, 'the card rises out of its envelope').toBeGreaterThan(0)
  return {
    x0: left + pixels(c.left),
    x1: left + pixels(e.width) - pixels(c.right),
    y0: top - rise,
    y1: top + pixels(c.height),
  }
}

const placeOf = (keyframe: Keyframe) => {
  const transform = String(keyframe['transform'] ?? '')
  const m = /translate3d\(([-\d.e]+)px, ([-\d.e]+)px/.exec(transform)
  const s = /scale\(([-\d.]+)(?:, ([-\d.]+))?\)/.exec(transform)
  const scale = s === null ? 1 : Math.max(Math.abs(Number(s[1])), Math.abs(Number(s[2] ?? s[1])))
  return m === null ? null : { x: Number(m[1]), y: Number(m[2]), scale }
}

/** Where along its keyframes a node of `radius` is first seen over `box`, or null. */
const seenOver = (keyframes: readonly Keyframe[], radius: number, box: Box): string | null => {
  const n = keyframes.length
  const offsets = keyframes.map((k, i) =>
    typeof k['offset'] === 'number' ? k['offset'] : n === 1 ? 1 : i / (n - 1),
  )
  for (let i = 1; i < n; i += 1) {
    const a = placeOf(keyframes[i - 1]!)
    const b = placeOf(keyframes[i]!)
    if (a === null || b === null || offsets[i] === offsets[i - 1]) continue
    const oa = Number(keyframes[i - 1]!['opacity'] ?? 1)
    const ob = Number(keyframes[i]!['opacity'] ?? 1)
    const steps = Math.max(8, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3))
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps
      if (oa + (ob - oa) * t <= 0.04) continue
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t
      const r = radius * (a.scale + (b.scale - a.scale) * t)
      const dx = Math.max(box.x0 - x, 0, x - box.x1)
      const dy = Math.max(box.y0 - y, 0, y - box.y1)
      if (dx * dx + dy * dy < r * r) return `(${x.toFixed(0)}, ${y.toFixed(0)}) r ${r.toFixed(1)}`
    }
  }
  return null
}

describe('no particle of a moment is ever seen on its words', () => {
  let drawn: Drawn[] = []
  /** How far a node rises by its `translateY` keyframes (the Saint-Valentin's card), by node. */
  let rises = new Map<Element, number>()
  let boxes = new Map<Element, Box>()
  let pool: HTMLElement | null = null

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    drawn = []
    rises = new Map()
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return rectOf(boxes.get(this) ?? ZERO)
    })
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      writable: true,
      value(this: HTMLElement, keyframes: Keyframe[], timing: KeyframeAnimationOptions) {
        const atMs = Date.now() - NOW
        const lifts = keyframes.flatMap((key) => {
          const m = /translateY\(([-\d.e]+)px\)/.exec(String(key['transform'] ?? ''))
          return m === null ? [] : [-Number(m[1])]
        })
        if (lifts.length > 0) rises.set(this, Math.max(rises.get(this) ?? 0, ...lifts))
        if (this.parentElement === pool) {
          const delay = Number(timing.delay ?? 0)
          const duration = Number(timing.duration ?? 0)
          drawn.push({ node: this, keyframes, atMs, endMs: atMs + delay + duration })
        }
        return {
          onfinish: null,
          oncancel: null,
          currentTime: 0,
          cancel: () => {},
          pause: () => {},
          play: () => {},
          finish: () => {},
        } as unknown as Animation
      },
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    Reflect.deleteProperty(HTMLElement.prototype, 'animate')
    document.body.replaceChildren()
  })

  const cases = KINDS.flatMap((kind) =>
    VIEWPORTS.flatMap(([w, h]) => SEEDS.map((seed) => [kind, w, h, seed] as const)),
  )

  it.each(cases)('%s on %i x %i, seed %i', (kind, width, height, seed) => {
    const built = stageFor(kind, width, height, seed)
    boxes = built.boxes
    pool = built.layer
    const run = SCRIPTS[kind](built.stage, 0)
    vi.advanceTimersByTime(MOMENTS[kind].lengthMs)
    // Read before the run stops: a stopped run empties its stage.
    const words: Box[] =
      kind === 'valentine'
        ? [letterOf(built.stage.extra, rises)]
        : [titleOf(width, height), subOf(width, height)]
    run.stop()
    const unit = width / 1280
    const particles = drawn.filter((d) => {
      const w = Number.parseFloat(d.node.style.width)
      const h = Number.parseFloat(d.node.style.height)
      return Number.isFinite(w) && Number.isFinite(h) && Math.max(w, h) <= LIGHT * unit
    })
    expect(particles.length).toBeGreaterThan(10)
    const faults: string[] = []
    for (const particle of particles) {
      // The Cabaret's words leave when the curtain opens: the room is the wall's again once they are gone.
      if (kind === 'rideau' && particle.atMs >= RIDEAU_WORDS_GONE_MS) continue
      // The seal's puff of hearts is gone before the letter's words come out.
      if (kind === 'valentine' && particle.endMs <= VALENTINE_WORDS_MS + 650) continue
      const radius =
        Math.max(
          Number.parseFloat(particle.node.style.width),
          Number.parseFloat(particle.node.style.height),
        ) / 2
      for (const box of words) {
        const where = seenOver(particle.keyframes, radius, box)
        if (where !== null) faults.push(`${particle.atMs} ms: ${where}`)
      }
    }
    expect(faults).toEqual([])
  })

  it('keeps embers rising from the middle of the Bivouac fire, burning out under the words', () => {
    const [width, height] = [1920, 1080]
    const built = stageFor('feu', width, height, 3)
    boxes = built.boxes
    pool = built.layer
    const run = SCRIPTS.feu(built.stage, 0)
    vi.advanceTimersByTime(MOMENTS.feu.lengthMs)
    run.stop()
    const title = titleOf(width, height)
    const middle = drawn.filter((d) => {
      const from = placeOf(d.keyframes[0]!)
      return (
        from !== null &&
        from.y === height &&
        from.x > title.x0 + 0.1 * width &&
        from.x < title.x1 - 0.1 * width
      )
    })
    // Under the words, not all moved to the sides: a good share of the embers still rise from the middle.
    expect(middle.length).toBeGreaterThan(25)
  })
})
