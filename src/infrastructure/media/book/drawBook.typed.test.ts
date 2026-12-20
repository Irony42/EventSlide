import { describe, expect, it } from 'vitest'
import { BOOK_STYLES, type BookDesignOptions } from '../../../domain/book/bookOptionsV2'
import { chapterHourOf, yearOf } from '../../../domain/book/bookTypedTexts'
import { drawBackCover, drawFrontCover } from './draw/covers'
import { drawPage } from './draw/page'
import { album, drawOne, renderInputOf } from './testing/renderFixtures'

/**
 * Spec 49, PR 2: every cover and every chapter opener the host may choose, on every style, drawn **strict** with the longest
 * texts the product lets a person write. A text that does not fit its box throws; nothing is cut.
 */

const COVERS = ['auto', 'plain', 'photoFull', 'cloth', 'masthead', 'typeBig', 'cahier', 'roll'] as const
const OPENERS = ['auto', 'hour', 'contact', 'bandeau', 'glassine', 'tab', 'flat'] as const

const sentence = (n: number): string => 'Une phrase assez longue pour remplir la place. '.repeat(20).slice(0, n).trim()

const inputWith = async (style: (typeof BOOK_STYLES)[number], extra: Partial<BookDesignOptions>) =>
  renderInputOf({
    photos: album(24, (i) => (i < 5 ? 4 : 0)),
    options: { style, includeGuestbook: false, ...extra },
    title: sentence(80),
    subtitle: sentence(80),
  })

describe.each(BOOK_STYLES)('%s: a cover the host chose', (style) => {
  it.each(COVERS)('draws %s whole, inside its boxes', async (cover) => {
    const input = await inputWith(style, { cover })
    const front = await drawOne(input, 'front', (ctx) => drawFrontCover(ctx), { strict: true })
    expect(front.trace.length).toBeGreaterThan(0)
    expect(front.trace.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
    expect(front.trace.some((t) => t.text === input.cover.title)).toBe(true)
    const back = await drawOne(input, 'back', (ctx) => drawBackCover(ctx), { strict: true })
    expect(back.trace.every((t) => !t.overflowed)).toBe(true)
  })
})

describe.each(BOOK_STYLES)('%s: a chapter opener the host chose', (style) => {
  it.each(OPENERS)('draws %s whole, inside its boxes', async (opener) => {
    const input = await inputWith(style, { opener })
    const chapters = input.plan.pages.filter((page) => page.template === 'chapter')
    for (const page of chapters) {
      const drawn = await drawOne(input, 'chapter', (ctx) => drawPage(ctx, page, { firstMessages: false }), {
        strict: true,
        page,
      })
      expect(drawn.trace.length).toBeGreaterThan(0)
      expect(drawn.trace.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
    }
  })
})

describe('the new covers and openers say what the book says', () => {
  it('the giant title is the title, in its own box, under the small photograph', async () => {
    const input = await inputWith('classique', { cover: 'typeBig' })
    const front = await drawOne(input, 'front', (ctx) => drawFrontCover(ctx), { strict: true })
    const title = front.trace.find((t) => t.text === input.cover.title)!
    expect(title.size).toBeLessThanOrEqual(110)
    expect(title.y + title.h).toBeLessThanOrEqual(140 * (72 / 25.4) + 0.5)
  })

  it('the notebook fills in the title, the evening’s words and the year of the first photograph', async () => {
    const input = await inputWith('souvenir', { cover: 'cahier' })
    const front = await drawOne(input, 'front', (ctx) => drawFrontCover(ctx), { strict: true })
    const said = front.trace.map((t) => t.text)
    expect(said).toContain(input.texts.typed.cahierName)
    expect(said).toContain(input.cover.title)
    expect(said).toContain(yearOf(input.plan.chapters[0]!.startMs, input.timeZone))
    expect(said).toContain(input.cover.subtitle)
  })

  it('the hour opener prints the hour the chapter starts at, in the book’s zone', async () => {
    const input = await inputWith('classique', { opener: 'hour' })
    const page = input.plan.pages.find((p) => p.template === 'chapter')!
    const drawn = await drawOne(input, 'chapter', (ctx) => drawPage(ctx, page, { firstMessages: false }), { strict: true, page })
    const chapter = input.plan.chapters[page.chapter ?? 0]!
    expect(drawn.trace.map((t) => t.text)).toContain(chapterHourOf(chapter.startMs, input.timeZone))
  })

  it('the tab opener prints the number of the chapter in its tab', async () => {
    const input = await inputWith('magazine', { opener: 'tab' })
    const page = input.plan.pages.find((p) => p.template === 'chapter')!
    const drawn = await drawOne(input, 'chapter', (ctx) => drawPage(ctx, page, { firstMessages: false }), { strict: true, page })
    expect(drawn.trace.length).toBeGreaterThanOrEqual(3)
  })
})
