/**
 * Cabaret. Behind the photographs: two slow spotlight beams, 22 specks of gold dust, 8 star glints,
 * 48 marquee bulbs round the photo area in two alternating phases, and 16 footlights breathing along
 * the foot of the wall. Every 14 to 24 s a spotlight sweeps the wall. The arrival drops a spotlight
 * on the photo, races the bulbs, flashes amber applause and throws gold confetti and corner glints.
 *
 * The real wall carries no static garland for this look, so nothing opts in to hiding one.
 * The marquee rides a rectangle round `PHOTO_AREA`, a stand-in for the main frame's box.
 * Mock-up (the approved design): C:/src/eventslide-suivi/maquettes/ambiances-soiree-wahou-2026-12-11
 */
import { between, pickOf } from '../particles'
import { at, confetti, edgeFlash, frame, rise } from '../effects'
import type { Stage } from '../effects'
import { beam, bulb, disc, glow, star4 } from '../sprites'
import type { AmbianceFx } from './types'

const BULBS = 48
const FOOTLIGHTS = 16
const MARQUEE = { x0: 0.1, x1: 0.9, y0: 0.1, y1: 0.62 } as const

const DUST = [
  'var(--fx-cabaret-gold-hot)',
  'var(--fx-cabaret-gold)',
  'var(--fx-cabaret-beam)',
  'var(--fx-cabaret-gold-deep)',
] as const
const CONFETTI = [
  'var(--fx-cabaret-confetti)',
  'var(--fx-cabaret-gold-hot)',
  'var(--fx-cabaret-gold)',
  'var(--fx-cabaret-beam)',
  'var(--fx-cabaret-gold-deep)',
  'var(--fx-cabaret-amber)',
] as const

/** The 48 bulbs, evenly spaced along the perimeter of the marquee rectangle. */
const marquee = (stage: Stage): readonly { readonly x: number; readonly y: number }[] => {
  const x0 = MARQUEE.x0 * stage.width
  const y0 = MARQUEE.y0 * stage.height
  const w = (MARQUEE.x1 - MARQUEE.x0) * stage.width
  const h = (MARQUEE.y1 - MARQUEE.y0) * stage.height
  const perimeter = 2 * (w + h)
  return Array.from({ length: BULBS }, (_, i) => {
    const d = (i / BULBS) * perimeter
    if (d < w) return { x: x0 + d, y: y0 }
    if (d < w + h) return { x: x0 + w, y: y0 + d - w }
    if (d < 2 * w + h) return { x: x0 + w - (d - w - h), y: y0 + h }
    return { x: x0, y: y0 + h - (d - 2 * w - h) }
  })
}

export const cabaretFx = {
  ambient: { beams: 2, dust: 22, sparks: 8, bulbs: BULBS, foot: FOOTLIGHTS, spot: 1 },
  /** The `--fx-cabaret-*` tokens of `tokens.css` this ambiance draws with (guarded: none orphaned, none missing). */
  palette: [
    '--fx-cabaret-gold',
    '--fx-cabaret-gold-deep',
    '--fx-cabaret-gold-hot',
    '--fx-cabaret-beam',
    '--fx-cabaret-bulb',
    '--fx-cabaret-amber',
    '--fx-cabaret-footlight',
    '--fx-cabaret-curtain',
    '--fx-cabaret-confetti',
  ],
  burst: 64,
  createAmbient: ({ stage, level, moving, rnd, pool, scheduler }) => {
    const { unit, width, height } = stage
    // Two beams (one on a low machine: the pool is halved), swinging about the top edge.
    const beams = pool('beams')
    const specs = [
      { x: 0.14, a0: -22, a1: 20, seconds: 13, phase: -3 },
      { x: 0.86, a0: 22, a1: -20, seconds: 15, phase: -9 },
    ] as const
    specs.slice(0, beams.cap).forEach((spec) => {
      const node = beam(360 * unit, 860 * unit, 'var(--fx-cabaret-beam)')
      const x = spec.x * width
      const top = -30 * unit
      if (moving)
        beams.add(
          node,
          [
            frame(at(x, top, 1, spec.a0), 0.3),
            frame(at(x, top, 1, spec.a1), 0.42),
            frame(at(x, top, 1, spec.a0), 0.3),
          ],
          {
            duration: spec.seconds * 1000,
            delay: spec.phase * 1000,
            iterations: Infinity,
            easing: 'ease-in-out',
          },
        )
      else {
        node.style.transform = at(x, top, 1, (spec.a0 + spec.a1) / 2)
        node.style.opacity = '0.3'
        beams.place(node)
      }
    })
    const dust = pool('dust')
    for (let i = 0; i < dust.cap; i += 1) {
      const size = between(rnd, 4, 10) * unit
      const node = disc(size, pickOf(rnd, DUST))
      const x = between(rnd, 0.02, 0.98) * width
      if (moving)
        rise(
          dust,
          stage,
          node,
          x,
          size,
          between(rnd, 18000, 32000),
          0.85,
          between(rnd, -60, 60) * unit,
        )
      else {
        node.style.transform = at(x, between(rnd, 0.1, 0.9) * height)
        node.style.opacity = '0.7'
        dust.place(node)
      }
    }
    // Star glints: dropped on a low machine.
    if (level !== 'half') {
      const sparks = pool('sparks')
      for (let i = 0; i < sparks.cap; i += 1) {
        const node = star4(between(rnd, 16, 30) * unit, pickOf(rnd, DUST))
        const x = between(rnd, 0.04, 0.96) * width
        const y = between(rnd, 0.05, 0.9) * height
        if (moving) {
          const dur = between(rnd, 5000, 10000)
          sparks.add(
            node,
            [
              frame(at(x, y, 0.4, 0), 0),
              frame(at(x, y, 1, 45), 1, 0.5),
              frame(at(x, y, 0.4, 90), 0),
            ],
            { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'ease-in-out' },
          )
        } else {
          node.style.transform = at(x, y, 0.8, 20)
          node.style.opacity = '0.7'
          sparks.place(node)
        }
      }
    }
    // The marquee: two phases that alternate every 0.8 s (every other bulb out at half cap).
    const bulbs = pool('bulbs')
    const every = Math.max(1, Math.ceil(BULBS / Math.max(1, bulbs.cap)))
    marquee(stage).forEach((point, i) => {
      if (i % every !== 0) return
      const node = bulb(14 * unit, 'var(--fx-cabaret-bulb)')
      if (level !== 'full') node.style.boxShadow = 'none'
      if (moving)
        bulbs.add(
          node,
          [
            frame(at(point.x, point.y), 1, 0),
            frame(at(point.x, point.y), 1, 0.49),
            frame(at(point.x, point.y), 0.35, 0.5),
            frame(at(point.x, point.y), 0.35, 1),
          ],
          {
            duration: 1600,
            delay: i % 2 === 0 ? 0 : -800,
            iterations: Infinity,
            easing: 'linear',
          },
        )
      else {
        node.style.transform = at(point.x, point.y)
        node.style.opacity = '0.9'
        bulbs.place(node)
      }
    })
    // Footlights: a glow of light, softer than the wall, breathing in a wave. Not on a low machine.
    if (level !== 'half') {
      const foot = pool('foot')
      const run = (1160 / FOOTLIGHTS) * unit
      for (let i = 0; i < Math.min(FOOTLIGHTS, foot.cap); i += 1) {
        const node = glow(40 * unit, 'var(--fx-cabaret-footlight)')
        const x = 60 * unit + (i + 0.5) * run
        const y = height - 22 * unit
        const lit = (s: number): string =>
          `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(1, ${s})`
        if (moving)
          foot.add(node, [frame(lit(0.7), 0.4), frame(lit(1.6), 1, 0.5), frame(lit(0.7), 0.4)], {
            duration: 5400,
            delay: -i * 300,
            iterations: Infinity,
            easing: 'ease-in-out',
          })
        else {
          node.style.transform = lit(1)
          node.style.opacity = '0.7'
          foot.place(node)
        }
      }
    }
    // Every 14 to 24 s a spotlight sweeps the wall.
    if (moving) {
      const spot = pool('spot')
      scheduler.every(
        () => between(rnd, 14000, 24000),
        () => {
          const x = between(rnd, 0.25, 0.8) * width
          const top = -30 * unit
          spot.add(
            beam(520 * unit, 760 * unit, 'var(--fx-cabaret-beam)'),
            [
              frame(at(x, top, 1, -36), 0),
              frame(at(x, top, 1, -6), 0.12, 0.25),
              frame(at(x, top, 1, 6), 0.11, 0.75),
              frame(at(x, top, 1, 34), 0),
            ],
            { duration: 2400, easing: 'ease-in-out' },
          )
        },
      )
    }
  },
  fire: ({ front, stage, level, area }) => {
    const { unit, width, height } = stage
    const full = level === 'full'
    const k = full ? 1 : 0.5
    let drawn = 0
    const note = (added: unknown): void => {
      if (added !== null) drawn += 1
    }
    // A spotlight comes to rest on the photo.
    const cx = ((area.x0 + area.x1) / 2) * width
    const top = -30 * unit
    note(
      front.add(
        beam(520 * unit, 860 * unit, 'var(--fx-cabaret-beam)'),
        [
          frame(at(cx, top, 1, -36), 0),
          frame(at(cx, top, 1, -6), 0.5, 0.25),
          frame(at(cx, top, 1, 6), 0.45, 0.75),
          frame(at(cx, top, 1, 34), 0),
        ],
        { duration: 3000, easing: 'ease-in-out' },
      ),
    )
    if (full) {
      drawn += edgeFlash(front, 'var(--fx-cabaret-amber)')
      // The marquee bulbs race: a flash on every third bulb in turn.
      marquee(stage).forEach((point, i) => {
        if (i % 3 !== 0) return
        note(
          front.add(
            glow(44 * unit, 'var(--fx-cabaret-gold-hot)'),
            [
              frame(at(point.x, point.y, 0.6), 0),
              frame(at(point.x, point.y, 1.6), 1, 0.3),
              frame(at(point.x, point.y, 0.9), 0),
            ],
            { duration: 700, delay: i * 45, easing: 'ease-out' },
          ),
        )
      })
    }
    drawn += confetti(front, stage, Math.round(32 * k), CONFETTI, 900)
    // Glints at the four corners of the photo area.
    const corners: readonly (readonly [number, number])[] = [
      [area.x0, area.y0],
      [area.x1, area.y0],
      [area.x0, area.y1],
      [area.x1, area.y1],
    ]
    corners.forEach(([fx, fy], c) => {
      const x = fx * width
      const y = fy * height
      for (let i = 0; i < Math.max(1, Math.round(2 * k)); i += 1) {
        note(
          front.add(
            star4(between(stage.rnd, 8, 13) * 2.4 * unit, pickOf(stage.rnd, DUST)),
            [frame(at(x, y, 0), 0), frame(at(x, y, 1.1, 45), 1, 0.5), frame(at(x, y, 0, 90), 0)],
            { duration: 900, delay: 300 + c * 120 + i * 200, easing: 'ease-in-out' },
          ),
        )
      }
    })
    return drawn
  },
} as const satisfies AmbianceFx
