import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../testing/fakeAnimate'
import {
  at,
  clearPath,
  firstHit,
  frame,
  KeepClearPool,
  sparkBurst,
  type Rect,
  type Stage,
} from './effects'
import { seeded } from './particles'
import { confettiPiece, glow } from './sprites'

/**
 * Art review of 12/12: the words of a moment are never crossed by a particle. A path is the polyline of
 * its keyframes; it counts where it is seen. These tests read the paths with their own arithmetic.
 */
const WORDS: Rect = { x0: 300, y0: 280, x1: 980, y1: 420 }
const stageWith = (rects: readonly Rect[], seed = 7): Stage => ({
  width: 1280,
  height: 720,
  unit: 1,
  rnd: seeded(seed),
  keepOut: () => rects,
})

const placeOf = (keyframe: Keyframe) => {
  const transform = String(keyframe['transform'])
  const m = /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(transform)
  const s = /scale\(([\d.]+)\)/.exec(transform)
  return { x: Number(m?.[1]), y: Number(m?.[2]), scale: s === null ? 1 : Number(s[1]) }
}

/** Whether a node of `radius` is ever seen over `rect` along these keyframes (offsets explicit or even). */
const crosses = (keyframes: readonly Keyframe[], radius: number, rect: Rect): boolean => {
  const n = keyframes.length
  const offsets = keyframes.map((k, i) =>
    typeof k['offset'] === 'number' ? k['offset'] : i / (n - 1),
  )
  for (let i = 1; i < n; i += 1) {
    const a = placeOf(keyframes[i - 1]!)
    const b = placeOf(keyframes[i]!)
    const oa = Number(keyframes[i - 1]!['opacity'] ?? 1)
    const ob = Number(keyframes[i]!['opacity'] ?? 1)
    if (offsets[i] === offsets[i - 1]) continue
    for (let s = 0; s <= 200; s += 1) {
      const t = s / 200
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t
      const r = radius * (a.scale + (b.scale - a.scale) * t)
      if (oa + (ob - oa) * t <= 0.04) continue
      const dx = Math.max(rect.x0 - x, 0, x - rect.x1)
      const dy = Math.max(rect.y0 - y, 0, y - rect.y1)
      if (Math.hypot(dx, dy) < r) return true
    }
  }
  return false
}

const fall = (x: number): Keyframe[] => [
  frame(at(x, -30, 1, 0), 0),
  frame(at(x + 4, 40, 1, 30), 1, 0.06),
  frame(at(x + 40, 760, 1, 400), 1),
]

describe('keeping the words of a moment clear', () => {
  const animations = useFakeAnimate()

  it('leaves a path that never crosses the words as it is', () => {
    const path = fall(120)
    expect(firstHit(path, 8, [WORDS])).toBeNull()
    expect(clearPath(path, 8, [WORDS], stageWith([WORDS]))).toEqual(path)
  })

  it('moves a petal that would fall through the words aside, across its course, whatever the seed', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const path = fall(640)
      expect(crosses(path, 8, WORDS)).toBe(true)
      const clear = clearPath(path, 8, [WORDS], stageWith([WORDS], seed))
      expect(clear).not.toBeNull()
      expect(crosses(clear!, 8, WORDS)).toBe(false)
      // Still a fall from the top to the foot: only its column changed.
      expect(placeOf(clear![0]!).y).toBe(-30)
      expect(placeOf(clear!.at(-1)!).y).toBe(760)
    }
  })

  it('lets an ember that has risen most of its way fade out under the words instead', () => {
    const rise: Keyframe[] = [
      frame(at(640, 720, 1, 0), 0),
      frame(at(640, 600, 1, 0), 1, 0.15),
      frame(at(640, 330, 0.4, 0), 0),
    ]
    const clear = clearPath(rise, 6, [WORDS], stageWith([WORDS]))
    expect(clear).not.toBeNull()
    expect(crosses(clear!, 6, WORDS)).toBe(false)
    // Same column, and it ends seen-through right where it meets the words.
    expect(placeOf(clear![0]!).x).toBe(640)
    expect(clear!.at(-1)!['opacity']).toBe(0)
  })

  it('fades an ember out under the words from a fifth of its way on when the pool says so (Bivouac)', () => {
    // The words are a third of the way up its rise: by default it is moved aside, at 0.2 it burns out in its column.
    const rise: Keyframe[] = [
      frame(at(640, 720, 1, 0), 0),
      frame(at(640, 600, 1, 0), 1, 0.15),
      frame(at(640, 0, 0.4, 0), 0),
    ]
    const moved = clearPath(rise, 6, [WORDS], stageWith([WORDS]))
    expect(placeOf(moved![0]!).x).not.toBe(640)
    const faded = clearPath(rise, 6, [WORDS], stageWith([WORDS]), 0.2)
    expect(placeOf(faded![0]!).x).toBe(640)
    expect(crosses(faded!, 6, WORDS)).toBe(false)
    expect(faded!.at(-1)!['opacity']).toBe(0)
  })

  it('leaves out a spark tied to its burst rather than tearing it away from it', () => {
    const spark: Keyframe[] = [
      frame(at(640, 260, 0.3), 0),
      frame(at(640, 270, 1.1), 1, 0.06),
      frame(at(640, 330, 0.15), 0),
    ]
    expect(clearPath(spark, 6, [WORDS], stageWith([WORDS]))).toBeNull()
  })

  it('aims every spark of a burst next to the words away from them', () => {
    const stage = stageWith([WORDS])
    const layer = document.createElement('div')
    const pool = new KeepClearPool(layer, 200, stage)
    const drawn = sparkBurst(pool, stage, 640, 250, 40, { speed: [150, 340] })
    expect(drawn).toBeGreaterThan(30)
    // The pool appends a node, then animates it: the n-th animation is the n-th child.
    animations.started.forEach((animation, i) => {
      const size = Number.parseFloat((layer.children[i] as HTMLElement).style.width)
      expect(crosses(animation.keyframes, size / 2, WORDS)).toBe(false)
      // Every one still flies out of the burst's point: none was torn away and moved aside.
      expect(placeOf(animation.keyframes[0]!)).toMatchObject({ x: 640, y: 250 })
    })
  })

  it('draws light (a glow wider than a particle) as it is asked, over the words or not', () => {
    const stage = stageWith([WORDS])
    const pool = new KeepClearPool(document.createElement('div'), 10, stage)
    const keyframes = [frame(at(640, 350, 1), 0), frame(at(640, 350, 2), 1)]
    expect(pool.add(glow(400, 'var(--fx-gold)'), keyframes, { duration: 900 })).not.toBeNull()
    expect(animations.started.at(-1)!.keyframes).toEqual(keyframes)
  })

  it('keeps every piece of a pool clear of the words, moved or left out', () => {
    const stage = stageWith([WORDS], 3)
    const pool = new KeepClearPool(document.createElement('div'), 400, stage)
    for (let x = 0; x <= 1280; x += 20) {
      pool.add(confettiPiece(10, 'var(--fx-gold)'), fall(x), { duration: 4000 })
    }
    expect(animations.started.length).toBeGreaterThan(40)
    for (const animation of animations.started) {
      expect(crosses(animation.keyframes, 8.5, WORDS)).toBe(false)
    }
  })
})
