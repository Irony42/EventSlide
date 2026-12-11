/**
 * Riviera, « Santé ! » (17 s, launched from the remote). The sun sinks into the sea, its glitter road
 * shimmers under it; when it touches the horizon the toast is said and the sea sprays.
 * Faithful to the « Moments » tab of `ambiances-jardin-wahou-2026-12-11`.
 */
import { sparkBurst } from '../../../lib/particles/effects'
import { glow, ring, waveGlint } from '../../../lib/particles/sprites'
import {
  between,
  createTimeline,
  groundOf,
  key,
  letters,
  prop,
  runOf,
  subIn,
  wordsOut,
} from './kit'
import type { MomentScript } from './kit'

export const SANTE_CAP = 90
/** The streaks of the glitter road under the sun. */
export const ROAD_STREAKS = 16
const SEA = ['var(--fx-riviera-glint)', 'var(--fx-riviera-foam)', 'var(--fx-riviera-sail)'] as const
const SUNSET = [
  'var(--fx-riviera-peach)',
  'var(--fx-riviera-sunset)',
  'var(--fx-riviera-gull)',
] as const

export const playSante: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, SANTE_CAP)
  const { pool, width, height, unit, rnd } = ground
  const horizon = height * 0.9

  timeline.at(0, () => {
    const sun = prop(stage.extra, {
      left: '0',
      top: '0',
      width: `${190 * unit}px`,
      height: `${190 * unit}px`,
      margin: `${-95 * unit}px 0 0 ${-95 * unit}px`,
      borderRadius: '50%',
      background:
        'radial-gradient(circle, var(--fx-riviera-gull) 0 40%, var(--fx-riviera-peach) 62%, var(--fx-riviera-sunset) 100%)',
      opacity: '0',
    })
    const startY = height * 0.34
    const endY = horizon + 70 * unit
    sun.animate?.(
      [
        key(width / 2, startY, 1, 0, 0),
        key(width / 2, startY + 8 * unit, 1, 0, 1, 0.08),
        key(width / 2, startY + (endY - startY) * 0.55, 1.08, 0, 1, 0.55),
        key(width / 2, endY, 1.18, 0, 1),
      ],
      { duration: 11_800, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'both' },
    )
    if (stage.level === 'full') {
      const halo = glow(560 * unit, 'var(--fx-riviera-sunset)')
      pool.add(
        halo,
        [
          key(width / 2, startY, 0.8, 0, 0),
          key(width / 2, startY + 80 * unit, 1, 0, 0.8, 0.15),
          key(width / 2, horizon - 20 * unit, 1.35, 0, 1, 0.75),
          key(width / 2, horizon + 70 * unit, 1.5, 0, 0),
        ],
        { duration: 12_600, easing: 'ease-in-out' },
      )
    }
  })
  timeline.at(4800, () => {
    for (let i = 0; i < ROAD_STREAKS; i += 1) {
      const y = horizon + (2 + i * 4.4) * unit
      const w = (40 + i * 11) * unit
      pool.add(
        waveGlint(w, 'var(--fx-riviera-peach)'),
        [
          key(width / 2 + between(rnd, -8, 8) * unit, y, 0.4, 0, 0),
          key(width / 2 + between(rnd, -30, 30) * unit, y, 1.1, 0, 0.95),
        ],
        {
          duration: between(rnd, 600, 1100),
          delay: i * 90,
          iterations: 9,
          easing: 'ease-in-out',
        },
      )
    }
  })
  timeline.at(7000, () => {
    letters(stage.big, stage.words.title)
    sparkBurst(pool, ground, width / 2, horizon, 30, {
      colours: SEA,
      speed: [140, 340],
      gravity: 260,
      life: [1600, 2600],
    })
    sparkBurst(pool, ground, width * 0.2, horizon, 14, {
      colours: SUNSET,
      speed: [140, 300],
      gravity: 240,
    })
    sparkBurst(pool, ground, width * 0.8, horizon, 14, {
      colours: SUNSET,
      speed: [140, 300],
      gravity: 240,
    })
    if (stage.level === 'full') {
      pool.add(
        ring(420 * unit, 'var(--fx-riviera-glint)'),
        [
          key(width / 2, height * 0.42, 0.1, 0, 0),
          key(width / 2, height * 0.42, 1.1, 0, 0.9, 0.3),
          key(width / 2, height * 0.42, 1.5, 0, 0),
        ],
        { duration: 2600, delay: 200, easing: 'ease-out' },
      )
    }
  })
  timeline.at(7900, () => subIn(stage.sub, stage.words.sub))
  timeline.at(12_500, () => {
    sparkBurst(pool, ground, width / 2, horizon, 24, {
      colours: SEA,
      speed: [120, 300],
      gravity: 260,
    })
  })
  timeline.at(15_000, () => wordsOut(stage, 900))
  return runOf(timeline, ground, stage)
}
