/**
 * Bivouac on a guest's phone: ten stars twinkling in the margins, the firelight breathing in
 * the bottom-left corner, six embers rising along the sides. The send: a small salvo of sparks and
 * streaks leaps from the middle of the screen.
 *
 * Mock-up: ambiances-telephones-wahou-2026-12-11 (decor/bivouac.js). Caps: 10 + 6 + 1 ambient (the
 * fire glow is dropped at half), 14 in a burst.
 */
import { between, pickOf } from '../particles'
import { at, frame, type Stage } from '../effects'
import { disc, ember, glow, star4, streak } from '../sprites'
import type { AmbianceFx } from '../ambiances/types'
import { TOP_FRINGE, hang, laneX, riseLoop } from './kit'

const HOT = [
  'var(--fx-bivouac-hot)',
  'var(--fx-bivouac-spark)',
  'var(--fx-bivouac-flame)',
  'var(--fx-bivouac-ember)',
] as const
const EMBERS = [
  'var(--fx-bivouac-ember)',
  'var(--fx-bivouac-flame)',
  'var(--fx-bivouac-hot)',
] as const

/** The fire's place: the bottom-left corner, half of it off the screen. */
export const fireSpot = (stage: Stage): { x: number; y: number; size: number } => ({
  x: 80,
  y: stage.height - 20,
  size: 640,
})

export const bivouacGuestFx = {
  ambient: { stars: 10, embers: 6, fire: 1 },
  palette: [],
  burst: 14,
  createAmbient: ({ stage, level, moving, rnd, pool }) => {
    const { width, height } = stage
    const stars = pool('stars')
    for (let i = 0; i < stars.cap; i += 1) {
      // The last two are the big four-point ones, the rest small round points. All keep to the margins
      // (art review 12/12: a star on the column sat on the title like a speck): the first four and the
      // big ones in the band at the top, left of the language picker, the others down the sides.
      const big = i >= stars.cap - 2
      const top = big || i < 4
      const size = big ? 11 : between(rnd, 3, 6)
      const x = top ? between(rnd, 20, width - 160) : laneX(stage, size * 0.6, i)
      const y = top
        ? between(rnd, 10, TOP_FRINGE - size * 0.6 - 2)
        : between(rnd, 60, height * 0.55)
      const peak = between(rnd, 0.45, 0.95)
      const d = between(rnd, 2.5, 6) * 1000
      const node = big
        ? star4(size, 'var(--fx-bivouac-star-blue)')
        : disc(size, 'var(--fx-bivouac-star)')
      hang(
        stars,
        node,
        moving,
        { x, y, opacity: peak },
        {
          frames: [
            frame(at(x, y, 0.7), peak * 0.15, 0),
            frame(at(x, y, 1.15), peak, 0.5),
            frame(at(x, y, 0.7), peak * 0.15, 1),
          ],
          duration: d,
          delay: -rnd() * d,
        },
      )
    }
    if (level !== 'half') {
      const fire = pool('fire')
      const spot = fireSpot(stage)
      hang(
        fire,
        glow(spot.size, 'var(--fx-bivouac-glow)'),
        moving,
        { x: spot.x, y: spot.y, opacity: 0.75 },
        {
          frames: [
            frame(at(spot.x, spot.y, 1), 0.7, 0),
            frame(at(spot.x, spot.y, 1.07), 0.95, 0.12),
            frame(at(spot.x, spot.y, 0.95), 0.6, 0.27),
            frame(at(spot.x, spot.y, 1.05), 0.9, 0.41),
            frame(at(spot.x, spot.y, 0.97), 0.66, 0.58),
            frame(at(spot.x, spot.y, 1.1), 1, 0.73),
            frame(at(spot.x, spot.y, 1), 0.7, 1),
          ],
          duration: 4100,
        },
      )
    }
    const embers = pool('embers')
    for (let i = 0; i < embers.cap; i += 1) {
      // Embers climb the side margins, from the fire at the foot.
      const size = between(rnd, 5, 9)
      const sway = between(rnd, -2, 2)
      const x = laneX(stage, size / 2 + Math.abs(sway), i)
      const loop = riseLoop(
        stage,
        x,
        size,
        sway,
        between(rnd, 0.5, 0.95),
        between(rnd, 7, 13),
        height,
      )
      hang(
        embers,
        ember(size, pickOf(rnd, EMBERS)),
        moving,
        { x, y: between(rnd, 300, 820), opacity: 0.6 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = 0
    const lob = (
      count: number,
      make: () => HTMLElement,
      speed: readonly [number, number],
      orient: boolean,
    ): void => {
      for (let i = 0; i < count; i += 1) {
        const life = between(rnd, 1100, 1900)
        const angle = between(rnd, 230, 310) * (Math.PI / 180)
        const dist = between(rnd, speed[0], speed[1]) * (life / 1000)
        const fall = 420 * (life / 1000) ** 2 * 0.5
        const dx = Math.cos(angle) * dist
        const dy = Math.sin(angle) * dist
        const pos = (t: number): [number, number] => [
          centre.x + dx * t,
          centre.y + dy * t + fall * t * t,
        ]
        const frames = [0, 0.07, 0.2, 0.4, 0.6, 0.8, 1].map((t) => {
          const [x, y] = pos(t)
          const [qx, qy] = pos(Math.min(1, t + 0.03))
          const [rx, ry] = pos(Math.max(0, t - 0.03))
          const heading = orient ? (Math.atan2(qy - ry, qx - rx) * 180) / Math.PI : 0
          return frame(
            at(x, y, 1 - 0.5 * t, heading),
            t === 0 || t === 1 ? 0 : 1 - Math.max(0, (t - 0.6) / 0.4) * 0.85,
            t,
          )
        })
        if (
          front.add(make(), frames, {
            duration: life,
            delay: between(rnd, 0, 120),
            easing: 'cubic-bezier(.2,.7,.3,1)',
          }) !== null
        )
          drawn += 1
      }
    }
    lob(
      Math.round(8 * k),
      () => streak(between(rnd, 44, 76), 4, pickOf(rnd, HOT)),
      [200, 380],
      true,
    )
    lob(Math.round(4 * k), () => ember(between(rnd, 8, 14), pickOf(rnd, HOT)), [60, 160], false)
    return drawn
  },
} as const satisfies AmbianceFx
