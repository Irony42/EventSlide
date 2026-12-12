/**
 * Cabaret. Behind the photographs: two slow spotlight beams, 22 specks of gold dust, 8 star glints,
 * 48 marquee bulbs in two alternating phases, and 16 footlights breathing along the foot of the
 * wall. Every 14 to 24 s a spotlight sweeps the wall. The arrival drops a spotlight on the photo,
 * races the bulbs, flashes amber applause and throws gold confetti and corner glints.
 *
 * The beams are feathered cones (a conic gradient faded along its length), never a clipped wedge, so
 * no edge shows. The marquee is a U along the left, top and right edges of the wall (the foot row is
 * the footlights): the photographs of every layout leave that margin free, so the bulbs are never
 * cut by a tile; in the spotlight layout the photo covers the top run and the side columns stay lit.
 * The real wall carries no static garland for this look, so nothing opts in to hiding one.
 * Mock-up (the approved design): C:/src/eventslide-suivi/maquettes/ambiances-soiree-wahou-2026-12-11
 */
import { between, pickOf } from '../particles'
import { at, frame, rise } from '../effects'
import { rainOver } from './rain'
import type { Stage } from '../effects'
import { disc, glow, star4 } from '../sprites'
import type { AmbianceFx } from './types'

const BULBS = 48
const FOOTLIGHTS = 16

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

/**
 * The 48 bulbs, evenly spaced along a U: up the left edge, across the top, down the right edge. The
 * runs sit 26 mock-up pixels in from the edge, in the margin every layout leaves round the photos,
 * and stop above the footlights.
 */
const marquee = (stage: Stage): readonly { readonly x: number; readonly y: number }[] => {
  const { unit, width, height } = stage
  const inset = 26 * unit
  const foot = height - 46 * unit
  const up = foot - inset
  const across = width - 2 * inset
  const length = 2 * up + across
  return Array.from({ length: BULBS }, (_, i) => {
    const d = (i / (BULBS - 1)) * length
    if (d < up) return { x: inset, y: foot - d }
    if (d < up + across) return { x: inset + (d - up), y: inset }
    return { x: width - inset, y: inset + (d - up - across) }
  })
}

/**
 * A feathered cone of light, apex at the top centre of the node (its anchor): a conic gradient whose
 * brightness falls off smoothly to both sides, faded along its length by a mask. No clip-path, so no
 * hard edge; only the node's transform and opacity ever animate. `spread` is the half angle in degrees.
 */
export const cone = (width: number, height: number, spread: number): HTMLElement => {
  const node = document.createElement('i')
  const style = node.style
  style.position = 'absolute'
  style.left = '0'
  style.top = '0'
  style.display = 'block'
  style.pointerEvents = 'none'
  style.width = `${width.toFixed(1)}px`
  style.height = `${height.toFixed(1)}px`
  style.margin = `0 0 0 ${(-width / 2).toFixed(1)}px`
  style.transformOrigin = '50% 0'
  style.opacity = '0'
  const light = (share: number): string =>
    `color-mix(in oklch, var(--fx-cabaret-beam) ${share}%, transparent)`
  const deg = (k: number): string => `${(spread * 2 * k).toFixed(1)}deg`
  style.background = `conic-gradient(from ${(180 - spread).toFixed(1)}deg at 50% 0, transparent 0deg, ${light(6)} ${deg(0.12)}, ${light(26)} ${deg(0.28)}, ${light(62)} ${deg(0.42)}, ${light(84)} ${deg(0.5)}, ${light(62)} ${deg(0.58)}, ${light(26)} ${deg(0.72)}, ${light(6)} ${deg(0.88)}, transparent ${deg(1)}, transparent 360deg)`
  const fade = `linear-gradient(180deg, var(--fx-cabaret-beam) 0, ${light(70)} 30%, ${light(24)} 68%, transparent 100%)`
  style.maskImage = fade
  style.setProperty('-webkit-mask-image', fade)
  return node
}

/** A round marquee lamp: a bright heart, a warm rim, and (full only) a halo. */
export const lamp = (size: number, halo: boolean): HTMLElement => {
  const node = document.createElement('i')
  const style = node.style
  style.position = 'absolute'
  style.left = '0'
  style.top = '0'
  style.display = 'block'
  style.pointerEvents = 'none'
  style.width = `${size.toFixed(1)}px`
  style.height = `${size.toFixed(1)}px`
  style.margin = `${(-size / 2).toFixed(1)}px 0 0 ${(-size / 2).toFixed(1)}px`
  style.borderRadius = '50%'
  style.opacity = '0'
  style.background =
    'radial-gradient(circle at 35% 30%, var(--fx-white), var(--fx-cabaret-bulb) 55%, var(--fx-cabaret-gold-deep))'
  style.boxShadow = halo
    ? `0 0 ${(size * 1.1).toFixed(1)}px ${(size * 0.35).toFixed(1)}px color-mix(in oklch, var(--fx-cabaret-amber) 75%, transparent)`
    : 'none'
  return node
}

/** A footlight: a gold half-dome on the stage edge, hottest at its foot, anchored on that foot. */
const dome = (width: number): HTMLElement => {
  const node = document.createElement('i')
  const style = node.style
  style.position = 'absolute'
  style.left = '0'
  style.top = '0'
  style.display = 'block'
  style.pointerEvents = 'none'
  style.width = `${width.toFixed(1)}px`
  style.height = `${(width * 0.5).toFixed(1)}px`
  style.margin = `${(-width * 0.5).toFixed(1)}px 0 0 ${(-width / 2).toFixed(1)}px`
  style.transformOrigin = '50% 100%'
  style.borderRadius = '100% 100% 0 0 / 100% 100% 0 0'
  style.opacity = '0'
  style.background =
    'radial-gradient(ellipse at 50% 100%, var(--fx-cabaret-footlight) 0 22%, var(--fx-cabaret-gold-hot) 42%, color-mix(in oklch, var(--fx-cabaret-amber) 55%, transparent) 68%, transparent 80%)'
  return node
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
      const node = cone(620 * unit, 1000 * unit, 15)
      const x = spec.x * width
      const top = -70 * unit
      if (moving)
        beams.add(
          node,
          [
            frame(at(x, top, 1, spec.a0), 0.5),
            frame(at(x, top, 1, spec.a1), 0.7),
            frame(at(x, top, 1, spec.a0), 0.5),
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
        node.style.opacity = '0.5'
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
      const node = lamp(15 * unit, level === 'full')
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
        const node = dome(44 * unit)
        const x = 60 * unit + (i + 0.5) * run
        const y = height - 22 * unit
        const lit = (s: number): string =>
          `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(1, ${s})`
        if (moving)
          foot.add(node, [frame(lit(0.7), 0.4), frame(lit(1.15), 1, 0.5), frame(lit(0.7), 0.4)], {
            duration: 5400,
            delay: -i * 300,
            iterations: Infinity,
            easing: 'ease-in-out',
          })
        else {
          node.style.transform = lit(1)
          node.style.opacity = '0.85'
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
          const top = -70 * unit
          spot.add(
            cone(700 * unit, 900 * unit, 17),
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
  fire: (ctx) => {
    const { front, stage, level, area } = ctx
    const { unit, width, height } = stage
    const full = level === 'full'
    const k = full ? 1 : 0.5
    let drawn = 0
    const note = (added: unknown): void => {
      if (added !== null) drawn += 1
    }
    // A spotlight comes to rest on the photo.
    const cx = ((area.x0 + area.x1) / 2) * width
    const top = -70 * unit
    note(
      front.add(
        cone(560 * unit, 1200 * unit, 11),
        [
          frame(at(cx, top, 1, -30), 0),
          frame(at(cx, top, 1, -3), 1, 0.2),
          frame(at(cx, top, 1, 3), 0.95, 0.75),
          frame(at(cx, top, 1, 28), 0),
        ],
        { duration: 3000, easing: 'ease-in-out' },
      ),
    )
    if (full) {
      // The pool of light the spotlight leaves on the photo.
      const cy = ((area.y0 + area.y1) / 2) * height
      const pool = (s: number): string =>
        `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) scale(${s.toFixed(2)}, ${(s * 0.5).toFixed(2)})`
      const lit = glow(560 * unit, 'var(--fx-cabaret-gold-hot)')
      lit.style.mixBlendMode = 'screen'
      note(
        front.add(
          lit,
          [
            frame(pool(0.6), 0),
            frame(pool(1.2), 0.95, 0.2),
            frame(pool(1.25), 0.7, 0.75),
            frame(pool(1.3), 0),
          ],
          { duration: 3000, easing: 'ease-in-out' },
        ),
      )
      // An amber flash on the photograph, not over the wall: a full-layer wash tinted every other tile
      // (art review 12/12). A filled glow, as wide as the photograph allows.
      const span = Math.min((area.x1 - area.x0) * width, (area.y1 - area.y0) * height) / 1.3
      note(
        front.add(
          glow(span, 'var(--fx-cabaret-amber)'),
          [frame(at(cx, cy, 0.7), 0), frame(at(cx, cy, 1.2), 0.85, 0.1), frame(at(cx, cy, 1.3), 0)],
          { duration: 1400, easing: 'ease-out' },
        ),
      )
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
    drawn += rainOver(ctx, Math.round(32 * k), CONFETTI, 900)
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
