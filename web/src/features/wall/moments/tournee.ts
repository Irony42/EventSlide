/**
 * Guinguette, « Tournée générale » (17 s, launched from the remote). Pennants drop onto a string above
 * the wall and swing; the words pop in; three volleys of paper and sparks go off, one every 3.6 s.
 * Faithful to the « Moments » tab of `ambiances-jardin-wahou-2026-12-11`.
 */
import { sparkBurst, confetti } from '../../../lib/particles/effects'
import { pennant } from '../../../lib/particles/sprites'
import {
  between,
  createTimeline,
  groundOf,
  key,
  letters,
  pickOf,
  runOf,
  subIn,
  wordsOut,
} from './kit'
import type { MomentScript } from './kit'

export const TOURNEE_CAP = 110
/** The pennants on the string: 21, as in the mock-up. */
export const PENNANTS = 21
const COLOURS = [
  'var(--fx-guinguette-gingham)',
  'var(--fx-guinguette-cloth)',
  'var(--fx-guinguette-mustard)',
  'var(--fx-guinguette-kraft)',
  'var(--fx-guinguette-bulb-hot)',
] as const
const SPARKS = [
  'var(--fx-guinguette-bulb)',
  'var(--fx-guinguette-bulb-hot)',
  'var(--fx-guinguette-spark)',
] as const

export const playTournee: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, TOURNEE_CAP)
  const { pool, width, height, unit, rnd } = ground

  timeline.at(0, () => {
    for (let i = 0; i < PENNANTS; i += 1) {
      const t = (i + 1.5) / 23
      const x = width * t
      const y = (16 + 4 * 36 * t * (1 - t)) * unit
      const swing = (k: number): number => (k % 2 === 1 ? 1 : -1) * (13 - k) * 1.1
      const swings = Array.from({ length: 10 }, (_, k) =>
        key(x, y, 1, swing(k + 1), 1, 0.05 + (k + 1) * 0.08),
      )
      pool.add(
        pennant(22 * unit, pickOf(rnd, COLOURS)),
        [key(x, y - 180 * unit, 1, 0, 0), key(x, y, 1, 0, 1, 0.05), ...swings, key(x, y, 1, 0, 0)],
        { duration: 12_500, delay: i * 55, easing: 'ease-in-out' },
      )
    }
  })
  timeline.at(900, () => letters(stage.big, stage.words.title))
  timeline.at(2100, () => subIn(stage.sub, stage.words.sub))
  for (const [index, ms] of [1600, 5200, 8800].entries()) {
    timeline.at(ms, () => {
      const paper = stage.level === 'full' ? 22 : 12
      confetti(pool, ground, paper, undefined, 900)
      for (const x of [0.02, 0.98]) {
        sparkBurst(pool, ground, width * x, height * 0.96, 12, {
          colours: SPARKS,
          speed: [300, 520],
          life: [1800, 2800],
          gravity: 220,
        })
      }
      sparkBurst(pool, ground, width / 2, height * between(rnd, 0.3, 0.4), 14, {
        colours: SPARKS,
        speed: [120, 300],
        gravity: 120,
      })
      if (index > 0)
        sparkBurst(pool, ground, width * between(rnd, 0.2, 0.8), height * 0.2, 10, {
          colours: SPARKS,
        })
    })
  }
  timeline.at(12_400, () => wordsOut(stage, 900))
  return runOf(timeline, ground, stage)
}
