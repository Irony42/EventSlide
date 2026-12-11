/**
 * Guinguette: ONE festoon of 22 bulbs on a sagging wire that sways as a single body (each bulb a
 * little behind its neighbour), 14 fireflies drifting and blinking, a warm glow breathing under the
 * wire, and every 14 to 22 s a wave of light along the bulbs, one way or the other.
 * The arrival: a wave of light along the string, two paper cannons at the bottom corners plus a
 * light rain from the top, bulb sparks and a crown of glints.
 *
 * Mock-up (the approved design, with its « Ce qui bouge » caps):
 * C:/src/eventslide-suivi/maquettes/ambiances-jardin-wahou-2026-12-11
 * It draws an animated garland, so it opts in to hiding the static one.
 */
import { between, jitterMs, pickOf, type Pool } from '../particles'
import { at, confetti, frame, glint, sparkBurst, type Stage } from '../effects'
import { bulb, confettiPiece, disc, glow, star4 } from '../sprites'
import type { AmbianceFx, BurstContext } from './types'

const BULBS = 22

/** Warm bulb colours, as the mock-up's six whites and ambers. */
const BULB_TONES = [
  'var(--fx-guinguette-bulb)',
  'var(--fx-guinguette-bulb-hot)',
  'var(--fx-guinguette-bulb)',
  'var(--fx-guinguette-glow)',
] as const

/** Paper (crêpe) confetti: gingham red, kraft, cream, mustard, firefly green. */
const PAPER = [
  'var(--fx-guinguette-gingham)',
  'var(--fx-guinguette-kraft)',
  'var(--fx-guinguette-cloth)',
  'var(--fx-guinguette-mustard)',
  'var(--fx-guinguette-firefly)',
] as const

/** Where bulb `k` (1-based) of `of` hangs: an even spacing on one sagging wire, in stage pixels. */
export const festoonPoint = (stage: Stage, k: number, of = BULBS): { x: number; y: number } => {
  const t = k / (of + 1)
  return {
    x: t * stage.width,
    y: (16 + 4 * 36 * t * (1 - t)) * stage.unit + 8 * stage.unit,
  }
}

const wireOf = (stage: Stage): SVGSVGElement => {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 1280 120')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.style.position = 'absolute'
  svg.style.left = '0'
  svg.style.top = '0'
  svg.style.width = '100%'
  svg.style.height = `${(120 * stage.unit).toFixed(0)}px`
  svg.style.pointerEvents = 'none'
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', 'M0 16 Q640 88 1280 16')
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke-width', '2.4')
  path.setAttribute('stroke-linecap', 'round')
  path.style.stroke = 'var(--fx-guinguette-wire)'
  svg.appendChild(path)
  return svg
}

/** A volley of paper from a corner: thrown up and across, slowed by the air, fluttering down. */
const cannon = (
  { front, stage, level }: BurstContext,
  fromX: number,
  towards: 1 | -1,
  count: number,
): number => {
  const { rnd, unit, height } = stage
  const fromY = height - 16 * unit
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const apexX = fromX + towards * between(rnd, 120, 520) * unit
    const apexY = height * between(rnd, 0.18, 0.5)
    const endX = apexX + towards * between(rnd, 20, 160) * unit
    const turn = between(rnd, -720, 720)
    const dur = between(rnd, 2800, 4000)
    const node = confettiPiece(between(rnd, 6, 12) * unit, pickOf(rnd, PAPER))
    if (
      front.add(
        node,
        [
          frame(at(fromX, fromY, 1, 0), 0),
          frame(at(fromX + (apexX - fromX) * 0.7, apexY + 30 * unit, 1, turn * 0.3), 1, 0.12),
          frame(at(apexX, apexY, 1, turn * 0.5), 1, 0.3),
          frame(at(endX, height + 30 * unit, 1, turn), level === 'full' ? 0.9 : 0.7),
        ],
        {
          duration: dur,
          delay: between(rnd, 0, 280),
          easing: 'cubic-bezier(.2,.6,.4,1)',
        },
      ) !== null
    )
      added += 1
  }
  return added
}

/** A light that runs once along the bulbs, left to right or the other way. Full level only. */
const wave = (pool: Pool, stage: Stage, direction: 1 | -1, delayMs = 0): void => {
  for (let i = 0; i < BULBS; i += 1) {
    const index = direction === 1 ? i : BULBS - 1 - i
    const { x, y } = festoonPoint(stage, i + 1)
    const tone = BULB_TONES[i % BULB_TONES.length] ?? 'var(--fx-guinguette-bulb)'
    pool.add(
      glow(46 * stage.unit, tone),
      [
        frame(at(x, y, 0.8), 0.4),
        frame(at(x, y, 2.4), 1, 0.3),
        frame(at(x, y, 1.35), 1, 0.6),
        frame(at(x, y, 0.95), 0),
      ],
      { duration: 820, delay: delayMs + index * 55, easing: 'ease-out' },
    )
  }
}

export const guinguetteFx = {
  ambient: { bulbs: BULBS, fireflies: 14, glow: 1, wave: BULBS },
  /** The `--fx-guinguette-*` tokens of `tokens.css` this ambiance draws with (guarded: none orphaned, none missing). */
  palette: [
    '--fx-guinguette-bulb',
    '--fx-guinguette-bulb-hot',
    '--fx-guinguette-glow',
    '--fx-guinguette-firefly',
    '--fx-guinguette-firefly-halo',
    '--fx-guinguette-kraft',
    '--fx-guinguette-gingham',
    '--fx-guinguette-cloth',
    '--fx-guinguette-mustard',
    '--fx-guinguette-wire',
    '--fx-guinguette-spark',
  ],
  burst: 80,
  hidesStaticGarland: true,
  createAmbient: ({ layer, stage, level, moving, rnd, scheduler, pool, adopt }) => {
    const { unit, width, height } = stage
    const bulbs = pool('bulbs')
    const flies = pool('fireflies')
    const wire = wireOf(stage)
    layer.appendChild(wire)
    adopt(wire)

    // A warm glow that breathes under the wire (dropped at `half`).
    if (level === 'full') {
      const warm = pool('glow')
      const node = glow(width * 0.7, 'var(--fx-guinguette-glow)')
      warm.add(
        node,
        [
          frame(at(width / 2, 40 * unit, 1), 0.16),
          frame(at(width / 2, 40 * unit, 1.06), 0.3),
          frame(at(width / 2, 40 * unit, 1), 0.16),
        ],
        { duration: 9000, iterations: Infinity, easing: 'ease-in-out' },
      )
    }

    // Twenty-two bulbs, one size, one wire. They sway together, each a little behind the last.
    // A lighter level hangs fewer bulbs, still spread over the whole wire.
    const hung = Math.min(BULBS, bulbs.cap)
    for (let k = 1; k <= hung; k += 1) {
      const { x, y } = festoonPoint(stage, k, hung)
      const node = bulb(15 * unit, BULB_TONES[k % BULB_TONES.length] ?? 'var(--fx-guinguette-bulb)')
      if (level !== 'full') node.style.boxShadow = 'none'
      if (moving) {
        const sway = 2.4 * unit
        const flicker = between(rnd, 3600, 8400)
        bulbs.add(
          node,
          [
            frame(at(x - sway, y, 1, -2.4), 0.8),
            frame(at(x, y, 1, 0), 1, 0.35),
            frame(at(x + sway, y, 1, 2.4), 0.72, 0.65),
            frame(at(x - sway, y, 1, -2.4), 0.8),
          ],
          {
            duration: flicker,
            delay: -(k / hung) * 3600 - rnd() * 400,
            iterations: Infinity,
            easing: 'ease-in-out',
          },
        )
      } else {
        node.style.transform = at(x, y)
        node.style.opacity = '0.92'
        bulbs.place(node)
      }
    }

    if (!moving) return

    // Fireflies wander out from the margins and the top band, blinking on their own rhythm.
    for (let i = 0; i < flies.cap; i += 1) {
      const size = between(rnd, 5, 9) * unit
      const x0 =
        i < 6
          ? between(rnd, 0.03, 0.97) * width
          : (i % 2 === 0 ? between(rnd, 0.01, 0.04) : between(rnd, 0.96, 0.99)) * width
      const y0 = i < 6 ? between(rnd, 0.12, 0.26) * height : between(rnd, 0.25, 0.9) * height
      const dx = between(rnd, -140, 140) * unit
      const dy = between(rnd, -90, 90) * unit
      const dur = between(rnd, 14000, 26000)
      flies.add(
        disc(size, 'var(--fx-guinguette-firefly)'),
        [
          frame(at(x0, y0, 0.8), 0.1),
          frame(at(x0 + dx * 0.5, y0 + dy * 0.4, 1.2), 0.95, 0.25),
          frame(at(x0 + dx, y0 + dy, 0.9), 0.15, 0.5),
          frame(at(x0 + dx * 0.4, y0 + dy * 1.2, 1.15), 0.9, 0.75),
          frame(at(x0, y0, 0.8), 0.1),
        ],
        { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'ease-in-out' },
      )
    }

    // Every 14 to 22 s a wave of light along the bulbs (full level: it draws halos).
    if (level === 'full') {
      const waves = pool('wave')
      scheduler.every(
        () => jitterMs(14000, 22000, rnd),
        () => wave(waves, stage, rnd() < 0.5 ? 1 : -1),
      )
    }
  },
  fire: (ctx) => {
    const { front, stage, level, centre } = ctx
    const { unit, width, height, rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = sparkBurst(front, stage, centre.x, centre.y, Math.round(10 * k), {
      colours: BULB_TONES,
      speed: [100, 260],
      size: [3, 7],
      gravity: 120,
    })
    for (let i = 0; i < Math.round(10 * k); i += 1) {
      const a = (i / Math.round(10 * k)) * Math.PI * 2
      const x = centre.x + Math.cos(a) * 380 * unit * between(rnd, 0.92, 1.08)
      const y = centre.y + 150 * unit + Math.sin(a) * 380 * unit * 0.62 * between(rnd, 0.92, 1.08)
      const size = between(rnd, 28, 46) * unit
      if (
        front.add(
          star4(size, pickOf(rnd, BULB_TONES)),
          [frame(at(x, y, 0), 0), frame(at(x, y, 1.1, 45), 1, 0.45), frame(at(x, y, 0, 90), 0)],
          { duration: 720, delay: 200 + i * 70 },
        ) !== null
      )
        drawn += 1
    }
    if (level === 'full') {
      const before = front.live
      wave(front, stage, rnd() < 0.5 ? 1 : -1)
      drawn += front.live - before
    }
    drawn += cannon(ctx, 20 * unit, 1, Math.round(12 * k))
    drawn += cannon(ctx, width - 20 * unit, -1, Math.round(12 * k))
    drawn += confetti(front, stage, Math.round(12 * k), PAPER, 900)
    if (level === 'full') drawn += glint(front, stage, centre.x, height * 0.1, 300)
    return drawn
  },
} as const satisfies AmbianceFx
