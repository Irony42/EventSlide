import { describe, expect, it } from 'vitest'
import {
  isAlbumCardCandidate,
  shouldOfferAlbumCard,
  type AlbumCardFacts,
  type AlbumCardState,
} from './albumCardRule'

const EVENING: AlbumCardFacts = {
  role: 'owner',
  status: 'closed',
  publishedCount: 3,
  reveal: { enabled: false, revealed: false },
}
const OPEN: AlbumCardState = { link: null, dismissedForGood: false, later: false }

const offered = (facts: Partial<AlbumCardFacts> = {}, state: Partial<AlbumCardState> = {}) =>
  shouldOfferAlbumCard({ ...EVENING, ...facts }, { ...OPEN, ...state })

describe('the album card rule', () => {
  it('offers the card only to an owner', () => {
    expect(offered()).toBe(true)
    expect(offered({ role: 'moderator' })).toBe(false)
  })

  it('offers it once the evening is closed or archived, never during a draft or a live event', () => {
    expect(offered({ status: 'closed' })).toBe(true)
    expect(offered({ status: 'archived' })).toBe(true)
    expect(offered({ status: 'draft' })).toBe(false)
    expect(offered({ status: 'live' })).toBe(false)
  })

  it('needs at least one published photograph: pending photos alone do not count', () => {
    expect(offered({ publishedCount: 0 })).toBe(false)
    expect(offered({ publishedCount: 1 })).toBe(true)
  })

  it('is not offered while a link is available', () => {
    expect(offered({}, { link: { available: true } })).toBe(false)
  })

  it('is offered again when the link has expired or is unavailable (a link that opens nothing is no link)', () => {
    expect(offered({}, { link: { available: false } })).toBe(true)
  })

  it('is not offered after Non merci, nor after Plus tard in the same session', () => {
    expect(offered({}, { dismissedForGood: true })).toBe(false)
    expect(offered({}, { later: true })).toBe(false)
  })

  it('is not offered while the disposable-camera reveal is still held back', () => {
    expect(offered({ reveal: { enabled: true, revealed: false } })).toBe(false)
    expect(offered({ reveal: { enabled: true, revealed: true } })).toBe(true)
  })

  it('names its cheap half, which asks nothing of the server', () => {
    expect(isAlbumCardCandidate(EVENING)).toBe(true)
    expect(isAlbumCardCandidate({ ...EVENING, role: 'moderator' })).toBe(false)
  })
})
