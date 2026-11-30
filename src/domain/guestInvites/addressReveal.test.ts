import { describe, expect, it } from 'vitest'
import { addressHeldBack, replyOpensAddress } from './addressReveal'

describe('addressHeldBack', () => {
  it('holds the address back when the host asked and a guest may still answer', () => {
    expect(addressHeldBack({ addressAfterReply: true, rsvpState: 'open' })).toBe(true)
    expect(addressHeldBack({ addressAfterReply: true, rsvpState: 'full' })).toBe(true)
  })

  it('shows it once nobody can answer: replies off, closed, or the party begun', () => {
    expect(addressHeldBack({ addressAfterReply: true, rsvpState: 'off' })).toBe(false)
    expect(addressHeldBack({ addressAfterReply: true, rsvpState: 'closed' })).toBe(false)
  })

  it('shows it when the host did not ask', () => {
    expect(addressHeldBack({ addressAfterReply: false, rsvpState: 'open' })).toBe(false)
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
