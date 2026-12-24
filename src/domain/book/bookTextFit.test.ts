import { describe, expect, it } from 'vitest'
import { TEXT_FIT_FLOOR_PT, TEXT_FIT_STEP_PT } from './bookTextFit'
import { kraftTone } from './bookKraft'
import { polaroidBandLines } from './bookPolaroid'
import { rollHoles } from './bookFilm'

/** The same vectors as the web's `bookPreviewMatch.test.ts`: the preview mirrors these rules. */
describe('the shared drawing rules', () => {
  it('shrinks a text by half a point down to 6 pt', () => {
    expect([TEXT_FIT_STEP_PT, TEXT_FIT_FLOOR_PT]).toEqual([0.5, 6])
  })

  it('gives the preview the mean tone of the kraft paper the PDF tiles', () => {
    expect(kraftTone()).toBe('#c0a77f')
  })

  it('keeps a mission inside the white band of a Polaroid, under its caption', () => {
    const { caption, mission } = polaroidBandLines(50, true, true)
    expect(caption).toEqual({ top: 2, h: 30 })
    expect(mission).toEqual({ top: 32, h: 17 })
    expect(polaroidBandLines(50, true, false)).toEqual({
      caption: { top: 5, h: 40 },
      mission: null,
    })
    expect(polaroidBandLines(50, false, true).mission).toEqual({ top: 15, h: 20 })
  })

  it('punches 38 holes in each of the two rows of a roll strip', () => {
    const holes = rollHoles()
    expect(holes).toHaveLength(76)
    expect(holes[0]).toEqual({ x: 6, y: 0.7 })
    expect(holes.at(-1)!.y).toBe(31.7)
    expect(holes.at(-1)!.x).toBeCloseTo(161.4, 5)
  })
})
