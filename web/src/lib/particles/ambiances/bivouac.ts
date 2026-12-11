/**
 * Bivouac: a blue night over a fire bed. Behind the photographs: twinkling stars (small and big),
 * one fire glow that flickers, two pale columns of smoke, a row of coals pulsing at the foot of the
 * wall, embers rising and swaying, and every 13 to 21 s a shooting star. The arrival is a crackle
 * of sparks from the foot of the frame, two warm flares from the fire bed, slow big embers and star
 * glints on the frame's edge. Faithful to the approved mock-up:
 * C:/src/eventslide-suivi/maquettes/ambiances-nuit-wahou-2026-12-11 (« Ce qui bouge », Bivouac).
 *
 * No static garland to hide: the mock-up draws none. Level ladder: `half` keeps half of each family
 * and drops the glow, the smoke and the flares; `static` is a fixed starry sky, lit coals and embers
 * frozen at mid-height.
 */
import { between, jitterMs, pickOf } from '../particles'
import { at, frame, rise, type Stage } from '../effects'
import { disc, ember, glow, star4, streak, waveGlint } from '../sprites'
import type { Pool } from '../particles'
import type { AmbianceFx, BurstContext } from './types'

const STARS = 54
const BIG_STAR_EVERY = 7

const EMBERS = [
  'var(--fx-bivouac-cinder)',
  'var(--fx-bivouac-ember)',
  'var(--fx-bivouac-spark)',
  'var(--fx-bivouac-flame)',
] as const
const HOT = [
  'var(--fx-bivouac-hot)',
  'var(--fx-bivouac-spark)',
  'var(--fx-bivouac-flame)',
  'var(--fx-bivouac-glow)',
  'var(--fx-bivouac-ember)',
] as const

interface Crackle {
  readonly spreadX: number
  readonly speed: readonly [number, number]
  readonly size: readonly [number, number]
  readonly gravity: number
  readonly life: readonly [number, number]
  /** Degrees, 270 is straight up. */
  readonly angle: readonly [number, number]
  readonly delay: number
  readonly jitter: number
  readonly kind: 'streak' | 'ember'
}

/** `count` sparks leaving (cx, base) in a fan, each a short ballistic arc; returns the nodes drawn. */
const crackle = (
  pool: Pool,
  stage: Stage,
  cx: number,
  base: number,
  count: number,
  o: Crackle,
): number => {
  const { rnd, unit } = stage
  let drawn = 0
  for (let i = 0; i < count; i += 1) {
    const life = between(rnd, o.life[0], o.life[1])
    const deg = between(rnd, o.angle[0], o.angle[1])
    const rad = (deg * Math.PI) / 180
    const dist = between(rnd, o.speed[0], o.speed[1]) * unit * (life / 1000)
    const dx = Math.cos(rad) * dist
    const dy = Math.sin(rad) * dist
    const fall = o.gravity * unit * (life / 1000) ** 2 * 0.5
    const x = cx + between(rnd, -o.spreadX, o.spreadX) * unit
    const size = between(rnd, o.size[0], o.size[1]) * unit
    const colour = pickOf(rnd, HOT)
    const heading = Math.round(Math.atan2(dy + fall, dx) * (180 / Math.PI))
    const node = o.kind === 'streak' ? streak(size, 2.6 * unit, colour) : ember(size * 2.6, colour)
    const turn = o.kind === 'streak' ? heading : 0
    const done = pool.add(
      node,
      [
        frame(at(x, base, 1, turn), 0),
        frame(at(x + dx * 0.25, base + dy * 0.25 + fall * 0.06, 1, turn), 1, 0.08),
        frame(at(x + dx * 0.65, base + dy * 0.65 + fall * 0.42, 0.8, turn), 0.9, 0.55),
        frame(at(x + dx, base + dy + fall, 0.45, turn), 0),
      ],
      { duration: life, delay: o.delay + between(rnd, 0, o.jitter), easing: 'ease-out' },
    )
    if (done !== null) drawn += 1
  }
  return drawn
}

const shoot = (pool: Pool, stage: Stage): void => {
  const { rnd, unit, width, height } = stage
  const x = between(rnd, 520, 1180) * (width / 1280)
  const y = between(rnd, 20, 150) * (height / 720)
  const dx = -between(rnd, 380, 520) * unit
  const dy = between(rnd, 120, 190) * unit
  const heading = Math.round(Math.atan2(dy, dx) * (180 / Math.PI))
  pool.add(
    streak(150 * unit, 2.4 * unit, 'var(--fx-bivouac-star-blue)'),
    [
      frame(at(x, y, 1, heading), 0),
      frame(at(x + dx * 0.2, y + dy * 0.2, 1, heading), 1, 0.15),
      frame(at(x + dx, y + dy, 0.9, heading), 0),
    ],
    { duration: between(rnd, 900, 1300), easing: 'ease-in' },
  )
}

const burst = ({ front, stage, level, area, centre }: BurstContext): number => {
  const { rnd, unit, width, height } = stage
  // `half` keeps every kind of effect but draws half of each, so the burst still reads as a fire.
  const k = level === 'full' ? 1 : 0.5
  const n = (count: number): number => Math.ceil(count * k)
  const base = area.y1 * height
  const cx = centre.x
  const reach = ((area.x1 - area.x0) * width) / (2 * unit)
  let drawn = 0
  // The crackle: streaks and sparks from the foot of the frame, in two quick waves.
  drawn += crackle(front, stage, cx, base, n(22), {
    spreadX: reach * 0.8,
    speed: [420, 820],
    size: [50, 100],
    gravity: 520,
    life: [900, 1600],
    angle: [235, 305],
    delay: 0,
    jitter: 220,
    kind: 'streak',
  })
  drawn += crackle(front, stage, cx, base - 6 * unit, n(16), {
    spreadX: reach * 0.8,
    speed: [120, 340],
    size: [14, 24],
    gravity: 90,
    life: [1200, 2200],
    angle: [230, 310],
    delay: 150,
    jitter: 600,
    kind: 'ember',
  })
  drawn += crackle(front, stage, cx, base, n(14), {
    spreadX: reach * 0.85,
    speed: [320, 640],
    size: [44, 80],
    gravity: 480,
    life: [1000, 1600],
    angle: [200, 340],
    delay: 420,
    jitter: 300,
    kind: 'streak',
  })
  // Two warm flares wash up from the fire bed.
  if (level === 'full') {
    const y = Math.min(height, base + 40 * unit)
    for (let i = 0; i < 2; i += 1) {
      const added = front.add(
        glow(820 * unit, 'var(--fx-bivouac-glow)'),
        [
          frame(at(cx, y, 0.35), 0),
          frame(at(cx, y - 30 * unit, 0.9), 0.62, 0.45),
          frame(at(cx, y - 60 * unit, 1.25), 0),
        ],
        { duration: 1900, delay: i * 350, easing: 'ease-out' },
      )
      if (added !== null) drawn += 1
    }
  }
  // Big embers float up from the frame's foot, slowly, in front: the slow tail of the arrival.
  for (let i = 0; i < n(14); i += 1) {
    const x0 = between(rnd, area.x0, area.x1) * width
    const sway = between(rnd, -50, 50) * unit
    const phase = between(rnd, 0, Math.PI * 2)
    const lift = between(rnd, 260, 520) * unit
    const wob = 30 * unit
    const y0 = base - 8 * unit
    const colour = pickOf(rnd, HOT)
    const point = (t: number): string =>
      at(x0 + Math.sin(phase + t * 5) * wob + sway * t, y0 - lift * t, 1 - 0.55 * t)
    const added = front.add(
      ember(between(rnd, 9, 15) * 3 * unit, colour),
      [
        frame(point(0), 0),
        frame(point(0.1), 0.95, 0.1),
        frame(point(0.5), 0.95, 0.5),
        frame(point(1), 0),
      ],
      { duration: between(rnd, 2400, 3600), delay: between(rnd, 100, 800), easing: 'linear' },
    )
    if (added !== null) drawn += 1
  }
  // Star glints on the frame's edge.
  for (let i = 0; i < n(6); i += 1) {
    const y = (rnd() < 0.5 ? area.y0 : area.y1) * height
    const x = between(rnd, area.x0, area.x1) * width
    const added = front.add(
      star4(between(rnd, 22, 34) * unit, 'var(--fx-bivouac-hot)'),
      [
        frame(at(x, y, 0, 0), 0),
        frame(at(x, y - 8 * unit, 1, 45), 1, 0.5),
        frame(at(x, y - 8 * unit, 0, 90), 0),
      ],
      { duration: 800, delay: 250 + i * 190, easing: 'ease-in-out' },
    )
    if (added !== null) drawn += 1
  }
  return drawn
}

export const bivouacFx = {
  // The mock-up's caps: 54 stars, 14 coals + 28 embers, one fire glow, two smokes, one shooting star
  // at a time (the mock-up's pool of 4 is more than one streak at a time ever needs).
  ambient: { stars: STARS, coals: 14, embers: 28, glow: 1, smoke: 2, shoot: 1 },
  palette: [
    '--fx-bivouac-star',
    '--fx-bivouac-star-blue',
    '--fx-bivouac-ember',
    '--fx-bivouac-flame',
    '--fx-bivouac-glow',
    '--fx-bivouac-spark',
    '--fx-bivouac-hot',
    '--fx-bivouac-cinder',
    '--fx-bivouac-smoke',
  ],
  burst: 76,
  createAmbient: ({ stage, level, moving, rnd, pool, scheduler }) => {
    const { unit, width, height } = stage
    const full = level === 'full'
    const stars = pool('stars')
    const coals = pool('coals')
    const embers = pool('embers')

    // Stars: a few big four-point ones among many small round ones, each on its own twinkle.
    for (let i = 0; i < stars.cap; i += 1) {
      const big = i % BIG_STAR_EVERY === 3
      const colour = i % 4 === 1 ? 'var(--fx-bivouac-star-blue)' : 'var(--fx-bivouac-star)'
      const node = big
        ? star4(between(rnd, 9, 14) * 2 * unit, colour)
        : disc(between(rnd, 1.6, 3.4) * 3 * unit, colour)
      node.style.left = `${(between(rnd, 0.01, 0.99) * 100).toFixed(1)}%`
      node.style.top = `${(between(rnd, 0.01, big ? 0.46 : i % 3 === 0 ? 0.65 : 0.27) * 100).toFixed(1)}%`
      const peak = between(rnd, 0.45, 0.95)
      if (moving) {
        const dur = between(rnd, big ? 3500 : 2500, big ? 7000 : 6000)
        stars.add(node, [{ opacity: peak * 0.25 }, { opacity: peak }, { opacity: peak * 0.25 }], {
          duration: dur,
          delay: -rnd() * dur,
          iterations: Infinity,
          easing: 'ease-in-out',
        })
      } else {
        node.style.opacity = peak.toFixed(2)
        stars.place(node)
      }
    }

    // Coals: a row of flat embers on the ground that pulse.
    for (let i = 0; i < coals.cap; i += 1) {
      const node = waveGlint(between(rnd, 70, 150) * unit, 'var(--fx-bivouac-flame)')
      node.style.left = `${(((i + 0.5) / coals.cap) * 100 + between(rnd, -1.2, 1.2)).toFixed(1)}%`
      node.style.top = `${(between(rnd, 680, 698) / 7.2).toFixed(1)}%`
      if (moving) {
        const dur = between(rnd, 1800, 4000)
        coals.add(
          node,
          [
            { opacity: 0.4, transform: 'scale(1, 1)' },
            { opacity: 0.95, transform: 'scale(1.12, 1.7)' },
            { opacity: 0.4, transform: 'scale(1, 1)' },
          ],
          { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.opacity = '0.8'
        coals.place(node)
      }
    }

    // Embers: small bright cinders drifting up from the bed, swaying; fixed at mid-height when still.
    for (let i = 0; i < embers.cap; i += 1) {
      const size = between(rnd, 2, 5) * 3 * unit
      const node = ember(size, pickOf(rnd, EMBERS))
      const x = between(rnd, 0.015, 0.985) * width
      const peak = between(rnd, 0.5, 0.95)
      if (moving)
        rise(
          embers,
          stage,
          node,
          x,
          size,
          between(rnd, 9000, 18000),
          peak,
          between(rnd, -70, 70) * unit,
        )
      else {
        node.style.transform = at(x, between(rnd, 0.35, 0.85) * height)
        node.style.opacity = (peak * 0.8).toFixed(2)
        embers.place(node)
      }
    }

    if (!full) return

    // The fire glow: one wide halo at the foot of the wall that flickers (never over a photo's text:
    // it sits behind everything).
    const fire = pool('glow')
    const halo = glow(900 * unit, 'var(--fx-bivouac-glow)')
    halo.style.left = '50%'
    halo.style.top = '100%'
    fire.add(
      halo,
      [
        { opacity: 0.45, transform: 'scale(1, 0.55)' },
        { opacity: 0.7, transform: 'scale(1.06, 0.6)' },
        { opacity: 0.45, transform: 'scale(1, 0.55)' },
      ],
      { duration: 4100, iterations: Infinity, easing: 'ease-in-out' },
    )

    // Two pale columns of smoke rising and thinning above the bed.
    const smoke = pool('smoke')
    ;[0.34, 0.5].forEach((fraction, i) => {
      const x = fraction * width
      const dur = 17000
      smoke.add(
        glow(440 * unit, 'var(--fx-bivouac-smoke)'),
        [
          frame(`translate3d(${x}px, ${height * 0.78}px, 0) scale(0.4, 1)`, 0),
          frame(`translate3d(${x + 30 * unit}px, ${height * 0.5}px, 0) scale(0.45, 1)`, 0.22, 0.4),
          frame(`translate3d(${x - 20 * unit}px, ${height * 0.22}px, 0) scale(0.55, 1)`, 0),
        ],
        { duration: dur, delay: -i * 8000, iterations: Infinity, easing: 'ease-in-out' },
      )
    })

    // Every 13 to 21 s a shooting star behind the photographs.
    const sky = pool('shoot')
    scheduler.every(
      () => jitterMs(13000, 21000, rnd),
      () => shoot(sky, stage),
    )
  },
  fire: burst,
} as const satisfies AmbianceFx
