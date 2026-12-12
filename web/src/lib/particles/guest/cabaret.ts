/**
 * Cabaret on a guest's phone: two slow spotlight beams from the top corners, seven gold motes rising
 * and three twinkles in the side margins, a row of marquee bulbs down each edge that lights in
 * turn. The send: the bulbs race, gold confetti falls along the edges and a few stars open in the
 * middle.
 *
 * Mock-up: ambiances-telephones-wahou-2026-12-11 (decor/cabaret.js). Caps: 2 + 7 + 3 + 12 ambient,
 * 16 + 8 in a burst.
 */
import { between, pickOf } from '../particles'
import { at, frame, sparkBurst, type Stage } from '../effects'
import { confettiPiece, glow, star4 } from '../sprites'
import { cone, lamp } from '../ambiances/cabaret'
import type { AmbianceFx } from '../ambiances/types'
import { edgeShower, hang, laneX, riseLoop, twinkleLoop } from './kit'

const GOLDS = [
  'var(--fx-cabaret-gold)',
  'var(--fx-cabaret-gold-hot)',
  'var(--fx-cabaret-bulb)',
  'var(--fx-cabaret-gold-deep)',
] as const

const BULBS = 12
const PER_EDGE = BULBS / 2

/** Where marquee bulb `i` hangs: six down the left edge, six down the right, in stage pixels. */
export const marqueePoint = (stage: Stage, i: number): { x: number; y: number } => {
  const left = i < PER_EDGE
  const step = (stage.height - 240) / (PER_EDGE - 1)
  return { x: left ? 7 : stage.width - 7, y: 120 + (i % PER_EDGE) * step }
}

export const cabaretGuestFx = {
  ambient: { beams: 2, dust: 7, twinkles: 3, bulbs: BULBS },
  palette: [],
  burst: 24,
  createAmbient: ({ stage, level, moving, rnd, pool }) => {
    const { width, height } = stage
    const beams = pool('beams')
    const aims = [
      { x: 0.14, a0: -22, a1: 20, d: 13 },
      { x: 0.86, a0: 22, a1: -20, d: 15 },
    ] as const
    for (const aim of aims) {
      const x = aim.x * width
      hang(
        beams,
        cone(300, 620, 15),
        moving,
        { x, y: -60, opacity: 0.3, rotate: aim.a0 },
        {
          frames: [
            frame(at(x, -60, 1, aim.a0), 0.2, 0),
            frame(at(x, -60, 1, aim.a1), 0.5, 0.5),
            frame(at(x, -60, 1, aim.a0), 0.2, 1),
          ],
          duration: aim.d * 2000,
          delay: -rnd() * aim.d * 1000,
        },
      )
    }
    const dust = pool('dust')
    for (let i = 0; i < dust.cap; i += 1) {
      // The motes rise up the side margins, past the bulbs: on the column they sat on the words.
      const size = between(rnd, 8, 12)
      const sway = between(rnd, -1.5, 1.5)
      const x = laneX(stage, size / 2 + Math.abs(sway), i)
      const loop = riseLoop(stage, x, size, sway, 0.85, between(rnd, 18, 32))
      hang(
        dust,
        glow(size, pickOf(rnd, GOLDS)),
        moving,
        { x, y: between(rnd, 60, height - 60), opacity: 0.6 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
    const twinkles = pool('twinkles')
    for (let i = 0; i < twinkles.cap; i += 1) {
      // The twinkles open in the side margins too, above the first bulb or under the last.
      const size = between(rnd, 9, 12)
      const x = laneX(stage, size * 0.72, i)
      const y = i % 2 === 0 ? between(rnd, 56, 100) : between(rnd, height - 100, height - 56)
      const loop = twinkleLoop(x, y, 0.9, between(rnd, 5, 11))
      hang(
        twinkles,
        star4(size, pickOf(rnd, GOLDS)),
        moving,
        { x, y, opacity: 0.85 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
    // The marquee: the bulbs light in two phases (half on, half dim), every 1.6 s.
    const bulbs = pool('bulbs')
    for (let i = 0; i < bulbs.cap; i += 1) {
      const { x, y } = marqueePoint(stage, i)
      const lit = i % 2 === 0
      hang(
        bulbs,
        lamp(9, level === 'full'),
        moving,
        { x, y, opacity: 0.8 },
        {
          frames: [
            frame(at(x, y), lit ? 1 : 0.22, 0),
            frame(at(x, y), lit ? 1 : 0.22, 0.49),
            frame(at(x, y), lit ? 0.22 : 1, 0.5),
            frame(at(x, y), lit ? 0.22 : 1, 0.99),
            frame(at(x, y), lit ? 1 : 0.22, 1),
          ],
          duration: 1600,
          easing: 'linear',
        },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = edgeShower(
      front,
      stage,
      Math.round(11 * k),
      (i) => confettiPiece(between(rnd, 6, 9), GOLDS[i % GOLDS.length]!),
      { durationMs: [2200, 3400], sway: [14, 40], turns: [500, 1000], delayMs: 400 },
    )
    drawn += sparkBurst(front, stage, centre.x, centre.y, Math.round(5 * k), {
      colours: GOLDS,
      speed: [60, 140],
      size: [3, 5],
      life: [800, 1200],
      gravity: 40,
      star: 1,
    })
    // The bulbs race: every other one flares.
    for (let i = 0; i < BULBS; i += level === 'full' ? 2 : 4) {
      const { x, y } = marqueePoint(stage, i)
      if (
        front.add(
          glow(30, 'var(--fx-cabaret-bulb)'),
          [frame(at(x, y, 0.6), 0.3), frame(at(x, y, 1.8), 1, 0.35), frame(at(x, y, 0.8), 0)],
          { duration: 600, delay: (i / 2) * 70 },
        ) !== null
      )
        drawn += 1
    }
    return drawn
  },
} as const satisfies AmbianceFx
