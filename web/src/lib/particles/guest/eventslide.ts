/**
 * EventSlide on a guest's phone: two violet veils drifting behind the page, six twinkles and three
 * motes of dust rising in the side margins, a string of four bulbs along the very top (two swags,
 * kept off the title). The send: a crown of stars and a small spray from the middle, and the four bulbs flare.
 *
 * Mock-up: C:/src/eventslide-suivi/maquettes/ambiances-telephones-wahou-2026-12-11 (decor/eventslide.js).
 * Caps are the note's: 2 + 6 + 3 + 4 ambient, 22 in a burst.
 */
import { between, pickOf } from '../particles'
import { at, frame, sparkBurst, type Stage } from '../effects'
import { bulb, glow, star4 } from '../sprites'
import type { AmbianceFx } from '../ambiances/types'
import { hang, laneX, riseLoop, starRing, twinkleLoop, wanderLoop } from './kit'

const LILAC = [
  'var(--fx-eventslide-lilac)',
  'var(--fx-eventslide-lavender)',
  'var(--fx-eventslide-orchid)',
  'var(--fx-white)',
] as const
const BRAND = [
  'var(--fx-eventslide-violet)',
  'var(--fx-eventslide-lilac)',
  'var(--fx-eventslide-orchid)',
  'var(--fx-eventslide-mauve)',
  'var(--fx-eventslide-lavender)',
  'var(--fx-eventslide-indigo)',
] as const

const BULBS = 4

/** Where bulb `k` of the string hangs: two swags of two, along the top edge, in stage pixels. */
export const garlandPoint = (stage: Stage, k: number): { x: number; y: number } => {
  const swags = 2
  const per = BULBS / swags
  const span = stage.width / swags
  const swag = Math.floor(k / per)
  const t = ((k % per) + 1) / (per + 1)
  return { x: swag * span + span * t, y: 6 + 2 * 12 * t * (1 - t) + 4 }
}

export const eventslideGuestFx = {
  ambient: { veils: 2, sparkles: 6, dust: 3, bulbs: BULBS },
  palette: [],
  burst: 22,
  createAmbient: ({ stage, moving, rnd, pool }) => {
    const { width, height } = stage
    const veils = pool('veils')
    const veilTones = ['var(--fx-eventslide-violet)', 'var(--fx-eventslide-indigo)'] as const
    const at0 = [
      [0.22, 0.3],
      [0.8, 0.5],
    ] as const
    for (let i = 0; i < 2; i += 1) {
      const [fx, fy] = at0[i]!
      const x = fx * width
      const y = fy * height
      hang(
        veils,
        glow(560, veilTones[i]!),
        moving,
        { x, y, opacity: 0.4 },
        {
          frames: [
            frame(at(x - 60, y + 30, 0.9, 0), 0.26, 0),
            frame(at(x + 80, y - 40, 1.15, 14), 0.5, 0.5),
            frame(at(x - 60, y + 30, 0.9, 0), 0.26, 1),
          ],
          duration: (41 + i * 12) * 1000,
          delay: -rnd() * 20000,
        },
      )
    }
    // Twinkles and dust keep to the side margins: on the column they sat on the title and the buttons.
    const sparkles = pool('sparkles')
    for (let i = 0; i < sparkles.cap; i += 1) {
      const size = between(rnd, 9, 13)
      const x = laneX(stage, size * 0.72, i)
      const y = between(rnd, 60, height - 60)
      const peak = between(rnd, 0.7, 0.95)
      const loop = twinkleLoop(x, y, peak, between(rnd, 5, 11))
      hang(
        sparkles,
        star4(size, pickOf(rnd, LILAC)),
        moving,
        { x, y, opacity: peak },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
    const dust = pool('dust')
    for (let i = 0; i < dust.cap; i += 1) {
      const size = between(rnd, 9, 13)
      const sway = between(rnd, -1.5, 1.5)
      const x = laneX(stage, size / 2 + Math.abs(sway), i + 1)
      const loop = riseLoop(stage, x, size, sway, 0.8, between(rnd, 34, 60))
      hang(
        dust,
        glow(size, pickOf(rnd, LILAC)),
        moving,
        { x, y: between(rnd, 60, height - 60), opacity: 0.6 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
    const bulbs = pool('bulbs')
    for (let k = 0; k < bulbs.cap; k += 1) {
      const { x, y } = garlandPoint(stage, k)
      const tone = BRAND[k % BRAND.length]!
      const node = bulb(9, tone)
      hang(
        bulbs,
        node,
        moving,
        { x, y, opacity: 0.9 },
        {
          ...wanderLoop(x, y, 0, 0, 1, 3.2),
          delay: -k * 700,
        },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = starRing(front, stage, centre.x, centre.y, Math.round(8 * k), 150, LILAC)
    drawn += sparkBurst(front, stage, centre.x, centre.y, Math.round(6 * k), {
      colours: [...BRAND, 'var(--fx-eventslide-spark)'],
      speed: [80, 200],
      size: [3, 7],
      life: [900, 1400],
      gravity: 100,
      star: 0.5,
    })
    // The string flares one bulb after the next.
    for (let i = 0; i < BULBS; i += 1) {
      const { x, y } = garlandPoint(stage, i)
      if (
        front.add(
          glow(20, BRAND[i % BRAND.length]!),
          [frame(at(x, y, 0.8), 0.3), frame(at(x, y, 2.2), 1, 0.3), frame(at(x, y, 0.9), 0)],
          { duration: 700, delay: i * 60 + between(rnd, 0, 20) },
        ) !== null
      )
        drawn += 1
    }
    return drawn
  },
} as const satisfies AmbianceFx
