import { describe, expect, it } from 'vitest'
import PAGE_CSS from './GuestUploadPage.module.css?raw'
import ROW_CSS from './components/CaptionSendRow.module.css?raw'
import PICKER_CSS from './components/PhotoPicker.module.css?raw'
import MINE_CSS from './components/MyPhotos.module.css?raw'
import QUEUE_CSS from './components/UploadQueue.module.css?raw'
import ROLL_CSS from './components/GuestRoll.module.css?raw'
import MESSAGES_CSS from './components/MyMessages.module.css?raw'
import ERASE_CSS from './components/EraseEverything.module.css?raw'
import FIELD_CSS from '../../design-system/components/Field.module.css?raw'
import TOKENS_CSS from '../../design-system/tokens.css?raw'
import SHEET_CSS from '../../design-system/sheet.module.css?raw'
import DESIGN_SYSTEM_MD from '../../../../docs/DESIGN-SYSTEM.md?raw'

/**
 * What the guest screen's stylesheets promise a phone that is small, or set to large text.
 *
 * jsdom has no layout, so the geometry itself is `tests/e2e/journeys/guest-upload-pane.spec.ts`'s
 * (the pane's share of the screen, and no sideways scroll at 320 px with text at 200%). What is
 * checked here is the one-line rule each of those rests on, so that taking it out fails in the
 * fast ring and names the rule rather than a number.
 */

const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** The declarations of the first rule whose selector is exactly `selector`. */
const declarationsOf = (css: string, selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')
  const rule = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(withoutComments(css))
  if (rule === null) throw new Error(`no rule for ${selector}`)
  return rule[1] ?? ''
}

describe('a guest on the narrowest phone, or with large text', () => {
  it('sets the carton titles with hyphenation and balanced lines, for a language of long words', () => {
    // A long German word broke mid-word without a hyphen.
    expect(declarationsOf(PAGE_CSS, '.title')).toMatch(/hyphens:\s*auto/)
  })

  it('puts the quiet text buttons on the cards’ content edge', () => {
    expect(declarationsOf(MESSAGES_CSS, '.row > .bare')).toMatch(/padding-inline:\s*0/)
    expect(declarationsOf(ERASE_CSS, '.root > .button')).toMatch(/padding-inline:\s*0/)
  })

  it('sizes the "arrived" sentence to itself, so the buttons wrap under it only when it cannot fit', () => {
    // Squeezed between the seal and "Détails", the carton-sized sentence broke one word a line.
    expect(declarationsOf(QUEUE_CSS, '.liveDone')).toMatch(/flex:\s*1 0 auto/)
    expect(declarationsOf(QUEUE_CSS, '.liveDone')).toMatch(/max-inline-size:\s*100%/)
    expect(declarationsOf(QUEUE_CSS, '.doneLine')).toMatch(/hyphens:\s*auto/)
  })

  it('lets the two links under the pane wrap instead of forcing one line wider than the screen', () => {
    // The ghost buttons' own rule is `white-space: nowrap`; the page's has to beat it.
    const rule = declarationsOf(PAGE_CSS, '.foot > .noticeLink')

    expect(rule).toMatch(/white-space:\s*normal/)
    expect(rule).toMatch(/max-inline-size:\s*100%/)
  })

  it('lets the caption field shrink beside the send button, and the words under it wrap', () => {
    // A grid column of `1fr` is at least as wide as its content: the field would push the
    // seal off a 320 px screen at a guest's own text size.
    expect(declarationsOf(ROW_CSS, '.row')).toMatch(
      /grid-template-columns:\s*minmax\(0,\s*1fr\) auto/,
    )
    expect(declarationsOf(ROW_CSS, '.label')).toMatch(/overflow-wrap:\s*anywhere/)
    expect(declarationsOf(ROW_CSS, '.label')).toMatch(/max-inline-size:\s*100%/)
  })

  it('sizes the empty caption field on an unseen copy of its placeholder, boxed like it', () => {
    // WebKit's own sizing forgets the padding and cuts the last line of the question.
    expect(declarationsOf(ROW_CSS, '.field [data-caption-sizer]')).toMatch(/display:\s*grid/)
    const copy = declarationsOf(ROW_CSS, '.field [data-placeholder]::after')
    expect(copy).toMatch(/content:\s*attr\(data-placeholder\)/)
    expect(copy).toMatch(/visibility:\s*hidden/)
    for (const shared of [
      /padding: var\(--space-2\) var\(--space-3\)/,
      /line-height: var\(--leading-snug\)/,
    ]) {
      expect(copy).toMatch(shared)
    }
  })

  it('keeps the round send button at least a thumb wide, from tokens', () => {
    expect(declarationsOf(ROW_CSS, '.send')).toMatch(
      /inline-size:\s*calc\(var\(--touch-min\) \+ var\(--space-2\)\)/,
    )
  })

  it('stacks the photo pickers when two no longer fit, and does not size them as two fixed columns', () => {
    const rule = declarationsOf(PICKER_CSS, '.picker')

    expect(rule).toMatch(
      /grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(min\(100%,\s*var\(--tile-min-width\)\)/,
    )
    expect(rule).not.toMatch(/grid-template-columns:\s*1fr 1fr/)
  })

  it('lets the badge of a field label drop under a long label instead of past the screen', () => {
    expect(declarationsOf(FIELD_CSS, '.label')).toMatch(/flex-wrap:\s*wrap/)
  })

  it('lets a row of the queue wrap its thumbnail, name and controls', () => {
    expect(declarationsOf(QUEUE_CSS, '.item')).toMatch(/flex-wrap:\s*wrap/)
  })

  it('declares the narrowest side-by-side tile as a design token, and the docs say the same', () => {
    const declared = (css: string) => /--tile-min-width:\s*([0-9.]+rem);/.exec(css)?.[1]

    expect(declared(TOKENS_CSS)).toBeDefined()
    expect(declared(DESIGN_SYSTEM_MD)).toBe(declared(TOKENS_CSS))
  })

  it('holds a pane with nothing in it to a spacing that fits two fifths of a phone', () => {
    // Not the share itself (that is a measurement), but the three spacings it was measured with:
    // a maintainer who puts the old ones back moves the pane past 40% before any test of a
    // photograph notices.
    expect(declarationsOf(PAGE_CSS, '.composer')).toMatch(/gap:\s*var\(--space-3\)/)
    expect(declarationsOf(PAGE_CSS, '.composer')).toMatch(/padding:\s*var\(--space-3\)/)
    expect(declarationsOf(PICKER_CSS, '.picker .tile')).toMatch(/padding-block:\s*var\(--space-3\)/)
    // The glyph sits left of the word (spec 42): over it, the tiles are a third taller.
    expect(declarationsOf(PICKER_CSS, '.picker .tile')).toMatch(/flex-direction:\s*row/)
  })

  it('lets the summary line wrap, with its sentence on one line and its buttons on the next', () => {
    expect(declarationsOf(QUEUE_CSS, '.head')).toMatch(/flex-wrap:\s*wrap/)
    expect(declarationsOf(QUEUE_CSS, '.actions')).toMatch(/flex-wrap:\s*wrap/)
    expect(declarationsOf(QUEUE_CSS, '.actions > button')).toMatch(/white-space:\s*normal/)
    expect(declarationsOf(QUEUE_CSS, '.actions > button')).toMatch(/overflow-wrap:\s*anywhere/)
  })

  it('really hides the rows when the batch has arrived: the list is a flex box, which beats [hidden]', () => {
    expect(declarationsOf(QUEUE_CSS, '.list')).toMatch(/display:\s*flex/)
    expect(declarationsOf(QUEUE_CSS, '.list[hidden]')).toMatch(/display:\s*none/)
  })

  it('flashes the new photos only for someone who has not asked for less motion, from tokens', () => {
    const css = withoutComments(MINE_CSS)
    const flash = /@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?\n\})/.exec(css)

    expect(flash?.[1]).toMatch(/\.photo\[data-highlight\]\s*\{[^}]*animation:[^;}]*sent-flash/)
    // The flash is a paint (a ring), never a size or a position: the list must not move under a thumb.
    const frames = /@keyframes sent-flash\s*\{([\s\S]*?\n\})/.exec(css)?.[1] ?? ''
    expect(frames).toMatch(/box-shadow:\s*0 0 0 var\(--space-1\) var\(--accent\)/)
    expect(frames).not.toMatch(/(?:width|height|margin|padding|top|left|inset)\s*:/)
    // Nothing outside the media query starts it.
    expect(css.replace(flash?.[0] ?? '', '')).not.toMatch(/animation:[^;}]*sent-flash/)
    // And no raw colour or length: tokens only.
    expect(frames).not.toMatch(/#[0-9a-f]{3,8}|\b\d+(?:px|rem|ms)\b/i)
  })
})

describe('the pinned pane reads as a raised layer, and only while it is pinned', () => {
  it('wears the sheet elevation by default, which is the pinned state', () => {
    expect(declarationsOf(PAGE_CSS, '.composer')).toMatch(
      /--sheet-lift:\s*var\(--elevation-sheet\)/,
    )
  })

  it.each(['.composer[data-oversized]', '.composer[data-gated]'])(
    'sheds the elevation when %s drops the pane into the flow',
    (selector) => {
      const rule = declarationsOf(PAGE_CSS, selector)

      expect(rule).toMatch(/position:\s*static/)
      expect(rule).toMatch(/--sheet-lift:\s*var\(--elevation-flat\)/)
    },
  )

  it('lets the sheet draw the lift as a second shadow layer, outside the box', () => {
    expect(withoutComments(SHEET_CSS)).toMatch(
      /box-shadow:\s*var\(--pane-shadow\),\s*var\(--sheet-lift,\s*var\(--elevation-flat\)\)/,
    )
  })

  it('keeps a pinned pane distinguishable in forced colours, with an outline that takes no room', () => {
    const css = withoutComments(PAGE_CSS)
    const forced = /@media \(forced-colors: active\)\s*\{([\s\S]*?\n\})/.exec(css)?.[1] ?? ''

    expect(forced).toMatch(
      /\.composer:not\(\[data-gated\]\):not\(\[data-oversized\]\)\s*\{[^}]*outline:[^;}]*CanvasText/,
    )
  })

  it('declares the elevation as tokens, and the docs carry them', () => {
    for (const token of [
      '--elevation-sheet',
      '--elevation-flat',
      '--sheet-rim',
      '--sheet-shade',
      '--sheet-fade',
    ]) {
      expect(TOKENS_CSS, token).toContain(`${token}:`)
      expect(DESIGN_SYSTEM_MD, token).toContain(`${token}:`)
    }
  })

  it('develops a photograph from black and white to colour only for someone who has not asked for less motion (spec 23)', () => {
    const css = withoutComments(MINE_CSS)
    const blocks = [
      ...css.matchAll(/@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?\n\})/g),
    ]
    const developing = blocks.find((block) =>
      /\.thumb\s*\{[^}]*transition:\s*filter/.test(block[1] ?? ''),
    )

    expect(developing).toBeDefined()
    // Nothing outside a media query animates the filter: with the preference the colour is just there.
    expect(css.replace(developing?.[0] ?? '', '')).not.toMatch(/transition:[^;}]*filter/)
  })

  it('gives the roll card a target of at least 44 px and text at the base size, from tokens (spec 23)', () => {
    expect(declarationsOf(ROLL_CSS, '.roll')).toMatch(/min-block-size:\s*var\(--touch-min\)/)
    expect(declarationsOf(ROLL_CSS, '.line')).toMatch(/font-size:\s*var\(--text-xl\)/)
    expect(withoutComments(ROLL_CSS)).not.toMatch(/#[0-9a-f]{3,8}|\b\d+(?:rem|ms)\b/i)
  })
})
