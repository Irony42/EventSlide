import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded, type FxLevel } from '../particles'
import { createGuestAmbient, GUEST_WAHOU_AMBIANCES } from '.'
import {
  GUEST_COLUMN_REM,
  GUEST_PADDING_REM,
  laneWidth,
  MARK_MAX,
  marginsOf,
  phoneStage,
  type Box,
  type Margin,
} from './kit'

/**
 * The rule of the art review of 12/12: on a guest's phone no small mark of the decor (pollen, a
 * firefly, a twinkle, a petal, a heart) ever sits on a word, a field, a button or a divider. The
 * page's column is transparent and covers the screen but for its margins, so a mark lives in the
 * margins: each of its keyframes, and the way between two of them, lies wholly in one of them.
 */

interface Recorded {
  readonly node: HTMLElement
  readonly keyframes: Keyframe[]
}

const px = (value: string): number => Number.parseFloat(value || '0')

const parse = (transform: string) => {
  const t = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(transform)
  const s = /scale\((-?[\d.]+)(?:, (-?[\d.]+))?\)/.exec(transform)
  const r = /rotate\((-?[\d.]+)deg\)/.exec(transform)
  return {
    x: Number(t?.[1] ?? 0),
    y: Number(t?.[2] ?? 0),
    sx: Number(s?.[1] ?? 1),
    sy: Number(s?.[2] ?? s?.[1] ?? 1),
    turned: Number(r?.[1] ?? 0) % 360 !== 0,
  }
}

/** The box a node covers under `transform` (turned: the circle its corners sweep). */
const boxOf = (node: HTMLElement, transform: string): Box => {
  const w = px(node.style.width)
  const h = px(node.style.height)
  const { x, y, sx, sy, turned } = parse(transform)
  const cx = x + px(node.style.marginLeft) + w / 2
  const cy = y + px(node.style.marginTop) + h / 2
  const hw = turned ? (Math.hypot(w, h) / 2) * Math.max(sx, sy) : (w / 2) * sx
  const hh = turned ? (Math.hypot(w, h) / 2) * Math.max(sx, sy) : (h / 2) * sy
  return { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh }
}

const isMark = (node: HTMLElement): boolean => {
  const w = px(node.style.width)
  const h = px(node.style.height)
  return w > 0 && h > 0 && Math.max(w, h) <= MARK_MAX
}

const sized = (width: number, height: number): HTMLElement => {
  const root = document.createElement('div')
  Object.defineProperty(root, 'clientWidth', { value: width })
  Object.defineProperty(root, 'clientHeight', { value: height })
  return root
}

const SCREENS = [
  [390, 844],
  [360, 640],
  [430, 932],
  [768, 1024],
] as const

/** The marks a scene left still in its layer (placed, never animated). */
const stillMarks = (root: HTMLElement, recorded: readonly Recorded[]): HTMLElement[] =>
  [...root.children].filter(
    (n): n is HTMLElement =>
      n instanceof HTMLElement &&
      isMark(n) &&
      n.style.transform !== '' &&
      !recorded.some((r) => r.node === n),
  )

/**
 * How many still marks each ambiance leaves under reduced motion (`static`), per screen: none for
 * the Guinguette, whose only marks are its fireflies, which only wander (a still page has none; its
 * halos are 76px washes round the bulbs, not marks), and at least one for every other.
 */
const STILL_MARKS: { readonly [K in (typeof GUEST_WAHOU_AMBIANCES)[number]]: 'none' | 'some' } = {
  eventslide: 'some',
  guinguette: 'none',
  riviera: 'some',
  champs: 'some',
  bivouac: 'some',
  cabaret: 'some',
  noces: 'some',
  billetdoux: 'some',
  sortilege: 'some',
}

describe('the phone decor keeps its marks in the margins', () => {
  useFakeAnimate()
  const recorded: Recorded[] = []
  beforeEach(() => {
    recorded.length = 0
    const inner = HTMLElement.prototype.animate
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      writable: true,
      value(this: HTMLElement, keyframes: Keyframe[], timing: KeyframeAnimationOptions) {
        recorded.push({ node: this, keyframes })
        return inner.call(this, keyframes, timing)
      },
    })
  })

  it('reads the margins from the guest column: 30rem at most, 1rem of padding', () => {
    const tokens = readFileSync(resolve(__dirname, '../../../design-system/tokens.css'), 'utf8')
    const shell = readFileSync(resolve(__dirname, '../../../app/AppShell.module.css'), 'utf8')
    expect(tokens).toMatch(/--container-guest:\s*30rem;/)
    expect(tokens).toMatch(/--space-4:\s*1rem;/)
    expect(shell).toMatch(
      /\.guest \{\s*max-inline-size: var\(--container-guest\);\s*padding-inline: var\(--space-4\);/,
    )
    expect(GUEST_COLUMN_REM).toBe(30)
    expect(GUEST_PADDING_REM).toBe(1)
    expect(laneWidth(phoneStage(sized(390, 844), seeded(1)))).toBe(16)
    expect(laneWidth(phoneStage(sized(768, 1024), seeded(1)))).toBe(160)
  })

  describe('with the root font size raised to 20px (the guest asked for larger text)', () => {
    beforeEach(() => {
      document.documentElement.style.fontSize = '20px'
    })
    afterEach(() => {
      document.documentElement.style.fontSize = ''
    })

    it('measures the column in rem: a wider column, narrower margins', () => {
      // 30rem is 600px and 1rem of padding is 20px.
      expect(laneWidth(phoneStage(sized(390, 844), seeded(1)))).toBe(20)
      expect(laneWidth(phoneStage(sized(768, 1024), seeded(1)))).toBe(104)
    })

    it.each(GUEST_WAHOU_AMBIANCES)(
      '%s: every moving mark stays in a margin of that column',
      (key) => {
        for (const [width, height] of [
          [390, 844],
          [768, 1024],
        ] as const) {
          recorded.length = 0
          const root = sized(width, height)
          createGuestAmbient(key, root, { level: 'full', rnd: seeded(3) })
          const stage = phoneStage(root, seeded(3))
          const marks = recorded.filter((r) => isMark(r.node))
          expect(marks.length, `${key} at ${width}`).toBeGreaterThan(0)
          for (const { node, keyframes } of marks) {
            for (const k of keyframes) {
              expect(
                marginsOf(stage, boxOf(node, String(k['transform']))),
                `${key} at ${width}: ${String(k['transform'])}`,
              ).not.toEqual([])
            }
          }
        }
      },
    )
  })

  describe.each(SCREENS)('on a %i x %i screen', (width, height) => {
    it.each(GUEST_WAHOU_AMBIANCES)(
      '%s: every moving mark stays in one margin from keyframe to keyframe, at full and at half',
      (key) => {
        for (const [level, seed] of (['full', 'half'] as const).flatMap((l) =>
          [1, 2, 3, 5, 8].map((n) => [l, n] as const),
        )) {
          recorded.length = 0
          const root = sized(width, height)
          createGuestAmbient(key, root, { level, rnd: seeded(seed) })
          const stage = phoneStage(root, seeded(seed))
          const marks = recorded.filter((r) => isMark(r.node))
          // A loop over nothing proves nothing: each ambiance moves marks at both levels.
          expect(marks.length, `${key} ${level} seed ${seed}`).toBeGreaterThan(0)
          for (const { node, keyframes } of marks) {
            const zones = keyframes.map((k) =>
              marginsOf(stage, boxOf(node, String(k['transform']))),
            )
            zones.forEach((z, i) => {
              const where = `${key} ${level} seed ${seed}, keyframe ${i}: ${String(keyframes[i]!['transform'])} (${node.style.width})`
              expect(z, where).not.toEqual([])
              if (i > 0) {
                const shared = z.filter((m: Margin) => zones[i - 1]!.includes(m))
                expect(shared, `${where}: leaves its margin on the way`).not.toEqual([])
              }
            })
          }
        }
      },
    )

    it.each(GUEST_WAHOU_AMBIANCES)(
      '%s: every still mark rests in a margin (reduced motion)',
      (key) => {
        // `static` is the level that places marks still; at `half` they move (the test above).
        const level: FxLevel = 'static'
        recorded.length = 0
        const root = sized(width, height)
        createGuestAmbient(key, root, { level, rnd: seeded(4) })
        const stage = phoneStage(root, seeded(4))
        const still = stillMarks(root, recorded)
        if (STILL_MARKS[key] === 'none') expect(still).toHaveLength(0)
        else expect(still.length).toBeGreaterThan(0)
        for (const node of still) {
          expect(
            marginsOf(stage, boxOf(node, node.style.transform)),
            `${key} ${level}: ${node.style.transform}`,
          ).not.toEqual([])
        }
      },
    )
  })

  it.each(GUEST_WAHOU_AMBIANCES)(
    '%s: draws no rimmed disc (a bokeh reads as a stray ring behind the text)',
    (key) => {
      const root = sized(390, 844)
      createGuestAmbient(key, root, { level: 'full', rnd: seeded(5) })
      const rimmed = [...root.querySelectorAll<HTMLElement>('i')].filter((n) =>
        / 0 58%, color-mix\(in oklch, .+? 85%, transparent\) 62%/.test(
          n.getAttribute('style') ?? '',
        ),
      )
      expect(rimmed).toHaveLength(0)
    },
  )
})
