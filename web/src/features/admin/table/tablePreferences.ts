import { SUPPORTED_LOCALES, type Locale } from '../../../lib/i18n/locale'
import {
  TABLE_TEXT_LIMITS,
  isDefisFormat,
  isTableCollection,
  isTableScreenObject,
  type DefisFormat,
  type TableCollection,
  type TableScreenObject,
} from '../../../lib/print/tableDesigns'
import { isHexColour } from '../print/printKit'
import type { PrintView } from '../print/printWorkshop'
import {
  ADDED_NAMES_MAX,
  DEFAULT_PEOPLE_SETTINGS,
  isNameForm,
  type PeopleSettings,
} from './tablePeople'
import { isTablePanel, type TablePanel } from './tablePanels'

/**
 * What the host last chose on the Table screen, per event, on this device (spec 52 §7).
 *
 * **Personal data lives here, and only here**: the people left out, the table typed for each, and
 * the names the host added by hand are kept in `localStorage`, never sent to the server, like the
 * texts of the cards. So that they do not outlive the evening, **a record older than 90 days is
 * forgotten when it is read**, and « Vider la liste » (`withoutPeople`) clears them at once. The
 * record carries a version and the day it was written; every field is checked on the way in, and a
 * blocked or corrupt storage leaves the screen working with its defaults (read under `try/catch`).
 * Another device, a co-organiser's for one, starts from the defaults.
 */
export interface TablePreferences {
  readonly object?: TableScreenObject
  readonly collection?: TableCollection
  readonly panel?: TablePanel
  readonly view?: PrintView
  /** `#rrggbb`, or `event` for the event's own colour; absent draws the collection's own colour. */
  readonly colour?: string
  readonly defisFormat?: DefisFormat
  readonly language?: Locale
  /** The table's own text (18 characters at most); absent prints no table. */
  readonly table?: string
  /** The first number of a batch of name cards (1-based); absent is the first batch. */
  readonly batchFrom?: number
  readonly people?: Partial<PeopleSettings>
}

/** The colour the host picked is the event's own (its accent), not a fixed one. */
export const EVENT_COLOUR = 'event'

/** How long a record is kept, in days. */
export const TABLE_PREFERENCES_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000
const VERSION = 1

const keyFor = (slug: string): string => `eventslide.table.${slug}`

const isLocale = (value: unknown): value is Locale =>
  SUPPORTED_LOCALES.some((locale) => locale === value)

const isView = (value: unknown): value is PrintView => value === 'card' || value === 'sheet'

const stringsOf = (value: unknown, max: number, each: number): readonly string[] | undefined =>
  Array.isArray(value)
    ? value
        .filter((entry): entry is string => typeof entry === 'string' && entry.length <= each)
        .slice(0, max)
    : undefined

const peopleOf = (value: unknown): Partial<PeopleSettings> | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const raw = value as Record<string, unknown>
  const excluded = stringsOf(raw['excluded'], 5000, 80)
  const added = stringsOf(raw['added'], ADDED_NAMES_MAX, TABLE_TEXT_LIMITS.name * 2)
  const tables: Record<string, string> = {}
  if (typeof raw['tables'] === 'object' && raw['tables'] !== null) {
    for (const [key, table] of Object.entries(raw['tables'])) {
      if (typeof table === 'string' && [...table].length <= TABLE_TEXT_LIMITS.table) {
        tables[key] = table
      }
    }
  }
  return {
    ...(excluded === undefined ? {} : { excluded }),
    ...(added === undefined ? {} : { added }),
    tables,
    ...(isNameForm(raw['nameForm']) ? { nameForm: raw['nameForm'] } : {}),
    ...(typeof raw['mealOnBack'] === 'boolean' ? { mealOnBack: raw['mealOnBack'] } : {}),
  }
}

export const readTablePreferences = (slug: string, now: number = Date.now()): TablePreferences => {
  try {
    const raw = window.localStorage.getItem(keyFor(slug))
    if (raw === null) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return {}
    const record = parsed as Record<string, unknown>
    if (record['v'] !== VERSION) return {}
    const savedAt = record['savedAt']
    if (typeof savedAt !== 'number' || now - savedAt > TABLE_PREFERENCES_DAYS * DAY_MS) {
      window.localStorage.removeItem(keyFor(slug))
      return {}
    }
    const {
      object,
      collection,
      panel,
      view,
      colour,
      defisFormat,
      language,
      table,
      batchFrom,
      people,
    } = record
    const kept = peopleOf(people)
    return {
      ...(isTableScreenObject(object) ? { object } : {}),
      ...(isTableCollection(collection) ? { collection } : {}),
      ...(isTablePanel(panel) ? { panel } : {}),
      ...(isView(view) ? { view } : {}),
      ...(isHexColour(colour)
        ? { colour: colour.toLowerCase() }
        : colour === EVENT_COLOUR
          ? { colour }
          : {}),
      ...(isDefisFormat(defisFormat) ? { defisFormat } : {}),
      ...(isLocale(language) ? { language } : {}),
      ...(typeof table === 'string' && [...table].length <= TABLE_TEXT_LIMITS.table
        ? { table }
        : {}),
      ...(typeof batchFrom === 'number' && Number.isInteger(batchFrom) && batchFrom >= 1
        ? { batchFrom }
        : {}),
      ...(kept === undefined ? {} : { people: kept }),
    }
  } catch {
    return {}
  }
}

export const writeTablePreferences = (
  slug: string,
  preferences: TablePreferences,
  now: number = Date.now(),
): void => {
  try {
    window.localStorage.setItem(
      keyFor(slug),
      JSON.stringify({ ...preferences, v: VERSION, savedAt: now }),
    )
  } catch {
    // Storage is a convenience; the screen works without it.
  }
}

/** « Vider la liste »: the people's settings and the added names go, the design choices stay. */
export const withoutPeople = (preferences: TablePreferences): TablePreferences => {
  const { people: _dropped, batchFrom: _first, ...rest } = preferences
  return rest
}

/** The settings of the people with the defaults filled in. */
export const peopleSettingsOf = (preferences: TablePreferences): PeopleSettings => ({
  ...DEFAULT_PEOPLE_SETTINGS,
  ...preferences.people,
})
