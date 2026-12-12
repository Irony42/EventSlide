/**
 * EventSlide, the house look. Behind the photographs: three slow aurora veils, 18 star twinkles, 8
 * lilac dust motes drifting up, and the reworked brand garland, one string in three even swags of 18
 * pinched cards in six violets that sway in a wave. The arrival lights the garland card after card,
 * opens two soft blooms and a circle of big stars round the photo area, and sprays brand-coloured sparks
 * and confetti.
 *
 * Each card hangs from the string by a small peg (a pinched clothes-peg: a pale body, a notch), one
 * child of the card so it swings with it and costs no node of the pool.
 * The real wall carries no static ornament for this look, so nothing opts in to hiding one.
 * Mock-up (the approved design): C:/src/eventslide-suivi/maquettes/ambiances-soiree-wahou-2026-12-11
 */
import { between, pickOf } from '../particles'
import { at, frame, rise, sparkBurst } from '../effects'
import type { Stage } from '../effects'
import { card, disc, glow, star4 } from '../sprites'
import { rainOver } from './rain'
import type { AmbianceFx } from './types'

const SWAGS = 3
const PER_SWAG = 6
const CARDS = SWAGS * PER_SWAG

const VIOLETS = [
  'var(--fx-eventslide-lilac)',
  'var(--fx-eventslide-orchid)',
  'var(--fx-eventslide-violet)',
  'var(--fx-eventslide-mauve)',
  'var(--fx-eventslide-lavender)',
  'var(--fx-eventslide-indigo)',
] as const

const TWINKLES = [
  'var(--fx-white)',
  'var(--fx-eventslide-lilac)',
  'var(--fx-sky)',
  'var(--fx-eventslide-spark)',
  'var(--fx-rose)',
] as const

/** The logo's colours, the confetti and the every-third star of the arrival. */
const BRAND = [
  'var(--fx-gold)',
  'var(--fx-ember)',
  'var(--fx-sky)',
  'var(--fx-rose)',
  'var(--fx-eventslide-violet)',
  'var(--fx-amber)',
] as const

const LAVENDERS = [
  'var(--fx-eventslide-lilac)',
  'var(--fx-eventslide-lavender)',
  'var(--fx-white)',
  'var(--fx-sky)',
  'var(--fx-rose)',
] as const

const VEILS = [
  { colour: 'var(--fx-eventslide-indigo)', x: 0.22, y: 0.3, seconds: 41, phase: -6 },
  { colour: 'var(--fx-eventslide-violet)', x: 0.8, y: 0.5, seconds: 53, phase: -21 },
  { colour: 'var(--fx-eventslide-orchid)', x: 0.45, y: 0.98, seconds: 47, phase: -34 },
] as const

interface Peg {
  /** The point of the string the card hangs from, in stage pixels. */
  readonly x: number
  readonly y: number
  /** The slope of the string there, in degrees, which the card's rest angle follows. */
  readonly slope: number
  readonly wide: number
}

/** Where the 18 cards hang: three even swags (they run past both edges), six cards each. */
const pegs = (stage: Stage): readonly Peg[] => {
  const span = 1280 / SWAGS
  const sag = 24
  const list: Peg[] = []
  for (let s = 0; s < SWAGS; s += 1) {
    for (let k = 0; k < PER_SWAG; k += 1) {
      const t = (k + 0.5) / PER_SWAG
      list.push({
        x: (s * span + span * t) * stage.unit,
        y: (8 + 2 * sag * t * (1 - t)) * stage.unit,
        slope: ((Math.atan2(4 * sag * (1 - 2 * t), span) * 180) / Math.PI) * 0.55,
        wide: (k % 3 === 1 ? 23 : 21) * stage.unit,
      })
    }
  }
  return list
}

const svgNs = 'http://www.w3.org/2000/svg'

/** The string itself: one path, three swags, drawn in a 1280 wide box stretched over the layer. */
const wire = (stage: Stage): SVGSVGElement => {
  const svg = document.createElementNS(svgNs, 'svg')
  svg.setAttribute('viewBox', '0 0 1280 90')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.style.position = 'absolute'
  svg.style.left = '0'
  svg.style.top = '0'
  svg.style.width = '100%'
  svg.style.height = `${(90 * stage.unit).toFixed(0)}px`
  svg.style.pointerEvents = 'none'
  const span = 1280 / SWAGS
  let d = 'M-14 7'
  for (let s = 0; s < SWAGS; s += 1) d += ` Q${s * span + span / 2} 56 ${(s + 1) * span} 8`
  d += ' L1294 7'
  const path = document.createElementNS(svgNs, 'path')
  path.setAttribute('d', d)
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke-width', '1.7')
  path.setAttribute('stroke-linecap', 'round')
  path.style.stroke = 'var(--fx-eventslide-lavender)'
  svg.appendChild(path)
  return svg
}

/** The peg that pinches a card to the string: 7 x 15 px of the mock-up, its top 9 px above the card. */
const pinch = (unit: number): HTMLElement => {
  const body = document.createElement('i')
  const style = body.style
  style.position = 'absolute'
  style.left = `calc(50% - ${(3.5 * unit).toFixed(2)}px)`
  style.top = `${(-9 * unit).toFixed(2)}px`
  style.width = `${(7 * unit).toFixed(2)}px`
  style.height = `${(15 * unit).toFixed(2)}px`
  style.borderRadius = `${(2.5 * unit).toFixed(2)}px ${(2.5 * unit).toFixed(2)}px ${(3 * unit).toFixed(2)}px ${(3 * unit).toFixed(2)}px`
  style.zIndex = '2'
  style.background =
    'linear-gradient(90deg, var(--fx-white), var(--fx-eventslide-lavender) 45%, var(--fx-eventslide-mauve))'
  style.boxShadow = `0 ${(2 * unit).toFixed(2)}px ${(3 * unit).toFixed(2)}px color-mix(in oklch, var(--fx-eventslide-night) 80%, transparent)`
  const notch = document.createElement('b')
  notch.style.position = 'absolute'
  notch.style.left = `${unit.toFixed(2)}px`
  notch.style.right = `${unit.toFixed(2)}px`
  notch.style.top = `${(8 * unit).toFixed(2)}px`
  notch.style.height = `${Math.max(1, unit).toFixed(2)}px`
  notch.style.background = 'var(--fx-eventslide-plum)'
  notch.style.opacity = '0.7'
  body.appendChild(notch)
  return body
}

export const eventslideFx = {
  ambient: { veils: 3, sparkles: 18, dust: 8, cards: CARDS },
  /** The `--fx-eventslide-*` tokens of `tokens.css` this ambiance draws with (guarded: none orphaned, none missing). */
  palette: [
    '--fx-eventslide-violet',
    '--fx-eventslide-lilac',
    '--fx-eventslide-lavender',
    '--fx-eventslide-indigo',
    '--fx-eventslide-orchid',
    '--fx-eventslide-mauve',
    '--fx-eventslide-plum',
    '--fx-eventslide-night',
    '--fx-eventslide-spark',
  ],
  burst: 64,
  createAmbient: ({ layer, stage, level, moving, rnd, pool, adopt }) => {
    const { unit, width, height } = stage
    // Veils: soft glows, so only at full (a low machine keeps the plain ground).
    if (level === 'full') {
      const veils = pool('veils')
      VEILS.forEach((veil) => {
        const size = 900 * unit
        const x = veil.x * width
        const y = veil.y * height
        const dur = veil.seconds * 1000
        const there = (dx: number, dy: number, scale: number, turn: number): string =>
          at(x + dx * unit, y + dy * unit, scale, turn)
        veils.add(
          glow(size, veil.colour),
          [
            frame(there(-60, 30, 0.9, 0), 0.6),
            frame(there(10, -5, 1.02, 7), 0.95, 0.5),
            frame(there(-60, 30, 0.9, 0), 0.6),
          ],
          { duration: dur, delay: veil.phase * 1000, iterations: Infinity, easing: 'ease-in-out' },
        )
      })
    }
    const sparkles = pool('sparkles')
    for (let i = 0; i < sparkles.cap; i += 1) {
      const size = between(rnd, 18, 34) * unit
      const node = star4(size, pickOf(rnd, TWINKLES))
      const x = between(rnd, 0.03, 0.97) * width
      const y = between(rnd, 0.04, 0.96) * height
      const peak = between(rnd, 0.8, 1)
      if (moving) {
        const dur = between(rnd, 5000, 11000)
        sparkles.add(
          node,
          [
            frame(at(x, y, 0.4, 0), 0),
            frame(at(x, y, 1, 45), peak, 0.5),
            frame(at(x, y, 0.4, 90), 0),
          ],
          { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.transform = at(x, y, 0.8, 20)
        node.style.opacity = (peak * 0.7).toFixed(2)
        sparkles.place(node)
      }
    }
    const dust = pool('dust')
    for (let i = 0; i < dust.cap; i += 1) {
      const size = between(rnd, 8, 16) * unit
      const node = disc(size, pickOf(rnd, LAVENDERS))
      const x = between(rnd, 0.02, 0.98) * width
      if (moving)
        rise(
          dust,
          stage,
          node,
          x,
          size,
          between(rnd, 34000, 60000),
          0.8,
          between(rnd, -70, 70) * unit,
        )
      else {
        node.style.transform = at(x, between(rnd, 0.1, 0.9) * height)
        node.style.opacity = '0.6'
        dust.place(node)
      }
    }
    // The brand garland: the string, then the cards (every other card on a half-cap machine).
    const cards = pool('cards')
    const svg = wire(stage)
    layer.appendChild(svg)
    adopt(svg)
    const every = Math.max(1, Math.ceil(CARDS / Math.max(1, cards.cap)))
    pegs(stage).forEach((peg, i) => {
      if (i % every !== 0) return
      const node = card(peg.wide, VIOLETS[i % VIOLETS.length] ?? VIOLETS[0])
      // Hung by the top edge: it swings about its peg.
      node.style.margin = `0 0 0 ${(-peg.wide / 2).toFixed(1)}px`
      node.style.transformOrigin = '50% 0'
      node.appendChild(pinch(unit))
      if (moving) {
        const dur = 5600 + (i % 3) * 700
        const swing = 3
        cards.add(
          node,
          [
            frame(at(peg.x, peg.y, 1, peg.slope - swing), 1),
            frame(at(peg.x, peg.y, 1, peg.slope + swing), 1),
            frame(at(peg.x, peg.y, 1, peg.slope - swing), 1),
          ],
          { duration: dur, delay: -i * 330, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.transform = at(peg.x, peg.y, 1, peg.slope)
        node.style.opacity = '1'
        cards.place(node)
      }
    })
  },
  fire: (ctx) => {
    const { front, stage, level, area, centre } = ctx
    const { rnd, unit, width, height } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = 0
    const count = (n: number): number => Math.max(1, Math.round(n * k))
    const note = (added: unknown): void => {
      if (added !== null) drawn += 1
    }
    // The garland lights up card after card, left to right (a glow behind each card). Full only.
    if (level === 'full') {
      pegs(stage).forEach((peg, i) => {
        note(
          front.add(
            glow(60 * unit, VIOLETS[i % VIOLETS.length] ?? VIOLETS[0]),
            [
              frame(at(peg.x, peg.y + 14 * unit, 0.7), 0),
              frame(at(peg.x, peg.y + 14 * unit, 1.5), 0.9, 0.3),
              frame(at(peg.x, peg.y + 14 * unit, 1.1), 0),
            ],
            { duration: 900, delay: i * 42, easing: 'ease-out' },
          ),
        )
      })
    }
    // Two soft blooms, orchid then rose, open from the middle of the photo area: filled glows, never an
    // outline. The feathered rings they replace still read as a big circle across the photo (art review 12/12).
    note(
      front.add(
        glow(400 * unit, 'var(--fx-eventslide-orchid)'),
        [
          frame(at(centre.x, centre.y, 0.2), 0),
          frame(at(centre.x, centre.y, 1.1), 0.4, 0.3),
          frame(at(centre.x, centre.y, 1.7), 0),
        ],
        { duration: 1700, easing: 'ease-out' },
      ),
    )
    note(
      front.add(
        glow(300 * unit, 'var(--fx-rose)'),
        [
          frame(at(centre.x, centre.y, 0.2), 0),
          frame(at(centre.x, centre.y, 1), 0.35, 0.3),
          frame(at(centre.x, centre.y, 1.5), 0),
        ],
        { duration: 1600, delay: 260, easing: 'ease-out' },
      ),
    )
    // A circle of big stars leaves the outline of the photo area, one in three in a logo colour.
    const rx = ((area.x1 - area.x0) / 2) * width
    const ry = ((area.y1 - area.y0) / 2) * height
    const stars = count(14)
    for (let i = 0; i < stars; i += 1) {
      const a = (i / stars) * Math.PI * 2
      const x0 = centre.x + Math.cos(a) * rx
      const y0 = centre.y + Math.sin(a) * ry
      const colour = i % 3 === 0 ? pickOf(rnd, BRAND) : pickOf(rnd, LAVENDERS)
      const s = between(rnd, 30, 54) * unit
      note(
        front.add(
          star4(s, colour),
          [
            frame(at(x0, y0, 0), 0),
            frame(
              at(x0 + Math.cos(a) * 36 * unit, y0 + Math.sin(a) * 28 * unit, 1.15, 40),
              1,
              0.35,
            ),
            frame(at(x0 + Math.cos(a) * 110 * unit, y0 + Math.sin(a) * 80 * unit, 0.1, 120), 0),
          ],
          { duration: 1500, delay: 120 + i * 25, easing: 'ease-out' },
        ),
      )
    }
    drawn += sparkBurst(front, stage, centre.x, centre.y, count(12), {
      speed: [90, 260],
      gravity: 90,
      colours: [...BRAND, ...LAVENDERS],
      star: 0.5,
      size: [6, 12],
      life: [1200, 2200],
      delayMs: 200,
    })
    drawn += rainOver(ctx, count(8), BRAND, 900)
    // Four glints on the edges of the photo area.
    const edges: readonly (readonly [number, number])[] = [
      [area.x0, area.y0],
      [area.x1, area.y0],
      [area.x0, area.y1],
      [area.x1, area.y1],
    ]
    edges.slice(0, count(4)).forEach(([fx, fy], i) => {
      const x = fx * width
      const y = fy * height
      note(
        front.add(
          star4(between(rnd, 26, 44) * unit, pickOf(rnd, LAVENDERS)),
          [frame(at(x, y, 0), 0), frame(at(x, y, 1.1, 45), 1, 0.5), frame(at(x, y, 0, 90), 0)],
          { duration: 700, delay: 200 + i * 170, easing: 'ease-in-out' },
        ),
      )
    })
    return drawn
  },
} as const satisfies AmbianceFx
