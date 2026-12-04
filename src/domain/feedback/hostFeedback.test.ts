import { describe, expect, it } from 'vitest'
import type { ClientId, EventId, UserId } from '../shared/ids'
import {
  CONSENT_VERSION,
  SIGNATURE_MAX,
  TEXT_MAX,
  dismissTrace,
  erase,
  newFeedback,
  parseFeedback,
  withOperatorStatus,
  withPublicationWithdrawn,
  type FeedbackSubmissionInput,
  type HostFeedback,
} from './hostFeedback'

const NOW = new Date('2026-12-04T12:00:00.000Z')
const LATER = new Date('2026-12-05T12:00:00.000Z')

const input = (over: Partial<FeedbackSubmissionInput> = {}): FeedbackSubmissionInput => ({
  rating: 4,
  text: 'Une belle soirée',
  publish: false,
  signatureName: null,
  occasion: null,
  locale: 'fr',
  ...over,
})

const codeOf = (over: Partial<FeedbackSubmissionInput>): string | undefined => {
  const parsed = parseFeedback(input(over))
  return parsed.ok ? undefined : parsed.error.code
}

const feedback = (over: Partial<HostFeedback> = {}): HostFeedback => {
  const valid = parseFeedback(
    input({ publish: true, signatureName: 'Camille', occasion: 'wedding' }),
  )
  if (!valid.ok) throw new Error('bad fixture')
  return {
    ...newFeedback({
      id: 'f1',
      userId: 'u1' as UserId,
      clientId: 'c1' as ClientId,
      eventId: 'e1' as EventId,
      eventPhotoCount: 12,
      feedback: valid.value,
      now: NOW,
    }),
    ...over,
  }
}

describe('parseFeedback', () => {
  it('accepts a rating from 1 to 5 and refuses the rest', () => {
    for (const rating of [1, 2, 3, 4, 5]) expect(codeOf({ rating })).toBeUndefined()
    for (const rating of [0, 6, 2.5, '3', null]) {
      expect(codeOf({ rating })).toBe('feedback.ratingInvalid')
    }
  })

  it('accepts a text of 2000 characters and refuses 2001', () => {
    expect(codeOf({ text: 'a'.repeat(TEXT_MAX) })).toBeUndefined()
    expect(codeOf({ text: 'a'.repeat(TEXT_MAX + 1) })).toBe('feedback.textTooLong')
  })

  it('counts the characters a reader sees, not UTF-16 units', () => {
    expect(codeOf({ text: '\u{1F389}'.repeat(TEXT_MAX) })).toBeUndefined()
  })

  it('refuses a text that is not a string', () => {
    expect(codeOf({ text: 3 })).toBe('feedback.textInvalid')
  })

  it('accepts an empty text when nothing is published', () => {
    expect(codeOf({ text: '  \n ' })).toBeUndefined()
  })

  it('refuses to publish a blank text', () => {
    expect(codeOf({ text: '   ', publish: true })).toBe('feedback.textRequired')
  })

  it('refuses a publish flag that is not a boolean', () => {
    expect(codeOf({ publish: 'yes' })).toBe('feedback.publishInvalid')
  })

  it('refuses a language the box does not write in', () => {
    expect(codeOf({ locale: 'xx' })).toBe('feedback.localeInvalid')
  })

  it('keeps the first name and the occasion of a published feedback, trimmed', () => {
    const parsed = parseFeedback(
      input({ publish: true, signatureName: '  Camille ', occasion: 'wedding' }),
    )
    expect(parsed.ok && parsed.value.signatureName).toBe('Camille')
    expect(parsed.ok && parsed.value.occasion).toBe('wedding')
  })

  it('reads a blank signature as anonymous', () => {
    const parsed = parseFeedback(input({ publish: true, signatureName: '   ' }))
    expect(parsed.ok && parsed.value.signatureName).toBeNull()
  })

  it('accepts a first name of 40 characters and refuses 41', () => {
    expect(codeOf({ publish: true, signatureName: 'a'.repeat(SIGNATURE_MAX) })).toBeUndefined()
    expect(codeOf({ publish: true, signatureName: 'a'.repeat(SIGNATURE_MAX + 1) })).toBe(
      'feedback.signatureTooLong',
    )
  })

  it('refuses a signature that is not text, and an occasion outside the list', () => {
    expect(codeOf({ publish: true, signatureName: 4 })).toBe('feedback.signatureInvalid')
    expect(codeOf({ publish: true, occasion: 'funeral' })).toBe('feedback.occasionInvalid')
  })

  it('drops the signature and the occasion when nothing is published, even invalid ones', () => {
    const parsed = parseFeedback(input({ signatureName: 'Camille', occasion: 'funeral' }))
    expect(parsed.ok && parsed.value.signatureName).toBeNull()
    expect(parsed.ok && parsed.value.occasion).toBeNull()
  })
})

describe('newFeedback', () => {
  it('starts as new, with the consent version of the box and the date of the consent', () => {
    const made = feedback()
    expect(made.status).toBe('new')
    expect(made.consentVersion).toBe(CONSENT_VERSION)
    expect(made.consentedAt).toEqual(NOW)
  })

  it('has no consent date when nothing is published', () => {
    const valid = parseFeedback(input())
    if (!valid.ok) throw new Error('bad fixture')
    const made = newFeedback({
      id: 'f',
      userId: 'u' as UserId,
      clientId: 'c' as ClientId,
      eventId: 'e' as EventId,
      eventPhotoCount: 10,
      feedback: valid.value,
      now: NOW,
    })
    expect(made.consentedAt).toBeNull()
  })
})

describe('withOperatorStatus', () => {
  it('publishes a feedback whose author agreed', () => {
    const result = withOperatorStatus(feedback(), 'published', LATER)
    expect(result.ok && result.value.status).toBe('published')
    expect(result.ok && result.value.updatedAt).toEqual(LATER)
  })

  it('refuses to publish a feedback whose author did not agree', () => {
    const result = withOperatorStatus(feedback({ publish: false }), 'published', LATER)
    expect(!result.ok && result.error.code).toBe('feedback.notPublishable')
  })

  it('sets aside and reopens a feedback whose author did not agree', () => {
    const own = feedback({ publish: false })
    const aside = withOperatorStatus(own, 'set_aside', LATER)
    expect(aside.ok && aside.value.status).toBe('set_aside')
    const back = withOperatorStatus(own, 'new', LATER)
    expect(back.ok && back.value.status).toBe('new')
  })

  it('does not change a trace', () => {
    const result = withOperatorStatus(feedback({ status: 'withdrawn' }), 'new', LATER)
    expect(!result.ok && result.error.code).toBe('feedback.withdrawn')
  })
})

describe('withPublicationWithdrawn', () => {
  it.each(['published', 'new'] as const)(
    'turns a %s feedback into a trace to remove, keeping its author their text',
    (status) => {
      const out = withPublicationWithdrawn(feedback({ status }), LATER)
      expect(out.tellOperator).toBe(true)
      expect(out.feedback).toMatchObject({
        status: 'withdrawn',
        publish: false,
        signatureName: null,
        occasion: null,
        consentedAt: null,
        text: 'Une belle soirée',
        userId: 'u1',
        updatedAt: LATER,
      })
    },
  )

  it('stops the publication of one set aside without telling anybody, and keeps its status', () => {
    const out = withPublicationWithdrawn(feedback({ status: 'set_aside' }), LATER)
    expect(out.tellOperator).toBe(false)
    expect(out.feedback).toMatchObject({ status: 'set_aside', publish: false, signatureName: null })
  })

  it('leaves a feedback that was not to be published untouched', () => {
    const own = feedback({ publish: false })
    expect(withPublicationWithdrawn(own, LATER)).toEqual({ feedback: own, tellOperator: false })
  })
})

describe('erase', () => {
  it('deletes entirely one set aside, and one its author kept private', () => {
    expect(erase(feedback({ status: 'set_aside' }), LATER)).toEqual({ kind: 'delete' })
    expect(erase(feedback({ status: 'new', publish: false }), LATER)).toEqual({ kind: 'delete' })
  })

  // A new one with leave to publish may already have been copied to the site: "Copy for the site" is offered before
  // "Mark published".
  it.each(['published', 'new'] as const)(
    'leaves a trace with no author, text or signature of a %s one that may be on the site, and tells the operator',
    (status) => {
      const out = erase(feedback({ status }), LATER)
      expect(out).toMatchObject({
        kind: 'trace',
        tellOperator: true,
        feedback: {
          status: 'withdrawn',
          userId: null,
          text: '',
          signatureName: null,
          occasion: null,
          publish: false,
          consentedAt: null,
          updatedAt: LATER,
        },
      })
    },
  )

  it('leaves a trace of one whose publication was taken back, without telling again', () => {
    const out = erase(feedback({ status: 'withdrawn', publish: false }), LATER)
    expect(out).toMatchObject({
      kind: 'trace',
      tellOperator: false,
      feedback: { text: '', userId: null },
    })
  })
})

describe('dismissTrace', () => {
  it('deletes a trace nobody holds', () => {
    const out = dismissTrace(feedback({ status: 'withdrawn', userId: null }), LATER)
    expect(out.ok && out.value).toEqual({ kind: 'delete' })
  })

  it('sets aside a withdrawn feedback its author still holds', () => {
    const out = dismissTrace(feedback({ status: 'withdrawn' }), LATER)
    expect(out.ok && out.value).toMatchObject({ kind: 'keep', feedback: { status: 'set_aside' } })
  })

  it('refuses anything that is not a trace', () => {
    const out = dismissTrace(feedback({ status: 'published' }), LATER)
    expect(!out.ok && out.error.code).toBe('feedback.notWithdrawn')
  })
})
