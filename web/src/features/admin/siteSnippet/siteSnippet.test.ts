import { describe, expect, it } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { SUPPORTED_LOCALES } from '../../../lib/i18n/locale'
import { buildAlbumHtml, buildEventSnippet, escapeHtml } from './siteSnippet'
import { SITE_SNIPPET_TEXTS } from './siteSnippetTexts'

const URL_ = 'https://photos.example/join/H7K2QM'

/** Every tag name that appears in a fragment. */
const tagsIn = (html: string): string[] =>
  [...html.matchAll(/<\/?([a-z0-9]+)/gi)].map((match) => (match[1] ?? '').toLowerCase())

describe('buildEventSnippet', () => {
  it.each(SUPPORTED_LOCALES)('says the sentence, the link and the code in %s', (locale) => {
    const { text, html } = buildEventSnippet(locale, URL_, 'H7K2QM')
    const { lead, noApp } = SITE_SNIPPET_TEXTS[locale]

    expect(text).toBe(`${lead} ${URL_}\n${noApp} H7K2QM`)
    expect(html).toContain(`<a href="${URL_}">${URL_}</a>`)
    expect(html).toContain('<strong>H7K2QM</strong>')
  })

  it('writes the French sentence the spec gives', () => {
    const { text } = buildEventSnippet('fr', URL_, 'H7K2QM')

    expect(text).toBe(
      'Le jour J, partagez vos photos avec nous\u00a0: https://photos.example/join/H7K2QM\n' +
        'Pas besoin d’application. Le code de la soirée\u00a0: H7K2QM',
    )
  })

  it('escapes the address in the text and the attribute, so a quote cannot leave the href', () => {
    const hostile = 'https://x.example/join/A"><script>alert(1)</script>&b=1'
    const { html } = buildEventSnippet('en', hostile, 'ABC123')

    expect(html).not.toContain('<script>')
    expect(html).not.toContain('"><')
    expect(html).toContain(
      'href="https://x.example/join/A&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&amp;b=1"',
    )
  })

  it('uses only p, a, br and strong, with no script, iframe, style or event handler', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const { html } = buildEventSnippet(locale, URL_, 'H7K2QM')
      expect(new Set(tagsIn(html))).toEqual(new Set(['p', 'a', 'br', 'strong']))
      expect(html).not.toMatch(/\son\w+=|style=|<script|<iframe/i)
    }
  })

  it('adds nothing to the address: no tracking parameter, no second address', () => {
    const { text, html } = buildEventSnippet('fr', URL_, 'H7K2QM')

    expect(text.match(/https?:\/\/\S+/g)).toEqual([URL_])
    expect(html.match(/https?:\/\/[^"<\s]+/g)).toEqual([URL_, URL_])
    expect(`${text}${html}`).not.toMatch(/utm_|[?&]ref=/)
  })

  it('carries a ten-character code as it is', () => {
    const { text, html } = buildEventSnippet('de', URL_, 'H7K2QM9X3Z')

    expect(text.endsWith('H7K2QM9X3Z')).toBe(true)
    expect(html).toContain('<strong>H7K2QM9X3Z</strong>')
  })

  it('has no name of the evening to carry: its inputs are the language, the link and the code', () => {
    expect(buildEventSnippet.length).toBe(3)
  })
})

describe('buildAlbumHtml', () => {
  const GALLERY = 'https://photos.example/g/tok3n'
  const message = fr.albumCard.message('Camille & Sacha', GALLERY, '20 janvier 2027')

  it('takes the existing message paragraph by paragraph, the address as a link', () => {
    const html = buildAlbumHtml(message, GALLERY)
    const lines = message.split('\n')

    expect(html.split('\n')).toHaveLength(lines.length)
    expect(html).toContain(`<a href="${GALLERY}">${GALLERY}</a>`)
    expect(html.match(/<p>/g)).toHaveLength(lines.length)
    expect(html).toContain('20 janvier 2027')
  })

  it('escapes the evening’s name, which the host typed', () => {
    const named = fr.albumCard.message('<b>"Les" A&B</b>', GALLERY, '1 mars')
    const html = buildAlbumHtml(named, GALLERY)

    expect(html).not.toContain('<b>')
    expect(html).toContain('&lt;b&gt;&quot;Les&quot; A&amp;B&lt;/b&gt;')
    expect(new Set(tagsIn(html))).toEqual(new Set(['p', 'a']))
  })

  it('escapes the address too', () => {
    const hostile = 'https://x.example/g/a"b<c&d'
    const html = buildAlbumHtml(`Photos: ${hostile}`, hostile)

    expect(html).toBe(
      '<p>Photos: <a href="https://x.example/g/a&quot;b&lt;c&amp;d">https://x.example/g/a&quot;b&lt;c&amp;d</a></p>',
    )
  })

  it('links the address in the line that carries it, not a lookalike in the name', () => {
    const html = buildAlbumHtml(`Name ${GALLERY}\nHere: ${GALLERY}`, GALLERY)

    // Each line has the address once: both become links.
    expect(html.match(/<a /g)).toHaveLength(2)
  })

  it('adds the link when the host edited the address out of the message', () => {
    expect(buildAlbumHtml('Bonjour', GALLERY)).toBe(
      `<p>Bonjour</p>\n<p><a href="${GALLERY}">${GALLERY}</a></p>`,
    )
  })

  it('writes no password: the message has none and the function takes none', () => {
    expect(buildAlbumHtml.length).toBe(2)
    expect(buildAlbumHtml(message, GALLERY)).not.toMatch(/mot de passe|password/i)
  })
})

describe('escapeHtml', () => {
  it('escapes the five characters that matter, ampersand first', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;')
  })
})
