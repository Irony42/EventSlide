import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import type { BookChunk } from '../../../../application/ports/bookFileStore'
import type { BookRenderInput } from '../../../../application/ports/bookRenderer'
import { planForPrint } from '../../../../domain/book/bookPrint'
import { resolveBookColours } from '../../../../domain/book/bookStyles'
import { RISO_TOKENS } from '../../../../domain/book/bookRiso'
import { createPdfBookRenderer } from '../../pdfBookRenderer'
import { duotone, grainTexture } from '../bookImages'
import { album, drawOne, renderInputOf } from '../testing/renderFixtures'
import { drawBackCover } from '../drawBook'
import { drawDuotonePhoto, fontAt, NUMERAL_HIDDEN, numeralBelow, wrapAtSpaces } from './riso'
import { faceFor, type DrawContext } from './context'
import { facesOf } from '../bookFonts'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'

/** Riso (spec 46, B5): the two renderings of the design, read from the traces and from the bytes of the PDF. */

/** A hue whose accent the book takes for a light theme (luminance over 0.4): in the app's palette the greens and cyans, not the yellows. */
const LIGHT_HUE = 160

const setupOf = async (hue = 345, count = 20) => {
  const input = await renderInputOf({
    photos: album(count),
    options: { style: 'riso', printVersion: true },
    captions: (i) => (i % 2 === 0 ? 'Le gâteau, enfin' : null),
    author: 'Léa',
  })
  const print = planForPrint(input.plan.pages, 'riso', new Map(input.plan.pages.flatMap((p) => p.slots).map((s) => [s.photoId, { width: 1600, height: 1200 }])))
  return { ...input, colours: resolveBookColours('riso', hue), printPages: print.kind === 'ready' ? print.pages : null } satisfies BookRenderInput
}

const render = async (input: BookRenderInput): Promise<Record<BookChunk['kind'], string>> => {
  const parts: Record<BookChunk['kind'], Buffer[]> = { screen: [], printInterior: [], printCover: [] }
  for await (const chunk of createPdfBookRenderer({ compress: false }).render(input)) parts[chunk.kind].push(Buffer.from(chunk.bytes))
  const text = (kind: BookChunk['kind']): string => Buffer.concat(parts[kind]).toString('latin1')
  return { screen: text('screen'), printInterior: text('printInterior'), printCover: text('printCover') }
}

/** A PDF is never printed in a failure: the answer is a boolean. */
const has = (pdf: string, pattern: RegExp): boolean => pattern.test(pdf)

const TRANSPARENCY = /\/BM\b|\/ca\s|\/CA\s|\/SMask|\/GsMultiply/

describe('Riso, the two renderings', { timeout: 60_000 }, () => {
  it('multiplies the second ink into the first on the screen book, with a real blend mode', async () => {
    const { screen } = await render(await setupOf())
    expect(screen.includes('/BM /Multiply')).toBe(true)
    expect(screen.match(/\/GsMultiply gs/g)!.length).toBeGreaterThan(5)
  })

  it('has no transparency at all in the printer version, interior and cover', async () => {
    const files = await render(await setupOf())
    expect(files.printInterior.length).toBeGreaterThan(1000)
    expect(files.printCover.length).toBeGreaterThan(1000)
    expect(has(files.printInterior, TRANSPARENCY), 'files.printInterior has ' + String(TRANSPARENCY)).toBe(false)
    expect(has(files.printCover, TRANSPARENCY), 'printCover has transparency').toBe(false)
  })

  it('draws the overlap of a doubled title in the printer version as its shadow clipped to its outline', async () => {
    const { printInterior } = await render(await setupOf())
    // W n = intersect the clip with the path just built; the shadow is then filled inside it
    expect(has(printInterior, /\nW n\r?\n/), 'printInterior clips a path').toBe(true)
  })

  it('writes no alpha for a text of the printer version either (a text at an opacity is mixed into the paper)', async () => {
    const input = await setupOf()
    const files = await render({
      ...input,
      closing: { videosNote: 'Deux vidéos ne figurent pas', voicesNote: null, extraMessagesNote: null },
    })
    expect(has(files.printInterior, /\/ca\s/), 'printInterior has an alpha').toBe(false)
  })

  it('puts a light theme (a light colour) on the screen with a disc laid on at 92 percent instead of multiplied, and opaque in print', async () => {
    const files = await render(await setupOf(LIGHT_HUE))
    expect(has(files.screen, /\/ca 0\.92/), 'files.screen has ' + String(/\/ca 0\.92/)).toBe(true)
    expect(has(files.printInterior, TRANSPARENCY), 'files.printInterior has ' + String(TRANSPARENCY)).toBe(false)
    const dark = await render(await setupOf())
    expect(has(dark.screen, /\/ca 0\.92/), 'a dark theme lays no disc at 92 percent').toBe(false)
  })

  it('prints the back cover in one colour on a light theme: no control strip, no second ink', async () => {
    const back = async (hue: number) => drawOne(await setupOf(hue), 'back', drawBackCover, { strict: true })
    const light = await back(LIGHT_HUE)
    const dark = await back(345)
    expect(dark.trace.some((t) => t.text.startsWith('Mire de contrôle'))).toBe(true)
    expect(dark.ornaments.some((o) => o.kind === 'strip')).toBe(true)
    expect(light.trace.some((t) => t.text.startsWith('Mire de contrôle'))).toBe(false)
    expect(light.ornaments.some((o) => o.kind === 'strip')).toBe(false)
    // the title is still there, in the paper's colour on the blue
    expect(light.trace.some((t) => t.text === 'Mariage de Léa')).toBe(true)
  })
})

describe('wrapAtSpaces', () => {
  const font = () => fontAt(faceFor({ faces: facesOf(BOOK_STYLE_DEFS.riso) } as unknown as DrawContext, 'title', 'Saint-Aubin'))

  it('never breaks a compound name at its hyphen nor a non-breaking space', () => {
    const name = 'Les noces de Marie-Charlotte et Jean-Baptiste Saint-Aubin-sur-Mer'
    for (const width of [60, 120, 200, 320]) {
      const lines = wrapAtSpaces(font(), name, 30, width)
      expect(lines.join(' ')).toBe(name)
      for (const line of lines) expect(line.endsWith('-')).toBe(false)
    }
    expect(wrapAtSpaces(font(), 'Marie Claire Dupont', 30, 10)).toEqual(['Marie Claire', 'Dupont'])
  })

  it('keeps one word whole on a line of its own, however narrow the box', () => {
    expect(wrapAtSpaces(font(), 'Anticonstitutionnellement', 30, 5)).toEqual(['Anticonstitutionnellement'])
  })
})

describe('duotone', () => {
  const paper = RISO_TOKENS.paper
  const blue = RISO_TOKENS.blue
  const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

  const pixel = async (data: Uint8Array | Buffer, x: number, y: number): Promise<number[]> => {
    const { data: raw, info } = await sharp(data).raw().toBuffer({ resolveWithObject: true })
    const at = (y * info.width + x) * info.channels
    return [raw[at]!, raw[at + 1]!, raw[at + 2]!]
  }

  const flat = async (shade: number) => {
    const bytes = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: shade, g: shade, b: shade } } }).jpeg({ quality: 100 }).toBuffer()
    return { jpeg: bytes, width: 64, height: 64 }
  }

  // ppm 10 -> a 14 px pitch: the pixel (7, 7) is the middle of a dot, where no paper is let in
  const options = { blue, paper, pixelsPerMm: 10, disc: null, quality: 100 } as const

  it('maps white near the paper (never bare) and black to the solid blue', async () => {
    const white = await duotone(await flat(255), options)
    const black = await duotone(await flat(0), options)
    const [wr, wg, wb] = await pixel(white.jpeg, 7, 7)
    const [br, bg, bb] = await pixel(black.jpeg, 7, 7)
    const [pr, pg, pb] = channels(paper)
    const [ur, ug, ub] = channels(blue)
    // 92 percent of the way to the paper; black is the blue itself, as in the mock-up
    expect(Math.abs(wr! - (ur! + (pr! - ur!) * 0.92))).toBeLessThan(4)
    expect(Math.abs(wg! - (ug! + (pg! - ug!) * 0.92))).toBeLessThan(4)
    expect(Math.abs(wb! - (ub! + (pb! - ub!) * 0.92))).toBeLessThan(4)
    expect(Math.abs(br! - (ur! + (pr! - ur!) * 0))).toBeLessThan(4)
    expect(Math.abs(bg! - (ug! + (pg! - ug!) * 0))).toBeLessThan(4)
    expect(Math.abs(bb! - (ub! + (pb! - ub!) * 0))).toBeLessThan(4)
    expect([wr, wg, wb]).not.toEqual([pr, pg, pb])
  })

  it('takes a dark photograph for a night one and lifts its shadows', async () => {
    const dark = await duotone(await flat(50), options)
    const bright = await duotone(await flat(200), options)
    expect(dark.night).toBe(true)
    expect(bright.night).toBe(false)
    // a grey of 50 at the day curve (gamma 0.95) is level 0.92 * (50/255) ^ 0.95; at the night's (0.65) it is lighter
    const [r] = await pixel(dark.jpeg, 7, 7)
    const [br] = channels(blue)
    const [pr] = channels(paper)
    const level = (r! - br!) / (pr! - br!)
    expect(level).toBeCloseTo(0.92 * (50 / 255) ** 0.65, 1)
    expect(level).toBeGreaterThan(0.92 * (50 / 255) ** 0.95 + 0.04)
  })

  it('lets a little paper into the lattice between two dots, as a halftone screen does', async () => {
    const photo = await duotone(await flat(120), options)
    const inDot = await pixel(photo.jpeg, 7, 7)
    const between = await pixel(photo.jpeg, 0, 0)
    expect(between[0]!).toBeGreaterThan(inDot[0]!)
  })

  it('multiplies the ink of a disc into the pixels it covers and leaves the others alone', async () => {
    const plain = await duotone(await flat(255), options)
    const disced = await duotone(await flat(255), { ...options, disc: { cx: 32, cy: 32, r: 10, color: '#f2548b' } })
    const outside = await pixel(disced.jpeg, 7, 7)
    expect(outside).toEqual(await pixel(plain.jpeg, 7, 7))
    const inside = await pixel(disced.jpeg, 31, 31)
    const under = await pixel(plain.jpeg, 31, 31)
    expect(inside[0]!).toBeLessThan(under[0]!)
    expect(inside[1]!).toBeLessThan(under[1]!)
    // red multiplied by 0xf2 / 255 of itself: about 95 percent
    expect(Math.abs(inside[0]! - (under[0]! * 0xf2) / 255)).toBeLessThan(6)
  })
})

describe('the paper grain', () => {
  it('is the same square every time, opaque and in the colour of the paper', async () => {
    const first = await grainTexture()
    const second = await grainTexture()
    expect(second.equals(first)).toBe(true)
    const meta = await sharp(first).metadata()
    expect(meta.hasAlpha).toBe(false)
    const stats = await sharp(first).stats()
    const [r, g, b] = stats.channels.map((c) => c.mean)
    expect(r!).toBeGreaterThan(0xef - 12)
    expect(r!).toBeLessThan(0xef)
    expect(g!).toBeGreaterThan(0xee - 12)
    expect(b!).toBeGreaterThan(0xe8 - 12)
  })
})

describe('numeralBelow, the rank behind a lone photograph', () => {
  it('hides no more of the figure than the share allowed, and ends above the limit', () => {
    for (const bottom of [300, 380, 420]) {
      const at = numeralBelow(bottom, 510)
      if (at === null) continue
      expect(at.top + at.height).toBeLessThanOrEqual(510 + 1e-9)
      expect((bottom - at.top) / at.height, 'share of the figure under the photograph').toBeLessThanOrEqual(NUMERAL_HIDDEN + 1e-9)
    }
  })

  it('draws the figure full size when there is room and gives it up when there is none', () => {
    expect(numeralBelow(100, 510)?.size).toBe(250)
    expect(numeralBelow(480, 510)).toBeNull()
  })
})

describe('a caption still too long under a lone portrait', () => {
  it('stands the first name under the caption as it was set, never over its last line', async () => {
    const input = await setupOf()
    const page = input.plan.pages.find((p) => p.slots.length > 0)!
    const caption = 'Toute la tablée debout pour chanter avec les mariés '.repeat(6).trim()
    const drawn = await drawOne(
      input,
      'long',
      (ctx) =>
        drawDuotonePhoto(ctx, page.slots[0]!.photoId, { x: 60, y: 50, w: 330, h: 420 }, 'single', true, false, {
          caption,
          author: 'Hugo',
          mission: null,
          hearts: 0,
        }),
      { page },
    )
    const written = drawn.trace.find((t) => t.text === caption)!
    const name = drawn.trace.find((t) => t.text === 'Hugo')!

    expect(written.overflowed).toBe(true)
    expect(name.y).toBeGreaterThanOrEqual(written.y + written.h)
    expect(name.y + name.h).toBeLessThanOrEqual(470.5)
  })
})
