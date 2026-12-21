import { describe, expect, it } from 'vitest'
import type { DomainError } from '../shared/errors'
import type { Result } from '../shared/result'
import {
  applyEventMenu,
  EMPTY_EVENT_MENU,
  eventMenuEquals,
  isEmptyEventMenu,
  MENU_COURSES_MAX,
  MENU_DISHES_MAX,
  MENU_DISHES_PER_COURSE_MAX,
  restoreEventMenu,
} from './eventMenu'

const codeOf = (result: Result<unknown, DomainError>): string | null =>
  result.ok ? null : result.error.code

const course = (label: string, ...dishes: string[]) => ({ label, dishes })

describe('applyEventMenu', () => {
  it('keeps the courses in the order sent, every line cleaned', () => {
    const result = applyEventMenu({
      courses: [course('  Entrée ', ' Velouté\r\nde potiron '), course('', 'Tarte')],
      showOnInvite: false,
    })
    expect(result).toEqual({
      ok: true,
      value: {
        courses: [
          { label: 'Entrée', dishes: ['Velouté de potiron'] },
          { label: '', dishes: ['Tarte'] },
        ],
        showOnInvite: false,
      },
    })
  })

  it('shows the menu on the invitation unless told otherwise', () => {
    const result = applyEventMenu({ courses: [course('Plat', 'Bœuf')] })
    expect(result.ok && result.value.showOnInvite).toBe(true)
  })

  it('drops a course left with no dish, blank dishes included', () => {
    const result = applyEventMenu({
      courses: [course('Entrée'), course('Plat', '  ', 'Bœuf'), course('Dessert', '')],
    })
    expect(result.ok && result.value.courses).toEqual([{ label: 'Plat', dishes: ['Bœuf'] }])
  })

  it('takes a menu with no course as the empty menu', () => {
    expect(applyEventMenu({ courses: [] })).toEqual({
      ok: true,
      value: { courses: [], showOnInvite: true },
    })
  })

  it('accepts seven courses and refuses an eighth', () => {
    const seven = Array.from({ length: MENU_COURSES_MAX }, (_, at) => course(`M${at}`, 'a'))
    expect(applyEventMenu({ courses: seven }).ok).toBe(true)
    expect(codeOf(applyEventMenu({ courses: [...seven, course('M8', 'a')] }))).toBe(
      'eventMenu.invalid',
    )
  })

  it('counts the courses that stay, not the empty rows an editor sends', () => {
    const rows = [
      ...Array.from({ length: MENU_COURSES_MAX }, (_, at) => course(`M${at}`, 'a')),
      course('vide'),
    ]
    expect(applyEventMenu({ courses: rows }).ok).toBe(true)
  })

  it('accepts a label of 30 characters and refuses 31, counted in code points', () => {
    expect(applyEventMenu({ courses: [course('é'.repeat(30), 'a')] }).ok).toBe(true)
    expect(applyEventMenu({ courses: [course('🍷'.repeat(30), 'a')] }).ok).toBe(true)
    expect(codeOf(applyEventMenu({ courses: [course('é'.repeat(31), 'a')] }))).toBe(
      'eventMenu.courseLabelInvalid',
    )
    expect(codeOf(applyEventMenu({ courses: [course('🍷'.repeat(31), 'a')] }))).toBe(
      'eventMenu.courseLabelInvalid',
    )
  })

  it('accepts a dish of 80 characters and refuses 81', () => {
    expect(applyEventMenu({ courses: [course('', 'a'.repeat(80))] }).ok).toBe(true)
    expect(codeOf(applyEventMenu({ courses: [course('', 'a'.repeat(81))] }))).toBe(
      'eventMenu.dishInvalid',
    )
  })

  it('accepts six dishes in a course and refuses a seventh', () => {
    const dishes = ['a', 'b', 'c', 'd', 'e', 'f']
    expect(applyEventMenu({ courses: [course('', ...dishes)] }).ok).toBe(true)
    expect(codeOf(applyEventMenu({ courses: [course('', ...dishes, 'g')] }))).toBe(
      'eventMenu.tooManyDishes',
    )
  })

  it('accepts sixteen dishes in all and refuses a seventeenth', () => {
    const three = (at: number) => course(`M${at}`, 'a', 'b', 'c', 'd', 'e', 'f')
    const sixteen = [three(1), three(2), course('M3', 'a', 'b', 'c', 'd')]
    expect(applyEventMenu({ courses: sixteen }).ok).toBe(true)
    expect(
      codeOf(
        applyEventMenu({ courses: [three(1), three(2), course('M3', 'a', 'b', 'c', 'd', 'e')] }),
      ),
    ).toBe('eventMenu.tooManyDishes')
    expect(MENU_DISHES_MAX).toBe(16)
    expect(MENU_DISHES_PER_COURSE_MAX).toBe(6)
  })

  it.each([
    ['not an object', 'menu'],
    ['null', null],
    ['an array', []],
    ['courses missing', { showOnInvite: true }],
    ['courses not a list', { courses: 'x' }],
    ['an unknown key', { courses: [], extra: 1 }],
    ['showOnInvite not a boolean', { courses: [], showOnInvite: 'yes' }],
    ['a course that is not an object', { courses: ['Entrée'] }],
    ['a course with an unknown key', { courses: [{ label: '', dishes: ['a'], x: 1 }] }],
    ['a label that is not text', { courses: [{ label: 3, dishes: ['a'] }] }],
    ['a missing label', { courses: [{ dishes: ['a'] }] }],
    ['dishes that are not a list', { courses: [{ label: '', dishes: 'a' }] }],
    ['a dish that is not text', { courses: [{ label: '', dishes: [4] }] }],
  ])('refuses %s', (_name, raw) => {
    expect(applyEventMenu(raw).ok).toBe(false)
  })
})

describe('restoreEventMenu', () => {
  it('reads a stored menu back as it was written', () => {
    const menu = { courses: [{ label: 'Plat', dishes: ['Bœuf'] }], showOnInvite: false }
    expect(restoreEventMenu(menu)).toEqual(menu)
  })

  it('never fails: anything unreadable is the empty menu, shown', () => {
    expect(restoreEventMenu(null)).toEqual({ courses: [], showOnInvite: true })
    expect(restoreEventMenu('x')).toEqual({ courses: [], showOnInvite: true })
    expect(restoreEventMenu({ courses: 3 })).toEqual({ courses: [], showOnInvite: true })
  })

  it('drops what a rule tightened later refuses, and keeps the rest', () => {
    const restored = restoreEventMenu({
      courses: [
        { label: 'x'.repeat(40), dishes: ['a'] },
        { label: 'Plat', dishes: ['a'.repeat(100), 'Bœuf'] },
        { label: 'Vide', dishes: [] },
        'junk',
        { label: 'Dessert', dishes: ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7'] },
      ],
      showOnInvite: 'maybe',
    })
    expect(restored).toEqual({
      courses: [
        { label: 'Plat', dishes: ['Bœuf'] },
        { label: 'Dessert', dishes: ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'] },
      ],
      showOnInvite: true,
    })
  })

  it('keeps at most seven courses and sixteen dishes', () => {
    const many = Array.from({ length: 10 }, (_, at) => ({
      label: `M${at}`,
      dishes: ['a', 'b', 'c', 'd', 'e', 'f'],
    }))
    const restored = restoreEventMenu({ courses: many })
    expect(restored.courses.length).toBe(3)
    expect(restored.courses.flatMap((c) => c.dishes).length).toBe(16)
  })
})

describe('eventMenuEquals and isEmptyEventMenu', () => {
  const a = { courses: [{ label: 'Plat', dishes: ['Bœuf', 'Tofu'] }], showOnInvite: true }

  it('says two menus are the same when everything is', () => {
    expect(
      eventMenuEquals(a, { ...a, courses: [{ label: 'Plat', dishes: ['Bœuf', 'Tofu'] }] }),
    ).toBe(true)
  })

  it.each([
    ['the switch', { ...a, showOnInvite: false }],
    ['a label', { ...a, courses: [{ label: 'Dessert', dishes: ['Bœuf', 'Tofu'] }] }],
    ['a dish', { ...a, courses: [{ label: 'Plat', dishes: ['Bœuf', 'Pois'] }] }],
    ['the dish count', { ...a, courses: [{ label: 'Plat', dishes: ['Bœuf'] }] }],
    ['the course count', { ...a, courses: [...a.courses, ...a.courses] }],
    ['the order', { ...a, courses: [{ label: 'Plat', dishes: ['Tofu', 'Bœuf'] }] }],
  ])('tells them apart by %s', (_name, other) => {
    expect(eventMenuEquals(a, other)).toBe(false)
  })

  it('knows the empty menu', () => {
    expect(isEmptyEventMenu(EMPTY_EVENT_MENU)).toBe(true)
    expect(isEmptyEventMenu({ courses: [], showOnInvite: false })).toBe(true)
    expect(isEmptyEventMenu(a)).toBe(false)
  })
})
