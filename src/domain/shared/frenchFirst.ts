/**
 * The first of the month is « 1er » in French, never « 1 »: "1 décembre 2026" becomes "1er décembre 2026".
 * Only a day in front of a month's name is touched, so "1 h" and "1 photo" stay. Any other language is returned as is.
 *
 * Pure: the server-side twin of the web's `withFrenchFirst`, for the dates a mail or a printed book writes.
 */
export const withFrenchFirst = (label: string, language: string): string =>
  language === 'fr' ? label.replace(/(^|\s)1(?=\s\p{L})/u, '$11er') : label
