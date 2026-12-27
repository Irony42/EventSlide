import { toSingleLine } from '../shared/plainText'

/**
 * What the embedded PDF font is required to cover: Latin (extended), Cyrillic, Greek,
 * decimal digits, combining marks, ASCII, Latin-1 punctuation and the general punctuation
 * block, plus the euro sign and the trade mark. The font chosen for the adapter must cover
 * this set; anything outside it is omitted, never drawn as a box.
 */
export const PDF_FONT_COVERAGE =
  /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Nd}\p{M}]|[ -~¡-¿×÷‐-‧‰-⁞€™]/u

/** Emoji pieces that survive `toSingleLine`: variation selectors and the keycap mark. */
const EMOJI_LEFTOVERS = /[︀-️⃣]/gu
const PICTOGRAPHS = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/gu

/** Whether the printed text loses an emoji (or another pictograph) of the written one. */
export const dropsEmoji = (raw: string): boolean => raw.search(PICTOGRAPHS) !== -1

const LETTER = /\p{L}/u

/** Whether the printed text loses letters of the written one: a writing system the fonts lack, or letters drawn as symbols. */
export const dropsLetters = (raw: string): boolean =>
  // A pictograph that Unicode counts as a letter (ℹ) is an emoji lost, told as such.
  Array.from(raw.replace(PICTOGRAPHS, '')).some(
    (character) => LETTER.test(character) && !PDF_FONT_COVERAGE.test(character),
  )

const drawableLine = (raw: string): string => {
  const cleaned = toSingleLine(raw.replace(PICTOGRAPHS, '').replace(EMOJI_LEFTOVERS, ''))
  const drawable = Array.from(cleaned)
    .filter((character) => PDF_FONT_COVERAGE.test(character))
    .join('')
  return toSingleLine(drawable)
}

const cut = (text: string, maxLength: number): string =>
  Array.from(text).slice(0, maxLength).join('').trim()

/**
 * Guest text (a first name, a caption) made drawable: control and invisible characters
 * removed, emoji and every glyph the font lacks **omitted** (never replaced by a box),
 * then cut to `maxLength` characters (code points). Content is otherwise kept as written:
 * never translated, never corrected. May return the empty string.
 */
export const pdfSafeText = (raw: string, maxLength: number): string =>
  cut(drawableLine(raw), maxLength)

/** Every way a client may write "a new line". */
const NEW_LINE = /\r\n|[\n\r\u2028\u2029\u0085]/u

/**
 * The same for a text that keeps its line breaks (the dedication, an added page, the closing words): each line is made
 * drawable on its own, and at most one blank line stays in a row.
 */
export const pdfSafeParagraphs = (raw: string, maxLength: number): string =>
  cut(
    raw
      .split(NEW_LINE)
      .map(drawableLine)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    maxLength,
  )
