/**
 * Bivouac, « Le feu s'avive » (14 s, launched from the remote). The glow and the embers swell, a flood of
 * cinders climbs from the whole foot of the wall, shooting stars cross the sky, and the words settle letter
 * by letter. Faithful to the « Moments » tab of `ambiances-nuit-wahou-2026-12-11`.
 */
import { sparkBurst } from '../../../lib/particles/effects'
import { ember, glow, streak } from '../../../lib/particles/sprites'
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

export const FEU_CAP = 120
/** An ember that has risen this share of its way fades out under the words. */
export const FEU_FADE_AFTER = 0.2
/** The shooting stars of the whole moment. */
export const SHOOTING_STARS = 8
const HOT = [
  'var(--fx-bivouac-hot)',
  'var(--fx-bivouac-flame)',
  'var(--fx-bivouac-ember)',
  'var(--fx-bivouac-glow)',
] as const

export const playFeu: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  // Embers rising from the fire under the words burn out before them (they rose a fifth of their way at
  // least): the middle of the foot stays alive instead of every ember being moved to the sides.
  const ground = groundOf(stage, FEU_CAP, timeline, { fadeAfter: FEU_FADE_AFTER })
  const { pool, width, height, unit, rnd } = ground

  timeline.at(0, () => {
    if (stage.level !== 'full') return
    pool.add(
      glow(width * 0.9, 'var(--fx-bivouac-glow)'),
      [
        key(width / 2, height, 1, 0, 0.5),
        key(width / 2, height, 1.9, 0, 1, 0.12),
        key(width / 2, height, 1.7, 0, 0.9, 0.85),
        key(width / 2, height, 1, 0, 0.5),
      ],
      { duration: 14_000, easing: 'ease-in-out' },
    )
  })
  timeline.at(700, () => letters(stage.big, stage.words.title, { step: 80 }))
  timeline.at(2200, () => subIn(stage.sub, stage.words.sub))
  let shots = 0
  for (let k = 0; k < 28; k += 1) {
    timeline.at(k * 420, () => {
      const count = stage.level === 'full' ? 7 : 4
      for (let i = 0; i < count; i += 1) {
        const x = between(rnd, 0.02, 0.98) * width
        const sway = between(rnd, -90, 90) * unit
        const rise = between(rnd, 380, 640) * unit
        pool.add(
          ember(between(rnd, 9, 16) * unit, pickOf(rnd, HOT)),
          [
            key(x, height, 0.9, 0, 0),
            key(x + sway * 0.4, height - rise * 0.35, 0.8, 0, 1, 0.15),
            key(x + sway, height - rise, 0.4, 0, 0),
          ],
          { duration: between(rnd, 2600, 3800), delay: between(rnd, 0, 300), easing: 'linear' },
        )
      }
      sparkBurst(pool, ground, between(rnd, 0.12, 0.88) * width, height * 0.97, 5, {
        colours: HOT,
        speed: [200, 420],
        life: [800, 1300],
        gravity: 480,
        star: 0,
      })
      if (k % 3 === 1 && shots < SHOOTING_STARS) {
        shots += 1
        const x = between(rnd, 0.5, 0.97) * width
        const y = between(rnd, 0.03, 0.14) * height
        const angle = Math.atan2(between(rnd, 100, 160), -between(rnd, 420, 620))
        pool.add(
          streak(300 * unit, 5.5 * unit, 'var(--fx-bivouac-star-blue)'),
          [
            key(x, y, 1, (angle * 180) / Math.PI, 0),
            key(x - 300 * unit, y + 90 * unit, 1, (angle * 180) / Math.PI, 1, 0.3),
            key(x - 560 * unit, y + 160 * unit, 0.9, (angle * 180) / Math.PI, 0),
          ],
          { duration: between(rnd, 900, 1200), easing: 'ease-in' },
        )
      }
    })
  }
  timeline.at(12_400, () => wordsOut(stage, 900))
  return runOf(timeline, ground, stage)
}
