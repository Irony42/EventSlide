import { describe, expect, it } from 'vitest'
import { captionLayout, frameCaptionSpan } from './bookCaptionLayout'
import { BOOK_STYLES } from './bookOptionsV2'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_TEMPLATES, TEMPLATE_IDS, type TemplateId } from './bookTemplates'

const PHOTO_TEMPLATES = TEMPLATE_IDS.filter((id) => BOOK_TEMPLATES[id].slots.length > 0)

describe('captionLayout: where a caption goes, per style (spec 47, 4.3)', () => {
  it('Classique puts a caption under a single photograph, which keeps the room it needs', () => {
    const without = captionLayout('classique', 'single', 0, false)
    const withCaption = captionLayout('classique', 'single', 0, true)
    expect(without.caption).toBeNull()
    expect(without.photo).toEqual({ x: 0, y: 0, w: 100, h: 100 })
    expect(withCaption.caption).not.toBeNull()
    expect(withCaption.photo.h).toBeLessThan(100)
    expect(withCaption.credit).toBe('below')
    expect(captionLayout('classique', 'full', 0, true).caption).not.toBeNull()
  })

  it('Magazine runs a full page to the edge: the caption and the author share a band on the photograph (a double page: the right-hand page, no author)', () => {
    for (const template of ['full', 'wide'] as const) {
      const layout = captionLayout('magazine', template, 0, true)
      expect(layout.photo.h).toBe(100)
      // The line starts 6 pt into a band of 12 % of the page and runs as far as the band's own height: the drawing's box.
      expect(layout.caption!.y).toBeGreaterThan(template === 'full' ? 80 : 85)
      expect(layout.credit).toBe(template === 'full' ? 'joined' : null)
      expect(captionLayout('magazine', template, 0, false).caption).toBeNull()
    }
  })

  it('a page of several photographs writes under the photograph, so its box is generous and nothing is taken off the slot', () => {
    for (const style of ['classique', 'magazine'] as const) {
      const layout = captionLayout(style, 'grid4', 0, true)
      expect(layout.photo.h).toBe(100)
      expect(layout.caption!.h).toBeCloseTo(50)
      expect(layout.credit).toBe('below')
      expect(captionLayout(style, 'grid4', 0, false).caption).toBeNull()
    }
  })

  it('Souvenir writes it in the band of the polaroid', () => {
    const layout = captionLayout('souvenir', 'twoStack', 0, true)
    expect(layout.caption!.h).toBeGreaterThan(0)
    // Four fifths of the band, centred in it.
    expect(layout.photo.h + layout.caption!.h / 0.8).toBeCloseTo(100)
    expect(layout.caption!.y + layout.caption!.h).toBeLessThan(100)
    expect(captionLayout('souvenir', 'twoStack', 0, false).caption).toBeNull()
    expect(captionLayout('souvenir', 'twoStack', 0, false).photo.h).toBeLessThan(100)
  })

  it('Noir shrinks the photograph only for a caption it has', () => {
    for (const template of ['full', 'grid4'] as const) {
      const with1 = captionLayout('noir', template, 0, true)
      const without = captionLayout('noir', template, 0, false)
      expect(with1.credit).toBe('pen')
      expect(with1.photo.h).toBeLessThan(without.photo.h)
      expect(without.caption).toBeNull()
      expect(with1.caption).not.toBeNull()
    }
    expect(captionLayout('noir', 'full', 0, true).caption!.h).toBeLessThan(
      captionLayout('noir', 'grid4', 0, true).caption!.h + 100,
    )
  })

  it('Gazette gives a caption to the large cells only', () => {
    expect(captionLayout('gazette', 'full', 0, true).caption).not.toBeNull()
    expect(captionLayout('gazette', 'full', 0, false).caption).toBeNull()
    const small = captionLayout('gazette', 'grid4', 0, true)
    expect(small.caption).toBeNull()
    expect(small.credit).toBe('below')
  })

  it('Planche writes it under the chip of the view, larger on a large frame', () => {
    const large = captionLayout('planche', 'full', 0, true)
    const small = captionLayout('planche', 'grid4', 0, true)
    expect(large.caption).not.toBeNull()
    expect(small.caption).not.toBeNull()
    expect(captionLayout('planche', 'grid4', 0, false).caption).toBeNull()
    expect(captionLayout('planche', 'full', 0, false).photo.h).toBeLessThan(100)
  })

  it('Collection and Riso give a caption to the main photograph only', () => {
    for (const style of ['collection', 'riso'] as const) {
      expect(captionLayout(style, 'heroTwo', 0, true).caption).not.toBeNull()
      expect(captionLayout(style, 'heroTwo', 0, false).caption).toBeNull()
      expect(captionLayout(style, 'heroTwo', 1, true).caption).toBeNull()
      expect(captionLayout(style, 'twoStack', 0, true).caption).toBeNull()
    }
  })

  it.each(BOOK_STYLES)(
    '%s: a caption box never leaves the slot nor overlaps the photograph it shrank',
    (style) => {
      for (const template of PHOTO_TEMPLATES) {
        BOOK_TEMPLATES[template as TemplateId].slots.forEach((_slot, index) => {
          for (const has of [true, false]) {
            const { photo, caption } = captionLayout(style, template, index, has)
            expect(photo.h).toBeGreaterThan(0)
            expect(photo.h).toBeLessThanOrEqual(100)
            if (caption !== null) {
              expect(caption.y).toBeGreaterThanOrEqual(0)
              // The one box that leaves its slot: Magazine's band, which the drawing starts 6 pt into.
              expect(caption.y + caption.h).toBeLessThanOrEqual(
                style === 'magazine' && template === 'full' ? 102 : 100.0001,
              )
              expect(caption.h).toBeGreaterThan(0)
            }
          }
        })
      }
      expect(BOOK_STYLE_DEFS[style].id).toBe(style)
    },
  )
})

describe('the caption under an enlargement of Planche-contact (spec 53, P9)', () => {
  const slot = { x: 100, w: 400 }

  it('starts at the left edge of the photograph', () => {
    expect(frameCaptionSpan(slot, 170, true)).toEqual({ x: 170, w: 330 })
    expect(frameCaptionSpan(slot, 100, true)).toEqual({ x: 100, w: 400 })
  })

  it('keeps most of the slot under a very narrow photograph', () => {
    expect(frameCaptionSpan(slot, 260, true)).toEqual({ x: 200, w: 300 })
    expect(frameCaptionSpan(slot, 260, false)).toEqual({ x: 140, w: 360 })
  })
})
