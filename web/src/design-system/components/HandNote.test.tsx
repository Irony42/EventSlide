import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HandNote } from './HandNote'

describe('HandNote', () => {
  it('prints the words as a plain paragraph, with no quote mark in the text', () => {
    render(<HandNote>Venez comme vous êtes</HandNote>)

    const note = screen.getByText('Venez comme vous êtes')
    expect(note.tagName).toBe('P')
    // The quote marks are CSS content: nothing of them is in the DOM for a screen reader.
    expect(note.textContent).toBe('Venez comme vous êtes')
  })

  it('prints a person’s words as text, never as markup', () => {
    const { container } = render(<HandNote>{'<b>gras</b>'}</HandNote>)

    expect(container.querySelector('b')).toBeNull()
    expect(screen.getByText('<b>gras</b>')).toBeVisible()
  })

  it('takes the wall’s size and the caller’s class', () => {
    render(
      <HandNote size="xl" className="mine">
        Bravo
      </HandNote>,
    )

    const note = screen.getByText('Bravo')
    expect(note.className).toContain('xl')
    expect(note.className).toContain('mine')
  })
})

/**
 * The marks are CSS, so jsdom cannot paint them: the rule is read from the stylesheet. A quote that
 * opens and never closes, or one pinned out of the flow above the text, is what Pierre saw on the
 * wall (spec 42), so both marks are inline pseudo-elements and the French pair keeps a no-break space
 * inside each guillemet, which is what stops a mark wrapping alone onto its own line.
 */
const SHEET =
  Object.values(
    import.meta.glob<string>('./HandNote.module.css', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  )[0] ?? ''

const BS = String.fromCharCode(92)
/** A CSS escape such as `\00AB`, written without a backslash in this file. */
const esc = (hex: string): string => `${BS}${hex}`
const squeezed = (css: string): string => css.replace(/\s+/g, ' ')

/** The body of the rule whose selector list is exactly `selector`. */
const ruleOf = (selector: string): string => {
  const css = squeezed(SHEET)
  const start = css.indexOf(`${selector} {`)
  if (start < 0) return ''
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
}

describe('HandNote quote marks', () => {
  it('reads the stylesheet', () => {
    expect(SHEET).toContain('.note')
  })

  it('opens and closes the words, both kept out of the accessible text', () => {
    expect(ruleOf('.note::before')).toContain("content: open-quote / ''")
    expect(ruleOf('.note::after')).toContain("content: close-quote / ''")
  })

  it('draws both marks inline with the words, never positioned on a line of their own', () => {
    for (const selector of ['.note::before', '.note::after', '.note']) {
      expect(ruleOf(selector), selector).not.toMatch(/position: (absolute|fixed)|display: block/)
    }
  })

  it('keeps a no-break space inside each French guillemet', () => {
    const open = `${esc('00AB')}${esc('00A0')}`
    const close = `${esc('00A0')}${esc('00BB')}`
    expect(ruleOf('.note:lang(fr)')).toContain(`quotes: '${open}' '${close}'`)
  })

  it('gives English, German, Spanish and Italian their own marks', () => {
    expect(ruleOf('.note')).toContain(`quotes: '${esc('201C')}' '${esc('201D')}'`)
    expect(ruleOf('.note:lang(de)')).toContain(`quotes: '${esc('201E')}' '${esc('201C')}'`)
    expect(ruleOf('.note:lang(es), .note:lang(it)')).toContain(
      `quotes: '${esc('00AB')}' '${esc('00BB')}'`,
    )
  })
})
