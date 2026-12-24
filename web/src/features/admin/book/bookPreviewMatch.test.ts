import { describe, expect, it } from 'vitest'
import {
  TEXT_FIT_FLOOR_PT,
  TEXT_FIT_STEP_PT,
  POLAROID_NAME,
  frameCaptionSpan,
  layoutPolaroidName,
  polaroidNameLine,
  polaroidNameRoom,
  settlePolaroidName,
  polaroidBandLines,
  rollHoles,
} from './bookPreviewMatch'

/** The same vectors as the domain's `bookTextFit.test.ts`. */
describe('the drawing rules shared with the PDF', () => {
  it('shrinks a text by half a point down to 6 pt', () => {
    expect([TEXT_FIT_STEP_PT, TEXT_FIT_FLOOR_PT]).toEqual([0.5, 6])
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

/** Every letter half its size wide. The same vectors as the domain's `bookPolaroid.test.ts`. */
const half = (name: string): number[] => Array.from(name, () => 0.5)
const lay = (name: string, width: number) => layoutPolaroidName(name, half(name), width)

describe('a first name under a Polaroid print (spec 53, P9)', () => {
  it('stays on one line at 11 pt when it fits, and shrinks to 9 pt at most', () => {
    expect(lay('Karim', 100)).toEqual({ size: 11, lines: ['Karim'], h: 14 })
    expect(lay('Marie-Claire', 62)).toEqual({ size: 10, lines: ['Marie-Claire'], h: 14 })
    expect(lay('Marie-Claire', 56)).toEqual({ size: 9, lines: ['Marie-Claire'], h: 14 })
  })

  it('takes lines rather than leave the print, cut after a space or a hyphen', () => {
    const name = 'Marie-Wilhelmine Von Hohenzollern-Mayer'
    const laid = lay(name, 75)

    expect(laid.lines).toEqual(['Marie-Wilhelmine', 'Von', 'Hohenzollern-', 'Mayer'])
    expect(laid.size).toBe(9)
    expect(laid.h).toBeCloseTo(4 * 9 * 1.3, 6)
    for (const line of laid.lines) expect(line.length * 4.5).toBeLessThanOrEqual(75)
  })

  it('cuts a name of one long word between two letters, losing none', () => {
    const laid = lay('W'.repeat(40), 75)

    expect(laid.lines.join('')).toBe('W'.repeat(40))
    for (const line of laid.lines) expect(line.length * 4.5).toBeLessThanOrEqual(75)
  })

  it('adds its whole height under a used band, else only what the band cannot hold', () => {
    expect(polaroidNameRoom(0, true, 40)).toBe(0)
    expect(polaroidNameRoom(14, true, 40)).toBe(14)
    expect(polaroidNameRoom(14, false, 40)).toBe(0)
    expect(polaroidNameRoom(47, false, 40)).toBe(7)
    expect(polaroidNameLine(40, true, 14)).toEqual({ top: 40, h: 14 })
    expect(polaroidNameLine(40, false, 14)).toEqual({ top: 13, h: 14 })
    expect(polaroidNameLine(40, false, 47)).toEqual({ top: 0, h: 47 })
  })

  it('settles the room with the width it leaves the print', () => {
    const name = 'W'.repeat(40)
    const narrowing = (room: number) => 100 - room
    const settled = settlePolaroidName(name, half(name), true, 40, narrowing)

    expect(settled.room).toBe(settled.name!.h)
    expect(lay(name, narrowing(settled.room)).h).toBeLessThanOrEqual(settled.name!.h)
    expect(settled.name!.h).toBeGreaterThan(POLAROID_NAME.h)
    expect(settlePolaroidName(null, [], true, 40, narrowing)).toEqual({ room: 0, name: null })
  })
})

describe('a caption under a print of Planche-contact (spec 53, P9)', () => {
  it('starts under the photograph, and keeps most of the slot under a very narrow one', () => {
    const wide = { x: 100, w: 400 }
    expect(frameCaptionSpan(wide, 170, true)).toEqual({ x: 170, w: 330 })
    expect(frameCaptionSpan(wide, 260, true)).toEqual({ x: 200, w: 300 })
    expect(frameCaptionSpan(wide, 260, false)).toEqual({ x: 140, w: 360 })
  })
})
