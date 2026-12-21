import { describe, expect, it } from 'vitest'
import { SUPPORTED_LOCALES } from '../../../lib/i18n/locale'
import { SITE_SNIPPET_TEXTS } from './siteSnippetTexts'

const NBSP = String.fromCharCode(0xa0)

describe('siteSnippetTexts', () => {
  it.each(SUPPORTED_LOCALES)('has both sentences, ending with a colon, in %s', (locale) => {
    const { lead, noApp } = SITE_SNIPPET_TEXTS[locale]
    expect(lead.trim()).not.toBe('')
    expect(noApp.trim()).not.toBe('')
    expect(lead.endsWith(':') || lead.endsWith(`${NBSP}:`)).toBe(true)
    expect(noApp.endsWith(':') || noApp.endsWith(`${NBSP}:`)).toBe(true)
  })

  it('follows French typography: a no-break space before the colon, typographic apostrophes', () => {
    const { lead, noApp } = SITE_SNIPPET_TEXTS.fr
    for (const sentence of [lead, noApp]) {
      expect(sentence).not.toMatch(/ [:;!?]/)
      expect(sentence).not.toContain("'")
      expect(sentence.endsWith(`${NBSP}:`)).toBe(true)
    }
  })

  it('never speaks to guests with a control character or a stray HTML character', () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const sentence of Object.values(SITE_SNIPPET_TEXTS[locale])) {
        // eslint-disable-next-line no-control-regex
        expect(sentence).not.toMatch(/[\u0000-\u001f<>&"]/)
      }
    }
  })
})
