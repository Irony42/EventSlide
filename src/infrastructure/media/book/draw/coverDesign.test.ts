import { describe, expect, it } from 'vitest'
import { backCoverLayoutOf, frontCoverLayoutOf } from '../../../../domain/book/bookCoverDesign'
import type { BookDesignOptions, BookStyle } from '../../../../domain/book/bookOptionsV2'
import { BOOK_STYLES } from '../../../../domain/book/bookOptionsV2'
import { emptyEdits } from '../../../../domain/book/bookDraft'
import { hostTextsOf } from '../../../../domain/book/bookHostTexts'
import { hostBoxMm } from '../../../../domain/book/bookTextBoxes'
import type { BookRenderInput } from '../../../../application/ports/bookRenderer'
import { createPdfBookRenderer } from '../../pdfBookRenderer'
import { drawBackCover, drawFrontCover } from '../drawBook'
import { album, drawOne, renderInputOf } from '../testing/renderFixtures'
import { MM, type OrnamentTrace, type Rect, type TextTrace } from './context'

/** Spec 53, P11: the covers, drawn strict with the longest titles. */

const TITLE_75 = 'Le mariage de Marie-Charlotte et Jean-Baptiste au Domaine des Grands Chênes'
const TITLE_80 = 'Le mariage de Marie-Charlotte et Jean-Baptiste au Domaine des Grands Chênes 2026'
const SUBTITLE_80 = 'Une phrase assez longue pour remplir la place. '.repeat(3).slice(0, 80).trim()
const DESIGNED: readonly BookStyle[] = ['classique', 'noir', 'planche']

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

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5

const front = (input: BookRenderInput) =>
  drawOne(input, 'front', (ctx) => drawFrontCover(ctx), { strict: true })
const back = (input: BookRenderInput) =>
  drawOne(input, 'back', (ctx) => drawBackCover(ctx), { strict: true })

const said = (trace: readonly TextTrace[], text: string): TextTrace =>
  trace.find((t) => t.text === text)!

const images = (pdf: Buffer): number =>
  (pdf.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length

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
      for (const box of [...(layout.photo === null ? [] : [layout.photo]), ...layout.frames]) {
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

describe('the roll of film (spec 53, P11)', () => {
  const pencils = (ornaments: readonly OrnamentTrace[]) => ornaments.filter((o) => o.kind === 'pencil')

  it('fills the twelve frames, the cover photograph circled once', async () => {
    const input = await inputWith('planche', { photos: 40 })
    const drawn = await front(input)

    expect(input.cover.roll).toHaveLength(12)
    expect(input.cover.roll).toContain(input.cover.photoId)
    expect(images(drawn.pdf)).toBe(12)
    expect(drawn.ornaments.filter((o) => o.kind === 'strip')).toHaveLength(3)
    expect(pencils(drawn.ornaments)).toHaveLength(1)
  })

  it('leaves blank film in the frames a short book cannot fill', async () => {
    const input = await inputWith('planche', { photos: 5 })
    const drawn = await front(input)

    expect(images(drawn.pdf)).toBe(5)
    expect(pencils(drawn.ornaments)).toHaveLength(1)
  })
})

describe.each(BOOK_STYLES)('%s: the back of the printer cover (spec 53, P11)', (style) => {
  const hostWords = 'Merci à tous d’avoir été là. '.repeat(10).slice(0, 200).trim()

  it('carries a photograph clear of the title, the date, the host’s words and the logo', async () => {
    const input = await inputWith(style, { title: TITLE_80, subtitle: SUBTITLE_80 })
    const logo = await (await import('sharp'))
      .default({ create: { width: 120, height: 90, channels: 3, background: '#ff0000' } })
      .png()
      .toBuffer()
    const withWords: BookRenderInput = {
      ...input,
      logo,
      host: hostTextsOf({ ...emptyEdits(), texts: { back: hostWords } }),
    }
    const drawn = await back(withWords)
    const layout = backCoverLayoutOf(input.style)!
    const photo: Rect = {
      x: (layout.photo.x / 100) * 210 * MM,
      y: (layout.photo.y / 100) * 210 * MM,
      w: (layout.photo.w / 100) * 210 * MM,
      h: (layout.photo.h / 100) * 210 * MM,
    }

    // The photograph is one more image than the same back without it (the logo and the cloth are images too).
    const bare = await back({ ...withWords, cover: { ...withWords.cover, backPhotoId: null } })
    expect(images(drawn.pdf)).toBeGreaterThan(images(bare.pdf))
    for (const text of drawn.trace) {
      expect(overlaps({ x: text.x, y: text.y, w: text.w, h: text.h }, photo), text.text).toBe(false)
    }
    // The logo's slot and the room of the host's words are clear of the photograph too.
    const room = hostBoxMm(input.style.id, 'back')
    expect(overlaps({ x: room.x * MM, y: room.y * MM, w: room.w * MM, h: room.h * MM }, photo)).toBe(false)
    const logoSlot =
      input.style.cover === 'duotone'
        ? { x: 88 * MM, y: 110 * MM, w: 34 * MM, h: 28 * MM }
        : { x: 0.42 * 210 * MM, y: 0.62 * 210 * MM, w: 0.16 * 210 * MM, h: 0.12 * 210 * MM }
    if (input.style.cover !== 'masthead') expect(overlaps(logoSlot, photo)).toBe(false)
    // Within the cut page, so nothing of it is on the spine or in the bleed.
    expect(photo.x).toBeGreaterThan(5 * MM)
    expect(photo.x + photo.w).toBeLessThan(205 * MM)
  })
})

describe('the covers of the printer version (spec 53, P11)', () => {
  it('loads every photograph of the roll for the cover files, not only the cover’s', async () => {
    const input = await inputWith('planche', { photos: 40 })
    // No page after the covers: the only photographs a file can hold are the covers' own.
    const chunks: Uint8Array[] = []
    for await (const chunk of createPdfBookRenderer({ compress: false }).render({
      ...input,
      plan: { ...input.plan, pages: [] },
      endpapers: null,
    })) {
      if (chunk.kind === 'screen') chunks.push(chunk.bytes)
    }

    expect(images(Buffer.concat(chunks))).toBeGreaterThanOrEqual(12)
  })
})
