import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { aBookPreview, aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import { BookPageOpen } from './BookPageOpen'
import type { Sheet } from './bookSpreads'
import { BOOK_PHONE_QUERY } from './useBookPhone'

// Read once the shared setup has put its stand-in there: at import it is still undefined.
let original: typeof window.matchMedia
beforeAll(() => {
  original = window.matchMedia
})
const onPhone = (phone: boolean): void => {
  window.matchMedia = ((query: string) => ({
    matches: phone && query === BOOK_PHONE_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia
}
afterEach(() => {
  window.matchMedia = original
})

const photo = aPreviewPhoto('p1', { author: 'Léa' })
const timeline = {
  ...aPreviewPage('timeline', []),
  template: 'contents' as const,
  day: {
    photo: null,
    rules: [],
    texts: [],
    tiles: [
      {
        photo: { ...photo, url: photo.thumbUrl, focal: null, autoFocal: null },
        box: { x: 10, y: 10, w: 4, h: 5 },
      },
    ],
  },
}
const preview = aBookPreview({
  pages: [timeline, aPreviewPage('single', [photo], [], [])],
})
const sheet: Sheet = { kind: 'page', page: preview.pages[0]!, index: 0, half: null, number: 4 }
const open = { onOpen: () => undefined, onOpenCover: () => undefined, printed: false }

describe('the thumbnails of the day’s timeline (spec 53, P10 and P17)', () => {
  it.each([
    ['a computer', false, 1],
    ['a phone, where a thumbnail is far under a finger', true, 0],
  ])('are buttons on %s only', (_where, phone, buttons) => {
    onPhone(phone)
    render(<BookPageOpen preview={preview} sheet={sheet} open={open} />)

    expect(screen.queryAllByRole('button', { name: /Léa/ })).toHaveLength(buttons)
  })
})
