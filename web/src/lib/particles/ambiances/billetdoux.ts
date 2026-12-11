/**
 * Billet doux: rose velvet and love letters. Behind the photographs: hearts rising very slowly,
 * rose petals falling and turning, soft pink bokeh that breathes, and seven hearts hanging from the
 * thread at the top, each swinging at its own pace. The arrival presses the wax seal (a stamp that
 * lands with a pink ring), then hearts rise and petals fall, with a few rose glints on the frame.
 * Faithful to the approved mock-up:
 * C:/src/eventslide-suivi/maquettes/ambiances-nuit-wahou-2026-12-11 (« Ce qui bouge », Billet doux).
 *
 * NOT DONE: the mock-up's thread of little hearts and its top and foot rules are wall ornaments that
 * the wall does not draw; the hung hearts hang from their own threads, and there is no garland to hide. Level ladder: `half` keeps half of each family and
 * drops the bokeh; `static` is hearts and petals set in the decor and hearts hanging straight.
 */
import { between, pickOf } from '../particles'
import { at, frame, rise, type Stage } from '../effects'
import { bokeh, heart, petal, ring, star4, beam } from '../sprites'
import type { AmbianceFx, BurstContext } from './types'

const HEARTS = [
  'var(--fx-billetdoux-heart)',
  'var(--fx-billetdoux-pink)',
  'var(--fx-billetdoux-heart-light)',
  'var(--fx-billetdoux-seal)',
] as const
const PETALS = [
  'var(--fx-billetdoux-petal)',
  'var(--fx-billetdoux-seal)',
  'var(--fx-billetdoux-petal-light)',
  'var(--fx-billetdoux-heart-light)',
] as const
const BOKEHS = [
  'var(--fx-billetdoux-rose-gold)',
  'var(--fx-billetdoux-pink)',
  'var(--fx-billetdoux-blush)',
] as const
const HANG_X = [150, 330, 500, 690, 880, 1060, 1210] as const

/** A petal falling the height of the stage, swaying and turning; loops when `loop`. */
const fall = (
  stage: Stage,
  size: number,
  x: number,
  sway: number,
  turn: number,
  phase: number,
): Keyframe[] => {
  const { height } = stage
  const point = (t: number): string =>
    at(x + Math.sin(phase + t * 5) * sway, -size + (height + size * 2) * t, 1, Math.round(turn * t))
  return [0, 0.25, 0.5, 0.75, 1].map((t) => ({ transform: point(t), offset: t }))
}

const burst = ({ front, stage, level, area }: BurstContext): number => {
  const { rnd, unit, width, height } = stage
  const k = level === 'full' ? 1 : 0.5
  const n = (count: number): number => Math.ceil(count * k)
  const foot = area.y1 * height
  let drawn = 0
  const corner = { x: area.x1 * width - 14 * unit, y: foot - 20 * unit }

  // The wax seal presses into the frame's corner: it lands big and settles, then fades.
  const seal = heart(46 * unit, 'var(--fx-billetdoux-seal-deep)')
  if (
    front.add(
      seal,
      [
        frame(at(corner.x, corner.y, 2.6, -24), 0),
        frame(at(corner.x, corner.y, 0.88, 2), 1, 0.22),
        frame(at(corner.x, corner.y, 1.04, 0), 1, 0.34),
        frame(at(corner.x, corner.y, 1, 0), 1, 0.8),
        frame(at(corner.x, corner.y, 1, 0), 0),
      ],
      { duration: 2400, delay: 350, easing: 'cubic-bezier(.3,.9,.3,1)' },
    ) !== null
  )
    drawn += 1
  // The ring that spreads from the seal.
  if (
    front.add(
      ring(110 * unit, 'var(--fx-billetdoux-heart-light)'),
      [frame(at(corner.x, corner.y, 0.2), 0.8), frame(at(corner.x, corner.y, 1.15), 0)],
      { duration: 1100, delay: 640, easing: 'cubic-bezier(.2,.7,.3,1)' },
    ) !== null
  )
    drawn += 1

  // Hearts rise from the frame's foot, wobbling.
  for (let i = 0; i < n(22); i += 1) {
    const x0 = between(rnd, area.x0, area.x1) * width
    const phase = between(rnd, 0, Math.PI * 2)
    const lift = between(rnd, 300, 560) * unit
    const amp = between(rnd, 16, 44) * unit
    const lean = between(rnd, -24, 24)
    const point = (t: number): string =>
      at(
        x0 + Math.sin(phase + t * 6) * amp,
        foot - lift * t,
        0.3 + 0.7 * Math.min(1, t * 4),
        lean * t,
      )
    const added = front.add(
      heart(between(rnd, 14, 38) * unit, pickOf(rnd, HEARTS)),
      [0, 0.1, 0.4, 0.7, 1].map((t, index) =>
        frame(point(t), index === 0 ? 0 : index === 4 ? 0 : 0.95, t),
      ),
      { duration: between(rnd, 2400, 3800), delay: between(rnd, 0, 1100), easing: 'ease-out' },
    )
    if (added !== null) drawn += 1
  }

  // Petals fall from the top, over the whole width, in three seconds.
  for (let i = 0; i < n(26); i += 1) {
    const size = between(rnd, 14, 24) * unit
    const added = front.add(
      petal(size, pickOf(rnd, PETALS)),
      fall(
        stage,
        size,
        between(rnd, 0.05, 0.95) * width,
        between(rnd, 30, 80) * unit,
        between(rnd, 240, 640),
        between(rnd, 0, Math.PI * 2),
      ).map((key, index, all) => ({
        ...key,
        opacity: index === 0 || index === all.length - 1 ? 0 : 0.9,
      })),
      { duration: between(rnd, 2800, 4200), delay: between(rnd, 0, 900), easing: 'linear' },
    )
    if (added !== null) drawn += 1
  }

  // Rose glints on the paper's edge.
  for (let i = 0; i < n(8); i += 1) {
    const onEdge = rnd() < 0.5
    const x = onEdge
      ? between(rnd, area.x0, area.x1) * width
      : (rnd() < 0.5 ? area.x0 : area.x1) * width
    const y = onEdge
      ? (rnd() < 0.5 ? area.y0 : area.y1) * height
      : between(rnd, area.y0, area.y1) * height
    const added = front.add(
      star4(
        between(rnd, 24, 38) * unit,
        i % 2 === 0 ? 'var(--fx-billetdoux-blush)' : 'var(--fx-billetdoux-cream)',
      ),
      [
        frame(at(x, y, 0, 0), 0),
        frame(at(x, y - 10 * unit, 1, 45), 1, 0.5),
        frame(at(x, y - 10 * unit, 0, 90), 0),
      ],
      { duration: 800, delay: 300 + i * 160, easing: 'ease-in-out' },
    )
    if (added !== null) drawn += 1
  }
  return drawn
}

export const billetdouxFx = {
  // The mock-up's caps: 12 hearts, 16 petals, 9 bokeh, 7 hanging hearts (each with its thread).
  ambient: { hearts: 12, petals: 16, bokeh: 9, hung: 7, threads: 7 },
  palette: [
    '--fx-billetdoux-heart',
    '--fx-billetdoux-heart-light',
    '--fx-billetdoux-pink',
    '--fx-billetdoux-rose-gold',
    '--fx-billetdoux-blush',
    '--fx-billetdoux-petal',
    '--fx-billetdoux-petal-light',
    '--fx-billetdoux-seal',
    '--fx-billetdoux-seal-deep',
    '--fx-billetdoux-cream',
  ],
  burst: 64,
  createAmbient: ({ stage, level, moving, rnd, pool }) => {
    const { unit, width, height } = stage
    const hearts = pool('hearts')
    const petals = pool('petals')
    const hung = pool('hung')
    const threads = pool('threads')

    // Hearts rising very slowly (20 to 40 s across the wall), swaying.
    for (let i = 0; i < hearts.cap; i += 1) {
      const size = between(rnd, 14, 30) * unit
      const node = heart(size, pickOf(rnd, HEARTS))
      const x = between(rnd, 0.025, 0.975) * width
      const peak = between(rnd, 0.28, 0.55)
      if (moving)
        rise(
          hearts,
          stage,
          node,
          x,
          size,
          between(rnd, 20000, 40000),
          peak,
          between(rnd, -60, 60) * unit,
        )
      else {
        node.style.transform = at(x, between(rnd, 0.2, 0.9) * height)
        node.style.opacity = peak.toFixed(2)
        hearts.place(node)
      }
    }

    // Petals falling and turning.
    for (let i = 0; i < petals.cap; i += 1) {
      const size = between(rnd, 14, 24) * unit
      const node = petal(size, pickOf(rnd, PETALS))
      const x = between(rnd, 0.015, 0.985) * width
      const peak = between(rnd, 0.45, 0.8)
      if (moving) {
        const dur = between(rnd, 13000, 24000)
        const keys = fall(
          stage,
          size,
          x,
          between(rnd, 40, 110) * unit,
          between(rnd, -420, 420),
          between(rnd, 0, Math.PI * 2),
        ).map((key, index, all) => ({
          ...key,
          opacity: index === 0 || index === all.length - 1 ? 0 : peak,
        }))
        petals.add(node, keys, {
          duration: dur,
          delay: -rnd() * dur,
          iterations: Infinity,
          easing: 'linear',
        })
      } else {
        node.style.transform = at(
          x,
          between(rnd, 0.1, 0.9) * height,
          1,
          Math.round(between(rnd, -60, 60)),
        )
        node.style.opacity = peak.toFixed(2)
        petals.place(node)
      }
    }

    // Seven hearts hang from the thread at the top, each swinging at its own pace; straight when still.
    for (let i = 0; i < hung.cap; i += 1) {
      const x = ((HANG_X[i % HANG_X.length] ?? 640) / 1280) * width
      const length = between(rnd, 34, 78) * unit
      const top = 5 * unit
      const colour = pickOf(rnd, HEARTS.slice(0, 3))
      const thread = beam(1.8 * unit, length, 'var(--fx-billetdoux-rose-gold)')
      thread.style.background = 'var(--fx-billetdoux-rose-gold)'
      const lamp = heart(18 * unit, colour)
      const swing = between(rnd, 3, 6)
      const half = between(rnd, 3400, 5600)
      const delay = -rnd() * half * 2
      const hangAt = (a: number): string =>
        at(
          x + length * Math.sin((a * Math.PI) / 180),
          top + length * Math.cos((a * Math.PI) / 180) + 8 * unit,
          1,
          a,
        )
      const threadAt = (a: number): string => at(x, top, 1, a)
      if (moving) {
        const swingKeys = (place: (a: number) => string, opacity: number): Keyframe[] =>
          [-swing, swing, -swing].map((a, index) => frame(place(a), opacity, index / 2))
        threads.add(thread, swingKeys(threadAt, 0.8), {
          duration: half * 2,
          delay,
          iterations: Infinity,
          easing: 'ease-in-out',
        })
        hung.add(lamp, swingKeys(hangAt, 1), {
          duration: half * 2,
          delay,
          iterations: Infinity,
          easing: 'ease-in-out',
        })
      } else {
        thread.style.transform = threadAt(0)
        thread.style.opacity = '0.8'
        threads.place(thread)
        lamp.style.transform = hangAt(0)
        lamp.style.opacity = '1'
        hung.place(lamp)
      }
    }

    // Soft rosy bokeh that breathes (dropped at half: they are the glow of the decor).
    if (level !== 'full') return
    const lights = pool('bokeh')
    for (let i = 0; i < lights.cap; i += 1) {
      const size = between(rnd, 60, 170) * unit
      const x = between(rnd, 0.03, 0.97) * width
      const y = between(rnd, 0.08, 0.94) * height
      const peak = between(rnd, 0.14, 0.3)
      const dur = between(rnd, 7000, 13000)
      lights.add(
        bokeh(size, pickOf(rnd, BOKEHS)),
        [
          frame(at(x, y, 0.9), peak * 0.4),
          frame(at(x, y, 1.12), peak, 0.5),
          frame(at(x, y, 0.9), peak * 0.4),
        ],
        { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'ease-in-out' },
      )
    }
  },
  fire: burst,
} as const satisfies AmbianceFx
