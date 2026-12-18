import { describe, expect, it } from 'vitest'
import type { RsvpAnswer } from '../guestRsvps/rsvp'
import { aRsvp } from '../guestRsvps/testing/rsvpFixtures'
import { GUEST_MAIL_KINDS, type GuestMailKind } from './guestMailKind'
import { filterGuestMailRecipients, guestMailRecipients } from './guestMailRecipients'

const ALL: readonly RsvpAnswer[] = ['yes', 'maybe', 'no', 'waitlist']

/** Spec 45, section 3.1 and decision 45-8, written out: who each mail is for. */
const TABLE: Readonly<Record<GuestMailKind, readonly RsvpAnswer[]>> = {
  receipt: ALL,
  recover: ALL,
  promoted: ['yes'],
  changed: ['yes', 'maybe', 'waitlist'],
  eve: ['yes'],
  maybeNudge: ['maybe'],
  album: ['yes', 'maybe'],
  cancelled: ['yes', 'maybe', 'waitlist'],
  restored: ['yes', 'maybe', 'waitlist'],
}

describe('guestMailRecipients', () => {
  it.each(GUEST_MAIL_KINDS.flatMap((kind) => ALL.map((answer) => [kind, answer] as const)))(
    'for %s, a reply that says %s',
    (kind, answer) => {
      expect(guestMailRecipients(kind, aRsvp({ answer }))).toBe(TABLE[kind].includes(answer))
    },
  )

  it.each(GUEST_MAIL_KINDS)('never writes %s to a reply the host typed', (kind) => {
    expect(guestMailRecipients(kind, aRsvp({ answer: 'yes', source: 'host' }))).toBe(false)
  })

  it.each(['open', 'household'] as const)(
    'writes to a reply that came from a guest (%s)',
    (source) => {
      expect(guestMailRecipients('eve', aRsvp({ answer: 'yes', source }))).toBe(true)
    },
  )

  it('keeps the replies of a list that the mail is for', () => {
    const list = [
      aRsvp({ id: 'a', answer: 'yes' }),
      aRsvp({ id: 'b', answer: 'maybe' }),
      aRsvp({ id: 'c', answer: 'yes', source: 'host' }),
    ]

    expect(filterGuestMailRecipients('eve', list).map((r) => r.id)).toEqual(['a'])
  })
})
