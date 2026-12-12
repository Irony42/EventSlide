import { describe, expect, it, vi } from 'vitest'
import { useFakeAnimate } from '../../testing/fakeAnimate'
import {
  FX_AMBIANCES,
  GUEST_FX_AMBIANCES,
  hasGuestFx,
  Pool,
  Scheduler,
  fxLevel,
  momentLevel,
  gateAt,
  isFxAmbiance,
  ringSparks,
  scaledCap,
  seeded,
} from './particles'

describe('fxLevel', () => {
  it.each([
    [{ reducedMotion: false, budget: 0, frozen: false }, 'full'],
    [{ reducedMotion: false, budget: 1, frozen: false }, 'off'],
    [{ reducedMotion: false, budget: 2, frozen: false }, 'off'],
    [{ reducedMotion: true, budget: 1, frozen: false }, 'off'],
    [{ reducedMotion: true, budget: 0, frozen: false }, 'static'],
    [{ reducedMotion: false, budget: 0, frozen: true }, 'off'],
    [{ reducedMotion: true, budget: 2, frozen: true }, 'off'],
  ] as const)('%j is %s', (input, expected) => {
    expect(fxLevel(input)).toBe(expected)
  })
})

describe('momentLevel', () => {
  // A moment is words the room is told about, not decor: a wall that gave its decor up keeps them,
  // still; only a frozen wall shows none.
  it.each([
    [{ reducedMotion: false, budget: 0, frozen: false }, 'full'],
    [{ reducedMotion: false, budget: 1, frozen: false }, 'static'],
    [{ reducedMotion: false, budget: 3, frozen: false }, 'static'],
    [{ reducedMotion: true, budget: 0, frozen: false }, 'static'],
    [{ reducedMotion: false, budget: 0, frozen: true }, 'off'],
    [{ reducedMotion: false, budget: 1, frozen: true }, 'off'],
  ] as const)('%j is %s', (input, expected) => {
    expect(momentLevel(input)).toBe(expected)
  })
})

describe('scaledCap', () => {
  it('halves at the still rung, keeps half for a static decor and is nothing when off', () => {
    expect(scaledCap(40, 'full')).toBe(40)
    expect(scaledCap(40, 'half')).toBe(20)
    expect(scaledCap(40, 'static')).toBe(20)
    expect(scaledCap(40, 'off')).toBe(0)
  })

  it('gives a phone a third, and never zero for something that may draw', () => {
    expect(scaledCap(30, 'full', 1 / 3)).toBe(10)
    expect(scaledCap(1, 'full', 1 / 3)).toBe(1)
    expect(scaledCap(0, 'full')).toBe(0)
  })
})

describe('the ambiances', () => {
  it('knows the four festive ones and the nine « wahou » ones, and nothing else', () => {
    expect([...FX_AMBIANCES].sort()).toEqual(
      [
        'veillee',
        'flocons',
        'minuit',
        'champagne',
        'eventslide',
        'guinguette',
        'riviera',
        'champs',
        'bivouac',
        'cabaret',
        'noces',
        'billetdoux',
        'sortilege',
      ].sort(),
    )
    expect(isFxAmbiance('minuit')).toBe(true)
    expect(isFxAmbiance('guinguette')).toBe(true)
    expect(isFxAmbiance('custom')).toBe(false)
    expect(isFxAmbiance(null)).toBe(false)
  })

  it("gives a guest's phone a decor for the festive four only", () => {
    expect([...GUEST_FX_AMBIANCES]).toEqual(['veillee', 'flocons', 'minuit', 'champagne'])
    for (const key of [
      'eventslide',
      'guinguette',
      'riviera',
      'champs',
      'bivouac',
      'cabaret',
      'noces',
      'billetdoux',
      'sortilege',
    ])
      expect(hasGuestFx(key)).toBe(false)
    expect(hasGuestFx('veillee')).toBe(true)
    expect(hasGuestFx(undefined)).toBe(false)
  })
})

describe('seeded and ringSparks', () => {
  it('draws the same sequence from the same seed, in [0, 1)', () => {
    const a = seeded(42)
    const b = seeded(42)
    const first = [a(), a(), a()]
    expect(first).toEqual([b(), b(), b()])
    first.forEach((value) => {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    })
  })

  it('lays a ring of the asked count, every third spark on a shorter arm', () => {
    const sparks = ringSparks(12, 100, seeded(7))
    expect(sparks).toHaveLength(12)
    expect(sparks.every((s) => Math.hypot(s.dx, s.dy) <= 108.5)).toBe(true)
    expect(Math.hypot(sparks[0]!.dx, sparks[0]!.dy)).toBeLessThan(70)
    expect(ringSparks(12, 100, seeded(7))).toEqual(sparks)
  })
})

describe('gateAt', () => {
  it('lets the first through, then waits for the gap', () => {
    expect(gateAt(null, 0, 4000)).toBe(true)
    expect(gateAt(1000, 4999, 4000)).toBe(false)
    expect(gateAt(1000, 5000, 4000)).toBe(true)
  })
})

describe('Pool', () => {
  const animations = useFakeAnimate()
  const node = (): HTMLElement => document.createElement('i')
  const timing = { duration: 100 }

  it('refuses a node when it is full, and never holds more than its cap', () => {
    const layer = document.createElement('div')
    const pool = new Pool(layer, 3)
    for (let i = 0; i < 10; i += 1) pool.add(node(), [{ opacity: 0 }, { opacity: 1 }], timing)

    expect(pool.live).toBe(3)
    expect(pool.peak).toBe(3)
    expect(layer.children).toHaveLength(3)
    expect(pool.add(node(), [], timing)).toBeNull()
  })

  it('frees the room, and the node, when an animation ends or is cancelled', () => {
    const layer = document.createElement('div')
    const pool = new Pool(layer, 2)
    pool.add(node(), [], timing)
    pool.add(node(), [], timing)

    animations.started[0]!.finish()
    expect(pool.room).toBe(1)
    expect(layer.children).toHaveLength(1)
    animations.started[1]!.cancel()
    expect(pool.live).toBe(0)
    expect(layer.children).toHaveLength(0)
  })

  it('pauses and resumes what is live, and clear removes it all, placed nodes included', () => {
    const layer = document.createElement('div')
    const pool = new Pool(layer, 5)
    pool.add(node(), [], timing)
    pool.place(node())
    pool.pause()
    expect(animations.started[0]!.paused).toBe(true)
    pool.resume()
    expect(animations.started[0]!.paused).toBe(false)

    pool.clear()
    expect(pool.live).toBe(0)
    expect(layer.children).toHaveLength(0)
  })

  it('draws nothing in a browser that cannot animate', () => {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate')
    const layer = document.createElement('div')
    const pool = new Pool(layer, 5)

    expect(pool.add(node(), [], timing)).toBeNull()
    expect(layer.children).toHaveLength(0)
  })
})

describe('Scheduler', () => {
  it('skips a tick while paused without losing the rhythm, and stops for good', () => {
    vi.useFakeTimers()
    try {
      const scheduler = new Scheduler()
      const run = vi.fn()
      scheduler.every(() => 1000, run)

      vi.advanceTimersByTime(1000)
      expect(run).toHaveBeenCalledTimes(1)
      scheduler.pause()
      vi.advanceTimersByTime(2000)
      expect(run).toHaveBeenCalledTimes(1)
      scheduler.resume()
      vi.advanceTimersByTime(1000)
      expect(run).toHaveBeenCalledTimes(2)
      scheduler.stop()
      vi.advanceTimersByTime(5000)
      expect(run).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
