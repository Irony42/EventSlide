import { describe, expect, it } from 'vitest'
import { chapterBrief } from '../../../../domain/book/bookGazette'
import { BOOK_TEXTS } from '../../../../domain/book/bookTexts'
import { album, drawAll, drawOne, makeMessage, renderInputOf } from '../testing/renderFixtures'
import { MM, TextOverflowError, type DrawContext } from './context'
import { columnsNeeded, drawColumns } from './columns'

/** La Gazette (spec 46, B4): what the renderer draws for the style, read from the traces and from the lines pdfkit emitted. */

const SETUP = async (over: { author?: string; messages?: number } = {}) =>
  renderInputOf({
    photos: album(28, (i) => (i < 3 ? 4 : 0)),
    messages: Array.from({ length: over.messages ?? 3 }, (_, i) => makeMessage({ n: i + 1, length: 100 })),
    options: { style: 'gazette', includeGuestbook: true },
    captions: (i) => (i % 2 === 0 ? 'Le gâteau, enfin' : null),
    author: over.author ?? 'Léa',
  })

interface Fragment {
  readonly text: string
  readonly x: number
  readonly y: number
}

/** The lines pdfkit really emitted, one per line of a column: where each one went. */
const watching = (ctx: DrawContext): Fragment[] => {
  const lines: Fragment[] = []
  const doc = ctx.doc as unknown as { _fragment: (text: string, x: number, y: number, options: unknown) => unknown }
  const original = doc._fragment.bind(doc)
  doc._fragment = (text, x, y, options) => {
    lines.push({ text, x, y })
    return original(text, x, y, options)
  }
  return lines
}

const columnsOf = async (
  paragraphs: readonly string[],
  box: { x: number; y: number; w: number; h: number },
  options: Partial<Parameters<typeof drawColumns>[3]> & { strict?: boolean } = {},
) => {
  const input = await SETUP()
  let lines: Fragment[] = []
  let height = 0
  const { strict, ...rest } = options
  const page = await drawOne(
    input,
    'columns',
    async (ctx) => {
      lines = watching(ctx)
      height = drawColumns(ctx, paragraphs, box, {
        role: 'body',
        size: 10,
        minSize: 8,
        color: '#000000',
        columns: 2,
        gutter: 4 * MM,
        ...rest,
      })
    },
    strict === true ? { strict: true } : {},
  )
  return { lines, height, page }
}

const SENTENCE = 'Une phrase assez longue pour remplir la place de la colonne. '
const BOX = { x: 40, y: 40, w: 420, h: 200 }

describe('drawColumns', () => {
  it('flows the paragraphs down the first column and on into the second, all of them, inside the box', async () => {
    const paragraphs = [SENTENCE.repeat(6).trim(), SENTENCE.repeat(5).trim(), SENTENCE.repeat(4).trim()]
    const { lines, page } = await columnsOf(paragraphs, BOX)

    const xs = [...new Set(lines.map((line) => Math.round(line.x)))]
    expect(xs).toHaveLength(2)
    expect(xs[1]! - xs[0]!).toBeCloseTo((BOX.w - 4 * MM) / 2 + 4 * MM, 0)
    expect(lines.every((line) => line.y >= BOX.y - 0.5 && line.y <= BOX.y + BOX.h)).toBe(true)
    const drawn = lines.map((line) => line.text).join(' ').replace(/\s+/g, ' ')
    for (const paragraph of paragraphs) for (const word of paragraph.split(' ')) expect(drawn).toContain(word)
    expect(page.trace.at(-1)!.ellipsized).toBe(false)
  })

  it('is balanced: a short text hangs only as low as it needs, not to the foot of the box', async () => {
    const { height, page } = await columnsOf(['Un mot.', 'Un autre.'], BOX)

    expect(height).toBeLessThan(BOX.h / 4)
    expect(page.trace[0]!.boxH).toBe(BOX.h)
  })

  it('shrinks the size until the text fits, and no further than the minimum', async () => {
    const long = Array.from({ length: 6 }, () => SENTENCE.repeat(7).trim())
    const { page } = await columnsOf(long, { ...BOX, h: 150 })
    const drawn = page.trace.at(-1)!

    expect(drawn.size).toBeLessThan(10)
    expect(drawn.size).toBeGreaterThanOrEqual(8)
  })

  it('throws, in strict mode, for a text that does not fit at the minimum size, rather than let pdfkit drop its end', async () => {
    const long = Array.from({ length: 8 }, () => SENTENCE.repeat(9).trim())

    await expect(columnsOf(long, { ...BOX, h: 100 }, { strict: true })).rejects.toBeInstanceOf(TextOverflowError)
  })

  it('never cuts a proper name at its hyphen: it throws, in strict mode, when the name cannot stay on one line', async () => {
    const name = '— Jean-Michel Okafor-Lefèvre'
    const narrow = { x: 40, y: 40, w: 110, h: 400 }

    await expect(
      columnsOf(['Bravo.', name], narrow, { strict: true, keepWhole: (p) => p === name }),
    ).rejects.toBeInstanceOf(TextOverflowError)
    // Without the rule the same name is simply broken: the guard is the rule, not the width.
    const broken = await columnsOf(['Bravo.', name], narrow, { strict: true })
    expect(broken.lines.some((line) => line.text.endsWith('-'))).toBe(true)
  })

  it('keeps a name whole in a column that holds it', async () => {
    const name = '— Jean-Michel Okafor-Lefèvre'
    const { lines } = await columnsOf(['Bravo.', name], BOX, { strict: true, keepWhole: (p) => p === name })

    expect(lines.filter((line) => line.text.includes('Okafor'))).toHaveLength(1)
    expect(lines.find((line) => line.text.includes('Okafor'))!.text).toContain('Jean-Michel')
  })
})

describe('columnsNeeded, the wrapper\'s rule', () => {
  it('puts a line in a column while the next one still fits under it, and counts the columns it needs', () => {
    expect(columnsNeeded([4], 10, 10, 0, 40)).toBe(1)
    expect(columnsNeeded([5], 10, 10, 0, 40)).toBe(2)
    expect(columnsNeeded([4, 4], 10, 10, 0, 40)).toBe(2)
    expect(columnsNeeded([4, 4, 4], 10, 10, 0, 40)).toBe(3)
    // The gap after a paragraph counts: three lines and a gap of 15 leave no room for a fourth.
    expect(columnsNeeded([3, 1], 10, 10, 15, 40)).toBe(2)
  })
})

describe('La Gazette, page by page', () => {
  it('opens each section with a band, a headline, its lead photograph in a frame and a brief in three columns', async () => {
    const input = await SETUP()
    const pages = await drawAll(input, { strict: true })
    const opening = pages.find((p) => p.name.endsWith(':chapter'))!
    const brief = chapterBrief(input.plan, 0, input.timeZone, input.language)

    expect(opening.ornaments.map((o) => o.kind)).toEqual(expect.arrayContaining(['band', 'frame']))
    expect(opening.trace.some((t) => t.text === brief.join('\n'))).toBe(true)
    expect(opening.trace.find((t) => t.text === brief.join('\n'))!.ellipsized).toBe(false)
    expect(opening.trace.some((t) => t.text === 'Photo : Léa, 21:47')).toBe(true)
  })

  it('writes the front page as a masthead: the nameplate, the two ears, the standfirst and the sections', async () => {
    const input = await SETUP()
    const front = (await drawAll(input, { strict: true })).find((p) => p.name === 'front')!
    const words = BOOK_TEXTS.fr.gazette
    const texts = front.trace.map((t) => t.text)

    expect(texts).toEqual(expect.arrayContaining([words.name, words.issue, words.edition, words.front, input.cover.title]))
    expect(front.ornaments.filter((o) => o.kind === 'ear')).toHaveLength(2)
    expect(texts.some((t) => t.startsWith('I · '))).toBe(true)
  })

  it('sets the guest book as the readers\' letters in two columns, each message followed by its author', async () => {
    const input = await SETUP()
    const pages = await drawAll(input, { strict: true })
    const letters = pages.find((p) => p.name.endsWith(':messages'))!
    const flow = letters.trace.find((t) => t.text.includes('— Léa'))!

    expect(letters.trace.some((t) => t.text === BOOK_TEXTS.fr.gazette.letters)).toBe(true)
    expect(flow.text.split('\n').filter((line) => line === '— Léa')).toHaveLength(3)
    expect(flow.ellipsized).toBe(false)
  })

  it('prints the classified ads and the table of contents on the back cover, each ad inside its box', async () => {
    const input = await SETUP()
    const back = (await drawAll(input, { strict: true })).find((p) => p.name === 'back')!
    const ads = back.ornaments.filter((o) => o.kind === 'ad')

    expect(ads).toHaveLength(3)
    for (const ad of BOOK_TEXTS.fr.gazette.ads) expect(back.trace.some((t) => t.text === ad)).toBe(true)
  })

  it('ends on the masthead box and a sign-off', async () => {
    const input = await SETUP()
    const pages = await drawAll(input, { strict: true })
    const ours = pages.find((p) => p.name.endsWith(':thanks'))!
    const end = pages.find((p) => p.name.endsWith(':end'))!

    expect(ours.trace.map((t) => t.text)).toEqual(expect.arrayContaining([BOOK_TEXTS.fr.gazette.ours]))
    expect(ours.trace.some((t) => t.text === `${BOOK_TEXTS.fr.gazette.made}\n${BOOK_TEXTS.fr.gazette.circulation}`)).toBe(true)
    expect(end.trace.some((t) => t.text === BOOK_TEXTS.fr.gazette.signoff)).toBe(true)
  })

  it('credits a photograph with the hour only when names are off', async () => {
    const input = await renderInputOf({
      photos: album(12),
      options: { style: 'gazette', includeGuestbook: false },
      author: 'Zoë',
    })
    const credits = (await drawAll(input, { strict: true })).flatMap((p) => p.trace).filter((t) => t.text.includes('21:47'))

    expect(credits.length).toBeGreaterThan(0)
    expect(credits.every((t) => t.text === 'Photo : Zoë, 21:47')).toBe(true)
  })
})
