import { describe, expect, it } from 'vitest'
import { captionLayout } from '../../../../domain/book/bookCaptionLayout'
import { BOOK_STYLES } from '../../../../domain/book/bookOptionsV2'
import { slotForStyle } from '../../../../domain/book/bookSlots'
import { BOOK_STYLE_DEFS } from '../../../../domain/book/bookStyles'
import { BOOK_TEMPLATES } from '../../../../domain/book/bookTemplates'
import { album, drawAll, renderInputOf } from '../testing/renderFixtures'
import { TRIM_PT } from './context'

const CAPTION = 'Le gâteau, enfin'

/**
 * Spec 47, 4.3: the drawing, the preview and the proof read one function. Every style is drawn with a caption on every
 * photograph and the boxes its captions were written in are held against `captionLayout`'s: a style that went back to
 * its own constants (or a layout that drifted from the drawing) fails here, whichever page it happens on.
 */
describe('the captions the PDF writes are the boxes captionLayout says', () => {
  it.each(BOOK_STYLES)('%s', async (style) => {
    const input = await renderInputOf({
      photos: album(40, (i) => (i < 3 ? 4 : 0)),
      options: { style },
      captions: (i) => (i % 3 === 1 ? null : CAPTION),
      author: 'Léa',
    })
    const pages = await drawAll(input)
    const def = BOOK_STYLE_DEFS[style]
    let checked = 0
    for (const [i, plan] of input.plan.pages.entries()) {
      const slots = BOOK_TEMPLATES[plan.template]
      // A contact sheet and a sticker page draw their photographs without a caption; a text page has none.
      // (A Gazette section's lead photograph is framed at a place of its own, not at its template's slot.)
      if (plan.template === 'chapter' || plan.slots.length === 0 || plan.template === 'contactSheet' || plan.template === 'sticker6') continue
      const name = plan.template === 'wide' ? `${i}:wideright` : `${i}:${plan.template}`
      const drawn = pages.find((p) => p.name === name)!.trace.filter((t) => t.text.startsWith(CAPTION))
      const texts = await input.pageTexts(plan)
      // La Gazette's columns quote some captions of the page facing an opening: those are not written again.
      const before = input.plan.pages[i - 1]
      const lead = before?.template === 'chapter' ? (await input.pageTexts(before)).lead : undefined
      const quoted = new Set(lead?.words.map((word) => word.photoId))
      const expected = plan.slots.flatMap((slot_, index) => {
        if (quoted.has(slot_.photoId)) return []
        const layout = captionLayout(style, plan.template, index, texts.captions[index] != null)
        if (layout.caption === null) return []
        const slot = slotForStyle(def, plan.template, index)
        return [
          {
            w: (layout.caption.w / 100) * ((slot.w / 100) * TRIM_PT * slots.span),
            h: (layout.caption.h / 100) * ((slot.h / 100) * TRIM_PT),
          },
        ]
      })

      expect(drawn, name).toHaveLength(expected.length)
      for (const [at, box] of expected.entries()) {
        expect(drawn[at]!.boxH, `${name} #${at} box height`).toBeCloseTo(box.h, 6)
        // A polaroid's text is as wide as its photograph, and a bar's as wide as the photograph shown.
        expect(drawn[at]!.w, `${name} #${at} box width`).toBeLessThanOrEqual(box.w + 1e-6)
        if (def.mount !== 'polaroid' && def.captionStyle !== 'plain') {
          expect(drawn[at]!.w, `${name} #${at} box width`).toBeCloseTo(box.w, 6)
        }
        checked += 1
      }
    }
    // Every style prints a caption somewhere in this book: the guard is not vacuous.
    expect(checked).toBeGreaterThan(0)
  })
})
