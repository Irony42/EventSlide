import { describe, expect, it } from 'vitest'
import { decideContactChange, type AddressCounter, type HeldContact } from './guestContactChange'

const DAY = '2027-05-01'
const held: HeldContact = { email: 'lea@example.test', stopToken: 'STOP-OLD' }
const counter = (over: Partial<AddressCounter> = {}): AddressCounter => ({
  addressChanges: 1,
  addressChangesDay: DAY,
  ...over,
})
const SET = { email: 'sacha@example.test', stopToken: 'STOP-NEW' }

describe('decideContactChange', () => {
  it('leaves the address alone when the reply says nothing about it', () => {
    expect(decideContactChange(held, counter(), undefined, DAY)).toEqual({ kind: 'keep' })
    expect(decideContactChange(null, null, undefined, DAY)).toEqual({ kind: 'keep' })
  })

  it('erases the address on request, whether or not one is held, at no cost', () => {
    expect(
      decideContactChange(held, counter({ addressChanges: 3 }), { remove: true }, DAY),
    ).toEqual({ kind: 'remove' })
    expect(decideContactChange(null, null, { remove: true }, DAY)).toEqual({ kind: 'remove' })
  })

  it('writes a first address as the first change of the day', () => {
    expect(decideContactChange(null, null, SET, DAY)).toEqual({
      kind: 'write',
      ...SET,
      addressChanges: 1,
      addressChangesDay: DAY,
    })
  })

  it('keeps the held address, its stop token and its count when the same one comes again', () => {
    expect(
      decideContactChange(
        held,
        counter({ addressChanges: 3 }),
        { ...SET, email: 'lea@example.test' },
        DAY,
      ),
    ).toEqual({ kind: 'keep' })
  })

  it('counts a different address as one more change today', () => {
    expect(decideContactChange(held, counter({ addressChanges: 2 }), SET, DAY)).toEqual({
      kind: 'write',
      ...SET,
      addressChanges: 3,
      addressChangesDay: DAY,
    })
  })

  it('refuses a fourth change in a day, and writes nothing', () => {
    expect(decideContactChange(held, counter({ addressChanges: 3 }), SET, DAY)).toEqual({
      kind: 'refused',
    })
  })

  it('refuses a fourth change in a day even when the address was erased in between: the count outlives the row', () => {
    expect(decideContactChange(null, counter({ addressChanges: 3 }), SET, DAY)).toEqual({
      kind: 'refused',
    })
  })

  it('starts the count again on a new day', () => {
    expect(
      decideContactChange(
        held,
        counter({ addressChanges: 3, addressChangesDay: '2027-04-30' }),
        SET,
        DAY,
      ),
    ).toEqual({ kind: 'write', ...SET, addressChanges: 1, addressChangesDay: DAY })
  })
})
