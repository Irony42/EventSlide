import { describe, expect, it } from 'vitest'
import {
  layoutPlainMessages,
  layoutPlainQuote,
  plainSizeOf,
  sharedFirstLine,
  type GuestbookPlainLayout,
  type MeasurePlainText,
  type PlainMessage,
} from './bookGuestbookPlain'
import type { PctBox } from './bookGuestbook'

/** A glyph is half its size wide, a line 1.2 times its size high. */
const measure: MeasurePlainText = (_role, text, width, size) => {
  const perLine = Math.max(1, Math.floor(width / (size * 0.5)))
  return {
    height: Math.max(1, Math.ceil(text.length / perLine)) * size * 1.2,
    lineHeight: size * 1.2,
  }
}

const sentence = (n: number): string =>
  'Une phrase assez longue pour remplir la place. '.repeat(30).slice(0, n)
const message = (text: string, author: string | null = 'Léa'): PlainMessage => ({ text, author })

const FOUR = [
  message(sentence(225)),
  message(sentence(225), null),
  message(sentence(225)),
  message(sentence(225)),
]
/** Enough words under the others that the page has no room to grow into. */
const FILLER = [225, 225].map((n) => message(sentence(n)))
const bottom = (box: PctBox): number => box.y + box.h
const overlap = (a: PctBox, b: PctBox): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
/** The boxes of each message: its note when it has one, else its words and its signature. */
const blocks = (layout: GuestbookPlainLayout): PctBox[][] =>
  layout.items.map((i) =>
    i.note !== null ? [i.note.frame] : [i.text.box, ...(i.author === null ? [] : [i.author.box])],
  )
const expectSeparate = (layout: GuestbookPlainLayout): void => {
  const all = blocks(layout)
  for (const [i, mine] of all.entries()) {
    for (const [j, theirs] of all.entries()) {
      if (i >= j) continue
      expect(mine.some((a) => theirs.some((b) => overlap(a, b)))).toBe(false)
    }
  }
}
const expectOnThePage = (layout: GuestbookPlainLayout): void => {
  for (const box of blocks(layout).flat())
    expect(bottom(box)).toBeLessThanOrEqual((187 / 210) * 100)
}

describe('the size a plain guest-book message asks for', () => {
  it('writes a short word large, then medium, then comfortably', () => {
    expect([plainSizeOf(3, false), plainSizeOf(30, false), plainSizeOf(200, false)]).toEqual([
      27, 22, 16,
    ])
  })

  it('writes a message alone on its page larger, and a long one a step down', () => {
    expect([plainSizeOf(170, true), plainSizeOf(500, true)]).toEqual([28, 20])
  })
})

describe('the layout of a page of plain guest-book messages', () => {
  it('gives each message the size of its own length, never under the style floor', () => {
    const layout = layoutPlainMessages(
      'classique',
      [message('Oui'), message(sentence(30)), message(sentence(200)), ...FILLER],
      null,
      measure,
    )

    expect(layout.items.slice(0, 3).map((i) => i.text.size)).toEqual([27, 22, 16])
  })

  it('sets four long messages in two columns that hold them, without overlap', () => {
    const layout = layoutPlainMessages('classique', FOUR, 'Le livre d’or', measure)

    expect(new Set(layout.items.map((i) => i.text.box.x)).size).toBe(2)
    expectSeparate(layout)
    expectOnThePage(layout)
  })

  it('lowers every size together when the page does not hold them', () => {
    const tall: MeasurePlainText = (role, text, width, size) => {
      const m = measure(role, text, width, size)
      return { height: m.height * 1.6, lineHeight: m.lineHeight * 1.6 }
    }
    const mixed = [message('Santé !'), ...FOUR.slice(1)]

    const layout = layoutPlainMessages('classique', mixed, 'Le livre d’or', tall)

    expect(layout.items[0]!.text.size).toBeLessThan(27)
    expect(layout.items[1]!.text.size).toBeLessThan(16)
    expect(layout.items[1]!.text.size).toBeGreaterThan(9)
    expectOnThePage(layout)
  })

  it('stops at the style floor', () => {
    const huge: MeasurePlainText = (_r, _t, _w, size) => ({
      height: size * 100,
      lineHeight: size * 100,
    })

    const layout = layoutPlainMessages('magazine', FOUR, null, huge)

    expect(layout.items.map((i) => i.text.size)).toEqual([9, 9, 9, 9])
  })

  it('keeps each signature just under its message, and gives an anonymous guest none', () => {
    const layout = layoutPlainMessages('classique', FOUR, null, measure)

    expect(layout.items[1]!.author).toBeNull()
    for (const i of [0, 2, 3]) {
      const { text, author } = layout.items[i]!
      expect(author!.box.x).toBe(text.box.x)
      expect(author!.box.y - bottom(text.box)).toBeGreaterThan(0)
      expect(author!.box.y - bottom(text.box)).toBeLessThan(2)
    }
  })

  it('sets one message alone on the whole measure, large', () => {
    const layout = layoutPlainMessages('classique', [message(sentence(170))], 'Titre', measure)

    expect(layout.items[0]!.text.size).toBeGreaterThanOrEqual(28)
    expect(layout.items[0]!.text.box.w).toBeGreaterThan(80)
  })

  it('shrinks a word that its column would break in two', () => {
    const german = 'Glückwunschüberbringungszeremonienmeister'
    const layout = layoutPlainMessages(
      'classique',
      [message(german), message('Santé')],
      null,
      measure,
    )
    const wide = measure('body', german, (79.7 / 25.4) * 72 * 0.99, layout.items[0]!.text.size)

    expect(wide.height).toBeLessThanOrEqual(wide.lineHeight * 1.5)
  })

  it('shrinks only the message that holds a long word', () => {
    const others = [message(sentence(200)), message('Santé !')]
    const sizes = (third: string): number[] =>
      layoutPlainMessages('classique', [...others, message(third), ...FILLER], null, measure)
        .items.slice(0, 3)
        .map((i) => i.text.size)

    const [first, second, third] = sizes('Donaudampfschifffahrtsgesellschaft')

    expect([first, second]).toEqual([16, 27])
    expect(third).toBeLessThan(22)
  })

  it('lets a link that no size can hold wrap, and shrinks nothing for it', () => {
    const link = `https://photos.example.com/${'a'.repeat(60)}`

    const layout = layoutPlainMessages(
      'classique',
      [message(link), message('Santé !'), ...FILLER],
      null,
      measure,
    )

    expect(layout.items.slice(0, 2).map((i) => i.text.size)).toEqual([16, 27])
  })

  const mm = (pct: number): number => (pct / 100) * 210

  it('sets a page with room to spare larger, up to a size', () => {
    const [first, second] = layoutPlainMessages(
      'classique',
      [message('Santé !'), message(sentence(60))],
      null,
      measure,
    ).items

    expect(first!.text.size).toBe(36)
    expect(second!.text.size).toBe(24)
    expect(first!.author!.size).toBe(15)
  })

  it('balances two short messages in the height of the page, their tops level', () => {
    const layout = layoutPlainMessages(
      'classique',
      [message('Santé !'), message('Bravo')],
      null,
      measure,
    )
    const [first, second] = layout.items

    expect(first!.text.box.y).toBe(second!.text.box.y)
    const above = mm(first!.text.box.y) - 17.6
    const below = 187 - mm(bottom(first!.author!.box))
    expect(above).toBeGreaterThan(40)
    expect(above / (above + below)).toBeGreaterThan(0.35)
    expect(above / (above + below)).toBeLessThan(0.5)
    expectOnThePage(layout)
  })

  it('grows a signature only while it holds on its line', () => {
    const name = 'Jean-Baptiste de La Rochefoucauld'
    const layout = layoutPlainMessages(
      'classique',
      [message('Santé !', name), message('Oui')],
      null,
      measure,
    )
    const [long, short] = layout.items.map((item) => item.author!)

    expect((long!.box.h / 100) * 210).toBeLessThan(((long!.size * 1.2 * 1.5) / 72) * 25.4)
    expect(long!.size).toBeGreaterThanOrEqual(11)
    expect(short!.size).toBe(15)
  })

  it('stays nearer the heading than the foot under one', () => {
    const [first] = layoutPlainMessages(
      'classique',
      [message('Santé !'), message('Bravo')],
      'Le livre d’or',
      measure,
    ).items
    const above = mm(first!.text.box.y) - 42
    const below = 187 - mm(bottom(first!.author!.box))

    expect(above).toBeGreaterThan(10)
    expect(above).toBeLessThan(below)
  })

  it('grows a message alone only above its guest’s photograph, and stays clear of it', () => {
    const layout = layoutPlainMessages('classique', [message(sentence(170))], 'Titre', measure, {
      aspect: 1.5,
      caption: 'Une photo de Léa',
    })
    const words = layout.items[0]!
    const image = layout.photo!.image

    expect(mm(image.h)).toBeCloseTo(53.33, 1)
    expect(mm(image.y) - mm(bottom(words.author!.box))).toBeGreaterThanOrEqual(8 - 0.01)
  })

  it('writes a heading too long for one line smaller, so that it holds on one', () => {
    const { heading } = layoutPlainMessages(
      'classique',
      FOUR,
      'Le livre d’or de toute la famille réunie',
      measure,
    )

    expect(heading!.size).toBeLessThan(32)
    expect((heading!.box.h / 100) * 210).toBeLessThan(((heading!.size * 1.8) / 72) * 25.4)
  })

  it('closes the gaps when the floor size is not enough', () => {
    // 68 mm a message, whatever the size: two of them need 146.5 mm with the usual gap (145 mm of room), 142 mm close up.
    const fixed: MeasurePlainText = () => ({ height: ((68 - 0.4) / 25.4) * 72, lineHeight: 500 })
    const four = FOUR.map((m) => message(m.text, null))

    const [first, second] = layoutPlainMessages('classique', four, 'Titre', fixed).items

    expect(((second!.text.box.y - first!.text.box.y) / 100) * 210).toBeCloseTo(74, 1)
  })

  it('tapes each message on its own note in Souvenir, the notes apart from one another', () => {
    const layout = layoutPlainMessages('souvenir', FOUR, 'Le livre d’or', measure)

    expect(layout.items.every((i) => i.note !== null)).toBe(true)
    expectSeparate(layout)
    expectOnThePage(layout)
    // A tape sticks out above its note: it must not reach the note over it.
    for (const item of layout.items) {
      for (const other of layout.items) {
        if (item !== other) expect(overlap(item.note!.tape, other.note!.frame)).toBe(false)
      }
    }
  })

  it('tapes nothing outside Souvenir', () => {
    const layout = layoutPlainMessages('noir', FOUR, null, measure)

    expect(layout.items.every((i) => i.note === null)).toBe(true)
  })
})

describe('the plain quote page', () => {
  it('writes a long quote large enough to read, within the page', () => {
    const layout = layoutPlainQuote('classique', message(sentence(500)), measure)

    expect(layout.items[0]!.text.size).toBe(20)
    expect(layout.align).toBe('center')
    expectOnThePage(layout)
    expect(bottom(layout.mark!.box)).toBeCloseTo(layout.items[0]!.text.box.y, 1)
  })
})

describe('a quote too tall for its page', () => {
  it('is written smaller', () => {
    const tall: MeasurePlainText = (role, text, width, size) => {
      const m = measure(role, text, width, size)
      return { height: m.height * 3, lineHeight: m.lineHeight * 3 }
    }

    const layout = layoutPlainQuote('classique', message(sentence(500)), tall)

    expect(layout.items[0]!.text.size).toBeLessThan(20)
    expectOnThePage(layout)
  })
})

describe('a long word on the plain quote page', () => {
  it('is written smaller until it holds on its line', () => {
    const layout = layoutPlainQuote(
      'classique',
      message('Donaudampfschifffahrtsgesellschaft'),
      measure,
    )
    const { text } = layout.items[0]!

    expect(text.size).toBeLessThan(28)
    expect((text.box.h / 100) * 210).toBeLessThan(((text.size * 1.2 * 1.5) / 72) * 25.4)
  })
})

describe('the photograph under a message alone on its page', () => {
  const wish = { aspect: 1.5, caption: 'Une photo de Mamie Jo, 23 h 31' }
  const lay = (messages: PlainMessage[], given = wish) =>
    layoutPlainMessages('classique', messages, 'Le livre d’or', measure, given)

  it('sits at the foot of the page in its own shape, clear of the words', () => {
    const layout = lay([message(sentence(150))])
    const { image, caption } = layout.photo!

    expect(image.w / image.h).toBeCloseTo(1.5, 2)
    expect(image.y).toBeGreaterThan(bottom(layout.items[0]!.author!.box))
    expect(bottom(image)).toBeLessThanOrEqual((187 / 210) * 100)
    expect(overlap(image, caption.box)).toBe(false)
  })

  it('is left out when the words take the place', () => {
    const tall: MeasurePlainText = (role, text, width, size) => {
      const m = measure(role, text, width, size)
      return { height: m.height * 2.2, lineHeight: m.lineHeight * 2.2 }
    }

    const layout = layoutPlainMessages('classique', [message(sentence(500))], 'Titre', tall, wish)

    expect(layout.photo).toBeNull()
  })

  it('is none on a page of several messages', () => {
    expect(lay([message('Santé !'), message('Oui')]).photo).toBeNull()
  })

  it('keeps a tall photograph inside its height', () => {
    const { image } = lay([message('Santé !')], { aspect: 0.5, caption: 'x' }).photo!

    expect((image.h / 100) * 210).toBeCloseTo(59, 1)
    expect(image.w / image.h).toBeCloseTo(0.5, 2)
  })

  it('is a taped print in Souvenir', () => {
    const layout = layoutPlainMessages('souvenir', [message('Santé !')], null, measure, wish)

    expect(layout.photo!.print).not.toBeNull()
  })
})

describe('two facing pages of messages (spec 53)', () => {
  const top = (layout: GuestbookPlainLayout): number =>
    layout.items[0]!.note?.frame.y ?? layout.items[0]!.text.box.y
  const short = [message('Santé !'), message('Bravo')]

  it.each(['classique', 'souvenir'] as const)(
    '%s: share the first line, the higher one',
    (style) => {
      const left = layoutPlainMessages(style, FOUR, null, measure)
      const right = layoutPlainMessages(style, short, null, measure)
      expect(top(left)).toBeLessThan(top(right))

      const [a, b] = sharedFirstLine(left, right)

      expect(top(a)).toBeCloseTo(top(left), 6)
      expect(top(b)).toBeCloseTo(top(left), 6)
      // Only the height moves: what is said, where across the page and how large stay.
      expect(b.items.map((i) => [i.text.box.x, i.text.size])).toEqual(
        right.items.map((i) => [i.text.box.x, i.text.size]),
      )
      const by = top(b) - top(right)
      for (const [at, item] of b.items.entries()) {
        expect(item.text.box.y).toBeCloseTo(right.items[at]!.text.box.y + by, 6)
        expect(item.author!.box.y).toBeCloseTo(right.items[at]!.author!.box.y + by, 6)
        if (style === 'souvenir') {
          expect(item.note!.tape.y).toBeCloseTo(right.items[at]!.note!.tape.y + by, 6)
        }
      }
    },
  )

  it('meet under the heading of the page that has one', () => {
    const headed = layoutPlainMessages('classique', short, 'Le livre d’or', measure)
    const facing = layoutPlainMessages('classique', [message('Oui', null)], null, measure)

    const [a, b] = sharedFirstLine(headed, facing)

    expect(top(a)).toBeCloseTo(top(b), 6)
    expect(top(a)).toBeGreaterThan(bottom(headed.heading!.box))
    for (const layout of [a, b]) {
      for (const box of blocks(layout).flat()) expect(bottom(box)).toBeLessThanOrEqual(100)
    }
  })

  it('stay where they are when one has no room to meet the other, or nothing to move', () => {
    const full = layoutPlainMessages('classique', [...FOUR, ...FOUR, ...FOUR], null, measure)
    const headed = layoutPlainMessages('classique', short, 'Le livre d’or', measure)
    const none: GuestbookPlainLayout = {
      heading: null,
      mark: null,
      items: [],
      align: 'left',
      photo: null,
    }

    expect(sharedFirstLine(full, headed)).toEqual([full, headed])
    expect(sharedFirstLine(none, headed)).toEqual([none, headed])
    expect(sharedFirstLine(headed, none)).toEqual([headed, none])
  })
})
