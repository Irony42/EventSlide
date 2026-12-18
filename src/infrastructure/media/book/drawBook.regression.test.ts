import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { BookStyle } from '../../../domain/book/bookOptionsV2'
import { makeMessage } from '../../../domain/book/testing/bookFixtures'
import { drawFrontCover } from './drawBook'
import { album, drawAll, drawOne, renderInputOf, type DrawnPage } from './testing/renderFixtures'

/**
 * The seam of spec 46 (B1) moved every `style.id ===` of the renderer into a field of the style.
 * This is the proof that the three styles that already exist draw what they drew before: for every
 * page of a book of 28 photographs (hearts, captions, missions, a guest book, a closing page) and for
 * both covers, the text boxes the renderer traced and a digest of everything the page wrote that is
 * not an image (text, rules, shapes, fonts) are pinned in the snapshot, which was recorded on the
 * code **before** the seam. A photograph's own bytes come from `sharp` and are left out on purpose.
 */

/** The page's streams that are not an image, with what changes from one run to the next removed. */
export const drawnDigest = (pdf: Buffer): string => {
  const source = pdf.toString('latin1')
  const hash = createHash('sha256')
  for (const match of source.matchAll(/<<((?:(?!>>\nstream)[\s\S])*?)>>\nstream\n([\s\S]*?)\nendstream/g)) {
    const dictionary = String(match[1])
    if (/\/Subtype\s*\/Image/.test(dictionary) || /\/Filter/.test(dictionary) === true) continue
    hash.update(String(match[2]).replace(/\/I\d+/g, '/I'), 'latin1')
  }
  return hash.digest('hex').slice(0, 16)
}

const round = (n: number): number => Math.round(n * 100) / 100

export const summary = (pages: readonly DrawnPage[]) =>
  pages.map((page) => ({
    page: page.name,
    digest: drawnDigest(page.pdf),
    images: (page.pdf.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length,
    texts: page.trace.map((t) => [t.text.slice(0, 40), round(t.x), round(t.y), round(t.w), round(t.h), t.size]),
  }))

/** The styles that existed before spec 46: a style added since has its own tests, and its fonts are not pinned here. */
const FIRST_THREE = ['classique', 'magazine', 'souvenir'] as const

/**
 * A whole book of 28 photographs is drawn page by page in one test: a few seconds alone, more on a loaded CI runner,
 * where the default 10 s ran out (18/12). The time allowed is not what the test proves.
 */
const WHOLE_BOOK_MS = 60_000

const SETUP = async (style: BookStyle) => {
  const messages = [1, 2, 3, 4, 5].map((n) => makeMessage({ n, length: n === 1 ? 500 : 100 }))
  return renderInputOf({
    photos: album(28, (i) => (i < 5 ? 4 : 0)),
    messages,
    options: { style, includeGuestbook: true },
    captions: (i) => (i % 2 === 0 ? 'Le gâteau, enfin' : null),
    missions: (i) => (i % 3 === 0 ? 'Le selfie le plus drôle' : null),
  })
}

describe('the three first styles draw what they drew before the seam (spec 46, B1)', () => {
  it.each(FIRST_THREE)('%s: every page keeps its text boxes and its drawing', async (style) => {
    const pages = await drawAll(await SETUP(style))

    expect(pages.length).toBeGreaterThan(10)
    expect(summary(pages)).toMatchSnapshot()
  }, WHOLE_BOOK_MS)

  it('is not blind: a different margin gives a different digest', async () => {
    const first = await drawOne(await SETUP('classique'), 'front', (ctx) => drawFrontCover(ctx))
    const other = await drawOne(await SETUP('magazine'), 'front', (ctx) => drawFrontCover(ctx))

    expect(drawnDigest(first.pdf)).not.toBe(drawnDigest(other.pdf))
  })
})
