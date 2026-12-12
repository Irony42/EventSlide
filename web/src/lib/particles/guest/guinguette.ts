/**
 * Guinguette on a guest's phone: a warm halo breathing round each bulb of the string the page
 * already draws (six, along the top), a few fireflies in the margins. The send: the halos chase one
 * after the other, paper confetti and a few sparks leave the middle of the screen.
 *
 * Mock-up: ambiances-telephones-wahou-2026-12-11 (decor/guinguette.js). Caps: 6 halos + 5 fireflies,
 * 30 in a burst.
 */
import { between, pickOf } from '../particles'
import { at, frame, sparkBurst, type Stage } from '../effects'
import { confettiPiece, glow } from '../sprites'
import type { AmbianceFx } from '../ambiances/types'
import { hang, laneX, wanderLoop } from './kit'

const HALOS = 6
const WARM = [
  'var(--fx-guinguette-bulb)',
  'var(--fx-guinguette-bulb-hot)',
  'var(--fx-guinguette-glow)',
  'var(--fx-guinguette-bulb)',
] as const
const PAPER = [
  'var(--fx-guinguette-gingham)',
  'var(--fx-guinguette-cloth)',
  'var(--fx-guinguette-mustard)',
  'var(--fx-guinguette-firefly)',
  'var(--fx-guinguette-kraft)',
] as const

/** Where halo `i` of `of` sits: spread over the six bulbs of the page's string (fractions of 390 px). */
export const haloPoint = (stage: Stage, i: number, of: number): { x: number; y: number } => {
  const slots = [32, 96, 160, 224, 288, 352]
  const slot = slots[Math.min(slots.length - 1, Math.floor((i * slots.length) / of))]!
  return { x: (slot / 390) * stage.width, y: 25 }
}

export const guinguetteGuestFx = {
  ambient: { halos: HALOS, fireflies: 5 },
  palette: [],
  burst: 30,
  createAmbient: ({ stage, moving, rnd, pool }) => {
    const { height } = stage
    const halos = pool('halos')
    for (let i = 0; i < halos.cap; i += 1) {
      const { x, y } = haloPoint(stage, i, halos.cap)
      const d = between(rnd, 2.6, 4.4) * 1000
      hang(
        halos,
        glow(76, WARM[i % WARM.length]!),
        moving,
        { x, y, opacity: 0.5 },
        {
          frames: [
            frame(at(x, y, 0.92), 0.35, 0),
            frame(at(x, y, 1.08), 0.6, 0.16),
            frame(at(x, y, 0.88), 0.3, 0.33),
            frame(at(x, y, 1.12), 0.65, 0.52),
            frame(at(x, y, 0.94), 0.4, 0.7),
            frame(at(x, y, 0.92), 0.35, 1),
          ],
          duration: d,
          delay: -rnd() * d,
        },
      )
    }
    const flies = pool('fireflies')
    // Fireflies only wander: a still page has none.
    if (!moving) return
    // They wander up and down the side margins: a firefly on the column sat beside the title, on a
    // button's edge or at the end of a link.
    for (let i = 0; i < flies.cap; i += 1) {
      const size = between(rnd, 12, 14)
      const dx = between(rnd, -1.5, 1.5)
      const x = laneX(stage, size * 0.6 + Math.abs(dx), i)
      const y = between(rnd, 150, height - 120)
      const loop = wanderLoop(x, y, dx, between(rnd, -60, 60), 0.95, between(rnd, 14, 26))
      hang(
        flies,
        glow(size, 'var(--fx-guinguette-firefly)'),
        true,
        { x, y, opacity: 0 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd, height } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = 0
    // The halos race along the string.
    const n = Math.round(HALOS * k)
    for (let i = 0; i < n; i += 1) {
      const { x, y } = haloPoint(stage, i, n)
      if (
        front.add(
          glow(40, WARM[i % WARM.length]!),
          [
            frame(at(x, y, 0.8), 0.5),
            frame(at(x, y, 2.1), 1, 0.3),
            frame(at(x, y, 1), 0.6, 0.7),
            frame(at(x, y, 1), 0),
          ],
          { duration: 760, delay: i * 70, easing: 'ease-out' },
        ) !== null
      )
        drawn += 1
    }
    // A jet of paper from the middle of the screen, thrown up and falling back.
    const fromY = Math.round(height * 0.36) + 40
    for (let i = 0; i < Math.round(14 * k); i += 1) {
      const ang = between(rnd, -120, -60) * (Math.PI / 180)
      const power = between(rnd, 320, 620)
      const life = between(rnd, 2000, 2800)
      const T = life / 1000
      const sway = between(rnd, 14, 40)
      const spin = between(rnd, -720, 720)
      const frames: Keyframe[] = []
      for (let s = 0; s <= 8; s += 1) {
        const t = s / 8
        const tt = t * T
        const damp = (1 - Math.exp(-2.6 * tt)) / 2.6
        frames.push(
          frame(
            at(
              centre.x + Math.cos(ang) * power * damp + Math.sin(tt * 4) * sway * t,
              fromY + Math.sin(ang) * power * damp + 120 * tt * tt,
              1,
              spin * t,
            ),
            t < 0.03 ? 0 : t > 0.82 ? (1 - t) * 5.5 : 1,
            t,
          ),
        )
      }
      if (
        front.add(confettiPiece(between(rnd, 6, 10), pickOf(rnd, PAPER)), frames, {
          duration: life,
          delay: between(rnd, 0, 200),
          easing: 'linear',
        }) !== null
      )
        drawn += 1
    }
    drawn += sparkBurst(front, stage, centre.x, Math.round(height * 0.36), Math.round(8 * k), {
      colours: WARM,
      speed: [70, 190],
      size: [3, 7],
      life: [900, 1400],
      gravity: 80,
      star: 0.2,
    })
    return drawn
  },
} as const satisfies AmbianceFx
