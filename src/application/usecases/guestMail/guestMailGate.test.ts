import { describe, expect, it } from 'vitest'
import { asEventId } from '../../../domain/shared/ids'
import { createGuestMailGate } from './guestMailGate'

const EVENT = asEventId('evt-wedding')
const OPEN = {
  invitationSwitchOn: true,
  invitationCancelled: false,
  eventTakenDown: false,
  clientSuspended: false,
  clientClosing: false,
}

describe('createGuestMailGate', () => {
  it('reads the facts at every call and applies the rule', async () => {
    let facts: typeof OPEN | null = OPEN
    const gate = createGuestMailGate(true, async () => facts)

    expect(await gate(EVENT, 'receipt')).toBe(true)
    facts = { ...OPEN, clientSuspended: true }
    expect(await gate(EVENT, 'receipt')).toBe(false)
    facts = { ...OPEN, invitationCancelled: true }
    expect(await gate(EVENT, 'cancelled')).toBe(true)
    expect(await gate(EVENT, 'eve')).toBe(false)
  })

  it('is closed without reading anything when GUEST_MAILS is off', async () => {
    let reads = 0
    const gate = createGuestMailGate(false, async () => {
      reads += 1
      return OPEN
    })

    expect(await gate(EVENT, 'receipt')).toBe(false)
    expect(reads).toBe(0)
  })

  it('is closed for an event that is gone', async () => {
    expect(await createGuestMailGate(true, async () => null)(EVENT, 'receipt')).toBe(false)
  })
})
