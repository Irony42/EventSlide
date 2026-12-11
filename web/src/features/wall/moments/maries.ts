/**
 * Noces, « Vive les mariés » (18 s, launched from the remote). Two gold rings glide in from the sides and
 * lock together, rise and shrink; the words come up in a storm of petals kept to the two sides of the
 * wall (never over the photograph in the middle), with fountains of gold at the feet.
 * Faithful to the « Moments » tab of `ambiances-soiree-wahou-2026-12-11`.
 */
import { ring as ringSprite, petal } from '../../../lib/particles/sprites'
import { sparkBurst } from '../../../lib/particles/effects'
import {
  between,
  createTimeline,
  groundOf,
  key,
  letters,
  pickOf,
  prop,
  runOf,
  subIn,
  wordsOut,
} from './kit'
import type { MomentScript } from './kit'

export const MARIES_CAP = 110
/** The petal showers fall on these two bands of the wall, as fractions of its width. */
export const PETAL_BANDS = [
  [0.01, 0.27],
  [0.73, 0.99],
] as const
const GOLD_WHITE = [
  'var(--fx-noces-petal)',
  'var(--fx-noces-blush)',
  'var(--fx-noces-gold)',
] as const
const PETALS = [
  'var(--fx-noces-petal)',
  'var(--fx-noces-petal-rose)',
  'var(--fx-noces-blush-deep)',
] as const

export const playMaries: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, MARIES_CAP)
  const { pool, width, height, unit, rnd } = ground
  const ringSize = 110 * unit
  const rings: HTMLElement[] = []

  timeline.at(500, () => {
    for (const side of [-1, 1] as const) {
      const node = prop(stage.extra, {
        left: '0',
        top: '0',
        width: `${ringSize}px`,
        height: `${ringSize}px`,
        margin: `${-ringSize / 2}px 0 0 ${-ringSize / 2}px`,
        borderRadius: '50%',
        border: `${6 * unit}px solid var(--fx-noces-gold)`,
        boxSizing: 'border-box',
        boxShadow: '0 0 24px var(--fx-noces-gold)',
      })
      rings.push(node)
      const x = width / 2 + side * (ringSize * 0.5)
      const y = height * 0.36
      node.animate?.(
        [
          key(x + side * width * 0.6, y, 1, side * 90, 1),
          key(x, y, 1, 0, 1, 0.7),
          key(x, y - 118 * unit, 0.55, 0, 1),
        ],
        { duration: 2700, easing: 'cubic-bezier(.2,.75,.2,1)', fill: 'both' },
      )
    }
  })
  timeline.at(2700, () => {
    pool.add(
      ringSprite(ringSize, 'var(--fx-noces-gold)'),
      [key(width / 2, height * 0.36, 0.5, 0, 0.9), key(width / 2, height * 0.36, 4.4, 0, 0)],
      { duration: 2200, easing: 'ease-out' },
    )
    sparkBurst(pool, ground, width / 2, height * 0.36, 30, {
      colours: GOLD_WHITE,
      speed: [90, 240],
      life: [1800, 3000],
      gravity: 60,
    })
  })
  timeline.at(3000, () => letters(stage.big, stage.words.title, { step: 80 }))
  timeline.at(4700, () => subIn(stage.sub, stage.words.sub))
  // The petal storm, in batches, on the two side bands only.
  for (let k = 0; k < 26; k += 1) {
    timeline.at(3000 + k * 520, () => {
      for (const [from, to] of PETAL_BANDS) {
        const count = stage.level === 'full' ? 4 : 2
        for (let i = 0; i < count; i += 1) {
          const x = width * between(rnd, from, to)
          const size = between(rnd, 14, 26) * unit
          const sway = between(rnd, -60, 60) * unit
          const turn = between(rnd, 300, 720)
          pool.add(
            petal(size, pickOf(rnd, PETALS)),
            [
              key(x, -30 * unit, 1, 0, 0),
              key(x + sway * 0.3, height * 0.08, 1, turn * 0.1, 1, 0.06),
              key(x + sway, height + 40 * unit, 1, turn, 0.9),
            ],
            { duration: between(rnd, 4200, 5600), delay: between(rnd, 0, 400), easing: 'linear' },
          )
        }
      }
    })
  }
  // Fountains of gold from both feet.
  for (let k = 0; k < 10; k += 1) {
    timeline.at(3000 + k * 1300, () => {
      for (const x of [0.04, 0.96]) {
        sparkBurst(pool, ground, width * x, height * 0.96, 8, {
          colours: GOLD_WHITE,
          speed: [260, 380],
          life: [2400, 3400],
          gravity: 150,
        })
      }
    })
  }
  timeline.at(16_300, () => {
    wordsOut(stage, 800)
    rings.forEach((node) =>
      node.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 800, fill: 'forwards' }),
    )
  })
  return runOf(timeline, ground, stage)
}
