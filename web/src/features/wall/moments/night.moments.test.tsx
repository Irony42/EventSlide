import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import type { FxAmbiance } from '../../../lib/particles/particles'
import { isScriptMoment, MOMENTS, type ScriptMomentKind } from '../../../lib/wallMoments'
import { WallMoment } from '../components/WallMoment'
import css from '../components/WallMoment.module.css?raw'
import { HALLOWEEN_LANTERNS, HALLOWEEN_MIDNIGHT_MS, HALLOWEEN_PUMPKINS } from './halloween'
import { letters } from './kit'
import { MARIES_SPARKS, RING_RIPPLE_SCALE } from './maries'

/**
 * Art review of 12/12 on « Vive les mariés » and « Joyeux Halloween »: nothing pale sits on the line the
 * typewriter is still writing, and Halloween is a whole night scene behind an opaque sky, its line under
 * the words in lantern orange. jsdom lays nothing out, so the stage is the script's 1280 x 720 default
 * and the title band is the one the scripts keep clear: 39 % to 63 % of the height.
 */
const NOW = 1_800_000_000_000
const STAGE = { width: 1280, height: 720 }
const TITLE_TOP = STAGE.height * 0.39

const show = (kind: ScriptMomentKind, ambiance: FxAmbiance) =>
  render(
    <LocaleProvider initialLocale="fr">
      <WallMoment
        window={{ kind, startMs: NOW, lengthMs: MOMENTS[kind].lengthMs }}
        now={() => Date.now()}
        ambiance={ambiance}
        level="full"
      />
    </LocaleProvider>,
  )

/** A length the script wrote, in pixels of the stage (`of` is the side a percentage is read against). */
const px = (value: string, of: number): number =>
  value.endsWith('%') ? (Number.parseFloat(value) / 100) * of : Number.parseFloat(value)

/** The y of a `translate3d(x, y, 0) scale(s)` keyframe, and its scale. */
const placeOf = (frame: Keyframe): { readonly y: number; readonly scale: number } => {
  const transform = String(frame['transform'])
  return {
    y: Number(/translate3d\([-\d.]+px, ([-\d.]+)px/.exec(transform)?.[1]),
    scale: Number(/scale\(([\d.]+)\)/.exec(transform)?.[1]),
  }
}

const veilOf = (kind: string): string =>
  new RegExp(String.raw`data-moment-kind='${kind}'\] \.veil \{([\s\S]*?)\n\}`).exec(css)?.[1] ?? ''

describe('the night and wedding moments', () => {
  const animations = useFakeAnimate()
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it('keeps the Noces glow behind the rings, ended above the line of the title', () => {
    const { container } = show('maries', 'noces')
    act(() => vi.advanceTimersByTime(6_000))
    const glows = container.querySelectorAll<HTMLElement>('[data-moment-glow]')
    expect(glows).toHaveLength(1)
    const glow = glows[0]!
    expect(px(glow.style.top, STAGE.height) + px(glow.style.height, STAGE.height)).toBeLessThan(
      TITLE_TOP,
    )
    // Narrower than the title: never a blob across the middle of the words.
    expect(px(glow.style.width, STAGE.width)).toBeLessThan(STAGE.width * 0.5)
  })

  it('keeps the ripple of the locking rings above the line of the title', () => {
    show('maries', 'noces')
    act(() => vi.advanceTimersByTime(3_000))
    const ripples = animations.started.filter(
      (a) =>
        a.keyframes.length === 2 &&
        Math.abs(placeOf(a.keyframes[1]!).scale - RING_RIPPLE_SCALE) < 0.001,
    )
    expect(ripples).toHaveLength(1)
    const end = placeOf(ripples[0]!.keyframes[1]!)
    // The rings are 190 mock-up pixels wide; the ripple is drawn from them.
    expect(end.y + (190 * end.scale) / 2).toBeLessThan(TITLE_TOP)
  })

  it('raises a moon above the Halloween title, and lights the jack-o’-lanterns at midnight', () => {
    const { container } = show('halloween', 'sortilege')
    act(() => vi.advanceTimersByTime(HALLOWEEN_MIDNIGHT_MS - 100))
    const props = container.querySelector('[data-moment-props]')!
    expect(props.querySelector('[data-moment-moon]')).toBeNull()
    const lit = animations.started.length
    act(() => vi.advanceTimersByTime(1_000))
    const moon = props.querySelector<HTMLElement>('[data-moment-moon]')
    expect(moon).not.toBeNull()
    expect(px(moon!.style.top, STAGE.height) + px(moon!.style.height, STAGE.height)).toBeLessThan(
      TITLE_TOP,
    )
    // One glow per pumpkin, lit by the stroke of midnight.
    const flames = animations.started
      .slice(lit)
      .filter(
        (a) =>
          a.timing.duration === 700 &&
          a.keyframes.length === 2 &&
          a.keyframes[0]!['opacity'] === 0 &&
          a.keyframes[1]!['opacity'] === 1,
      )
    expect(flames).toHaveLength(HALLOWEEN_PUMPKINS.length)
  })

  it('covers the wall with an opaque night for Halloween: no tile reads through the sky', () => {
    const veil = veilOf('halloween')
    const sky = veil.slice(veil.lastIndexOf('linear-gradient('))
    expect(sky).toContain('--fx-sortilege-bat')
    expect(sky).not.toContain('transparent')
  })

  it('covers the wall with an opaque blush for the Noces: no tile ghosts through the words', () => {
    const veil = veilOf('maries')
    expect(veil).toContain('--fx-noces-blush')
    expect(veil).not.toContain('transparent')
  })

  it('hangs a lantern on every swag of the Halloween garland, through the countdown and after', () => {
    const { container } = show('halloween', 'sortilege')
    const lanternsAt = (): number[] =>
      [...container.querySelectorAll<SVGRectElement>('[data-moment-props] svg rect')]
        .filter((rect) => rect.style.fill === 'var(--fx-sortilege-lantern)')
        .map((rect) => Number(rect.getAttribute('x')) + 5)
    act(() => vi.advanceTimersByTime(2_500))
    const counting = lanternsAt()
    expect(counting).toHaveLength(HALLOWEEN_LANTERNS)
    // Two per swag of 160 mock-up pixels, on all eight: no hole in the middle of the string.
    expect(new Set(counting.map((x) => Math.floor(x / 160))).size).toBe(8)
    act(() => vi.advanceTimersByTime(4_000))
    expect(lanternsAt()).toEqual(counting)
  })

  it('throws only gold sparks on the Noces blush: none the colour of the room', () => {
    for (const colour of MARIES_SPARKS) expect(colour).toContain('--fx-noces-gold')
    expect(MARIES_SPARKS.join(' ')).not.toMatch(/var\(--fx-noces-(blush|petal)\)(?!\))/)
  })

  it.each([false, true])(
    'pops each letter of the words in its own place, on the line (flicker %s)',
    (flicker) => {
      const box = document.createElement('h2')
      const before = animations.started.length
      letters(box, 'Mesdames, messieurs', { flicker })
      const popped = animations.started.slice(before)
      expect(popped).toHaveLength('Mesdames, messieurs'.length)
      for (const { keyframes } of popped) {
        for (const keyframe of keyframes) {
          const transform = String(keyframe['transform'])
          // Grows and fades where it stands: never slides, never tilts away from the word.
          expect(transform).not.toMatch(/translate|rotate/)
          const scale = /scale\(([\d.]+)\)/.exec(transform)
          if (scale !== null) expect(Number(scale[1])).toBeGreaterThanOrEqual(0.5)
        }
      }
      for (const span of box.querySelectorAll('span')) {
        expect(span.style.transformOrigin).not.toBe('')
      }
    },
  )

  it('keeps the room of the line under the words while it is empty: the title is typed where it stays', () => {
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const sub = /\n\.sub \{([^}]*)\}/.exec(plain)?.[1] ?? ''
    expect(sub).toMatch(/min-block-size: 1lh/)
  })

  it('writes the line under « Joyeux Halloween » in lantern orange', () => {
    const sub = /data-moment-kind='halloween'\] \.sub \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(sub).toContain('color: var(--fx-sortilege-lantern)')
  })
})

/** Every `background` that paints `kind`'s veil: its own rules and any selector list that names it. */
const veilBackgrounds = (kind: string): string[] => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: string[] = []
  for (const rule of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = rule[1]!.split(',').map((one) => one.trim())
    if (!selectors.includes(`.moment[data-moment-kind='${kind}'] .veil`)) continue
    const background = /background:([\s\S]*?);/.exec(rule[2]!)?.[1]
    if (background !== undefined) out.push(background)
  }
  return out
}

/** The layers of a `background`, split on its top-level commas: the last one is painted at the bottom. */
const layersOf = (background: string): string[] => {
  const layers: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < background.length; i += 1) {
    const c = background[i]
    if (c === '(') depth += 1
    else if (c === ')') depth -= 1
    else if (c === ',' && depth === 0) {
      layers.push(background.slice(start, i))
      start = i + 1
    }
  }
  layers.push(background.slice(start))
  return layers.map((layer) => layer.trim())
}

describe('every scripted moment covers the wall with an opaque veil', () => {
  const kinds = (Object.keys(MOMENTS) as (keyof typeof MOMENTS)[]).filter(isScriptMoment)

  it('knows the seven scripted moments', () => {
    expect([...kinds].sort()).toEqual(
      ['feu', 'halloween', 'maries', 'rideau', 'sante', 'tournee', 'valentine'].sort(),
    )
  })

  it.each(kinds)(
    '%s: every rule of its veil paints an opaque bottom layer, so no tile or QR card ghosts through',
    (kind) => {
      const backgrounds = veilBackgrounds(kind)
      expect(backgrounds.length).toBeGreaterThan(0)
      for (const background of backgrounds) {
        const bottom = layersOf(background).at(-1) ?? ''
        expect(bottom).not.toMatch(/transparent/)
        expect(bottom).not.toMatch(/rgba|hsla|\/\s*[\d.]+%?\s*\)/)
      }
    },
  )
})
