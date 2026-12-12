/**
 * Noces on a guest's phone: five rose petals tumbling slowly and four gold glints, in the side
 * margins, three soft lights without a rim drifting faint behind the text. The send: a lighter shower of petals along the edges (the middle of
 * the page stays clear) and a crown of gold stars.
 *
 * Mock-up: ambiances-telephones-wahou-2026-12-11 (decor/noces.js). Caps: 5 + 3 + 4 ambient, 12 + 8
 * in a burst.
 */
import { between, pickOf } from '../particles'

import { glow, petal, star4 } from '../sprites'
import type { AmbianceFx } from '../ambiances/types'
import { edgeShower, fallLoop, hang, laneX, starRing, twinkleLoop, wanderLoop } from './kit'

const PETALS = [
  'var(--fx-noces-petal)',
  'var(--fx-noces-petal-rose)',
  'var(--fx-noces-blush-deep)',
  'var(--fx-noces-blush)',
  'var(--fx-noces-petal)',
] as const
const GOLD = ['var(--fx-noces-gold)', 'var(--fx-white)'] as const

export const nocesGuestFx = {
  ambient: { petals: 5, bokeh: 3, glints: 4 },
  palette: [],
  burst: 20,
  createAmbient: ({ stage, moving, rnd, pool }) => {
    const { width, height } = stage
    const petals = pool('petals')
    for (let i = 0; i < petals.cap; i += 1) {
      // The petals fall down the side margins: on the column they landed on the words.
      const size = between(rnd, 10, 13)
      const sway = between(rnd, 1.5, 3)
      const x = laneX(stage, size * 0.62 + sway, i)
      const loop = fallLoop(stage, x, sway, between(rnd, 300, 640), 0.9, between(rnd, 9, 14))
      hang(
        petals,
        petal(size, PETALS[i % PETALS.length]!),
        moving,
        { x, y: between(rnd, 60, height - 60), opacity: 0.85, rotate: between(rnd, 0, 360) },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
    const bokehs = pool('bokeh')
    for (let i = 0; i < bokehs.cap; i += 1) {
      const x = between(rnd, 40, width - 40)
      const y = between(rnd, 60, height - 60)
      const peak = between(rnd, 0.3, 0.5)
      const loop = wanderLoop(x, y, between(rnd, -40, 40), -50, peak, between(rnd, 16, 30))
      // Soft lights without a rim, faint behind the text: a rimmed bokeh read as a stray ring.
      hang(
        bokehs,
        glow(
          between(rnd, 50, 120),
          pickOf(rnd, [
            'var(--fx-noces-bokeh)',
            'var(--fx-noces-blush)',
            'var(--fx-noces-blush-deep)',
          ] as const),
        ),
        moving,
        { x, y, opacity: peak },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
    const glints = pool('glints')
    for (let i = 0; i < glints.cap; i += 1) {
      const size = between(rnd, 9, 12)
      const x = laneX(stage, size * 0.72, i + 1)
      const y = between(rnd, 60, height - 60)
      const loop = twinkleLoop(x, y, 0.9, between(rnd, 5, 11))
      hang(
        glints,
        star4(size, pickOf(rnd, GOLD)),
        moving,
        { x, y, opacity: 0.8 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = edgeShower(
      front,
      stage,
      Math.round(10 * k),
      (i) => petal(between(rnd, 14, 20), PETALS[i % PETALS.length]!),
      { durationMs: [3000, 4400], sway: [20, 60], turns: [300, 700], delayMs: 500 },
    )
    drawn += starRing(
      front,
      stage,
      centre.x,
      Math.round(stage.height * 0.42),
      Math.round(6 * k),
      140,
      GOLD,
    )
    return drawn
  },
} as const satisfies AmbianceFx
