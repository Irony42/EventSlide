import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded, type FxLevel } from '../particles'
import { createGuestAmbient, GUEST_WAHOU_AMBIANCES } from '.'
import {
  GUEST_COLUMN,
  GUEST_PADDING,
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
    expect(GUEST_COLUMN).toBe(30 * 16)
    expect(GUEST_PADDING).toBe(16)
    expect(laneWidth({ width: 390 })).toBe(16)
    expect(laneWidth({ width: 768 })).toBe(160)
  })

  describe.each(SCREENS)('on a %i x %i screen', (width, height) => {
    it.each(GUEST_WAHOU_AMBIANCES)(
      '%s: every moving mark stays in one margin from keyframe to keyframe',
      (key) => {
        for (const seed of [1, 2, 3, 5, 8]) {
          recorded.length = 0
          const root = sized(width, height)
          createGuestAmbient(key, root, { level: 'full', rnd: seeded(seed) })
          const stage = phoneStage(root, seeded(seed))
          const marks = recorded.filter((r) => isMark(r.node))
          for (const { node, keyframes } of marks) {
            const zones = keyframes.map((k) =>
              marginsOf(stage, boxOf(node, String(k['transform']))),
            )
            zones.forEach((z, i) => {
              const where = `${key} seed ${seed}, keyframe ${i}: ${String(keyframes[i]!['transform'])} (${node.style.width})`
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

    it.each(GUEST_WAHOU_AMBIANCES)('%s: every still mark rests in a margin', (key) => {
      for (const level of ['static', 'half'] as FxLevel[]) {
        recorded.length = 0
        const root = sized(width, height)
        createGuestAmbient(key, root, { level, rnd: seeded(4) })
        const stage = phoneStage(root, seeded(4))
        const still = [...root.children].filter(
          (n): n is HTMLElement =>
            n instanceof HTMLElement && isMark(n) && n.style.transform !== '',
        )
        for (const node of still) {
          if (recorded.some((r) => r.node === node)) continue
          expect(
            marginsOf(stage, boxOf(node, node.style.transform)),
            `${key} ${level}: ${node.style.transform}`,
          ).not.toEqual([])
        }
      }
    })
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
