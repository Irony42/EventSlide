import type { RsvpDto } from '../../../lib/api/dto'
import { TABLE_TEXT_LIMITS } from '../../../lib/print/tableDesigns'
import { printRowsOf } from '../../../lib/rsvp/rsvpCaterer'

/**
 * From the replies to the people a name card is printed for (spec 52 §3.1, pure).
 *
 * **One card per person who comes**: a « oui » reply gives its guest, then one line for each person
 * more (`adults + kids - 1`). « Peut-être », « non » and the waiting list are never listed. A person's
 * key is `<reply id>#<position>` (the guest is position 0); a name the host typed is `+<index>`.
 * The host's choices (who is left out, the table of each) are kept in this browser by those keys.
 *
 * Surface: the host and the co-organiser only (the replies are theirs); never sent anywhere.
 */

export type NameForm = 'first' | 'full'
export const DEFAULT_NAME_FORM: NameForm = 'first'
export const isNameForm = (value: unknown): value is NameForm =>
  value === 'first' || value === 'full'

export interface PeopleSettings {
  /** Keys of the people the host does not want a card for. */
  readonly excluded: readonly string[]
  /** A table written for one person, by key. */
  readonly tables: Readonly<Record<string, string>>
  /** Names typed or pasted by the host: caterer, children, guests who did not reply. */
  readonly added: readonly string[]
  readonly nameForm: NameForm
  /** « Imprimer le plat choisi au dos ». */
  readonly mealOnBack: boolean
}

export const DEFAULT_PEOPLE_SETTINGS: PeopleSettings = {
  excluded: [],
  tables: {},
  added: [],
  nameForm: DEFAULT_NAME_FORM,
  mealOnBack: true,
}

/** The most names the host may add (a wedding of 500 with its caterer). */
export const ADDED_NAMES_MAX = 1000

/** A person the screen lists, before the host's choices are applied. */
export interface ListedPerson {
  readonly key: string
  /** The reply's name for the guest; a first name for a companion; the typed name for an added one. */
  readonly name: string
  /** The first word of the guest's name, the companion's first name. */
  readonly first: string
  readonly meal: string | null
  /** `null` for an added name. */
  readonly replyId: string | null
  readonly position: number
  /** For a companion nobody named (`name` is empty): the guest’s first name. */
  readonly ofGuest: string | null
}

/** A card to print. */
export interface TablePerson {
  readonly key: string
  /** The line on the room side, in the chosen form. */
  readonly name: string
  /** What follows « Bonsoir » on the guest side. */
  readonly first: string
  readonly meal: string | null
  /** `''` when none. */
  readonly table: string
  /** As on {@link ListedPerson}: set when the name is empty. */
  readonly ofGuest: string | null
}

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim()
const clip = (text: string, max: number): string => [...text].slice(0, max).join('')
const firstWordOf = (name: string): string => clean(name).split(' ')[0] as string

export const replyKey = (replyId: string, position: number): string => `${replyId}#${position}`
export const addedKey = (index: number): string => `+${index}`

/** How many people a reply stands for: its adults and children, at least the guest. */
export const headcountOf = (reply: RsvpDto): number => Math.max(1, reply.adults + reply.kids)

/**
 * The people the replies list, in the order of the printed list (by name, accents and case ignored).
 * `mealOptions` is the form's **current** list: a meal that is no longer offered is not printed.
 * A companion nobody named has an empty `name` and `ofGuest`: the face words « Accompagnant de Claire »
 * itself, in the print language (interface copy).
 */
export const listPeople = (
  rsvps: readonly RsvpDto[],
  mealOptions: readonly string[],
): readonly ListedPerson[] => {
  const mealAt = (reply: RsvpDto, position: number): string | null => {
    const chosen = reply.details.meals[position]
    return chosen !== undefined && chosen !== '' && mealOptions.includes(chosen) ? chosen : null
  }
  const people: ListedPerson[] = []
  for (const reply of printRowsOf(rsvps)) {
    const guest = clean(reply.name)
    const first = firstWordOf(guest)
    const count = headcountOf(reply)
    people.push({
      key: replyKey(reply.id, 0),
      name: guest,
      first,
      meal: mealAt(reply, 0),
      replyId: reply.id,
      position: 0,
      ofGuest: null,
    })
    for (let position = 1; position < count; position++) {
      const given = clean(reply.details.companions[position - 1] ?? '')
      const name = clip(given, TABLE_TEXT_LIMITS.companion)
      people.push({
        key: replyKey(reply.id, position),
        name,
        first: given === '' ? '' : firstWordOf(name),
        meal: mealAt(reply, position),
        replyId: reply.id,
        position,
        ofGuest: given === '' ? first : null,
      })
    }
  }
  return people
}

/** The names of a pasted list, one per line: blank lines dropped, long names cut, at most 1000. */
export const parseAddedNames = (text: string): readonly string[] =>
  text
    .split(/\r?\n/)
    .map((line) => clip(clean(line), TABLE_TEXT_LIMITS.name))
    .filter((line) => line !== '')
    .slice(0, ADDED_NAMES_MAX)

/** The people to print: the listed ones the host kept, then the added names, in the chosen form. */
export const peopleToPrint = (
  listed: readonly ListedPerson[],
  settings: PeopleSettings,
  defaultTable: string,
): readonly TablePerson[] => {
  const left = new Set(settings.excluded)
  const tableOf = (key: string): string =>
    clip(clean(settings.tables[key] ?? defaultTable), TABLE_TEXT_LIMITS.table)
  const printed: TablePerson[] = []
  for (const person of listed) {
    if (left.has(person.key)) continue
    // The guest's own reply keeps the name as written; a companion has only a first name.
    const name = person.position === 0 && settings.nameForm === 'first' ? person.first : person.name
    printed.push({
      key: person.key,
      name,
      first: person.first,
      meal: settings.mealOnBack ? person.meal : null,
      table: tableOf(person.key),
      ofGuest: person.ofGuest,
    })
  }
  settings.added.forEach((added, index) => {
    const key = addedKey(index)
    if (left.has(key)) return
    printed.push({
      key,
      name: settings.nameForm === 'first' ? firstWordOf(added) : added,
      first: firstWordOf(added),
      meal: null,
      table: tableOf(key),
      ofGuest: null,
    })
  })
  return printed
}

/**
 * The settings with what no longer means anything forgotten: a position that is gone (the reply
 * counts fewer people), a reply that was erased, an added name that is no longer in the list. A
 * reply that is now « peut-être » keeps its settings: it may come back.
 */
export const pruneSettings = (
  settings: PeopleSettings,
  rsvps: readonly RsvpDto[],
): PeopleSettings => {
  const alive = (key: string): boolean => {
    if (key.startsWith('+')) return Number(key.slice(1)) < settings.added.length
    const [id = '', rawPosition = ''] = key.split('#')
    const reply = rsvps.find((candidate) => candidate.id === id)
    return reply !== undefined && Number(rawPosition) < headcountOf(reply)
  }
  const tables = Object.fromEntries(Object.entries(settings.tables).filter(([key]) => alive(key)))
  const excluded = settings.excluded.filter(alive)
  if (
    excluded.length === settings.excluded.length &&
    Object.keys(tables).length === Object.keys(settings.tables).length
  ) {
    return settings
  }
  return { ...settings, excluded, tables }
}

/** A short digest of the list: the key the text fitting is re-run on, instead of the whole JSON. */
export const digestOf = (people: readonly TablePerson[]): string => {
  let hash = 0x811c9dc5
  for (const person of people) {
    for (const char of `${person.name}|${person.first}|${person.meal ?? ''}|${person.table}\n`) {
      hash ^= char.codePointAt(0) as number
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
  }
  return `${people.length}:${hash.toString(36)}`
}
