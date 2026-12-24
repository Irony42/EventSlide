import { describe, expect, it } from 'vitest'
import { keepPunctuationWithWord } from '../../../../domain/book/bookPunctuation'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import { album, drawOne, renderInputOf } from '../testing/renderFixtures'
import { underGridOf } from './gridCaption'
import { drawPhoto } from './photos'

const TRIM_PT = (210 * 72) / 25.4

/** The hour as `creditLineOf` writes it: its spaces do not break. */
const hour = (text: string): string => text.replaceAll(' ', String.fromCharCode(0xa0))

interface Words {
  readonly caption?: string | null
  readonly author?: string | null
  readonly mission?: string | null
  readonly time?: string | null
}

/** The first page of several photographs of a book, its first cell drawn with these words on every one. */
const drawCell = async (style: 'classique' | 'magazine' | 'souvenir' | 'noir', words: Words) => {
  const photos = album(8)
  const input = await renderInputOf({ photos, options: { style } })
  // A page of four of its own: what the book composes is not the subject.
  const page: PlanPage = {
    template: 'grid4',
    slots: photos.slice(1, 5).map((photo) => ({ photoId: photo.id })),
  }
  let under: ReturnType<typeof underGridOf> = null
  const drawn = await drawOne(
    input,
    'grid',
    (ctx) => {
      const each = <T>(value: T) => page.slots.map(() => value)
      under = underGridOf(
        {
          ...ctx,
          texts: {
            ...ctx.texts,
            captions: each(words.caption ?? null),
            authors: each(words.author ?? null),
            missions: each(words.mission ?? null),
            times: each(words.time ?? ''),
          },
        },
        page,
      )
      return drawPhoto(ctx, page.slots[0]!.photoId, page.template, 0, {
        caption: words.caption ?? null,
        author: words.author ?? null,
        mission: words.mission ?? null,
        time: words.time ?? null,
        hearts: 0,
        ...(under === null ? {} : { under: under[0]! }),
      })
    },
    { page },
  )
  return { ...drawn, input, under: under as ReturnType<typeof underGridOf>, page }
}

describe('the words of a photograph on a page of several, in Classique and Magazine (spec 53, P9)', () => {
  it('writes the caption, then the name and hour, under the photograph and never on it', async () => {
    const { trace, ornaments } = await drawCell('classique', {
      caption: 'La table 4',
      author: 'Karim',
      time: '17 h 38',
    })
    const photo = ornaments.find((o) => o.kind === 'print')!
    const caption = trace.find((t) => t.text === 'La table 4')!
    const credit = trace.find((t) => t.text === `Karim, ${hour('17 h 38')}`)!

    expect(ornaments.map((o) => o.kind)).not.toContain('bar')
    expect(caption.y).toBeGreaterThanOrEqual(photo.y + photo.h)
    expect(credit.y).toBeGreaterThanOrEqual(caption.y + caption.h)
    expect(caption.size).toBeGreaterThanOrEqual(9)
    expect(credit.size).toBeGreaterThanOrEqual(9)
  })

  it('keeps the longest caption whole, inside its cell and above the page number line', async () => {
    const long = 'Une très longue légende écrite par un invité bavard. '.repeat(3).slice(0, 140)
    const { trace, under, page } = await drawCell('magazine', {
      caption: long,
      author: 'Jean-Baptiste de La Rochefoucauld',
      time: '23 h 02',
    })
    const last = trace.at(-1)!

    expect(trace.map((t) => t.text)).toContain(long)
    expect(trace.every((t) => !t.overflowed && t.size >= 9)).toBe(true)
    const cell = under![0]!
    expect(cell.photo.h).toBeGreaterThan(0)
    expect(last.y + last.h).toBeLessThanOrEqual(0.92 * TRIM_PT)
    expect(page.slots.length).toBeGreaterThan(1)
  })

  it('keeps the shape of the slot, so the crop of the photograph does not change', async () => {
    const { under } = await drawCell('classique', { caption: 'Santé !', time: '18 h 00' })
    const bare = await drawCell('classique', { time: '18 h 00' })
    const [withWords, without] = [under![0]!.photo, bare.under![0]!.photo]
    // The slot of a grid of four is square.
    expect(withWords.w / withWords.h).toBeCloseTo(without.w / without.h)
    expect(withWords.h).toBeLessThan(without.h)
  })

  it('writes the hour alone when the host hides the names', async () => {
    const { trace } = await drawCell('classique', { time: '18 h 12' })

    expect(trace.map((t) => t.text)).toEqual([hour('18 h 12')])
  })

  it('writes the mission under a Magazine photograph that has no caption, and the caption before it', async () => {
    const without = await drawCell('magazine', { mission: 'Un toast avec votre table' })
    const captioned = await drawCell('magazine', {
      caption: 'Santé !',
      mission: 'Un toast avec votre table',
    })

    expect(without.trace.some((t) => t.text.includes('Un toast avec votre table'))).toBe(true)
    expect(captioned.trace.map((t) => t.text)).toContain(keepPunctuationWithWord('Santé !'))
    expect(captioned.trace.some((t) => t.text.includes('toast'))).toBe(false)
  })
})

describe('the first name on a Souvenir print (spec 53, P9)', () => {
  it('writes it in the white margin, at 9 pt at least, under the caption', async () => {
    const { trace, ornaments } = await drawCell('souvenir', {
      caption: 'La table 4',
      author: 'Karim',
    })
    const frame = ornaments.find((o) => o.kind === 'polaroid')!
    const photo = ornaments.find((o) => o.kind === 'print')!
    const caption = trace.find((t) => t.text === 'La table 4')!
    const name = trace.find((t) => t.text === 'Karim')!

    expect(name.size).toBeGreaterThanOrEqual(9)
    expect(name.y).toBeGreaterThanOrEqual(caption.y + caption.h - 0.5)
    expect(name.y + name.h).toBeLessThanOrEqual(frame.y + frame.h + 0.5)
    expect(name.y).toBeGreaterThan(photo.y + photo.h - 0.5)
  })

  it.each([
    ['Marie-Wilhelmine Von Hohenzollern-Mayer '.repeat(2).trim(), 'La table 4'],
    ['W'.repeat(40), 'La table 4'],
    ['W'.repeat(40), null],
  ])('keeps a long name inside the frame, whole and unshrunk under 9 pt: %s', async (author, caption) => {
    const { trace, ornaments } = await drawCell('souvenir', { caption, author })
    const frame = ornaments.find((o) => o.kind === 'polaroid')!
    const photo = ornaments.find((o) => o.kind === 'print')!
    const lines = trace.filter((t) => t.text !== caption)

    expect(lines.length).toBeGreaterThan(1)
    expect(lines.map((t) => t.text).join('').replaceAll(' ', '')).toBe(author.replaceAll(' ', ''))
    for (const line of lines) {
      expect(line.overflowed).toBe(false)
      expect(line.size).toBeGreaterThanOrEqual(9)
      expect(line.y).toBeGreaterThan(photo.y + photo.h - 0.5)
      expect(line.y + line.h).toBeLessThanOrEqual(frame.y + frame.h + 0.5)
    }
  })

  it('writes no name when the host hides them, and leaves the band as it was', async () => {
    const hidden = await drawCell('souvenir', { caption: 'La table 4' })
    const shown = await drawCell('souvenir', { caption: 'La table 4', author: 'Karim' })
    const height = (of: typeof hidden) => of.ornaments.find((o) => o.kind === 'print')!.h

    expect(hidden.trace.map((t) => t.text)).toEqual(['La table 4'])
    expect(height(hidden)).toBeGreaterThan(height(shown))
  })
})

describe('the gel pen of Album noir (spec 53, P9)', () => {
  it('stays readable however long the caption is', async () => {
    const caption = 'Les invités ont dansé jusqu’au petit matin. '.repeat(8).trim()
    const { trace } = await drawCell('noir', { caption })

    expect(Math.min(...trace.map((t) => t.size))).toBeGreaterThanOrEqual(10)
  })
})
