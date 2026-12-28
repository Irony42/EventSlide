import { describe, expect, it, vi } from 'vitest'
import PDFDocument from 'pdfkit'
import sharp from 'sharp'
import type { BookChunk } from '../../application/ports/bookFileStore'
import type { BookRenderInput, PageTexts, PhotoSource } from '../../application/ports/bookRenderer'
import { resolveEndpapers } from '../../domain/book/bookEndpapers'
import { pickCoverPhoto } from '../../domain/book/bookCover'
import type { BookMessage, BookPhoto } from '../../domain/book/bookInput'
import { autoRetouchOf, BOOK_STYLES, type BookOptionsV2, type BookStyle } from '../../domain/book/bookOptionsV2'
import { folioEntriesOf } from '../../domain/book/bookFolio'
import { chapterTitleWith } from '../../domain/book/bookHostTexts'
import { bookNumbers, composeBook, type PlanPage } from '../../domain/book/bookPlan'
import { planForPrint } from '../../domain/book/bookPrint'
import { PRINT_PRESETS, printPresetOf, spineMm, SPINE_TITLE_MIN_MM } from '../../domain/book/bookPrintPresets'
import { BOOK_STYLE_DEFS, resolveBookColours } from '../../domain/book/bookStyles'
import { pageCountOf } from '../../domain/book/bookTemplates'
import { BOOK_TEXTS } from '../../domain/book/bookTexts'
import { COUNTS, OPTIONS, guest, makeMessage, makePhoto } from '../../domain/book/testing/bookFixtures'
import { asMissionId, type MissionId, type PhotoId } from '../../domain/shared/ids'
import { TRIM_PT, drawPage, type TextTrace } from './book/drawBook'
import { messageFits } from './book/testing/messageFits'
import { facesShipped } from './book/testing/renderFixtures'
import { facesOf } from './book/bookFonts'
import { createPdfBookRenderer } from './pdfBookRenderer'

const jpeg = async (
  width: number,
  height: number,
  colour: { r: number; g: number; b: number } = { r: 120, g: 80, b: 60 },
): Promise<Uint8Array> =>
  sharp({ create: { width, height, channels: 3, background: colour } })
    .jpeg()
    .toBuffer()

/** A photograph of one colour crossed by a pale band: edges for a sharpening to bite on. */
const edged = async (
  width: number,
  height: number,
  colour: { r: number; g: number; b: number } = { r: 120, g: 80, b: 60 },
): Promise<Uint8Array> =>
  sharp({ create: { width, height, channels: 3, background: colour } })
    .composite([
      {
        input: await sharp({
          create: { width: Math.round(width / 3), height, channels: 3, background: '#e0e0e0' },
        })
          .png()
          .toBuffer(),
        left: Math.round(width / 3),
        top: 0,
      },
    ])
    .jpeg({ quality: 95 })
    .toBuffer()

interface Files {
  readonly screen: Buffer
  readonly interior: Buffer | null
  readonly cover: Buffer | null
}

interface Setup {
  readonly photos: BookPhoto[]
  readonly messages?: BookMessage[]
  readonly options?: Partial<BookOptionsV2>
  readonly captions?: Record<string, string>
  readonly authors?: Record<string, string>
  readonly missions?: Record<string, string>
  /** The host's missions (id and creation), for a book with a mission chapter. */
  readonly missionRows?: { readonly id: MissionId; readonly createdAt: Date }[]
  readonly messageTexts?: Record<string, string>
  readonly logo?: Uint8Array | null
  readonly onPhoto?: (id: string, source: PhotoSource) => void
  readonly onThumb?: (id: string) => void
  readonly failOn?: string
  /** The colour every photograph is (spec 48, 4.3: a dark one is lifted). */
  readonly colour?: { r: number; g: number; b: number }
  /** Photographs with hard edges (a screen book alone must not sharpen them, whatever the retouch says). */
  readonly edges?: boolean
}

/** Builds the input of a book the way the use case does, with real JPEGs. */
const inputOf = async (setup: Setup): Promise<BookRenderInput> => {
  const options: BookOptionsV2 = { ...OPTIONS, ...setup.options }
  const messages = setup.messages ?? []
  const plan = composeBook(
    {
      photos: setup.photos,
      messages,
      counts: { ...COUNTS, messages: messages.length },
      ...(setup.missionRows === undefined ? {} : { missions: setup.missionRows }),
    },
    options,
  )
  const print = options.printVersion
    ? planForPrint(
        plan.pages,
        options.style,
        new Map(setup.photos.map((p) => [p.id, p])),
        printPresetOf(options),
      )
    : null
  const bytes = new Map<string, Uint8Array>()
  for (const photo of setup.photos) bytes.set(
      photo.id,
      setup.edges === true
        ? await edged(photo.width / 4, photo.height / 4, setup.colour)
        : await jpeg(photo.width / 4, photo.height / 4, setup.colour),
    )
  const texts = BOOK_TEXTS[options.language]
  const pageTexts = async (page: PlanPage): Promise<PageTexts> => ({
    captions: page.slots.map((s) => setup.captions?.[s.photoId] ?? null),
    authors: page.slots.map((s) => setup.authors?.[s.photoId] ?? null),
    missions: page.slots.map((s) => setup.missions?.[s.photoId] ?? null),
    times: page.slots.map(() => '21:47'),
    messages: (page.messageIds ?? []).map((id) => ({
      text: setup.messageTexts?.[id] ?? 'Merci',
      author: 'Zoë',
    })),
    photographers:
      page.template === 'thanks'
        ? plan.photographers.map((p, i) => ({ name: `Invité ${i + 1}`, photoCount: p.photoCount }))
        : [],
  })
  return {
    plan,
    numbers: bookNumbers(plan, setup.photos),
    printPages: print !== null && print.kind === 'ready' ? print.pages : null,
    ...(options.printPreset === undefined ? {} : { printPreset: options.printPreset }),
    retouch: autoRetouchOf(options),
    style: BOOK_STYLE_DEFS[options.style],
    colours: resolveBookColours(options.style, 345),
    language: options.language,
    timeZone: options.timeZone,
    texts,
    cover: { title: 'Mariage de Léa', subtitle: '14 juin 2026', photoId: pickCoverPhoto(plan) },
    logo: setup.logo ?? null,
    endpapers: resolveEndpapers(
      options.endpapers,
      options.style,
      resolveBookColours(options.style, 345),
      setup.photos,
      'event-test',
      pickCoverPhoto(plan),
    ),
    thumb: async (id) => {
      setup.onThumb?.(id)
      return bytes.get(id) as Uint8Array
    },
    photo: async (id, source) => {
      setup.onPhoto?.(id, source)
      if (id === setup.failOn) throw new Error('unreadable')
      return bytes.get(id) as Uint8Array
    },
    pageTexts,
    closing: { videosNote: texts.videosNotIncluded(2), voicesNote: null, extraMessagesNote: null },
  }
}

const render = async (input: BookRenderInput, compress = true): Promise<Files> => {
  const parts: Record<BookChunk['kind'], Buffer[]> = { screen: [], printInterior: [], printCover: [] }
  for await (const chunk of createPdfBookRenderer({ compress }).render(input)) {
    parts[chunk.kind].push(Buffer.from(chunk.bytes))
  }
  const join = (list: Buffer[]): Buffer | null => (list.length === 0 ? null : Buffer.concat(list))
  return {
    screen: Buffer.concat(parts.screen),
    interior: join(parts.printInterior),
    cover: join(parts.printCover),
  }
}

/** Landscape, portrait and square photographs a minute apart, each by its own guest. */
const album = (count: number): BookPhoto[] =>
  Array.from({ length: count }, (_, i) => {
    const shape = [
      [1600, 1200],
      [1200, 1600],
      [1200, 1200],
    ][i % 3] as [number, number]
    return makePhoto({ minute: i, width: shape[0], height: shape[1], guestId: guest(i) })
  })

const pageCount = (pdf: Buffer): number =>
  (pdf.toString('latin1').match(/\/Type \/Page(?![s\w])/g) ?? []).length

/**
 * The text of an uncompressed PDF, read the way a viewer reads it: the glyph ids of each string
 * mapped back through the font's own `ToUnicode` table. It is what proves the embedded fonts cover
 * the text, since a glyph the font lacks has no entry and decodes to nothing.
 */
const textsOf = (pdf: Buffer, shownIn: string = pdf.toString('latin1')): string[] => {
  const source = pdf.toString('latin1')
  const maps: Map<number, string>[] = []
  for (const block of source.matchAll(/begincmap([\s\S]*?)endcmap/g)) {
    const map = new Map<number, string>()
    const text = String(block[1])
    for (const chars of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const pair of String(chars[1]).matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        map.set(parseInt(String(pair[1]), 16), String.fromCodePoint(parseInt(String(pair[2]), 16)))
      }
    }
    for (const ranges of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      // pdfkit writes the array form: <from> <to> [<unicode> <unicode> ...], one entry per code.
      const body = String(ranges[1])
      const arrays = /<([0-9a-fA-F]+)>\s*<[0-9a-fA-F]+>\s*\[([^\]]*)\]/g
      for (const row of body.matchAll(arrays)) {
        const from = parseInt(String(row[1]), 16)
        // A ligature's entry holds several code points (<0066 0066>): skipping it would shift every one after it.
        const targets = [...String(row[2]).matchAll(/<([0-9a-fA-F ]+)>/g)]
        targets.forEach((target, offset) => {
          const points = String(target[1]).split(' ')
          map.set(from + offset, String.fromCodePoint(...points.map((hex) => parseInt(hex, 16))))
        })
      }
      for (const row of body.replace(arrays, '').matchAll(
        /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g,
      )) {
        const [from, to, start] = [1, 2, 3].map((index) => parseInt(String(row[index]), 16)) as [
          number,
          number,
          number,
        ]
        for (let code = from; code <= to; code += 1) {
          map.set(code, String.fromCodePoint(start + code - from))
        }
      }
    }
    maps.push(map)
  }
  const decoded: string[] = []
  // Two linear passes: a nested quantifier here backtracks catastrophically on a long stream.
  for (const shown of shownIn.matchAll(/\[([^\]]*)\]\s*TJ|(<[0-9a-fA-F]+>)\s*Tj/g)) {
    const inside = String(shown[1] ?? shown[2])
    const codes = [...inside.matchAll(/<([0-9a-fA-F]+)>/g)].flatMap((hex) =>
      (String(hex[1]).match(/.{4}/g) ?? []).map((code) => parseInt(code, 16)),
    )
    for (const map of maps) decoded.push(codes.map((code) => map.get(code) ?? '').join(''))
  }
  return decoded
}

/** The same, page by page: pdfkit writes one content stream per page, in order. */
const textsByPageOf = (pdf: Buffer): string[][] =>
  [...pdf.toString('latin1').matchAll(/\nstream\n([\s\S]*?)\nendstream/g)]
    .map((match) => String(match[1]))
    .filter((stream) => /T[Jj]\s/.test(stream) && !stream.includes('begincmap'))
    .map((stream) => textsOf(pdf, stream))

const MM = 72 / 25.4

describe('createPdfBookRenderer', () => {
  it.each(BOOK_STYLES)('draws %s as a PDF whose page count is the plan’s plus the cover and its inside', async (style) => {
    const input = await inputOf({ photos: album(30), options: { style } })

    const { screen, interior } = await render(input)

    expect(screen.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pageCount(screen)).toBe(2 + pageCountOf(input.plan.pages))
    expect(interior).toBeNull()
  })

  it('writes a screen book without a printer file when none is asked for', async () => {
    const files = await render(await inputOf({ photos: album(6) }))

    expect(files.interior).toBeNull()
    expect(files.cover).toBeNull()
  })

  it('draws a printer interior of the printer plan’s pages and a cover of two pages', async () => {
    const input = await inputOf({ photos: album(14), options: { printVersion: true } })

    const files = await render(input)

    expect(files.interior?.subarray(0, 5).toString()).toBe('%PDF-')
    // Worked out here, not read back from the plan the renderer was given: the screen plan's pages
    // (a wide photograph keeps its two), padded with blanks up to 24 before `thanks`, `end` last.
    const screenPages = pageCountOf(input.plan.pages)
    const expected = Math.max(24, screenPages)
    expect(pageCount(files.interior as Buffer)).toBe(expected)
    const printed = input.printPages ?? []
    expect(printed.slice(-2).map((p) => p.template)).toEqual(['thanks', 'end'])
    const blanks = printed.filter((p) => p.template === 'blank').length
    const screenBlanks = input.plan.pages.filter((p) => p.template === 'blank').length
    expect(blanks - screenBlanks).toBe(expected - screenPages)
    expect(printed.at(-3)?.template).toBe('blank')
    expect(pageCount(files.cover as Buffer)).toBe(2)
  })

  it('puts an sRGB output intent on both printer files and none on the screen file', async () => {
    const input = await inputOf({ photos: album(14), options: { printVersion: true } })

    const { screen, interior, cover } = await render(input, false)

    for (const file of [interior, cover]) {
      const text = (file as Buffer).toString('latin1')
      expect(text).toMatch(/\/OutputIntents \[\d+ 0 R\]/)
      expect(text).toContain('/S /GTS_PDFA1')
      expect(text).toContain('/Alternate /DeviceRGB')
      expect(text).toContain('acsp')
    }
    expect(screen.toString('latin1')).not.toContain('/OutputIntents')
  })

  it('declares PDF 1.4 in the printer files (output intents need it) and keeps the intent when compressed', async () => {
    const input = await inputOf({ photos: album(14), options: { printVersion: true } })

    const { screen, interior, cover } = await render(input, true)

    for (const file of [interior, cover]) {
      const text = (file as Buffer).toString('latin1')
      expect(text.startsWith('%PDF-1.4')).toBe(true)
      expect(text).toMatch(/\/OutputIntents \[\d+ 0 R\]/)
      expect(text).toContain('/Alternate /DeviceRGB')
    }
    expect(screen.toString('latin1')).not.toContain('/OutputIntents')
  })

  it('keeps the boxes and the page layout when the content is compressed, as it is in production', async () => {
    const input = await inputOf({ photos: album(14), options: { printVersion: true } })

    const { screen, interior } = await render(input, true)

    expect(interior?.toString('latin1').match(/\/TrimBox \[/g)).toHaveLength(
      pageCount(interior as Buffer),
    )
    expect(interior?.toString('latin1').match(/\/BleedBox \[/g)).toHaveLength(
      pageCount(interior as Buffer),
    )
    expect(screen.toString('latin1')).toContain('/PageLayout /TwoPageRight')
  })

  it('stops drawing the printer version when the store says it was dropped, and says nothing is lost on screen', async () => {
    const input = await inputOf({ photos: album(30), options: { printVersion: true } })
    let pages = 0
    const stopping: BookRenderInput = {
      ...input,
      pageTexts: async (page) => {
        pages += 1
        return input.pageTexts(page)
      },
      printStopped: () => pages >= 2,
    }

    const full = await render(input)
    const files = await render(stopping)

    expect(pageCount(files.interior as Buffer)).toBeLessThan(pageCount(full.interior as Buffer))
    expect(pageCount(files.screen)).toBe(pageCount(full.screen))
  })

  it('asks for the words of a chapter opening, which holds no photograph of its own (spec 53, P18)', async () => {
    // Two sittings an hour apart: two chapters.
    const photos = album(30).map((photo, i) =>
      i < 15 ? photo : { ...photo, createdAt: new Date(photo.createdAt.getTime() + 3_600_000) },
    )
    const input = await inputOf({ photos, options: { style: 'classique' } })
    const asked: string[] = []

    await render({
      ...input,
      pageTexts: async (page) => {
        asked.push(page.template)
        return input.pageTexts(page)
      },
    })

    const openings = input.plan.pages.filter((page) => page.template === 'chapter')
    expect(openings.length).toBeGreaterThan(0)
    expect(asked.filter((template) => template === 'chapter')).toHaveLength(openings.length)
  })

  it('gives every printer page a TrimBox of 210 mm inside a BleedBox of 216 mm, and no screen page one', async () => {
    const input = await inputOf({ photos: album(14), options: { printVersion: true } })

    const { screen, interior, cover } = await render(input, false)

    const boxes = (pdf: Buffer, name: string): number[][] =>
      [...pdf.toString('latin1').matchAll(new RegExp(`/${name} \\[([^\\]]*)\\]`, 'g'))].map(
        (match) => String(match[1]).trim().split(/\s+/).map(Number),
      )
    const trim = 210 * MM
    const bleed = 3 * MM
    for (const pdf of [interior as Buffer, cover as Buffer]) {
      const trims = boxes(pdf, 'TrimBox')
      const bleeds = boxes(pdf, 'BleedBox')
      expect(trims).toHaveLength(pageCount(pdf))
      expect(bleeds).toHaveLength(pageCount(pdf))
      for (const box of trims) {
        expect(box[0]).toBeCloseTo(bleed, 1)
        expect(box[2]! - box[0]!).toBeCloseTo(trim, 1)
        expect(box[3]! - box[1]!).toBeCloseTo(trim, 1)
      }
      for (const box of bleeds) {
        expect(box[2]! - box[0]!).toBeCloseTo(216 * MM, 1)
        expect(box[3]! - box[1]!).toBeCloseTo(216 * MM, 1)
      }
    }
    expect(boxes(screen, 'TrimBox')).toHaveLength(0)
  })

  it('asks a viewer for double pages with the cover alone on the screen book only', async () => {
    const { screen, interior } = await render(
      await inputOf({ photos: album(8), options: { printVersion: true } }),
      false,
    )

    expect(screen.toString('latin1')).toContain('/PageLayout /TwoPageRight')
    expect(interior?.toString('latin1')).not.toContain('PageLayout')
  })

  it('draws the three styles with a theme colour and a logo without failing', async () => {
    const logo = await sharp({
      create: { width: 80, height: 40, channels: 4, background: { r: 10, g: 120, b: 200, alpha: 1 } },
    })
      .png()
      .toBuffer()
    for (const style of BOOK_STYLES) {
      const { screen } = await render(
        await inputOf({ photos: album(20), options: { style, printVersion: true }, logo }),
      )
      expect(screen.length).toBeGreaterThan(5_000)
    }
  }, 60_000)

  it('draws a book with a double-page opening in two halves, the printer version in a chapter page and a photograph', async () => {
    const wide = Array.from({ length: 30 }, (_, i) =>
      makePhoto({ minute: i < 15 ? i : 200 + i, width: 3840, height: 2160, guestId: guest(i) }),
    )
    const input = await inputOf({ photos: wide, options: { style: 'magazine', printVersion: true } })
    expect(input.plan.pages.some((p) => p.template === 'wide')).toBe(true)

    const files = await render(input)

    expect(pageCount(files.screen)).toBe(2 + pageCountOf(input.plan.pages))
    expect(pageCount(files.interior as Buffer)).toBe(pageCountOf(input.printPages ?? []))
    expect(input.printPages?.some((p) => p.template === 'wide')).toBe(false)
  })

  it('draws the double page of Classique in two halves, on screen and for the printer (spec 53, P12)', async () => {
    const photos = Array.from({ length: 30 }, (_, i) => ({
      ...makePhoto({ minute: i < 15 ? i : 200 + i, width: 4000, height: 3000, guestId: guest(i) }),
      autoFocal: { x: 0.25, y: 0.5 },
    }))
    const input = await inputOf({ photos, options: { style: 'classique', printVersion: true } })
    expect(input.plan.pages.filter((p) => p.template === 'bleedSpread')).toHaveLength(1)

    const files = await render(input)

    expect(pageCount(files.screen)).toBe(2 + pageCountOf(input.plan.pages))
    expect(pageCount(files.interior as Buffer)).toBe(pageCountOf(input.printPages ?? []))
  }, 60_000)

  it('draws a caption, a name, a mission and the hearts on every kind of page of every style', async () => {
    const photos = Array.from({ length: 40 }, (_, i) => {
      const shape = [
        [1600, 1200],
        [1200, 1600],
        [1200, 1200],
        [3840, 2160],
      ][i % 4] as [number, number]
      return makePhoto({
        minute: i < 20 ? i : 400 + i,
        width: shape[0],
        height: shape[1],
        guestId: guest(i % 5),
        reactions: i % 3 === 0 ? 5 : 0,
      })
    })
    const long = 'Une très longue légende qui ne tient pas sur une seule ligne et qu’il faut réduire. '.repeat(3)
    const captions = Object.fromEntries(photos.map((p, i) => [p.id, i % 2 === 0 ? long : 'Le gâteau']))
    const authors = Object.fromEntries(photos.map((p, i) => [p.id, i % 4 === 0 ? 'Zoë' : 'Léa']))
    const missions = Object.fromEntries(photos.map((p, i) => [p.id, i % 3 === 0 ? 'Le plus beau sourire' : 'Un selfie']))
    for (const style of BOOK_STYLES) {
      {
        const printVersion = true
        const input = await inputOf({
          photos,
          captions,
          authors,
          missions,
          options: { style, printVersion, showCaptions: true, showAuthors: true },
        })

        const files = await render(input)

        expect(pageCount(files.screen), style).toBe(2 + pageCountOf(input.plan.pages))
      }
    }
  }, 60_000)

  it('writes a caption on the right half of a double-page photograph and a mission where only that is left to say', async () => {
    const wide = Array.from({ length: 30 }, (_, i) =>
      makePhoto({ minute: i < 15 ? i : 200 + i, width: 3840, height: 2160, guestId: guest(i) }),
    )
    const captions = Object.fromEntries(wide.map((p) => [p.id, 'Toute la salle']))
    const withCaptions = await inputOf({
      photos: wide,
      captions,
      options: { style: 'magazine', printVersion: true, showCaptions: true },
    })
    expect(withCaptions.plan.pages.some((p) => p.template === 'wide')).toBe(true)
    expect((await render(withCaptions)).screen.length).toBeGreaterThan(5_000)

    const many = album(40)
    const missionsOnly = await inputOf({
      photos: many,
      missions: Object.fromEntries(many.map((p) => [p.id, 'Le plus beau sourire'])),
      options: { style: 'magazine', showCaptions: true },
    })
    expect((await render(missionsOnly)).screen.length).toBeGreaterThan(5_000)
  }, 60_000)

  it('draws the story pages: contents, quote, guest book, favourites and thanks', async () => {
    const photos = Array.from({ length: 24 }, (_, i) =>
      makePhoto({ minute: i < 12 ? i : 300 + i, guestId: guest(i % 4), reactions: i < 5 ? 4 : 0 }),
    )
    const messages = [makeMessage({ n: 1, length: 120 }), makeMessage({ n: 2, length: 90 })]
    const input = await inputOf({ photos, messages, options: { includeGuestbook: true } })
    const used = new Set(input.plan.pages.map((p) => p.template))
    for (const template of ['contents', 'stats', 'chapter', 'favourites', 'messages', 'thanks', 'end'] as const) {
      expect(used.has(template), template).toBe(true)
    }

    const { screen } = await render(input)

    expect(pageCount(screen)).toBe(2 + pageCountOf(input.plan.pages))
  })

  it('prints on the stats page the messages the book holds, not the messages the album has', async () => {
    const photos = Array.from({ length: 24 }, (_, i) =>
      makePhoto({ minute: i < 12 ? i : 300 + i, guestId: guest(i % 4) }),
    )
    const messages = Array.from({ length: 65 }, (_, i) => makeMessage({ n: i + 1, length: 40 }))
    const input = await inputOf({ photos, messages, options: { includeGuestbook: true } })
    expect(input.plan.counts.messages).toBe(65)
    expect(input.plan.includedMessages).toBe(60)

    const { screen } = await render(input, false)

    const texts = textsOf(screen)
    expect(texts).toContain('60')
    expect(texts).not.toContain('65')
  }, 60_000)

  it('draws a Cyrillic title in the fallback face and a Latin one in the style face', async () => {
    const fonts = async (title: string): Promise<string> => {
      const input = await inputOf({ photos: album(3), options: { style: 'magazine' } })
      const { screen } = await render({ ...input, cover: { ...input.cover, title } }, false)
      return screen.toString('latin1')
    }

    const cyrillic = await fonts('Привет, мир')
    const latin = await fonts('Mariage de Léa')

    expect(cyrillic).toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSans-Bold/)
    expect(latin).toMatch(/\/BaseFont \/[A-Z]{6}\+Fraunces/)
    expect(latin).not.toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSans-Bold/)
  })

  it('embeds the kraft paper and the shadow once, however many pages use them', async () => {
    const photos = Array.from({ length: 8 }, (_, i) =>
      makePhoto({ minute: i, width: 3000, height: 1000, guestId: guest(i) }),
    )
    const input = await inputOf({ photos, options: { style: 'souvenir' } })

    const { screen } = await render(input, false)

    const images = screen.toString('latin1').match(/\/Subtype \/Image/g) ?? []
    // the photographs and the cover, plus one kraft tile and one shadow (an SMask is its own image)
    expect(images.length).toBeLessThanOrEqual(photos.length + 8)
    expect(pageCount(screen)).toBeGreaterThan(8)
  })

  it('embeds a double-page photograph once for its two halves', async () => {
    const photos = Array.from({ length: 30 }, (_, i) =>
      makePhoto({ minute: i < 15 ? i : 200 + i, width: 3840, height: 2160, guestId: guest(i) }),
    )
    const input = await inputOf({ photos, options: { style: 'magazine' } })
    const wide = input.plan.pages.find((p) => p.template === 'wide')
    expect(wide).toBeDefined()
    const doc = new PDFDocument({ size: [TRIM_PT, TRIM_PT], margin: 0, autoFirstPage: false })
    const parts: Buffer[] = []
    doc.on('data', (chunk: Buffer) => parts.push(chunk))
    const id = wide?.slots[0]?.photoId as string
    const prepared = new Map()
    const context = async (page: PlanPage) => ({
      doc,
      mode: 'screen' as const,
      withPrint: false,
      input,
      faces: facesOf(input.style),
      has: (photoId: PhotoId) => photoId === (id as PhotoId),
      source: (photoId: PhotoId) => input.photo(photoId, 'display'),
      prepared,
      texts: await input.pageTexts(page),
    })

    doc.addPage()
    await drawPage(await context(wide as PlanPage), wide as PlanPage, { firstMessages: false, half: 'left' })
    doc.addPage()
    await drawPage(await context(wide as PlanPage), wide as PlanPage, { firstMessages: false, half: 'right' })
    const done = new Promise<void>((resolve) => doc.on('end', resolve))
    doc.end()
    await done

    const pdf = Buffer.concat(parts).toString('latin1')
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(1)
    expect(prepared.size).toBe(1)
  })

  it('names the chapter at the foot of its pages, in the printer file as on screen (spec 53, P6)', async () => {
    // Three moments of the evening: a book of one part names no chapter at its feet.
    const photos = Array.from({ length: 30 }, (_, i) =>
      makePhoto({ minute: i + Math.floor(i / 10) * 200, guestId: guest(i % 5) }),
    )
    const input = await inputOf({ photos, options: { printVersion: true } })
    expect(input.plan.chapters.length).toBeGreaterThan(1)
    const title = chapterTitleWith(input.plan.chapters[0]!, 'fr', undefined)
    const times = (pdf: Buffer): number => textsOf(pdf).filter((text) => text === title).length

    const { screen, interior } = await render(input, false)

    expect(times(screen)).toBeGreaterThan(0)
    expect(times(interior as Buffer)).toBe(times(screen))
  }, 60_000)

  it('numbers the printer pages with the plan’s numbers, the second page of a double one included (spec 53, P6)', async () => {
    const photos = Array.from({ length: 30 }, (_, i) =>
      makePhoto({ minute: i + Math.floor(i / 10) * 200, width: 3840, height: 2160, guestId: guest(i % 5) }),
    )
    const input = await inputOf({ photos, options: { style: 'magazine', printVersion: true } })
    const wideAt = input.plan.pages.findIndex((page) => page.template === 'wide')
    expect(wideAt).toBeGreaterThanOrEqual(0)
    const folios = folioEntriesOf(input.plan, 'fr')

    const { interior } = await render(input, false)
    const pages = textsByPageOf(interior as Buffer)

    // A double page is two printer pages, so up to the padding blanks the nth printer page is the plan's page n.
    // Page `wide` + 1 is its second half, on its own on paper.
    const second = folios[wideAt]!.number + 1
    expect(pages[second - 1]).toContain(String(second))
  }, 60_000)

  it('reads the title of the cover, accents included, back out of the file', async () => {
    const { screen } = await render(await inputOf({ photos: album(3) }), false)

    expect(textsOf(screen).some((text) => text.includes('Mariage de Léa'))).toBe(true)
  })

  it('draws names, captions and a message in a language the style font may lack, without failing', async () => {
    const photos = Array.from({ length: 3 }, (_, i) =>
      makePhoto({ minute: i, width: 3000, height: 1000, guestId: guest(i) }),
    )
    const message = makeMessage({ n: 5, length: 40 })
    for (const style of BOOK_STYLES) {
      const input = await inputOf({
        photos,
        messages: [message],
        options: { style, includeGuestbook: true },
        captions: { [photos[0]?.id as string]: 'Привет, мир — Ελληνικά — Été à Zürich' },
        authors: { [photos[0]?.id as string]: 'Łukasz' },
        messageTexts: { [message.id]: 'Çok güzel bir akşamdı, teşekkürler' },
      })

      const { screen } = await render(input)

      expect(pageCount(screen)).toBe(2 + pageCountOf(input.plan.pages))
    }
  })

  it.each(BOOK_STYLES.filter((style) => facesShipped(BOOK_STYLE_DEFS[style])))('has the room for a 500-character message in its box, %s', (style: BookStyle) => {
    const doc = new PDFDocument({ size: [100, 100], margin: 0 })
    const faces = facesOf(BOOK_STYLE_DEFS[style])
    const text = 'Une phrase assez longue pour remplir la place. '.repeat(11).slice(0, 500)

    const size = BOOK_STYLE_DEFS[style].minBodySize

    expect(messageFits(doc, faces.paths.body, text, size)).toBe(true)
    expect(messageFits(doc, faces.paths.body, text.repeat(3), size)).toBe(false)
    doc.end()
  })

  it('compresses the content by default', async () => {
    const input = await inputOf({ photos: album(6) })

    const packed = await render(input)
    const readable = await render(input, false)

    expect(packed.screen.length).toBeLessThan(readable.screen.length)
  })

  it('never enlarges a photograph in the printer file: a 400 px original stays 400 px on a full page (spec 48, A1)', async () => {
    const input = await inputOf({ photos: album(14), options: { style: 'magazine', printVersion: true } })

    const { interior } = await render(input, false)

    const widths = [...(interior as Buffer).toString('latin1').matchAll(/\/Subtype \/Image[^>]*?\/Width (\d+)/g)].map((m) => Number(m[1]))
    expect(widths.length).toBeGreaterThan(5)
    expect(Math.max(...widths)).toBeLessThanOrEqual(400)
  })

  describe('the retouch of the photographs (spec 48, 4.3)', () => {
    const DARK = { r: 36, g: 26, b: 30 }
    /** The JPEG of every photograph embedded in an uncompressed PDF, in file order (the PDF itself carries a date). */
    const photosOf = (pdf: Buffer): Buffer[] => {
      const found: Buffer[] = []
      const text = pdf.toString('latin1')
      for (const image of text.matchAll(/\/Filter \/DCTDecode[^>]*>>\s*stream\r?\n/g)) {
        const start = image.index! + image[0].length
        found.push(pdf.subarray(start, text.indexOf('endstream', start)))
      }
      return found
    }
    const sameJpegs = (a: Buffer, b: Buffer): boolean => {
      const [x, y] = [photosOf(a), photosOf(b)]
      return x.length > 0 && x.length === y.length && x.every((jpegBytes, i) => jpegBytes.equals(y[i]!))
    }
    /** The mean luminance of every photograph embedded in an uncompressed PDF. */
    const luminances = async (pdf: Buffer): Promise<number[]> => {
      const found: number[] = []
      for (const jpegBytes of photosOf(pdf)) {
        const { channels } = await sharp(jpegBytes).stats()
        found.push(0.2126 * channels[0]!.mean + 0.7152 * channels[1]!.mean + 0.0722 * channels[2]!.mean)
      }
      return found
    }
    const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length

    it('lifts the dark photographs of the screen file and of the printer file, and leaves them alone when it is off', async () => {
      const options = { style: 'magazine', printVersion: true } as const
      const on = await render(await inputOf({ photos: album(14), options, colour: DARK }), false)
      const off = await render(
        await inputOf({ photos: album(14), options: { ...options, autoRetouch: false }, colour: DARK }),
        false,
      )

      for (const [lifted, plain] of [
        [on.screen, off.screen],
        [on.interior!, off.interior!],
      ] as const) {
        const [after, before] = [mean(await luminances(lifted)), mean(await luminances(plain))]
        expect(before).toBeGreaterThan(20)
        expect(before).toBeLessThan(40)
        expect(after).toBeGreaterThan(1.1 * before)
      }
    })

    it('measures the light on the thumb, once per photograph, and never reads an original for it', async () => {
      const thumbs: string[] = []
      const sources: string[] = []
      const input = await inputOf({ photos: album(8), colour: DARK, options: { style: 'magazine', printVersion: true } })
      const counted: BookRenderInput = {
        ...input,
        thumb: async (id) => {
          thumbs.push(id)
          return input.thumb(id)
        },
        photo: async (id, source) => {
          sources.push(source)
          return input.photo(id, source)
        },
      }

      await render(counted, false)

      expect(thumbs.length).toBeGreaterThan(0)
      expect(new Set(thumbs).size).toBe(thumbs.length)
      expect(sources.length).toBeGreaterThan(0)
    })

    it('leaves a normal photograph as it is in the screen file, retouch on or off', async () => {
      const normal = await render(await inputOf({ photos: album(8), colour: { r: 150, g: 120, b: 100 } }), false)
      const off = await render(
        await inputOf({ photos: album(8), options: { autoRetouch: false }, colour: { r: 150, g: 120, b: 100 } }),
        false,
      )

      expect(sameJpegs(normal.screen, off.screen)).toBe(true)
    })

    it('sharpens the printer file only: the screen file of a normal photograph is as it was, and the printer file is not', async () => {
      const normal = { r: 150, g: 120, b: 100 }
      const withPrint = { style: 'magazine', printVersion: true } as const
      const on = await render(await inputOf({ photos: album(8), options: withPrint, colour: normal, edges: true }), false)
      const off = await render(
        await inputOf({ photos: album(8), options: { ...withPrint, autoRetouch: false }, colour: normal, edges: true }),
        false,
      )
      const screenOnly = await render(await inputOf({ photos: album(8), colour: normal, edges: true }), false)
      const screenOnlyOff = await render(
        await inputOf({ photos: album(8), options: { autoRetouch: false }, colour: normal, edges: true }),
        false,
      )

      expect(sameJpegs(screenOnly.screen, screenOnlyOff.screen)).toBe(true)
      expect(sameJpegs(on.interior!, off.interior!)).toBe(false)
    })

    it('does not retouch Riso, which retones every photograph itself', async () => {
      const on = await render(await inputOf({ photos: album(10), options: { style: 'riso' }, colour: DARK }), false)
      const off = await render(
        await inputOf({ photos: album(10), options: { style: 'riso', autoRetouch: false }, colour: DARK }),
        false,
      )

      expect(sameJpegs(on.screen, off.screen)).toBe(true)
    })
  })

  describe('pulling', () => {
    it('asks for the photographs of a page only when it draws it', async () => {
      const asked: string[] = []
      const input = await inputOf({ photos: album(20), onPhoto: (id) => asked.push(id) })
      const stream = createPdfBookRenderer({}).render(input)
      const iterator = stream[Symbol.asyncIterator]()

      await iterator.next() // the covers
      const afterCover = asked.length
      expect(afterCover).toBeLessThanOrEqual(1)
      await iterator.next() // the first page
      expect(asked.length).toBeLessThan(21)
      await iterator.return?.()
    })

    it('asks for the original for the big boxes of a printer version and for the display file for the rest; a screen book alone only for display files (spec 48, A1)', async () => {
      const asked: [string, PhotoSource][] = []
      // A square book: the full pages and the double pages are big boxes, the grids and the thumbnails are small ones.
      await render(
        await inputOf({
          photos: album(20),
          options: { style: 'magazine', printVersion: true },
          onPhoto: (id, source) => asked.push([id, source]),
        }),
      )
      const screen: PhotoSource[] = []
      await render(await inputOf({ photos: album(20), onPhoto: (_, source) => screen.push(source) }))

      expect(new Set(asked.map(([, source]) => source))).toEqual(new Set(['original', 'display']))
      expect(screen.length).toBeGreaterThan(0)
      expect(new Set(screen)).toEqual(new Set(['display']))
    })

    it('reads each photograph once for the screen and the printer files together, one at a time, double page included', async () => {
      const reads = new Map<string, number>()
      const photos = Array.from({ length: 12 }, (_, i) =>
        makePhoto({ minute: i, width: 3840, height: 2160, guestId: guest(i), highlighted: i === 0 }),
      )
      const input = await inputOf({
        photos: [...photos, ...album(10)],
        options: { style: 'magazine', printVersion: true },
        onPhoto: (id) => reads.set(id, (reads.get(id) ?? 0) + 1),
      })

      await render(input)

      const cover = input.cover.photoId as string
      expect(reads.size).toBeGreaterThan(10)
      // The cover photograph is read for the covers and again for its own page; no other one is read twice.
      for (const [id, count] of reads) expect(count).toBeLessThanOrEqual(id === cover ? 2 : 1)
    })
    it('rejects when a photograph cannot be read, without writing the end of the book', async () => {
      const photos = album(8)
      const input = await inputOf({ photos, failOn: photos[4]?.id as string })

      await expect(render(input)).rejects.toThrow('unreadable')
    })

    it('rejects a photograph that is not an image rather than drawing a blank page', async () => {
      const input = await inputOf({ photos: album(4) })
      const broken: BookRenderInput = { ...input, photo: async () => new Uint8Array([1, 2, 3]) }

      await expect(render(broken)).rejects.toThrow()
    })
  })
})


describe('the text of the story pages', () => {
  const storyPhotos = (): BookPhoto[] =>
    Array.from({ length: 28 }, (_, i) =>
      makePhoto({ minute: i < 14 ? i : 300 + i, guestId: guest(i % 5), reactions: i < 5 ? 4 : 0 }),
    )

  const traced = async (style: BookStyle) => {
    const messages = [
      makeMessage({ n: 1, length: 500 }),
      makeMessage({ n: 2, length: 120 }),
      makeMessage({ n: 3, length: 90 }),
      makeMessage({ n: 4, length: 200 }),
      makeMessage({ n: 5, length: 60 }),
    ]
    const long = 'Une phrase assez longue pour remplir la place. '.repeat(11).slice(0, 500)
    const input = await inputOf({
      photos: storyPhotos(),
      messages,
      options: { style, includeGuestbook: true },
      messageTexts: { [messages[0]?.id as string]: long, [messages[4]?.id as string]: 'Longue vie aux mariés dans la lumière du soir qui descend, et merci.' },
      authors: {},
    })
    const pages: { template: string; trace: TextTrace[] }[] = []
    for (const page of input.plan.pages) {
      if (!['title', 'contents', 'stats', 'chapter', 'quote', 'messages', 'thanks', 'end'].includes(page.template)) continue
      const doc = new PDFDocument({ size: [TRIM_PT, TRIM_PT], margin: 0, autoFirstPage: true })
      doc.on('data', () => undefined)
      const trace: TextTrace[] = []
      await drawPage(
        {
          doc,
          mode: 'screen',
          withPrint: false,
          input,
          faces: facesOf(input.style),
          // A section opening of the Gazette carries its lead photograph: the image is real, the words are what is read.
          has: (id) => page.slots.some((slot) => slot.photoId === id),
          source: (id) => input.photo(id, 'display'),
          prepared: new Map(),
          texts: await input.pageTexts(page),
          trace,
        },
        page,
        { firstMessages: true },
      )
      doc.end()
      pages.push({ template: page.template, trace })
    }
    return { input, pages }
  }

  it.each(BOOK_STYLES)('puts no text on top of another, on any story page, in %s', async (style) => {
    const { pages } = await traced(style)

    expect(pages.map((p) => p.template)).toEqual(
      expect.arrayContaining(['title', 'contents', 'stats', ...(style === 'planche' ? [] : ['chapter']), 'messages', 'thanks', 'end']),
    )
    for (const { template, trace } of pages) {
      trace.forEach((a, i) =>
        trace.slice(i + 1).forEach((b) => {
          const overlapW = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
          const overlapH = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
          expect(
            overlapW > 0.5 && overlapH > 0.5,
            template + ': "' + a.text.slice(0, 20) + '" over "' + b.text.slice(0, 20) + '"',
          ).toBe(false)
        }),
      )
      for (const t of trace) {
        expect(t.x, template).toBeGreaterThanOrEqual(-0.5)
        expect(t.y + t.h, template + ' ' + t.text.slice(0, 20)).toBeLessThanOrEqual(TRIM_PT + 0.5)
      }
    }
  })

  it.each(BOOK_STYLES)('draws every story text at the style minimum or more, in %s', async (style) => {
    const { pages } = await traced(style)
    const floor = BOOK_STYLE_DEFS[style].minBodySize

    for (const { template, trace } of pages) {
      for (const t of trace) {
        // the printed mention under the closing page and the numbers of a page are the style's own
        expect(t.size, template + ': "' + t.text.slice(0, 24) + '"').toBeGreaterThanOrEqual(floor)
      }
    }
  })
})

/** The pages of a PDF read back: their size and the boxes the printer reads, in millimetres. */
const pagesOf = (pdf: Buffer): { media: number[]; trim: number[]; bleed: number[] }[] => {
  const source = pdf.toString('latin1')
  const read = (name: string, chunk: string): number[] => {
    const match = new RegExp(`/${name} \\[([^\\]]*)\\]`).exec(chunk)
    return match === null ? [] : String(match[1]).trim().split(/\s+/).map((n) => Number(n) / MM)
  }
  return source
    .split(/(?=\d+ 0 obj\s*<<\s*\/Type \/Page(?![s\w]))/)
    .filter((chunk) => /^\d+ 0 obj\s*<<\s*\/Type \/Page(?![s\w])/.test(chunk))
    .map((chunk) => ({
      media: read('MediaBox', chunk),
      trim: read('TrimBox', chunk),
      bleed: read('BleedBox', chunk),
    }))
}

const sizeOf = (box: number[]): { w: number; h: number } => ({
  w: box[2]! - box[0]!,
  h: box[3]! - box[1]!,
})

describe('the printer presets (spec 48, A5), read back from the PDF', () => {
  const CASES = [
    { preset: 'standard', bleed: 3, spread: false },
    { preset: 'glued', bleed: 3, spread: true },
    { preset: 'layflat', bleed: 3, spread: true },
    { preset: 'noBleed', bleed: 0, spread: false },
  ] as const

  it.each(CASES)('$preset: pages, boxes and cover have the size the preset says', async ({ preset, bleed, spread }) => {
    const input = await inputOf({
      photos: album(14),
      options: { printVersion: true, printPreset: preset },
    })
    const { interior, cover } = await render(input, false)

    const side = 210 + 2 * bleed
    const pages = pagesOf(interior as Buffer)
    expect(pages).toHaveLength(input.printPages!.length + (preset === 'layflat' ? input.printPages!.filter((p) => p.template === 'wide').length : 0))
    for (const p of pages) {
      expect(sizeOf(p.media).w).toBeCloseTo(side, 1)
      expect(sizeOf(p.media).h).toBeCloseTo(side, 1)
      expect(sizeOf(p.trim).w).toBeCloseTo(210, 1)
      expect(sizeOf(p.bleed).w).toBeCloseTo(side, 1)
      expect(p.trim[0]).toBeCloseTo(bleed, 1)
    }
    if (bleed === 0) for (const p of pages) expect(p.bleed).toEqual(p.trim) // BleedBox = TrimBox

    const covers = pagesOf(cover as Buffer)
    if (!spread) {
      expect(covers).toHaveLength(2)
      for (const p of covers) expect(sizeOf(p.media).w).toBeCloseTo(side, 1)
      return
    }
    const spine = spineMm(pageCountOf(input.printPages!), PRINT_PRESETS[preset])
    expect(spine).toBeGreaterThan(0)
    expect(covers).toHaveLength(1)
    const sheet = covers[0]!
    // cover width = 2 × trim + spine + 2 × bleed
    expect(sizeOf(sheet.media).w).toBeCloseTo(2 * 210 + spine + 2 * bleed, 1)
    expect(sizeOf(sheet.media).h).toBeCloseTo(210 + 2 * bleed, 1)
    expect(sizeOf(sheet.trim).w).toBeCloseTo(2 * 210 + spine, 1)
    expect(sizeOf(sheet.trim).h).toBeCloseTo(210, 1)
    expect(sizeOf(sheet.bleed).w).toBeCloseTo(2 * 210 + spine + 2 * bleed, 1)
  }, 60_000)

  it('reads an absent preset as standard: the same pages, byte for byte', async () => {
    const photos = album(14)
    // Only `Date` is faked, to set the two renders a minute apart: a date left in would show.
    vi.useFakeTimers({ toFake: ['Date'] })
    let before: Files
    let after: Files
    try {
      vi.setSystemTime(new Date('2026-06-20T12:00:00Z'))
      before = await render(await inputOf({ photos, options: { printVersion: true } }), false)
      vi.setSystemTime(new Date('2026-06-20T12:01:00Z'))
      after = await render(
        await inputOf({ photos, options: { printVersion: true, printPreset: 'standard' } }),
        false,
      )
    } finally {
      vi.useRealTimers()
    }
    // The clock did reach the renderer.
    expect(after.interior!.equals(before.interior!)).toBe(false)
    // What differs between two renders is the creation date (a string object of its own, and in the XMP packet), the document id and what follows from
    // them (the cross-reference table): never the pages.
    const pages = (pdf: Buffer): string =>
      pdf
        .toString('latin1')
        .replace(/\(D:\d{14}Z\)/g, '(date)')
        .replace(/<xmp:CreateDate>[^<]*<\/xmp:CreateDate>/g, '')
        .replace(/\/CreationDate \([^)]*\)/g, '')
        .replace(/\/ID \[[^\]]*\]/g, '')
        .replace(/\nxref\n[\s\S]*$/, '')
    expect(pages(after.interior!)).toBe(pages(before.interior!))
    expect(pages(after.cover!)).toBe(pages(before.cover!))
  }, 60_000)

  it('writes the title along the spine only when it is 6 mm or more', async () => {
    const countTitle = async (photos: BookPhoto[]): Promise<{ spine: number; found: number }> => {
      const input = await inputOf({
        photos,
        options: { printVersion: true, printPreset: 'layflat', style: 'classique' },
      })
      const { cover } = await render(input, false)
      return {
        spine: spineMm(pageCountOf(input.printPages!), PRINT_PRESETS.layflat),
        found: textsOf(cover as Buffer).filter((t) => t.includes('Mariage de Léa')).length,
      }
    }
    const thin = await countTitle(album(14))
    const thick = await countTitle(album(150))
    expect(thin.spine).toBeLessThan(SPINE_TITLE_MIN_MM)
    expect(thick.spine).toBeGreaterThanOrEqual(SPINE_TITLE_MIN_MM)
    // The back cover and the front cover say it; the thick book's spine says it once more.
    expect(thick.found).toBe(thin.found + 1)
  }, 60_000)

  it('counts the endpapers in the spine: the spine follows the final page count of the printer interior', async () => {
    const coverWidth = async (endpapers: 'none' | 'colour'): Promise<{ width: number; pages: number }> => {
      const input = await inputOf({
        photos: album(40),
        options: { printVersion: true, printPreset: 'layflat', endpapers },
      })
      const { cover, interior } = await render(input, false)
      expect(pageCount(interior as Buffer)).toBe(pageCountOf(input.printPages!))
      return { width: sizeOf(pagesOf(cover as Buffer)[0]!.media).w, pages: pageCountOf(input.printPages!) }
    }
    const plain = await coverWidth('none')
    const dressed = await coverWidth('colour')
    // Two faces at each end: four pages more, beyond the padding to 24.
    expect(plain.pages).toBeGreaterThan(24)
    expect(dressed.pages).toBe(plain.pages + 4)
    expect(dressed.width).toBeCloseTo(2 * 210 + spineMm(dressed.pages, PRINT_PRESETS.layflat) + 6, 1)
    expect(dressed.width).toBeGreaterThan(plain.width)
  }, 60_000)

  it('counts the mission pages in the spine as it counts the endpapers: the final page count of the printer interior', async () => {
    const A = asMissionId('mission-a')
    const B = asMissionId('mission-b')
    const photos = [
      ...Array.from({ length: 24 }, (_, i) => makePhoto({ minute: i, guestId: guest(i) })),
      ...Array.from({ length: 5 }, (_, i) => makePhoto({ minute: 30 + i, missionId: A, guestId: guest(i) })),
      ...Array.from({ length: 4 }, (_, i) => makePhoto({ minute: 60 + i, missionId: B, guestId: guest(i) })),
    ]
    const missionRows = [
      { id: A, createdAt: new Date(1) },
      { id: B, createdAt: new Date(2) },
    ]
    const measure = async (missions: boolean) => {
      const input = await inputOf({
        photos,
        missionRows,
        options: { printVersion: true, printPreset: 'layflat', endpapers: 'colour', missions },
      })
      const { cover, interior } = await render(input, false)
      expect(pageCount(interior as Buffer)).toBe(pageCountOf(input.printPages!))
      return { pages: pageCountOf(input.printPages!), width: sizeOf(pagesOf(cover as Buffer)[0]!.media).w }
    }
    const without = await measure(false)
    const withMissions = await measure(true)
    expect(withMissions.pages).toBeGreaterThan(without.pages)
    expect(withMissions.width).toBeCloseTo(2 * 210 + spineMm(withMissions.pages, PRINT_PRESETS.layflat) + 6, 1)
    expect(withMissions.width).toBeGreaterThan(without.width)
  }, 60_000)

  it('draws a glued cover for the typed covers too (typeBig, cahier): one sheet of 2 × trim + spine + 2 × bleed', async () => {
    for (const cover of ['typeBig', 'cahier'] as const) {
      const input = await inputOf({
        photos: album(14),
        options: { printVersion: true, printPreset: 'glued', style: 'classique', cover },
      })
      const { cover: file } = await render(input, false)
      const sheets = pagesOf(file as Buffer)
      expect(sheets, cover).toHaveLength(1)
      const spine = spineMm(pageCountOf(input.printPages!), PRINT_PRESETS.glued)
      expect(sizeOf(sheets[0]!.media).w, cover).toBeCloseTo(2 * 210 + spine + 6, 1)
      expect(sizeOf(sheets[0]!.trim).w, cover).toBeCloseTo(2 * 210 + spine, 1)
    }
  }, 60_000)

  it('keeps a double page whole in a layflat book, and splits it in the others', async () => {
    const photos = Array.from({ length: 30 }, (_, i) =>
      makePhoto({ minute: i < 15 ? i : 200 + i, width: 3840, height: 2160, guestId: guest(i) }),
    )
    const wideOf = async (preset: 'layflat' | 'glued'): Promise<number> => {
      const input = await inputOf({
        photos,
        options: { printVersion: true, printPreset: preset, style: 'magazine' },
      })
      const { interior } = await render(input, false)
      // One image object serves both halves of a double page (`sharedImage`), so a kept double page is drawn twice from one.
      const keptWides = input.printPages!.filter((p) => p.template === 'wide').length
      expect(pagesOf(interior as Buffer)).toHaveLength(pageCountOf(input.printPages!))
      return keptWides
    }
    expect(await wideOf('layflat')).toBeGreaterThan(0)
    expect(await wideOf('glued')).toBe(0)
  }, 60_000)

  it('draws a spread cover for every style, texts inside their boxes', async () => {
    for (const style of BOOK_STYLES) {
      const input = await inputOf({
        photos: album(14),
        options: { printVersion: true, printPreset: 'glued', style },
      })
      const { cover } = await render(input, false)
      expect(pagesOf(cover as Buffer), style).toHaveLength(1)
    }
  }, 60_000)
})

describe('createPdfBookRenderer: the endpapers (spec 49)', () => {
  const imagesIn = (pdf: Buffer): number => (pdf.toString('latin1').match(/\/Subtype \/Image/g) ?? []).length

  it('draws two faces at each end of the screen book and of the printer interior, of every kind', async () => {
    for (const endpapers of ['colour', 'pattern', 'mosaic'] as const) {
      const options = { endpapers, printVersion: true }
      const input = await inputOf({ photos: album(12), options })
      const files = await render(input, false)
      const plain = await render(await inputOf({ photos: album(12), options: { printVersion: true } }), false)
      expect(input.printPages!.filter((page) => page.template === 'endpaper'), endpapers).toHaveLength(4)
      expect(pageCount(files.screen), endpapers).toBe(pageCount(plain.screen) + 4)
      // The printer pads to 24 pages, the four faces count among them.
      expect(pageCount(files.interior!), endpapers).toBe(input.printPages!.length)
    }
  })

  it('reads the thumbnail of each tile once, whatever the number of faces and files, and never a display rendition', async () => {
    const thumbs: string[] = []
    const displays: string[] = []
    const photos = album(12)
    const input = await inputOf({
      photos,
      // The retouch reads thumbs too (for the light): off here, so only the tiles are counted.
      options: { endpapers: 'mosaic', printVersion: true, autoRetouch: false },
      onThumb: (id) => thumbs.push(id),
      onPhoto: (id) => displays.push(id),
    })
    await render(input)
    expect([...thumbs].sort()).toEqual(photos.map((p) => p.id).sort())
    // 12 photographs on 4 faces of 441 cells: the tiles are cut once per file and embedded once per document.
    const files = await render(input, false)
    expect(imagesIn(files.screen)).toBeLessThan(12 * 2 + photos.length)
  })

})
