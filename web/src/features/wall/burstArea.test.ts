import { describe, expect, it } from 'vitest'
import { PHOTO_AREA, type FxArea } from '../../lib/particles/effects'
import { burstAreaOf, readBurstArea, type Rect } from './burstArea'

const LAYER: Rect = { left: 0, top: 0, right: 1920, bottom: 1080 }
const px = (a: FxArea): Rect => ({
  left: a.x0 * 1920,
  right: a.x1 * 1920,
  top: a.y0 * 1080,
  bottom: a.y1 * 1080,
})
const overlaps = (a: Rect, b: Rect): boolean =>
  Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
  Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)

/** The 1080p mosaic of the art review: six tiles, the join card in the last one. */
const tile = (col: number, row: number): Rect => ({
  left: 77 + col * 592,
  right: 77 + col * 592 + 584,
  top: 77 + row * 467,
  bottom: 77 + row * 467 + 458,
})
const TILES = [tile(0, 0), tile(1, 0), tile(2, 0), tile(0, 1), tile(1, 1)]
const captionOf = (t: Rect): Rect => ({
  left: t.left + 8,
  right: t.right - 8,
  top: t.bottom - 60,
  bottom: t.bottom - 7,
})
const JOIN_TILE = tile(2, 1)
const QR: Rect = { left: 1276, right: 1500, top: 662, bottom: 886 }

describe('the arrival burst area', () => {
  const mosaic = burstAreaOf({
    layer: LAYER,
    photo: TILES[1]!,
    photos: TILES,
    keepOuts: [...TILES.map(captionOf), JOIN_TILE, QR],
  })!

  it('in a mosaic, is the arriving tile above its caption bar, off every other tile', () => {
    const main = px(mosaic)
    expect(main.top).toBeGreaterThanOrEqual(TILES[1]!.top)
    expect(main.left).toBeGreaterThanOrEqual(TILES[1]!.left)
    expect(main.right).toBeLessThanOrEqual(TILES[1]!.right)
    expect(main.bottom).toBeLessThanOrEqual(captionOf(TILES[1]!).top)
  })

  it('lists no place on a caption bar, the join card, the QR or a neighbouring tile', () => {
    const forbidden = [...TILES.map(captionOf), JOIN_TILE, QR, ...TILES.filter((_, i) => i !== 1)]
    const places = [mosaic, ...(mosaic.also ?? [])].map(px)
    places.forEach((place) => forbidden.forEach((f) => expect(overlaps(place, f)).toBe(false)))
  })

  it('offers the free ground above and under the tiles', () => {
    const places = (mosaic.also ?? []).map(px)
    expect(places.some((p) => p.bottom <= 77 && p.right - p.left > 1500)).toBe(true)
    expect(places.some((p) => p.top >= 1003 && p.right - p.left > 1500)).toBe(true)
  })

  it('in the spotlight, keeps the middle of the photograph, clear of the caption block and the card', () => {
    const photo: Rect = { left: 157, right: 1762, top: 0, bottom: 1080 }
    const caption: Rect = { left: 77, right: 467, top: 888, bottom: 1035 }
    const card: Rect = { left: 1267, right: 1843, top: 781, bottom: 1035 }
    const area = burstAreaOf({
      layer: LAYER,
      photo,
      photos: [photo],
      keepOuts: [caption, card],
      middle: PHOTO_AREA,
    })!
    const main = px(area)
    expect(main.left).toBeGreaterThanOrEqual(PHOTO_AREA.x0 * 1920)
    expect(main.bottom).toBeLessThanOrEqual(PHOTO_AREA.y1 * 1080)
    const places = [area, ...(area.also ?? [])].map(px)
    places.forEach((p) => {
      expect(overlaps(p, caption)).toBe(false)
      expect(overlaps(p, card)).toBe(false)
    })
    // The strip of photograph between the caption and the card is still a place.
    expect(
      places.some(
        (p) => p.left >= 467 && p.right <= 1267 && p.top >= 860 && p.bottom - p.top > 100,
      ),
    ).toBe(true)
  })

  it('reads the arriving tile, the captions and the join card from the wall on screen', () => {
    const root = document.createElement('div')
    const box = (node: Element, r: Rect): void => {
      node.getBoundingClientRect = () =>
        ({
          ...r,
          x: r.left,
          y: r.top,
          width: r.right - r.left,
          height: r.bottom - r.top,
        }) as DOMRect
    }
    TILES.forEach((r, i) => {
      const figure = document.createElement('figure')
      figure.dataset['photoId'] = `p${i}`
      box(figure, r)
      const caption = document.createElement('figcaption')
      box(caption, captionOf(r))
      figure.append(caption)
      root.append(figure)
    })
    const invite = document.createElement('section')
    invite.dataset['testid'] = 'wall-invite'
    box(invite, JOIN_TILE)
    root.append(invite)
    const area = readBurstArea(root, LAYER, 'p1')!
    const main = px(area)
    expect(main.left).toBeGreaterThanOrEqual(TILES[1]!.left)
    expect(main.bottom).toBeLessThanOrEqual(captionOf(TILES[1]!).top)
    ;[area, ...(area.also ?? [])].map(px).forEach((p) => expect(overlaps(p, JOIN_TILE)).toBe(false))
  })
})
