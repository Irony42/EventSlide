import { describe, expect, it } from 'vitest'
import { album, drawAll, renderInputOf } from '../testing/renderFixtures'
import { TRIM_PT, type OrnamentTrace, type TextTrace } from './context'

/** Spec 53, P3: what the preview shows and the PDF prints, where the two drew differently. */

const MISSION = 'Le plus beau pas de danse'

const overlaps = (t: TextTrace, o: OrnamentTrace): boolean =>
  Math.min(t.x + t.w, o.x + o.w) - Math.max(t.x, o.x) > 0.5 &&
  Math.min(t.y + t.h, o.y + o.h) - Math.max(t.y, o.y) > 0.5

describe('Souvenir, the mission of a photograph', () => {
  it('writes it in the white band under the photograph, never over it, below the caption', async () => {
    const pages = await drawAll(
      await renderInputOf({
        photos: album(12),
        options: { style: 'souvenir', includeGuestbook: false, missions: false },
        captions: () => 'Une soirée',
        missions: () => MISSION,
      }),
      { strict: true },
    )

    let seen = 0
    for (const page of pages) {
      const polaroids = page.ornaments.filter((o) => o.kind === 'polaroid')
      const prints = page.ornaments.filter((o) => o.kind === 'print')
      for (const text of page.trace.filter((t) => t.text.includes(MISSION))) {
        seen += 1
        expect(polaroids.some((o) => overlaps(text, o)), page.name).toBe(true)
        expect(prints.filter((o) => overlaps(text, o)), page.name).toEqual([])
        const caption = page.trace.filter((t) => t.text === 'Une soirée' && t.y < text.y)
        expect(caption.length, page.name).toBeGreaterThan(0)
      }
    }
    expect(seen).toBeGreaterThan(3)
  })
})

describe('Magazine, the hearts and the band', () => {
  const draw = async () =>
    drawAll(
      await renderInputOf({
        photos: album(28, () => 4),
        options: { style: 'magazine', includeGuestbook: false },
        captions: () => 'Une soirée',
      }),
      { strict: true },
    )

  it('pins the hearts badge at the corner of the photograph, not of its slot', async () => {
    const pages = await draw()
    let seen = 0
    for (const page of pages) {
      for (const badge of page.ornaments.filter((o) => o.kind === 'badge')) {
        const corners = page.ornaments.filter((o) => o.kind === 'print' || o.kind === 'bleed')
        expect(
          corners.some((c) => Math.abs(badge.x - c.x - 8) < 0.01 && Math.abs(badge.y - c.y - 8) < 0.01),
          page.name,
        ).toBe(true)
        seen += 1
      }
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('keeps the caption of a full page at the foot of its shade, inside the page', async () => {
    const pages = await draw()
    let seen = 0
    for (const page of pages.filter((p) => p.ornaments.some((o) => o.kind === 'band'))) {
      for (const band of page.ornaments.filter((o) => o.kind === 'band')) {
        const text = page.trace.find((t) => t.text.startsWith('Une soirée') && overlaps(t, band))!
        expect(text.y + text.h, page.name).toBeCloseTo(TRIM_PT - 10, 0)
        seen += 1
      }
    }
    expect(seen).toBeGreaterThan(0)
  })
})
