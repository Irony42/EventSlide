import { LEAD_PAGE } from '../../../../domain/book/bookGazetteLead'
import { describe, expect, it } from 'vitest'
import { contentsEntries } from '../../../../domain/book/bookContents'
import { chapterBrief } from '../../../../domain/book/bookGazette'
import { BOOK_TEXTS } from '../../../../domain/book/bookTexts'
import { makePhoto } from '../../../../domain/book/testing/bookFixtures'
import { album, drawAll, drawOne, makeMessage, renderInputOf } from '../testing/renderFixtures'
import { MM, TextOverflowError, faceFor, type DrawContext } from './context'
import { drawLetters, drawMastheadBack, drawMastheadCover, drawOurs } from './gazette'
import { columnsNeeded, drawColumns, flowColumns } from './columns'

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

let sharedInput: ReturnType<typeof SETUP> | undefined
const columnsOf = async (
  paragraphs: readonly string[],
  box: { x: number; y: number; w: number; h: number },
  options: Partial<Parameters<typeof drawColumns>[3]> & { strict?: boolean } = {},
) => {
  // one input for every probe: building it is the slow part
  const input = await (sharedInput ??= SETUP())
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
    expect(page.trace.at(-1)!.overflowed).toBe(false)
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

describe('a signature never starts a column', () => {
  const SIGNATURE = '— Mamie Jo'
  const COLUMN_WIDTH = (BOX.w - 4 * MM) / 2

  /** A message of exactly `lines` lines in a column, and the advance between two of its lines, read from pdfkit. */
  const messageOf = async (
    lines: number,
    make: (n: number) => string = (n) => SENTENCE.repeat(n).trim(),
  ): Promise<{ message: string; advance: number }> => {
    for (let sentences = 1; sentences < 80; sentences += 1) {
      const message = make(sentences)
      const probe = await columnsOf([message], { x: 0, y: 0, w: COLUMN_WIDTH, h: 2000 }, { columns: 1 })
      const drawn = probe.lines.filter((line) => line.text.trim() !== '').sort((a, b) => a.y - b.y)
      if (drawn.length === lines) return { message, advance: (drawn.at(-1)!.y - drawn[0]!.y) / (lines - 1) }
    }
    throw new Error(`no message of ${lines} lines`)
  }

  /** The text of the line at the top of each column, and the lines of the column the signature is in. */
  const topsAndSignatureColumn = (lines: readonly { text: string; x: number; y: number }[]) => {
    const columns = [...new Set(lines.map((line) => Math.round(line.x)))].sort((a, b) => a - b)
    const tops = columns.map((x) => lines.filter((line) => Math.round(line.x) === x).sort((a, b) => a.y - b.y)[0]!.text)
    const sign = lines.find((line) => line.text.startsWith('—'))!
    const inColumn = lines.filter((line) => Math.round(line.x) === Math.round(sign.x)).sort((a, b) => a.y - b.y)
    return { tops, previous: inColumn[inColumn.findIndex((line) => line === sign) - 1] }
  }

  it('moves the last line of a message that ends exactly at the foot of a column to the next column, with its signature', async () => {
    const { message, advance } = await messageOf(6)
    const filler = 'Fin.'
    const paragraphs = [message, SIGNATURE, filler, filler, filler, filler, filler]
    const box = { ...BOX, h: 6 * advance }
    const { lines } = await columnsOf(paragraphs, box, { paragraphGap: 0, keepWhole: (p) => p === SIGNATURE, keepWithPrevious: (p) => p === SIGNATURE })

    const { tops, previous } = topsAndSignatureColumn(lines)
    expect(tops.some((top) => top.startsWith('—'))).toBe(false)
    expect(previous).toBeDefined()
    // the signature is under a line of its own message, never alone at the top of a column
    expect(message.endsWith(previous!.text.trim().split(' ').at(-1)!)).toBe(true)
    // and nothing was lost or drawn twice
    const drawn = lines.map((line) => line.text.trim()).join(' ')
    expect(drawn.split(SIGNATURE).length - 1).toBe(1)
    for (const word of message.split(' ')) expect(drawn).toContain(word)
  })

  /** A message of unique words, so that a word lost or drawn twice shows. */
  const uniqueWords = (n: number): string => Array.from({ length: n }, (_, i) => `mot${i + 1}`).join(' ')
  const wordsOf = (lines: readonly Fragment[]): string[] =>
    [...lines].sort((a, b) => Math.round(a.x) - Math.round(b.x) || a.y - b.y).flatMap((line) => line.text.split(/\s+/).filter((w) => w !== ''))
  const pagesOf = (pdf: Buffer): number => (pdf.toString('latin1').match(/\/Type \/Page(?![s\w])/g) ?? []).length

  it('loses no word of a message whose last line moves with its signature: every word is drawn once, in order', async () => {
    const { message, advance } = await messageOf(6, uniqueWords)
    const filler = 'Fin.'
    const paragraphs = [message, SIGNATURE, filler, filler, filler, filler]
    const { lines } = await columnsOf(paragraphs, { ...BOX, h: 6 * advance }, { paragraphGap: 0, keepWhole: (p) => p === SIGNATURE, keepWithPrevious: (p) => p === SIGNATURE })

    expect(wordsOf(lines)).toEqual(paragraphs.join(' ').split(' '))
  })

  it('draws the lines of both columns where the simulation put them: the moved line opens the second column, which is filled to its foot', async () => {
    const { message, advance } = await messageOf(6, uniqueWords)
    const filler = 'Fin.'
    const paragraphs = [message, SIGNATURE, filler, filler, filler, filler]
    const box = { ...BOX, h: 6 * advance }
    const { lines, page } = await columnsOf(paragraphs, box, { paragraphGap: 0, keepWhole: (p) => p === SIGNATURE, keepWithPrevious: (p) => p === SIGNATURE })

    const xs = [...new Set(lines.map((line) => Math.round(line.x)))].sort((a, b) => a - b)
    expect(xs).toHaveLength(2)
    const first = lines.filter((line) => Math.round(line.x) === xs[0])
    const second = lines.filter((line) => Math.round(line.x) === xs[1])
    // five lines of the message stay in the first column, the sixth leads the second, then the signature and four short lines
    expect(first).toHaveLength(5)
    expect(second).toHaveLength(6)
    expect(second[0]!.text.trim().split(' ').at(-1)).toBe(message.split(' ').at(-1))
    expect(second[1]!.text.trim()).toBe(SIGNATURE)
    expect(lines.every((line) => line.y <= box.y + box.h - advance / 2)).toBe(true)
    expect(pagesOf(page.pdf)).toBe(1)
    expect(wordsOf(lines)).toEqual(paragraphs.join(' ').split(' '))
  })

  it('never lets the moved line push the text of the second column off the box or onto a new page', async () => {
    const { message, advance } = await messageOf(6, uniqueWords)
    const filler = 'Fin.'
    // one line more than the second column holds once the moved line and the signature are in it: the text must shrink
    const paragraphs = [message, SIGNATURE, filler, filler, filler, filler, filler]
    const box = { ...BOX, h: 6 * advance }
    const { lines, page } = await columnsOf(paragraphs, box, { paragraphGap: 0, keepWhole: (p) => p === SIGNATURE, keepWithPrevious: (p) => p === SIGNATURE })

    expect(lines.every((line) => line.y <= box.y + box.h)).toBe(true)
    expect(pagesOf(page.pdf)).toBe(1)
    expect(page.trace.at(-1)!.size).toBeLessThan(10)
    expect(wordsOf(lines)).toEqual(paragraphs.join(' ').split(' '))
  })

  it('leaves a message whole, nothing lost and no empty line, when its last line is one unbreakable token', async () => {
    const token = 'x'.repeat(100)
    const { advance } = await messageOf(6, uniqueWords)
    const paragraphs = [token, SIGNATURE, 'Fin.']
    const { lines } = await columnsOf(paragraphs, { ...BOX, h: 3 * advance }, { paragraphGap: 0, keepWhole: (p) => p === SIGNATURE, keepWithPrevious: (p) => p === SIGNATURE })

    expect(lines.filter((line) => line.text.trim() === '')).toHaveLength(0)
    expect(wordsOf(lines).join('')).toBe(paragraphs.join(' ').split(' ').join(''))
  })

  it('keeps a message whole when no cut of it moves exactly one line: a short word then a token wrapped by character', async () => {
    const message = `${uniqueWords(14)} ${'x'.repeat(100)}`
    const probe = await columnsOf([message], { x: 40, y: 40, w: COLUMN_WIDTH, h: 2000 }, { columns: 1 })
    const drawn = probe.lines.filter((line) => line.text.trim() !== '').sort((a, b) => a.y - b.y)
    const advance = drawn[1]!.y - drawn[0]!.y
    // the height the column takes, in lines (a column is as short as its text allows, to half a line)
    const rows = Math.round(probe.height / advance)
    const paragraphs = [message, SIGNATURE, 'Fin.', 'Fin.', 'Fin.']
    const { lines } = await columnsOf(paragraphs, { ...BOX, h: rows * advance }, { paragraphGap: 0, keepWhole: (p) => p === SIGNATURE, keepWithPrevious: (p) => p === SIGNATURE })

    const xs = [...new Set(lines.map((line) => Math.round(line.x)))].sort((a, b) => a - b)
    expect(lines.filter((line) => Math.round(line.x) === xs[0])).toHaveLength(rows)
    expect(lines.filter((line) => line.text.trim() === '')).toHaveLength(0)
    expect(wordsOf(lines).join('')).toBe(paragraphs.join('').split(' ').join(''))
  })

  it('opens the third column with the moved line when two columns were filled before the break', async () => {
    const { message, advance } = await messageOf(6, uniqueWords)
    const filler = 'Fin.'
    const paragraphs = [filler, filler, filler, filler, filler, filler, message, SIGNATURE, filler, filler, filler, filler]
    const { lines } = await columnsOf(paragraphs, { ...BOX, w: 3 * COLUMN_WIDTH + 2 * 4 * MM, h: 6 * advance }, { columns: 3, paragraphGap: 0, keepWhole: (p) => p === SIGNATURE, keepWithPrevious: (p) => p === SIGNATURE })

    const xs = [...new Set(lines.map((line) => Math.round(line.x)))].sort((a, b) => a - b)
    expect(xs).toHaveLength(3)
    const counts = xs.map((x) => lines.filter((line) => Math.round(line.x) === x).length)
    expect(counts).toEqual([6, 5, 6])
    expect(wordsOf(lines)).toEqual(paragraphs.join(' ').split(' '))
  })

  it('without the rule the same text puts the signature at the top of the second column', async () => {
    const { message, advance } = await messageOf(6)
    const filler = 'Fin.'
    const paragraphs = [message, SIGNATURE, filler, filler, filler, filler, filler]
    const { lines } = await columnsOf(paragraphs, { ...BOX, h: 6 * advance }, { paragraphGap: 0, keepWhole: (p) => p === SIGNATURE })

    expect(topsAndSignatureColumn(lines).tops.some((top) => top.startsWith('—'))).toBe(true)
  })

  it('moves a whole one-line message with its signature', async () => {
    const { advance } = await messageOf(2)
    const paragraphs = ['Bravo !', 'Merci', 'Une ligne.', SIGNATURE, 'Fin.']
    const { lines } = await columnsOf(paragraphs, { ...BOX, h: 3 * advance }, { paragraphGap: 0, keepWithPrevious: (p) => p === SIGNATURE })

    expect(topsAndSignatureColumn(lines).tops.some((top) => top.startsWith('—'))).toBe(false)
  })

  it('draws La Gazette letters so that no signature starts a column, however long the first message is', async () => {
    let checked = 0
    for (let first = 235; first <= 365; first += 13) {
      const input = await renderInputOf({
        photos: album(4, () => 0),
        messages: Array.from({ length: 10 }, (_, i) => makeMessage({ n: i + 1, length: i === 0 ? first : 220 })),
        options: { style: 'gazette', includeGuestbook: true },
        author: 'Léa',
      })
      let lines: Fragment[] = []
      await drawOne(input, 'letters', async (ctx) => {
        lines = watching(ctx)
        drawLetters(ctx, true)
      }, { page: input.plan.pages.find((p) => p.template === 'messages')! })
      const drawn = lines.filter((line) => line.text.trim() !== '' && line.y > 30)
      for (const x of new Set(drawn.map((line) => Math.round(line.x)))) {
        const top = drawn.filter((line) => Math.round(line.x) === x).sort((p, q) => p.y - q.y)[0]!
        expect(top.text.startsWith('—'), `first message of ${first}: ${top.text}`).toBe(false)
        checked += 1
      }
    }
    expect(checked).toBeGreaterThan(20)
  })
})

describe('flowColumns, a column that holds a single line', () => {
  it('does not force a break at the top of a column: the line already there cannot move on again', () => {
    const { columns, breaks } = flowColumns([1, 1], [false, true], 10, 10, 0, 10)
    expect(breaks).toEqual([])
    expect(columns).toBe(2)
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
  it('opens each section with a band, a headline, the facts, the framed lead photograph and columns of words', async () => {
    const input = await SETUP()
    const pages = await drawAll(input, { strict: true })
    const opening = pages.find((p) => p.name.endsWith(':chapter'))!
    const brief = chapterBrief(input.plan, 0, input.timeZone, input.language).join(' ')

    expect(opening.ornaments.map((o) => o.kind)).toEqual(expect.arrayContaining(['band', 'frame']))
    expect(opening.trace.find((t) => t.text === brief)!.overflowed).toBe(false)
    expect(opening.trace.some((t) => t.text === 'Photo\u00a0: Léa, 21:47')).toBe(true)
    for (const text of ['Merci', '— Léa']) {
      expect(opening.trace.find((t) => t.text === text)!.overflowed).toBe(false)
    }
  })

  it('writes a caption its columns quote once on the double page: not under the photograph opposite too', async () => {
    const input = await renderInputOf({
      photos: album(28),
      options: { style: 'gazette', includeGuestbook: false },
      captions: () => 'Bonne soirée',
    })
    const pages = await drawAll(input, { strict: true })
    const at = pages.findIndex((p) => p.name.endsWith(':chapter'))
    const count = (i: number) => pages[i]!.trace.filter((t) => t.text === 'Bonne soirée').length
    const facing = input.plan.pages.find((_, n) => input.plan.pages[n - 1]?.template === 'chapter')!
    const lead = await input.pageTexts(input.plan.pages[input.plan.pages.indexOf(facing) - 1]!)
    const quoted = facing.slots.filter((s) => lead.lead!.words.some((w) => w.photoId === s.photoId))

    expect(quoted.length).toBeGreaterThan(0)
    // The columns quote every caption the facing page has room for, so none is left under its photographs.
    expect(count(at + 1)).toBe(0)
    expect(count(at)).toBeGreaterThan(0)
    // Elsewhere the captions stay under their photographs.
    expect(pages.slice(at + 2).some((_, n) => count(at + 2 + n) > 0)).toBe(true)
  })

  it.each(['fr', 'de'] as const)(
    '%s: sets long messages and captions whole in the columns of every section, in strict mode',
    async (language) => {
      for (const words of [1, 12, 30, 60]) {
        const text = 'Unvergesslicher Hochzeitsabend '.repeat(words).trim().slice(0, 500)
        const input = await renderInputOf({
          photos: album(28),
          messages: Array.from({ length: 12 }, (_, i) => makeMessage({ n: i + 1, length: text.length })),
          messageTexts: Object.fromEntries(
            Array.from({ length: 12 }, (_, i) => [`m${String(i + 1).padStart(5, '0')}`, text]),
          ),
          options: { style: 'gazette', includeGuestbook: true, language },
          captions: () => text.slice(0, 140),
          author: 'Jean-Baptiste de La Rochefoucauld',
        })

        await expect(
          drawAll(input, { strict: true, only: (page) => page.template === 'chapter' }),
        ).resolves.not.toHaveLength(0)
      }
    },
  )

  // Spec 53, P14: the columns are placed from the faces' own measure, so capitals and wide letters stay on the page.
  it.each([
    ['capitals, upright', 'UNVERGESSLICHER HOCHZEITSABEND ', 'upright'],
    ['capitals, landscape', 'UNVERGESSLICHER HOCHZEITSABEND ', 'landscape'],
    ['wide letters, upright', 'WWMMW MMWWMMWWMMWW ', 'upright'],
    ['wide letters, landscape', 'WWMMW MMWWMMWWMMWW ', 'landscape'],
  ])('%s: every word ends above the bottom margin, on one page', async (_, seed, shape) => {
    const bottom = (LEAD_PAGE.bottom / 25.4) * 72
    let drawn = 0
    for (const length of [8, 20, 60, 120, 180, 250, 350, 500]) {
      const text = seed.repeat(40).slice(0, length).trim()
      const photos = album(28).map((photo) =>
        shape === 'upright' ? { ...photo, width: 1500, height: 2000 } : photo,
      )
      const input = await renderInputOf({
        photos,
        messages: Array.from({ length: 12 }, (_, i) => makeMessage({ n: i + 1, length })),
        messageTexts: Object.fromEntries(
          Array.from({ length: 12 }, (_, i) => [`m${String(i + 1).padStart(5, '0')}`, text]),
        ),
        options: { style: 'gazette', includeGuestbook: true, language: 'de' },
        captions: () => text.slice(0, 140),
        author: 'Camille',
      })
      const pages = await drawAll(input, {
        strict: true,
        only: (page) => page.template === 'chapter',
      })
      for (const page of pages) {
        expect((page.pdf.toString('latin1').match(/\/Type \/Page(?![s\w])/g) ?? []).length).toBe(1)
        for (const trace of page.trace) {
          expect(trace.y + trace.h, `${length}: ${trace.text}`).toBeLessThanOrEqual(bottom + 0.5)
          if (trace.text === '— Camille') drawn += 1
        }
      }
    }
    expect(drawn).toBeGreaterThan(0)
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
    expect(flow.overflowed).toBe(false)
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

  it('lists the photographers one to a line of a column: a name never breaks at a hyphen or a space, and carries no count', async () => {
    const names = ['Mamie Jo', 'Jean-Michel Okafor-Lefèvre', 'Noor', 'Anne-Sophie de la Tour', 'Zoë']
    const input = await renderInputOf({
      photos: album(40),
      options: { style: 'gazette', includeGuestbook: true },
      photographerName: (i) => names[i % names.length]!,
    })
    const page = input.plan.pages.find((p) => p.template === 'thanks')!
    let lines: Fragment[] = []
    await drawOne(
      input,
      'ours',
      async (ctx) => {
        lines = watching(ctx)
        drawOurs(ctx)
      },
      { strict: true, page },
    )
    for (const name of names) {
      const named = lines.filter((line) => line.text.includes(name.split(' ')[0]!.split('-')[0]!))
      expect(named.length).toBeGreaterThan(0)
      expect(named.every((line) => line.text === name)).toBe(true)
    }
    expect(lines.filter((line) => /\(\d+\)/.test(line.text))).toEqual([])
  })

  it.each(['fr', 'de', 'nl'] as const)('%s: the dotted leader of the contents starts after the label, never under it', async (language) => {
    const photos = Array.from({ length: 6 }, (_, c) =>
      Array.from({ length: 6 }, (_, i) => makePhoto({ minute: c * 200 + i, width: 1600, height: 1200 })),
    )
    const input = await renderInputOf({ photos: photos.flat(), options: { style: 'gazette', language, includeGuestbook: true } })
    const labels = contentsEntries(input.plan, input.language).map((row) => row.label)
    const starts: number[] = []
    const rightEdges: number[] = []
    await drawOne(
      input,
      'back',
      async (ctx) => {
        const doc = ctx.doc as unknown as { moveTo: (x: number, y: number) => unknown; dash: (...a: unknown[]) => unknown }
        let from = 0
        const moveTo = doc.moveTo.bind(doc)
        const dash = doc.dash.bind(doc)
        doc.moveTo = (x, y) => ((from = x), moveTo(x, y))
        doc.dash = (...a) => (starts.push(from), dash(...a))
        drawMastheadBack(ctx)
        for (const label of labels) {
          const t = ctx.trace!.find((entry) => entry.text === label)!
          ctx.doc.font(faceFor(ctx, 'body', label)).fontSize(t.size)
          rightEdges.push(t.x + ctx.doc.widthOfString(label))
        }
      },
      { strict: true },
    )

    expect(starts).toHaveLength(labels.length)
    starts.forEach((start, i) => expect(start).toBeGreaterThan(rightEdges[i]!))
  })

  it('sets the section grid in one size, the longest title deciding it', async () => {
    const photos = Array.from({ length: 8 }, (_, c) =>
      Array.from({ length: 6 }, (_, i) => makePhoto({ minute: c * 200 + i, width: 1600, height: 1200 })),
    )
    const input = await renderInputOf({ photos: photos.flat(), options: { style: 'gazette', includeGuestbook: false } })
    const front = await drawOne(input, 'front', async (ctx) => drawMastheadCover(ctx, input.cover.photoId), { strict: true })
    const cells = front.trace.filter((t) => t.boxH >= 12 && t.boxH <= 13 && t.y > 400)

    expect(input.plan.chapters).toHaveLength(8)
    expect(cells.length).toBeGreaterThanOrEqual(16)
    expect(new Set(cells.map((t) => t.size)).size).toBe(1)
  })
})
