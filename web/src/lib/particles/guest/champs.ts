/**
 * Champs d'or on a guest's phone: a slow ray of light in the top-left corner, five grains of pollen
 * rising in the side margins, two dandelion seeds crossing the band at the top, two rows of wheat grass at the foot (under 5 % of
 * the height) leaning in the wind. The send: a gust of seeds and pollen crosses the screen and a
 * crown of honey stars opens.
 *
 * Mock-up: ambiances-telephones-wahou-2026-12-11 (decor/champs.js). Caps: 1 + 5 + 2 + 2 ambient,
 * 18 + 8 in a burst.
 */
import { between, pickOf } from '../particles'
import { at, frame, type Stage } from '../effects'
import { disc } from '../sprites'
import { dandelion, sunRay } from '../ambiances/champs'
import type { AmbianceFx } from '../ambiances/types'
import { hang, laneX, riseLoop, starRing } from './kit'

const HONEY = [
  'var(--fx-champs-honey)',
  'var(--fx-champs-pollen)',
  'var(--fx-champs-linen)',
  'var(--fx-champs-seed)',
  'var(--fx-champs-glow)',
] as const

const SVG_NS = 'http://www.w3.org/2000/svg'

/** One strip of blades, drawn once as an SVG that the sway tilts from its foot. */
const grassRow = (
  width: number,
  height: number,
  blades: number,
  reach: readonly [number, number],
  fill: string,
  rnd: () => number,
): HTMLElement => {
  const node = document.createElement('i')
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  let d = ''
  for (let i = 0; i < blades; i += 1) {
    const x = (i + rnd() * 0.8) * (width / blades)
    const h = Math.min(height, between(rnd, reach[0], reach[1]))
    const bend = between(rnd, -22, 22)
    d += `M${x.toFixed(1)} ${height} Q${(x + bend * 0.25).toFixed(1)} ${(height - h * 0.55).toFixed(1)} ${(x + bend).toFixed(1)} ${(height - h).toFixed(1)} Q${(x + bend * 0.25 + 5).toFixed(1)} ${(height - h * 0.5).toFixed(1)} ${(x + 7).toFixed(1)} ${height}Z`
  }
  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute('d', d)
  path.style.fill = fill
  svg.appendChild(path)
  node.appendChild(svg)
  const s = node.style
  s.position = 'absolute'
  s.left = '-40px'
  s.top = `${(0).toFixed(0)}px`
  s.width = `${width}px`
  s.height = `${height}px`
  s.transformOrigin = '50% 100%'
  s.pointerEvents = 'none'
  s.display = 'block'
  return node
}

/**
 * The tallest blade, in CSS pixels above the foot: the page's footer links sit just over it on a short page
 * (the welcome), and at 48 px the pale blades ran up behind their words (art review 12/12).
 */
export const GRASS_REACH = 34
export const GRASS_HEIGHT = 40
export const grassShare = (stage: Stage): number => Math.min(GRASS_HEIGHT, stage.height * 0.1)

export const champsGuestFx = {
  ambient: { ray: 1, pollen: 5, seeds: 2, grass: 2 },
  palette: [],
  burst: 26,
  createAmbient: ({ stage, level, moving, rnd, pool }) => {
    const { width, height } = stage
    // The ray: a soft feathered band of light pivoting at the top-left corner. Dropped at half.
    if (level !== 'half') {
      const ray = pool('ray')
      hang(
        ray,
        sunRay(150, 600),
        moving,
        { x: 20, y: -40, opacity: 0.14, rotate: -26 },
        {
          frames: [
            frame(at(20, -40, 1, -28), 0.08, 0),
            frame(at(20, -40, 1, -24), 0.2, 0.5),
            frame(at(20, -40, 1, -28), 0.08, 1),
          ],
          duration: 15000,
        },
      )
    }
    // The pollen rises in the side margins, never across the column (art review 12/12: a grain right
    // after « Soirée champs » read as a stray bullet, others sat on the help text and the divider).
    const pollen = pool('pollen')
    for (let i = 0; i < pollen.cap; i += 1) {
      const size = between(rnd, 7, 11)
      const sway = between(rnd, -2, 2)
      const x = laneX(stage, size / 2 + Math.abs(sway), i)
      const loop = riseLoop(stage, x, size, sway, 0.95, between(rnd, 16, 30), height - 20)
      hang(
        pollen,
        disc(size, 'var(--fx-champs-pollen)'),
        moving,
        { x, y: between(rnd, 120, height - 60), opacity: 0.7 },
        { ...loop, delay: -rnd() * loop.duration },
      )
    }
    // Dandelion seeds only drift: none on a still page. They cross the band at the very top of the screen,
    // over no line of any page (art review 12/12: a seed over a form's help text read as a stray mark),
    // passing behind the language picker, one each way, half transparent.
    const seeds = pool('seeds')
    if (moving) {
      for (let i = 0; i < seeds.cap; i += 1) {
        const ltr = i % 2 === 0
        const size = between(rnd, 26, 32)
        const x0 = ltr ? -30 : width + 30
        const y0 = between(rnd, 16, 21)
        const dx = (ltr ? 1 : -1) * (width + 60)
        const dy = between(rnd, -4, 4)
        const d = between(rnd, 30, 44) * 1000
        hang(
          seeds,
          dandelion(size),
          true,
          { x: x0, y: y0, opacity: 0 },
          {
            frames: [
              frame(at(x0, y0, 1, -20), 0, 0),
              frame(at(x0 + dx * 0.08, y0 + dy * 0.08, 1, -15), 0.5, 0.08),
              frame(at(x0 + dx * 0.5, y0 + dy * 0.5 - 3, 1, 18), 0.5, 0.5),
              frame(at(x0 + dx * 0.92, y0 + dy * 0.92, 1, -8), 0.5, 0.92),
              frame(at(x0 + dx, y0 + dy, 1, -12), 0, 1),
            ],
            duration: d,
            delay: -rnd() * d,
            easing: 'linear',
          },
        )
      }
    }
    // The wheat: two rows at the foot, the far one pale and tall, the near one dark and short.
    const grass = pool('grass')
    const room = grassShare(stage)
    const rows = [
      {
        h: room,
        blades: 28,
        reach: [18, GRASS_REACH],
        fill: 'var(--fx-champs-grass-light)',
        op: 0.55,
        ms: 7500,
      },
      {
        h: Math.round(room * 0.55),
        blades: 26,
        reach: [10, 22],
        fill: 'var(--fx-champs-earth)',
        op: 1,
        ms: 4200,
      },
    ] as const
    for (const row of rows) {
      const node = grassRow(width + 80, row.h, row.blades, row.reach, row.fill, rnd)
      node.style.top = `${(height - row.h).toFixed(0)}px`
      hang(
        grass,
        node,
        moving,
        { x: 0, y: 0, opacity: row.op },
        {
          frames: [
            { transform: 'skewX(-2.6deg)', opacity: row.op, offset: 0 },
            { transform: 'skewX(2.6deg)', opacity: row.op, offset: 0.5 },
            { transform: 'skewX(-2.6deg)', opacity: row.op, offset: 1 },
          ],
          duration: row.ms,
        },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd, width, height } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = 0
    // A gust that crosses the page from left to right, seeds and pollen on its back.
    for (let i = 0; i < Math.round(10 * k); i += 1) {
      const size = between(rnd, 14, 26)
      const node = i % 2 === 0 ? dandelion(size * 1.8) : disc(size, pickOf(rnd, HONEY))
      const y0 = between(rnd, 260, height - 200)
      const amp = between(rnd, 24, 80)
      const ph = between(rnd, 0, 6.28)
      const fr = between(rnd, 1.1, 2.4)
      const rot = between(rnd, -200, 200)
      const frames: Keyframe[] = []
      for (let s = 0; s <= 8; s += 1) {
        const t = s / 8
        frames.push(
          frame(
            at(
              -30 + t * (width + 60),
              y0 + Math.sin(ph + t * fr * 6.283) * amp * (0.4 + t) - t * 66,
              0.8 + 0.3 * Math.sin(ph + t * 5),
              rot * t,
            ),
            t < 0.05 ? t * 19 : t > 0.93 ? (1 - t) * 13 : 0.95,
            t,
          ),
        )
      }
      if (
        front.add(node, frames, {
          duration: between(rnd, 2400, 3400),
          delay: between(rnd, 0, 700),
          easing: 'ease-in-out',
        }) !== null
      )
        drawn += 1
    }
    drawn += starRing(
      front,
      stage,
      centre.x,
      Math.round(height * 0.6),
      Math.round(8 * k),
      140,
      HONEY,
    )
    return drawn
  },
} as const satisfies AmbianceFx
