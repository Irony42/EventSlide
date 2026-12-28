import { describe, expect, it } from 'vitest'
import { chapterSubtitleText } from '../../../domain/book/bookChapters'
import { EVENT_LANGUAGES } from '../../../domain/events/eventLanguage'
import { BOOK_STYLES, type BookStyle } from '../../../domain/book/bookOptionsV2'
import { BOOK_STYLE_DEFS } from '../../../domain/book/bookStyles'
import { makeMessage } from '../../../domain/book/testing/bookFixtures'
import { MM, TRIM_PT, type OrnamentTrace } from './draw/context'
import { sectionBand } from './draw/gazette'
import { album, drawAll, drawOne, facesShipped, renderInputOf, type DrawnPage } from './testing/renderFixtures'
import { onceBy } from './testing/sharedDraws'

/**
 * The bench of spec 46 (section 12): every page of a book of every style, drawn **strict**, with the
 * longest texts the product lets a person write. In strict mode a text that does not fit its box at its
 * final size makes `drawText` throw, so a book that would have been printed with an ellipsis fails here.
 */

/** The strip of the cover no text may enter (the page margin, as a share of the trim). */
const COVER_BOTTOM_MARGIN = 0.04

const words = (n: number): string => 'Une phrase assez longue pour remplir la place. '.repeat(20).slice(0, n)

const SETUP = async (style: BookStyle) => {
  const messages = [1, 2, 3, 4, 5].map((n) => makeMessage({ n, length: n === 1 ? 500 : 100 }))
  // Every style ships its faces today. A style added before its font files would be drawn in its wider Noto
  // stand-in, so the 500-character message is measured only in the faces it was sized for (that style's fonts
  // test is red meanwhile).
  const long = facesShipped(BOOK_STYLE_DEFS[style]) ? words(500) : words(100)
  return renderInputOf({
    photos: album(28, (i) => (i < 5 ? 4 : 0)),
    messages,
    options: { style, includeGuestbook: true },
    title: words(80).trim(),
    subtitle: words(80).trim(),
    author: 'Jean-Michel Okafor-Lefèvre',
    photographerName: () => 'Jean-Michel Okafor-Lefèvre',
    captions: (i) => (i % 2 === 0 ? words(60).trim() : null),
    missions: (i) => (i % 3 === 0 ? 'Le selfie le plus drôle' : null),
    messageTexts: { [messages[0]!.id]: long, [messages[4]!.id]: 'Longue vie aux mariés dans la lumière du soir qui descend, et merci.' },
  })
}

/** Each style's bench book, drawn strict once for all the tests that read it. */
const strictBook = onceBy(async (style: BookStyle) => drawAll(await SETUP(style), { strict: true }))

const inside = (text: DrawnPage['trace'][number], o: OrnamentTrace): boolean =>
  text.x >= o.x - 0.5 && text.x + text.w <= o.x + o.w + 0.5 && text.y >= o.y - 0.5 && text.y + text.h <= o.y + o.h + 0.5

const overlaps = (text: DrawnPage['trace'][number], o: OrnamentTrace): boolean =>
  Math.min(text.x + text.w, o.x + o.w) - Math.max(text.x, o.x) > 0.5 &&
  Math.min(text.y + text.h, o.y + o.h) - Math.max(text.y, o.y) > 0.5

/**
 * A text is fine when it sits wholly on one ornament (the mission sticker straddles the edge of its
 * polaroid: its text is on the sticker, which is on the frame), or touches none.
 */
const crossesAnOrnament = (text: DrawnPage['trace'][number], ornaments: readonly OrnamentTrace[]): OrnamentTrace | null => {
  if (ornaments.some((o) => inside(text, o))) return null
  return ornaments.find((o) => overlaps(text, o)) ?? null
}

describe('noir, a handwritten caption its face cannot draw', () => {
  it('draws the caption whole in the fallback, inside its box, without cutting it', async () => {
    // La Belle Aurore has no ĳ: the whole caption goes to Noto Serif, which is wider.
    const caption = ('Ĳsselmeer au petit matin, ' + words(60)).slice(0, 60).trim()
    const pages = await drawAll(
      await renderInputOf({
        photos: album(12),
        options: { style: 'noir', includeGuestbook: false },
        captions: () => caption,
      }),
      { strict: true },
    )

    const drawn = pages.flatMap((page) => page.trace).filter((t) => t.text.startsWith('Ĳsselmeer'))
    expect(drawn.length).toBeGreaterThan(0)
    expect(drawn.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
  })
})

describe('collection, an Ĳ its Barlow faces cannot draw', () => {
  it('draws the title and the caption whole in the fallback, inside their boxes, without cutting them', async () => {
    // Barlow and Barlow Condensed have the ĳ but no capital Ĳ: the whole text goes to Noto Sans, which is wider.
    const caption = ('Ĳsselmeer au petit matin, ' + words(60)).slice(0, 60).trim()
    const pages = await drawAll(
      await renderInputOf({
        photos: album(12),
        options: { style: 'collection', includeGuestbook: false },
        captions: () => caption,
        title: 'Ĳsselmeer, la grande fête de famille',
      }),
      { strict: true },
    )

    const traces = pages.flatMap((page) => page.trace)
    const drawn = traces.filter((t) => t.text.startsWith('Ĳsselmeer'))
    expect(drawn.length).toBeGreaterThan(1)
    expect(drawn.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
  })
})

describe('gazette, an Ĳ its Source Serif faces cannot draw', () => {
  it('draws the captions and a 500-character guest-book message whole in the fallback, in their boxes, without cutting them', async () => {
    // Source Serif 4 has neither ĳ nor Ĳ: the whole text goes to Noto Serif, which is wider. The guest-book letters
    // flow in two columns, whose fit is simulated: a long message in the wider fallback must still fit its columns.
    const caption = ('Ĳsselmeer au petit matin, ' + words(60)).slice(0, 60).trim()
    const messages = [makeMessage({ n: 1, length: 500 }), makeMessage({ n: 2, length: 100 })]
    const message = ('Ĳsselmeer, ' + words(500)).slice(0, 500)
    const pages = await drawAll(
      await renderInputOf({
        photos: album(12),
        messages,
        options: { style: 'gazette', includeGuestbook: true },
        captions: () => caption,
        messageTexts: { [messages[0]!.id]: message },
      }),
      { strict: true },
    )

    const traces = pages.flatMap((page) => page.trace)
    const drawn = traces.filter((t) => t.text.startsWith('Ĳsselmeer'))
    expect(drawn.some((t) => t.text.length > 200)).toBe(true)
    expect(drawn.length).toBeGreaterThan(1)
    expect(drawn.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
  })
})

describe.each(BOOK_STYLES)('%s, strict, at the limits of the texts', (style) => {
  it('draws every page without cutting a text', async () => {
    const pages = await strictBook(style)

    expect(pages.length).toBeGreaterThan(10)
    for (const page of pages) {
      for (const t of page.trace) {
        expect(t.h, `${page.name}: "${t.text.slice(0, 30)}"`).toBeLessThanOrEqual(t.boxH + 0.01)
      }
    }
  })

  it('lets no text cross an ornament: it sits wholly on it or wholly off it', async () => {
    const pages = await strictBook(style)

    for (const page of pages) {
      for (const t of page.trace) {
        const crossed = crossesAnOrnament(t, page.ornaments)
        expect(crossed?.kind ?? null, `${page.name}: "${t.text.slice(0, 30)}" crosses an ornament`).toBeNull()
      }
    }
  })

  it('keeps the text of the front cover inside the page, above its bottom margin', async () => {
    const pages = await strictBook(style)
    const front = pages.find((p) => p.name === 'front')!

    for (const t of front.trace)
      expect(t.y + t.h, `"${t.text.slice(0, 30)}"`).toBeLessThanOrEqual(TRIM_PT * (1 - COVER_BOTTOM_MARGIN))
  })

  it.runIf(BOOK_STYLE_DEFS[style].mount !== 'none')('records an ornament when the style mounts its photographs', async () => {
    const pages = await strictBook(style)

    expect(pages.flatMap((p) => p.ornaments).length, 'a mount that notes no ornament would pass the crossing test for nothing').toBeGreaterThan(0)
  })

  it('draws a story text at the style minimum or more', async () => {
    const floor = BOOK_STYLE_DEFS[style].minBodySize
    const pages = await strictBook(style)

    for (const page of pages.filter((p) => /:(stats|thanks|end|contents)$/.test(p.name))) {
      for (const t of page.trace) expect(t.fitted, `${page.name}: "${t.text.slice(0, 24)}"`).toBeGreaterThanOrEqual(floor)
    }
  })
})

describe('the styles without a mount', () => {
  it('are La Classique and La Magazine only: every other style has its mounting checked above', () => {
    expect(BOOK_STYLES.filter((style) => BOOK_STYLE_DEFS[style].mount === 'none')).toEqual(['classique', 'magazine'])
  })
})

describe('riso, the figures behind the pages', () => {
  it('keeps the chapter figure wholly above its title, with a margin', async () => {
    const pages = await strictBook('riso')
    const openers = pages.filter((p) => p.ornaments.some((o) => o.kind === 'flat'))

    expect(openers.length, 'a chapter opener is expected in the bench book').toBeGreaterThan(0)
    for (const page of openers) {
      const figure = page.ornaments.find((o) => o.kind === 'numeral')
      expect(figure, `${page.name}: the opener notes its figure`).toBeDefined()
      const title = page.trace.find((t) => t.size >= 30)
      expect(title, `${page.name}: the opener has a big title`).toBeDefined()
      // 5 mm of air between the foot of the figure and the top of the title
      expect(figure!.y + figure!.h + 5 * (72 / 25.4), `${page.name}: the figure runs into the title`).toBeLessThanOrEqual(title!.y)
    }
  })
})

describe('gazette, the section band note in every language', () => {
  it('draws the longest dateline of each language whole, strict, in the right part of the band', async () => {
    // Two-digit hours, both times, a hundred photographs: the longest note a section band carries.
    const longest = { startMs: Date.UTC(2026, 5, 13, 22, 14), endMs: Date.UTC(2026, 5, 13, 23, 59), photoCount: 100 }
    for (const language of EVENT_LANGUAGES) {
      const input = await renderInputOf({ photos: album(4), options: { style: 'gazette', includeGuestbook: false, language } })
      const dateline = chapterSubtitleText(longest, 'UTC', language)
      const page = await drawOne(
        input,
        `band:${language}`,
        async (ctx) => sectionBand(ctx, { x: 12.6 * MM, y: 12.6 * MM, w: 184.8 * MM, h: 9 * MM }, 'La Gazette · XII', dateline),
        { strict: true },
      )
      const drawn = page.trace.find((t) => t.text === dateline)
      expect(drawn, `${language}: "${dateline}"`).toBeDefined()
      expect(drawn!.overflowed, language).toBe(false)
      expect(drawn!.fitted, language).toBeGreaterThanOrEqual(7)
    }
  })
})
