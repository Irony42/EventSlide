import { describe, expect, it } from 'vitest'
import { missionPlace } from './missionPlace'

const HD = { width: 1920, height: 1080 }
/** The column at 1920: 4 % of the width, 26rem of column, 2rem of gutter. */
const RESERVE_HD = 77 + 416 + 32

describe('missionPlace', () => {
  it('stands the list beside a portrait phone photograph, which leaves wide letterboxes', () => {
    // 3:4 fitted to 1080 is 810 wide: 555 px on each side.
    expect(missionPlace({ width: 3000, height: 4000 }, HD, RESERVE_HD)).toBe('wings')
    // 9:16 is narrower still.
    expect(missionPlace({ width: 1080, height: 1920 }, HD, RESERVE_HD)).toBe('wings')
  })

  it('folds the list over a landscape photograph, which leaves no room beside it', () => {
    expect(missionPlace({ width: 1600, height: 1067 }, HD, RESERVE_HD)).toBe('folded')
    expect(missionPlace({ width: 1600, height: 1200 }, HD, RESERVE_HD)).toBe('folded')
  })

  it('folds as soon as the letterbox is narrower than the column, and not before', () => {
    // A square photograph: 1080 wide, 420 px each side.
    expect(missionPlace({ width: 1000, height: 1000 }, HD, 420)).toBe('wings')
    expect(missionPlace({ width: 1000, height: 1000 }, HD, 421)).toBe('folded')
  })

  it('counts the Ken Burns growth of a wide photograph, which would reach into the column', () => {
    // 5:4 on a screen made wide for the test: 1000 fitted, 1080 zoomed, so 460 each side, not 500.
    const wide = { width: 2000, height: 800 }
    expect(missionPlace({ width: 1250, height: 1000 }, wide, 480)).toBe('folded')
    // The same reserve beside a tall photograph of the same width is fine: it never grows.
    expect(missionPlace({ width: 1000, height: 1000 }, { width: 2000, height: 1000 }, 480)).toBe(
      'wings',
    )
  })

  it('folds on a portrait screen, where every photograph is fitted to the full width', () => {
    expect(
      missionPlace({ width: 3000, height: 4000 }, { width: 1080, height: 1920 }, 43 + 256 + 32),
    ).toBe('folded')
  })

  it('keeps the list when nothing has been measured yet', () => {
    expect(missionPlace(null, HD, RESERVE_HD)).toBe('wings')
    expect(missionPlace({ width: 0, height: 0 }, HD, RESERVE_HD)).toBe('wings')
    expect(missionPlace({ width: 1600, height: 1067 }, { width: 0, height: 0 }, 0)).toBe('wings')
  })
})
