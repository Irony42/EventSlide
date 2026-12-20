import { describe, expect, it } from 'vitest'
import { optionsOf, type BookChoices, type BookLimits } from './bookOptions'

const CHOICES: BookChoices = {
  title: 'Mariage',
  subtitle: '',
  style: 'classique',
  all: true,
  length: 'medium',
  showAuthors: false,
  showCaptions: false,
  guestbook: false,
  guestbookObject: 'auto',
  print: false,
  timeline: true,
  hourFooter: true,
}
const LIMITS: BookLimits = {
  photos: 60,
  messages: 0,
  maxPhotos: 200,
  maxMessages: 50,
  printOffered: false,
}

describe('optionsOf, the curve of the evening (spec 49, PR 5)', () => {
  it('sends the curve from sixty photographs, and the hour footer as chosen', () => {
    expect(optionsOf(CHOICES, LIMITS)).toMatchObject({ timeline: true, hourFooter: true })
  })

  it('sends no curve under sixty photographs, even when it was ticked before', () => {
    expect(optionsOf(CHOICES, { ...LIMITS, photos: 59 })).toMatchObject({ timeline: false })
  })

  it('sends no curve when it is not ticked', () => {
    expect(optionsOf({ ...CHOICES, timeline: false }, LIMITS)).toMatchObject({ timeline: false })
  })
})
