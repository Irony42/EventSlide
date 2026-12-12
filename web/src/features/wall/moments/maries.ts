/**
 * Noces, « Vive les mariés » (18 s, launched from the remote). Two gold rings glide in from the sides and
 * lock together, rise and shrink; the words come up in a storm of petals kept to the two sides of the
 * wall (never over the photograph in the middle), with fountains of gold at the feet.
 * Faithful to the « Moments » tab of `ambiances-soiree-wahou-2026-12-11`.
 */
import { halo as softRing } from '../../../lib/particles/ambiances/noces'
import { petal } from '../../../lib/particles/sprites'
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
/** The glow behind the rings, in mock-up pixels tall; the most the ripple of the rings grows. */
export const RING_GLOW_HEIGHT = 260
export const RING_RIPPLE_SCALE = 1.4
/** The petal showers fall on these two bands of the wall, as fractions of its width. */
export const PETAL_BANDS = [
  [0.01, 0.27],
  [0.73, 0.99],
] as const
/**
 * The sparks of the rings and of the fountains: golds only. A white or blush spark is the colour of the
 * room's own blush and reads as nothing, or as a faint ring, on it (art review of 12/12).
 */
export const MARIES_SPARKS = [
  'var(--fx-noces-gold)',
  'color-mix(in oklch, var(--fx-noces-gold) 78%, var(--fx-noces-carmine))',
  'color-mix(in oklch, var(--fx-noces-gold) 82%, var(--fx-noces-petal))',
] as const
const PETALS = [
  'var(--fx-noces-burgundy)',
  'var(--fx-noces-carmine)',
  'var(--fx-noces-burgundy)',
  'var(--fx-noces-petal-rose)',
  'var(--fx-noces-blush-deep)',
] as const

export const playMaries: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, MARIES_CAP, timeline)
  const { pool, width, height, unit, rnd } = ground
  const ringSize = 190 * unit
  // Two metallic gold bands (a conic sweep from light to deep gold, cut into a ring by a mask).
  const metal = `conic-gradient(from 40deg, color-mix(in oklch, var(--fx-noces-gold) 45%, var(--fx-noces-petal)), var(--fx-noces-gold) 25%, color-mix(in oklch, var(--fx-noces-gold) 62%, var(--fx-noces-carmine)) 45%, color-mix(in oklch, var(--fx-noces-gold) 70%, var(--fx-noces-petal)) 70%, color-mix(in oklch, var(--fx-noces-gold) 45%, var(--fx-noces-petal)))`
  const cut = `radial-gradient(closest-side, transparent calc(100% - ${(16 * unit).toFixed(1)}px), var(--fx-noces-gold) calc(100% - ${(15 * unit).toFixed(1)}px))`
  const rings: HTMLElement[] = []
  // Where the locked rings come to rest, above the words.
  const restY = height * 0.36 - 118 * unit

  timeline.at(0, () => {
    // A pale glow behind the rings only: it ends above the title's line, so no letter still to be
    // written ever sits under a blob (art review 12/12: a halo in the middle hid the typing).
    const glowSize = { w: 520 * unit, h: RING_GLOW_HEIGHT * unit }
    const halo = prop(stage.extra, {
      left: `${(width / 2 - glowSize.w / 2).toFixed(1)}px`,
      top: `${(restY - glowSize.h / 2).toFixed(1)}px`,
      width: `${glowSize.w.toFixed(1)}px`,
      height: `${glowSize.h.toFixed(1)}px`,
      borderRadius: '50%',
      background:
        'radial-gradient(closest-side, var(--fx-noces-petal), color-mix(in oklch, var(--fx-noces-petal) 45%, transparent) 45%, transparent)',
    })
    halo.setAttribute('data-moment-glow', '')
    halo.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 1400, delay: 2400, fill: 'both' })
  })
  timeline.at(500, () => {
    for (const side of [-1, 1] as const) {
      const node = prop(stage.extra, {
        left: '0',
        top: '0',
        width: `${ringSize}px`,
        height: `${ringSize}px`,
        margin: `${-ringSize / 2}px 0 0 ${-ringSize / 2}px`,
        borderRadius: '50%',
        background: metal,
        maskImage: cut,
        filter:
          stage.level === 'full'
            ? `drop-shadow(0 ${6 * unit}px ${10 * unit}px color-mix(in oklch, var(--fx-noces-burgundy) 30%, transparent))`
            : '',
      })
      node.style.setProperty('-webkit-mask-image', cut)
      rings.push(node)
      const x = width / 2 + side * (ringSize * 0.17)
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
    // The ripple of the rings locking: on the rings, small and quick, gone before the typing reaches
    // the middle of the title.
    pool.add(
      softRing(ringSize, 'var(--fx-noces-gold)'),
      [key(width / 2, restY, 0.4, 0, 0.7), key(width / 2, restY, RING_RIPPLE_SCALE, 0, 0)],
      { duration: 900, easing: 'ease-out' },
    )
    sparkBurst(pool, ground, width / 2, restY, 30, {
      colours: MARIES_SPARKS,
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
          colours: MARIES_SPARKS,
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
