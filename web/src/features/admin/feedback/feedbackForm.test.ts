import { describe, expect, it } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { EMPTY_DRAFT, draftProblem, signatureOf, submissionOf } from './feedbackForm'

describe('what the feedback form refuses before sending', () => {
  it('asks for a rating first', () => {
    expect(draftProblem({ ...EMPTY_DRAFT, text: 'Super' })).toBe('ratingRequired')
  })

  it('asks for words when the host agreed to publish', () => {
    expect(draftProblem({ ...EMPTY_DRAFT, rating: 5, publish: true, text: '   ' })).toBe(
      'publishNeedsText',
    )
  })

  it('lets a rating alone go when nothing is published', () => {
    expect(draftProblem({ ...EMPTY_DRAFT, rating: 3 })).toBeNull()
  })
})

describe('the signature under a published feedback', () => {
  it('reads the first name and the occasion', () => {
    expect(signatureOf(' Camille ', 'wedding', fr)).toBe('Camille, Mariage')
  })

  it('reads "Anonyme" for an empty first name', () => {
    expect(signatureOf('', null, fr)).toBe('Anonyme')
  })
})

describe('the body sent to the server', () => {
  it('leaves the signature out when nothing is published', () => {
    const body = submissionOf(
      { ...EMPTY_DRAFT, rating: 4, text: ' Bien ', signatureName: 'Camille', occasion: 'wedding' },
      'mariage',
      'fr',
    )
    expect(body).toEqual({
      eventSlug: 'mariage',
      rating: 4,
      text: 'Bien',
      publish: false,
      signatureName: null,
      occasion: null,
      locale: 'fr',
    })
  })

  it('carries the signature when the host agreed to publish', () => {
    const body = submissionOf(
      {
        ...EMPTY_DRAFT,
        rating: 5,
        text: 'Génial',
        publish: true,
        signatureName: ' Camille ',
        occasion: 'birthday',
      },
      'anniv',
      'de',
    )
    expect(body).toMatchObject({ publish: true, signatureName: 'Camille', occasion: 'birthday' })
  })

  it('sends an empty first name as anonymous', () => {
    const body = submissionOf(
      { ...EMPTY_DRAFT, rating: 5, text: 'Génial', publish: true, signatureName: '  ' },
      'anniv',
      'fr',
    )
    expect(body.signatureName).toBeNull()
  })
})
