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
import { WallMoment } from './WallMoment'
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

const show = (
  kind: ScriptMomentKind,
  ambiance: FxAmbiance,
  level: FxLevel = 'full',
  elapsedMs = 0,
) =>
  render(
    <LocaleProvider initialLocale="fr">
      <WallMoment
        window={{ kind, startMs: NOW - elapsedMs, lengthMs: MOMENTS[kind].lengthMs }}
        now={() => Date.now()}
        ambiance={ambiance}
        level={level}
      />
    </LocaleProvider>,
  )

describe('WallMoment', () => {
  const animations = useFakeAnimate()
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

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
      // The date moments keep quiet through their lead (a clock, an envelope); the host's speak at once.
      if (MOMENTS[kind].leadMs > 0) expect(screen.getByRole('status')).toHaveTextContent('')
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

    it('halves its cap on the half budget', () => {
      const { container } = show(kind, ambiance, 'half')
      let most = 0
      for (let ms = 0; ms <= MOMENTS[kind].lengthMs; ms += 250) {
        act(() => vi.advanceTimersByTime(250))
        most = Math.max(most, container.querySelector('[data-fx-layer="moment"]')!.children.length)
      }
      expect(most).toBeLessThanOrEqual(Math.ceil(cap / 2))
    })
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
