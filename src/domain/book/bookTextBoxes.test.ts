import { describe, expect, it } from 'vitest'
import type { BookStyle } from './bookOptionsV2'
import { captionLayout } from './bookCaptionLayout'
import { captionSpec, hostTextSpec } from './bookTextBoxes'
import { BOOK_STYLE_DEFS } from './bookStyles'

const STYLES = Object.keys(BOOK_STYLE_DEFS) as BookStyle[]

describe('the boxes of the host texts (spec 47, 4.8)', () => {
  it.each(STYLES)(
    '%s has a box for the cover title and subtitle, the floor under the base size',
    (style) => {
      for (const key of ['title', 'subtitle', 'thanksTitle', 'endNote']) {
        const spec = hostTextSpec(style, key)
        // The Riso doubled title is laid out by its own function: not measured here.
        if (style === 'riso' && key === 'title') {
          expect(spec).toBeNull()
          continue
        }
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

  it('leaves the texts that have no page yet unmeasured', () => {
    for (const key of ['back', 'dedication', 'textPage:p1', 'chapter:x:title', 'nonsense']) {
      expect(hostTextSpec('classique', key)).toBeNull()
    }
  })

  it('takes the end note at the style own smallest body size', () => {
    expect(hostTextSpec('souvenir', 'endNote')!.floor).toBe(BOOK_STYLE_DEFS.souvenir.minBodySize)
    expect(hostTextSpec('classique', 'endNote')!.lineGap).toBe(3)
    expect(hostTextSpec('riso', 'endNote')!.height).toBeGreaterThan(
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
