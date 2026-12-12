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
import { disc, ember, glow, star4, streak } from '../sprites'
import type { Pool } from '../particles'
import type { AmbianceFx, BurstContext } from './types'

const svgNs = 'http://www.w3.org/2000/svg'
const px = (n: number): string => n.toFixed(1) + 'px'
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

const COALS = [
  'var(--fx-bivouac-flame)',
  'var(--fx-bivouac-ember)',
  'var(--fx-bivouac-spark)',
  'var(--fx-bivouac-hot)',
] as const

/** One coal: a soft ellipse of light, `w` by `h` px, with a hotter heart (the glow sprite resized). */
const coal = (w: number, h: number, colour: string): HTMLElement => {
  const node = glow(w, colour)
  node.style.width = `${w.toFixed(1)}px`
  node.style.height = `${h.toFixed(1)}px`
  node.style.margin = `${(-h / 2).toFixed(1)}px 0 0 ${(-w / 2).toFixed(1)}px`
  node.style.background = `radial-gradient(ellipse at 50% 55%, var(--fx-bivouac-hot) 0 10%, ${colour} 24%, color-mix(in oklch, ${colour} 45%, transparent) 50%, transparent 72%)`
  return node
}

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
  const dy = between(rnd, 80, 130) * unit
  const heading = Math.round(Math.atan2(dy, dx) * (180 / Math.PI))
  pool.add(
    streak(260 * unit, 4.2 * unit, 'var(--fx-bivouac-star-blue)'),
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
  createAmbient: ({ layer, stage, level, moving, rnd, pool, scheduler, adopt }) => {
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

    // The fire's body, full only, drawn first so everything of the bed sits on it: a vertical gradient
    // (warm at the foot, gone 190 px up), full width and brightest at the centre, that breathes.
    if (full) {
      const fire = pool('glow')
      const bed = document.createElement('i')
      const bs = bed.style
      bs.position = 'absolute'
      bs.left = '0'
      bs.top = '0'
      bs.display = 'block'
      bs.pointerEvents = 'none'
      bs.width = px(width)
      bs.height = px(190 * unit)
      bs.margin = '0'
      bs.transformOrigin = '50% 100%'
      bs.background = [
        'radial-gradient(ellipse 55% 100% at 50% 100%, color-mix(in oklch, var(--fx-bivouac-glow) 62%, transparent), transparent 78%)',
        'linear-gradient(0deg, color-mix(in oklch, var(--fx-bivouac-glow) 46%, transparent), transparent)',
      ].join(', ')
      const base = height - 190 * unit
      const put = (scaleY: number): string =>
        'translate3d(0, ' + base.toFixed(1) + 'px, 0) scale(1, ' + scaleY + ')'
      fire.add(
        bed,
        [
          { opacity: 0.72, transform: put(1) },
          { opacity: 1, transform: put(1.14) },
          { opacity: 0.78, transform: put(0.96) },
          { opacity: 0.72, transform: put(1) },
        ],
        { duration: 4100, iterations: Infinity, easing: 'ease-in-out' },
      )
    }

    // The coal mass: low, dark, irregular lumps at the foot with a hot rim; the washes and cores below
    // are drawn over it, so the lumps glow from within. Still decor.
    const lumps = document.createElementNS(svgNs, 'svg')
    lumps.setAttribute('viewBox', '0 0 1280 30')
    lumps.setAttribute('preserveAspectRatio', 'none')
    lumps.style.position = 'absolute'
    lumps.style.left = '0'
    lumps.style.bottom = px(6 * unit)
    lumps.style.width = '100%'
    lumps.style.height = px(30 * unit)
    lumps.style.pointerEvents = 'none'
    let edge = 'M0 30 L0 20'
    for (let x = 0; x < 1280; x += 26)
      edge +=
        ' Q' +
        (x + 13) +
        ' ' +
        between(rnd, 8, 15).toFixed(1) +
        ' ' +
        (x + 26) +
        ' ' +
        between(rnd, 12, 22).toFixed(1)
    const body = document.createElementNS(svgNs, 'path')
    body.setAttribute('d', edge + ' L1280 30 Z')
    body.style.fill = 'color-mix(in oklch, var(--decor-weft-dark) 92%, transparent)'
    const rim = document.createElementNS(svgNs, 'path')
    rim.setAttribute('d', edge.replace('M0 30 L0 20', 'M0 20'))
    rim.setAttribute('fill', 'none')
    rim.setAttribute('stroke-width', '1.4')
    rim.setAttribute('vector-effect', 'non-scaling-stroke')
    rim.style.stroke = 'var(--fx-bivouac-glow)'
    rim.style.opacity = '0.55'
    lumps.append(body, rim)
    layer.appendChild(lumps)
    adopt(lumps)

    // Coals: a low bed of glowing embers at the foot, 14 in all: four wide washes of very different widths
    // laid in a row that overlaps (the body of the bed), four hot cores that flicker on their own
    // rhythm, and six pin-sized sparks at different heights. Nothing repeats, so it never reads as a row.
    const WASH_AT = [0.16, 0.4, 0.62, 0.86] as const
    for (let i = 0; i < coals.cap; i += 1) {
      const kind = i < 4 ? 'wash' : i < 8 ? 'core' : 'spark'
      let node: HTMLElement
      let top: number
      let left: number
      let peak: number
      if (kind === 'wash') {
        const w = (240 + ((i * 97) % 4) * 90 + between(rnd, 0, 40)) * unit
        node = coal(w, w * between(rnd, 0.22, 0.3), 'var(--fx-bivouac-glow)')
        left = (WASH_AT[i] ?? 0.5) * 100 + between(rnd, -3, 3)
        top = between(rnd, 98.8, 100.4)
        peak = between(rnd, 0.5, 0.7)
      } else if (kind === 'core') {
        const w = between(rnd, 50, 96) * unit
        node = coal(w, w * between(rnd, 0.4, 0.55), pickOf(rnd, COALS))
        left = 8 + (i - 4) * 27 + between(rnd, -5, 5)
        top = between(rnd, 98.2, 99.6)
        peak = between(rnd, 0.8, 1)
      } else {
        node = disc(between(rnd, 4, 6) * unit * 1.6, pickOf(rnd, HOT))
        left = between(rnd, 3, 97)
        top = between(rnd, 90.5, 99)
        peak = between(rnd, 0.7, 1)
      }
      node.style.left = left.toFixed(1) + '%'
      node.style.top = top.toFixed(1) + '%'
      if (moving) {
        const dur = kind === 'wash' ? between(rnd, 3600, 6200) : between(rnd, 700, 2400)
        const lo = peak * (kind === 'wash' ? 0.6 : 0.2)
        const grow = kind === 'wash' ? 1.06 : kind === 'core' ? 1.25 : 1.4
        coals.add(
          node,
          [
            { opacity: lo, transform: 'scale(1, 1)', offset: 0 },
            {
              opacity: peak,
              transform: 'scale(' + grow + ', ' + grow * 1.1 + ')',
              offset: between(rnd, 0.25, 0.4),
            },
            {
              opacity: peak * between(rnd, 0.45, 0.8),
              transform: 'scale(1.02, 1.05)',
              offset: between(rnd, 0.55, 0.7),
            },
            {
              opacity: peak * between(rnd, 0.7, 1),
              transform: 'scale(' + (grow - 0.08) + ', ' + grow + ')',
              offset: 0.85,
            },
            { opacity: lo, transform: 'scale(1, 1)', offset: 1 },
          ],
          { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.opacity = (peak * 0.85).toFixed(2)
        coals.place(node)
      }
    }

    // The wool strip of the phone's page (same tokens) along the very foot: the wall and the phones share it.
    const tartan = document.createElement('i')
    const ts = tartan.style
    ts.position = 'absolute'
    ts.left = '0'
    ts.bottom = '0'
    ts.width = '100%'
    ts.height = px(8 * unit)
    ts.pointerEvents = 'none'
    ts.background =
      'repeating-linear-gradient(90deg, var(--decor-warp) 0 ' +
      px(6 * unit) +
      ', transparent ' +
      px(6 * unit) +
      ' ' +
      px(12 * unit) +
      '), repeating-linear-gradient(0deg, var(--decor-weft) 0 ' +
      px(4 * unit) +
      ', var(--decor-weft-dark) ' +
      px(4 * unit) +
      ' ' +
      px(8 * unit) +
      ')'
    layer.appendChild(tartan)
    adopt(tartan)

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
