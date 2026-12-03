/**
 * The first of the month is « 1er » in French, never « 1 »: "1 décembre 2026" becomes "1er décembre 2026".
 * Meant for the output of a date formatter, where a « 1 » followed by a word is always a day in front of its month (the
 * match is a lone « 1 », so « 11 » and « 21 » stay). Do not feed it free text. Any other language is returned as is.
 *
 * Pure: the server-side twin of the web's `withFrenchFirst`, for the dates a mail or a printed book writes.
 */
export const withFrenchFirst = (label: string, language: string): string =>
  language === 'fr' ? label.replace(/(^|\s)1(?=\s\p{L})/u, '$11er') : label
