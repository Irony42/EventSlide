import { describe, expect, it } from 'vitest'
import {
  MENU_COURSES_MAX,
  MENU_DISHES_MAX,
  MENU_DISHES_PER_COURSE_MAX,
  MENU_DISH_MAX_CHARS,
  MENU_LABEL_MAX_CHARS,
} from '../src/domain/events/eventMenu'
import { MENU_LIMITS } from '../web/src/features/admin/table/tableMenu'

// The web app may not import the domain, so the table workshop writes the menu's bounds out: this
// ties the two copies.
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
