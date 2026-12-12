/**
 * Sortilège: a Halloween night, pale moon and mist. Behind the photographs: banks of mist drifting
 * slowly, fireflies wandering and blinking, candle glows of pumpkins at the foot, the moon's halo
 * breathing, and every 13 to 21 s a bat flapping across the wall. The arrival is two spiral arms of
 * embers around the frame, will-o'-the-wisps flaring round its edge, three bats leaving the frame's corner, two puffs of mist
 * and a spider lowering on its thread over the corner of the photo, looking around, and climbing
 * back. Faithful to the approved mock-up:
 * C:/src/eventslide-suivi/maquettes/ambiances-nuit-wahou-2026-12-11 (« Ce qui bouge », Sortilège).
 *
 * The mock-up's top string (swags carrying a lantern, a lantern and a hanging bat, every 200 px) and
 * its foot rule (a line broken by a crescent moon) are drawn as two SVG strips, one string each,
 * removed at stop. The real wall carries no static strip (base.css keeps the ornaments off the wall),
 * so there is no second garland to hide and nothing opts in. Level ladder: `half` keeps half the
 * fireflies and drops the mist, the glows, the halo and the lanterns' glow; `static` is lit
 * fireflies and the two strips.
 */
import { between, jitterMs, pickOf } from '../particles'
import { at, frame, type Stage } from '../effects'
import { bat, ember, glow } from '../sprites'
import type { Pool } from '../particles'
import type { AmbianceFx, BurstContext } from './types'

// Two banks sit in the free bands of a mosaic wall (under the string, along the foot), two between.
const MIST_TOPS = [36, 330, 640, 700] as const
const MIST_OPACITY = [0.22, 0.2, 0.3, 0.36] as const
const PUMPKINS = [180, 410, 640, 920, 1100] as const
const SWIRL = [
  'var(--fx-sortilege-lantern)',
  'var(--fx-sortilege-ember)',
  'var(--fx-sortilege-firefly)',
  'var(--fx-sortilege-lavender)',
  'var(--fx-sortilege-web)',
] as const
const FLAPS = 44
/** The will-o'-the-wisps that flare round the frame at an arrival. */
const WISPS = 8

const svgNs = 'http://www.w3.org/2000/svg'

/** One SVG shape painted by tokens (a presentation attribute cannot read a custom property). */
const shape = (
  tag: string,
  attrs: Readonly<Record<string, string | number>>,
  paint: { readonly fill?: string; readonly stroke?: string; readonly opacity?: number },
): SVGElement => {
  const node = document.createElementNS(svgNs, tag)
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value))
  node.style.fill = paint.fill ?? 'none'
  if (paint.stroke !== undefined) node.style.stroke = paint.stroke
  if (paint.opacity !== undefined) node.style.opacity = String(paint.opacity)
  return node
}

/** A strip of the mock-up's 1280 px wall, stretched over the layer: `height` mock-up pixels tall. */
const strip = (stage: Stage, height: number, edge: 'top' | 'bottom', inset = 0): SVGSVGElement => {
  const svg = document.createElementNS(svgNs, 'svg')
  svg.setAttribute('viewBox', `0 0 1280 ${height}`)
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.style.position = 'absolute'
  svg.style.left = '0'
  svg.style[edge] = `${(inset * stage.unit).toFixed(1)}px`
  svg.style.width = '100%'
  svg.style.height = `${(height * stage.unit).toFixed(1)}px`
  svg.style.pointerEvents = 'none'
  return svg
}

const PUMPKIN_AT = [410, 920, 1100] as const
const LANTERN_TILE = 200
const FOOT_TILE = 120

/**
 * The top string: per 200 px tile two swags of one string, a lantern at the 50 and 150 marks (cap,
 * body, foot, and a soft glow when the machine can afford it) and a bat hanging at the 100 mark.
 */
const lanternString = (stage: Stage, glows: boolean): SVGSVGElement => {
  const svg = strip(stage, 46, 'top')
  const lavender = 'var(--fx-sortilege-lavender)'
  if (glows) {
    // One soft radial gradient shared by every lantern glow: a flat disc would show a hard edge.
    const defs = document.createElementNS(svgNs, 'defs')
    const gradient = document.createElementNS(svgNs, 'radialGradient')
    gradient.setAttribute('id', 'sortilege-lantern-glow')
    for (const [offset, opacity] of [
      ['0', '0.55'],
      ['0.45', '0.2'],
      ['1', '0'],
    ] as const) {
      const stop = document.createElementNS(svgNs, 'stop')
      stop.setAttribute('offset', offset)
      stop.style.stopColor = 'var(--fx-sortilege-glow)'
      stop.style.stopOpacity = opacity
      gradient.append(stop)
    }
    defs.append(gradient)
    svg.append(defs)
  }
  for (let x0 = 0; x0 < 1280; x0 += LANTERN_TILE) {
    svg.append(
      shape(
        'path',
        {
          d: `M${x0} 4Q${x0 + 50} 24 ${x0 + 100} 4Q${x0 + 150} 24 ${x0 + 200} 4`,
          'stroke-width': 1.3,
        },
        { stroke: lavender, opacity: 0.85 },
      ),
    )
    for (const x of [x0 + 50, x0 + 150]) {
      svg.append(shape('path', { d: `M${x} 8V14`, 'stroke-width': 0.9 }, { stroke: lavender }))
      if (glows)
        svg.append(
          shape('circle', { cx: x, cy: 21, r: 17 }, { fill: 'url(#sortilege-lantern-glow)' }),
        )
      const cap = 'var(--fx-sortilege-bat)'
      svg.append(
        shape('rect', { x: x - 4, y: 14, width: 8, height: 2, rx: 0.8 }, { fill: cap }),
        shape(
          'rect',
          { x: x - 4, y: 16, width: 8, height: 10, rx: 2.6 },
          { fill: 'var(--fx-sortilege-lantern)' },
        ),
        shape('rect', { x: x - 4, y: 26, width: 8, height: 1.6, rx: 0.8 }, { fill: cap }),
      )
    }
    const x = x0 + 100
    svg.append(
      shape('path', { d: `M${x} 4V9`, 'stroke-width': 0.9 }, { stroke: lavender }),
      shape(
        'path',
        {
          d: `M${x} 11q-3 -5 -10 -3q2 2 3 5q2 -1 4 1q1 -1 3 -1q2 -2 4 -1q2 -1 3 1q1 -3 3 -5q-7 -2 -10 3z`,
        },
        { fill: 'var(--fx-sortilege-mist)' },
      ),
    )
  }
  return svg
}

/** The foot rule: a line broken by a crescent moon every 120 px, 4 px above the foot. */
const footRule = (stage: Stage): SVGSVGElement => {
  const svg = strip(stage, 20, 'bottom', 4)
  for (let x0 = 0; x0 < 1280; x0 += FOOT_TILE) {
    svg.append(
      shape(
        'path',
        { d: `M${x0} 10H${x0 + 46}M${x0 + 74} 10H${x0 + 120}` },
        { stroke: 'var(--fx-sortilege-ember)', opacity: 0.7 },
      ),
      shape(
        'path',
        { d: `M${x0 + 63} 3.5A7 7 0 1 0 ${x0 + 63} 16.5A5.4 5.4 0 1 1 ${x0 + 63} 3.5Z` },
        { fill: 'var(--fx-sortilege-firefly)' },
      ),
    )
  }
  return svg
}

/**
 * Three jack-o'-lanterns on the foot rule, dark against the mist with their faces lit (the mock-up's
 * pumpkins): a ribbed body, a stem, two eyes and a toothy mouth cut in the lantern colour.
 */
const pumpkins = (stage: Stage): SVGSVGElement => {
  const svg = strip(stage, 34, 'bottom', 16)
  for (const [index, cx] of PUMPKIN_AT.entries()) {
    const k = 1.05 + (index % 2) * 0.18
    const p = (dx: number, dy: number): string =>
      `${(cx + dx * k).toFixed(1)} ${(34 - dy * k).toFixed(1)}`
    svg.append(
      shape(
        'path',
        { d: `M${p(-2, 22)}L${p(-1, 27)}L${p(3, 27)}L${p(2, 22)}Z` },
        { fill: 'var(--fx-sortilege-bat)' },
      ),
      shape(
        'ellipse',
        { cx, cy: 34 - 10 * k, rx: 17 * k, ry: 11 * k, 'stroke-width': 1.1 },
        { fill: 'var(--fx-sortilege-bat)', stroke: 'var(--fx-sortilege-ember)' },
      ),
      shape(
        'path',
        {
          d: `M${p(-6, 0)}Q${p(-9, 10)} ${p(-6, 20)}M${p(6, 0)}Q${p(9, 10)} ${p(6, 20)}`,
          'stroke-width': 0.9,
        },
        { stroke: 'var(--fx-sortilege-glow)', opacity: 0.45 },
      ),
      shape(
        'path',
        {
          d: `M${p(-9, 13)}L${p(-4, 13)}L${p(-6.5, 8.5)}ZM${p(4, 13)}L${p(9, 13)}L${p(6.5, 8.5)}Z`,
        },
        { fill: 'var(--fx-sortilege-lantern)' },
      ),
      shape(
        'path',
        {
          d: `M${p(-8, 6)}L${p(-4, 4.5)}L${p(-2, 6.5)}L${p(0, 4.5)}L${p(2, 6.5)}L${p(4, 4.5)}L${p(8, 6)}L${p(5, 2.5)}L${p(-5, 2.5)}Z`,
        },
        { fill: 'var(--fx-sortilege-lantern-hot)' },
      ),
    )
  }
  return svg
}

/** A bat's path, with its wings beating (a scaleY) along it. `point(t)` is the position at t in 0..1. */
const flight = (point: (t: number) => { x: number; y: number }, opacity: number): Keyframe[] =>
  Array.from({ length: FLAPS + 1 }, (_, i) => {
    const t = i / FLAPS
    const { x, y } = point(t)
    const edge = i === 0 || i === FLAPS ? 0 : opacity
    return {
      transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(1, ${i % 2 === 0 ? 1 : 0.45})`,
      opacity: edge,
      offset: t,
    }
  })

const crossing = (pool: Pool, stage: Stage): void => {
  const { rnd, unit, width, height } = stage
  const y0 = between(rnd, 110, 270) * (height / 720)
  const phase = between(rnd, 0, 6)
  const amp = between(rnd, 24, 60) * unit
  const dir = rnd() < 0.8 ? -1 : 1
  pool.add(
    bat(between(rnd, 34, 48) * unit, 'var(--fx-sortilege-bat)'),
    flight(
      (t) => ({
        x: (dir < 0 ? width + 80 * unit : -80 * unit) + dir * (width + 160 * unit) * t,
        y: y0 + Math.sin(phase + t * 9) * amp - t * 40 * unit,
      }),
      1,
    ),
    { duration: between(rnd, 5200, 6800), easing: 'linear' },
  )
}

/**
 * The spider's thread: a hair `length` px long hanging from its anchor (`transform-origin` at its top), so
 * a `scale(1, s)` pays it out as the spider lowers and reels it in as it climbs. A node of its own, so the
 * box the burst's area must hold is the thread's (`confine.ts`): from the top of the wall it ran as a line
 * down the tile above the photograph (art review 12/12).
 */
const thread = (stage: Stage, length: number): HTMLElement => {
  const width = Math.max(1, stage.unit)
  const node = document.createElement('i')
  const style = node.style
  style.position = 'absolute'
  style.left = '0'
  style.top = '0'
  style.width = `${width.toFixed(1)}px`
  style.height = `${length.toFixed(1)}px`
  style.margin = `0 0 0 ${(-width / 2).toFixed(1)}px`
  style.transformOrigin = '50% 0'
  style.display = 'block'
  style.pointerEvents = 'none'
  style.opacity = '0'
  style.background = 'var(--fx-sortilege-web)'
  return node
}

/** The spider's body: an SVG centred on its anchor, where the thread ends. */
const spider = (stage: Stage): HTMLElement => {
  const { unit } = stage
  const node = document.createElement('i')
  const style = node.style
  style.position = 'absolute'
  style.left = '0'
  style.top = '0'
  style.width = `${(34 * unit).toFixed(1)}px`
  style.height = `${(26 * unit).toFixed(1)}px`
  style.margin = `${(-8 * unit).toFixed(1)}px 0 0 ${(-17 * unit).toFixed(1)}px`
  style.transformOrigin = `50% ${(8 * unit).toFixed(1)}px`
  style.display = 'block'
  style.pointerEvents = 'none'
  style.opacity = '0'
  const body = document.createElementNS(svgNs, 'svg')
  body.setAttribute('viewBox', '0 0 34 26')
  body.setAttribute('width', (34 * unit).toFixed(0))
  body.setAttribute('height', (26 * unit).toFixed(0))
  body.style.position = 'absolute'
  // The page's reset caps an svg at the width of its parent (0 here): the body sets its own size.
  body.style.maxWidth = 'none'
  body.style.width = `${(34 * unit).toFixed(0)}px`
  body.style.height = `${(26 * unit).toFixed(0)}px`
  body.style.left = '0'
  body.style.top = '0'
  const legs = document.createElementNS(svgNs, 'path')
  legs.setAttribute('d', 'M13 14L4 8L1 14M13 16L3 18L2 24M21 14L30 8L33 14M21 16L31 18L32 24')
  legs.setAttribute('fill', 'none')
  legs.setAttribute('stroke-width', '1.4')
  legs.setAttribute('stroke-linecap', 'round')
  legs.style.stroke = 'var(--fx-sortilege-web)'
  const abdomen = document.createElementNS(svgNs, 'ellipse')
  abdomen.setAttribute('cx', '17')
  abdomen.setAttribute('cy', '17')
  abdomen.setAttribute('rx', '6.5')
  abdomen.setAttribute('ry', '6')
  abdomen.style.fill = 'var(--fx-sortilege-web)'
  body.append(legs, abdomen)
  node.append(body)
  return node
}

const burst = ({ front, stage, level, area, centre }: BurstContext): number => {
  const { rnd, unit, width, height } = stage
  const k = level === 'full' ? 1 : 0.5
  const n = (count: number): number => Math.ceil(count * k)
  const cx = centre.x
  const cy = centre.y
  let drawn = 0

  // Two spiral arms of embers, pumpkin orange and moon lavender, turning around the frame.
  // Small unlit orbs, no white heart, strung out over three seconds so about ten are alive at once.
  const perArm = n(12)
  for (let arm = 0; arm < 2; arm += 1) {
    for (let i = 0; i < perArm; i += 1) {
      const a0 = arm * Math.PI + between(rnd, -0.2, 0.2)
      const reach = between(rnd, 260, 470) * unit
      const turns = between(rnd, 0.9, 1.3)
      const up = between(rnd, 60, 160) * unit
      const point = (t: number): string => {
        const r = reach * (1 - (1 - t) ** 2)
        const a = a0 + turns * Math.PI * 2 * t
        return at(
          cx + Math.cos(a) * r * 1.2,
          cy - 60 * unit + Math.sin(a) * r * 0.55 - up * t,
          0.4 + 0.6 * Math.min(1, t * 3),
        )
      }
      const added = front.add(
        glow(between(rnd, 8, 14) * 1.7 * unit, pickOf(rnd, SWIRL)),
        [0, 0.12, 0.35, 0.65, 1].map((t, index) =>
          frame(point(t), index === 0 || index === 4 ? 0 : 0.95, t),
        ),
        {
          duration: between(rnd, 1400, 2000),
          delay: i * 260 + between(rnd, 0, 90),
          easing: 'ease-out',
        },
      )
      if (added !== null) drawn += 1
    }
  }
  // Will-o'-the-wisps flare one after the other round the frame's edge and drift up as they fade. Small
  // filled lights, never an outline: the orange ring they replace scaled into a thin arc across the photo
  // (art review 12/12).
  const wisps = n(WISPS)
  const rx = ((area.x1 - area.x0) / 2) * width * 0.94
  const ry = ((area.y1 - area.y0) / 2) * height * 0.9
  for (let i = 0; i < wisps; i += 1) {
    const a = -Math.PI / 2 + (i / wisps) * Math.PI * 2 + between(rnd, -0.15, 0.15)
    const x = cx + Math.cos(a) * rx
    const y = cy + Math.sin(a) * ry
    const lift = between(rnd, 24, 48) * unit
    const added = front.add(
      ember(between(rnd, 20, 30) * unit, pickOf(rnd, SWIRL)),
      [
        frame(at(x, y, 0.2), 0),
        frame(at(x, y - lift * 0.3, 1.15), 1, 0.25),
        frame(at(x, y - lift * 0.7, 0.9), 0.8, 0.7),
        frame(at(x, y - lift, 0.4), 0),
      ],
      { duration: between(rnd, 1800, 2400), delay: 150 + i * 110, easing: 'ease-out' },
    )
    if (added !== null) drawn += 1
  }

  // Three bats leave the frame's top corner.
  const corner = { x: area.x1 * width, y: area.y0 * height + 40 * unit }
  for (let i = 0; i < n(3); i += 1) {
    const phase = between(rnd, 0, 6)
    const pace = 0.8 + i * 0.25
    const added = front.add(
      bat(between(rnd, 34, 44) * unit, 'var(--fx-sortilege-bat)'),
      flight(
        (t) => ({
          x: corner.x - 640 * unit * t * pace + Math.sin(phase + t * 9) * 24 * unit,
          y: corner.y - 150 * unit * t - Math.sin(t * 3.1) * 40 * unit + i * 30 * unit,
        }),
        1,
      ),
      { duration: 2800, delay: 200 + i * 320, easing: 'linear' },
    )
    if (added !== null) drawn += 1
  }

  // Two puffs of mist roll off the frame's foot (glows: full only).
  if (level === 'full') {
    const foot = area.y1 * height
    for (let i = 0; i < 2; i += 1) {
      const x = cx + (i === 0 ? -150 : 150) * unit
      const added = front.add(
        glow(340 * unit, 'var(--fx-sortilege-mist)'),
        [
          frame(at(x, foot, 0.3), 0),
          frame(at(x + (i ? 80 : -80) * unit, foot - 15 * unit, 0.9), 0.5, 0.4),
          frame(at(x + (i ? 160 : -160) * unit, foot - 30 * unit, 1.4), 0),
        ],
        { duration: 3000, delay: i * 250, easing: 'ease-out' },
      )
      if (added !== null) drawn += 1
    }
  }

  // The spider lowers on its thread from the photo's top edge, near its corner, looks around, and climbs
  // back: the thread hangs from that edge and never above it.
  const x = area.x1 * width - 40 * unit
  const top = area.y0 * height
  const drop = Math.min(140 * unit, (area.y1 - area.y0) * height * 0.45)
  const path: readonly (readonly [number, number, number, number])[] = [
    // offset, depth (share of the drop), sway (px), opacity
    [0, 0.05, 0, 0],
    [0.12, 0.3, 0, 1],
    [0.38, 1, 0, 1],
    [0.5, 0.93, 6, 1],
    [0.62, 1, -4, 1],
    [0.9, 0.3, 0, 1],
    [1, 0.05, 0, 0],
  ]
  const hung = front.add(
    thread(stage, drop),
    path.map(([offset, depth, sway, opacity]) =>
      frame(
        // Leaning to where the body sways, so the hair always ends on it.
        `translate3d(${x.toFixed(1)}px, ${top.toFixed(1)}px, 0) rotate(${(-Math.atan2(sway * unit, depth * drop) * (180 / Math.PI)).toFixed(2)}deg) scale(1, ${depth.toFixed(3)})`,
        opacity * 0.7,
        offset,
      ),
    ),
    { duration: 3200, delay: 500, easing: 'ease-in-out' },
  )
  if (hung !== null) drawn += 1
  const body = front.add(
    spider(stage),
    path.map(([offset, depth, sway, opacity]) =>
      frame(
        `translate3d(${(x + sway * unit).toFixed(1)}px, ${(top + depth * drop).toFixed(1)}px, 0)`,
        opacity,
        offset,
      ),
    ),
    { duration: 3200, delay: 500, easing: 'ease-in-out' },
  )
  if (body !== null) drawn += 1
  return drawn
}

export const sortilegeFx = {
  // The mock-up's caps: 4 mists, 16 fireflies, 5 pumpkin glows, 1 moon halo; one bat at a time.
  ambient: { mist: 4, fireflies: 16, glows: 5, moon: 1, bats: 1 },
  palette: [
    '--fx-sortilege-mist',
    '--fx-sortilege-lavender',
    '--fx-sortilege-lantern',
    '--fx-sortilege-lantern-hot',
    '--fx-sortilege-ember',
    '--fx-sortilege-glow',
    '--fx-sortilege-firefly',
    '--fx-sortilege-firefly-pale',
    '--fx-sortilege-bat',
    '--fx-sortilege-web',
  ],
  burst: 56,
  createAmbient: ({ layer, stage, level, moving, rnd, pool, scheduler, adopt }) => {
    const { unit, width, height } = stage
    // The top string and the foot rule: still decor at every level (the glow of the lanterns aside).
    for (const svg of [lanternString(stage, level !== 'half'), footRule(stage), pumpkins(stage)]) {
      layer.appendChild(svg)
      adopt(svg)
    }
    const flies = pool('fireflies')

    // Fireflies: amber and pale green, wandering on a loop and blinking along the way.
    for (let i = 0; i < flies.cap; i += 1) {
      const size = between(rnd, 3.5, 6) * 3 * unit
      const node = glow(
        size,
        i % 3 === 0 ? 'var(--fx-sortilege-firefly-pale)' : 'var(--fx-sortilege-firefly)',
      )
      const x = between(rnd, 0.03, 0.97) * width
      const y = between(rnd, 0.17, 0.96) * height
      if (moving) {
        const dur = between(rnd, 14000, 26000)
        const spot = (): string =>
          at(x + between(rnd, -110, 110) * unit, y + between(rnd, -110, 110) * unit)
        const home = at(x, y)
        const keys = [home, spot(), spot(), spot(), home].map((transform, index, all) =>
          frame(transform, index % 2 === 0 ? 0.15 : between(rnd, 0.7, 1), index / (all.length - 1)),
        )
        flies.add(node, keys, {
          duration: dur,
          delay: -rnd() * dur,
          iterations: Infinity,
          easing: 'ease-in-out',
        })
      } else {
        node.style.transform = at(x, y)
        node.style.opacity = '0.85'
        flies.place(node)
      }
    }

    // Everything below is a glow, a wash or a moving shape: full only.
    if (level !== 'full') return

    // The moon breathes (a halo where the painted moon is).
    const moon = pool('moon')
    const mx = (1024 / 1280) * width
    const my = (223 / 720) * height
    moon.add(
      glow(380 * unit, 'var(--fx-sortilege-lavender)'),
      [frame(at(mx, my, 1), 0.3), frame(at(mx, my, 1.1), 0.5, 0.5), frame(at(mx, my, 1), 0.3)],
      { duration: 7000, iterations: Infinity, easing: 'ease-in-out' },
    )

    // Four banks of mist drifting slowly one way, then the other.
    const mist = pool('mist')
    for (let i = 0; i < mist.cap; i += 1) {
      const top = ((MIST_TOPS[i % MIST_TOPS.length] ?? 300) / 720) * height
      const dir = i % 2 === 0 ? -1 : 1
      const drift = 220 * unit
      const scale = `scale(${((1760 * unit) / (190 * unit)).toFixed(2)}, 1)`
      const place = (dx: number): string =>
        `translate3d(${(width / 2 + dx).toFixed(1)}px, ${top.toFixed(1)}px, 0) ${scale}`
      const dur = (38 + i * 11) * 2000
      const opacity = MIST_OPACITY[i % MIST_OPACITY.length] ?? 0.2
      mist.add(
        glow(190 * unit, 'var(--fx-sortilege-mist)'),
        [
          frame(place(-dir * drift), opacity, 0),
          frame(place(dir * drift), opacity, 0.5),
          frame(place(-dir * drift), opacity, 1),
        ],
        { duration: dur, delay: -i * 9000, iterations: Infinity, easing: 'ease-in-out' },
      )
    }

    // Pumpkin glows at the foot, flickering like candles.
    const glows = pool('glows')
    for (let i = 0; i < glows.cap; i += 1) {
      const x = ((PUMPKINS[i % PUMPKINS.length] ?? 640) / 1280) * width
      const y = height - (i % 2 === 0 ? 16 : 4) * unit
      const flat = (s: number): string =>
        `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(2.6 * s).toFixed(2)}, ${(1 * s).toFixed(2)})`
      const dur = (3.1 + i * 0.6) * 1000
      glows.add(
        glow(
          68 * unit,
          i % 2 === 0 ? 'var(--fx-sortilege-glow)' : 'var(--fx-sortilege-lantern-hot)',
        ),
        [
          frame(flat(1), 0.45),
          frame(flat(1.15), 0.8, 0.3),
          frame(flat(0.95), 0.5, 0.55),
          frame(flat(1.1), 0.75, 0.8),
          frame(flat(1), 0.45),
        ],
        { duration: dur, delay: -i * 900, iterations: Infinity, easing: 'ease-in-out' },
      )
    }

    // Every 13 to 21 s a bat crosses the wall.
    const bats = pool('bats')
    scheduler.every(
      () => jitterMs(13000, 21000, rnd),
      () => crossing(bats, stage),
    )
  },
  fire: burst,
} as const satisfies AmbianceFx
