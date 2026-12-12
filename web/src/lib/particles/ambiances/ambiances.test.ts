import { describe, expect, it, vi } from 'vitest'
import tokens from '../../../design-system/tokens.css?raw'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { FX_AMBIANCES, seeded } from '../particles'
import { createAmbientScene, createBurstScene } from '../scenes'
import { AMBIANCES, hidesStaticGarland } from '.'
import { drawnBoxes, fitInto } from './confine'
import type { BurstArea } from './types'
import type { FxArea } from '../effects'

const layer = (): HTMLElement => document.createElement('div')

/**
 * The transform functions whose geometry the confinement is pinned on (the `drawnBoxes` cases below).
 * Kept here, apart from `confine.ts`'s own parser: a burst that animates any other function fails the
 * guard even if that parser learns to read it as nothing, which is how a `scaleX` once went unseen.
 */
const PLACED_TRANSFORMS = new Set([
  'translate',
  'translate3d',
  'translateX',
  'translateY',
  'scale',
  'scaleX',
  'scaleY',
  'rotate',
  'rotate3d',
  'skewX',
  'skewY',
])

/** The transform functions of a keyframe list that the guard does not know the geometry of. */
const unplacedTransforms = (keyframes: readonly Keyframe[]): string[] =>
  keyframes.flatMap((key) =>
    [...String(key['transform'] ?? '').matchAll(/([a-zA-Z0-9]+)\(/g)]
      .map(([, name]) => name ?? '')
      .filter((name) => !PLACED_TRANSFORMS.has(name)),
  )

/** A node of the burst layer, laid out the way the ambiances lay theirs (origin at its centre). */
const band = (width: number, height: number): HTMLElement => {
  const node = document.createElement('i')
  Object.assign(node.style, {
    position: 'absolute',
    left: '0px',
    top: '0px',
    width: `${width}px`,
    height: `${height}px`,
    marginLeft: `${-width / 2}px`,
    marginTop: `${-height / 2}px`,
  })
  return node
}

/** A spotlight's photograph: nearly the whole wall, the case where a growing ring crosses the most of it. */
const BIG_PHOTO = { x0: 0.05, x1: 0.93, y0: 0.01, y1: 0.99 }

/** The widest outline a burst may draw, in pixels of the 1280 x 720 stage: a champagne bubble's rim. */
const BUBBLE = 20

/** The largest scale a node reaches over its keyframes (`scale(a)` or `scale(a, b)`), 1 when none. */
const largestScale = (keyframes: readonly Keyframe[]): number =>
  Math.max(
    1,
    ...keyframes.flatMap((k) =>
      [...String(k['transform'] ?? '').matchAll(/scale\(([\d.]+)(?:,\s*([\d.]+))?\)/g)].map(
        ([, a, b]) => Math.max(Number(a), Number(b ?? a)),
      ),
    ),
  )

/**
 * Whether a node draws an outline: a border or an outline, a radial gradient hollow at its heart (its first
 * stop transparent), or an SVG circle, ellipse or path left unfilled with a stroke.
 */
const isOutline = (node: HTMLElement): boolean => {
  const s = node.style
  if ((s.border !== '' && s.borderStyle !== 'none') || s.borderWidth !== '' || s.outline !== '')
    return true
  if (/radial-gradient\(\s*(?:[a-z -]+,\s*)?transparent\b/.test(s.background)) return true
  // A paint an SVG shape inherits from its group when it sets none of its own.
  const paint = (shape: Element, name: 'fill' | 'stroke'): string => {
    for (let at: Element | null = shape; at !== null && at !== node; at = at.parentElement) {
      const own = (at as SVGElement).style?.[name] || at.getAttribute(name)
      if (own) return own
    }
    return ''
  }
  return [...node.querySelectorAll('circle, ellipse, path')].some((shape) => {
    const closed = shape.tagName !== 'path' || /[aA]/.test(shape.getAttribute('d') ?? '')
    const stroke = paint(shape, 'stroke')
    return closed && paint(shape, 'fill') === 'none' && stroke !== '' && stroke !== 'none'
  })
}

describe('the ambiance registry', () => {
  useFakeAnimate()

  it('has exactly one entry per key of FX_AMBIANCES, with positive caps', () => {
    expect(Object.keys(AMBIANCES).sort()).toEqual([...FX_AMBIANCES].sort())
    for (const key of FX_AMBIANCES) {
      const entry = AMBIANCES[key]
      expect(entry.burst).toBeGreaterThan(0)
      const caps = Object.values(entry.ambient)
      expect(caps.length).toBeGreaterThan(0)
      caps.forEach((cap) => expect(cap).toBeGreaterThan(0))
    }
  })

  it.each(FX_AMBIANCES)('%s draws its ambient decor only from families it declared', (key) => {
    // `pool()` throws on an undeclared family, so a scene that outgrew its caps table fails here.
    const scene = createAmbientScene(key, layer(), { level: 'full', rnd: seeded(7) })
    scene.pools.forEach((pool) => expect(pool.live).toBeLessThanOrEqual(pool.cap))
    scene.stop()
  })

  it('refuses a pool family the ambiance did not declare', () => {
    const spy = vi.spyOn(AMBIANCES.noces, 'createAmbient').mockImplementation((ctx) => {
      ctx.pool('undeclared')
    })
    try {
      expect(() => createAmbientScene('noces', layer(), { level: 'full' })).toThrow(
        'declares no ambient family',
      )
    } finally {
      spy.mockRestore()
    }
  })

  it.each(FX_AMBIANCES)('%s plays one burst that fits its front cap, on the photo area', (key) => {
    const scene = createBurstScene(key, layer(), { level: 'full', rnd: seeded(3) })
    expect(scene.fire({ x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.6 })).toBeGreaterThan(0)
    expect(scene.pools[0]!.peak).toBeLessThanOrEqual(AMBIANCES[key].burst)
  })

  it.each(FX_AMBIANCES)(
    '%s arrival burst draws no outline (ring, hollow halo, stroked circle) bigger than a bubble',
    (key) => {
      // A thin ring, or a feathered hollow halo, scales into a big circle across the photograph and reads as a
      // stray line on a projector (art review 12/12). Sparkles and filled glows only; a champagne bubble's
      // rim (17 px at most) is not a ring across anything.
      const animate = vi.spyOn(HTMLElement.prototype, 'animate')
      const root = layer()
      createBurstScene(key, root, { level: 'full', rnd: seeded(3) }).fire(BIG_PHOTO)
      const outlines = animate.mock.calls.flatMap(([keyframes], i) => {
        const node = animate.mock.contexts[i] as HTMLElement
        const drawn = Number.parseFloat(node.style.width) * largestScale(keyframes as Keyframe[])
        return isOutline(node) && drawn > BUBBLE ? [`${drawn.toFixed(0)} px`] : []
      })
      expect(outlines).toEqual([])
    },
  )

  it.each(['guinguette', 'champs'] as const)(
    '%s keeps its crown of stars on the photograph that arrived, off the neighbours and the QR',
    (key) => {
      const tile = { x0: 0.35, x1: 0.65, y0: 0.07, y1: 0.5 }
      const animate = vi.spyOn(HTMLElement.prototype, 'animate')
      createBurstScene(key, layer(), { level: 'full', rnd: seeded(4) }).fire(tile)
      const crown = animate.mock.calls.filter(
        ([, timing]) => (timing as KeyframeAnimationOptions).duration === 720,
      )
      expect(crown.length).toBeGreaterThanOrEqual(10)
      crown.forEach(([keyframes]) => {
        const t = String((keyframes as Keyframe[])[1]!['transform'])
        const [x, y] = [...t.matchAll(/(-?[\d.]+)px/g)].map(([, n]) => Number(n))
        expect(x, t).toBeGreaterThanOrEqual(tile.x0 * 1280)
        expect(x, t).toBeLessThanOrEqual(tile.x1 * 1280)
        expect(y, t).toBeGreaterThanOrEqual(tile.y0 * 720)
        expect(y, t).toBeLessThanOrEqual(tile.y1 * 720)
      })
    },
  )

  it.each(
    FX_AMBIANCES.flatMap((key) =>
      (['full', 'half'] as const).map((level) => [key, level] as const),
    ),
  )(
    '%s arrival burst (%s) draws nothing outside its area: no caption bar, join card or neighbouring tile',
    (key, level) => {
      // Art review 12/12: seeds fell on the spotlight's caption, a star sat on a tile's caption bar, a
      // gold confetto on the QR, a fire flare tinted the next tile. The wall gives the burst the
      // arriving photograph clear of all of those (`burstArea.ts`); every node, at every keyframe,
      // stays inside it, a full-layer wash included (it cannot, so it is not drawn).
      // A mosaic's middle tile over its caption bar, with the free ground above and under the tiles;
      // a spotlight's photograph, with the strip between its caption and the join card.
      const areas: BurstArea[] = [
        {
          x0: 0.35,
          x1: 0.65,
          y0: 0.08,
          y1: 0.42,
          also: [
            { x0: 0, x1: 1, y0: 0, y1: 0.06 },
            { x0: 0, x1: 1, y0: 0.94, y1: 1 },
          ],
        },
        {
          x0: 0.15,
          x1: 0.85,
          y0: 0.14,
          y1: 0.55,
          also: [{ x0: 0.26, x1: 0.64, y0: 0.82, y1: 0.97 }],
        },
      ]
      const escapes: string[] = []
      for (const area of areas) {
        for (const seed of [1, 2, 3, 4]) {
          const animate = vi.spyOn(HTMLElement.prototype, 'animate')
          animate.mockClear()
          createBurstScene(key, layer(), { level, rnd: seeded(seed) }).fire(area)
          animate.mock.calls.forEach(([keyframes], i) => {
            const node = animate.mock.contexts[i] as HTMLElement
            const unplaced = unplacedTransforms(keyframes as Keyframe[])
            if (unplaced.length > 0) {
              escapes.push(`a transform the guard cannot place: ${unplaced.join(', ')}`)
              return
            }
            const boxes = drawnBoxes(node, keyframes as Keyframe[])
            if (boxes === null) {
              escapes.push('a node not sized in pixels (a full-layer wash)')
              return
            }
            // Every keyframe inside one and the same place: a node crossing from one to another
            // would cross what lies between them.
            const inside = (p: FxArea): boolean =>
              boxes.every(
                (b) =>
                  b.left >= p.x0 * 1280 - 0.5 &&
                  b.right <= p.x1 * 1280 + 0.5 &&
                  b.top >= p.y0 * 720 - 0.5 &&
                  b.bottom <= p.y1 * 720 + 0.5,
              )
            if (![area, ...(area.also ?? [])].some(inside)) {
              const b = boxes[0]!
              escapes.push(
                `from ${b.left.toFixed(0)},${b.top.toFixed(0)} - ${b.right.toFixed(0)},${b.bottom.toFixed(0)}`,
              )
            }
          })
          animate.mockRestore()
        }
      }
      expect(escapes.slice(0, 5)).toEqual([])
    },
  )

  it('flags a transform function it has no geometry for, whatever confine.ts makes of it', () => {
    expect(unplacedTransforms([{ transform: 'translate3d(1px, 2px, 0) scaleX(1.6)' }])).toEqual([])
    expect(
      unplacedTransforms([{ transform: 'perspective(400px) matrix(1, 0, 0, 1, 0, 0) scale(2)' }]),
    ).toEqual(['perspective', 'matrix'])
  })

  it.each([
    // Riviera's foam band: stretched to 1.6 times its width, its height untouched.
    ['translate3d(500px, 300px, 0) scaleX(1.6)', { left: 340, right: 660, top: 295, bottom: 305 }],
    ['translate3d(500px, 300px, 0) scaleY(3)', { left: 400, right: 600, top: 285, bottom: 315 }],
    // Champs' sway: a 45° skew moves the top and bottom edges 5 px each way.
    ['translate3d(500px, 300px, 0) skewX(45deg)', { left: 395, right: 605, top: 295, bottom: 305 }],
    // Noces' petals tumble in 3D: turned 60° about the vertical, a box shows half its width.
    [
      'translate3d(500px, 300px, 0) rotate3d(0, 1, 0, 60deg)',
      { left: 450, right: 550, top: 295, bottom: 305 },
    ],
    ['translate(500px, 300px) rotate(90deg)', { left: 495, right: 505, top: 200, bottom: 400 }],
    ['translateX(500px) translateY(300px)', { left: 400, right: 600, top: 295, bottom: 305 }],
  ])('measures a 200 x 10 band drawn with %s where a browser draws it', (transform, box) => {
    const [drawn] = drawnBoxes(band(200, 10), [{ transform }])!
    expect(drawn!.left).toBeCloseTo(box.left, 3)
    expect(drawn!.right).toBeCloseTo(box.right, 3)
    expect(drawn!.top).toBeCloseTo(box.top, 3)
    expect(drawn!.bottom).toBeCloseTo(box.bottom, 3)
  })

  it('fits a band stretched by a scaleX by its stretched width, and keeps it in its place', () => {
    // 200 px wide, stretched to 320, in a place 300 px wide: it has to be shrunk to fit.
    const place = { x0: 350, x1: 650, y0: 250, y1: 350 }
    const node = band(200, 10)
    const fitted = fitInto(
      node,
      [{ transform: 'translate3d(500px, 300px, 0) scaleX(1.6)' }],
      [place],
    )
    expect(fitted).not.toBeNull()
    for (const box of drawnBoxes(node, fitted!)!) {
      expect(box.left).toBeGreaterThanOrEqual(place.x0 - 0.5)
      expect(box.right).toBeLessThanOrEqual(place.x1 + 0.5)
    }
  })

  it('does not draw a node whose transform it cannot place, rather than guess its size', () => {
    const place = { x0: 0, x1: 1280, y0: 0, y1: 720 }
    for (const transform of [
      'translate3d(500px, 300px, 0) perspective(200px)',
      'matrix(1, 0, 0, 1, 500, 300)',
      'translate(50%, 50%)',
    ]) {
      expect(fitInto(band(20, 20), [{ transform }], [place])).toBeNull()
      expect(drawnBoxes(band(20, 20), [{ transform }])).toBeNull()
    }
  })

  it('sees a ring, a hollow halo and a stroked circle as outlines, and a glow as none', () => {
    const ring = document.createElement('i')
    ring.style.border = '3px solid var(--fx-gold)'
    const hollow = document.createElement('i')
    hollow.style.background =
      'radial-gradient(circle closest-side, transparent 38%, var(--fx-gold) 60%, transparent 100%)'
    const stroked = document.createElement('i')
    stroked.innerHTML = '<svg><circle r="9" fill="none" stroke="gold"></circle></svg>'
    const glow = document.createElement('i')
    glow.style.background = 'radial-gradient(circle, var(--fx-gold) 0%, transparent 68%)'
    expect([ring, hollow, stroked, glow].map(isOutline)).toEqual([true, true, true, false])
  })

  it.each(FX_AMBIANCES)('%s lists exactly its own --fx tokens that tokens.css declares', (key) => {
    const declared = [...tokens.matchAll(new RegExp(`(--fx-${key}-[a-z-]+)\\s*:`, 'g'))].map(
      ([, name]) => name,
    )
    expect([...AMBIANCES[key].palette].sort()).toEqual([...declared].sort())
  })

  it('opts only the Veillée and the Guinguette in to hiding its static garland (a one-line opt-in per ambiance)', () => {
    const optedIn = FX_AMBIANCES.filter((key) => hidesStaticGarland(key))
    expect(optedIn).toEqual(['veillee', 'guinguette'])
  })
})
