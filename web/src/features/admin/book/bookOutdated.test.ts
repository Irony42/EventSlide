import { describe, expect, it } from 'vitest'
import { aBook } from '../../../testing/renderWithProviders'
import {
  outdatedReasons,
  pagesEditedSince,
  settingsAsMade,
  type OutdatedFacts,
} from './bookOutdated'
import type { BookLimits } from './bookOptions'

const limits: BookLimits = {
  photos: 42,
  messages: 5,
  maxPhotos: 300,
  maxMessages: 60,
  printOffered: true,
}

const options = aBook('done').options
const made = settingsAsMade(options, limits)
const facts = (over: Partial<OutdatedFacts> = {}): OutdatedFacts => ({
  made,
  shown: made,
  pagesEdited: false,
  publishedSince: 0,
  messagesSince: 0,
  ...over,
})

describe('why a PDF is no longer up to date (spec 53, P4)', () => {
  it('says nothing when the screen shows what the PDF was made of', () => {
    expect(outdatedReasons(facts())).toEqual([])
  })

  it('says nothing for an old book that never stored the newer choices', () => {
    const old = settingsAsMade({ ...options, title: ' Mariage ' }, limits)
    const shown = settingsAsMade(
      {
        ...options,
        cover: 'auto',
        opener: 'auto',
        endpapers: 'none',
        guestbook: 'auto',
        timeline: false,
        hourFooter: false,
        autoRetouch: true,
        missions: false,
        printPreset: 'standard',
      },
      limits,
    )
    expect(outdatedReasons(facts({ made: old, shown }))).toEqual([])
  })

  it('reads a title as the server stores it, on one line with its spaces collapsed', () => {
    const stored = settingsAsMade(
      { ...options, title: 'Camille & Sacha', subtitle: 'En juin' },
      limits,
    )
    const typed = settingsAsMade(
      { ...options, title: 'Camille  & Sacha ', subtitle: 'En   juin' },
      limits,
    )
    expect(outdatedReasons(facts({ made: stored, shown: typed }))).toEqual([])
  })

  it('does not count the browser time zone as a choice of the host', () => {
    expect(outdatedReasons(facts({ shown: { ...made, timeZone: 'Asia/Tokyo' } }))).toEqual([])
  })

  it('names the style the host moved to, alone', () => {
    const shown = settingsAsMade({ ...options, style: 'magazine' }, limits)
    expect(outdatedReasons(facts({ shown }))).toEqual([{ kind: 'style', style: 'magazine' }])
  })

  it.each([
    ['title', { title: 'Un autre titre' }],
    ['subtitle', { subtitle: 'Juin' }],
    ['length', { selection: { kind: 'best', target: 60 } as const }],
    ['names', { showAuthors: false }],
    ['captions', { showCaptions: false }],
    ['cover', { cover: 'cloth' as const }],
    ['printer version', { printVersion: true }],
    ['retouch', { autoRetouch: false }],
  ])('says the settings changed for the %s', (_, patch) => {
    const shown = settingsAsMade({ ...options, ...patch }, limits)
    expect(outdatedReasons(facts({ shown }))).toEqual([{ kind: 'settings' }])
  })

  it('says the PDF holds pages edited by hand, and counts the messages since', () => {
    expect(outdatedReasons(facts({ handPages: true, messagesSince: 2 }))).toEqual([
      { kind: 'handPages' },
      { kind: 'messages', count: 2 },
    ])
  })

  it('counts the photos published since, and the pages edited', () => {
    expect(outdatedReasons(facts({ publishedSince: 3, pagesEdited: true }))).toEqual([
      { kind: 'pages' },
      { kind: 'photos', count: 3 },
    ])
  })
})

describe('whether the draft has pages the PDF does not', () => {
  const book = { fromDraftRevision: 3, requestedAt: '2026-12-19T11:00:00.000Z' }
  const composedAt = '2026-12-19T09:00:00.000Z'

  it('is the same pages at the revision the book was made from', () => {
    expect(pagesEditedSince(book, { revision: 3, composedAt })).toBe(false)
  })

  it('is other pages at a later revision, or for a draft composed after the book was asked', () => {
    expect(pagesEditedSince(book, { revision: 4, composedAt })).toBe(true)
    expect(pagesEditedSince(book, { revision: 3, composedAt: '2026-12-20T09:00:00.000Z' })).toBe(
      true,
    )
  })

  it('takes a fresh draft of an automatic book for the same pages, an edited one for others', () => {
    const automatic = { ...book, fromDraftRevision: null }
    expect(pagesEditedSince(automatic, { revision: 1, composedAt })).toBe(false)
    expect(pagesEditedSince(automatic, { revision: 2, composedAt })).toBe(true)
  })
})
