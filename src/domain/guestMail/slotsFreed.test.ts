import { describe, expect, it } from 'vitest'
import { freedKey, slotsFreed } from './slotsFreed'

const people = (...counts: number[]) => counts.map((n) => ({ people: n }))

describe('slotsFreed', () => {
  it('counts the free places, the waiting replies and those that fit', () => {
    expect(slotsFreed({ yes: { people: 8 } }, people(1, 2, 4), { capacity: 10 })).toEqual({
      free: 2,
      waiting: 3,
      fitting: 2,
    })
  })

  it('fits a reply of exactly the free places', () => {
    expect(slotsFreed({ yes: { people: 8 } }, people(2), { capacity: 10 })).toEqual({
      free: 2,
      waiting: 1,
      fitting: 1,
    })
  })

  it('has nothing to tell when no waiting reply fits: a party of four needs four places', () => {
    expect(slotsFreed({ yes: { people: 8 } }, people(4, 3), { capacity: 10 })).toBeNull()
  })

  it('has nothing to tell when nobody waits', () => {
    expect(slotsFreed({ yes: { people: 8 } }, [], { capacity: 10 })).toBeNull()
  })

  it('has nothing to tell when the house is full', () => {
    expect(slotsFreed({ yes: { people: 10 } }, people(1), { capacity: 10 })).toBeNull()
    expect(slotsFreed({ yes: { people: 12 } }, people(1), { capacity: 10 })).toBeNull()
  })

  it('has nothing to tell when the places are not limited', () => {
    expect(slotsFreed({ yes: { people: 8 } }, people(1), { capacity: null })).toBeNull()
  })
})

describe('freedKey', () => {
  it('is the free places and the waiting replies, so one state is mailed once', () => {
    expect(freedKey({ free: 2, waiting: 3, fitting: 1 })).toBe('freed@2/3')
  })
})
