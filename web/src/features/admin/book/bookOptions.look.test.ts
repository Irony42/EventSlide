import { describe, expect, it } from 'vitest'
import {
  coverChoiceOf,
  openerChoiceOf,
  optionsOf,
  type BookChoices,
  type BookLimits,
} from './bookOptions'

const choices: BookChoices = {
  title: 'Mariage',
  subtitle: '',
  style: 'classique',
  cover: 'auto',
  opener: 'auto',
  all: true,
  length: 'medium',
  showAuthors: true,
  showCaptions: true,
  guestbook: false,
  guestbookObject: 'auto',
  endpapers: 'none',
  missions: false,
  retouch: true,
  timeline: false,
  hourFooter: false,
  print: false,
  printPreset: 'standard',
}
const limits: BookLimits = {
  photos: 10,
  messages: 0,
  maxPhotos: 100,
  maxMessages: 50,
  printOffered: false,
}

describe('the cover and opener choices (spec 49, PR 2)', () => {
  it('sends no cover and no opener for `auto`, so a book without a choice stays the style as it was', () => {
    const body = optionsOf(choices, limits)
    expect('cover' in body).toBe(false)
    expect('opener' in body).toBe(false)
  })

  it('sends the cover and the opener chosen', () => {
    expect(optionsOf({ ...choices, cover: 'cahier', opener: 'hour' }, limits)).toMatchObject({
      cover: 'cahier',
      opener: 'hour',
    })
  })

  it('reads a stored choice back, `auto` for none or for one this app does not know', () => {
    expect(coverChoiceOf('typeBig')).toBe('typeBig')
    expect(coverChoiceOf(undefined)).toBe('auto')
    expect(openerChoiceOf('wat')).toBe('auto')
    expect(openerChoiceOf('tab')).toBe('tab')
  })
})

describe('the draft’s settings (spec 49, PR 2)', () => {
  it('drops a cover (back to the style’s own) over the one the draft held, instead of keeping it', async () => {
    const { optionsBody } = await import('./BookDraftSettings')
    const held = {
      ...optionsOf(choices, limits),
      cover: 'cloth',
      opener: 'tab',
      language: 'fr',
      timeZone: 'UTC',
    } as never
    const body = optionsBody(held, choices, limits)
    expect(body.cover).toBeUndefined()
    expect(body.opener).toBeUndefined()
  })

  it('sends the cover and the opener the host chose', async () => {
    const { optionsBody } = await import('./BookDraftSettings')
    const held = { ...optionsOf(choices, limits), language: 'fr', timeZone: 'UTC' } as never
    const body = optionsBody(held, { ...choices, cover: 'cahier', opener: 'hour' }, limits)
    expect(body.cover).toBe('cahier')
    expect(body.opener).toBe('hour')
  })

  it('finds the chapter opener pages, and only them, when the host picks an opener', async () => {
    const { SHEET_WANTED } = await import('./bookOptions')
    const page = (template: string) => ({ kind: 'page', page: { template } }) as never
    expect(SHEET_WANTED.opener(page('chapter'))).toBe(true)
    expect(SHEET_WANTED.opener(page('messages'))).toBe(false)
    expect(SHEET_WANTED.opener({ kind: 'cover' })).toBe(false)
  })

  it('turns to a page that shows what was just changed, never to a cover', async () => {
    const { SHEET_WANTED } = await import('./bookOptions')
    const page = (over: object) =>
      ({ kind: 'page', page: { template: 'single', photos: [], ...over } }) as never
    const shown = page({
      photos: [{ caption: 'Le bal', author: 'Léa' }],
      hourFoot: '21 h',
    })
    const bare = page({ photos: [{ caption: null, author: null }], hourFoot: null })
    for (const wanted of ['captions', 'authors', 'hourFooter'] as const) {
      expect(SHEET_WANTED[wanted](shown)).toBe(true)
      expect(SHEET_WANTED[wanted](bare)).toBe(false)
      expect(SHEET_WANTED[wanted]({ kind: 'cover' })).toBe(false)
    }
    for (const [wanted, template] of [
      ['messages', 'messages'],
      ['timeline', 'timeline'],
      ['missions', 'missionOpen'],
    ] as const) {
      expect(SHEET_WANTED[wanted](page({ template }))).toBe(true)
      expect(SHEET_WANTED[wanted](bare)).toBe(false)
      expect(SHEET_WANTED[wanted]({ kind: 'cover' })).toBe(false)
    }
    expect(SHEET_WANTED.cover({ kind: 'cover' })).toBe(true)
  })
})
