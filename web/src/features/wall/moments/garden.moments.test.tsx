import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import type { FxAmbiance } from '../../../lib/particles/particles'
import { MOMENTS, type ScriptMomentKind } from '../../../lib/wallMoments'
import { WallMoment } from '../components/WallMoment'
import css from '../components/WallMoment.module.css?raw'

/**
 * Art review of 12/12 on the garden moments: the Tournée's pennants hang from a string, and the Santé's
 * sky is one smooth sunset: no stray ring around the title, no ripple of the sea above the horizon.
 */
const NOW = 1_800_000_000_000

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

describe('the garden moments', () => {
  useFakeAnimate()
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it('hangs the Tournée’s pennants from one string, and takes it down with them', () => {
    const { container, unmount } = show('tournee', 'guinguette')
    act(() => vi.advanceTimersByTime(500))
    const props = container.querySelector('[data-moment-props]')!
    const wires = props.querySelectorAll('svg path')
    expect(wires).toHaveLength(1)
    // A catenary through 24 points, one per flag and the two ends.
    expect(wires[0]!.getAttribute('d')!.split('L')).toHaveLength(24)
    unmount()
    expect(props.querySelector('svg')).toBeNull()
  })

  it('draws no thin ring around the Santé title: the sun is the only circle in the sky', () => {
    const { container } = show('sante', 'riviera')
    act(() => vi.advanceTimersByTime(9_000))
    const nodes = container.querySelectorAll<HTMLElement>('[data-wall-moment] *')
    const ringed = [...nodes].filter((n) => n.style.border.includes('solid'))
    expect(ringed).toHaveLength(0)
  })

  it('lays the Santé sea ripples on the sea only, anchored at the foot, never across the sky', () => {
    const block = /data-moment-kind='sante'\] \.veil \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(block).toContain('repeating-linear-gradient')
    // A 10 % tall layer at `0 90%` sits at 81 % of the height and streaks the sky above the horizon.
    expect(block).toMatch(/0 100% \/ 100% 10% no-repeat/)
  })
})
