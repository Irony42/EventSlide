import { describe, expect, it } from 'vitest'
import { frontCoverLayoutOf } from '../../../../domain/book/bookCoverDesign'
import type { BookDesignOptions, BookStyle } from '../../../../domain/book/bookOptionsV2'
import type { BookRenderInput } from '../../../../application/ports/bookRenderer'
import { drawFrontCover } from '../drawBook'
import { album, drawOne, renderInputOf } from '../testing/renderFixtures'
import { MM, type TextTrace } from './context'

/** Spec 53, P11: the covers, drawn strict with the longest titles. */

const TITLE_75 = 'Le mariage de Marie-Charlotte et Jean-Baptiste au Domaine des Grands Chênes'
const TITLE_80 = 'Le mariage de Marie-Charlotte et Jean-Baptiste au Domaine des Grands Chênes 2026'
const SUBTITLE_80 = 'Une phrase assez longue pour remplir la place. '.repeat(3).slice(0, 80).trim()
const DESIGNED: readonly BookStyle[] = ['classique', 'noir']

const inputWith = async (
  style: BookStyle,
  extra: Partial<BookDesignOptions> & { title?: string; subtitle?: string; photos?: number } = {},
): Promise<BookRenderInput> => {
  const { title, subtitle, photos = 24, ...options } = extra
  return renderInputOf({
    photos: album(photos, (i) => (i < 5 ? 4 : 0)),
    options: { style, includeGuestbook: false, ...options },
    ...(title === undefined ? {} : { title }),
    ...(subtitle === undefined ? {} : { subtitle }),
  })
}

const front = (input: BookRenderInput) =>
  drawOne(input, 'front', (ctx) => drawFrontCover(ctx), { strict: true })
const said = (trace: readonly TextTrace[], text: string): TextTrace =>
  trace.find((t) => t.text === text)!

describe.each(DESIGNED)('%s: the front cover with a long title (spec 53, P11)', (style) => {
  it.each([TITLE_75, TITLE_80])(
    'keeps the title under the photographs and above the date (%s)',
    async (title) => {
      const input = await inputWith(style, { title, subtitle: SUBTITLE_80 })
      const drawn = await front(input)
      const heading = said(drawn.trace, title)
      const date = said(drawn.trace, SUBTITLE_80)

      expect(date.y).toBeGreaterThanOrEqual(heading.y + heading.h)
      expect(date.y + date.h).toBeLessThanOrEqual(205 * MM)
      const layout = frontCoverLayoutOf(input.style)!
      for (const box of [layout.photo!]) {
        const bottom = ((box.y + box.h) / 100) * 210 * MM
        expect(heading.y).toBeGreaterThan(bottom)
      }
    },
  )
})

describe('the sizes of the covers (spec 53, P11)', () => {
  it('prints a short title large on Classique, and the Noir photograph well over its old 90 x 60 mm', async () => {
    const classique = await front(await inputWith('classique', { title: 'Camille et Sacha' }))
    const noir = await front(await inputWith('noir'))

    expect(said(classique.trace, 'Camille et Sacha').size).toBeGreaterThanOrEqual(48)
    const mount = noir.ornaments.find((o) => o.kind === 'mount')!
    expect(mount.w / MM).toBeGreaterThan(135)
    expect(mount.h / MM).toBeGreaterThan(90)
  })

  it('leaves a cover the host picked as it was', async () => {
    const picked = await front(await inputWith('noir', { cover: 'plain', title: 'Camille' }))
    const cloth = await front(await inputWith('classique', { cover: 'cloth' }))

    expect(said(picked.trace, 'Camille').size).toBe(32)
    expect(cloth.ornaments.find((o) => o.kind === 'mount')!.w / MM).toBeCloseTo(90, 0)
  })
})

