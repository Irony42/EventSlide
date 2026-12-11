/**
 * Cabaret, « Lever de rideau » (11 s, launched from the remote). The curtain closes, the announcement is
 * made, then the curtain opens on a shower of gold.
 * Faithful to the « Moments » tab of `ambiances-soiree-wahou-2026-12-11`.
 */
import { confetti, sparkBurst } from '../../../lib/particles/effects'
import { createTimeline, groundOf, letters, prop, runOf, subIn, wordsOut } from './kit'
import type { MomentScript } from './kit'

export const RIDEAU_CAP = 90
const GOLDS = [
  'var(--fx-cabaret-gold)',
  'var(--fx-cabaret-gold-hot)',
  'var(--fx-cabaret-beam)',
  'var(--fx-cabaret-confetti)',
] as const
const EASE = 'cubic-bezier(.6,.05,.3,1)'

export const playRideau: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, RIDEAU_CAP)
  const { pool, width, height } = ground
  const drapes: HTMLElement[] = []

  timeline.at(0, () => {
    for (const side of [-1, 1] as const) {
      const drape = prop(stage.extra, {
        top: '0',
        bottom: '0',
        width: '51%',
        [side === -1 ? 'left' : 'right']: '0',
        background:
          'linear-gradient(90deg, var(--fx-cabaret-curtain), color-mix(in oklch, var(--fx-cabaret-gold-deep) 28%, var(--fx-cabaret-curtain)) 50%, var(--fx-cabaret-curtain))',
        borderInline: '3px solid var(--fx-cabaret-gold-deep)',
      })
      drapes.push(drape)
      drape.animate?.([{ transform: `translateX(${side * 100}%)` }, { transform: 'none' }], {
        duration: 1100,
        easing: EASE,
        fill: 'both',
      })
    }
  })
  timeline.at(1100, () => letters(stage.big, stage.words.title, { step: 45 }))
  timeline.at(2100, () => subIn(stage.sub, stage.words.sub))
  timeline.at(4600, () => {
    wordsOut(stage, 500)
    drapes.forEach((drape, index) => {
      const side = index === 0 ? -1 : 1
      drape.animate?.([{ transform: 'none' }, { transform: `translateX(${side * 100}%)` }], {
        duration: 1900,
        easing: EASE,
        fill: 'forwards',
      })
    })
  })
  for (let k = 0; k < 4; k += 1) {
    timeline.at(4800 + k * 900, () => {
      for (const x of [0.03, 0.97]) {
        sparkBurst(pool, ground, width * x, height * 0.96, 9, {
          colours: GOLDS,
          speed: [320, 470],
          life: [2000, 2800],
          gravity: 190,
        })
      }
      confetti(pool, ground, stage.level === 'full' ? 10 : 5, GOLDS, 500)
    })
  }
  return runOf(timeline, ground, stage)
}
