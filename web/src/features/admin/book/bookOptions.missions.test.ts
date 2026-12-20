import { describe, expect, it } from 'vitest'
import {
  SHEET_WANTED,
  initialChoices,
  optionsOf,
  type BookChoices,
  type BookLimits,
} from './bookOptions'

const EVENT = { name: 'Mariage', ambiance: 'classique' } as unknown as Parameters<
  typeof initialChoices
>[1]
const LIMITS: BookLimits = {
  photos: 10,
  messages: 0,
  maxPhotos: 200,
  maxMessages: 50,
  printOffered: false,
}

describe('the missions choice (spec 49)', () => {
  it('is ticked for a first book, since the chapter makes no page without answers', () => {
    expect(initialChoices(null, EVENT, 10, 200).missions).toBe(true)
  })

  it('is the stored book’s own otherwise: absent means off', () => {
    const last = { options: { title: 'x', selection: { kind: 'all' } } } as unknown as Parameters<
      typeof initialChoices
    >[0]
    expect(initialChoices(last, EVENT, 10, 200).missions).toBe(false)
    const on = {
      options: { title: 'x', selection: { kind: 'all' }, missions: true },
    } as unknown as Parameters<typeof initialChoices>[0]
    expect(initialChoices(on, EVENT, 10, 200).missions).toBe(true)
  })

  it('goes to the server only when ticked', () => {
    const base = initialChoices(null, EVENT, 10, 200)
    expect(optionsOf(base, LIMITS)).toMatchObject({ missions: true })
    expect(optionsOf({ ...base, missions: false } as BookChoices, LIMITS)).not.toHaveProperty(
      'missions',
    )
  })

  it('is looked at on the opening page of the chapter', () => {
    const page = (template: string) => ({ kind: 'page', page: { template } }) as never
    expect(SHEET_WANTED.missions(page('missionOpen'))).toBe(true)
    expect(SHEET_WANTED.missions(page('missionSheet'))).toBe(false)
    expect(SHEET_WANTED.missions({ kind: 'cover' } as never)).toBe(false)
  })
})
