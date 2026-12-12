import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import type { FxAmbiance, FxLevel } from '../../../lib/particles/particles'
import { MOMENTS, type ScriptMomentKind } from '../../../lib/wallMoments'
import { FEU_CAP } from '../moments/feu'
import { HALLOWEEN_CAP } from '../moments/halloween'
import { MARIES_CAP } from '../moments/maries'
import { RIDEAU_CAP } from '../moments/rideau'
import { SANTE_CAP } from '../moments/sante'
import { TOURNEE_CAP } from '../moments/tournee'
import { VALENTINE_CAP } from '../moments/valentine'
import { ANNOUNCE_AFTER_MS, ENTER_MS, WallMoment } from './WallMoment'
import css from './WallMoment.module.css?raw'

const CASES: readonly [ScriptMomentKind, FxAmbiance, number][] = [
  ['tournee', 'guinguette', TOURNEE_CAP],
  ['sante', 'riviera', SANTE_CAP],
  ['maries', 'noces', MARIES_CAP],
  ['rideau', 'cabaret', RIDEAU_CAP],
  ['feu', 'bivouac', FEU_CAP],
  ['halloween', 'sortilege', HALLOWEEN_CAP],
  ['valentine', 'billetdoux', VALENTINE_CAP],
]
const NOW = 1_800_000_000_000

const moment = (
  kind: ScriptMomentKind,
  ambiance: FxAmbiance,
  level: FxLevel = 'full',
  elapsedMs = 0,
) => (
  <LocaleProvider initialLocale="fr">
    <WallMoment
      window={{ kind, startMs: NOW - elapsedMs, lengthMs: MOMENTS[kind].lengthMs }}
      now={() => Date.now()}
      ambiance={ambiance}
      level={level}
    />
  </LocaleProvider>
)

const show = (
  kind: ScriptMomentKind,
  ambiance: FxAmbiance,
  level: FxLevel = 'full',
  elapsedMs = 0,
) => render(moment(kind, ambiance, level, elapsedMs))

/** Hides or shows the tab the way a browser does: `document.hidden`, then `visibilitychange`. */
const setTabHidden = (hidden: boolean): void => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

/** The props a script has on its stage now. */
const propsOn = (container: HTMLElement): number =>
  container.querySelector('[data-moment-props]')!.children.length

describe('WallMoment', () => {
  const animations = useFakeAnimate()
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
    // `setTabHidden` shadows jsdom's getter on the instance; dropping it gives the prototype's back.
    Reflect.deleteProperty(document, 'hidden')
  })

  describe.each(CASES)('%s', (kind, ambiance, cap) => {
    it('draws on its own layers, never more nodes than its cap, whatever the second', () => {
      const { container } = show(kind, ambiance)
      const root = container.querySelector('[data-wall-moment]')
      expect(root).toHaveAttribute('data-wall-moment', kind)
      expect(root).toHaveAttribute('data-moment-ambiance', ambiance)
      let most = 0
      for (let ms = 0; ms <= MOMENTS[kind].lengthMs; ms += 250) {
        act(() => vi.advanceTimersByTime(250))
        most = Math.max(most, container.querySelector('[data-fx-layer="moment"]')!.children.length)
        animations.finishAll()
      }
      expect(most).toBeGreaterThan(0)
      expect(most).toBeLessThanOrEqual(cap)
    })

    it('writes its words and tells a screen reader once they are due', () => {
      const { container } = show(kind, ambiance)
      // The region is there, empty, as the moment mounts: even the host's moments, whose words are due
      // at once, fill it a little later, or the sentence would often not be announced.
      expect(screen.getByRole('status')).toHaveTextContent('')
      act(() => vi.advanceTimersByTime(MOMENTS[kind].lengthMs - 2_000))
      expect(screen.getByRole('status')).toHaveTextContent(fr.wall.moments.say[kind])
      expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull()
    })

    it('joins late: a screen opened 9 s in starts with the moment already under way', () => {
      const { container } = show(
        kind,
        ambiance,
        'full',
        Math.min(9_000, MOMENTS[kind].lengthMs - 2_000),
      )
      expect(animations.started.length).toBeGreaterThan(0)
      expect(container.querySelector('[data-wall-moment]')).not.toBeNull()
    })

    it('stops everything when it unmounts', () => {
      const { unmount } = show(kind, ambiance)
      act(() => vi.advanceTimersByTime(3_000))
      unmount()
      const before = animations.started.length
      act(() => vi.advanceTimersByTime(20_000))
      expect(animations.started.length).toBe(before)
    })

    it('under reduced motion moves nothing: the words only, once due', () => {
      const { container } = show(kind, ambiance, 'static')
      act(() => vi.advanceTimersByTime(MOMENTS[kind].leadMs + 1))
      expect(animations.started).toHaveLength(0)
      expect(container.querySelector('[data-fx-layer="moment"]')!.children).toHaveLength(0)
      expect(container.querySelector('h2')).toHaveTextContent(fr.wall.moments.title[kind])
    })
  })

  it('fills the live region of a host moment once it has been in the page a moment (maries)', () => {
    show('maries', 'noces')
    const region = screen.getByRole('status')
    expect(region).toHaveTextContent('')
    act(() => vi.advanceTimersByTime(ANNOUNCE_AFTER_MS))
    expect(screen.getByRole('status')).toBe(region)
    expect(region).toHaveTextContent(fr.wall.moments.say.maries)
  })

  it.each(['maries', 'rideau', 'halloween'] as const)(
    'a run started again mid-moment (%s, tab shown again) draws one set of props and does not fade in again',
    (kind) => {
      const ambiance = CASES.find(([key]) => key === kind)![1]
      const into = 6_000
      // What one run alone has on its stage at that second.
      const alone = show(kind, ambiance, 'full', into)
      const expected = propsOn(alone.container)
      alone.unmount()
      expect(expected).toBeGreaterThan(0)

      const fadesIn = (): number =>
        animations.started.filter(
          ({ keyframes, timing }) =>
            timing.duration === ENTER_MS &&
            keyframes.length === 2 &&
            keyframes[0]?.['opacity'] === 0 &&
            keyframes[1]?.['opacity'] === 1,
        ).length
      const { container, rerender } = show(kind, ambiance, 'full')
      expect(fadesIn()).toBe(1)
      act(() => vi.advanceTimersByTime(into))
      setTabHidden(true)
      setTabHidden(false)
      rerender(moment(kind, ambiance, 'full'))
      expect(propsOn(container)).toBe(expected)
      expect(fadesIn()).toBe(1)
    },
  )

  it('keeps the still words when the budget falls to its last rung mid-moment', () => {
    const { container, rerender } = show('maries', 'noces', 'full')
    act(() => vi.advanceTimersByTime(6_000))
    rerender(moment('maries', 'noces', 'static'))
    expect(container.querySelector('h2')).toHaveTextContent(fr.wall.moments.title.maries)
    expect(propsOn(container)).toBe(0)
  })

  it.each(['sante', 'tournee', 'rideau', 'maries', 'feu', 'halloween'])(
    'gives the %s moment its own room, not the generic dim',
    (kind) => {
      expect(css).toMatch(new RegExp(String.raw`data-moment-kind='${kind}'\]\s+\.veil`))
    },
  )

  it('shows no veil before the words are due when nothing may move (Halloween’s clock)', () => {
    const { container } = show('halloween', 'sortilege', 'static')
    expect(container.querySelector('[data-wall-moment]')).toBeNull()
    // The live region is already there, empty: it is announced when the sentence arrives.
    expect(screen.getByRole('status')).toHaveTextContent('')
  })

  it('keeps the same live region when the words come due, so the sentence is announced', () => {
    const { container } = show('halloween', 'sortilege', 'static')
    const region = screen.getByRole('status')
    act(() => {
      vi.advanceTimersByTime(MOMENTS.halloween.leadMs + 10)
    })
    expect(screen.getByRole('status')).toBe(region)
    expect(region).toHaveTextContent(fr.wall.moments.say.halloween)
    expect(container.querySelector('[data-wall-moment]')).not.toBeNull()
  })
})
