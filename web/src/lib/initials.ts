/**
 * "Léa fête ses 40 ans" is `LF`: the first letters of the first two words, upper case.
 *
 * The letter is a whole code point, so an emoji or a letter outside the first plane is not cut in
 * half. Pure and shared: the medallion of the carton (spec 42) draws these on every surface that
 * names a party.
 */
export const initialsOf = (title: string): string =>
  title
    .split(/\s+/)
    .filter((word) => word !== '')
    .slice(0, 2)
    .map((word) => [...word][0] ?? '')
    .join('')
    .toLocaleUpperCase()
