/**
 * Sortilège on a guest's phone: two low banks of violet mist drifting, a warm halo flickering behind
 * each lantern of the page's own string, six fireflies in the side margins. The send: a swirl of
 * twelve embers turns in the middle of the screen.
 *
 * Mock-up: ambiances-telephones-wahou-2026-12-11 (decor/sortilege.js). Caps: 2 + 4 + 6 ambient,
 * 14 in a burst.
 */
import { between, pickOf } from '../particles'
import { at, frame, type Stage } from '../effects'
import { disc, ember, glow } from '../sprites'
import type { AmbianceFx } from '../ambiances/types'
import { hang, laneX, wanderLoop } from './kit'

const LANTERNS = 4
const EMBERS = [
  'var(--fx-sortilege-ember)',
  'var(--fx-sortilege-lantern)',
  'var(--fx-sortilege-lantern-hot)',
  'var(--fx-sortilege-lavender)',
  'var(--fx-sortilege-firefly-pale)',
] as const

/** Where lantern `i` of the page's string hangs: evenly along the top, as fractions of the width. */
export const lanternPoint = (stage: Stage, i: number, of = LANTERNS): { x: number; y: number } => ({
  x: ((i + 0.5) / of) * stage.width,
  y: 21,
})

/**
 * A halo wider than high, for a lantern or a bank of mist. Its light is an ellipse fitted to the box
 * and gone before the box's edge: the round glow it was cut from is still strong where a box five
 * times wider than high stops, and each bank of mist drew a hard curved rim across the phone, a
 * band over the medallion and another under the buttons (art review 12/12).
 */
export const oval = (width: number, height: number, colour: string): HTMLElement => {
  const node = glow(width, colour)
  node.style.height = `${height}px`
  node.style.margin = `${-height / 2}px 0 0 ${-width / 2}px`
  node.style.background = `radial-gradient(closest-side, ${colour} 0%, color-mix(in oklch, ${colour} 45%, transparent) 40%, transparent 100%)`
  return node
}

export const sortilegeGuestFx = {
  ambient: { mist: 2, lanterns: LANTERNS, fireflies: 6 },
  palette: [],
  burst: 14,
  createAmbient: ({ stage, moving, rnd, pool }) => {
    const { width, height } = stage
    const mist = pool('mist')
    for (let i = 0; i < mist.cap; i += 1) {
      const y = i === 0 ? height * 0.36 : height * 0.7
      const dir = i === 0 ? -1 : 1
      const x = width / 2
      const peak = i === 0 ? 0.2 : 0.22
      hang(
        mist,
        oval(1000, 190, 'var(--fx-sortilege-mist)'),
        moving,
        { x, y, opacity: peak },
        {
          frames: [
            frame(`translate3d(${x + dir * -110}px, ${y}px, 0)`, peak, 0),
            frame(`translate3d(${x + dir * 110}px, ${y - 14}px, 0) scale(1, 1.15)`, peak, 0.5),
            frame(`translate3d(${x + dir * -110}px, ${y}px, 0)`, peak, 1),
          ],
          duration: (40 + i * 12) * 2000,
          delay: -i * 9000,
        },
      )
    }
    const lamps = pool('lanterns')
    for (let i = 0; i < lamps.cap; i += 1) {
      const { x, y } = lanternPoint(stage, i, lamps.cap)
      const d = (3.1 + i * 0.6) * 1000
      hang(
        lamps,
        oval(96, 52, 'var(--fx-sortilege-lantern)'),
        moving,
        { x, y, opacity: 0.45 },
        {
          frames: [
            frame(at(x, y), 0.3, 0),
            frame(at(x, y), 0.6, 0.11),
            frame(at(x, y), 0.28, 0.24),
            frame(at(x, y), 0.55, 0.38),
            frame(at(x, y), 0.35, 0.51),
            frame(at(x, y), 0.65, 0.69),
            frame(at(x, y), 0.4, 0.84),
            frame(at(x, y), 0.3, 1),
          ],
          duration: d,
          delay: -i * 900,
          easing: 'linear',
        },
      )
    }
    const flies = pool('fireflies')
    for (let i = 0; i < flies.cap; i += 1) {
      // They wander up and down the side margins: on the column they sat on « Bienvenue », on a field
      // and on the button.
      const size = between(rnd, 7, 10)
      const dx = between(rnd, -1.5, 1.5)
      const x = laneX(stage, size * 0.6 + Math.abs(dx), i)
      const y = between(rnd, 160, height - 140)
      const loop = wanderLoop(x, y, dx, between(rnd, -70, 70), 1, between(rnd, 14, 24))
      hang(
        flies,
        disc(
          size,
          i % 3 === 0 ? 'var(--fx-sortilege-firefly-pale)' : 'var(--fx-sortilege-firefly)',
        ),
        moving,
        { x, y, opacity: 0.85 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd, height } = stage
    const k = level === 'full' ? 1 : 0.5
    const n = Math.round(12 * k)
    const cy = height * 0.6
    let drawn = 0
    for (let i = 0; i < n; i += 1) {
      const a0 = between(rnd, 0, 6.28)
      const radius = between(rnd, 70, 140)
      const turns = between(rnd, 0.8, 1.2)
      const frames: Keyframe[] = []
      for (let s = 0; s <= 8; s += 1) {
        const t = s / 8
        const r = radius * (1 - (1 - t) ** 2)
        const a = a0 + turns * 6.28 * t
        frames.push(
          frame(
            at(centre.x + Math.cos(a) * r, cy + Math.sin(a) * r * 0.6 - 50 * t, 0.4 + 0.6 * t),
            t === 0 || t === 1 ? 0 : t < 0.6 ? 0.95 : 0.95 * (1 - ((t - 0.6) / 0.4) * 0.85),
            t,
          ),
        )
      }
      if (
        front.add(ember(between(rnd, 12, 20), pickOf(rnd, EMBERS)), frames, {
          duration: between(rnd, 1500, 2300),
          delay: i * 40,
          easing: 'cubic-bezier(.2,.7,.3,1)',
        }) !== null
      )
        drawn += 1
    }
    return drawn
  },
} as const satisfies AmbianceFx
