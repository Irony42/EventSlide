import { describe, expect, it } from 'vitest'
import { asAccountTokenId, asClientId, asUserId } from '../shared/ids'
import { addDays } from '../shared/time'
import { EmailAddress } from '../users/emailAddress'
import {
  SIGNUP_CLIENT_NAME_MAX,
  SIGNUP_NOTE_MAX,
  SIGNUP_STATUSES,
  claimSignupRequest,
  confirmSignupRequest,
  confirmationOutcome,
  createSignupRequest,
  expireSignupRequest,
  finalizeSignupRequest,
  isSignupStatus,
  signupConfirmationNext,
  signupListedAt,
  refuseSignupRequest,
  releaseSignupRequest,
  firstEveningDay,
  signupPendingExpiresAt,
  type SignupFormInput,
  type SignupRequest,
  type SignupStatus,
} from './signupRequest'

const NOW = new Date('2026-12-01T12:00:00.000Z')
const LATER = new Date('2026-12-02T12:00:00.000Z')

const email = (() => {
  const parsed = EmailAddress.create('camille@example.test')
  if (!parsed.ok) throw new Error('invalid fixture')
  return parsed.value
})()

const form = (over: Partial<SignupFormInput> = {}): SignupFormInput => ({
  id: 'req-1',
  email,
  clientName: 'Mariage de Léa et Hugo',
  locale: 'fr',
  ...over,
})

const fresh = (): SignupRequest => {
  const made = createSignupRequest(form(), NOW)
  if (!made.ok) throw new Error('invalid fixture')
  return made.value
}

const inStatus = (status: SignupStatus): SignupRequest => ({ ...fresh(), status })

const code = (result: { ok: boolean; error?: { code: string } }): string | null =>
  result.ok ? null : (result.error?.code ?? null)

describe('createSignupRequest', () => {
  it('makes an unconfirmed request with nothing decided and no client', () => {
    const made = createSignupRequest(form({ note: 'Un mariage', eventDate: '2027-06-12' }), NOW)

    expect(made.ok && made.value).toMatchObject({
      id: 'req-1',
      status: 'unconfirmed',
      note: 'Un mariage',
      eventDate: '2027-06-12',
      locale: 'fr',
      createdAt: NOW,
      confirmedAt: null,
      decidedAt: null,
      decidedBy: null,
      clientId: null,
      invitationTokenId: null,
    })
    expect(made.ok && made.value.clientName.value).toBe('Mariage de Léa et Hugo')
  })

  describe('the origin', () => {
    it('keeps one of the three origins', () => {
      for (const origin of ['gallery', 'invitation', 'feed'] as const) {
        const made = createSignupRequest(form({ origin }), NOW)
        expect(made.ok && made.value.origin).toBe(origin)
      }
    })

    it('stores a request made with an unknown origin with none', () => {
      for (const origin of ['wall', 'gallery&x=1', 'evt-1', 'x'.repeat(300), 4, null, undefined]) {
        const made = createSignupRequest(form({ origin }), NOW)
        expect(made.ok && made.value.origin, String(origin)).toBeNull()
      }
    })

    it('keeps its origin through confirm, claim and approve', () => {
      const made = createSignupRequest(form({ origin: 'invitation' }), NOW)
      if (!made.ok) throw new Error('invalid fixture')
      const pending = confirmSignupRequest(made.value, LATER, 'pending')
      if (!pending.ok) throw new Error('invalid fixture')
      const claimed = claimSignupRequest(pending.value, LATER)
      if (!claimed.ok) throw new Error('invalid fixture')
      const done = finalizeSignupRequest(claimed.value, LATER, {
        decidedBy: null,
        clientId: asClientId('c-1'),
        invitationTokenId: null,
      })
      expect([pending.value, claimed.value].map((r) => r.origin)).toEqual([
        'invitation',
        'invitation',
      ])
      expect(done.ok && done.value.origin).toBe('invitation')
    })
  })

  describe('the space name', () => {
    it('is folded to one line', () => {
      const made = createSignupRequest(form({ clientName: ' Les   Pieds\nAgiles ' }), NOW)
      expect(made.ok && made.value.clientName.value).toBe('Les Pieds Agiles')
    })

    it('refuses an empty one and a non-string', () => {
      expect(code(createSignupRequest(form({ clientName: '  ' }), NOW))).toBe('clientName.empty')
      expect(code(createSignupRequest(form({ clientName: 7 }), NOW))).toBe('clientName.invalid')
    })

    it('accepts 80 characters and refuses 81, counting code points', () => {
      const ok80 = createSignupRequest(
        form({ clientName: 'é'.repeat(SIGNUP_CLIENT_NAME_MAX) }),
        NOW,
      )
      const bad = createSignupRequest(
        form({ clientName: '😀'.repeat(SIGNUP_CLIENT_NAME_MAX + 1) }),
        NOW,
      )
      expect(ok80.ok).toBe(true)
      expect(code(bad)).toBe('signup.clientName.tooLong')
    })
  })

  describe('the note', () => {
    it('is optional: absent, null and blank all become null', () => {
      for (const note of [undefined, null, '   ']) {
        const made = createSignupRequest(form({ note }), NOW)
        expect(made.ok && made.value.note).toBeNull()
      }
    })

    it('is folded to one line', () => {
      const made = createSignupRequest(form({ note: 'a\nb' }), NOW)
      expect(made.ok && made.value.note).toBe('a b')
    })

    it('accepts 300 characters and refuses 301', () => {
      expect(createSignupRequest(form({ note: 'x'.repeat(SIGNUP_NOTE_MAX) }), NOW).ok).toBe(true)
      expect(code(createSignupRequest(form({ note: 'x'.repeat(SIGNUP_NOTE_MAX + 1) }), NOW))).toBe(
        'signup.note.tooLong',
      )
    })

    it('refuses a non-string', () => {
      expect(code(createSignupRequest(form({ note: 4 }), NOW))).toBe('signup.note.invalid')
    })
  })

  describe('the event date', () => {
    it('is optional: absent, null and empty become null', () => {
      for (const eventDate of [undefined, null, '']) {
        const made = createSignupRequest(form({ eventDate }), NOW)
        expect(made.ok && made.value.eventDate).toBeNull()
      }
    })

    it('refuses what is not a calendar day', () => {
      for (const eventDate of ['2027-02-30', 'demain', 20270101]) {
        expect(code(createSignupRequest(form({ eventDate }), NOW))).toBe('signup.eventDate.invalid')
      }
    })

    it('accepts yesterday and refuses the day before', () => {
      expect(createSignupRequest(form({ eventDate: '2026-11-30' }), NOW).ok).toBe(true)
      expect(code(createSignupRequest(form({ eventDate: '2026-11-29' }), NOW))).toBe(
        'signup.eventDate.outOfRange',
      )
    })

    it('accepts the same day two years ahead and refuses the next', () => {
      expect(createSignupRequest(form({ eventDate: '2028-12-01' }), NOW).ok).toBe(true)
      expect(code(createSignupRequest(form({ eventDate: '2028-12-02' }), NOW))).toBe(
        'signup.eventDate.outOfRange',
      )
    })
  })

  it('refuses a language the product does not speak', () => {
    expect(code(createSignupRequest(form({ locale: 'pl' }), NOW))).toBe('signup.locale.invalid')
    expect(code(createSignupRequest(form({ locale: undefined }), NOW))).toBe(
      'signup.locale.invalid',
    )
  })
})

describe('isSignupStatus', () => {
  it.each(SIGNUP_STATUSES)('recognises %s', (status) => {
    expect(isSignupStatus(status)).toBe(true)
  })

  it('refuses anything else', () => {
    expect(isSignupStatus('done')).toBe(false)
    expect(isSignupStatus(null)).toBe(false)
  })
})

describe('confirmationOutcome', () => {
  it('goes straight to the claim only in open with the disk guard satisfied', () => {
    expect(confirmationOutcome('open', true)).toBe('approving')
  })

  it('waits for an operator when the disk guard holds the request back', () => {
    expect(confirmationOutcome('open', false)).toBe('pending')
  })

  it('always waits for an operator in review, guard or no guard', () => {
    expect(confirmationOutcome('review', true)).toBe('pending')
    expect(confirmationOutcome('review', false)).toBe('pending')
  })
})

describe('transitions', () => {
  const ALL = SIGNUP_STATUSES
  const approval = {
    decidedBy: asUserId('op-1'),
    clientId: asClientId('c-1'),
    invitationTokenId: asAccountTokenId('t-1'),
  }

  const allowed = (
    from: readonly SignupStatus[],
    run: (request: SignupRequest) => { ok: boolean },
  ): void => {
    for (const status of ALL) {
      expect(run(inStatus(status)).ok, `from ${status}`).toBe(from.includes(status))
    }
  }

  it('confirms only an unconfirmed request, and stamps when', () => {
    allowed(['unconfirmed'], (r) => confirmSignupRequest(r, LATER, 'pending'))
    const pending = confirmSignupRequest(fresh(), LATER, 'pending')
    const approving = confirmSignupRequest(fresh(), LATER, 'approving')
    expect(pending.ok && pending.value).toMatchObject({ status: 'pending', confirmedAt: LATER })
    expect(approving.ok && approving.value).toMatchObject({
      status: 'approving',
      claimedAt: LATER,
    })
    expect(pending.ok && pending.value.claimedAt).toBeNull()
  })

  it('claims only a pending request', () => {
    allowed(['pending'], (r) => claimSignupRequest(r, LATER))
    const claimed = claimSignupRequest(inStatus('pending'), LATER)
    expect(claimed.ok && claimed.value).toMatchObject({ status: 'approving', claimedAt: LATER })
  })

  it('claims and refuses a pending request up to its 30th day, and not from that instant on', () => {
    const lastMoment = new Date(addDays(NOW, 30).getTime() - 1)
    const expiry = addDays(NOW, 30)
    expect(signupPendingExpiresAt(inStatus('pending'))).toEqual(expiry)

    expect(claimSignupRequest(inStatus('pending'), lastMoment).ok).toBe(true)
    expect(refuseSignupRequest(inStatus('pending'), lastMoment, asUserId('op-1')).ok).toBe(true)

    const claim = claimSignupRequest(inStatus('pending'), expiry)
    const refusal = refuseSignupRequest(inStatus('pending'), expiry, asUserId('op-1'))
    expect(!claim.ok && claim.error.code).toBe('signup.illegalTransition')
    expect(!claim.ok && claim.error.details).toEqual({ from: 'expired', to: 'approving' })
    expect(!refusal.ok && refusal.error.details).toEqual({ from: 'expired', to: 'refused' })
  })

  it('counts the 30 days from the creation, not from the confirmation', () => {
    const confirmed = { ...inStatus('pending'), confirmedAt: addDays(NOW, 20) }
    expect(claimSignupRequest(confirmed, addDays(NOW, 31)).ok).toBe(false)
  })

  it('releases only a claim, back to pending', () => {
    allowed(['approving'], releaseSignupRequest)
    const released = releaseSignupRequest({ ...inStatus('approving'), claimedAt: NOW })
    expect(released.ok && released.value).toMatchObject({ status: 'pending', claimedAt: null })
  })

  it('finalises only a claim, recording the client, the invitation and who decided', () => {
    allowed(['approving'], (r) => finalizeSignupRequest(r, LATER, approval))
    const done = finalizeSignupRequest(
      { ...inStatus('approving'), claimedAt: NOW },
      LATER,
      approval,
    )
    expect(done.ok && done.value).toMatchObject({
      status: 'approved',
      claimedAt: null,
      decidedAt: LATER,
      decidedBy: 'op-1',
      clientId: 'c-1',
      invitationTokenId: 't-1',
    })
  })

  it('lets the system finalise: no operator, no invitation id yet', () => {
    const done = finalizeSignupRequest(inStatus('approving'), LATER, {
      decidedBy: null,
      clientId: asClientId('c-1'),
      invitationTokenId: null,
    })
    expect(done.ok && done.value).toMatchObject({ decidedBy: null, invitationTokenId: null })
  })

  it('refuses only a pending request, and keeps no reason', () => {
    allowed(['pending'], (r) => refuseSignupRequest(r, LATER, asUserId('op-1')))
    const refused = refuseSignupRequest(inStatus('pending'), LATER, asUserId('op-1'))
    expect(refused.ok && refused.value).toMatchObject({
      status: 'refused',
      decidedAt: LATER,
      decidedBy: 'op-1',
    })
  })

  it('expires only a pending request', () => {
    allowed(['pending'], (r) => expireSignupRequest(r, LATER))
    const expired = expireSignupRequest(inStatus('pending'), LATER)
    expect(expired.ok && expired.value).toMatchObject({ status: 'expired', decidedAt: LATER })
  })

  it('names the states of an illegal move, as a conflict', () => {
    const result = claimSignupRequest(inStatus('approved'), LATER)
    expect(!result.ok && result.error.kind).toBe('conflict')
    expect(!result.ok && result.error.code).toBe('signup.illegalTransition')
    expect(!result.ok && result.error.details).toEqual({ from: 'approved', to: 'approving' })
  })

  it('does not change the request it was given', () => {
    const request = inStatus('pending')
    claimSignupRequest(request, LATER)
    expect(request.status).toBe('pending')
  })
})

describe('signupConfirmationNext', () => {
  it('says review in review mode, whatever happened', () => {
    expect(signupConfirmationNext('review', 'pending')).toBe('review')
    expect(signupConfirmationNext('review', 'approving')).toBe('review')
  })

  it('says mail in open mode when the account is opening or opened', () => {
    expect(signupConfirmationNext('open', 'approving')).toBe('mail')
    expect(signupConfirmationNext('open', 'approved')).toBe('mail')
  })

  it('says signedIn only for an opened account whose visitor chose a password on the page', () => {
    expect(signupConfirmationNext('open', 'approved', { signedIn: true })).toBe('signedIn')
    expect(signupConfirmationNext('open', 'approved', { signedIn: false })).toBe('mail')
  })

  it('never says signedIn for a request that waits, nor in review mode', () => {
    expect(signupConfirmationNext('open', 'pending', { signedIn: true })).toBe('held')
    expect(signupConfirmationNext('review', 'approved', { signedIn: true })).toBe('review')
  })

  it('says held in open mode when the request is back in the queue', () => {
    expect(signupConfirmationNext('open', 'pending')).toBe('held')
  })

  it('agrees with confirmationOutcome: a guard that fails is held, one that passes is mail', () => {
    expect(signupConfirmationNext('open', confirmationOutcome('open', false))).toBe('held')
    expect(signupConfirmationNext('open', confirmationOutcome('open', true))).toBe('mail')
  })
})

describe('signupListedAt', () => {
  it('is the confirmation, or the creation while there is none', () => {
    expect(signupListedAt(fresh())).toEqual(NOW)
    expect(signupListedAt({ ...fresh(), confirmedAt: LATER })).toEqual(LATER)
  })
})

describe('the day offered for the first evening (spec 54, point 2.3)', () => {
  const lateEvening = new Date('2026-12-01T23:30:00.000Z') // already 2 December in Paris

  it('offers the signup date from today on, as read in Paris, and never a passed one', () => {
    expect(firstEveningDay('2027-06-12', lateEvening)).toBe('2027-06-12')
    expect(firstEveningDay('2026-12-02', lateEvening)).toBe('2026-12-02')
    expect(firstEveningDay('2026-12-01', lateEvening)).toBeNull()
    expect(firstEveningDay(null, lateEvening)).toBeNull()
  })
})
