import { describe, expect, it } from 'vitest'
import { GUEST_MAIL_KINDS, isGuestMailKind } from './guestMailKind'

describe('isGuestMailKind', () => {
  it.each(GUEST_MAIL_KINDS)('knows %s', (kind) => {
    expect(isGuestMailKind(kind)).toBe(true)
  })

  it.each(['madeUp', '', 'RECEIPT', 3, null, undefined])('refuses %s', (value) => {
    expect(isGuestMailKind(value)).toBe(false)
  })

  it('has nine kinds: G1 to G8 and G8b', () => {
    expect(GUEST_MAIL_KINDS).toHaveLength(9)
  })
})
