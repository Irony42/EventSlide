import { DomainError } from '../shared/errors'
import { isPlainObject } from '../shared/plainObject'
import { characterCount, toSingleLine } from '../shared/plainText'
import { err, ok, type Result } from '../shared/result'

/**
 * The menu of an event (spec 52): what is served, written once by the host, printed on the tables
 * and shown on the guest invitation.
 *
 * - **Courses** ("moments"), in the host's order: at most {@link MENU_COURSES_MAX}. A course has an
 *   optional label ("Entrée", up to {@link MENU_LABEL_MAX_CHARS} characters, may be empty) and 1 to
 *   {@link MENU_DISHES_PER_COURSE_MAX} dishes of up to {@link MENU_DISH_MAX_CHARS} characters. At most
 *   {@link MENU_DISHES_MAX} dishes in all.
 * - **A course with no dish is removed**, and so is a blank dish: an editor's empty rows are not an
 *   error.
 * - **Content, not interface**: plain text, one line each, kept as typed after cleaning, never
 *   translated.
 * - `showOnInvite` (default `true`) says whether the guest invitation page shows it.
 *
 * It lives in its own table, not in the invitation (saving it must not create the invitation row)
 * and not in the event's settings: see ADR 0031.
 */

export const MENU_COURSES_MAX = 7
export const MENU_LABEL_MAX_CHARS = 30
/** The same ceiling as the replies form's meal options (`MEAL_OPTIONS_MAX`). */
export const MENU_DISHES_PER_COURSE_MAX = 6
export const MENU_DISHES_MAX = 16
export const MENU_DISH_MAX_CHARS = 80

export interface MenuCourse {
  /** The host's own label, `''` when none. */
  readonly label: string
  readonly dishes: readonly string[]
}

export interface EventMenu {
  readonly courses: readonly MenuCourse[]
  readonly showOnInvite: boolean
}

export const EMPTY_EVENT_MENU: EventMenu = { courses: [], showOnInvite: true }

const MENU_KEYS: readonly string[] = ['courses', 'showOnInvite']
const COURSE_KEYS: readonly string[] = ['label', 'dishes']

const invalid = (): DomainError =>
  DomainError.invalid('eventMenu.invalid', { max: MENU_COURSES_MAX })

const tooManyDishes = (): DomainError =>
  DomainError.invalid('eventMenu.tooManyDishes', {
    max: MENU_DISHES_MAX,
    maxPerCourse: MENU_DISHES_PER_COURSE_MAX,
  })

/** A label read: `null` when out of bounds. */
const labelOf = (raw: string): string | null => {
  const cleaned = toSingleLine(raw)
  return characterCount(cleaned) <= MENU_LABEL_MAX_CHARS ? cleaned : null
}

/** A dish read: `''` for a blank one, `null` when out of bounds. */
const dishOf = (raw: string): string | null => {
  const cleaned = toSingleLine(raw)
  return characterCount(cleaned) <= MENU_DISH_MAX_CHARS ? cleaned : null
}

const isStringList = (raw: unknown): raw is readonly string[] =>
  Array.isArray(raw) && raw.every((entry) => typeof entry === 'string')

/**
 * The menu as the host sends it, every field judged: an unknown key or a wrong type is
 * `eventMenu.invalid`; more than {@link MENU_COURSES_MAX} courses is the same; a label, a dish or a
 * count out of bounds each has its own code.
 */
export const applyEventMenu = (raw: unknown): Result<EventMenu, DomainError> => {
  if (!isPlainObject(raw) || Object.keys(raw).some((key) => !MENU_KEYS.includes(key))) {
    return err(invalid())
  }
  const rawCourses = raw['courses']
  if (!Array.isArray(rawCourses)) return err(invalid())
  const showOnInvite = raw['showOnInvite']
  if (showOnInvite !== undefined && typeof showOnInvite !== 'boolean') return err(invalid())

  const courses: MenuCourse[] = []
  let total = 0
  for (const entry of rawCourses as readonly unknown[]) {
    if (!isPlainObject(entry) || Object.keys(entry).some((key) => !COURSE_KEYS.includes(key))) {
      return err(invalid())
    }
    const rawLabel = entry['label']
    const rawDishes = entry['dishes']
    if (typeof rawLabel !== 'string' || !isStringList(rawDishes)) return err(invalid())

    const label = labelOf(rawLabel)
    if (label === null) {
      return err(DomainError.invalid('eventMenu.courseLabelInvalid', { max: MENU_LABEL_MAX_CHARS }))
    }
    const dishes: string[] = []
    for (const rawDish of rawDishes) {
      const dish = dishOf(rawDish)
      if (dish === null) {
        return err(DomainError.invalid('eventMenu.dishInvalid', { max: MENU_DISH_MAX_CHARS }))
      }
      if (dish !== '') dishes.push(dish)
    }
    if (dishes.length === 0) continue
    if (dishes.length > MENU_DISHES_PER_COURSE_MAX) return err(tooManyDishes())
    total += dishes.length
    if (total > MENU_DISHES_MAX) return err(tooManyDishes())
    courses.push({ label, dishes })
  }
  if (courses.length > MENU_COURSES_MAX) return err(invalid())
  return ok({ courses, showOnInvite: showOnInvite ?? true })
}

/**
 * A stored menu read back, **never failing**: a course or a dish a rule tightened later refuses is
 * dropped, a course keeps its first {@link MENU_DISHES_PER_COURSE_MAX} dishes, and at most
 * {@link MENU_COURSES_MAX} courses and {@link MENU_DISHES_MAX} dishes survive. The page then simply
 * shows less.
 */
export const restoreEventMenu = (raw: unknown): EventMenu => {
  if (!isPlainObject(raw) || !Array.isArray(raw['courses'])) return EMPTY_EVENT_MENU
  const showOnInvite = typeof raw['showOnInvite'] === 'boolean' ? raw['showOnInvite'] : true

  const courses: MenuCourse[] = []
  let total = 0
  for (const entry of raw['courses'] as readonly unknown[]) {
    if (courses.length === MENU_COURSES_MAX || total === MENU_DISHES_MAX) break
    if (
      !isPlainObject(entry) ||
      typeof entry['label'] !== 'string' ||
      !isStringList(entry['dishes'])
    ) {
      continue
    }
    const label = labelOf(entry['label'])
    if (label === null) continue
    const dishes: string[] = []
    for (const rawDish of entry['dishes']) {
      const dish = dishOf(rawDish)
      if (dish !== null && dish !== '') dishes.push(dish)
    }
    const kept = dishes.slice(0, Math.min(MENU_DISHES_PER_COURSE_MAX, MENU_DISHES_MAX - total))
    if (kept.length === 0) continue
    total += kept.length
    courses.push({ label, dishes: kept })
  }
  return { courses, showOnInvite }
}

/** Whether a menu has nothing to show: no course. */
export const isEmptyEventMenu = (menu: EventMenu): boolean => menu.courses.length === 0

/** Whether two menus say the same thing, course by course, in order. */
export const eventMenuEquals = (a: EventMenu, b: EventMenu): boolean =>
  a.showOnInvite === b.showOnInvite &&
  a.courses.length === b.courses.length &&
  a.courses.every((course, at) => {
    const other = b.courses[at]
    return (
      other !== undefined &&
      course.label === other.label &&
      course.dishes.length === other.dishes.length &&
      course.dishes.every((dish, index) => dish === other.dishes[index])
    )
  })
