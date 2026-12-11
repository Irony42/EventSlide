/**
 * Champs d'or: three rows of low grass at the foot (72, 58 and 44 mock-up pixels, 10 % of the height
 * at most) swaying on three rhythms and bowing once every 14 to 22 s, 3 sun rays breathing, 16 grains
 * of pollen climbing and twinkling, 8 dandelion seeds crossing the wall in 35 to 60 s, a warm glow in
 * the corner. The arrival: a gust crosses the wall (22 seeds, 24 grains of pollen on winding paths),
 * a band of warm light sweeps it diagonally, a crown of glints.
 *
 * Mock-up (the approved design, with its « Ce qui bouge » caps):
 * C:/src/eventslide-suivi/maquettes/ambiances-jardin-wahou-2026-12-11
 * No animated garland: the static ornaments are left alone.
 */
import { between, jitterMs, pickOf, type Pool } from '../particles'
import { at, frame, rise, type Stage } from '../effects'
import { disc, glow, beam, seed, star4, streak } from '../sprites'
import type { AmbianceFx } from './types'

const POLLEN = [
  'var(--fx-champs-pollen)',
  'var(--fx-champs-honey)',
  'var(--fx-champs-glow)',
  'var(--fx-champs-pollen)',
] as const

/** The three rows, back to front: height in mock-up pixels, blade count, blade height range, tones, opacity, sway period. */
const ROWS = [
  {
    h: 72,
    blades: 30,
    lo: 0.52,
    tones: ['var(--fx-champs-grass-light)', 'var(--fx-champs-grass)'],
    opacity: 0.7,
    ms: 7500,
  },
  {
    h: 58,
    blades: 28,
    lo: 0.45,
    tones: ['var(--fx-champs-grass)', 'var(--fx-champs-earth)'],
    opacity: 0.82,
    ms: 5600,
  },
  {
    h: 44,
    blades: 26,
    lo: 0.3,
    tones: ['var(--fx-champs-earth)', 'var(--fx-champs-earth)'],
    opacity: 0.95,
    ms: 4200,
  },
] as const

/** A row of grass: one element, its skyline cut into blades; it sways about its foot. */
const grassRow = (
  width: number,
  height: number,
  blades: number,
  lo: number,
  tones: readonly [string, string],
  rnd: () => number,
): HTMLElement => {
  const node = document.createElement('i')
  const s = node.style
  s.position = 'absolute'
  s.left = '0'
  s.top = '0'
  s.display = 'block'
  s.pointerEvents = 'none'
  s.width = `${width.toFixed(1)}px`
  s.height = `${height.toFixed(1)}px`
  s.opacity = '0'
  s.transformOrigin = '50% 100%'
  const points = ['0% 100%']
  for (let i = 0; i < blades; i += 1) {
    const x0 = (i / blades) * 100
    const w = 100 / blades
    const top = (1 - between(rnd, lo, 1)) * 100
    points.push(
      `${x0.toFixed(2)}% 100%`,
      `${(x0 + w * 0.5 + between(rnd, -0.3, 0.3) * w).toFixed(2)}% ${top.toFixed(1)}%`,
    )
  }
  points.push('100% 100%')
  s.clipPath = `polygon(${points.join(', ')})`
  s.background = `linear-gradient(0deg, ${tones[1]}, ${tones[0]})`
  return node
}

const sway = (x: number, y: number, skew: number): string =>
  `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) skewX(${skew.toFixed(1)}deg)`

/** Seeds or pollen carried across the wall on a winding path, left to right. */
const carry = (
  pool: Pool,
  stage: Stage,
  count: number,
  make: (size: number) => HTMLElement,
  sizes: readonly [number, number],
  durations: readonly [number, number],
  delayMs: number,
  opacity: number,
): number => {
  const { rnd, unit, width, height } = stage
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const size = between(rnd, sizes[0], sizes[1]) * unit
    const y0 = between(rnd, 0.14, 0.92) * height
    const amp = between(rnd, 30, 110) * unit
    const phase = between(rnd, 0, 6.28)
    const turns = between(rnd, 1.1, 2.4)
    const spin = between(rnd, -200, 200)
    const frames: Keyframe[] = []
    for (let step = 0; step <= 10; step += 1) {
      const t = step / 10
      frames.push(
        frame(
          at(
            -80 * unit + t * (width + 160 * unit),
            y0 + Math.sin(phase + t * turns * 6.28) * amp * (0.4 + t) - t * 66 * unit,
            0.8 + 0.3 * Math.sin(phase + t * 5),
            spin * t,
          ),
          step === 0 || step === 10 ? 0 : opacity,
          t,
        ),
      )
    }
    if (
      pool.add(make(size), frames, {
        duration: between(rnd, durations[0], durations[1]),
        delay: delayMs + between(rnd, 0, 900),
        easing: 'ease-in-out',
      }) !== null
    )
      added += 1
  }
  return added
}

export const champsFx = {
  ambient: { grass: 3, pollen: 16, seeds: 8, rays: 3, glow: 1 },
  /** The `--fx-champs-*` tokens of `tokens.css` this ambiance draws with (guarded: none orphaned, none missing). */
  palette: [
    '--fx-champs-pollen',
    '--fx-champs-seed',
    '--fx-champs-ray',
    '--fx-champs-honey',
    '--fx-champs-linen',
    '--fx-champs-grass',
    '--fx-champs-grass-light',
    '--fx-champs-earth',
    '--fx-champs-glow',
  ],
  burst: 80,
  createAmbient: ({ stage, level, moving, rnd, scheduler, pool }) => {
    const { unit, width, height } = stage
    const grass = pool('grass')
    const pollen = pool('pollen')
    const seeds = pool('seeds')
    const rays = pool('rays')

    // The grass, front row first so a lighter level drops the back one.
    const rowNodes: HTMLElement[] = []
    ;[...ROWS].reverse().forEach((row) => {
      const h = row.h * unit
      const node = grassRow(width * 1.06, h, row.blades, row.lo, row.tones, rnd)
      const x = -width * 0.03
      const y = height - h
      if (moving) {
        grass.add(
          node,
          [
            frame(sway(x, y, -2.2), row.opacity),
            frame(sway(x, y, 2.2), row.opacity),
            frame(sway(x, y, -2.2), row.opacity),
          ],
          {
            duration: row.ms * 2,
            delay: -rnd() * row.ms,
            iterations: Infinity,
            easing: 'ease-in-out',
          },
        )
        rowNodes.push(node)
      } else {
        node.style.transform = sway(x, y, 0)
        node.style.opacity = String(row.opacity)
        grass.place(node)
      }
    })

    // Sun rays: wide triangles from the top-left, breathing and turning a little.
    ;[
      { x: -140, w: 190, r: -26, ms: 13000 },
      { x: 120, w: 280, r: -30, ms: 17000 },
      { x: 430, w: 150, r: -22, ms: 21000 },
    ].forEach((ray, i) => {
      const node = beam(ray.w * unit, height * 0.9, 'var(--fx-champs-ray)')
      const x = ray.x * unit + 140 * unit
      if (moving) {
        rays.add(
          node,
          [
            frame(at(x, -10 * unit, 1, ray.r - 2), 0.14),
            frame(at(x, -10 * unit, 1, ray.r + 2), 0.34),
            frame(at(x, -10 * unit, 1, ray.r - 2), 0.14),
          ],
          { duration: ray.ms, delay: -i * 4000, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.transform = at(x, -10 * unit, 1, ray.r)
        node.style.opacity = '0.22'
        rays.place(node)
      }
    })

    for (let i = 0; i < pollen.cap; i += 1) {
      const size = between(rnd, 4, 9) * unit
      const node = disc(size, pickOf(rnd, POLLEN))
      const x = between(rnd, 0.02, 0.98) * width
      if (moving)
        rise(
          pollen,
          stage,
          node,
          x,
          size,
          between(rnd, 16000, 30000),
          0.9,
          between(rnd, -90, 90) * unit,
        )
      else {
        node.style.transform = at(x, between(rnd, 0.3, 0.95) * height)
        node.style.opacity = '0.6'
        pollen.place(node)
      }
    }

    if (!moving) return

    // Dandelion seeds crossing the wall in 35 to 60 s, climbing as they go.
    for (let i = 0; i < seeds.cap; i += 1) {
      const size = between(rnd, 22, 40) * unit
      const x0 = between(rnd, -60, 700) * unit
      const y0 = between(rnd, 0.5, 0.95) * height
      const dx = between(rnd, 500, 800) * unit
      const dy = between(rnd, -420, -200) * unit
      const dur = between(rnd, 35000, 60000)
      seeds.add(
        seed(size, 'var(--fx-champs-seed)'),
        [
          frame(at(x0, y0, 0.8, -30), 0),
          frame(at(x0 + dx * 0.2, y0 + dy * 0.3, 1, 20), 0.9, 0.1),
          frame(at(x0 + dx * 0.7, y0 + dy * 0.75, 1, -20), 0.9, 0.85),
          frame(at(x0 + dx, y0 + dy, 0.8, 40), 0),
        ],
        { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'linear' },
      )
    }

    // Every 14 to 22 s the grass bows once, front row last (added on top of its own sway).
    scheduler.every(
      () => jitterMs(14000, 22000, rnd),
      () => {
        rowNodes.forEach((node, i) => {
          node.animate(
            [
              { transform: 'skewX(0deg)' },
              { transform: `skewX(${(-6 - i * 2).toFixed(0)}deg)`, offset: 0.32 },
              { transform: 'skewX(1deg)', offset: 0.68 },
              { transform: 'skewX(0deg)' },
            ],
            { duration: 2800, delay: i * 150, easing: 'ease-in-out', composite: 'add' },
          )
        })
      },
    )

    // A warm glow in the top-left corner (a halo: full level only).
    if (level === 'full') {
      pool('glow').add(
        glow(width * 0.7, 'var(--fx-champs-glow)'),
        [
          frame(at(width * 0.08, height * 0.02, 1), 0.2),
          frame(at(width * 0.08, height * 0.02, 1.08), 0.36),
          frame(at(width * 0.08, height * 0.02, 1), 0.2),
        ],
        { duration: 10000, iterations: Infinity, easing: 'ease-in-out' },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { unit, width, height, rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = carry(
      front,
      stage,
      Math.round(22 * k),
      (s) => seed(s, 'var(--fx-champs-seed)'),
      [16, 36],
      [3000, 4800],
      0,
      0.95,
    )
    drawn += carry(
      front,
      stage,
      Math.round(24 * k),
      (s) => disc(s, pickOf(rnd, POLLEN)),
      [6, 14],
      [2400, 4200],
      150,
      0.9,
    )
    // A band of warm light follows, sweeping diagonally.
    if (
      front.add(
        streak(900 * unit, 9 * unit, 'var(--fx-champs-glow)'),
        [
          frame(at(-300 * unit, height * 0.75, 0.9, -18), 0),
          frame(at(width * 0.4, height * 0.46, 1.4, -18), 0.85, 0.5),
          frame(at(width + 400 * unit, height * 0.17, 1.8, -18), 0),
        ],
        { duration: 2400, easing: 'cubic-bezier(.3,.5,.4,1)' },
      ) !== null
    )
      drawn += 1
    const crown = Math.round(14 * k)
    for (let i = 0; i < crown; i += 1) {
      const a = (i / crown) * Math.PI * 2
      const x = centre.x + Math.cos(a) * 380 * unit * between(rnd, 0.92, 1.08)
      const y = centre.y + Math.sin(a) * 380 * unit * 0.62 * between(rnd, 0.92, 1.08)
      const size = between(rnd, 24, 40) * unit
      if (
        front.add(
          star4(size, pickOf(rnd, POLLEN)),
          [frame(at(x, y, 0), 0), frame(at(x, y, 1.1, 45), 1, 0.45), frame(at(x, y, 0, 90), 0)],
          { duration: 720, delay: 300 + i * 70 },
        ) !== null
      )
        drawn += 1
    }
    return drawn
  },
} as const satisfies AmbianceFx
