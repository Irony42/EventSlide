/**
 * Billet doux on a guest's phone: three warm bokehs breathing, four hearts rising slowly, five petals
 * falling, all behind the text. The hanging hearts at the top are the page's own: nothing is added
 * there. The send: nine hearts rise from the middle of the screen.
 *
 * Mock-up: ambiances-telephones-wahou-2026-12-11 (decor/billetdoux.js). Caps: 3 + 4 + 5 ambient,
 * 16 in a burst.
 */
import { between, pickOf } from '../particles'
import { at, frame } from '../effects'
import { bokeh, heart, petal } from '../sprites'
import type { AmbianceFx } from '../ambiances/types'
import { fallLoop, hang, riseLoop } from './kit'

const HEARTS = [
  'var(--fx-billetdoux-pink)',
  'var(--fx-billetdoux-heart)',
  'var(--fx-billetdoux-heart-light)',
] as const
const PETALS = [
  'var(--fx-billetdoux-petal)',
  'var(--fx-billetdoux-pink)',
  'var(--fx-billetdoux-petal-light)',
] as const

export const billetdouxGuestFx = {
  ambient: { bokeh: 3, hearts: 4, petals: 5 },
  palette: [],
  burst: 16,
  createAmbient: ({ stage, moving, rnd, pool }) => {
    const { width, height } = stage
    const bokehs = pool('bokeh')
    for (let i = 0; i < bokehs.cap; i += 1) {
      const x = between(rnd, 40, width - 30)
      const y = between(rnd, 180, height - 60)
      const d = between(rnd, 7, 13) * 1000
      hang(
        bokehs,
        bokeh(between(rnd, 60, 130), 'var(--fx-billetdoux-blush)'),
        moving,
        { x, y, opacity: 0.22 },
        {
          frames: [
            frame(at(x, y, 0.92), 0.09, 0),
            frame(at(x, y, 1.1), 0.22, 0.5),
            frame(at(x, y, 0.92), 0.09, 1),
          ],
          duration: d,
          delay: -rnd() * d,
        },
      )
    }
    const hearts = pool('hearts')
    for (let i = 0; i < hearts.cap; i += 1) {
      const x = between(rnd, 20, width - 30)
      const size = between(rnd, 14, 26)
      const loop = riseLoop(
        stage,
        x,
        size,
        between(rnd, -40, 40),
        between(rnd, 0.3, 0.55),
        between(rnd, 22, 36),
      )
      hang(
        hearts,
        heart(size, pickOf(rnd, HEARTS)),
        moving,
        { x, y: between(rnd, 200, 800), opacity: 0.4 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
    const petals = pool('petals')
    for (let i = 0; i < petals.cap; i += 1) {
      const x = between(rnd, 20, width - 20)
      const loop = fallLoop(
        stage,
        x,
        between(rnd, 30, 80),
        between(rnd, 300, 420),
        between(rnd, 0.5, 0.85),
        between(rnd, 14, 24),
      )
      hang(
        petals,
        petal(between(rnd, 14, 22), pickOf(rnd, PETALS)),
        moving,
        { x, y: between(rnd, 100, 780), opacity: 0.65, rotate: between(rnd, 0, 360) },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd, height } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = 0
    const y0 = height * 0.66
    for (let i = 0; i < Math.round(9 * k); i += 1) {
      const x0 = centre.x + between(rnd, -90, 90)
      const phase = between(rnd, 0, 6)
      const amp = between(rnd, 14, 30)
      const rise = between(rnd, 240, 420)
      const size = between(rnd, 14, 28)
      const frames: Keyframe[] = []
      for (let s = 0; s <= 7; s += 1) {
        const t = s / 7
        frames.push(
          frame(
            at(x0 + Math.sin(phase + t * 6) * amp, y0 - rise * t, 0.3 + 0.7 * t),
            t === 0
              ? 0
              : t < 0.1
                ? 0.9
                : t < 0.6
                  ? 0.8
                  : t < 1
                    ? 0.9 * (1 - ((t - 0.6) / 0.4) * 0.85)
                    : 0,
            t,
          ),
        )
      }
      if (
        front.add(heart(size, pickOf(rnd, HEARTS)), frames, {
          duration: between(rnd, 2200, 3200),
          delay: between(rnd, 0, 700),
          easing: 'cubic-bezier(.2,.7,.3,1)',
        }) !== null
      )
        drawn += 1
    }
    return drawn
  },
} as const satisfies AmbianceFx
