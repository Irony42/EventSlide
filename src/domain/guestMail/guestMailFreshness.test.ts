import { describe, expect, it } from 'vitest'
import { guestMailFreshUntil, isFreshGuestMail } from './guestMailFreshness'

const at = (iso: string): Date => new Date(iso)
const HOUR = 3_600_000

describe('guestMailFreshUntil', () => {
  const TRIGGER = at('2026-12-10T10:00:00.000Z')
  const START = at('2026-12-20T18:00:00.000Z')

  it('keeps an immediate mail (G1, G7) ten minutes', () => {
    expect(guestMailFreshUntil('receipt', TRIGGER, null)).toEqual(at('2026-12-10T10:10:00.000Z'))
    expect(guestMailFreshUntil('album', TRIGGER, null)).toEqual(at('2026-12-10T10:10:00.000Z'))
  })

  it('keeps a recovery link one hour', () => {
    expect(guestMailFreshUntil('recover', TRIGGER, null)).toEqual(
      new Date(TRIGGER.getTime() + HOUR),
    )
  })

  it('keeps a promotion 72 hours, and never past the start', () => {
    expect(guestMailFreshUntil('promoted', TRIGGER, START)).toEqual(at('2026-12-13T10:00:00.000Z'))
    const soon = at('2026-12-11T09:00:00.000Z')
    expect(guestMailFreshUntil('promoted', TRIGGER, soon)).toEqual(soon)
  })

  it('keeps a change, the eve and the nudge until their bound, the start and the deadline', () => {
    expect(guestMailFreshUntil('changed', TRIGGER, START)).toEqual(START)
    expect(guestMailFreshUntil('maybeNudge', TRIGGER, START)).toEqual(START)
    // The eve's own window (10:00 to 21:00 the day before) ends hours before the start: this bound is a backstop.
    expect(guestMailFreshUntil('eve', TRIGGER, START)).toEqual(START)
  })

  it('keeps a cancellation a week, and a reinstatement a week or until the start', () => {
    expect(guestMailFreshUntil('cancelled', TRIGGER, null)).toEqual(at('2026-12-17T10:00:00.000Z'))
    expect(guestMailFreshUntil('restored', TRIGGER, START)).toEqual(at('2026-12-17T10:00:00.000Z'))
    const soon = at('2026-12-12T09:00:00.000Z')
    expect(guestMailFreshUntil('restored', TRIGGER, soon)).toEqual(soon)
  })

  it.each(['promoted', 'changed', 'eve', 'maybeNudge', 'restored'] as const)(
    'treats %s with no bound as stale: a mail whose limit is unknown is not sent',
    (kind) => {
      expect(isFreshGuestMail(kind, TRIGGER, TRIGGER, null)).toBe(false)
    },
  )
})

describe('isFreshGuestMail', () => {
  const TRIGGER = at('2026-12-10T10:00:00.000Z')

  it('is fresh strictly before the end and stale at it', () => {
    expect(isFreshGuestMail('recover', TRIGGER, at('2026-12-10T10:59:59.999Z'))).toBe(true)
    expect(isFreshGuestMail('recover', TRIGGER, at('2026-12-10T11:00:00.000Z'))).toBe(false)
  })

  it('takes the bound as a fourth argument', () => {
    const start = at('2026-12-10T12:00:00.000Z')

    expect(isFreshGuestMail('changed', TRIGGER, at('2026-12-10T11:59:00.000Z'), start)).toBe(true)
    expect(isFreshGuestMail('changed', TRIGGER, at('2026-12-10T12:00:00.000Z'), start)).toBe(false)
  })
})
