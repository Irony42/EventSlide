import { coupleOf, isOccasionWord } from '../initials'

/**
 * The capital a table object draws as its monogram (spec 52 §4): the first person of a couple
 * (`coupleOf`), else the first capitalised word of the text that is not the word for the day, nor a little
 * word of French ("Les", "de", "chez"), else the first word at all, else
 * `E`. Pure: the table's own text and the event's name both go through it.
 */
const LITTLE_WORDS: ReadonlySet<string> = new Set([
  'le',
  'la',
  'les',
  'l',
  'de',
  'du',
  'des',
  'd',
  'et',
  'un',
  'une',
  'chez',
  'pour',
  'au',
  'aux',
  'à',
  'repas',
  'soirée',
  'fête',
])

const WORD_SEPARATORS = /[\s&,'’-]+/

export const initialOf = (text: string): string => {
  const couple = coupleOf(text)
  if (couple !== null) return couple[0]
  const meaningful = text
    .split(WORD_SEPARATORS)
    .filter((word) => word !== '' && !LITTLE_WORDS.has(word.toLowerCase()))
  const named = meaningful.filter((word) => !isOccasionWord(word))
  const words = named.length > 0 ? named : meaningful
  const capitalised = words.find((word) => /^\p{Lu}/u.test(word))
  const lettered = words.find((word) => /^\p{L}/u.test(word))
  const first = capitalised ?? lettered
  const letter = first === undefined ? undefined : [...first][0]
  return (letter ?? 'E').toUpperCase()
}

/** A table written as a number from 1 to 99 (the monogram and line number are that number). */
export const tableNumberOf = (table: string): number | null => {
  const trimmed = table.trim()
  if (!/^\d{1,2}$/.test(trimmed)) return null
  const value = Number(trimmed)
  return value >= 1 && value <= 99 ? value : null
}

/**
 * The mark of a table: its number when it is one from 1 to 99, else the initial of the table's own
 * text, else the initial of the event's name (spec 52 §4, « Monogramme et numéros »).
 */
export const tableMarkOf = (table: string, eventName: string): string => {
  const number = tableNumberOf(table)
  if (number !== null) return String(number)
  return initialOf(table.trim() !== '' ? table : eventName)
}
