/**
 * Noces. Behind the photographs: 14 rose petals that tumble down in 13 to 22 s, 10 white and
 * champagne bokehs drifting up, and 12 gold glints; every 14 to 24 s eight more petals cross the
 * wall. The arrival is a petal shower kept off the photo centre, eight petals that lift from the
 * foot of the photo area, a soft gold bloom, a crown of gold glints and a spray of gold grains.
 *
 * The thin gold corner ornament (version B, no roses) and the white carton frames are not particles:
 * they are the frames' own paint, in features/wall/components/fx/AmbianceFrames.module.css (hooked on the
 * wall root, only while this decor is mounted). No static garland to hide.
 * Mock-up (the approved design): C:/src/eventslide-suivi/maquettes/ambiances-soiree-wahou-2026-12-11
 */
import { between, pickOf } from '../particles'
import { at, frame, rise, sparkBurst } from '../effects'
import type { Stage } from '../effects'
import { bokeh, glow, petal, star4 } from '../sprites'
import type { Pool } from '../particles'
import type { AmbianceFx } from './types'

const PETALS = [
  'var(--fx-noces-burgundy)',
  'var(--fx-noces-carmine)',
  'var(--fx-noces-burgundy)',
  'var(--fx-noces-petal-rose)',
] as const
const BOKEHS = [
  'var(--fx-noces-petal-rose)',
  'var(--fx-noces-blush-deep)',
  'var(--fx-noces-petal-rose)',
  'var(--fx-noces-bokeh)',
] as const
const GOLDS = ['var(--fx-noces-gold)', 'var(--fx-gold)', 'var(--fx-amber)'] as const

/**
 * A soft ring of light: a wide feathered band, not a hairline. The sprite `ring` is a 3 px border that
 * scales into a thin circle a projector draws crudely; this is a radial gradient whose band widens with it.
 * The « mariés » moment uses it; the arrival burst draws no ring at all (`ambiances.test.ts`).
 */
export const halo = (size: number, colour: string): HTMLElement => {
  const node = glow(size, colour)
  node.style.background = `radial-gradient(circle closest-side, transparent 38%, color-mix(in oklch, ${colour} 55%, transparent) 60%, color-mix(in oklch, ${colour} 18%, transparent) 78%, transparent 100%)`
  return node
}

/** The dotted red line along the foot of the wall (the mock-up's `dots`): a static strip, no node of a pool. */
const dotted = (stage: Stage): HTMLElement => {
  const { unit, width, height } = stage
  const node = document.createElement('i')
  const style = node.style
  style.position = 'absolute'
  style.left = `${(14 * unit).toFixed(1)}px`
  style.width = `${(width - 28 * unit).toFixed(1)}px`
  style.top = `${(height - 22 * unit).toFixed(1)}px`
  style.height = `${(6 * unit).toFixed(1)}px`
  style.pointerEvents = 'none'
  style.opacity = '0.85'
  style.background = `radial-gradient(circle closest-side, var(--fx-noces-carmine) 0 62%, transparent 70%) 0 0 / ${(14 * unit).toFixed(1)}px 100% repeat-x`
  return node
}

/** A petal turning over as it goes: a 3D flip plus a spin, about its centre. */
const tumble = (x: number, y: number, flip: number, spin: number, scale = 1): string =>
  `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate3d(1, 0.5, 0.3, ${flip.toFixed(0)}deg) rotate(${spin.toFixed(0)}deg) scale(${scale.toFixed(2)})`

/** One petal falling the whole height of the layer, from above the top to below the foot. */
const fall = (
  pool: Pool,
  stage: Stage,
  x: number,
  size: number,
  durMs: number,
  sway: number,
  delayMs: number,
  loop: boolean,
): void => {
  const { height, rnd } = stage
  const spin = between(rnd, 0, 360)
  const node = petal(size, pickOf(rnd, PETALS))
  pool.add(
    node,
    [
      frame(tumble(x, -size, 0, spin), 0),
      frame(tumble(x + sway, height * 0.3, 170, spin + 60), 0.95, 0.08),
      frame(tumble(x - sway * 0.6, height * 0.65, 360, spin + 120), 0.95, 0.6),
      frame(tumble(x + sway * 0.3, height + size, 520, spin + 180), 0),
    ],
    {
      duration: durMs,
      delay: delayMs,
      iterations: loop ? Infinity : 1,
      easing: 'linear',
    },
  )
}

export const nocesFx = {
  ambient: { petals: 14, bokeh: 10, glints: 12, drift: 8 },
  /** The `--fx-noces-*` tokens of `tokens.css` this ambiance draws with (guarded: none orphaned, none missing). */
  palette: [
    '--fx-noces-petal',
    '--fx-noces-petal-rose',
    '--fx-noces-blush',
    '--fx-noces-blush-deep',
    '--fx-noces-gold',
    '--fx-noces-bokeh',
    '--fx-noces-burgundy',
    '--fx-noces-carmine',
  ],
  burst: 64,
  createAmbient: ({ layer, stage, level, moving, rnd, pool, scheduler, adopt }) => {
    const { unit, width, height } = stage
    const petals = pool('petals')
    for (let i = 0; i < petals.cap; i += 1) {
      const size = between(rnd, 16, 28) * unit
      // Two petals in five fall along the side margins, where no tile covers them: the roses stay in view.
      const margin = i % 5 < 2
      const x = margin
        ? (rnd() < 0.5 ? between(rnd, 0.004, 0.036) : between(rnd, 0.964, 0.996)) * width
        : between(rnd, 0, 1) * width
      if (moving) {
        const dur = between(rnd, 13000, 22000)
        fall(
          petals,
          stage,
          x,
          size,
          dur,
          between(rnd, -90, 90) * unit * (margin ? 0.15 : 1),
          -rnd() * dur,
          true,
        )
      } else {
        const node = petal(size, pickOf(rnd, PETALS))
        node.style.transform = tumble(
          x,
          between(rnd, 0.08, 0.92) * height,
          40,
          between(rnd, 0, 360),
        )
        node.style.opacity = '0.9'
        petals.place(node)
      }
    }
    // Bokehs: soft discs, so not on a low machine.
    if (level !== 'half') {
      const bokehs = pool('bokeh')
      for (let i = 0; i < bokehs.cap; i += 1) {
        const size = between(rnd, 70, 170) * unit
        const node = bokeh(size, pickOf(rnd, BOKEHS))
        const x = between(rnd, 0.03, 0.97) * width
        const opacity = between(rnd, 0.7, 1)
        if (moving)
          rise(
            bokehs,
            stage,
            node,
            x,
            size,
            between(rnd, 16000, 30000),
            opacity,
            between(rnd, -40, 40) * unit,
          )
        else {
          node.style.transform = at(x, between(rnd, 0.1, 0.9) * height)
          node.style.opacity = (opacity * 0.6).toFixed(2)
          bokehs.place(node)
        }
      }
      const glints = pool('glints')
      for (let i = 0; i < glints.cap; i += 1) {
        const node = star4(between(rnd, 18, 32) * unit, pickOf(rnd, GOLDS))
        const x = between(rnd, 0.04, 0.96) * width
        const y = between(rnd, 0.05, 0.92) * height
        if (moving) {
          const dur = between(rnd, 5000, 11000)
          glints.add(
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
          node.style.opacity = '0.8'
          glints.place(node)
        }
      }
    }
    // The dotted line along the foot of the wall, still whatever the level.
    const dots = dotted(stage)
    layer.appendChild(dots)
    adopt(dots)
    // Every 14 to 24 s, eight more petals cross the wall.
    if (moving) {
      const drift = pool('drift')
      scheduler.every(
        () => between(rnd, 14000, 24000),
        () => {
          for (let i = 0; i < drift.cap; i += 1)
            fall(
              drift,
              stage,
              between(rnd, 0, 1) * width,
              between(rnd, 14, 26) * unit,
              between(rnd, 9000, 14000),
              between(rnd, -90, 90) * unit,
              between(rnd, 0, 700),
              false,
            )
        },
      )
    }
  },
  fire: ({ front, stage, level, area, centre }) => {
    const { rnd, unit, width, height } = stage
    const k = level === 'full' ? 1 : 0.5
    let drawn = 0
    const note = (added: unknown): void => {
      if (added !== null) drawn += 1
    }
    const clearX0 = (area.x0 + (area.x1 - area.x0) * 0.3) * width
    const clearX1 = (area.x0 + (area.x1 - area.x0) * 0.7) * width
    // A shower of petals across the wall, none through the middle of the photo area.
    const showers = Math.round(22 * k)
    for (let i = 0; i < showers; i += 1) {
      let x = between(rnd, 0, 1) * width
      if (x > clearX0 && x < clearX1) x = x < centre.x ? clearX0 : clearX1
      const size = between(rnd, 16, 30) * unit
      const dur = between(rnd, 3500, 4600)
      const sway = between(rnd, 40, 110) * unit * (rnd() < 0.5 ? -1 : 1)
      const spin = between(rnd, 0, 360)
      note(
        front.add(
          petal(size, pickOf(rnd, PETALS)),
          [
            frame(tumble(x, -40 * unit, 0, spin), 0),
            frame(tumble(x + sway * 0.4, height * 0.25, 160, spin + 60), 1, 0.08),
            frame(tumble(x + sway, height + 40 * unit, 440, spin + 160), 0.9),
          ],
          { duration: dur, delay: between(rnd, 0, 900), easing: 'ease-in' },
        ),
      )
    }
    // Eight petals lift out of the foot of the photo area, turn over and settle.
    for (let i = 0; i < Math.round(8 * k); i += 1) {
      const x = centre.x + between(rnd, -0.4, 0.4) * (area.x1 - area.x0) * width
      const y = area.y1 * height
      const dx = between(rnd, -120, 120) * unit
      note(
        front.add(
          petal(between(rnd, 16, 28) * unit, pickOf(rnd, PETALS)),
          [
            frame(tumble(x, y, 0, 0, 0.5), 0),
            frame(tumble(x + dx * 0.4, y - between(rnd, 90, 170) * unit, 160, 40), 1, 0.3),
            frame(tumble(x + dx, y + between(rnd, 40, 90) * unit, 440, 90, 0.9), 0),
          ],
          { duration: between(rnd, 2200, 3200), delay: 300 + i * 120, easing: 'ease-out' },
        ),
      )
    }
    // A soft gold bloom from the middle of the photo area: a filled glow, never an outline (the feathered
    // ring it replaces still read as a big circle across the photo; art review 12/12).
    note(
      front.add(
        glow(400 * unit, 'var(--fx-noces-gold)'),
        [
          frame(at(centre.x, centre.y, 0.2), 0),
          frame(at(centre.x, centre.y, 1.1), 0.4, 0.3),
          frame(at(centre.x, centre.y, 1.7), 0),
        ],
        { duration: 1900, easing: 'ease-out' },
      ),
    )
    // A crown of gold glints round the photo area.
    const rx = ((area.x1 - area.x0) / 2) * width
    const ry = ((area.y1 - area.y0) / 2) * height
    const crown = Math.round(14 * k)
    for (let i = 0; i < crown; i += 1) {
      const a = (i / crown) * Math.PI * 2
      const x0 = centre.x + Math.cos(a) * rx
      const y0 = centre.y + Math.sin(a) * ry
      note(
        front.add(
          star4(between(rnd, 16, 34) * unit, pickOf(rnd, GOLDS)),
          [
            frame(at(x0, y0, 0), 0),
            frame(at(x0 + Math.cos(a) * 40 * unit, y0 + Math.sin(a) * 30 * unit, 1.1, 40), 1, 0.45),
            frame(at(x0 + Math.cos(a) * 80 * unit, y0 + Math.sin(a) * 60 * unit, 0, 90), 0),
          ],
          { duration: between(rnd, 900, 1400), delay: i * 30, easing: 'ease-out' },
        ),
      )
    }
    drawn += sparkBurst(front, stage, centre.x, centre.y, Math.round(10 * k), {
      speed: [60, 190],
      gravity: 60,
      colours: GOLDS,
      star: 0.5,
      size: [4, 8],
      life: [1400, 2400],
      delayMs: 200,
    })
    return drawn
  },
} as const satisfies AmbianceFx
