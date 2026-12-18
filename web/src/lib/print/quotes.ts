/** The quotation marks a card wraps the host's word in, per language: « », “ ”, „ “, „ ”. */
export const QUOTES: Readonly<Record<string, readonly [string, string]>> = {
  fr: ['«\u00a0', '\u00a0»'],
  es: ['«', '»'],
  it: ['«', '»'],
  pt: ['«', '»'],
  en: ['“', '”'],
  de: ['„', '“'],
  nl: ['„', '”'],
}

/** The opening and the closing mark of a language; French for one the table does not know. */
export const quotesOf = (lang: string): readonly [string, string] =>
  QUOTES[lang] ?? QUOTES['fr'] ?? ['«\u00a0', '\u00a0»']
