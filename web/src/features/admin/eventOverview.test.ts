import { describe, expect, it } from 'vitest'
import { asksForLogo, nowTiles, type EventPageFacts } from './eventOverview'

const facts = (overrides: Partial<EventPageFacts> = {}): EventPageFacts => ({
  status: 'live',
  role: 'owner',
  allowGuestbook: false,
  ...overrides,
})

describe('the "Maintenant" card', () => {
  it('holds the queue and the screen during the evening', () => {
    expect(nowTiles(facts({ status: 'live' }))).toEqual(['moderate', 'wall', 'remote'])
  })

  it('holds the remote for a moderator too, and for no other status', () => {
    expect(nowTiles(facts({ status: 'live', role: 'moderator' }))).toContain('remote')
    for (const status of ['draft', 'closed', 'archived'] as const) {
      expect(nowTiles(facts({ status }))).not.toContain('remote')
    }
  })

  it('holds the best-of and the photo book once the evening is over, the album being on the card above', () => {
    // Spec 55, 4.1: one "Télécharger l'album" a screen, so the download and the share left these tiles.
    expect(nowTiles(facts({ status: 'closed' }))).toEqual(['bestOf', 'book'])
    expect(nowTiles(facts({ status: 'closed', role: 'moderator' }))).toEqual(['bestOf', 'book'])
  })

  it('holds no tile for an archived event, whose album is on the card above', () => {
    expect(nowTiles(facts({ status: 'archived' }))).toEqual([])
  })

  it('holds no tile before the evening, where it is a list of things to get ready', () => {
    expect(nowTiles(facts({ status: 'draft' }))).toEqual([])
  })

  it('offers no queue and no screen on an archived event', () => {
    expect(nowTiles(facts({ status: 'archived' }))).not.toContain('moderate')
    expect(nowTiles(facts({ status: 'archived' }))).not.toContain('wall')
  })
})

describe('the « Ajouter votre logo » step', () => {
  const LOGO = `/api/events/camille-et-sacha/logo/${'ab'.repeat(32)}`

  it('is asked of the owner while the event has no logo', () => {
    expect(asksForLogo({ role: 'owner', logoUrl: null })).toBe(true)
    expect(asksForLogo({ role: 'owner', logoUrl: undefined })).toBe(true)
  })

  it('leaves the list once the event has a logo', () => {
    expect(asksForLogo({ role: 'owner', logoUrl: LOGO })).toBe(false)
  })

  it('is not asked of a moderator, who cannot send one', () => {
    expect(asksForLogo({ role: 'moderator', logoUrl: null })).toBe(false)
  })

  it('does not count a path the client would not render as a logo', () => {
    expect(asksForLogo({ role: 'owner', logoUrl: 'https://evil.example/logo.png' })).toBe(true)
  })
})
