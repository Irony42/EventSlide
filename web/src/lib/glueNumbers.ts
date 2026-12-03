/**
 * A phrase with a non-breaking space wherever a space touches a digit ("dans 72 h 00" stays on one
 * line), so a countdown never leaves "72" at the end of a line and "h 00" at the start of the next.
 * The words around it still wrap.
 */
export const glueNumbers = (phrase: string): string =>
  phrase.replace(/(\d) /g, '$1\xa0').replace(/ (\d)/g, '\xa0$1')
