import { CURVE_CHART, CURVE_AXIS, type CurveView } from './bookCurve'
import { RISO_TOKENS, risoInks } from './bookRiso'
import { BOOK_TEMPLATES, type TemplateId } from './bookTemplates'
import { folioSideOf, folioSize, footInk, hasFolio, hourBesideFolio } from './bookFolio'
import {
  COLLECTION_TOKENS,
  GAZETTE_TOKENS,
  NOIR_TOKENS,
  PLANCHE_TOKENS,
  type BookColours,
  type BookStyleDef,
} from './bookStyles'

/**
 * The evening's curve, laid out once for every drawing (spec 49, PR 5). The PDF and the web preview both draw the shapes
 * this function answers, in percent of the cut page, so the two can never place a bar differently. Each style has its own
 * vocabulary (the bars of the contact sheet are film, those of Collection are stickers, those of Riso two inks); the
 * texts carry their own size and floor, and the drawing only puts them where they are.
 */

/** A colour by role: `curvePalette` says what each one is in a style. */
export type CurveInk =
  | 'ink'
  | 'paper'
  | 'accent'
  | 'accentText'
  | 'accentStrong'
  | 'soft'
  | 'bar'
  | 'peak'
  | 'hole'
  | 'overlap'

export interface CurveRect {
  readonly k: 'rect'
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly fill: CurveInk | null
  readonly stroke?: CurveInk
  /** Line width in points. */
  readonly sw?: number
  /** A turn in degrees about the rectangle's centre. */
  readonly rot?: number
  /** Corner radius, in percent of the page. */
  readonly r?: number
}
export interface CurveLine {
  readonly k: 'line'
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
  readonly stroke: CurveInk
  readonly sw: number
}
export interface CurvePoly {
  readonly k: 'poly'
  readonly points: readonly (readonly [number, number])[]
  readonly fill: CurveInk | null
  readonly stroke: CurveInk | null
  readonly sw: number
  readonly opacity?: number
}
export interface CurveEllipse {
  readonly k: 'ellipse'
  readonly cx: number
  readonly cy: number
  readonly rx: number
  readonly ry: number
  readonly stroke: CurveInk
  readonly sw: number
  readonly rot?: number
}
export interface CurveText {
  readonly k: 'text'
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly text: string
  readonly role: 'title' | 'body' | 'authors'
  /** In points at 21 cm; shrunk toward `min` to fit the box, never under it. */
  readonly size: number
  readonly min: number
  readonly color: CurveInk
  readonly align: 'left' | 'center' | 'right'
  readonly kicker?: boolean
  /** One line, whose width is measured (a tick of the axis). */
  readonly noBreak?: boolean
}
export type CurveShape = CurveRect | CurveLine | CurvePoly | CurveEllipse | CurveText

/** One point of a page is this many percent of it (the page is 595.28 pt wide). */
export const PT_PCT = 100 / 595.28

/** The colours a style draws its curve with, in sRGB hex. */
export const curvePalette = (
  style: BookStyleDef,
  colours: BookColours,
): Readonly<Record<CurveInk, string>> => {
  const base = {
    ink: colours.ink,
    paper: colours.paper,
    accent: colours.accent,
    accentText: colours.accentText,
    accentStrong: colours.accentStrong,
    soft: colours.ink,
    bar: colours.accent,
    peak: colours.accentText,
    hole: colours.paper,
    overlap: colours.ink,
  }
  switch (style.id) {
    case 'noir':
      return {
        ...base,
        bar: '#f2efe6',
        peak: NOIR_TOKENS.gilt,
        soft: NOIR_TOKENS.soft,
        hole: NOIR_TOKENS.cloth,
      }
    case 'planche':
      return {
        ...base,
        bar: PLANCHE_TOKENS.film,
        peak: PLANCHE_TOKENS.amber,
        soft: PLANCHE_TOKENS.soft,
        hole: PLANCHE_TOKENS.hole,
      }
    case 'gazette':
      return {
        ...base,
        bar: GAZETTE_TOKENS.grey,
        peak: colours.accentText,
        soft: GAZETTE_TOKENS.grey,
      }
    case 'collection':
      return {
        ...base,
        bar: COLLECTION_TOKENS.sticker,
        peak: COLLECTION_TOKENS.yellow,
        soft: COLLECTION_TOKENS.navy,
        ink: COLLECTION_TOKENS.navy,
      }
    case 'riso': {
      const inks = risoInks(colours.accent, style.paper)
      return {
        ...base,
        ink: RISO_TOKENS.blue,
        bar: inks.blue,
        peak: inks.shadow,
        accent: inks.accent,
        accentText: inks.shadowOnPaper,
        soft: inks.blue,
        overlap: inks.overlap,
      }
    }
    case 'magazine':
      return { ...base, bar: colours.accentStrong, peak: colours.ink }
    default:
      return { ...base, soft: colours.ink }
  }
}

const pct = (pt: number): number => pt * PT_PCT
/** Where a hand wobbles: a small signed number from a bar's index, the same on every run. */
const wobble = (index: number): number => ((index * 2654435761) % 1000) / 1000 - 0.5

/** The longest bar's height and the baseline, in percent of the page. */
const BASE_Y = CURVE_CHART.y + CURVE_CHART.h * (1 - CURVE_AXIS)
const MAX_BAR = 36
const ANNOTATION_W = 24

/** The shapes of the timeline page of `view`, in the order they are drawn. */
export const curveLayout = (view: CurveView, style: BookStyleDef): readonly CurveShape[] => {
  const shapes: CurveShape[] = []
  const floor = style.minBodySize
  const [titleBox, subtitleBox, captionBox] = BOOK_TEMPLATES.timeline.texts
  const n = view.bars.length
  const slot = CURVE_CHART.w / n
  const dense = n > 60
  const gap = dense ? 0.06 : style.id === 'magazine' ? 0.05 : style.id === 'riso' ? 0.3 : 0.16
  const barW = slot * (1 - gap)
  const left = (i: number): number => CURVE_CHART.x + i * slot + (slot - barW) / 2
  const heightOf = (count: number): number =>
    count === 0 ? 0 : Math.max(0.5, (count / view.max) * MAX_BAR)
  const centre = CURVE_CHART.x + (view.peak + 0.5) * slot
  const per = Math.ceil(view.max / 12)
  // A column of stickers ends on a whole sticker.
  const peakTop =
    style.id === 'collection'
      ? BASE_Y - Math.ceil(view.max / per) * (MAX_BAR / 12)
      : BASE_Y - heightOf(view.max)
  const loud = style.loud
  const centred = style.id === 'souvenir' || style.id === 'collection' || style.id === 'noir'
  const align = centred ? 'center' : 'left'

  // ---- the page's words
  const titleSize = loud ? 13 : style.id === 'gazette' ? 30 : 26
  shapes.push({
    k: 'text',
    ...titleBox!,
    text: view.title,
    role: 'title',
    size: loud ? Math.max(13, floor) : titleSize,
    min: loud ? Math.max(11, floor) : 14,
    color: loud ? 'accentText' : 'ink',
    align,
    ...(loud ? { kicker: true } : {}),
  })
  shapes.push({
    k: 'text',
    ...subtitleBox!,
    text: view.subtitle,
    role: 'body',
    size: Math.max(11, floor),
    min: floor,
    color: 'ink',
    align,
  })
  shapes.push({
    k: 'text',
    ...captionBox!,
    text: view.caption,
    role: 'body',
    size: Math.max(11, floor),
    min: floor,
    color: 'ink',
    align,
  })

  // ---- the furniture of the style
  const rule = (y: number, sw: number, ink: CurveInk): void => {
    shapes.push({
      k: 'line',
      x1: CURVE_CHART.x,
      y1: y,
      x2: CURVE_CHART.x + CURVE_CHART.w,
      y2: y,
      stroke: ink,
      sw,
    })
  }
  if (style.id === 'gazette') {
    rule(8, GAZETTE_TOKENS.ruleHeavy * 2.835, 'ink')
    rule(9.2, GAZETTE_TOKENS.ruleLight * 2.835, 'ink')
    rule(26.6, GAZETTE_TOKENS.ruleLight * 2.835, 'ink')
  } else if (loud) {
    shapes.push({
      k: 'rect',
      x: CURVE_CHART.x,
      y: 7,
      w: CURVE_CHART.w,
      h: 0.9,
      fill: 'accentStrong',
    })
  }

  // ---- the bars
  const plain = (i: number, count: number, ink: CurveInk): void => {
    shapes.push({
      k: 'rect',
      x: left(i),
      y: BASE_Y - heightOf(count),
      w: barW,
      h: heightOf(count),
      fill: ink,
    })
  }
  view.bars.forEach((count, i) => {
    if (count === 0) return
    const isPeak = i === view.peak
    const h = heightOf(count)
    const x = left(i)
    switch (style.id) {
      case 'souvenir':
        // Pencilled bars: a soft fill and a hand's outline, a hair off true.
        shapes.push({
          k: 'rect',
          x,
          y: BASE_Y - h,
          w: barW,
          h,
          fill: isPeak ? 'accentStrong' : 'accent',
          stroke: 'ink',
          sw: 0.6,
          rot: wobble(i) * 2.4,
        })
        break
      case 'planche': {
        // A strip of film standing on the axis; the frames show through it, a few for a low strip.
        shapes.push({ k: 'rect', x, y: BASE_Y - h, w: barW, h, fill: isPeak ? 'peak' : 'bar' })
        if (barW > 1.4) {
          const step = MAX_BAR / 12
          for (let t = 0; (t + 1) * step <= h + 0.01; t++) {
            shapes.push({
              k: 'rect',
              x: x + barW * 0.2,
              y: BASE_Y - (t + 1) * step + step * 0.14,
              w: barW * 0.6,
              h: step * 0.72,
              fill: 'hole',
            })
          }
        }
        break
      }
      case 'collection': {
        // A column of stickers, each one for as many photographs as the tallest column needs to stay in twelve.
        const tiles = Math.ceil(count / per)
        const step = MAX_BAR / 12
        for (let t = 0; t < tiles; t++) {
          shapes.push({
            k: 'rect',
            x: x + barW * 0.04,
            y: BASE_Y - (t + 1) * step + step * 0.1,
            w: barW * 0.92,
            h: step * 0.8,
            fill: isPeak ? 'peak' : 'bar',
            stroke: 'soft',
            sw: 0.5,
            r: Math.min(barW, step) * 0.12,
            rot: wobble(i * 13 + t) * 2 * COLLECTION_TOKENS.tilt,
          })
        }
        break
      }
      case 'riso': {
        // Two inks a hair out of register: the accent shifted, the blue on top, the overlap where they meet.
        const dx = RISO_TOKENS.offsetMm / 2.1
        const dy = -RISO_TOKENS.offsetMm / 2.1
        shapes.push({
          k: 'rect',
          x: x + dx,
          y: BASE_Y - h + dy,
          w: barW,
          h,
          fill: isPeak ? 'peak' : 'accent',
        })
        shapes.push({ k: 'rect', x, y: BASE_Y - h, w: barW, h, fill: 'bar' })
        shapes.push({
          k: 'rect',
          x: x + dx,
          y: BASE_Y - h,
          w: Math.max(0, barW - dx),
          h: Math.max(0, h + dy),
          fill: 'overlap',
        })
        break
      }
      case 'gazette':
        break
      default:
        plain(i, count, isPeak ? 'peak' : 'bar')
    }
  })
  if (style.id === 'gazette') {
    // The "price of the evening": a stepped line over a grey area, with its ruled grid.
    for (let g = 1; g <= 4; g++) {
      shapes.push({
        k: 'line',
        x1: CURVE_CHART.x,
        y1: BASE_Y - (MAX_BAR * g) / 4,
        x2: CURVE_CHART.x + CURVE_CHART.w,
        y2: BASE_Y - (MAX_BAR * g) / 4,
        stroke: 'soft',
        sw: 0.3,
      })
    }
    const top: [number, number][] = []
    view.bars.forEach((count, i) => {
      const y = BASE_Y - heightOf(count)
      top.push([CURVE_CHART.x + i * slot, y], [CURVE_CHART.x + (i + 1) * slot, y])
    })
    const endX = CURVE_CHART.x + n * slot
    shapes.push({
      k: 'poly',
      points: [[CURVE_CHART.x, BASE_Y], ...top, [endX, BASE_Y]],
      fill: 'bar',
      stroke: null,
      sw: 0,
      opacity: 0.6,
    })
    shapes.push({ k: 'poly', points: top, fill: null, stroke: 'ink', sw: 1.1 })
    shapes.push({ k: 'rect', x: centre - 0.6, y: peakTop - 0.6, w: 1.2, h: 1.2, fill: 'peak' })
  }

  // ---- the axis
  const axis: CurveInk = style.id === 'noir' ? 'soft' : 'ink'
  shapes.push({
    k: 'line',
    x1: CURVE_CHART.x,
    y1: BASE_Y + 0.3,
    x2: CURVE_CHART.x + CURVE_CHART.w,
    y2: BASE_Y + 0.3,
    stroke: axis,
    sw: 0.8,
  })
  const tickSize = Math.max(9, floor)
  const tickW = 12
  for (const tick of view.ticks) {
    const x = CURVE_CHART.x + tick.bar * slot
    shapes.push({
      k: 'line',
      x1: x,
      y1: BASE_Y + 0.3,
      x2: x,
      y2: BASE_Y + 1.5,
      stroke: axis,
      sw: 0.6,
    })
    const boxX = Math.min(
      Math.max(x - tickW / 2, CURVE_CHART.x - 2),
      CURVE_CHART.x + CURVE_CHART.w - tickW + 2,
    )
    shapes.push({
      k: 'text',
      x: boxX,
      y: BASE_Y + 2,
      w: tickW,
      h: pct(tickSize * 1.5),
      text: tick.label,
      role: 'body',
      size: tickSize,
      min: floor,
      color: 'ink',
      align: 'center',
      noBreak: true,
    })
  }

  // ---- the peak
  const boxX = Math.min(
    Math.max(centre - ANNOTATION_W / 2, CURVE_CHART.x),
    CURVE_CHART.x + CURVE_CHART.w - ANNOTATION_W,
  )
  const countSize = loud ? 22 : 14
  const countH = pct(countSize * 1.35)
  const timeSize = Math.max(10, floor)
  const timeH = pct(timeSize * 1.4)
  const textY = peakTop - 2 - timeH - countH
  shapes.push({
    k: 'line',
    x1: centre,
    y1: peakTop - 1.8,
    x2: centre,
    y2: peakTop - 0.3,
    stroke: style.id === 'planche' ? 'accentText' : 'ink',
    sw: 0.5,
  })
  shapes.push({
    k: 'text',
    x: boxX,
    y: textY,
    w: ANNOTATION_W,
    h: countH,
    text: view.peakCount,
    role: 'title',
    size: countSize,
    min: Math.max(11, floor),
    color: style.id === 'riso' || style.id === 'noir' ? 'peak' : 'accentText',
    align: 'center',
    noBreak: true,
  })
  shapes.push({
    k: 'text',
    x: boxX,
    y: textY + countH,
    w: ANNOTATION_W,
    h: timeH,
    text: view.peakTime,
    role: 'body',
    size: timeSize,
    min: floor,
    color: 'ink',
    align: 'center',
    noBreak: true,
  })
  if (style.id === 'planche' || style.id === 'souvenir') {
    // Ringed in grease pencil.
    shapes.push({
      k: 'ellipse',
      cx: boxX + ANNOTATION_W / 2,
      cy: textY + (countH + timeH) / 2,
      rx: Math.min(2.6 + view.peakCount.length * 0.55, ANNOTATION_W / 2 + 0.4),
      ry: (countH + timeH) / 2 + 0.9,
      stroke: 'accentStrong',
      sw: 1.1,
      rot: -3,
    })
  }
  return shapes
}

/** Where the hour sits in the foot of a page, in percent: under the lowest margin of any style. */
export const HOUR_FOOT_BOX = { x: 10, y: 95, w: 80, h: 2.8 } as const

/** The hour in the foot of a page: its words, box, size, colour and place, as one style sets it. */
export interface HourFoot {
  readonly text: string
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  /** In points at 21 cm; the floor is the same (the style's `minBodySize`). */
  readonly size: number
  readonly color: string
  readonly align: 'left' | 'center' | 'right'
  readonly kicker: boolean
}

/**
 * Spec 49, PR 5: the foot of a page of photographs, with the hour of its first photograph (`time`, already read in the book's
 * zone: "21:47"). A page that runs a photograph to the edge, a two-page spread, an opening, a mission's pages and the favourites have none.
 * On a numbered page (spec 53, P6: `number` given) it shares the line of the folio, at the binding side; on the other pages
 * each style sets it its own way: centred, flush left like a catalogue, flush right like a newspaper.
 */
export const hourFootOf = (
  page: { readonly template: string; readonly slots: readonly unknown[] },
  style: BookStyleDef,
  colours: BookColours,
  time: string | undefined,
  number?: number,
): HourFoot | null => {
  if (page.slots.length === 0 || time === undefined || time === '') return null
  if (
    [
      'wide',
      'chapter',
      'favourites',
      'missionOpen',
      'missionSheet',
      'bleedPage',
      'bleedSpread',
    ].includes(page.template)
  )
    return null
  if (page.template === 'full' && style.fullTemplate === 'page') return null
  const beside =
    number !== undefined && hasFolio(page.template as TemplateId, style)
      ? hourBesideFolio(folioSideOf(number), folioSize(style))
      : null
  return {
    text: time,
    box: beside?.box ?? HOUR_FOOT_BOX,
    size: beside === null ? Math.max(9, style.minBodySize) : folioSize(style),
    color: footInk(style, colours),
    align:
      beside?.align ??
      (style.columns
        ? 'right'
        : style.id === 'magazine' || style.id === 'planche'
          ? 'left'
          : 'center'),
    kicker: style.loud,
  }
}

/**
 * The index, among the slots of a page, of the first photograph to have arrived (the lowest rank of `photoNumbers`, the
 * first slot on a tie or when no rank is known): the one whose hour the foot of the page prints.
 */
export const firstSlotOf = (
  slots: readonly { readonly photoId: string }[],
  photoNumbers: Readonly<Record<string, number>>,
): number => {
  let best = 0
  slots.forEach((slot, index) => {
    const rank = photoNumbers[slot.photoId]
    const bestRank = photoNumbers[slots[best]!.photoId]
    if (rank !== undefined && (bestRank === undefined || rank < bestRank)) best = index
  })
  return best
}
