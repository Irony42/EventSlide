import { describe, expect, it } from 'vitest'
import { OPENING } from '../../../domain/book/bookOpening'
import { TRIM_PT } from './draw/context'
import { album, drawAll, renderInputOf, type DrawnPage } from './testing/renderFixtures'
import type { BookRenderInput, PageTexts } from '../../../application/ports/bookRenderer'
import type { PlanPage } from '../../../domain/book/bookPlan'

const photos = () =>
  album(30).map((photo) => ({ ...photo, width: 4000, height: 3000, autoFocal: { x: 0.25, y: 0.5 } }))

const LONG = 'Hochzeitsgesellschaftsempfang im Schlossgartenpavillon'

const openingsOf = async (
  style: 'classique' | 'noir',
  title: string | undefined,
  texts: Partial<PageTexts> = {},
): Promise<{ input: BookRenderInput; pages: DrawnPage[] }> => {
  const base = await renderInputOf({ photos: photos(), options: { style } })
  const input: BookRenderInput = {
    ...base,
    pageTexts: async (page: PlanPage) => ({ ...(await base.pageTexts(page)), ...texts }),
    ...(title === undefined
      ? {}
      : {
          host: {
            chapters: { 0: { title }, 1: { title } },
            captions: {},
            focal: {},
            textPages: {},
          } as never,
        }),
  }
  const pages = await drawAll(input, { strict: true, only: (p) => p.template === 'chapter' })
  return { input, pages }
}

describe.each(['classique', 'noir'] as const)('%s: the large chapter opening (spec 53, P18)', (style) => {
  it('sets a very large title high on the page, the hours in italic at 13 pt or more, and the credit at the foot', async () => {
    const { pages } = await openingsOf(style, undefined, { openingCredit: 'Photo de Zoë, 21:47' })
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) {
      const [first, ...rest] = page.trace.filter((t) => t.size >= 40)
      expect(rest, page.name).toHaveLength(0)
      expect(first!.size).toBe(OPENING.title.size)
      expect(first!.y).toBeLessThan(0.25 * TRIM_PT)
      // The last line of the hours: the count of photographs.
      const hours = page.trace.find((t) => /\d+ photos/.test(t.text))!
      expect(hours.size).toBeGreaterThanOrEqual(13)
      expect(hours.y).toBeGreaterThan(first!.y + first!.size)
      const credit = page.trace.find((t) => t.text === 'Photo de Zoë, 21:47')!
      expect(credit.y).toBeGreaterThan(0.75 * TRIM_PT)
    }
  }, 60_000)

  it('fits a long name down, without breaking its long word, and never past its floor', async () => {
    const { pages } = await openingsOf(style, LONG)
    for (const page of pages) {
      const title = page.trace.find((t) => t.text === LONG)!
      expect(title.size).toBeLessThan(OPENING.title.size)
      expect(title.size).toBeGreaterThanOrEqual(OPENING.title.floor)
      // Two lines: the compound whole, then the rest.
      expect(title.h).toBeLessThan(2.3 * title.size)
    }
  }, 60_000)

  it('writes no credit when the facing photograph keeps its own name', async () => {
    const { pages } = await openingsOf(style, undefined, { openingCredit: null })
    for (const page of pages) expect(page.trace.some((t) => t.text.startsWith('Photo'))).toBe(false)
  }, 60_000)
})

describe('the name the opening credits (spec 53, P18)', () => {
  it('is not written again on the photograph', async () => {
    const base = await renderInputOf({ photos: photos(), options: { style: 'classique' } })
    const hero = (p: PlanPage): boolean => p.template === 'bleedPage'
    const moved = await drawAll(
      { ...base, pageTexts: async (p) => ({ ...(await base.pageTexts(p)), creditMoved: true }) },
      { strict: true, only: hero },
    )
    const kept = await drawAll(base, { strict: true, only: hero })
    expect(kept.length).toBeGreaterThan(0)
    for (const page of kept) expect(page.trace.map((t) => t.text)).toContain('Zoë')
    for (const page of moved) expect(page.trace.map((t) => t.text)).not.toContain('Zoë')
  }, 60_000)
})
