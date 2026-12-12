/**
 * Cabaret, « Lever de rideau » (11 s, launched from the remote). The curtain closes, the announcement is
 * made, then the curtain opens: the veil lifts on the wall (its bulbs, its footlights), two soft spotlights
 * sweep the room, an amber flash passes and the two foot corners fire gold.
 * Faithful to the « Moments » tab of `ambiances-soiree-wahou-2026-12-11`: there the veil leaves with the
 * words (`m-on` removed at 4.6 s); here the script fades it itself, or the wall would stay hidden to the end.
 */
import { cone } from '../../../lib/particles/ambiances/cabaret'
import { at, confetti, edgeFlash, frame, sparkBurst } from '../../../lib/particles/effects'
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
/** The curtain opens at 4.6 s; the veil is gone by the time it is half way. */
const OPEN_MS = 4600
const VEIL_OUT_MS = 1300
/** The room stays dark while the first half of the opening shows it: no card or tile glimpsed in the gap. */
const VEIL_LAG_MS = 1000
/** The words leave as the curtain opens; they are gone by then. */
const WORDS_OUT_MS = 500
/**
 * The gold and the paper fly once the words are gone, never over them: until then the particles keep clear
 * of the words, and the whole stage is theirs after.
 */
export const RIDEAU_WORDS_GONE_MS = OPEN_MS + WORDS_OUT_MS

export const playRideau: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, RIDEAU_CAP, timeline, { wordsUntilMs: RIDEAU_WORDS_GONE_MS })
  const { pool, width, height, unit } = ground
  const drapes: HTMLElement[] = []
  // The veil is the stage's previous sibling (WallMoment.tsx): the room behind the curtain.
  const veil = stage.extra.previousElementSibling as HTMLElement | null
  const px = (value: number): string => `${(value * unit).toFixed(2)}px`
  // Velvet: folds of dark and lit gold-brown, two periods that never line up (so no corrugated look), shaded
  // at the head, the foot and, darker still, along the outer edge where the cloth falls away from the light.
  const velvet = (side: -1 | 1, shade: string): string =>
    `linear-gradient(${side === -1 ? 90 : 270}deg, color-mix(in oklch, var(--fx-cabaret-curtain) 92%, transparent), transparent 22%), linear-gradient(180deg, color-mix(in oklch, var(--fx-cabaret-curtain) 82%, transparent), transparent 24%, transparent 74%, color-mix(in oklch, var(--fx-cabaret-curtain) 86%, transparent)), repeating-linear-gradient(90deg, transparent 0 ${px(33)}, color-mix(in oklch, var(--fx-cabaret-gold-deep) 26%, transparent) ${px(52)}, transparent ${px(83)}), repeating-linear-gradient(90deg, var(--fx-cabaret-curtain) 0 ${px(13)}, color-mix(in oklch, var(--fx-cabaret-gold-deep) 20%, var(--fx-cabaret-curtain)) ${px(27)}, color-mix(in oklch, var(--fx-cabaret-gold-deep) 40%, var(--fx-cabaret-curtain)) ${px(37)}, color-mix(in oklch, var(--fx-cabaret-gold-deep) 8%, var(--fx-cabaret-curtain)) ${px(55)}), ${shade}`

  timeline.at(0, () => {
    for (const side of [-1, 1] as const) {
      const drape = prop(stage.extra, {
        top: '0',
        bottom: '0',
        width: '51%',
        [side === -1 ? 'left' : 'right']: '0',
        background: velvet(side, 'var(--fx-cabaret-curtain)'),
        boxShadow: `0 0 ${px(60)} var(--fx-cabaret-curtain)`,
      })
      // The gold seam where the drapes meet, a child of its drape so it travels with it. It is there while the
      // curtain closes, goes out before the words are up (it ran through the title) and leaves a faint
      // fringe on the edge that opens, never a hard line.
      const seam = prop(drape, {
        top: '0',
        bottom: '0',
        width: px(9),
        [side === -1 ? 'right' : 'left']: '0',
        background: `linear-gradient(${side === -1 ? 270 : 90}deg, color-mix(in oklch, var(--fx-cabaret-gold) 90%, transparent), color-mix(in oklch, var(--fx-cabaret-gold-deep) 25%, transparent) 40%, transparent)`,
      })
      seam.animate?.(
        [
          { opacity: 1, offset: 0 },
          { opacity: 1, offset: 900 / OPEN_MS },
          { opacity: 0, offset: 1500 / OPEN_MS },
          { opacity: 0, offset: 1 },
        ],
        { duration: OPEN_MS, fill: 'both' },
      )
      seam.animate?.([{ opacity: 0 }, { opacity: 0.55 }], {
        duration: 500,
        delay: OPEN_MS,
        fill: 'forwards',
      })
      drapes.push(drape)
      drape.animate?.([{ transform: `translateX(${side * 100}%)` }, { transform: 'none' }], {
        duration: 1100,
        easing: EASE,
        fill: 'both',
      })
    }
    // A warm halo behind the announcement.
    const halo = prop(stage.extra, {
      left: '15%',
      top: '15%',
      width: '70%',
      height: '60%',
      borderRadius: '50%',
      zIndex: '1',
      background:
        'radial-gradient(closest-side, color-mix(in oklch, var(--fx-cabaret-amber) 45%, transparent), color-mix(in oklch, var(--fx-cabaret-amber) 12%, transparent) 60%, transparent)',
    })
    halo.animate?.(
      [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }],
      { duration: OPEN_MS + 500, easing: 'ease-in-out', fill: 'forwards' },
    )
  })
  timeline.at(1100, () => letters(stage.big, stage.words.title, { step: 45 }))
  timeline.at(2100, () => subIn(stage.sub, stage.words.sub))
  timeline.at(OPEN_MS, () => {
    wordsOut(stage, WORDS_OUT_MS)
    veil?.animate?.(
      [
        { opacity: 1 },
        { opacity: 1, offset: VEIL_LAG_MS / (VEIL_LAG_MS + VEIL_OUT_MS) },
        { opacity: 0 },
      ],
      {
        duration: VEIL_LAG_MS + VEIL_OUT_MS,
        easing: 'ease-in',
        fill: 'forwards',
      },
    )
    drapes.forEach((drape, index) => {
      const side = index === 0 ? -1 : 1
      drape.animate?.([{ transform: 'none' }, { transform: `translateX(${side * 100}%)` }], {
        duration: 1900,
        easing: EASE,
        fill: 'forwards',
      })
    })
    // Two soft spotlights sweep the room, and an amber flash goes through it.
    for (const [x, from, to] of [
      [0.22, -34, 20],
      [0.78, 34, -20],
    ] as const) {
      const cx = x * width
      const top = -70 * unit
      pool.add(
        cone(700 * unit, 1000 * unit, 16),
        [
          frame(at(cx, top, 1, from), 0),
          frame(at(cx, top, 1, (from + to) / 2), 0.6, 0.3),
          frame(at(cx, top, 1, to), 0),
        ],
        { duration: 3600, delay: x < 0.5 ? 400 : 900, easing: 'ease-in-out' },
      )
    }
    if (stage.level === 'full') edgeFlash(pool, 'var(--fx-cabaret-amber)', 300)
  })
  for (let k = 0; k < 4; k += 1) {
    timeline.at(RIDEAU_WORDS_GONE_MS + k * 900, () => {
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
