/**
 * "Léa fête ses 40 ans" is `LF`: the first letters of the first two words, upper case.
 *
 * A word counts only if it carries a letter, a digit, an emoji or a flag, and its initial is the first of
 * those: "Camille & Sacha" is `CS` (the lone `&` is no word) and "(Léa)" is `L`. A name made only
 * of symbols falls back to its first character, so the medallion is never an empty ring.
 *
 * The initial is a whole code point, so an emoji or a letter outside the first plane is not cut in
 * half. Pure and shared: the medallion of the carton (spec 42) draws these on every surface that
 * names a party.
 */
const INITIAL = /\p{Regional_Indicator}{2}|[\p{L}\p{N}\p{Extended_Pictographic}]/u

export const initialsOf = (title: string): string => {
  const words = title.split(/\s+/).filter((word) => word !== '')
  const initials = words
    .map((word) => INITIAL.exec(word)?.[0])
    .filter((initial): initial is string => initial !== undefined)
    .slice(0, 2)
    .join('')
  const result = initials === '' ? ([...(words[0] ?? '')][0] ?? '') : initials
  return result.toLocaleUpperCase()
}
