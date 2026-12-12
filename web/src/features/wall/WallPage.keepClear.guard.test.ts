import { describe, expect, it } from 'vitest'
import page from './WallPage.tsx?raw'
import joinInvite from './components/JoinInvite.tsx?raw'
import souvenirCounter from './components/SouvenirCounter.tsx?raw'
import wallAnnouncementBand from './components/WallAnnouncementBand.tsx?raw'
import wallAnnouncementPill from './components/WallAnnouncementPill.tsx?raw'
import wallChallenge from './components/WallChallenge.tsx?raw'
import wallMissionFold from './components/WallMissionFold.tsx?raw'
import wallMissions from './components/WallMissions.tsx?raw'
import wallOverlay from './components/WallOverlay.tsx?raw'
import { KEEP_OUT_SELECTOR } from './burstArea'

/**
 * Art review of 12/12: the arrival burst painted over the missions, which nothing marked as a place to keep
 * clear of. Every piece of chrome the page draws under the burst layer, at the caption's rung, carries
 * `data-wall-keep-clear`, and `burstArea.ts` selects on that one attribute.
 *
 * This lists every component the page renders before the burst layer: each either carries the mark (its
 * own source says it) or is named below with the reason it is not chrome. A new piece of chrome drawn
 * there fails here until it is one or the other.
 */
const KEEP_CLEAR: Record<string, string> = {
  WallMissions: wallMissions,
  WallMissionFold: wallMissionFold,
  // The corner card is the join card's (`JoinInvite`), which the layouts draw in their own place too.
  WallOverlay: `${wallOverlay}\n${joinInvite}`,
  WallChallenge: wallChallenge,
  WallAnnouncementBand: wallAnnouncementBand,
  WallAnnouncementPill: wallAnnouncementPill,
  SouvenirCounter: souvenirCounter,
}

const NOT_CHROME: Record<string, string> = {
  FxLayer: 'the ambient decor, under the photographs',
  Spinner: 'the loading screen: no photograph, no burst',
  Medallion: 'the not-served screen: no photograph, no burst',
  StatusIcon: 'the failure screen: no photograph, no burst',
  Ornament: 'the not-served screen: no photograph, no burst',
  Button: 'the failure screen: no photograph, no burst',
  WallEmptyState: 'the empty wall: no photograph, no burst',
  WallScene: 'a wrapper of the layouts',
  'WallMediaFailureContext.Provider': 'a context',
  'FilmLookContext.Provider': 'a context',
  WallLayouts:
    'the photographs: their captions are `figcaption`s, their join card is `JoinInvite` (above)',
  WallTopCentre: 'a column: what it holds carries the mark (challenge, band, counter, pill)',
}

/** The page's JSX from its `return` to the burst layer. */
const beforeBurst = (): string => {
  const start = page.indexOf('\n  return (', page.indexOf('export function WallPage'))
  const end = page.indexOf('kind="burst"', start)
  expect(start, 'the page’s return').toBeGreaterThan(0)
  expect(end, 'the burst layer').toBeGreaterThan(start)
  return page.slice(start, end)
}

/** The opening tag of the element that carries `marker` in the page's source. */
const tagWith = (marker: string): string => {
  const at = page.indexOf(marker)
  expect(at, marker).toBeGreaterThan(0)
  return page.slice(page.lastIndexOf('<', at), page.indexOf('>', at) + 1)
}

describe('the chrome the arrival burst keeps clear of (WallPage.tsx)', () => {
  it('selects the captions and the one attribute every piece of chrome carries', () => {
    expect(KEEP_OUT_SELECTOR).toBe('figcaption, [data-wall-keep-clear]')
  })

  it('knows every component the page draws before the burst layer', () => {
    const used = [
      ...new Set([...beforeBurst().matchAll(/<([A-Z][\w.]*)/g)].map(([, name]) => name)),
    ]
    expect(used.filter((name) => !(name! in KEEP_CLEAR) && !(name! in NOT_CHROME))).toEqual([])
  })

  it.each(Object.keys(KEEP_CLEAR))('%s carries data-wall-keep-clear', (name) => {
    expect(KEEP_CLEAR[name]).toContain('data-wall-keep-clear=""')
  })

  it.each([
    'data-testid="wall-mission-column"',
    'data-testid="wall-preparation-banner"',
    'data-testid="wall-outage-dot"',
  ])('the page’s own %s carries data-wall-keep-clear', (marker) => {
    expect(tagWith(marker)).toContain('data-wall-keep-clear=""')
  })

  it('the notices carry it too, wherever the page puts their region', () => {
    expect(beforeBurst()).toContain('noticesRegion')
    const notice = page.slice(
      page.indexOf('function WallNotice('),
      page.indexOf('interface WallSceneProps'),
    )
    expect(notice).toContain('data-wall-keep-clear=""')
  })
})
