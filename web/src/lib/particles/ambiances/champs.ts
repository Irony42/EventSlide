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
import { at, frame, rise, type FxArea, type Stage } from '../effects'
import { disc, glow, star4 } from '../sprites'
import type { AmbianceFx } from './types'

const POLLEN = [
  'var(--fx-champs-pollen)',
  'var(--fx-champs-honey)',
  'var(--fx-champs-glow)',
  'var(--fx-champs-pollen)',
] as const

/**
 * The three rows, back to front: height in mock-up pixels, blades per 100 px of width, blade height
 * range (share of the row), the two tones of a blade, whether the row carries ears of wheat, opacity,
 * sway period. The back row is pale gold with ears, the front one the dark earth of the field.
 */
const ROWS = [
  {
    h: 72,
    density: 6.2,
    lo: 0.5,
    tones: [
      'var(--fx-champs-grass)',
      'color-mix(in oklch, var(--fx-champs-grass) 62%, var(--fx-champs-honey))',
      'color-mix(in oklch, var(--fx-champs-grass-light) 70%, var(--fx-champs-honey))',
    ],
    ears: 0.42,
    opacity: 0.74,
    ms: 7500,
  },
  {
    h: 56,
    density: 6.8,
    lo: 0.4,
    tones: [
      'color-mix(in oklch, var(--fx-champs-grass) 70%, var(--fx-champs-earth))',
      'var(--fx-champs-grass)',
      'color-mix(in oklch, var(--fx-champs-grass) 55%, var(--fx-champs-earth))',
    ],
    ears: 0.14,
    opacity: 0.86,
    ms: 5600,
  },
  {
    h: 42,
    density: 7.2,
    lo: 0.3,
    tones: [
      'var(--fx-champs-earth)',
      'color-mix(in oklch, var(--fx-champs-earth) 78%, var(--fx-champs-grass))',
      'color-mix(in oklch, var(--fx-champs-earth) 60%, black)',
    ],
    ears: 0,
    opacity: 0.96,
    ms: 4200,
  },
] as const

const SVG_NS = 'http://www.w3.org/2000/svg'

/** An absolutely placed box whose top-left corner is its anchor. */
const holder = (width: number, height: number): HTMLElement => {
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
  return node
}

/**
 * A row of grass: one element holding one SVG of fine, curved, tapering blades of different heights,
 * some of them tipped with an ear of wheat. It sways as a whole about its foot.
 */
const grassRow = (
  width: number,
  height: number,
  row: (typeof ROWS)[number],
  unit: number,
  rnd: () => number,
): HTMLElement => {
  const node = holder(width, height)
  node.style.transformOrigin = '50% 100%'
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', `0 0 ${width.toFixed(1)} ${height.toFixed(1)}`)
  svg.setAttribute('width', width.toFixed(1))
  svg.setAttribute('height', height.toFixed(1))
  svg.style.display = 'block'
  svg.style.overflow = 'visible'
  const blades = Math.round((width / unit / 100) * row.density)
  const spacing = width / blades
  for (let i = 0; i < blades; i += 1) {
    const x = (i + between(rnd, 0, 0.8)) * spacing
    const h = height * between(rnd, row.lo, 1)
    const bend = between(rnd, -22, 22) * unit
    const tipX = x + bend
    const tipY = height - h
    const girth = between(rnd, 4, 7) * unit
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute(
      'd',
      `M${x.toFixed(1)} ${height.toFixed(1)} Q${(x + bend * 0.25).toFixed(1)} ${(height - h * 0.55).toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)} Q${(x + bend * 0.25 + girth * 0.7).toFixed(1)} ${(height - h * 0.5).toFixed(1)} ${(x + girth).toFixed(1)} ${height.toFixed(1)}Z`,
    )
    path.style.fill = pickOf(rnd, row.tones)
    svg.appendChild(path)
    if (rnd() < row.ears) {
      // An ear: five pairs of grains along the last stretch of the stem.
      for (let k = 0; k < 5; k += 1) {
        const grain = document.createElementNS(SVG_NS, 'ellipse')
        const cx = tipX + (k % 2 === 0 ? -2.2 : 2.2) * unit
        const cy = tipY + (3 + k * 5) * unit
        grain.setAttribute('cx', cx.toFixed(1))
        grain.setAttribute('cy', cy.toFixed(1))
        grain.setAttribute('rx', (2.1 * unit).toFixed(1))
        grain.setAttribute('ry', (4.2 * unit).toFixed(1))
        grain.setAttribute(
          'transform',
          `rotate(${k % 2 === 0 ? -24 : 24} ${tipX.toFixed(1)} ${cy.toFixed(1)})`,
        )
        grain.style.fill = 'color-mix(in oklch, var(--fx-champs-honey) 80%, var(--fx-champs-grass))'
        svg.appendChild(grain)
      }
    }
  }
  node.appendChild(svg)
  return node
}

/**
 * A dandelion seed: a fine stem under a fan of seven filaments, each ending in a pale bead, with a
 * darker underline so it reads on light and dark grounds. Drawn at its own scale, `size` tall.
 */
export const dandelion = (size: number): HTMLElement => {
  const node = holder(size * 0.7, size)
  node.style.margin = `${(-size * 0.55).toFixed(1)}px 0 0 ${(-size * 0.35).toFixed(1)}px`
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '-14 -14 28 40')
  svg.setAttribute('width', '100%')
  svg.setAttribute('height', '100%')
  svg.style.display = 'block'
  const angles = [-75, -50, -25, 0, 25, 50, 75]
  const tip = (a: number): [number, number] => [
    Math.sin((a * Math.PI) / 180) * 12,
    -Math.cos((a * Math.PI) / 180) * 12,
  ]
  const strokes = (colour: string, width: string, opacity: string): void => {
    const g = document.createElementNS(SVG_NS, 'g')
    g.setAttribute('fill', 'none')
    g.setAttribute('stroke-linecap', 'round')
    g.setAttribute('stroke-width', width)
    g.style.stroke = colour
    g.style.opacity = opacity
    const stem = document.createElementNS(SVG_NS, 'path')
    stem.setAttribute('d', 'M0 23V0')
    g.appendChild(stem)
    for (const a of angles) {
      const [x, y] = tip(a)
      const line = document.createElementNS(SVG_NS, 'path')
      line.setAttribute('d', `M0 0L${x.toFixed(1)} ${y.toFixed(1)}`)
      g.appendChild(line)
    }
    svg.appendChild(g)
  }
  strokes('var(--fx-champs-earth)', '2.8', '0.5')
  strokes('var(--fx-champs-seed)', '1.3', '1')
  const beads = document.createElementNS(SVG_NS, 'g')
  beads.style.fill = 'var(--fx-champs-seed)'
  for (const a of angles) {
    const [x, y] = tip(a)
    const bead = document.createElementNS(SVG_NS, 'circle')
    bead.setAttribute('cx', x.toFixed(1))
    bead.setAttribute('cy', y.toFixed(1))
    bead.setAttribute('r', '1.7')
    beads.appendChild(bead)
  }
  svg.appendChild(beads)
  node.appendChild(svg)
  return node
}

/**
 * A ray of sun: a long soft band, brightest along its spine and feathered on both sides and towards
 * its end, so no edge of it can read as a shape. It turns about its top end.
 */
export const sunRay = (width: number, height: number): HTMLElement => {
  const node = holder(width, height)
  node.style.margin = `0 0 0 ${(-width / 2).toFixed(1)}px`
  node.style.transformOrigin = '50% 0'
  node.style.background =
    'linear-gradient(180deg, color-mix(in oklch, var(--fx-champs-ray) 70%, transparent), color-mix(in oklch, var(--fx-champs-ray) 22%, transparent) 50%, transparent 88%)'
  const feather =
    'linear-gradient(90deg, transparent, var(--fx-champs-ray) 38%, var(--fx-champs-ray) 62%, transparent)'
  node.style.setProperty('mask-image', feather)
  node.style.setProperty('-webkit-mask-image', feather)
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
  area: FxArea,
): number => {
  const { rnd, unit, width, height } = stage
  // The gust crosses the photograph that arrived, not the wall: across the wall it carried seeds over
  // the neighbouring tiles and the caption block (art review 12/12).
  const left = area.x0 * width
  const span = (area.x1 - area.x0) * width
  const top = area.y0 * height
  const tall = (area.y1 - area.y0) * height
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const size = between(rnd, sizes[0], sizes[1]) * unit
    const y0 = top + between(rnd, 0.3, 0.85) * tall
    // Spread along the photograph, not stacked at its left edge: each seed crosses about half of it.
    const from = left + between(rnd, 0, 0.5) * span
    const run = between(rnd, 0.4, 0.5) * span
    const amp = Math.min(between(rnd, 30, 110) * unit, tall * 0.12)
    const phase = between(rnd, 0, 6.28)
    const turns = between(rnd, 1.1, 2.4)
    const spin = between(rnd, -200, 200)
    const frames: Keyframe[] = []
    for (let step = 0; step <= 10; step += 1) {
      const t = step / 10
      frames.push(
        frame(
          at(
            from + t * run,
            y0 +
              Math.sin(phase + t * turns * 6.28) * amp * (0.4 + t) -
              t * Math.min(66 * unit, tall * 0.2),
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
      const node = grassRow(width * 1.06, h, row, unit, rnd)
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

    // Sun rays: three long soft bands from the top-left corner, breathing and turning a little. Feathered
    // on every side (no edge to read as a wedge) and kept thin enough that no photograph below is lit twice.
    ;[
      { x: 0, w: 210, r: -24, ms: 13000, o: 0.2 },
      { x: 250, w: 300, r: -29, ms: 17000, o: 0.16 },
      { x: 560, w: 170, r: -21, ms: 21000, o: 0.14 },
    ].forEach((ray, i) => {
      const node = sunRay(ray.w * unit, height * 1.0)
      const x = ray.x * unit
      if (moving) {
        rays.add(
          node,
          [
            frame(at(x, -10 * unit, 1, ray.r - 2), ray.o * 0.5),
            frame(at(x, -10 * unit, 1, ray.r + 2), ray.o),
            frame(at(x, -10 * unit, 1, ray.r - 2), ray.o * 0.5),
          ],
          { duration: ray.ms, delay: -i * 4000, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.transform = at(x, -10 * unit, 1, ray.r)
        node.style.opacity = String(ray.o * 0.8)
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
      const size = between(rnd, 34, 54) * unit
      const x0 = between(rnd, -60, 700) * unit
      const y0 = between(rnd, 0.5, 0.95) * height
      const dx = between(rnd, 500, 800) * unit
      const dy = between(rnd, -420, -200) * unit
      const dur = between(rnd, 35000, 60000)
      seeds.add(
        dandelion(size),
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
  fire: ({ front, stage, level, centre, area }) => {
    const { unit, width, height, rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = carry(
      front,
      stage,
      Math.round(22 * k),
      (s) => dandelion(s),
      [26, 54],
      [3000, 4800],
      0,
      0.95,
      area,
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
      area,
    )
    // A broad pool of warm light follows, drifting across. A radial glow, soft on every side: a straight
    // sheen carried a hard diagonal edge across the first tiles (art review 12/12).
    if (
      front.add(
        glow(height * 1.25, 'var(--fx-champs-glow)'),
        [
          frame(at(-height * 0.4, height * 0.5, 1), 0),
          frame(at(width * 0.5, height * 0.5, 1), 0.2, 0.5),
          frame(at(width + height * 0.4, height * 0.5, 1), 0),
        ],
        { duration: 2600, easing: 'cubic-bezier(.3,.5,.4,1)' },
      ) !== null
    )
      drawn += 1
    // The crown of pollen stars rings the photograph that arrived and stays on it: on a mosaic tile a 380 px
    // crown spilled onto the neighbours and the join tile (art review 12/12).
    const crown = Math.round(14 * k)
    const rx = Math.min(380 * unit, ((area.x1 - area.x0) / 2) * width * 0.86)
    const ry = Math.min(380 * unit * 0.62, ((area.y1 - area.y0) / 2) * height * 0.86)
    for (let i = 0; i < crown; i += 1) {
      const a = (i / crown) * Math.PI * 2
      const x = centre.x + Math.cos(a) * rx * between(rnd, 0.92, 1.07)
      const y = centre.y + Math.sin(a) * ry * between(rnd, 0.92, 1.07)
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
