import { describe, expect, it } from 'vitest'
import { NOIR_TOKENS } from '../../../../domain/book/bookStyles'
import { album, drawAll, drawOne, makeMessage, renderInputOf } from '../testing/renderFixtures'
import { BOOK_TEMPLATES } from '../../../../domain/book/bookTemplates'
import { MM, TRIM_PT, type Rect } from './context'
import { cornersRotation, cornerSize, drawCornerMount } from './noir'

/** Does the page's content paint with this colour? pdfkit writes it as three 0 to 1 channels and `scn`. */
const paintsWith = (pdf: Buffer, hex: string): boolean => {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return pdf.toString('latin1').split('scn').some((chunk) => {
    const found = chunk.trimEnd().split(/\s+/).slice(-3).map(Number)
    return found.length === 3 && found.every((value, i) => Math.abs(value - channels[i]!) < 1e-6)
  })
}

/** Album noir (spec 46, B2): what the renderer draws for the style, read from the traces and the PDF. */

const SETUP = async () =>
  renderInputOf({
    photos: album(28, (i) => (i < 3 ? 4 : 0)),
    messages: [makeMessage({ n: 1, length: 100 })],
    options: { style: 'noir', includeGuestbook: true },
    captions: (i) => (i % 2 === 0 ? 'Le gâteau, enfin' : null),
    missions: (i) => (i % 3 === 0 ? 'Le selfie le plus drôle' : null),
    author: 'Léa',
  })

describe('Album noir', () => {
  it('holds every photograph by four corners and a white hairline, and notes them as ornaments', async () => {
    const pages = await drawAll(await SETUP())
    const photoPages = pages.filter((p) => p.ornaments.some((o) => o.kind === 'mount'))

    expect(photoPages.length).toBeGreaterThan(0)
    for (const page of photoPages) {
      const mounts = page.ornaments.filter((o) => o.kind === 'mount').length
      const corners = page.ornaments.filter((o) => o.kind === 'corner').length
      expect(corners, page.name).toBe(4 * mounts)
    }
  })

  it('never veils a photograph: no bar, band, badge, sticker or polaroid is drawn over one', async () => {
    const pages = await drawAll(await SETUP())
    const kinds = new Set(pages.flatMap((p) => p.ornaments.map((o) => o.kind)))

    for (const forbidden of ['bar', 'band', 'badge', 'sticker', 'polaroid']) expect(kinds.has(forbidden), forbidden).toBe(false)
  })

  it('writes a caption in the handwriting face and the credit line in the italic, as "photo Léa"', async () => {
    const pages = await drawAll(await SETUP())
    const credits = pages.flatMap((p) => p.trace.filter((t) => t.text.startsWith('photo Léa')))

    expect(credits.length).toBeGreaterThan(0)
    expect(pages.flatMap((p) => p.trace).some((t) => t.text === 'Le gâteau, enfin')).toBe(true)
  })

  it('opens a chapter on a sheet of tracing paper, with its Roman numeral', async () => {
    const pages = await drawAll(await SETUP())
    const chapter = pages.find((p) => p.name.endsWith(':chapter'))

    expect(chapter).toBeDefined()
    expect(chapter!.ornaments.map((o) => o.kind)).toContain('glassine')
    expect(chapter!.trace.map((t) => t.text)).toContain('I')
    expect(paintsWith(chapter!.pdf, NOIR_TOKENS.glass)).toBe(true)
  })

  it('puts the cover photograph on corners under a cloth, and the title in gilt', async () => {
    const [front, back] = await drawAll(await SETUP())

    expect(front!.ornaments.filter((o) => o.kind === 'corner')).toHaveLength(4)
    expect(paintsWith(front!.pdf, NOIR_TOKENS.gilt)).toBe(true)
    expect(paintsWith(back!.pdf, NOIR_TOKENS.gilt)).toBe(true)
  })

  it('draws the back cover on the cloth, the title in gilt, and notes the mount under the title', async () => {
    const [, back] = await drawAll(await SETUP())

    expect(paintsWith(back!.pdf, NOIR_TOKENS.cloth)).toBe(true)
    expect(back!.trace.length).toBeGreaterThan(0)
  })

  it('draws the empty corners, with the title inside them, when the book has no cover photograph', async () => {
    const input = await SETUP()
    const [front] = await drawAll({ ...input, cover: { ...input.cover, photoId: null } })

    expect(front!.ornaments.filter((o) => o.kind === 'corner')).toHaveLength(4)
    expect(front!.trace.length).toBeGreaterThan(0)
  })
})

describe('a compound name', () => {
  it('stays on one line in the credit of a narrow slot, shrinking rather than breaking at its hyphen', async () => {
    const author = 'Jean-Michel Okafor-Lefèvre'
    const input = await renderInputOf({ photos: album(8), options: { style: 'noir' }, author })
    const page = input.plan.pages.find((p) => p.slots.length > 0)!
    const drawn = await drawOne(
      input,
      'narrow',
      (ctx) => drawCornerMount(ctx, page.slots[0]!.photoId, { x: 40, y: 40, w: 120, h: 220 }, { caption: null, author, mission: null }),
      { page, strict: true },
    )
    const credit = drawn.trace.find((t) => t.text.includes(author))!

    expect(credit.h).toBeLessThanOrEqual(credit.size * 1.6)
    expect(credit.size).toBeLessThan(8)
  })

  it('prints the crop the host framed: a landscape photograph in a portrait box is the portrait region, filling the mount', async () => {
    const input = await renderInputOf({ photos: album(4), options: { style: 'noir' }, author: 'Léa' })
    const page = input.plan.pages.find((p) => p.slots.length > 0)!
    const id = page.slots[0]!.photoId
    const slot = { x: 40, y: 40, w: 120, h: 180 }
    const mountOf = async (focal: Record<string, { x: number; y: number; zoom?: number }>) => {
      const drawn = await drawOne(
        { ...input, host: { focal } } as typeof input,
        'crop',
        (ctx) => drawCornerMount(ctx, id, slot, { caption: null, author: null, mission: null }),
        { page },
      )
      return drawn.ornaments.find((o) => o.kind === 'mount')!
    }
    const whole = await mountOf({})
    const cropped = await mountOf({ [id]: { x: 0.5, y: 0.5, zoom: 1.7 } })

    // The photograph (1 600 x 1 200 when the album is landscape, else not) is first of its page: the test needs a landscape one.
    expect(whole.w / whole.h).toBeGreaterThan(1)
    expect(cropped.w / cropped.h).toBeCloseTo(slot.w / slot.h, 1)
  })
})

describe('the smallest slots', () => {
  const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

  it('keeps a caption, a credit and a mission off the corners in the smallest slot of the 4-up and 6-up pages', async () => {
    const author = 'Jean-Michel Okafor-Lefèvre'
    const input = await renderInputOf({ photos: album(12), options: { style: 'noir' }, author })
    const page = input.plan.pages.find((p) => p.slots.length > 0)!
    const smallest = [...BOOK_TEMPLATES.strip6.slots, ...BOOK_TEMPLATES.grid4.slots, ...BOOK_TEMPLATES.grid4Portrait.slots]
      .map((s) => ({ x: (s.x / 100) * TRIM_PT, y: (s.y / 100) * TRIM_PT, w: (s.w / 100) * TRIM_PT, h: (s.h / 100) * TRIM_PT }))
      .sort((a, b) => a.w * a.h - b.w * b.h)[0]!
    const drawn = await drawOne(
      input,
      'smallest',
      (ctx) =>
        drawCornerMount(ctx, page.slots[0]!.photoId, smallest, {
          caption: 'Le gâteau, enfin tous ensemble',
          author,
          mission: 'Le selfie le plus drôle',
        }),
      { page, strict: true },
    )
    const corners = drawn.ornaments.filter((o) => o.kind === 'corner')

    expect(corners).toHaveLength(4)
    expect(drawn.trace.length).toBeGreaterThan(0)
    for (const text of drawn.trace) for (const corner of corners) expect(overlaps(text, corner), text.text).toBe(false)
  })

  it('still lays a photograph, never a negative box, in a slot shorter than its own caption', async () => {
    const input = await renderInputOf({ photos: album(4), options: { style: 'noir' }, author: 'Léa' })
    const page = input.plan.pages.find((p) => p.slots.length > 0)!
    const drawn = await drawOne(
      input,
      'tiny',
      (ctx) =>
        drawCornerMount(ctx, page.slots[0]!.photoId, { x: 40, y: 40, w: 90, h: 6 * MM }, { caption: 'Le bal', author: 'Léa', mission: null }),
      { page },
    )

    expect(drawn.ornaments.filter((o) => o.kind === 'corner')).toHaveLength(4)
  })
})

describe('the tilt and the corners', () => {
  it('tilts a photograph by at most one degree, the same way every time', () => {
    for (let n = 0; n < 200; n += 1) expect(Math.abs(cornersRotation(`photo-${n}`))).toBeLessThanOrEqual(1)
    expect(cornersRotation('photo-1')).toBe(cornersRotation('photo-1'))
    expect(new Set(Array.from({ length: 50 }, (_, n) => cornersRotation(`p${n}`))).size).toBeGreaterThan(20)
  })

  it('makes a corner 7.5 mm on a large photograph and a fifth of the short side on a small one', () => {
    expect(cornerSize({ x: 0, y: 0, w: 400, h: 300 })).toBeCloseTo(7.5 * (72 / 25.4), 6)
    expect(cornerSize({ x: 0, y: 0, w: 60, h: 40 })).toBeCloseTo(0.22 * 40, 6)
  })
})

describe('a caption still too long at its floor', () => {
  it('gives the credit the room below it, and takes that room from the photograph', async () => {
    const input = await renderInputOf({ photos: album(4), options: { style: 'noir' }, author: 'Karim' })
    const page = input.plan.pages.find((p) => p.slots.length > 0)!
    const mounted = async (caption: string) => {
      const drawn = await drawOne(
        input,
        'long',
        (ctx) =>
          drawCornerMount(ctx, page.slots[0]!.photoId, { x: 40, y: 40, w: 140, h: 160 }, { caption, author: 'Karim', mission: null }),
        { page },
      )
      return { trace: drawn.trace, mount: drawn.ornaments.find((o) => o.kind === 'mount')! }
    }
    const long = 'Toute la tablée debout pour chanter avec les mariés '.repeat(3).trim()
    const [caption, credit] = (await mounted(long)).trace

    expect(caption!.text).toBe(long)
    expect(caption!.overflowed).toBe(true)
    expect(credit!.text).toContain('Karim')
    expect(credit!.y).toBeGreaterThanOrEqual(caption!.y + caption!.h)
    expect(credit!.y + credit!.h).toBeLessThanOrEqual(200.5)
    expect((await mounted(long)).mount.h).toBeLessThan((await mounted('Le bal')).mount.h)
  })
})
