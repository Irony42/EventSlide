import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** jsdom lays nothing out: what the captures showed is held here by the rules that decide it. */
const sheet = (name: string): string => readFileSync(join(__dirname, name), 'utf8')

/** The declarations of every rule with exactly this selector, comments left out. */
const rules = (css: string, selector: string): string =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('}')
    .filter((block) => block.split('{').at(-2)?.trim() === selector)
    .map((block) => block.split('{').at(-1))
    .join('\n')

describe('the tags beside a text of the book', () => {
  it('write on a surface, never on the veil of a dialog', () => {
    const tag = rules(sheet('BookTexts.module.css'), '.tag')
    expect(tag).toMatch(/background: var\(--surface-base\)/)
    expect(tag).not.toMatch(/--surface-dim|--surface-scrim/)
  })
})

describe('the large view of the book', () => {
  it('takes the whole window, with no ceiling of its own', () => {
    const big = rules(sheet('BookBigView.module.css'), '.big.big')
    expect(big).toMatch(/max-inline-size: 100%/)
    expect(big).toMatch(/max-block-size: 100%/)
    expect(sheet('BookBigView.module.css')).not.toMatch(/\b\d+rem\s*,\s*calc|min\(\d+/)
  })
})

describe('the atelier with enlarged text', () => {
  it('says so after the rules it overrides: a media block earlier in the file loses to them', () => {
    const css = sheet('BookPage.module.css')
    const at = css.indexOf('@media (max-height: 29.99rem)')
    for (const base of ['\n.preview {', '\n.action {', '\n.stage {']) {
      expect(css.indexOf(base)).toBeGreaterThan(-1)
      expect(css.indexOf(base)).toBeLessThan(at)
    }
  })

  it('pins neither the preview nor the build bar on a screen short for its text', () => {
    const block = sheet('BookPage.module.css').split('@media (max-height: 29.99rem)')[1]
    expect(block).toBeDefined()
    const short = block!.split('@container book (min-width: 44rem)')[0]!
    expect(rules(short, '.preview')).toMatch(/position: static/)
    expect(rules(short, '.action')).toMatch(/position: static/)
  })
})

const PHONE = '@container editor (max-width: 40rem)'
const touchSized = (css: string, selector: string): void => {
  expect(rules(css, selector)).toMatch(/min-inline-size: var\(--touch-min\)/)
  expect(rules(css, selector)).toMatch(/min-block-size: var\(--touch-min\)/)
}

describe('the controls a finger takes on a phone', () => {
  it('are 44 px: the arrows of the editor’s bar', () => {
    const last = sheet('BookViewer.module.css').split(PHONE).at(-1)!
    touchSized(last, '.compact .nav button')
  })

  it('are 44 px: the icons of the full screen', () => {
    const phone = sheet('BookFullscreen.module.css').split('@media (max-width: 40rem)')[1]!
    touchSized(phone, '.icon,\n  .plain')
  })

  it('wrap the full screen’s buttons rather than cut the main one', () => {
    const phone = sheet('BookFullscreen.module.css').split('@media (max-width: 40rem)')[1]!
    expect(rules(phone, '.actions')).toMatch(/flex-wrap: wrap/)
  })

  it('are 44 px: the zoom of the crop', () => {
    expect(sheet('BookCropDialog.module.css')).toMatch(/min-block-size: var\(--touch-min\)/)
  })
})

describe('the phone’s full screen', () => {
  const css = sheet('BookViewer.module.css').split('@container (max-width: 40rem)')[1]!

  it('says the page under the book', () => {
    expect(rules(css, '.phonePosition')).toMatch(/display: flex/)
  })

  it('keeps a row under the book, so a short wide screen draws nothing over it', () => {
    expect(rules(css, '.immersive .spread')).toMatch(/100cqh - 7\.5rem/)
  })

  it('moves the arrows and the number above the book while a photograph’s tools cover its foot', () => {
    expect(
      rules(
        css,
        '.stage:has([data-fs-toolbar]) .side,\n  .stage:has([data-fs-toolbar]) .phonePosition',
      ),
    ).toMatch(/inset-block-start: max\(calc\(50% - 50cqw/)
  })
})

describe('the large view with enlarged text', () => {
  it('lets the window scroll: nothing lets the body shrink under the book and draw over the foot', () => {
    const css = sheet('BookBigView.module.css')
    expect(rules(css, '.big > div > div:has(> .book)')).not.toMatch(/min-block-size/)
    expect(rules(css, '.book')).toMatch(/min-block-size: 16rem/)
  })

  it('draws no red ring round the window when the book takes the focus', () => {
    const ring = rules(
      sheet('BookBigView.module.css'),
      ".book [aria-roledescription='carousel']:focus-visible",
    )
    expect(ring).toMatch(/box-shadow: none/)
  })
})

describe('the atelier’s pinned preview', () => {
  it('stays pinned on a small phone at the normal text size: only under 30 rem of height does it scroll', () => {
    for (const name of ['BookPage.module.css', 'BookViewer.module.css'])
      expect(sheet(name)).not.toMatch(/max-height: 39\.99rem/)
  })
})

describe('the editor’s bar', () => {
  it('never lets the draft’s status be drawn over the arrows', () => {
    const screen = sheet('BookViewer.module.css').split('@container editor (max-width: 40rem)')[0]!
    expect(rules(screen, '.compact .trailing')).not.toMatch(/min-inline-size: 0/)
  })
})

describe('the ready card with enlarged text', () => {
  it('lets a file’s size and the « … » go under their neighbour, never off the side of a phone', () => {
    expect(rules(sheet('../AlbumBookPanel.module.css'), '.download')).toMatch(/flex-wrap: wrap/)
    const bar = sheet('BookBuild.module.css')
    expect(rules(bar, '.actions')).toMatch(/flex-wrap: wrap/)
    expect(rules(bar, '.actions > :first-child')).toMatch(/white-space: normal/)
    expect(rules(bar, '.actions > :last-child:not(:first-child)')).toMatch(
      /margin-inline-start: auto/,
    )
  })
})

describe('the « Menu » line above the book editor', () => {
  it('keeps the page’s margin: the editor takes main’s padding away', () => {
    const layout = readFileSync(join(__dirname, '../eventLayout/EventLayout.module.css'), 'utf8')

    expect(layout).toMatch(
      /\.content:has\(:global\(\[data-book-editor\]\)\) > \.workshopHead \{\s*padding-inline: var\(--space-4\);/,
    )
  })
})

describe('a notice of the editor with its actions', () => {
  it('sets its glyph on the line of its words, not above them', () => {
    expect(rules(sheet('BookEditor.module.css'), 'p:has(> span > .noticeActions)')).toContain(
      'align-items: baseline;',
    )
  })
})

describe('the phone’s tabs and main button', () => {
  it('stay in view whatever stands above them', () => {
    const css = sheet('BookPhoneScreen.module.css')

    expect(css).toMatch(
      /@media \(min-height: 34rem\) \{\s*\.screen > \.dock \{\s*position: sticky;\s*inset-block-end: 0;/,
    )
  })
})

describe('the finished book in one line on a phone', () => {
  it('lets the button of the files wrap, so that enlarged text never pushes it off the screen', () => {
    const button = rules(sheet('BookPhoneCard.module.css'), '.card > button')
    expect(button).toMatch(/white-space: normal/)
    expect(button).toMatch(/max-inline-size: 100%/)
  })
})
