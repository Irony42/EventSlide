/**
 * The two small texts a printed invitation card needs (spec 29), pure so each is tested without a
 * screen: the short word printed from the host's long one, and the link as it is read under the QR.
 */

/** What the card holds of the host's word: 140 characters, as a reader sees them (graphemes). */
export const SHORT_MESSAGE_MAX = 140

const ELLIPSIS = '…'

const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/**
 * The characters of a text **as a reader counts them**: an accented letter written with a
 * combining mark, a flag, a family emoji joined by zero-width joiners are each one.
 */
export const graphemesOf = (text: string): string[] =>
  Array.from(SEGMENTER.segment(text), ({ segment }) => segment)

export const graphemeCount = (text: string): number => graphemesOf(text).length

/**
 * The start of the host's word, **cut at a whole word** to fit the card, with an ellipsis when it
 * was cut. Line breaks become spaces (the card sets it as one paragraph), and a word that is
 * short enough is returned as it is. Counted in graphemes, so an emoji or an accent is never cut in half.
 * `null` for no word.
 */
export const shortMessageOf = (message: string | null, max = SHORT_MESSAGE_MAX): string | null => {
  if (message === null) return null
  const flat = message.replace(/\s+/g, ' ').trim()
  if (flat === '') return null
  const points = graphemesOf(flat)
  if (points.length <= max) return flat

  // Room for the ellipsis, then back to the last space: the word that would be cut in two is dropped.
  const head = points.slice(0, max - 1)
  // The cut falls on a space already (the last word is complete), or inside a word, which is dropped.
  const space = points[max - 1] === ' ' ? head.length : head.lastIndexOf(' ')
  // No space, or only one early on (an address, a long link, a language written without spaces): the
  // tail is one long token, and cutting at that early space would throw most of the room away.
  const whole = space >= max / 2 ? head.slice(0, space) : head
  return `${whole.join('').replace(/[\s,;:.\-–—]+$/u, '')}${ELLIPSIS}`
}

/**
 * The link as a person reads it under the QR: host and path, with no scheme and no trailing slash
 * (`app.eventslide.fr/i/7QX0M4TZ2KD9WB3H`). A value that is not a URL is returned as it came.
 */
export const readableLink = (url: string): string => {
  try {
    const parsed = new URL(url)
    return `${parsed.host}${parsed.pathname}`.replace(/\/+$/, '')
  } catch {
    return url
  }
}

/** The words of a short word the host can circle on a Seyès card: three letters or more, each once. */
export const circleCandidates = (message: string | null): readonly string[] => {
  if (message === null) return []
  const seen = new Set<string>()
  const words: string[] = []
  for (const raw of message.split(/\s+/)) {
    const word = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    if (graphemeCount(word) < 3 || seen.has(word.toLowerCase())) continue
    seen.add(word.toLowerCase())
    words.push(word)
  }
  return words.slice(0, 12)
}

/**
 * The word circled when the host chose none: the last word of four letters or more of the first
 * sentence (« Venez avec un dessert. » circles « dessert »), or `null` when no word is long enough.
 */
export const defaultCircledWord = (message: string | null): string | null => {
  if (message === null) return null
  const sentence = message.split(/(?<=[.!?…])\s+/u)[0] ?? message
  const long = sentence
    .split(/\s+/)
    .map((raw) => raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => graphemeCount(word) >= 4)
  return long.at(-1) ?? null
}

/**
 * Where `word` stands in `message` as a **whole word** (letters and digits on neither side), or
 * -1. Case-insensitive without changing any length, so the offset is good for the original text.
 */
export const wordIndexIn = (message: string, word: string): number => {
  if (word === '') return -1
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`)
  const found = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').exec(message)
  return found === null ? -1 : found.index
}

/** The word to circle: the host's own if the printed word still holds it, else the default one. */
export const circledWordOf = (
  message: string | null,
  chosen: string | undefined,
): string | null => {
  if (message === null) return null
  if (chosen !== undefined && wordIndexIn(message, chosen) >= 0) return chosen
  const word = defaultCircledWord(message)
  return word !== null && wordIndexIn(message, word) >= 0 ? word : null
}
