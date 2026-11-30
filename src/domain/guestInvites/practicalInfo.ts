import { DomainError } from '../shared/errors'
import { httpsLinkOf } from '../shared/httpsLink'
import { isPlainObject } from '../shared/plainObject'
import { characterCount, toParagraphs, toSingleLine } from '../shared/plainText'
import { err, ok, type Result } from '../shared/result'

/**
 * The practical information of an invitation (spec 33): what a guest asks the host before the
 * party, written once on the page. "Tenue : chic, pas de blanc", "Hébergement : chambres réservées
 * à l'hôtel du port", "Liste, cagnotte : …" with its link.
 *
 * - **0 to {@link PRACTICAL_MAX} blocks**, in the host's order. Each has a kind among
 *   {@link PRACTICAL_KINDS}; a kind appears **once at most**, except `other`, which carries its own
 *   title (the page names the others in the invitation's language).
 * - **Content, not interface**, like the rest of the invitation: plain text, kept as typed after
 *   cleaning, never translated.
 * - **A link only from the `url` field**, never drawn out of the text, and only an `https://`
 *   address that {@link httpsLinkOf} accepts. It is the one host-written link a guest page carries
 *   (ADR 0020): the page shows its host name in clear beside the button.
 */

export const PRACTICAL_KINDS = ['dress', 'stay', 'travel', 'kids', 'gifts', 'other'] as const
export type PracticalKind = (typeof PRACTICAL_KINDS)[number]

export const PRACTICAL_MAX = 6
export const PRACTICAL_TITLE_MAX_CHARS = 40
export const PRACTICAL_TEXT_MAX_CHARS = 300
export const PRACTICAL_TEXT_MAX_LINES = 4
export const PRACTICAL_URL_MAX_CHARS = 300

export interface PracticalInfoItem {
  readonly kind: PracticalKind
  /** The host's own title, for `other` only; `null` for every other kind. */
  readonly title: string | null
  readonly text: string
  readonly url: string | null
}

const KEYS: readonly string[] = ['kind', 'title', 'text', 'url']

const isKind = (raw: unknown): raw is PracticalKind =>
  typeof raw === 'string' && (PRACTICAL_KINDS as readonly string[]).includes(raw)

const invalid = (): DomainError =>
  DomainError.invalid('guestInvite.practicalInfoInvalid', { max: PRACTICAL_MAX })

/** The title of an `other` block: one line, 1 to 40 characters, or `null`. */
const titleOf = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  const cleaned = toSingleLine(raw)
  return cleaned.length > 0 && characterCount(cleaned) <= PRACTICAL_TITLE_MAX_CHARS ? cleaned : null
}

/** The text of a block: 1 to 300 characters on at most 4 lines, or `null`. */
const textOf = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  const cleaned = toParagraphs(raw)
  return cleaned.length > 0 &&
    characterCount(cleaned) <= PRACTICAL_TEXT_MAX_CHARS &&
    cleaned.split('\n').length <= PRACTICAL_TEXT_MAX_LINES
    ? cleaned
    : null
}

type ItemVerdict =
  | { readonly ok: true; readonly item: PracticalInfoItem }
  | { readonly ok: false; readonly error: DomainError }

/** "Nothing given": absent, `null`, or a blank text (an editor's hidden field sends `''`). */
const unset = (raw: unknown): boolean =>
  raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')

/**
 * One block judged. `lenient` is the read path: a link a rule tightened later refuses is dropped
 * **alone**, the block and its text stay (the host's next save would otherwise lose them silently).
 */
const judgeItem = (raw: unknown, lenient = false): ItemVerdict => {
  if (!isPlainObject(raw) || Object.keys(raw).some((key) => !KEYS.includes(key))) {
    return { ok: false, error: invalid() }
  }
  if (!isKind(raw['kind'])) return { ok: false, error: invalid() }
  const kind = raw['kind']

  // A title belongs to `other` alone: the page names every other kind itself.
  let title: string | null = null
  if (kind === 'other') {
    title = titleOf(raw['title'])
    if (title === null) {
      return {
        ok: false,
        error: DomainError.invalid('guestInvite.practicalTitleInvalid', {
          max: PRACTICAL_TITLE_MAX_CHARS,
        }),
      }
    }
  } else if (!unset(raw['title'])) {
    return { ok: false, error: invalid() }
  }

  const text = textOf(raw['text'])
  if (text === null) {
    return {
      ok: false,
      error: DomainError.invalid('guestInvite.practicalTextInvalid', {
        max: PRACTICAL_TEXT_MAX_CHARS,
        maxLines: PRACTICAL_TEXT_MAX_LINES,
      }),
    }
  }

  const rawUrl = raw['url']
  let url: string | null = null
  if (typeof rawUrl === 'string' && rawUrl.trim() !== '') {
    url = httpsLinkOf(rawUrl, PRACTICAL_URL_MAX_CHARS)
    if (url === null && !lenient) {
      return {
        ok: false,
        error: DomainError.invalid('guestInvite.practicalUrlInvalid', {
          max: PRACTICAL_URL_MAX_CHARS,
        }),
      }
    }
  } else if (rawUrl !== undefined && rawUrl !== null && typeof rawUrl !== 'string') {
    return { ok: false, error: invalid() }
  }

  return { ok: true, item: { kind, title, text, url } }
}

/**
 * The whole list as the host sends it, in their order, every block judged: more than
 * {@link PRACTICAL_MAX}, a kind twice (except `other`), an unknown key or kind are
 * `guestInvite.practicalInfoInvalid`; a text, a title or a link out of bounds each has its own code.
 */
export const applyPracticalInfo = (
  raw: unknown,
): Result<readonly PracticalInfoItem[], DomainError> => {
  if (!Array.isArray(raw) || raw.length > PRACTICAL_MAX) return err(invalid())
  const seen = new Set<PracticalKind>()
  const items: PracticalInfoItem[] = []
  for (const entry of raw) {
    const verdict = judgeItem(entry)
    if (!verdict.ok) return err(verdict.error)
    const { kind } = verdict.item
    if (kind !== 'other' && seen.has(kind)) return err(invalid())
    seen.add(kind)
    items.push(verdict.item)
  }
  return ok(items)
}

/**
 * A stored list read back, **never failing**: a block a rule tightened later refuses is dropped (a
 * link alone is dropped from its block), a kind seen twice keeps its first block, and at most {@link PRACTICAL_MAX} survive. The page then
 * simply shows less.
 */
export const restorePracticalInfo = (raw: unknown): readonly PracticalInfoItem[] => {
  if (!Array.isArray(raw)) return []
  const seen = new Set<PracticalKind>()
  const items: PracticalInfoItem[] = []
  for (const entry of raw) {
    if (items.length === PRACTICAL_MAX) break
    const verdict = judgeItem(entry, true)
    if (!verdict.ok) continue
    const { kind } = verdict.item
    if (kind !== 'other' && seen.has(kind)) continue
    seen.add(kind)
    items.push(verdict.item)
  }
  return items
}

/** Whether two lists say the same thing, block by block, in order. */
export const practicalInfoEquals = (
  a: readonly PracticalInfoItem[],
  b: readonly PracticalInfoItem[],
): boolean =>
  a.length === b.length &&
  a.every((item, at) => {
    const other = b[at]
    return (
      other !== undefined &&
      item.kind === other.kind &&
      item.title === other.title &&
      item.text === other.text &&
      item.url === other.url
    )
  })
