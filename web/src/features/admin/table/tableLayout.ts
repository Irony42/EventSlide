import {
  A4_MM,
  SERVICE_ORDER_OBJECTS,
  tableFaceOf,
  tableFloorCqw,
  type DefisFormat,
  type TableObject,
  type TableScreenObject,
} from '../../../lib/print/tableDesigns'

/**
 * The sheets of the table objects (spec 52 §6.3, pure): which pages an object makes, how many faces
 * each holds and whether the page is turned landscape. The sheet component only draws this plan.
 *
 * - **Défis**: one page of the same sheet repeated (4 A6 or 2 A5).
 * - **Cartes**: one face for each challenge, 9 to a page.
 * - **Menu**: one page of 3.
 * - **Places**: one tent card for each person, 6 to a page (the screen shows the first page; the
 *   paper all of them).
 * - **Service**: every object, the portrait pages first and the landscape pages after, so the paper
 *   is not turned back and forth.
 */
export interface PagePlan {
  readonly object: TableObject
  readonly landscape: boolean
  /** Index of the first face of this page among the faces of its object. */
  readonly from: number
  /** Faces on this page (the last page of a list may be short). */
  readonly count: number
  /** A face repeated `count` times (défis, menu) rather than a list. */
  readonly repeated: boolean
}

export interface PlanInput {
  readonly missions: number
  readonly people: number
  readonly defisFormat: DefisFormat
}

const pagesOfList = (
  object: TableObject,
  total: number,
  defisFormat: DefisFormat,
): readonly PagePlan[] => {
  const face = tableFaceOf(object, defisFormat)
  const pages: PagePlan[] = []
  for (let from = 0; from < total; from += face.perSheet) {
    pages.push({
      object,
      landscape: face.landscape,
      from,
      count: Math.min(face.perSheet, total - from),
      repeated: false,
    })
  }
  return pages
}

export const planObject = (object: TableObject, input: PlanInput): readonly PagePlan[] => {
  const face = tableFaceOf(object, input.defisFormat)
  switch (object) {
    case 'defis':
    case 'menu':
      return [{ object, landscape: face.landscape, from: 0, count: face.perSheet, repeated: true }]
    case 'cartes':
      return pagesOfList(object, input.missions, input.defisFormat)
    case 'places':
      return pagesOfList(object, input.people, input.defisFormat)
  }
}

/** The pages of what the host chose; the full service puts portrait first. */
export const planPages = (
  object: TableScreenObject,
  input: PlanInput,
  /** What this host may print: a moderator's service is the challenges only. */
  allowed: readonly TableObject[],
): readonly PagePlan[] => {
  if (object !== 'service') return allowed.includes(object) ? planObject(object, input) : []
  const pages = SERVICE_ORDER_OBJECTS.filter((each) => allowed.includes(each)).flatMap((each) =>
    planObject(each, input),
  )
  return [...pages.filter((page) => !page.landscape), ...pages.filter((page) => page.landscape)]
}

export const sheetSizeOf = (
  landscape: boolean,
): { readonly width: number; readonly height: number } =>
  landscape
    ? { width: A4_MM.height, height: A4_MM.width }
    : { width: A4_MM.width, height: A4_MM.height }

/** Columns of faces on a sheet of this size. */
export const columnsOf = (
  object: TableObject,
  defisFormat: DefisFormat,
  landscape: boolean,
): number =>
  Math.max(1, Math.floor(sheetSizeOf(landscape).width / tableFaceOf(object, defisFormat).widthMm))

/** How many sheets a plan prints: the figure the Impression panel's summary gives. */
export const sheetCountOf = (pages: readonly PagePlan[]): number => pages.length

/** Whether the plan mixes portrait and landscape pages (a browser without named pages splits it). */
export const mixesOrientations = (pages: readonly PagePlan[]): boolean =>
  pages.some((page) => page.landscape) && pages.some((page) => !page.landscape)

/** What a face of an object is drawn on, from its sheet cell: a tent card's faces are half its height. */
export const faceMeasureOf = (
  object: TableObject,
  defisFormat: DefisFormat,
): {
  readonly widthMm: number
  readonly heightMm: number
  readonly qrShare: number
  readonly floorCqw: number
} => {
  const face = tableFaceOf(object, defisFormat)
  return {
    widthMm: face.widthMm,
    heightMm: object === 'places' ? face.heightMm / 2 : face.heightMm,
    qrShare: face.qrShare,
    floorCqw: tableFloorCqw(object, defisFormat),
  }
}
