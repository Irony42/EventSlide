/**
 * "Léa fête ses 40 ans" is `LF`: the first letters of the first two meaningful words, upper case.
 *
 * A word counts only if it carries a letter, a digit, an emoji or a flag, and its initial is the first of
 * those: "Camille & Sacha" is `CS` (the lone `&` is no word) and "(Léa)" is `L`. An elided article
 * is read past ("l’équipe" starts with `É`).
 *
 * Two kinds of word are passed over, because they say nothing of who the party is: the small words
 * of a title (« de », « les », « of »…: "Soirée de l’équipe" is `SÉ`, not `SD`) and a word that is only
 * a number ("Les 40 ans de Léa" is `AL`, not `L4`). A name with nothing else falls back to them
 * ("Les 40" is `L4`), then to its first character, so the medallion is never an empty ring.
 *
 * The initial is a whole code point, so an emoji or a letter outside the first plane is not cut in
 * half. Pure and shared: the medallion of the carton (spec 42) draws these on every surface that
 * names a party.
 */
const INITIAL = /\p{Regional_Indicator}{2}|[\p{L}\p{N}\p{Extended_Pictographic}]/u
const LETTER_INITIAL = /\p{Regional_Indicator}{2}|[\p{L}\p{Extended_Pictographic}]/u
const ELISION = /^(?:[ldjmtsnc]|qu)['’]/iu

const SMALL_WORDS = new Set(
  [
    // French
    'le la les l un une des du de d et ou au aux en à sa son ses mon ma mes ton ta tes ce cette ces',
    // English, German, Spanish, Italian: the few that start a title
    'the of and an in on at for der die das und mit von van el los las y di del della da il lo gli',
  ]
    .join(' ')
    .split(' '),
)

const isSmall = (word: string): boolean =>
  // A word that opens on a digit ("40e", "1er", "24h") is a number, not a name.
  /^[^\p{L}\p{N}]*\p{N}/u.test(word) ||
  SMALL_WORDS.has(word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').toLocaleLowerCase())

const firstOf = (word: string, pattern: RegExp): string | undefined =>
  pattern.exec(word.replace(ELISION, ''))?.[0]

export const initialsOf = (title: string): string => {
  const words = title.split(/\s+/).filter((word) => word !== '')
  const initialsFrom = (pool: readonly string[], pattern: RegExp): string =>
    pool
      .map((word) => firstOf(word, pattern))
      .filter((initial): initial is string => initial !== undefined)
      .slice(0, 2)
      .join('')
  const meaningful = initialsFrom(
    words.filter((word) => !isSmall(word)),
    LETTER_INITIAL,
  )
  const initials = meaningful !== '' ? meaningful : initialsFrom(words, INITIAL)
  const result = initials === '' ? ([...(words[0] ?? '')][0] ?? '') : initials
  return result.toLocaleUpperCase()
}
