import { describe, expect, it } from 'vitest'
import { guestMailGateOpen, type GuestMailGateFacts } from './guestMailGate'
import { GUEST_MAIL_KINDS } from './guestMailKind'

const OPEN: GuestMailGateFacts = {
  featureOn: true,
  invitationSwitchOn: true,
  invitationCancelled: false,
  eventTakenDown: false,
  clientSuspended: false,
  clientClosing: false,
}

describe('guestMailGateOpen', () => {
  it.each(GUEST_MAIL_KINDS)('lets a %s through when every condition holds', (kind) => {
    expect(guestMailGateOpen(OPEN, kind)).toBe(true)
  })

  it.each([
    ['GUEST_MAILS is off', { featureOn: false }],
    ["the host's switch is off", { invitationSwitchOn: false }],
    ['the operator took the event down', { eventTakenDown: true }],
    ['the client is suspended', { clientSuspended: true }],
    ['the client is closing', { clientClosing: true }],
  ] satisfies [string, Partial<GuestMailGateFacts>][])(
    'is closed for every kind when %s',
    (_name, over) => {
      for (const kind of GUEST_MAIL_KINDS) {
        expect(guestMailGateOpen({ ...OPEN, ...over }, kind)).toBe(false)
      }
    },
  )

  it('lets a cancelled invitation send only the cancellation and its undoing', () => {
    const cancelled = { ...OPEN, invitationCancelled: true }

    expect(guestMailGateOpen(cancelled, 'cancelled')).toBe(true)
    expect(guestMailGateOpen(cancelled, 'restored')).toBe(true)
    for (const kind of GUEST_MAIL_KINDS.filter((k) => k !== 'cancelled' && k !== 'restored')) {
      expect(guestMailGateOpen(cancelled, kind)).toBe(false)
    }
  })

  it('keeps even a cancellation back when the event is taken down', () => {
    expect(
      guestMailGateOpen({ ...OPEN, invitationCancelled: true, eventTakenDown: true }, 'cancelled'),
    ).toBe(false)
  })
})
