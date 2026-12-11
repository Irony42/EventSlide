import { describe, expect, it } from 'vitest'

const raw = import.meta.glob<string>(
  [
    './tokens.css',
    '../features/wall/components/WallChallenge.module.css',
    '../features/wall/components/WallMessage.module.css',
    '../features/wall/components/WallAnnouncementBand.module.css',
    '../features/wall/components/WallAnnouncementCard.module.css',
    '../features/wall/components/WallAnnouncementPill.module.css',
    '../features/wall/components/WallControls.module.css',
    '../features/wall/components/WallFeaturedPhoto.module.css',
    '../features/wall/components/WallFx.module.css',
    '../features/wall/components/WallMidnightMoment.module.css',
    '../features/wall/components/WallMoment.module.css',
  ],
  { query: '?raw', import: 'default', eager: true },
)
const tokens = raw['./tokens.css'] ?? ''
const challengeCss = raw['../features/wall/components/WallChallenge.module.css'] ?? ''
const messageCss = raw['../features/wall/components/WallMessage.module.css'] ?? ''
const bandCss = raw['../features/wall/components/WallAnnouncementBand.module.css'] ?? ''
const pillCss = raw['../features/wall/components/WallAnnouncementPill.module.css'] ?? ''
const announcementCss = raw['../features/wall/components/WallAnnouncementCard.module.css'] ?? ''

/**
 * A running challenge stays on screen over a guestbook card (spec 10 over spec 01).
 *
 * Both are positioned layers of the wall, and a tie in `z-index` is settled by document order:
 * the card, drawn after the banner, covered it ("sur l'écran le défi n'apparaît pas quand on
 * affiche une citation du livre d'or"). The order is therefore a rung of the token scale, read
 * off the stylesheets, not a number each file picks.
 */
const token = (name: string): number => {
  const found = new RegExp(String.raw`${name}:\s*(\d+)\s*;`).exec(tokens)
  if (found?.[1] === undefined) throw new Error(`${name} is not a number in tokens.css`)
  return Number(found[1])
}

const zIndexOf = (css: string): string => {
  const found = /z-index:\s*([^;]+);/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ''))
  if (found?.[1] === undefined) throw new Error('no z-index')
  return found[1].trim()
}

describe('the wall stacking order', () => {
  it('draws the festive ambient layer under the photographs and the arrival burst on the caption rung, under every card', () => {
    const fxCss = raw['../features/wall/components/WallFx.module.css'] ?? ''
    const back = /\.back\s*\{[^}]*z-index:\s*([^;]+);/.exec(fxCss)?.[1]?.trim()
    const front = /\.front\s*\{[^}]*z-index:\s*([^;]+);/.exec(fxCss)?.[1]?.trim()

    // Tiles sit at z-index 1 (WallLayouts.module.css): the ambient layer is under them.
    expect(back).toBe('0')
    expect(front).toBe('var(--z-wall-caption)')
    expect(token('--z-wall-challenge')).toBeGreaterThan(token('--z-wall-caption'))
    expect(token('--z-wall-announcement')).toBeGreaterThan(token('--z-wall-caption'))
  })

  it('draws the featured photograph over the challenge banner and under the announcement card and the owner’s controls (spec 40)', () => {
    const featuredCss = raw['../features/wall/components/WallFeaturedPhoto.module.css'] ?? ''
    expect(zIndexOf(featuredCss)).toBe('var(--z-wall-featured)')
    expect(token('--z-wall-featured')).toBeGreaterThan(token('--z-wall-challenge'))
    expect(token('--z-wall-featured')).toBeLessThan(token('--z-wall-announcement'))
    expect(token('--z-wall-featured')).toBeLessThan(token('--z-wall-caption') + 10)
  })

  it('draws the midnight moment over the guestbook card, the challenge and the featured photograph, under the announcement card and the owner’s controls', () => {
    const momentCss = raw['../features/wall/components/WallMidnightMoment.module.css'] ?? ''
    expect(zIndexOf(momentCss)).toBe('var(--z-wall-moment)')
    // The script moments (« wahou » pass: Tournée, Santé, Halloween...) share the rung.
    expect(zIndexOf(raw['../features/wall/components/WallMoment.module.css'] ?? '')).toBe(
      'var(--z-wall-moment)',
    )
    expect(token('--z-wall-moment')).toBeGreaterThan(token('--z-wall-caption'))
    expect(token('--z-wall-moment')).toBeGreaterThan(token('--z-wall-challenge'))
    expect(token('--z-wall-moment')).toBeGreaterThan(token('--z-wall-featured'))
    expect(token('--z-wall-moment')).toBeLessThan(token('--z-wall-announcement'))
    expect(token('--z-wall-moment')).toBeLessThan(token('--z-wall-caption') + 10)
  })

  it('draws the challenge banner on its own rung, above the guestbook card', () => {
    expect(zIndexOf(challengeCss)).toBe('var(--z-wall-challenge)')
    expect(zIndexOf(messageCss)).toBe('var(--z-wall-caption)')
    expect(token('--z-wall-challenge')).toBeGreaterThan(token('--z-wall-caption'))
  })

  it('keeps the banner under the dialogs', () => {
    expect(token('--z-wall-challenge')).toBeLessThan(token('--z-dialog'))
  })

  it('draws an announcement’s countdown banner on the challenge’s rung, the two never being up together', () => {
    expect(zIndexOf(bandCss)).toBe('var(--z-wall-challenge)')
  })

  it('draws the announcement card in front of the challenge banner, and under the owner’s controls and the dialogs (spec 21)', () => {
    expect(zIndexOf(announcementCss)).toBe('var(--z-wall-announcement)')
    expect(token('--z-wall-announcement')).toBeGreaterThan(token('--z-wall-challenge'))
    // The owner's bar sits at the caption rung plus ten (WallControls.module.css).
    expect(zIndexOf(raw['../features/wall/components/WallControls.module.css'] ?? '')).toBe(
      'calc(var(--z-wall-caption) + 10)',
    )
    expect(token('--z-wall-announcement')).toBeLessThan(token('--z-wall-caption') + 10)
    expect(token('--z-wall-announcement')).toBeLessThan(token('--z-dialog'))
  })

  it('draws the discreet pill on the caption rung, so the fullscreen card and the challenge banner are in front of it (spec 21, rule 19)', () => {
    expect(zIndexOf(pillCss)).toBe('var(--z-wall-caption)')
    expect(token('--z-wall-announcement')).toBeGreaterThan(token('--z-wall-caption'))
    expect(token('--z-wall-challenge')).toBeGreaterThan(token('--z-wall-caption'))
  })

  it('draws the pill on the guestbook card’s own rung, which covers it by coming later in the page', () => {
    // A tie is settled by document order, and `WallPage` draws the column before the card
    // (`WallPage.announcements.discreet.test.tsx` pins that order): the card covers the pill.
    expect(zIndexOf(pillCss)).toBe(zIndexOf(messageCss))
  })
})
