/**
 * Riviera: the photos keep their room, the sea is a thin band at the very foot (three low waves
 * scrolling at three speeds, at most 12 % of the height), 18 glints twinkling on the water (a third
 * of them sunset-coloured), one small sailing boat (hull, mast, two sails, a wake) crossing the sea in 110 s, three pink clouds
 * drifting very slowly, a sunset glow breathing behind, and now and then a gull along the horizon.
 * The arrival: a feathered band of foam crosses the foot, a spray of small white and gold glints leaps from
 * the sea and falls back, never above the last row of tiles, a warm flare and a puff of foam spread on the
 * water with foam glints running out of it, and a crown of glints sparkles round the photograph.
 *
 * Mock-up (the approved design, with its « Ce qui bouge » caps):
 * C:/src/eventslide-suivi/maquettes/ambiances-jardin-wahou-2026-12-11
 * No animated garland: the static ornaments are left alone.
 */
import { between, jitterMs, pickOf, type Pool } from '../particles'
import { at, frame, type Stage } from '../effects'
import { disc, glow, star4, waveGlint } from '../sprites'
import type { AmbianceFx, BurstContext } from './types'

const SEA_SPARKS = [
  'var(--fx-riviera-foam)',
  'var(--fx-riviera-glint)',
  'var(--fx-riviera-foam)',
  'var(--fx-riviera-peach)',
] as const
const WARM_SPARKS = [
  'var(--fx-riviera-peach)',
  'var(--fx-riviera-foam)',
  'var(--fx-riviera-sunset)',
] as const

/**
 * The sail, in mock-up pixels: its waterline rides this far above the foot and its drawing is this tall, so
 * the whole boat stays in the strip of sea under the mosaic's last row (which ends 7 % above the foot).
 * Higher, on the horizon, it sailed behind the tiles and showed only through the glass of the join tile, as
 * a small triangle under the QR (art review 12/12).
 */
export const SAIL = { keel: 14, size: 30 } as const

/**
 * The ceiling of the arrival's sea, in mock-up pixels above the foot: no glint, drop or foam of the spray
 * reaches above it. The mosaic's last row of tiles ends 7 % (50.4 px) above the foot; a spray that rose
 * 190 px fountained over the tiles and read as stray stars on the photographs (art review 12/12).
 */
export const SEA_CEILING = 50

/**
 * The stretch of the foot (fractions of the width) the spray, the flare and the ripple keep to: between the
 * caption at the bottom left of a spotlight and the invitation card at the bottom right (the spotlight's
 * corner, the mosaic's last tile). Spread over the whole foot, glints crossed the card's QR and the caption's
 * words (art review 12/12).
 */
export const SEA_ZONE = { x0: 0.3, x1: 0.56 } as const

/** How far a glint of the spray drifts sideways, at most, in mock-up pixels. */
const SPRAY_DRIFT = 60

/**
 * The spray, in mock-up pixels: it leaves the water `from` above the foot, leaps `rise` and its glints are
 * `size` wide (1.2 times that at the top of the leap). Its highest edge, 14 + 24 + 7.2, stays under
 * `SEA_CEILING`.
 */
const SPRAY = { from: 14, rise: [8, 24], size: [5, 12] } as const

/**
 * How long each star of the arrival's crown twinkles; they light one after another, 110 ms apart, so the
 * crown still sparkles round the photograph once a spotlight's crossfade is over (art review 12/12).
 */
export const CROWN_MS = 1100

/** Height of each wave layer in mock-up pixels (1280 x 720): the three together reach 80, 11 % of the wall. */
const WAVES = [
  { h: 44, tile: 400, tone: 'var(--fx-riviera-navy)', mix: 94, crest: 0.4, ms: 24000 },
  { h: 64, tile: 240, tone: 'var(--fx-riviera-deep)', mix: 72, crest: 0.22, ms: 34000 },
  { h: 80, tile: 320, tone: 'var(--fx-riviera-sea)', mix: 42, crest: 0.18, ms: 48000 },
] as const

/** An absolutely placed box whose top-left corner is its anchor (waves, boat). */
const box = (width: number, height: number): HTMLElement => {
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

/** A strip of low waves: a body and a row of rounded crests, one tile wide, repeating without seam. */
const waveStrip = (
  width: number,
  height: number,
  tile: number,
  tone: string,
  mix: number,
  crest: number,
): HTMLElement => {
  const node = box(width, height)
  const bump = Math.max(6, height * 0.16)
  const body = `color-mix(in oklch, ${tone} ${mix}%, transparent)`
  const foam = `color-mix(in oklch, var(--fx-riviera-foam) ${Math.round(crest * 100)}%, transparent)`
  node.style.background = [
    `radial-gradient(ellipse 50% ${bump}px at 50% ${bump}px, ${body} 0 96%, transparent 100%) 0 0 / ${tile}px ${bump * 2}px repeat-x`,
    `linear-gradient(${body}, ${body}) 0 ${bump}px / 100% calc(100% - ${bump}px) no-repeat`,
    `radial-gradient(ellipse 50% 2px at 50% 1px, ${foam}, transparent) 0 0 / ${tile}px ${bump}px repeat-x`,
  ].join(', ')
  node.style.transformOrigin = '50% 100%'
  return node
}

const svgNs = 'http://www.w3.org/2000/svg'

/** One filled SVG shape of the boat (no stroke: every part is a filled outline, so it scales cleanly). */
const part = (d: string, fill: string, opacity = 1): SVGPathElement => {
  const path = document.createElementNS(svgNs, 'path')
  path.setAttribute('d', d)
  path.style.fill = fill
  if (opacity < 1) path.style.opacity = String(opacity)
  return path
}

/** The boat's drawing box, in its own units: its waterline is `BOAT_BOX.water` from the top. */
const BOAT_BOX = { w: 46, h: 34, water: 29 } as const

/**
 * A small sailing boat heading right: a brick hull with a pale gunwale, a mast, a mainsail and a jib lit by
 * the sunset on one side, and a short feathered wake trailing behind. Anchored on its waterline, at the
 * middle of the hull. A lone cut-out triangle read as a « back to top » button (art review 12/12).
 */
const boat = (size: number): HTMLElement => {
  const k = size / BOAT_BOX.h
  const width = BOAT_BOX.w * k
  const node = box(width, size)
  node.style.margin = `${(-BOAT_BOX.water * k).toFixed(1)}px 0 0 ${(-width / 2).toFixed(1)}px`
  node.style.overflow = 'visible'
  const wake = document.createElement('b')
  const ws = wake.style
  ws.position = 'absolute'
  ws.display = 'block'
  ws.width = `${(size * 2.2).toFixed(1)}px`
  ws.height = `${Math.max(3, size * 0.16).toFixed(1)}px`
  ws.left = `${(-size * 1.75).toFixed(1)}px`
  ws.top = `${((BOAT_BOX.water - 1.5) * k).toFixed(1)}px`
  ws.borderRadius = '50%'
  ws.background = [
    'radial-gradient(ellipse 50% 50% at 78% 50%,',
    'color-mix(in oklch, var(--fx-riviera-foam) 75%, transparent),',
    'color-mix(in oklch, var(--fx-riviera-foam) 25%, transparent) 55%, transparent)',
  ].join(' ')
  const svg = document.createElementNS(svgNs, 'svg')
  svg.setAttribute('viewBox', `0 0 ${BOAT_BOX.w} ${BOAT_BOX.h}`)
  svg.setAttribute('width', width.toFixed(1))
  svg.setAttribute('height', size.toFixed(1))
  svg.style.position = 'absolute'
  svg.style.left = '0'
  svg.style.top = '0'
  // The page's reset caps an svg at the width of its parent: the drawing sets its own size.
  svg.style.maxWidth = 'none'
  svg.style.width = `${width.toFixed(1)}px`
  svg.style.height = `${size.toFixed(1)}px`
  svg.style.overflow = 'visible'
  const sail = 'var(--fx-riviera-sail)'
  const shade = 'color-mix(in oklch, var(--fx-riviera-sail) 72%, var(--fx-riviera-sea))'
  const lit = 'color-mix(in oklch, var(--fx-riviera-sail) 80%, var(--fx-riviera-peach))'
  svg.append(
    // The mainsail, aft of the mast: a curved leech, its foot on the boom, shaded towards the mast.
    part('M21 2.5 Q14 11 6.5 24 L21 24 Z', lit),
    part('M21 2.5 Q19 13 17 24 L21 24 Z', shade, 0.55),
    // The jib, forward: smaller, its belly towards the bow.
    part('M23 6 Q31 14 36 23.5 L23 23.5 Z', sail),
    part('M23 6 Q25.5 15 26 23.5 L23 23.5 Z', shade, 0.45),
    // The mast and the boom.
    part('M21.3 1.5 h1.3 V25.5 h-1.3 Z', 'var(--fx-riviera-navy)'),
    part('M6 24 H22 v1 H6 Z', 'var(--fx-riviera-navy)', 0.8),
    // The hull: a brick sheer line rising to the bow, a pale gunwale, its keel just under the water.
    part(
      'M3 26 H43 Q41 31.5 35 32 H11 Q5.5 31.5 3 26 Z',
      'color-mix(in oklch, var(--fx-riviera-sunset) 70%, var(--fx-riviera-navy))',
    ),
    part('M3 26 H43 L42.4 27.4 H3.6 Z', 'var(--fx-riviera-sail)', 0.9),
  )
  node.append(wake, svg)
  return node
}

/** How far above the foot the arrival's foam runs, in mock-up pixels: below the corner card's lower edge. */
export const FOAM_LINE = 16

/**
 * The arrival's foam: a long band feathered at both ends and at its edges. The comet streak it replaced had
 * a hard bright head and read as a progress bar across the foot (art review 12/12).
 */
const foamBand = (length: number, thickness: number): HTMLElement => {
  const node = box(length, thickness)
  node.style.margin = `${-thickness / 2}px 0 0 ${-length / 2}px`
  node.style.borderRadius = '50%'
  node.style.background = [
    'radial-gradient(closest-side, color-mix(in oklch, var(--fx-riviera-foam) 85%, transparent),',
    'color-mix(in oklch, var(--fx-riviera-foam) 35%, transparent) 60%, transparent)',
  ].join(' ')
  return node
}

/** A gull seen from afar: a flat M. */
const gull = (size: number): HTMLElement => {
  const node = box(size, size * 0.4)
  node.style.margin = `${(-size * 0.4) / 2}px 0 0 ${-size / 2}px`
  node.style.clipPath =
    'polygon(0 40%, 25% 10%, 50% 55%, 75% 10%, 100% 40%, 75% 30%, 50% 80%, 25% 30%)'
  node.style.background = 'var(--fx-riviera-gull)'
  return node
}

const flyGull = (gulls: Pool, stage: Stage): void => {
  const { rnd, unit, width, height } = stage
  if (gulls.room <= 0) return
  const dir = rnd() < 0.8 ? 1 : -1
  const y0 = height - between(rnd, 98, 112) * unit
  const size = between(rnd, 22, 34) * unit
  const dur = between(rnd, 13000, 18000)
  const frames: Keyframe[] = []
  const beats = Math.floor(dur / 640)
  for (let i = 0; i <= beats; i += 1) {
    const t = i / beats
    const x =
      dir > 0 ? -50 * unit + t * (width + 100 * unit) : width + 50 * unit - t * (width + 100 * unit)
    const y = y0 + Math.sin(t * 5.5) * 4 * unit - t * 5 * unit
    frames.push({
      transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(1, ${i % 2 === 0 ? 1 : 0.4})`,
      opacity: t < 0.05 ? t * 18 : t > 0.94 ? (1 - t) * 15 : 0.9,
      offset: t,
    })
  }
  gulls.add(gull(size), frames, { duration: dur, easing: 'linear' })
}

/** Glints thrown up from the sea line in a spray, falling back as drops. */
const spray = (
  { front, stage }: BurstContext,
  count: number,
  from: number,
  to: number,
  colours: readonly string[],
  delayMs = 0,
): number => {
  const { rnd, unit, height, width } = stage
  const seaY = height - SPRAY.from * unit
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const x = between(rnd, from, to) * width
    const rise = between(rnd, SPRAY.rise[0], SPRAY.rise[1]) * unit
    const dx = between(rnd, -SPRAY_DRIFT, SPRAY_DRIFT) * unit
    const size = between(rnd, SPRAY.size[0], SPRAY.size[1]) * unit
    const node = rnd() < 0.4 ? star4(size, pickOf(rnd, colours)) : disc(size, pickOf(rnd, colours))
    if (
      front.add(
        node,
        [
          frame(at(x, seaY, 0.4), 0),
          frame(at(x + dx * 0.35, seaY - rise, 1.2, 60), 1, 0.3),
          frame(at(x + dx * 0.7, seaY - rise * 0.75, 1, 100), 1, 0.55),
          frame(at(x + dx, seaY + rise * 0.18, 0.5, 130), 0),
        ],
        {
          duration: between(rnd, 1100, 1900),
          delay: delayMs + between(rnd, 0, 700),
          easing: 'linear',
        },
      ) !== null
    )
      added += 1
  }
  return added
}

export const rivieraFx = {
  ambient: { waves: 3, glints: 18, boats: 1, gulls: 3, clouds: 3, glow: 1 },
  /** The `--fx-riviera-*` tokens of `tokens.css` this ambiance draws with (guarded: none orphaned, none missing). */
  palette: [
    '--fx-riviera-sea',
    '--fx-riviera-deep',
    '--fx-riviera-navy',
    '--fx-riviera-glint',
    '--fx-riviera-foam',
    '--fx-riviera-sail',
    '--fx-riviera-sunset',
    '--fx-riviera-peach',
    '--fx-riviera-gull',
  ],
  burst: 70,
  createAmbient: ({ stage, level, moving, rnd, scheduler, pool }) => {
    const { unit, width, height } = stage
    const waves = pool('waves')
    const glints = pool('glints')
    const boats = pool('boats')
    const gulls = pool('gulls')

    // The sea: front layer first, so the back wave is the one a lighter level drops.
    WAVES.forEach((w, i) => {
      const bandH = w.h * unit
      const tile = w.tile * unit
      const node = waveStrip(width + tile, bandH, tile, w.tone, w.mix, w.crest)
      const y = height - bandH
      if (moving) {
        waves.add(
          node,
          [frame(`translate3d(${-tile}px, ${y}px, 0)`, 1), frame(`translate3d(0px, ${y}px, 0)`, 1)],
          {
            duration: w.ms,
            iterations: Infinity,
            easing: 'linear',
            delay: -rnd() * w.ms * (i + 1),
          },
        )
      } else {
        node.style.transform = `translate3d(${-tile / 2}px, ${y}px, 0)`
        node.style.opacity = '1'
        waves.place(node)
      }
    })

    // Glints on the water, a third of them sunset-coloured and gathered on the right.
    for (let i = 0; i < glints.cap; i += 1) {
      const warm = i < Math.ceil(glints.cap / 3)
      const w = between(rnd, 18, warm ? 90 : 60) * unit
      const x = (warm ? between(rnd, 0.67, 0.88) : between(rnd, 0.02, 0.98)) * width
      const y = height - between(rnd, 8, warm ? 40 : 72) * unit
      const node = waveGlint(w, warm ? 'var(--fx-riviera-peach)' : 'var(--fx-riviera-glint)')
      if (moving) {
        const dur = between(rnd, 2400, 5200)
        glints.add(
          node,
          [frame(at(x, y, 0.7), 0.1), frame(at(x, y, 1.15), 0.95, 0.5), frame(at(x, y, 0.7), 0.1)],
          { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.transform = at(x, y)
        node.style.opacity = '0.7'
        glints.place(node)
      }
    }

    // The sail: small and far, on the strip of sea under the last row of tiles (`SAIL`). Stopped when
    // nothing moves.
    const sail = boat(SAIL.size * unit)
    const sailY = height - SAIL.keel * unit
    if (moving) {
      const crossing = 110000
      boats.add(
        sail,
        [
          frame(at(-60 * unit, sailY, 1, -1), 0),
          frame(at(width * 0.05, sailY, 1, 2), 0.9, 0.03),
          frame(at(width * 0.3, sailY - unit, 1, -2), 0.9, 0.3),
          frame(at(width * 0.6, sailY, 1, 2), 0.9, 0.6),
          frame(at(width * 0.95, sailY - unit, 1, -2), 0.9, 0.97),
          frame(at(width + 60 * unit, sailY, 1, 1), 0),
        ],
        { duration: crossing, delay: -rnd() * crossing, iterations: Infinity, easing: 'linear' },
      )
    } else {
      sail.style.transform = at(width * 0.62, sailY)
      sail.style.opacity = '0.9'
      boats.place(sail)
    }

    if (!moving) return

    // A gull along the horizon from time to time, one early so the wall shows it is alive.
    scheduler.after(1200, () => flyGull(gulls, stage))
    scheduler.every(
      () => jitterMs(14000, 22000, rnd),
      () => flyGull(gulls, stage),
    )

    // Pink clouds and the sunset glow breathe behind: dropped at `half`.
    if (level === 'full') {
      const clouds = pool('clouds')
      const halo = pool('glow')
      for (let i = 0; i < clouds.cap; i += 1) {
        const cw = (i === 0 ? 520 : i === 1 ? 380 : 300) * unit
        const y = (i === 0 ? 70 : i === 1 ? 112 : 40) * unit
        const x0 = (i === 0 ? 420 : i === 1 ? 860 : 120) * unit
        const x1 = (i === 0 ? 640 : i === 1 ? 600 : 300) * unit
        const node = glow(cw, 'var(--fx-riviera-peach)')
        const dur = (140 + i * 20) * 1000
        const t = (x: number, s: number): string =>
          `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(1, ${s})`
        clouds.add(
          node,
          [frame(t(x0, 0.22), 0.3), frame(t(x1, 0.22), 0.38), frame(t(x0, 0.22), 0.3)],
          {
            duration: dur,
            iterations: Infinity,
            easing: 'ease-in-out',
          },
        )
      }
      halo.add(
        glow(width * 0.5, 'var(--fx-riviera-sunset)'),
        [
          frame(at(width * 0.8, height - 60 * unit, 1), 0.18),
          frame(at(width * 0.8, height - 60 * unit, 1.08), 0.34),
          frame(at(width * 0.8, height - 60 * unit, 1), 0.18),
        ],
        { duration: 9000, iterations: Infinity, easing: 'ease-in-out' },
      )
    }
  },
  fire: (ctx) => {
    const { front, stage, level, centre, area } = ctx
    const { unit, width, height, rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    const foamY = height - FOAM_LINE * unit
    let drawn = 0
    // Foam crossing the foot, low in the strip of sea: under the invitation card, never across it.
    if (
      front.add(
        foamBand(700 * unit, 10 * unit),
        [
          frame(`translate3d(${-400 * unit}px, ${foamY}px, 0) scaleX(.8)`, 0),
          frame(`translate3d(${width * 0.45}px, ${foamY - 3 * unit}px, 0) scaleX(1.3)`, 0.85, 0.5),
          frame(`translate3d(${width + 600 * unit}px, ${foamY}px, 0) scaleX(1.6)`, 0),
        ],
        { duration: 1700, easing: 'cubic-bezier(.3,.5,.4,1)' },
      ) !== null
    )
      drawn += 1
    // A warm flare spreads on the water, flat and low under `SEA_CEILING`, and a puff of foam opens with foam
    // glints running out from it on both sides: all in the middle of `SEA_ZONE`, so nothing tints the card
    // or the caption. Filled and feathered, never an outline: the thin ellipse of a ring read as a stray
    // line on the sea (art review 12/12).
    const midX = ((SEA_ZONE.x0 + SEA_ZONE.x1) / 2) * width
    const flare = (scale: number): string =>
      `translate3d(${midX.toFixed(1)}px, ${(height - 22 * unit).toFixed(1)}px, 0) scale(${scale.toFixed(2)}, ${(scale * 0.12).toFixed(2)})`
    if (
      level === 'full' &&
      front.add(
        glow(380 * unit, 'var(--fx-riviera-sunset)'),
        [frame(flare(0.3), 0), frame(flare(0.95), 0.75, 0.35), frame(flare(1.2), 0)],
        { duration: 2200, easing: 'ease-out' },
      ) !== null
    )
      drawn += 1
    const puffY = height - 18 * unit
    if (
      front.add(
        foamBand(150 * unit, 8 * unit),
        [
          frame(`translate3d(${midX.toFixed(1)}px, ${puffY.toFixed(1)}px, 0) scaleX(.3)`, 0),
          frame(`translate3d(${midX.toFixed(1)}px, ${puffY.toFixed(1)}px, 0) scaleX(1)`, 0.9, 0.3),
          frame(`translate3d(${midX.toFixed(1)}px, ${puffY.toFixed(1)}px, 0) scaleX(1.6)`, 0),
        ],
        { duration: 1500, easing: 'cubic-bezier(.2,.7,.3,1)' },
      ) !== null
    )
      drawn += 1
    for (let i = 0; i < Math.round(6 * k); i += 1) {
      const side = i % 2 === 0 ? -1 : 1
      const rank = Math.floor(i / 2)
      const x0 = midX + side * (12 + rank * 22) * unit
      const x1 = x0 + side * between(rnd, 60, 90 + rank * 25) * unit
      const y = height - between(rnd, 10, 24) * unit
      if (
        front.add(
          waveGlint(between(rnd, 36, 62) * unit, pickOf(rnd, SEA_SPARKS)),
          [
            frame(at(x0, y, 0.5), 0),
            frame(at((x0 + x1) / 2, y, 1.1), 0.95, 0.35),
            frame(at(x1, y, 0.8), 0),
          ],
          { duration: between(rnd, 1300, 1700), delay: 120 + rank * 110, easing: 'ease-out' },
        ) !== null
      )
        drawn += 1
    }
    drawn += spray(ctx, Math.round(30 * k), SEA_ZONE.x0, SEA_ZONE.x1, SEA_SPARKS)
    drawn += spray(ctx, Math.round(8 * k), SEA_ZONE.x0 + 0.06, SEA_ZONE.x1 - 0.06, WARM_SPARKS, 200)
    // The crown rings the photograph that arrived and stays on it: on a mosaic tile it no longer spills onto
    // its neighbours (the join tile among them).
    const crown = Math.round(12 * k)
    const rx = Math.min(380 * unit, ((area.x1 - area.x0) / 2) * width * 0.92)
    const ry = Math.min(380 * unit * 0.62, ((area.y1 - area.y0) / 2) * height * 0.92)
    for (let i = 0; i < crown; i += 1) {
      const a = (i / crown) * Math.PI * 2
      const x = centre.x + Math.cos(a) * rx * between(rnd, 0.92, 1.0)
      const y = centre.y + Math.sin(a) * ry * between(rnd, 0.92, 1.0)
      const size = between(rnd, 24, 40) * unit
      if (
        front.add(
          star4(size, pickOf(rnd, SEA_SPARKS)),
          [frame(at(x, y, 0), 0), frame(at(x, y, 1.1, 45), 1, 0.45), frame(at(x, y, 0, 90), 0)],
          { duration: CROWN_MS, delay: 250 + i * 110 },
        ) !== null
      )
        drawn += 1
    }
    return drawn
  },
} as const satisfies AmbianceFx
