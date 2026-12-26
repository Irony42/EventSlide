/**
 * The initials of the party a name stands for, upper case.
 *
 * **A couple** first: around « & », « + » or the « and » of one of the seven languages, the name on each
 * side ("Mariage de Camille & Sacha" is `CS`, "Hochzeit von Anna und Tom" `AT`). On the left it is the
 * first name after the word for the occasion ("Noces de Marie de La Roche & Paul" is `MP`), else the
 * first of the run of capitalised words that ends at the joiner ("Léa Martin & Hugo" is `LH`, "Soirée chez
 * Camille et Sacha" `CS`). A word typed in lower case in a title that has capitals is no name.
 *
 * **Else** "Léa fête ses 40 ans" is `LF`: the first letters of the first two meaningful words.
 *
 * A word counts only if it carries a letter, a digit, an emoji or a flag, and its initial is the first of
 * those: "Camille & Sacha" is `CS` (the lone `&` is no word) and "(Léa)" is `L`. An elided article
 * is read past ("l’équipe" starts with `É`).
 *
 * Some words are passed over, because they say nothing of who the party is: the small words of a title
 * (« de », « les », « of »…: "Soirée de l’équipe" is `SÉ`, not `SD`), a word that is only a number
 * ("Les 40 ans de Léa" is `AL`, not `L4`) and, when someone else is named, the word for the occasion
 * ("L’anniversaire de Léa" is `L`). A name with nothing else falls back to them
 * ("Les 40" is `L4`), then to its first character, so the medallion is never an empty ring.
 *
 * The initial is a whole code point, so an emoji or a letter outside the first plane is not cut in
 * half. Pure and shared: the medallion of the carton (spec 42) draws these on every surface that
 * names a party, and the printed card its monogram (`monogramOf`).
 */
const INITIAL = /\p{Regional_Indicator}{2}|[\p{L}\p{N}\p{Extended_Pictographic}]/u
const LETTER_INITIAL = /\p{Regional_Indicator}{2}|[\p{L}\p{Extended_Pictographic}]/u
const ELISION = /^(?:[ldjmtsnc]|qu)['’]/iu

const SMALL_WORDS = new Set(
  [
    // French
    'le la les l un une des du de d et ou au aux en à sa son ses mon ma mes ton ta tes ce cette ces chez',
    // English, German, Spanish, Italian: the few that start a title
    'the of and an in on at for der die das und mit von vom bei van el los las y di del della da do dos il lo gli',
  ]
    .join(' ')
    .split(' '),
)

/** The word for the day in the seven languages: it names the occasion, never who it is for. */
const OCCASION_WORDS = new Set(
  [
    'mariage anniversaire wedding birthday hochzeit geburtstag boda cumpleaños',
    'casamento aniversário aniversario matrimonio compleanno bruiloft verjaardag',
  ]
    .join(' ')
    .split(' '),
)

/** Words that lead to the names of a couple (« Noces de », « La fête de »): the names come after them. */
const PARTY_WORDS = new Set(
  [
    ...OCCASION_WORDS,
    ...'noces fiançailles pacs fête soirée party engagement verlobung feier fest fiesta festa nozze feest'.split(
      ' ',
    ),
  ],
)

const JOINERS = new Set(['&', '+', 'et', 'and', 'und', 'y', 'e', 'en'])

const bare = (word: string): string =>
  word
    .replace(ELISION, '')
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')
    .toLocaleLowerCase()

const isSmall = (word: string): boolean =>
  // A word that opens on a digit ("40e", "1er", "24h") is a number, not a name.
  /^[^\p{L}\p{N}]*\p{N}/u.test(word) ||
  SMALL_WORDS.has(word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').toLocaleLowerCase())

const firstOf = (word: string, pattern: RegExp): string | undefined =>
  pattern.exec(word.replace(ELISION, ''))?.[0]

const isJoiner = (word: string, shouting: boolean): boolean =>
  // « y » and « e » are one letter: in capitals they are more likely an initial than « and ».
  JOINERS.has(word.length === 1 && !shouting ? word : word.toLowerCase())

/** The initials of the two people a name joins, or `null` when it does not join two names. */
export const coupleOf = (title: string): readonly [string, string] | null => {
  const words = title
    .replace(/[&+]/g, ' $& ')
    .split(/[\s,·]+/)
    .filter((word) => word !== '')
  const shouting = !/\p{Ll}/u.test(title)
  const capitals = /\p{Lu}/u.test(title)
  const isName = (word: string | undefined): word is string =>
    word !== undefined &&
    !isJoiner(word, shouting) &&
    !isSmall(word) &&
    !PARTY_WORDS.has(bare(word)) &&
    LETTER_INITIAL.test(word) &&
    !(capitals && /^\p{Ll}/u.test(word.replace(ELISION, '')))

  for (let at = 1; at < words.length - 1; at += 1) {
    if (!isJoiner(words[at] as string, shouting)) continue
    let start = at
    while (start > 0 && !isJoiner(words[start - 1] as string, shouting)) start -= 1
    const before = words.slice(start, at)
    const occasion = before.map((word) => PARTY_WORDS.has(bare(word))).lastIndexOf(true)
    let left: string | undefined
    if (occasion >= 0) left = before.slice(occasion + 1).find(isName)
    else {
      let first = before.length - 1
      while (first > 0 && isName(before[first]) && isName(before[first - 1])) first -= 1
      left = before[first]
    }
    const after = words.slice(at + 1)
    const end = after.findIndex((word) => isJoiner(word, shouting))
    const right = after.slice(0, end < 0 ? after.length : end).find(isName)
    if (!isName(left) || right === undefined) continue
    const a = firstOf(left, LETTER_INITIAL)
    const b = firstOf(right, LETTER_INITIAL)
    if (a !== undefined && b !== undefined) return [a.toLocaleUpperCase(), b.toLocaleUpperCase()]
  }
  return null
}

export const initialsOf = (title: string): string => {
  const couple = coupleOf(title)
  if (couple !== null) return couple.join('')
  const words = title.split(/\s+/).filter((word) => word !== '')
  const initialsFrom = (pool: readonly string[], pattern: RegExp): string =>
    pool
      .map((word) => firstOf(word, pattern))
      .filter((initial): initial is string => initial !== undefined)
      .slice(0, 2)
      .join('')
  const notSmall = words.filter((word) => !isSmall(word))
  const named = initialsFrom(
    notSmall.filter((word) => !OCCASION_WORDS.has(bare(word))),
    LETTER_INITIAL,
  )
  const meaningful = named !== '' ? named : initialsFrom(notSmall, LETTER_INITIAL)
  const initials = meaningful !== '' ? meaningful : initialsFrom(words, INITIAL)
  const result = initials === '' ? ([...(words[0] ?? '')][0] ?? '') : initials
  return result.toLocaleUpperCase()
}
