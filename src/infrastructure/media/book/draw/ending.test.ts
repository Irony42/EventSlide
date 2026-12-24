import { describe, expect, it } from 'vitest'
import { BOOK_STYLES, type BookStyle } from '../../../../domain/book/bookOptionsV2'
import { makePhoto } from '../../../../domain/book/testing/bookFixtures'
import type { BookRenderInput, ClosingPhoto } from '../../../../application/ports/bookRenderer'
import { drawOne, renderInputOf, type DrawnPage } from '../testing/renderFixtures'
import { BLEED_PT, TRIM_PT } from './context'
import { photoRect } from './ending'
import { drawEnd, drawThanks } from './textPages'

/** The two last pages of the PDF (spec 53, P8). */

const PHOTOS = Array.from({ length: 6 }, (_, i) =>
  makePhoto({ minute: i, width: 3000, height: 2000 }),
)

const LONG_NAME = 'Marie-Antoinette de La Rochefoucauld'

const names = (count: number) => (i: number) =>
  i < count ? `${LONG_NAME.slice(0, 20)} ${i}` : LONG_NAME

const inputOf = async (
  style: BookStyle,
  lastPhoto: ClosingPhoto | null,
  setup: { language?: 'fr' | 'de'; endNote?: string; photographers?: number } = {},
): Promise<BookRenderInput> => {
  const count = setup.photographers
  const input = await renderInputOf({
    photos: PHOTOS,
    options: { style, language: setup.language ?? 'fr' },
    ...(count === undefined ? {} : { photographerName: names(count) }),
  })
  return {
    ...input,
    closing: { ...input.closing, lastPhoto },
    ...(setup.endNote === undefined
      ? {}
      : {
          host: {
            back: null,
            thanksTitle: null,
            endNote: setup.endNote,
            dedication: null,
            textPages: {},
            chapters: {},
            focal: {},
          },
        }),
  }
}

const LAST: ClosingPhoto = {
  id: PHOTOS[5]!.id,
  width: 3000,
  height: 2000,
  author: LONG_NAME,
  time: '23:59',
}

const endPage = (input: BookRenderInput): Promise<DrawnPage> =>
  drawOne(input, 'end', async (ctx) => drawEnd(ctx), {
    strict: true,
    page: { template: 'end', slots: [] },
  })

const images = (page: DrawnPage): number =>
  (page.pdf.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length

describe('the last page of the PDF', () => {
  it.each(BOOK_STYLES)(
    '%s: the photograph takes the page, its line, the host and the mention are all drawn whole',
    async (style) => {
      const endNote = 'Merci d’être venus, et de si loin. '.repeat(8).trim()
      const input = await inputOf(style, LAST, { language: 'de', endNote })

      const page = await endPage(input)

      expect(images(page)).toBeGreaterThan(0)
      const words = page.trace.map((t) => t.text)
      expect(words).toContain(input.texts.ending.lastPhoto(LONG_NAME, '23:59'))
      expect(words).toContain(input.texts.createdWith)
      expect(words).toContain(endNote)
      expect(words).toContain(input.closing.videosNote)
    },
    20_000,
  )

  it('keeps the page it always had when no photograph is big enough', async () => {
    const input = await inputOf('classique', null)

    const page = await endPage(input)

    expect(images(page)).toBe(0)
    expect(page.trace.map((t) => t.text)).toContain(input.texts.createdWith)
  })

  it('runs the photograph into the bleed of the printer page, on the sides that reach the cut', () => {
    const whole = { x: 0, y: 0, w: 210, h: 210 }

    const printed = photoRect({ mode: 'print' }, whole)
    const sheet = TRIM_PT + 2 * BLEED_PT

    expect(printed.x).toBeCloseTo(0)
    expect(printed.y).toBeCloseTo(0)
    expect(printed.w).toBeCloseTo(sheet)
    expect(printed.h).toBeCloseTo(sheet)
    const inside = photoRect({ mode: 'print' }, { x: 15, y: 15, w: 180, h: 150 })
    expect(inside.x).toBeGreaterThan(BLEED_PT)
    expect(inside.w).toBeCloseTo((180 / 210) * TRIM_PT)
  })
})

describe('the thanks page of the PDF', () => {
  it.each(BOOK_STYLES)(
    '%s: sets every name whole and no count beside it',
    async (style) => {
      const input = await inputOf(style, null, { photographers: 1 })
      const plan = {
        ...input.plan,
        photographers: Array.from({ length: 60 }, (_, i) => ({
          ...input.plan.photographers[0]!,
          guestId: `g${i}` as never,
          photoCount: 61 - i,
        })),
      }
      const listed = plan.photographers.map((_, i) => `Jean-Michel Okafor ${i}`)
      const page = await drawOne(
        { ...input, plan, pageTexts: async () => ({ ...(await input.pageTexts({ template: 'thanks', slots: [] } as never)), photographers: listed.map((name) => ({ name, photoCount: 3 })) }) },
        'thanks',
        async (ctx) => drawThanks(ctx),
        { strict: true, page: { template: 'thanks', slots: [] } },
      )

      const drawn = page.trace.map((t) => t.text).join('\n')
      for (const name of listed) expect(drawn).toContain(name)
      expect(drawn).not.toMatch(/\(3\)/)
    },
    20_000,
  )
})
