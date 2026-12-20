import { describe, expect, it } from 'vitest'
import {
  initialChoices,
  optionsOf,
  printPresetOf,
  type BookChoices,
  type BookLimits,
} from './bookOptions'
import { choicesOfDraft, optionsBody } from './BookDraftSettings'
import type { BookOptionsV2 } from '../../../lib/api/dto'

const CHOICES: BookChoices = {
  title: 'Mariage',
  subtitle: '',
  style: 'classique',
  all: true,
  length: 'medium',
  showAuthors: true,
  showCaptions: true,
  guestbook: false,
  guestbookObject: 'auto',
  print: true,
  printPreset: 'glued',
  endpapers: 'none',
  cover: 'auto',
  opener: 'auto',
  timeline: false,
  hourFooter: false,
  missions: false,
  retouch: true,
}
const LIMITS: BookLimits = {
  photos: 40,
  messages: 0,
  maxPhotos: 200,
  maxMessages: 50,
  printOffered: true,
}

describe('the printer preset in the form choices (spec 48, A5)', () => {
  it('reads an absent or unknown stored preset as standard', () => {
    expect(printPresetOf(undefined)).toBe('standard')
    expect(printPresetOf('rigid')).toBe('standard')
    expect(printPresetOf('layflat')).toBe('layflat')
  })

  it('sends the preset when it is not the standard one, and none when it is', () => {
    expect(optionsOf(CHOICES, LIMITS).printPreset).toBe('glued')
    expect(optionsOf({ ...CHOICES, printPreset: 'standard' }, LIMITS).printPreset).toBeUndefined()
  })

  it('sends no preset for a book without a printer version', () => {
    expect(optionsOf({ ...CHOICES, print: false }, LIMITS).printPreset).toBeUndefined()
    expect(optionsOf(CHOICES, { ...LIMITS, printOffered: false }).printPreset).toBeUndefined()
  })

  it('opens on the last book’s preset, standard for a first book', () => {
    const event = { name: 'Mariage', ambiance: 'custom' as const }
    expect(initialChoices(null, event, 10, 200).printPreset).toBe('standard')
  })

  it('reads the draft’s preset and sends it back with the other options', () => {
    const options = {
      title: 'T',
      subtitle: '',
      language: 'fr',
      style: 'classique',
      selection: { kind: 'all' },
      showAuthors: true,
      showCaptions: true,
      includeGuestbook: false,
      printVersion: true,
      timeZone: 'Europe/Paris',
      printPreset: 'layflat',
    } as unknown as BookOptionsV2
    const choices = choicesOfDraft(options, LIMITS)
    expect(choices.printPreset).toBe('layflat')
    expect(optionsBody(options, choices, LIMITS).printPreset).toBe('layflat')
  })
})
