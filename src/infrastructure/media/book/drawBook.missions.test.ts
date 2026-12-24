import { describe, expect, it } from 'vitest'
import { EVENT_LANGUAGES } from '../../../domain/events/eventLanguage'
import { missionCells } from '../../../domain/book/bookMissions'
import { BOOK_STYLES } from '../../../domain/book/bookOptionsV2'
import { asMissionId } from '../../../domain/shared/ids'
import { TRIM_PT } from './draw/context'
import { album, drawAll, renderInputOf } from './testing/renderFixtures'

/**
 * The mission pages (spec 49, D3) in the eight styles, drawn strict with the longest prompt a host may write (60
 * characters) and a sheet of 12: a prompt that does not fit makes `drawText` throw, so nothing is printed cut.
 */

const isMission = (page: { template: string }): boolean =>
  page.template === 'missionOpen' || page.template === 'missionSheet'
const LONG = 'Le selfie le plus drôle de toute la soirée avec le marié, vraiment!'.slice(0, 60)
const A = asMissionId('mission-a')
const B = asMissionId('mission-b')
const C = asMissionId('mission-c')
const missionList = [
  { id: A, createdAt: new Date(1) },
  { id: B, createdAt: new Date(2) },
  { id: C, createdAt: new Date(3) },
]
// 4 answers to A, 14 to B, 2 to C (too few), and the rest answer nothing.
const missionOf = (i: number) => (i < 4 ? A : i < 18 ? B : i < 20 ? C : null)

describe.each(BOOK_STYLES)('the mission pages in %s', (style) => {
  it('draws the opening and the sheet whole, with a 60-character prompt, in strict mode', async () => {
    const input = await renderInputOf({
      photos: album(26, (i) => (i % 4 === 0 ? 2 : 0), missionOf),
      options: { style, missions: true, includeGuestbook: false },
      missions: () => LONG,
      missionList,
    })
    const kinds = input.plan.pages.map((page) => page.template)
    expect(kinds.filter((kind) => kind === 'missionOpen')).toHaveLength(2)
    const pages = await drawAll(input, { strict: true })
    const traces = pages.flatMap((page) => page.trace)
    expect(traces.some((t) => t.text === LONG)).toBe(true)
    expect(traces.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
    // « et 1 autre »: 14 answers, one on the opening and 12 on the sheet.
    expect(traces.some((t) => t.text === 'et 1 autre')).toBe(true)
  })

  it.each(EVENT_LANGUAGES)('says its words in %s', async (language) => {
    const input = await renderInputOf({
      photos: album(10, () => 0, (i) => (i < 5 ? A : null)),
      options: { style, missions: true, includeGuestbook: false, language },
      missions: () => 'Ĳsselmeer',
      missionList,
    })
    const pages = await drawAll(input, { strict: true, only: isMission })
    expect(pages.flatMap((page) => page.trace).some((t) => /5/.test(t.text) && t.text.length < 20)).toBe(true)
  })
})

describe('the photograph that opens a mission (spec 53, P13)', () => {
  it('is printed upright in a box of its own shape, far taller than the old banner', async () => {
    const input = await renderInputOf({
      photos: album(12, () => 0, (i) => (i % 3 === 1 ? A : null)),
      options: { style: 'souvenir', missions: true, includeGuestbook: false },
      missions: () => 'Ĳsselmeer',
      missionList,
    })
    const [page] = await drawAll(input, { only: (p) => p.template === 'missionOpen' })
    const print = page!.ornaments.find((o) => o.kind === 'print')!
    // The fixture's photographs 1, 4, 7 and 10 are 3:4.
    expect(print.w / print.h).toBeCloseTo(0.75, 1)
    expect(print.h / TRIM_PT).toBeGreaterThan(0.4)
  })
})

describe('the cells of a sheet', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('%i cells stay on the page, apart from each other', (count) => {
    const cells = missionCells(count)
    expect(cells).toHaveLength(count)
    for (const cell of cells) {
      expect(cell.x).toBeGreaterThanOrEqual(8 - 1e-9)
      expect(cell.x + cell.w).toBeLessThanOrEqual(92 + 1e-9)
      expect(cell.y + cell.h).toBeLessThanOrEqual(92 + 1e-9)
    }
    cells.forEach((a, i) =>
      cells.slice(i + 1).forEach((b) => {
        const apart = a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9 || a.y + a.h <= b.y + 1e-9 || b.y + b.h <= a.y + 1e-9
        expect(apart).toBe(true)
      }),
    )
  })
})
