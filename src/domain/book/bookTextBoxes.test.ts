import { describe, expect, it } from 'vitest'
import type { BookStyle } from './bookOptionsV2'
import { captionLayout } from './bookCaptionLayout'
import { captionSpec, hostTextSpec } from './bookTextBoxes'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_TEMPLATES } from './bookTemplates'

const STYLES = Object.keys(BOOK_STYLE_DEFS) as BookStyle[]

describe('the boxes of the host texts (spec 47, 4.8)', () => {
  it.each(STYLES)(
    '%s has a box for the cover title and subtitle, the floor under the base size',
    (style) => {
      for (const key of ['title', 'subtitle', 'thanksTitle', 'endNote']) {
        const spec = hostTextSpec(style, key)
        expect(spec, `${style} ${key}`).not.toBeNull()
        if (spec === null) continue
        expect(spec.width).toBeGreaterThan(0)
        expect(spec.height).toBeGreaterThan(0)
        expect(spec.floor).toBeLessThanOrEqual(spec.size)
      }
    },
  )

  it('reads the chapter fields by their key, and says nothing of a box the opener does not have', () => {
    expect(hostTextSpec('noir', 'chapter:3:title')).toMatchObject({ size: 32, floor: 14 })
    expect(hostTextSpec('collection', 'chapter:0:title')!.upper).toBe(true)
    expect(hostTextSpec('planche', 'chapter:1:subtitle')).toBeNull()
    expect(hostTextSpec('gazette', 'chapter:1:subtitle')).toBeNull()
  })

  it('leaves the texts the book draws in no box of their own unmeasured', () => {
    for (const key of ['chapter:x:title', 'nonsense']) {
      expect(hostTextSpec('classique', key)).toBeNull()
    }
  })

  it('measures the back, the dedication and a page of text in the box they are drawn in', () => {
    expect(hostTextSpec('classique', 'back')).toMatchObject({ role: 'body', size: 10, floor: 9 })
    // The Gazette's back is a frame with a margin, the Riso's a line under the proof strip.
    expect(hostTextSpec('gazette', 'back')!.height).toBeGreaterThan(
      hostTextSpec('riso', 'back')!.height,
    )
    expect(hostTextSpec('noir', 'dedication')!.role).toBe('authors')
    expect(hostTextSpec('gazette', 'dedication')!.role).toBe('caption')
    expect(hostTextSpec('classique', 'dedication')).toMatchObject({ size: 15, lineGap: 4 })
    expect(hostTextSpec('souvenir', 'textPage:p4')).toMatchObject({ role: 'body', size: 12 })
    expect(hostTextSpec('classique', 'textPage:p4')!.height).toBeCloseTo(
      (BOOK_TEMPLATES.textPage.texts[1]!.h / 100) * (210 * (72 / 25.4)),
    )
  })

  it('takes the end note at the style own smallest body size', () => {
    expect(hostTextSpec('souvenir', 'endNote')!.floor).toBe(BOOK_STYLE_DEFS.souvenir.minBodySize)
    expect(hostTextSpec('classique', 'endNote')!.lineGap).toBe(3)
    // The Gazette's line sits between its rule and its notes: a shorter room than the plain pages'.
    expect(hostTextSpec('gazette', 'endNote')!.height).toBeLessThan(
      hostTextSpec('classique', 'endNote')!.height,
    )
  })

  it('shapes the thanks heading per style', () => {
    expect(hostTextSpec('collection', 'thanksTitle')).toMatchObject({ size: 18, floor: 12 })
    expect(hostTextSpec('riso', 'thanksTitle')!.height).toBeLessThan(
      hostTextSpec('gazette', 'thanksTitle')!.height,
    )
  })
})

describe('the box of a caption', () => {
  const box = { w: 100, h: 20 }
  it.each(STYLES)('%s: a box in points under the base size', (style) => {
    const spec = captionSpec(style, 'single', 0, box)
    expect(spec.width).toBeGreaterThan(0)
    expect(spec.height).toBeGreaterThan(0)
    expect(spec.floor).toBeLessThanOrEqual(spec.size)
  })

  it('draws the bar of a page of several photographs smaller than the line under a single one', () => {
    const bar = captionSpec(
      'classique',
      'grid4',
      0,
      captionLayout('classique', 'grid4', 0, true).caption!,
    )
    const under = captionSpec(
      'classique',
      'single',
      0,
      captionLayout('classique', 'single', 0, true).caption!,
    )
    expect(bar).toMatchObject({ size: 7, floor: 5 })
    expect(bar.height).toBeCloseTo(10, 9)
    expect(under).toMatchObject({ size: 11, floor: 7 })
  })

  it('uses the pen of the Album noir, bigger on a large photograph', () => {
    const at = (template: 'single' | 'grid4') =>
      captionSpec('noir', template, 0, captionLayout('noir', template, 0, true).caption!)
    expect(at('single').role).toBe('caption')
    expect(at('single').size).toBe(15)
    expect(at('grid4').size).toBe(10)
  })

  it('gives a caption only the room the drawing leaves it under the byline, the chip or the sticker', () => {
    const at = (style: BookStyle) =>
      captionSpec(style, 'single', 0, captionLayout(style, 'single', 0, true).caption!)
    expect(at('gazette').height).toBeCloseTo(30, 9)
    expect(at('planche').height).toBeCloseTo(26, 9)
    expect(at('riso').height).toBeCloseTo(26, 9)
    expect(at('collection').height).toBeCloseTo(22, 9)
    expect(
      captionSpec('planche', 'grid4', 0, captionLayout('planche', 'grid4', 0, true).caption!)
        .height,
    ).toBeCloseTo(16, 9)
  })

  it('keeps the faces of the other styles', () => {
    const at = (style: BookStyle) =>
      captionSpec(style, 'single', 0, captionLayout(style, 'single', 0, true).caption!)
    expect(at('gazette')).toMatchObject({ size: 12.5, floor: 8 })
    expect(at('planche')).toMatchObject({ role: 'body', size: 11, floor: 6 })
    expect(at('riso')).toMatchObject({ role: 'title', size: 18, floor: 9 })
    expect(captionSpec('collection', 'single', 0, { w: 100, h: 20 })).toMatchObject({
      size: 11,
      floor: 7,
    })
  })
})

describe('the Riso doubled titles (spec 47, 4.8)', () => {
  const MM = 72 / 25.4
  it('the cover and the chapter opener are the boxes and sizes drawDuotoneCover and drawDuotoneChapter use', () => {
    const cover = hostTextSpec('riso', 'title')!
    expect(cover).toMatchObject({
      role: 'title',
      size: 52,
      floor: 12,
      doubled: { big: 52, small: 28 },
    })
    expect(cover.width).toBeCloseTo(182 * MM, 9)
    expect(cover.height).toBeCloseTo(56 * MM, 9)
    const chapter = hostTextSpec('riso', 'chapter:2:title')!
    expect(chapter).toMatchObject({
      role: 'title',
      size: 56,
      floor: 12,
      doubled: { big: 56, small: 38 },
    })
    expect(chapter.width).toBeCloseTo(182 * MM, 9)
    expect(chapter.height).toBeCloseTo(44 * MM, 9)
  })

  it('no other style has a doubled title', () => {
    for (const style of STYLES.filter((s) => s !== 'riso'))
      expect(hostTextSpec(style, 'title')!.doubled, style).toBeUndefined()
  })
})

describe('the signature of a dedication and the title of a page of text (spec 47, 4.8)', () => {
  it.each(STYLES)('%s: both have a box, a size and a floor read off the drawing', (style) => {
    const signature = hostTextSpec(style, 'dedicationSignature')!
    const loud = BOOK_STYLE_DEFS[style].loud
    expect(signature).toMatchObject({
      role: 'authors',
      size: Math.max(11, BOOK_STYLE_DEFS[style].minBodySize),
    })
    expect(signature.kicker === true).toBe(loud)
    expect(signature.width).toBeCloseTo(
      (BOOK_TEMPLATES.dedication.texts[1]!.w / 100) * 595.2755905511812,
      6,
    )
    const title = hostTextSpec(style, 'textPageTitle:p1')!
    expect(title).toMatchObject({ role: 'title', size: loud ? 30 : 22, floor: 14 })
    expect(title.height).toBeCloseTo(
      (BOOK_TEMPLATES.textPage.texts[0]!.h / 100) * 595.2755905511812,
      6,
    )
  })
})

describe('the boxes of the covers and openers the host chose (spec 49, PR 2)', () => {
  it('keeps the style’s own box when the choice is what the style draws', () => {
    expect(hostTextSpec('noir', 'title', { cover: 'cloth', chapterOpener: 'glassine' })).toEqual(
      hostTextSpec('noir', 'title'),
    )
  })

  it('measures a cover in the box of the cover that was chosen, not of the style', () => {
    const plain = hostTextSpec('noir', 'title')!
    const big = hostTextSpec('noir', 'title', { cover: 'typeBig', chapterOpener: 'glassine' })!
    expect(big.size).toBe(110)
    expect(big.height).toBeGreaterThan(plain.height)
    expect(
      hostTextSpec('noir', 'title', { cover: 'cahier', chapterOpener: 'glassine' })!.width,
    ).toBeCloseTo(95 * (72 / 25.4))
  })

  // Spec 53, P11: the picked cover keeps its old drawing, so it keeps the old boxes, not those of the redesigned styles.
  it.each([
    ['plain', 32, 24, 12],
    ['cloth', 40, 20 * (72 / 25.4), 13],
    ['roll', 36, 14 * (72 / 25.4), 12],
  ] as const)(
    'measures a picked %s cover as it is still drawn',
    (cover, size, height, dateSize) => {
      const look = { cover, chapterOpener: 'bandeau' as const }

      expect(hostTextSpec('magazine', 'title', look)).toMatchObject({ size, floor: 14 })
      const date = hostTextSpec('magazine', 'subtitle', look)!
      expect(date.size).toBe(dateSize)
      expect(date.height).toBeCloseTo(height)
    },
  )

  it('borrows the whole box of another style for a cover that style still draws the same', () => {
    expect(hostTextSpec('noir', 'title', { cover: 'masthead', chapterOpener: 'glassine' })).toEqual(
      hostTextSpec('gazette', 'title'),
    )
  })

  it.each(['hour', 'tab'] as const)('measures a chapter in the box of the %s opener', (opener) => {
    const spec = hostTextSpec('planche', 'chapter:0:title', {
      cover: 'roll',
      chapterOpener: opener,
    })!
    expect(spec.role).toBe('title')
    expect(spec.size).toBe(40)
    expect(
      hostTextSpec('planche', 'chapter:0:subtitle', { cover: 'roll', chapterOpener: opener }),
    ).not.toBeNull()
  })
})

describe('a borrowed or typed box keeps the style’s own body minimum (spec 49, PR 2)', () => {
  it('lifts the floor of body text to the style’s minBodySize, and leaves titles alone', () => {
    const min = BOOK_STYLE_DEFS.noir.minBodySize
    const sub = hostTextSpec('noir', 'subtitle', { cover: 'typeBig', chapterOpener: 'glassine' })!
    expect(sub.floor).toBe(Math.max(9, min))
    expect(
      hostTextSpec('noir', 'title', { cover: 'typeBig', chapterOpener: 'glassine' })!.floor,
    ).toBe(14)
  })
})

describe('an opener that is the style’s own keeps its box (spec 49, PR 2)', () => {
  it('measures a chapter of noir with the glassine opener as it measured it before any choice', () => {
    expect(
      hostTextSpec('noir', 'chapter:0:title', { cover: 'cloth', chapterOpener: 'glassine' }),
    ).toEqual(hostTextSpec('noir', 'chapter:0:title'))
  })
})

describe('an opener borrowed from another style (spec 49, PR 2)', () => {
  it('measures a chapter in the box of the style that draws that opener', () => {
    expect(
      hostTextSpec('classique', 'chapter:0:title', { cover: 'plain', chapterOpener: 'bandeau' }),
    ).toEqual(hostTextSpec('gazette', 'chapter:0:title'))
  })
})
