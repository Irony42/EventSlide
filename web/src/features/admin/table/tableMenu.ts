import type { EventMenuDto } from '../../../lib/api/dto'

/**
 * The menu's draft, as the editor holds it, and the rules around saving it (spec 52 §3.1, pure).
 *
 * The bounds are the server's (`src/domain/events/eventMenu.ts`, the source of truth; the contract
 * test next to this file fails if the copies drift): the editor shows them, the server holds them.
 * An empty row is not an error: a blank dish and a course with no dish are dropped when saving.
 */
export const MENU_LIMITS = {
  courses: 7,
  label: 30,
  dishesPerCourse: 6,
  dishes: 16,
  dish: 80,
} as const

export interface MenuDraft {
  readonly courses: readonly { readonly label: string; readonly dishes: readonly string[] }[]
  readonly showOnInvite: boolean
}

export const EMPTY_MENU_DRAFT: MenuDraft = { courses: [], showOnInvite: true }

const singleLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** What is sent and what is compared: every text on one line, blank dishes and empty courses gone. */
export const cleanMenu = (draft: MenuDraft): EventMenuDto => ({
  courses: draft.courses
    .map((course) => ({
      label: singleLine(course.label),
      dishes: course.dishes.map(singleLine).filter((dish) => dish !== ''),
    }))
    .filter((course) => course.dishes.length > 0),
  showOnInvite: draft.showOnInvite,
})

export const menuDraftOf = (menu: EventMenuDto): MenuDraft => ({
  courses: menu.courses.map((course) => ({ label: course.label, dishes: [...course.dishes] })),
  showOnInvite: menu.showOnInvite,
})

export const sameMenu = (a: EventMenuDto, b: EventMenuDto): boolean =>
  a.showOnInvite === b.showOnInvite &&
  a.courses.length === b.courses.length &&
  a.courses.every((course, index) => {
    const other = b.courses[index]
    return (
      other !== undefined &&
      course.label === other.label &&
      course.dishes.length === other.dishes.length &&
      course.dishes.every((dish, at) => dish === other.dishes[at])
    )
  })

/** The draft has changes the server does not have: Print waits for « Enregistrer ». */
export const isMenuDirty = (saved: EventMenuDto, draft: MenuDraft): boolean =>
  !sameMenu(saved, cleanMenu(draft))

export const dishCountOf = (draft: MenuDraft): number =>
  draft.courses.reduce((sum, course) => sum + course.dishes.length, 0)

/** Whether the editor may add a course, and a dish to one. */
export const canAddCourse = (draft: MenuDraft): boolean =>
  draft.courses.length < MENU_LIMITS.courses

export const canAddDish = (draft: MenuDraft, course: number): boolean =>
  (draft.courses[course]?.dishes.length ?? MENU_LIMITS.dishesPerCourse) <
    MENU_LIMITS.dishesPerCourse && dishCountOf(draft) < MENU_LIMITS.dishes

/**
 * « Reprendre les plats du formulaire »: a course of the replies form's meal options (six at most),
 * added after the others. It is a copy: the course is not linked to the form afterwards. `null`
 * when the course would break a bound (no option, or no room left for a course or for its dishes).
 */
export const withFormMeals = (
  draft: MenuDraft,
  options: readonly string[],
  label: string,
): MenuDraft | null => {
  const dishes = options
    .map(singleLine)
    .filter((dish) => dish !== '')
    .slice(0, MENU_LIMITS.dishesPerCourse)
  if (dishes.length === 0 || !canAddCourse(draft)) return null
  if (dishCountOf(draft) + dishes.length > MENU_LIMITS.dishes) return null
  return { ...draft, courses: [...draft.courses, { label: singleLine(label), dishes }] }
}
