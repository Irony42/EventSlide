/**
 * Sortilège, Halloween (16.5 s, at midnight on 31/10 on the wall machine's clock). A night scene of the
 * Sortilège wall takes the room: a string of lanterns along the top, dark hills along the foot with their
 * jack-o'-lanterns, and mist. The clock runs the last seconds to midnight under the date; at 00:00:00 a
 * ring of orange light goes out, the pumpkins light up, a big pale moon rises above the words and a
 * colony of bats bursts out of it, then « Joyeux Halloween » flickers in while bats cross the sky and
 * embers swirl. Faithful to the « Moments » tab of `ambiances-nuit-wahou-2026-12-11`, dressed like the
 * Sortilège wall (`lib/particles/ambiances/sortilege.ts`) after the art review of 12/12 found it plain.
 */
import {
  between,
  createTimeline,
  groundOf,
  key,
  letters,
  pickOf,
  prop,
  runOf,
  subIn,
  wordsOut,
} from './kit'
import { bat, ember, glow } from '../../../lib/particles/sprites'
import type { MomentScript, MomentStage } from './kit'

export const HALLOWEEN_CAP = 100
/** The clock's faces, from the first millisecond of the window to midnight. */
export const HALLOWEEN_CLOCK = [
  { atMs: 0, text: '23:59:56' },
  { atMs: 500, text: '23:59:57' },
  { atMs: 1500, text: '23:59:58' },
  { atMs: 2500, text: '23:59:59' },
  { atMs: 3500, text: '00:00:00' },
] as const
/** The midnight, from the start of the window, and the clock's end. */
export const HALLOWEEN_MIDNIGHT_MS = 3500
const CLOCK_OFF_MS = 4000
/** The line under the words is in place, whole, by then. */
export const HALLOWEEN_SUB_MS = 5800
/** Where the jack-o'-lanterns sit on the hills, in mock-up pixels of the 1280 px wall, and their size. */
export const HALLOWEEN_PUMPKINS = [
  { x: 120, k: 2.1 },
  { x: 232, k: 1.4 },
  { x: 1052, k: 1.6 },
  { x: 1168, k: 2.3 },
] as const
const EMBERS = [
  'var(--fx-sortilege-lantern)',
  'var(--fx-sortilege-ember)',
  'var(--fx-sortilege-firefly)',
  'var(--fx-sortilege-lavender)',
  'var(--fx-sortilege-lantern-hot)',
] as const
/** The bats' silhouette: a shade darker than the night they cross, black against the moon. */
const BAT = 'color-mix(in oklch, var(--fx-sortilege-bat) 55%, var(--fx-moment-ink))'
const HILL = 'color-mix(in oklch, var(--fx-sortilege-bat) 62%, var(--fx-moment-ink))'
const HILL_FAR = 'color-mix(in oklch, var(--fx-sortilege-bat) 82%, var(--fx-sortilege-lavender))'
const HILLS_TALL = 120
const FLAPS = 36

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

/** A strip of the 1280 px mock-up wall, `tall` mock-up pixels high, on the top or the foot of the stage. */
const strip = (stage: MomentStage, unit: number, tall: number, edge: 'top' | 'bottom') => {
  const svg = document.createElementNS(svgNs, 'svg')
  svg.setAttribute('viewBox', `0 0 1280 ${tall}`)
  svg.setAttribute('preserveAspectRatio', 'none')
  Object.assign(svg.style, {
    position: 'absolute',
    left: '0',
    [edge]: '0',
    width: '100%',
    height: `${(tall * unit).toFixed(1)}px`,
    pointerEvents: 'none',
    overflow: 'visible',
  })
  stage.extra.appendChild(svg)
  return svg
}

/** The ridge of the near hills, in the strip's own pixels (0 at its top). */
const ridge = (x: number): number => 64 + 11 * Math.sin(x / 140 + 0.6) + 6 * Math.sin(x / 47 + 2)
const ridgeFar = (x: number): number => 40 + 14 * Math.sin(x / 210 + 2.2) + 5 * Math.sin(x / 61)

const hillPath = (line: (x: number) => number): string => {
  const points: string[] = []
  for (let x = 0; x <= 1280; x += 16) points.push(`${x} ${line(x).toFixed(1)}`)
  return `M0 ${HILLS_TALL}L${points.join('L')}L1280 ${HILLS_TALL}Z`
}

/** A jack-o'-lantern standing at `cx` on the ridge: a ribbed body, a stem, and its face (returned, to light it). */
const pumpkin = (svg: SVGSVGElement, cx: number, k: number): SVGElement => {
  const foot = ridge(cx) + 6
  const p = (dx: number, dy: number): string =>
    `${(cx + dx * k).toFixed(1)} ${(foot - dy * k).toFixed(1)}`
  const body = 'color-mix(in oklch, var(--fx-sortilege-ember) 80%, var(--fx-moment-ink))'
  const rib = 'color-mix(in oklch, var(--fx-sortilege-ember) 45%, var(--fx-moment-ink))'
  svg.append(
    shape(
      'path',
      { d: `M${p(-2, 27)}Q${p(-1, 34)} ${p(4, 36)}L${p(5, 34)}Q${p(2, 32)} ${p(2, 27)}Z` },
      { fill: 'color-mix(in oklch, var(--fx-sortilege-firefly-pale) 40%, var(--fx-moment-ink))' },
    ),
    shape('ellipse', { cx: cx - 9 * k, cy: foot - 14 * k, rx: 13 * k, ry: 14 * k }, { fill: body }),
    shape('ellipse', { cx: cx + 9 * k, cy: foot - 14 * k, rx: 13 * k, ry: 14 * k }, { fill: body }),
    shape('ellipse', { cx, cy: foot - 14 * k, rx: 12 * k, ry: 15 * k }, { fill: body }),
    shape(
      'path',
      {
        d: `M${p(-5, 1)}Q${p(-8, 14)} ${p(-5, 27)}M${p(5, 1)}Q${p(8, 14)} ${p(5, 27)}`,
        'stroke-width': 1.2 * k,
      },
      { stroke: rib },
    ),
  )
  const face = document.createElementNS(svgNs, 'g')
  face.append(
    shape(
      'path',
      { d: `M${p(-12, 17)}L${p(-4, 17)}L${p(-8, 23)}ZM${p(4, 17)}L${p(12, 17)}L${p(8, 23)}Z` },
      { fill: 'var(--fx-sortilege-firefly)' },
    ),
    shape(
      'path',
      { d: `M${p(-2, 13)}L${p(2, 13)}L${p(0, 16)}Z` },
      { fill: 'var(--fx-sortilege-firefly)' },
    ),
    shape(
      'path',
      {
        d: `M${p(-13, 10)}Q${p(0, 2)} ${p(13, 10)}L${p(10, 6)}L${p(7, 8)}L${p(5, 5)}L${p(2, 7)}L${p(0, 4)}L${p(-2, 7)}L${p(-5, 5)}L${p(-7, 8)}L${p(-10, 6)}Z`,
      },
      { fill: 'var(--fx-sortilege-lantern-hot)' },
    ),
  )
  face.style.opacity = '0.25'
  svg.append(face)
  return face
}

/** Lanterns of the string: two per swag, every swag, from the countdown on. */
export const HALLOWEEN_LANTERNS = 16
/** How far the lanterns hang, in mock-up pixels from the top: the moon always rises below them. */
export const LANTERN_FOOT = 45

/**
 * The string of lanterns along the top, as on the Sortilège wall: continuous, a lantern on every swag.
 * The middle once had none, kept for the moon, so for the whole countdown the garland had a hole four
 * swags wide (art review of 12/12); the moon rises well below the lanterns (`LANTERN_FOOT`), so none is
 * in its way.
 */
const lanterns = (stage: MomentStage, unit: number): SVGSVGElement => {
  const svg = strip(stage, unit, 50, 'top')
  const lavender = 'var(--fx-sortilege-lavender)'
  const defs = document.createElementNS(svgNs, 'defs')
  const gradient = document.createElementNS(svgNs, 'radialGradient')
  gradient.setAttribute('id', 'halloween-lantern-glow')
  for (const [offset, opacity] of [
    ['0', '0.6'],
    ['0.45', '0.22'],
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
  for (let x0 = 0; x0 < 1280; x0 += 160) {
    svg.append(
      shape(
        'path',
        {
          d: `M${x0} 3Q${x0 + 40} 22 ${x0 + 80} 3Q${x0 + 120} 22 ${x0 + 160} 3`,
          'stroke-width': 1.3,
        },
        { stroke: lavender, opacity: 0.8 },
      ),
    )
    for (const x of [x0 + 40, x0 + 120]) {
      svg.append(
        shape('path', { d: `M${x} 12V17`, 'stroke-width': 0.9 }, { stroke: lavender }),
        shape('circle', { cx: x, cy: 25, r: 20 }, { fill: 'url(#halloween-lantern-glow)' }),
        shape('rect', { x: x - 5, y: 17, width: 10, height: 2.4, rx: 1 }, { fill: HILL }),
        shape(
          'rect',
          { x: x - 5, y: 19.4, width: 10, height: 12, rx: 3.2 },
          { fill: 'var(--fx-sortilege-lantern)' },
        ),
        shape('rect', { x: x - 5, y: 31.4, width: 10, height: 2, rx: 1 }, { fill: HILL }),
      )
    }
  }
  return svg
}

/** A bat's flight, wings beating (a vertical squash) along the way; `point(t)` is where it is at t. */
const flight = (
  point: (t: number) => { readonly x: number; readonly y: number; readonly s: number },
  dir: number,
): Keyframe[] =>
  Array.from({ length: FLAPS + 1 }, (_, i) => {
    const t = i / FLAPS
    const { x, y, s } = point(t)
    return {
      transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(dir * s).toFixed(2)}, ${(s * (i % 2 === 0 ? 1 : 0.4)).toFixed(2)})`,
      opacity: i === 0 || i === FLAPS ? 0 : 1,
      offset: t,
    }
  })

export const playHalloween: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, HALLOWEEN_CAP, timeline)
  const { pool, width, height, unit, rnd } = ground
  const full = stage.level === 'full'
  let digits: HTMLElement | null = null
  let box: HTMLElement | null = null
  const faces: SVGElement[] = []
  const glows: HTMLElement[] = []
  // The moon's place, until the title says how much room it leaves above it.
  const moon = { x: width / 2, y: height * 0.2, d: 240 * unit }

  timeline.at(0, () => {
    // The far hills, the near ones, and their pumpkins: the scene is there from the countdown on.
    lanterns(stage, unit)
    const hills = strip(stage, unit, HILLS_TALL, 'bottom')
    hills.append(
      shape('path', { d: hillPath(ridgeFar) }, { fill: HILL_FAR }),
      shape('path', { d: hillPath(ridge) }, { fill: HILL }),
    )
    for (const { x, k } of HALLOWEEN_PUMPKINS) {
      if (full) {
        const size = 150 * k * unit
        const node = prop(stage.extra, {
          left: `${(x * unit - size / 2).toFixed(1)}px`,
          top: `${(height - (HILLS_TALL - ridge(x) + 16 * k) * unit - size / 2).toFixed(1)}px`,
          width: `${size.toFixed(1)}px`,
          height: `${size.toFixed(1)}px`,
          borderRadius: '50%',
          background:
            'radial-gradient(closest-side, color-mix(in oklch, var(--fx-sortilege-glow) 70%, transparent), color-mix(in oklch, var(--fx-sortilege-glow) 22%, transparent) 50%, transparent)',
          opacity: '0',
        })
        glows.push(node)
      }
    }
    const pumpkins = strip(stage, unit, HILLS_TALL, 'bottom')
    for (const { x, k } of HALLOWEEN_PUMPKINS) faces.push(pumpkin(pumpkins, x, k))
    if (full) {
      // Two banks of mist drifting over the hills.
      for (let i = 0; i < 2; i += 1) {
        const node = prop(stage.extra, {
          left: '0',
          top: '0',
          width: `${(900 * unit).toFixed(1)}px`,
          height: `${(110 * unit).toFixed(1)}px`,
          margin: `${(-55 * unit).toFixed(1)}px 0 0 ${(-450 * unit).toFixed(1)}px`,
          borderRadius: '50%',
          background:
            'radial-gradient(closest-side, color-mix(in oklch, var(--fx-sortilege-mist) 45%, transparent), transparent)',
        })
        const y = height - (i === 0 ? 70 : 30) * unit
        const from = (i === 0 ? 0.3 : 0.75) * width
        const drift = (i === 0 ? 1 : -1) * 140 * unit
        node.animate?.(
          [
            key(from, y, 1, 0, 0.55),
            key(from + drift, y, 1, 0, 0.75, 0.5),
            key(from, y, 1, 0, 0.55),
          ],
          { duration: 16_000, iterations: Infinity, easing: 'ease-in-out' },
        )
      }
    }

    box = prop(stage.extra, {
      left: '0',
      right: '0',
      top: '28%',
      textAlign: 'center',
      fontFamily: 'var(--font-carton)',
      color: 'var(--fx-ivory)',
    })
    const caption = document.createElement('div')
    caption.textContent = stage.words.caption
    Object.assign(caption.style, {
      fontSize: 'var(--text-xl)',
      letterSpacing: '0.3em',
      textTransform: 'uppercase',
      color: 'var(--fx-sortilege-lantern)',
    })
    digits = document.createElement('div')
    Object.assign(digits.style, {
      fontSize: 'calc(var(--wall-announcement-size) * 1.6)',
      fontVariantNumeric: 'tabular-nums',
      lineHeight: '1.1',
      fontWeight: 'var(--font-carton-weight)',
    })
    box.append(caption, digits)
    // The date and the clock are words too: no ember or bat crosses them while they are up.
    ground.keepClear({ element: box, untilMs: CLOCK_OFF_MS })
  })
  for (const face of HALLOWEEN_CLOCK) {
    timeline.at(face.atMs, () => {
      if (digits === null) return
      digits.textContent = face.text
      digits.animate?.(
        [
          { transform: 'scale(1.25)', opacity: 0.4 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 420, easing: 'ease-out' },
      )
      if (face.atMs === HALLOWEEN_MIDNIGHT_MS && full) {
        // A soft wave of orange light behind the clock (no hard line), gone before the words come.
        const wave = glow(420 * unit, 'var(--fx-sortilege-ember)')
        stage.extra.insertBefore(wave, box)
        wave.animate?.(
          [key(width / 2, height * 0.4, 0.2, 0, 0.85), key(width / 2, height * 0.4, 2.6, 0, 0)],
          { duration: 1100, easing: 'ease-out', fill: 'forwards' },
        )
      }
    })
  }
  // Midnight: the jack-o'-lanterns light up, with a candle's flicker.
  timeline.at(HALLOWEEN_MIDNIGHT_MS, () => {
    faces.forEach((face, i) => {
      face.animate?.(
        [
          { opacity: 0.25 },
          { opacity: 1, offset: 0.3 },
          { opacity: 0.7, offset: 0.45 },
          { opacity: 1 },
        ],
        { duration: 900, delay: i * 140, fill: 'forwards' },
      )
    })
    glows.forEach((node, i) => {
      node.animate?.([{ opacity: 0 }, { opacity: 1 }], {
        duration: 700,
        delay: i * 140,
        fill: 'forwards',
      })
      node.animate?.(
        [{ opacity: 1 }, { opacity: 0.7 }, { opacity: 1 }, { opacity: 0.82 }, { opacity: 1 }],
        {
          duration: 2600 + i * 400,
          delay: 900 + i * 140,
          iterations: Infinity,
          easing: 'ease-in-out',
        },
      )
    })
  })
  timeline.at(CLOCK_OFF_MS, () => {
    box?.remove()
    letters(stage.big, stage.words.title, { step: 55, flicker: true })
    // The moon takes the room the title leaves above it, a margin away from the words.
    const top = stage.big.getBoundingClientRect().top - stage.root.getBoundingClientRect().top
    if (top > 0) {
      const margin = 34 * unit
      moon.d = Math.min(300 * unit, top - (LANTERN_FOOT + 15) * unit - margin)
      moon.y = top - margin - moon.d / 2
    }
    const { x: mx, y: my, d } = moon
    if (full) {
      const halo = glow(
        d * 2.4,
        'color-mix(in oklch, var(--fx-sortilege-lavender) 55%, transparent)',
      )
      stage.extra.appendChild(halo)
      halo.animate?.([key(mx, my, 0.8, 0, 0), key(mx, my, 1, 0, 0.9)], {
        duration: 1800,
        easing: 'ease-out',
        fill: 'forwards',
      })
    }
    const disc = prop(stage.extra, {
      left: `${(mx - d / 2).toFixed(1)}px`,
      top: `${(my - d / 2).toFixed(1)}px`,
      width: `${d.toFixed(1)}px`,
      height: `${d.toFixed(1)}px`,
      borderRadius: '50%',
      // A pale moon with soft grey seas, lit from the upper left.
      background: [
        'radial-gradient(circle at 34% 58%, color-mix(in oklch, var(--fx-sortilege-mist) 55%, transparent) 0 9%, transparent 13%)',
        'radial-gradient(circle at 62% 34%, color-mix(in oklch, var(--fx-sortilege-mist) 45%, transparent) 0 7%, transparent 11%)',
        'radial-gradient(circle at 68% 66%, color-mix(in oklch, var(--fx-sortilege-mist) 40%, transparent) 0 5%, transparent 8%)',
        'radial-gradient(circle at 44% 30%, color-mix(in oklch, var(--fx-sortilege-mist) 30%, transparent) 0 4%, transparent 7%)',
        'radial-gradient(circle at 40% 36%, var(--fx-sortilege-web) 0%, color-mix(in oklch, var(--fx-sortilege-web) 72%, var(--fx-sortilege-lavender)) 62%, color-mix(in oklch, var(--fx-sortilege-lavender) 70%, var(--fx-sortilege-mist)) 100%)',
      ].join(', '),
      boxShadow: `0 0 ${(40 * unit).toFixed(1)}px ${(6 * unit).toFixed(1)}px color-mix(in oklch, var(--fx-sortilege-lavender) 40%, transparent)`,
      opacity: '0',
    })
    disc.setAttribute('data-moment-moon', '')
    disc.animate?.(
      [
        { transform: `translateY(${(50 * unit).toFixed(1)}px) scale(0.96)`, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      {
        duration: 1800,
        easing: 'cubic-bezier(.2,.7,.3,1)',
        fill: 'forwards',
      },
    )
    // A colony bursts out of the moon, the bats growing as they fly at the room.
    const colony = full ? 7 : 4
    for (let i = 0; i < colony; i += 1) {
      const angle = -Math.PI * 0.95 + (Math.PI * 0.9 * i) / (colony - 1) + between(rnd, -0.1, 0.1)
      const reach = between(rnd, 0.62, 0.8) * width
      const dir = Math.cos(angle) >= 0 ? 1 : -1
      pool.add(
        bat(46 * unit, BAT),
        flight(
          (t) => ({
            x: mx + Math.cos(angle) * reach * t,
            y: my + Math.sin(angle) * reach * 0.45 * t + Math.sin(t * 7 + i) * 14 * unit,
            s: 0.4 + 1.1 * t,
          }),
          dir,
        ),
        { duration: between(rnd, 2600, 3200), delay: 500 + i * 90, easing: 'linear' },
      )
    }
  })
  timeline.at(HALLOWEEN_SUB_MS - 800, () => subIn(stage.sub, stage.words.sub))
  // Bats: eight crossings, two at a time, a second apart, across the moon or low over the hills: never
  // across the words (about 39 % to 63 % of the height).
  for (let k = 0; k < 8; k += 1) {
    timeline.at(CLOCK_OFF_MS + 1500 + k * 1000, () => {
      for (let j = 0; j < (full ? 2 : 1); j += 1) {
        const dir = (k + j) % 2 === 0 ? 1 : -1
        const high = (k + j) % 3 !== 2
        const y = high
          ? moon.y + between(rnd, -0.5, 0.35) * moon.d
          : between(rnd, 0.72, 0.8) * height
        const amp = between(rnd, 20, 50) * unit
        const from = dir > 0 ? -80 * unit : width + 80 * unit
        const to = dir > 0 ? width + 80 * unit : -80 * unit
        pool.add(
          bat(between(rnd, 40, 58) * unit, BAT),
          flight(
            (t) => ({
              x: from + (to - from) * t,
              y: y + Math.sin(t * 9 + k) * amp,
              s: 1,
            }),
            dir,
          ),
          { duration: between(rnd, 4200, 5200), delay: j * 400, easing: 'linear' },
        )
      }
    })
  }
  // Embers swirl up from the pumpkins.
  for (let k = 0; k < 10; k += 1) {
    timeline.at(HALLOWEEN_MIDNIGHT_MS + k * 1100, () => {
      const pick = HALLOWEEN_PUMPKINS[k % HALLOWEEN_PUMPKINS.length]!
      const cx = pick.x * unit
      const cy = height - (HILLS_TALL - ridge(pick.x) + 20 * pick.k) * unit
      const count = full ? 8 : 4
      for (let i = 0; i < count; i += 1) {
        const a0 = between(rnd, 0, Math.PI * 2)
        const radius = between(rnd, 30, 80) * unit
        const rise = between(rnd, 160, 300) * unit
        const points = [0, 0.25, 0.5, 0.75, 1]
        pool.add(
          ember(between(rnd, 7, 12) * unit, pickOf(rnd, EMBERS)),
          points.map((t) => {
            const a = a0 + 1.4 * Math.PI * t
            return key(
              cx + Math.cos(a) * radius * t,
              cy - rise * t,
              1 - 0.6 * t,
              0,
              t === 0 || t === 1 ? 0 : 0.95,
              t,
            )
          }),
          { duration: between(rnd, 1800, 2600), delay: i * 60, easing: 'ease-out' },
        )
      }
    })
  }
  timeline.at(15_300, () => wordsOut(stage, 900))
  return runOf(timeline, ground, stage)
}
