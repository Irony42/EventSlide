/**
 * Riviera: the photos keep their room, the sea is a thin band at the very foot (three low waves
 * scrolling at three speeds, at most 12 % of the height), 18 glints twinkling on the water (a third
 * of them sunset-coloured), one small far sail crossing the horizon in 110 s, three pink clouds
 * drifting very slowly, a sunset glow breathing behind, and now and then a gull along the horizon.
 * The arrival: a foam band crosses the foot, a spray of white and gold glints fountains from the
 * sea and falls back as drops, a flare opens on the horizon, a ripple widens, a crown of glints.
 *
 * Mock-up (the approved design, with its « Ce qui bouge » caps):
 * C:/src/eventslide-suivi/maquettes/ambiances-jardin-wahou-2026-12-11
 * No animated garland: the static ornaments are left alone.
 */
import { between, jitterMs, pickOf, type Pool } from '../particles'
import { at, frame, type Stage } from '../effects'
import { disc, glow, ring, star4, streak, waveGlint } from '../sprites'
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

/** A small sailing boat: sail and hull in one cut-out. */
const boat = (size: number): HTMLElement => {
  const node = box(size, size)
  node.style.margin = `${-size}px 0 0 ${-size / 2}px`
  node.style.clipPath =
    'polygon(50% 0, 94% 64%, 54% 64%, 54% 70%, 88% 70%, 76% 100%, 24% 100%, 12% 70%, 46% 70%, 46% 64%, 8% 64%)'
  node.style.background =
    'linear-gradient(180deg, var(--fx-riviera-sail) 0 64%, var(--fx-riviera-navy) 64%)'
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
  const seaY = height - 68 * unit
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const x = between(rnd, from, to) * width
    const rise = between(rnd, 70, 190) * unit
    const dx = between(rnd, -110, 110) * unit
    const size = between(rnd, 9, 24) * unit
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

    // The sail: small, far, above the sea, under the main frame. Stopped when nothing moves.
    const sail = boat(34 * unit)
    const sailY = height - 82 * unit
    if (moving) {
      const crossing = 110000
      boats.add(
        sail,
        [
          frame(at(-30 * unit, sailY, 1, -2), 0),
          frame(at(width * 0.05, sailY, 1, 2), 0.9, 0.03),
          frame(at(width * 0.3, sailY - unit, 1, -2), 0.9, 0.3),
          frame(at(width * 0.6, sailY, 1, 2), 0.9, 0.6),
          frame(at(width * 0.95, sailY - unit, 1, -2), 0.9, 0.97),
          frame(at(width + 30 * unit, sailY, 1, 2), 0),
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
    const { front, stage, level, centre } = ctx
    const { unit, width, height, rnd } = stage
    const k = level === 'full' ? 1 : 0.5
    const seaY = height - 56 * unit
    let drawn = 0
    // Foam crossing the foot.
    if (
      front.add(
        streak(700 * unit, 6 * unit, 'var(--fx-riviera-foam)'),
        [
          frame(`translate3d(${-300 * unit}px, ${seaY}px, 0) scaleX(.8)`, 0),
          frame(`translate3d(${width * 0.55}px, ${seaY - 6 * unit}px, 0) scaleX(1.3)`, 0.95, 0.5),
          frame(`translate3d(${width + 400 * unit}px, ${seaY}px, 0) scaleX(1.6)`, 0),
        ],
        { duration: 1700, easing: 'cubic-bezier(.3,.5,.4,1)' },
      ) !== null
    )
      drawn += 1
    // A flare opens on the horizon (a halo: full level only), a ripple widens under the photo.
    if (
      level === 'full' &&
      front.add(
        glow(380 * unit, 'var(--fx-riviera-sunset)'),
        [
          frame(at(width * 0.8, height - 80 * unit, 0.3), 0),
          frame(at(width * 0.8, height - 80 * unit, 1.2), 0.9, 0.35),
          frame(at(width * 0.8, height - 80 * unit, 1.7), 0),
        ],
        { duration: 2200, easing: 'ease-out' },
      ) !== null
    )
      drawn += 1
    if (
      front.add(
        ring(400 * unit, 'var(--fx-riviera-foam)'),
        [
          frame(`translate3d(${centre.x}px, ${height - 48 * unit}px, 0) scale(.2, .05)`, 0.9),
          frame(`translate3d(${centre.x}px, ${height - 48 * unit}px, 0) scale(2.2, .32)`, 0),
        ],
        { duration: 1800, easing: 'cubic-bezier(.2,.7,.3,1)' },
      ) !== null
    )
      drawn += 1
    drawn += spray(ctx, Math.round(38 * k), 0.06, 0.94, SEA_SPARKS)
    drawn += spray(ctx, Math.round(12 * k), 0.44, 0.7, WARM_SPARKS, 200)
    const crown = Math.round(12 * k)
    for (let i = 0; i < crown; i += 1) {
      const a = (i / crown) * Math.PI * 2
      const x = centre.x + Math.cos(a) * 380 * unit * between(rnd, 0.92, 1.08)
      const y = centre.y + Math.sin(a) * 380 * unit * 0.62 * between(rnd, 0.92, 1.08)
      const size = between(rnd, 24, 40) * unit
      if (
        front.add(
          star4(size, pickOf(rnd, SEA_SPARKS)),
          [frame(at(x, y, 0), 0), frame(at(x, y, 1.1, 45), 1, 0.45), frame(at(x, y, 0, 90), 0)],
          { duration: 720, delay: 250 + i * 70 },
        ) !== null
      )
        drawn += 1
    }
    return drawn
  },
} as const satisfies AmbianceFx
