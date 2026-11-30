import { describe, expect, it } from 'vitest'
import { addressHeldBack, replyOpensAddress } from './addressReveal'

describe('addressHeldBack', () => {
  it('holds the address back when the host asked and replies are on', () => {
    expect(addressHeldBack({ addressAfterReply: true, rsvpEnabled: true })).toBe(true)
  })

  it('shows it while replies are off: nobody could answer to read it', () => {
    expect(addressHeldBack({ addressAfterReply: true, rsvpEnabled: false })).toBe(false)
  })

  it('shows it when the host did not ask', () => {
    expect(addressHeldBack({ addressAfterReply: false, rsvpEnabled: true })).toBe(false)
  })
})

describe('replyOpensAddress', () => {
  it('opens it to a "yes" and a "maybe"', () => {
    expect(replyOpensAddress('yes')).toBe(true)
    expect(replyOpensAddress('maybe')).toBe(true)
  })

  it('keeps it from a "no" and from the waiting list', () => {
    expect(replyOpensAddress('no')).toBe(false)
    expect(replyOpensAddress('waitlist')).toBe(false)
  })
})
