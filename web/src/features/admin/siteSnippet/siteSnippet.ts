import type { Locale } from '../../../lib/i18n/locale'
import { SITE_SNIPPET_TEXTS } from './siteSnippetTexts'

/**
 * The text and the HTML a host pastes on a wedding website or an online invitation (spec 51).
 *
 * Pure, and the only place HTML is built: everything inserted is escaped here, so a caller cannot forget
 * it. The snippets are shown as text and copied, never rendered, never a live link in the app.
 * Nothing of the host's own words goes into the event's snippet (the couple's site already has their
 * title); the only variable parts are the link the server built and the join code (alphabet `0-9A-Z`).
 * No tracking parameter, no iframe, no script: a link and a sentence.
 */

/** Escapes what HTML text and a double-quoted attribute both need. */
export const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

export interface SiteSnippet {
  readonly text: string
  readonly html: string
}

/** The snippet for the evening's join link, in the evening's language. */
export function buildEventSnippet(
  language: Locale,
  joinUrl: string,
  joinCode: string,
): SiteSnippet {
  const { lead, noApp } = SITE_SNIPPET_TEXTS[language]
  const url = escapeHtml(joinUrl)
  return {
    text: `${lead} ${joinUrl}\n${noApp} ${joinCode}`,
    html:
      `<p>${escapeHtml(lead)}\n<a href="${url}">${url}</a><br>\n` +
      `${escapeHtml(noApp)} <strong>${escapeHtml(joinCode)}</strong></p>`,
  }
}

/**
 * The album message as HTML: the same message the host sends by text (`t.albumCard.message`), one `<p>`
 * per line, the address as a link. The message carries the evening's name, which the host typed, so
 * every line is escaped. The address is linked only where it appears in the message.
 */
export function buildAlbumHtml(message: string, url: string): string {
  const escapedUrl = escapeHtml(url)
  const link = `<a href="${escapedUrl}">${escapedUrl}</a>`
  const paragraphs = message
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const escaped = escapeHtml(line)
      const at = escaped.lastIndexOf(escapedUrl)
      const body =
        at < 0 ? escaped : escaped.slice(0, at) + link + escaped.slice(at + escapedUrl.length)
      return `<p>${body}</p>`
    })
  // A host who edited the address out of the message still gets a link: a snippet with none is useless.
  const linked = paragraphs.some((paragraph) => paragraph.includes(link))
  return (linked ? paragraphs : [...paragraphs, `<p>${link}</p>`]).join('\n')
}
