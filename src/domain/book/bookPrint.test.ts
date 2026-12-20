import { describe, expect, it } from 'vitest'
import { asPhotoId } from '../shared/ids'
import type { PlanPage } from './bookPlan'
import {
  PRINT_MAX_PAGES,
  PRINT_MIN_PAGES,
  PRINT_PAGE_MM,
  closeToEdge,
  planForPrint,
  PRINT_ORIGINAL_ABOVE_PX,
  printSourceFor,
  printTarget,
  unsafePhotoSlots,
  unsafeTextBoxes,
} from './bookPrint'
import { TEMPLATE_IDS, pageCountOf, type TemplateId } from './bookTemplates'

const page = (template: TemplateId): PlanPage => ({ template, slots: [] })
const photoPage = (template: TemplateId, id: string): PlanPage => ({
  template,
  slots: [{ photoId: asPhotoId(id) }],
  chapter: 0,
})
const ending = [page('thanks'), page('end')]

describe('planForPrint', () => {
  it('has a page 216 mm wide: 210 plus 3 mm of bleed on each edge', () => {
    expect(PRINT_PAGE_MM).toBe(216)
  })

  const SIZES = new Map([
    ['a', { width: 1920, height: 1080 }],
    ['sq', { width: 1000, height: 1000 }],
  ])

  it('replaces a wide opening by chapter + full when the lead fits a square page, keeping the page count', () => {
    const pages = [page('title'), page('stats'), photoPage('wide', 'sq'), ...ending]
    const plan = planForPrint(pages, 'magazine', SIZES)
    if (plan.kind !== 'ready') throw new Error('expected a printer version')
    expect(plan.pages.some((p) => p.template === 'wide')).toBe(false)
    const at = plan.pages.findIndex((p) => p.template === 'chapter')
    expect(plan.pages[at + 1]).toMatchObject({ template: 'full', chapter: 0 })
    expect(plan.pages[at + 1]!.slots).toEqual([{ photoId: 'sq' }])
    expect(plan.pages[at]!.slots).toEqual([])
  })

  it('uses chapter + single when the lead would be cropped past the ceiling on a square page', () => {
    const plan = planForPrint([photoPage('wide', 'a'), ...ending], 'magazine', SIZES)
    if (plan.kind !== 'ready') throw new Error('expected a printer version')
    expect(plan.pages.find((p) => p.template === 'single')).toBeDefined()
    expect(plan.pages.find((p) => p.template === 'full')).toBeUndefined()
  })

  it('uses chapter + single for a style that is never full bleed, even for a square lead', () => {
    const plan = planForPrint([photoPage('wide', 'sq'), ...ending], 'classique', SIZES)
    if (plan.kind !== 'ready') throw new Error('expected a printer version')
    expect(plan.pages.find((p) => p.template === 'single')).toBeDefined()
    expect(plan.pages.find((p) => p.template === 'full')).toBeUndefined()
  })

  it('uses single for a lead whose size is unknown', () => {
    const plan = planForPrint([photoPage('wide', 'sq'), ...ending], 'magazine', new Map())
    if (plan.kind !== 'ready') throw new Error('expected a printer version')
    expect(plan.pages.find((p) => p.template === 'full')).toBeUndefined()
  })

  it('pads with blanks before thanks up to 24 pages, and ends with thanks then end', () => {
    const plan = planForPrint([page('title'), page('stats'), ...ending], 'souvenir', new Map())
    if (plan.kind !== 'ready') throw new Error('expected a printer version')
    expect(pageCountOf(plan.pages)).toBe(PRINT_MIN_PAGES)
    expect(plan.pages.slice(-2).map((p) => p.template)).toEqual(['thanks', 'end'])
    expect(plan.pages.slice(2, -2).every((p) => p.template === 'blank')).toBe(true)
    expect(plan.pages).toHaveLength(24)
  })

  it('adds nothing to a book that already has 24 pages', () => {
    const pages = [...Array.from({ length: 22 }, () => page('single')), ...ending]
    const plan = planForPrint(pages, 'classique', new Map())
    expect(plan).toEqual({ kind: 'ready', pages })
  })

  it('accepts 200 pages and refuses 202 (the screen book is still made)', () => {
    const make = (count: number): PlanPage[] => [
      ...Array.from({ length: count - 2 }, () => page('single')),
      ...ending,
    ]
    expect(planForPrint(make(PRINT_MAX_PAGES), 'classique', new Map()).kind).toBe('ready')
    expect(planForPrint(make(PRINT_MAX_PAGES + 2), 'classique', new Map())).toEqual({
      kind: 'tooManyPages',
      pageCount: 202,
    })
  })
})

describe('safe zone', () => {
  it('keeps the text of every template 10 mm from the cut edge', () => {
    for (const id of TEMPLATE_IDS) expect(unsafeTextBoxes(id), id).toEqual([])
  })

  it('keeps every photograph that is not full page 15 mm from the edges', () => {
    for (const id of TEMPLATE_IDS) expect(unsafePhotoSlots(id), id).toEqual([])
  })

  it('does notice a box too close to an edge, on each of the four sides', () => {
    expect(closeToEdge({ x: 4, y: 20, w: 50, h: 10 }, 10)).toBe(true)
    expect(closeToEdge({ x: 20, y: 4, w: 50, h: 10 }, 10)).toBe(true)
    expect(closeToEdge({ x: 20, y: 20, w: 77, h: 10 }, 10)).toBe(true)
    expect(closeToEdge({ x: 20, y: 20, w: 50, h: 77 }, 10)).toBe(true)
    expect(closeToEdge({ x: 5, y: 5, w: 90, h: 90 }, 10)).toBe(false)
  })
})

describe('printTarget (spec 48, A1)', () => {
  it('is the box when the photograph covers it at 300 dpi', () => {
    expect(
      printTarget({ width: 4000, height: 3000 }, { width: 2480, height: 2480 }, 'cover'),
    ).toEqual({
      width: 2480,
      height: 2480,
    })
    expect(
      printTarget({ width: 6000, height: 4000 }, { width: 4960, height: 2480 }, 'cover'),
    ).toEqual({
      width: 4960,
      height: 2480,
    })
  })

  it('shrinks to the source when the photograph has fewer pixels, keeping the shape of the box', () => {
    // 800 x 600 on a full square page: the biggest square the photograph holds is 600 x 600.
    expect(
      printTarget({ width: 800, height: 600 }, { width: 2480, height: 2480 }, 'cover'),
    ).toEqual({
      width: 600,
      height: 600,
    })
    // A portrait photograph in a wide box: the width is the limit.
    expect(
      printTarget({ width: 600, height: 900 }, { width: 2480, height: 1240 }, 'cover'),
    ).toEqual({
      width: 600,
      height: 300,
    })
  })

  it('never grows a panorama: a 3000 x 600 photograph in a square box is 600 px, the height being the limit', () => {
    expect(
      printTarget({ width: 3000, height: 600 }, { width: 1000, height: 1000 }, 'cover'),
    ).toEqual({
      width: 600,
      height: 600,
    })
  })

  it('never returns a side under one pixel', () => {
    expect(printTarget({ width: 1, height: 1 }, { width: 2480, height: 10 }, 'cover')).toEqual({
      width: 1,
      height: 1,
    })
  })

  it('keeps the shape of a thin box to the pixel: 2480 x 40 from a 400 x 300 photograph is 400 x 6, not a rounded-apart 6.45', () => {
    expect(printTarget({ width: 400, height: 300 }, { width: 2480, height: 40 }, 'cover')).toEqual({
      width: 400,
      height: 6,
    })
    expect(printTarget({ width: 400, height: 300 }, { width: 40, height: 2480 }, 'cover')).toEqual({
      width: 5,
      height: 300,
    })
  })

  it('reduces a contained photograph to fit its box, never enlarges it, and keeps its own shape', () => {
    expect(
      printTarget({ width: 1600, height: 800 }, { width: 400, height: 400 }, 'contain'),
    ).toEqual({
      width: 400,
      height: 200,
    })
    expect(printTarget({ width: 100, height: 50 }, { width: 400, height: 400 }, 'contain')).toEqual(
      {
        width: 100,
        height: 50,
      },
    )
  })
})

describe('printSourceFor (spec 48, 8: the fallback the bench asked for)', () => {
  it('takes the original for a box over 2 000 px at 300 dpi (a full page, a double page) and display for a smaller one', () => {
    expect(PRINT_ORIGINAL_ABOVE_PX).toBe(2000)
    expect(printSourceFor({ w: 210, h: 210 })).toBe('original')
    expect(printSourceFor({ w: 420, h: 210 })).toBe('original')
    expect(printSourceFor({ w: 120, h: 80 })).toBe('display')
    expect(printSourceFor({ w: 90, h: 175 })).toBe('original')
  })

  it('draws the line at 169.3 mm, on the longest side', () => {
    expect(printSourceFor({ w: 169, h: 100 })).toBe('display')
    expect(printSourceFor({ w: 170, h: 100 })).toBe('original')
    expect(printSourceFor({ w: 100, h: 170 })).toBe('original')
  })
})
