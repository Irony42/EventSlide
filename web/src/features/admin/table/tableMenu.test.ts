import { describe, expect, it } from 'vitest'
import {
  MENU_COURSES_MAX,
  MENU_DISHES_MAX,
  MENU_DISHES_PER_COURSE_MAX,
  MENU_DISH_MAX_CHARS,
  MENU_LABEL_MAX_CHARS,
} from '../../../../../src/domain/events/eventMenu'
import {
  EMPTY_MENU_DRAFT,
  MENU_LIMITS,
  canAddCourse,
  canAddDish,
  cleanMenu,
  isMenuDirty,
  menuDraftOf,
  sameMenu,
  withFormMeals,
  type MenuDraft,
} from './tableMenu'

describe('the editor shows the server’s bounds', () => {
  it('copies them from the domain', () => {
    expect(MENU_LIMITS).toEqual({
      courses: MENU_COURSES_MAX,
      label: MENU_LABEL_MAX_CHARS,
      dishesPerCourse: MENU_DISHES_PER_COURSE_MAX,
      dishes: MENU_DISHES_MAX,
      dish: MENU_DISH_MAX_CHARS,
    })
  })
})

const draft = (courses: MenuDraft['courses']): MenuDraft => ({ courses, showOnInvite: true })

describe('cleanMenu', () => {
  it('puts every text on one line and drops blank dishes and courses with no dish', () => {
    expect(
      cleanMenu(
        draft([
          { label: '  Entrée ', dishes: ['Salade  \n verte', '  ', 'Soupe'] },
          { label: 'Vide', dishes: ['', ' '] },
        ]),
      ),
    ).toEqual({
      courses: [{ label: 'Entrée', dishes: ['Salade verte', 'Soupe'] }],
      showOnInvite: true,
    })
  })
})

describe('isMenuDirty', () => {
  const saved = { courses: [{ label: 'Plat', dishes: ['Poisson'] }], showOnInvite: true }

  it('is false for the saved menu, and for a draft that cleans to it', () => {
    expect(isMenuDirty(saved, menuDraftOf(saved))).toBe(false)
    expect(
      isMenuDirty(
        saved,
        draft([
          { label: 'Plat ', dishes: ['Poisson', ''] },
          { label: '', dishes: [''] },
        ]),
      ),
    ).toBe(false)
  })

  it('is true for a changed dish, label, switch or course count', () => {
    expect(isMenuDirty(saved, draft([{ label: 'Plat', dishes: ['Viande'] }]))).toBe(true)
    expect(isMenuDirty(saved, draft([{ label: 'Plats', dishes: ['Poisson'] }]))).toBe(true)
    expect(isMenuDirty(saved, { ...menuDraftOf(saved), showOnInvite: false })).toBe(true)
    expect(isMenuDirty(saved, EMPTY_MENU_DRAFT)).toBe(true)
    expect(
      sameMenu(saved, { ...saved, courses: [{ label: 'Plat', dishes: ['Poisson', 'x'] }] }),
    ).toBe(false)
  })
})

describe('what the editor may add', () => {
  it('stops at 7 courses, 6 dishes in a course and 16 dishes in all', () => {
    const full = draft(Array.from({ length: 7 }, () => ({ label: '', dishes: ['a'] })))
    expect(canAddCourse(full)).toBe(false)
    expect(canAddCourse(EMPTY_MENU_DRAFT)).toBe(true)
    const six = draft([
      { label: '', dishes: ['1', '2', '3', '4', '5', '6'] },
      { label: '', dishes: ['a'] },
    ])
    expect(canAddDish(six, 0)).toBe(false)
    expect(canAddDish(six, 1)).toBe(true)
    const sixteen = draft([
      { label: '', dishes: ['1', '2', '3', '4', '5', '6'] },
      { label: '', dishes: ['1', '2', '3', '4', '5', '6'] },
      { label: '', dishes: ['1', '2', '3', '4'] },
    ])
    expect(canAddDish(sixteen, 2)).toBe(false)
    expect(canAddDish(sixteen, 9)).toBe(false)
  })
})

describe('withFormMeals', () => {
  it('adds a course of the form’s meals, six at most, as a copy', () => {
    const added = withFormMeals(EMPTY_MENU_DRAFT, ['A', 'B', 'C', 'D', 'E', 'F', 'G'], ' Plat ')
    expect(added?.courses).toEqual([{ label: 'Plat', dishes: ['A', 'B', 'C', 'D', 'E', 'F'] }])
  })

  it('refuses when it would break a bound', () => {
    expect(withFormMeals(EMPTY_MENU_DRAFT, [], 'Plat')).toBeNull()
    expect(withFormMeals(EMPTY_MENU_DRAFT, ['', ' '], 'Plat')).toBeNull()
    const sevenCourses = draft(Array.from({ length: 7 }, () => ({ label: '', dishes: ['a'] })))
    expect(withFormMeals(sevenCourses, ['A', 'B'], 'Plat')).toBeNull()
    const fifteen = draft([
      { label: '', dishes: ['1', '2', '3', '4', '5', '6'] },
      { label: '', dishes: ['1', '2', '3', '4', '5', '6'] },
      { label: '', dishes: ['1', '2', '3'] },
    ])
    expect(withFormMeals(fifteen, ['A', 'B'], 'Plat')).toBeNull()
    expect(withFormMeals(fifteen, ['A'], 'Plat')?.courses).toHaveLength(4)
  })
})
