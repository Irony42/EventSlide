import { describe, expect, it } from 'vitest'
import { aBookPreview, aPreviewPage } from '../../../testing/renderWithProviders'
import { choicesOfDraft } from './BookDraftSettings'
import {
  endpapersChoiceOf,
  initialChoices,
  optionsOf,
  SHEET_WANTED,
  type BookChoices,
  type BookLimits,
} from './bookOptions'

const LIMITS: BookLimits = {
  photos: 10,
  messages: 0,
  maxPhotos: 200,
  maxMessages: 50,
  printOffered: false,
}
const CHOICES: BookChoices = initialChoices(
  null,
  { name: 'Soirée', ambiance: 'classic' } as never,
  10,
  200,
)

describe('the endpapers choice of the book form (spec 49)', () => {
  it('reads a stored option, and none when it is absent or unknown', () => {
    expect(endpapersChoiceOf('mosaic')).toBe('mosaic')
    expect(endpapersChoiceOf(undefined)).toBe('none')
    expect(endpapersChoiceOf('stripes')).toBe('none')
    expect(CHOICES.endpapers).toBe('none')
  })

  it('sends nothing for none, so the stored book stays what it was, and the kind otherwise', () => {
    expect(optionsOf(CHOICES, LIMITS).endpapers).toBeUndefined()
    expect(optionsOf({ ...CHOICES, endpapers: 'colour' }, LIMITS).endpapers).toBe('colour')
  })

  it('opens a draft on the kind it holds', () => {
    const options = {
      ...optionsOf(CHOICES, LIMITS),
      language: 'fr',
      printVersion: false,
      endpapers: 'pattern',
    }
    expect(choicesOfDraft(options as never, LIMITS).endpapers).toBe('pattern')
  })

  it('wants the preview to look at an endpaper page when the choice changes', () => {
    const sheetOf = (template: string) => ({
      kind: 'page' as const,
      page: aPreviewPage(template),
      index: 0,
      half: null,
      number: 1,
    })
    expect(SHEET_WANTED.endpapers(sheetOf('endpaper'))).toBe(true)
    expect(SHEET_WANTED.endpapers(sheetOf('title'))).toBe(false)
    expect(SHEET_WANTED.endpapers({ kind: 'cover' })).toBe(false)
    expect(aBookPreview().endpapers).toBeUndefined()
  })
})
