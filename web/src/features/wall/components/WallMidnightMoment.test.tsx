import { render, screen } from '@testing-library/react'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import type { FxAmbiance, FxLevel } from '../../../lib/particles/particles'
import { frameAtOffset } from '../midnightMoment'
import { FINALE_CAPS, playFinale } from '../momentFinale'
import { seeded } from '../../../lib/particles/particles'
import { WallMidnightMoment } from './WallMidnightMoment'

const show = (
  ambiance: FxAmbiance,
  offsetMs: number,
  level: FxLevel = 'full',
  kind: 'newYear' | 'christmas' = ambiance === 'minuit' || ambiance === 'champagne'
    ? 'newYear'
    : 'christmas',
) => {
  const frame = frameAtOffset(kind, offsetMs, 2027)
  if (frame === null) throw new Error('outside the window')
  return render(
    <LocaleProvider initialLocale="fr">
      <WallMidnightMoment frame={frame} ambiance={ambiance} level={level} />
    </LocaleProvider>,
  )
}

describe('WallMidnightMoment', () => {
  const animations = useFakeAnimate()

  it('prints the countdown digit, and says nothing to a screen reader yet', () => {
    const { container } = show('minuit', -3000)
    expect(container.querySelector('[data-moment-digit="3"]')).toHaveTextContent('3')
    expect(screen.getByRole('status')).toHaveTextContent('')
    expect(container.firstElementChild).toHaveAttribute('data-moment-step', 'countdown')
  })

  it('wishes the new year with the year, and tells a screen reader once', () => {
    const { container } = show('champagne', 500)
    expect(container).toHaveTextContent(fr.wall.momentNewYear)
    expect(container.querySelector('[data-moment-year="2027"]')).toHaveTextContent('2027')
    expect(screen.getByRole('status')).toHaveTextContent(fr.wall.momentNewYearSay(2027))
    expect(container.querySelector('[aria-hidden="true"] h2')).not.toBeNull()
  })

  it('shows the clock of Christmas Eve, then « Joyeux Noël » without a year', () => {
    const { container, unmount } = show('veillee', -2000)
    expect(container.querySelector('[data-moment-clock="23:59:58"]')).not.toBeNull()
    expect(container).toHaveTextContent(fr.wall.momentClock)
    unmount()
    const next = show('flocons', 100)
    expect(next.container).toHaveTextContent(fr.wall.momentChristmas)
    expect(next.container.querySelector('[data-moment-year]')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(fr.wall.momentChristmasSay)
  })

  it('animates, and draws a finale behind the greeting, at level full', () => {
    const { container } = show('minuit', 100)
    expect(animations.started.length).toBeGreaterThan(5)
    expect(container.querySelector('[data-fx-layer="moment"]')!.children.length).toBeGreaterThan(0)
  })

  it.each(['static', 'off'] as const)(
    'moves nothing and draws no finale at level %s: the words are simply there',
    (level) => {
      const { container } = show('minuit', 100, level)
      expect(animations.started).toHaveLength(0)
      expect(container.querySelector('[data-fx-layer="moment"]')!.children).toHaveLength(0)
      expect(container).toHaveTextContent(fr.wall.momentNewYear)
    },
  )

  it('removes its nodes when it leaves', () => {
    const { container, unmount } = show('champagne', 100)
    const layer = container.querySelector('[data-fx-layer="moment"]')!
    expect(layer.children.length).toBeGreaterThan(0)
    unmount()
    expect(layer.children).toHaveLength(0)
  })
})

describe('playFinale', () => {
  useFakeAnimate()

  it.each(['minuit', 'champagne', 'veillee', 'flocons'] as const)(
    'never holds more nodes than its cap in %s, over a whole greeting',
    (ambiance) => {
      vi.useFakeTimers()
      const layer = document.createElement('div')
      document.body.appendChild(layer)
      const finale = playFinale(ambiance, layer, 'full', seeded(7))
      expect(finale.cap).toBe(FINALE_CAPS[ambiance])
      act(() => {
        vi.advanceTimersByTime(20_000)
      })
      expect(finale.peak()).toBeGreaterThan(0)
      expect(finale.peak()).toBeLessThanOrEqual(finale.cap)
      expect(layer.children.length).toBeLessThanOrEqual(finale.cap)
      finale.stop()
      expect(layer.children).toHaveLength(0)
      layer.remove()
    },
  )

  it('halves its cap at level half and draws nothing at static', () => {
    expect(playFinale('minuit', document.createElement('div'), 'half').cap).toBe(
      Math.ceil(FINALE_CAPS.minuit / 2),
    )
    const layer = document.createElement('div')
    expect(playFinale('minuit', layer, 'static').cap).toBe(0)
    expect(layer.children).toHaveLength(0)
  })
})
