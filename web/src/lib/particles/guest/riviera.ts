/**
 * Riviera on a guest's phone: a thin sea at the foot of the page (under 9 % of its height), two
 * rows of waves running at their own pace, nine glints on the water and a sun glow breathing at the
 * horizon. The send: a spray of light glints leaps from the water and a crown of stars opens.
 *
 * Mock-up: ambiances-telephones-wahou-2026-12-11 (decor/riviera.js). Caps: 2 waves + 9 glints (+ the
 * sun glow, dropped at half), 24 + 8 in a burst.
 */
import { between, pickOf } from '../particles'
import { at, frame, type Stage } from '../effects'
import { disc, glow, star4, waveGlint } from '../sprites'
import type { AmbianceFx } from '../ambiances/types'
import { hang, starRing } from './kit'

/** The sea's height: a thin band under the page's footer links (art review 12/12: at 68 px the waves ran through them), never more than a tenth of the screen. */
export const SEA_HEIGHT = 30
export const seaShare = (stage: Stage): number => Math.min(SEA_HEIGHT, stage.height * 0.12)

const GLINTS = [
  'var(--fx-riviera-glint)',
  'var(--fx-riviera-foam)',
  'var(--fx-riviera-sunset)',
  'var(--fx-riviera-peach)',
  'var(--fx-white)',
  'var(--fx-riviera-sea)',
] as const

const SVG_NS = 'http://www.w3.org/2000/svg'

/** A row of waves as one wide element (two tiles) that scrolls one tile and loops. */
const waveRow = (tile: number, height: number, amp: number, fill: string, crest: string) => {
  const node = document.createElement('i')
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', String(tile * 2))
  svg.setAttribute('height', String(height))
  svg.setAttribute('viewBox', `0 0 ${tile * 2} ${height}`)
  const y = 6
  const d = `M0 ${y} Q${tile / 4} ${y - amp} ${tile / 2} ${y} T${tile} ${y} T${tile * 1.5} ${y} T${tile * 2} ${y}`
  const body = document.createElementNS(SVG_NS, 'path')
  body.setAttribute('d', `${d} V${height} H0Z`)
  body.style.fill = fill
  const line = document.createElementNS(SVG_NS, 'path')
  line.setAttribute('d', d)
  line.setAttribute('fill', 'none')
  line.setAttribute('stroke-width', '1.6')
  line.style.stroke = crest
  svg.append(body, line)
  node.appendChild(svg)
  const s = node.style
  s.position = 'absolute'
  s.left = '0'
  s.top = '0'
  s.width = `${tile * 2}px`
  s.height = `${height}px`
  s.pointerEvents = 'none'
  s.display = 'block'
  return node
}

const seaBand = (stage: Stage): HTMLElement => {
  const band = document.createElement('i')
  const h = seaShare(stage)
  const s = band.style
  s.position = 'absolute'
  s.left = '0'
  s.top = `${(stage.height - h).toFixed(0)}px`
  s.width = '100%'
  s.height = `${h.toFixed(0)}px`
  s.pointerEvents = 'none'
  s.background =
    'linear-gradient(180deg, color-mix(in oklch, var(--fx-riviera-sunset) 55%, transparent) 0, color-mix(in oklch, var(--fx-riviera-peach) 40%, transparent) 7%, color-mix(in oklch, var(--fx-riviera-sea) 70%, transparent) 24%, color-mix(in oklch, var(--fx-riviera-deep) 80%, transparent) 55%, color-mix(in oklch, var(--fx-riviera-navy) 80%, transparent) 100%)'
  return band
}

export const rivieraGuestFx = {
  ambient: { waves: 2, glints: 9, sun: 1 },
  palette: [],
  burst: 32,
  createAmbient: ({ layer, stage, level, moving, rnd, pool, adopt }) => {
    const { width, height } = stage
    const h = seaShare(stage)
    const top = height - h
    const band = seaBand(stage)
    layer.appendChild(band)
    adopt(band)

    // The sun's glow at the horizon, breathing. Dropped at half.
    if (level !== 'half') {
      const sun = pool('sun')
      const x = width / 2
      const y = top - 20
      hang(
        sun,
        glow(width * 1.1, 'var(--fx-riviera-sunset)'),
        moving,
        { x, y, opacity: 0.5 },
        {
          frames: [
            frame(at(x, y, 1), 0.3, 0),
            frame(at(x, y, 1.05), 0.7, 0.5),
            frame(at(x, y, 1), 0.3, 1),
          ],
          duration: 9000,
        },
      )
    }

    // Two rows of waves, the far one slower and paler, the near one darker and quicker.
    const waves = pool('waves')
    const rows = [
      {
        tile: width * 0.62,
        y: top + h * 0.2,
        hh: 60,
        amp: 6,
        fill: 'var(--fx-riviera-sea)',
        crest: 'var(--fx-riviera-foam)',
        ms: 17000,
        dir: -1,
      },
      {
        tile: width,
        y: top + h * 0.5,
        hh: 42,
        amp: 7,
        fill: 'var(--fx-riviera-navy)',
        crest: 'var(--fx-riviera-peach)',
        ms: 11000,
        dir: 1,
      },
    ] as const
    for (const row of rows) {
      const from = row.dir === 1 ? -row.tile : 0
      const to = row.dir === 1 ? 0 : -row.tile
      hang(
        waves,
        waveRow(row.tile, Math.min(row.hh, h - 4), row.amp, row.fill, row.crest),
        moving,
        { x: -row.tile / 2, y: row.y, opacity: 0.9 },
        {
          frames: [frame(at(from, row.y), 0.9, 0), frame(at(to, row.y), 0.9, 1)],
          duration: row.ms,
          easing: 'linear',
        },
      )
    }
    // `at` offsets the node from its own top-left: waveRow sits at (0,0) with no centring margin.

    // Glints on the water.
    const glints = pool('glints')
    for (let i = 0; i < glints.cap; i += 1) {
      const x = between(rnd, 20, width - 20)
      const y = top + between(rnd, 6, h - 8)
      const d = between(rnd, 2.4, 5.2) * 1000
      hang(
        glints,
        waveGlint(
          between(rnd, 14, 36),
          rnd() < 0.3 ? 'var(--fx-riviera-peach)' : 'var(--fx-white)',
        ),
        moving,
        { x, y, opacity: 0.6 },
        {
          frames: [
            frame(at(x, y, 0.3), 0, 0),
            frame(at(x, y, 1.2), 0.95, 0.4),
            frame(at(x, y, 0.8), 0.25, 0.6),
            frame(at(x, y, 0.3), 0, 1),
          ],
          duration: d,
          delay: -rnd() * d,
        },
      )
    }
  },
  fire: ({ front, stage, level, centre }) => {
    const { rnd, width, height } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = 0
    // A spray of light off the water, up and over, one arc each.
    const y = Math.round(height * 0.6)
    for (let i = 0; i < Math.round(14 * k); i += 1) {
      const x = between(rnd, 30, width - 40)
      const rise = between(rnd, 120, 260)
      const dx = between(rnd, -60, 60)
      const size = between(rnd, 9, 22)
      const node = rnd() < 0.4 ? star4(size, pickOf(rnd, GLINTS)) : disc(size, pickOf(rnd, GLINTS))
      const frames: Keyframe[] = []
      for (let s = 0; s <= 8; s += 1) {
        const t = s / 8
        frames.push(
          frame(
            at(
              x + dx * t,
              y - rise * 4 * t * (1 - t) + rise * 0.18 * t * t,
              0.4 + 0.9 * Math.sin(Math.PI * Math.min(1, t * 1.15)),
              120 * t,
            ),
            t < 0.05 ? 0 : t > 0.85 ? (1 - t) * 6 : 1,
            t,
          ),
        )
      }
      if (
        front.add(node, frames, {
          duration: between(rnd, 1100, 1900),
          delay: between(rnd, 0, 600),
          easing: 'linear',
        }) !== null
      )
        drawn += 1
    }
    drawn += starRing(front, stage, centre.x, Math.round(height * 0.58), Math.round(8 * k), 140, [
      'var(--fx-white)',
      'var(--fx-riviera-peach)',
      'var(--fx-riviera-glint)',
    ])
    return drawn
  },
} as const satisfies AmbianceFx
