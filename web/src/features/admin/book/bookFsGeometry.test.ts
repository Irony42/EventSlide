import { describe, expect, it } from 'vitest'
import { FS_GAP, centred, placePopover, placeToolbar } from './bookFsGeometry'

const stage = { width: 1000, height: 600 }
const tool = { width: 400, height: 56 }

describe('placeToolbar', () => {
  it('sits inside a tall box, near its bottom edge, clear of the outline', () => {
    const at = placeToolbar({ left: 300, top: 100, width: 500, height: 400 }, tool, stage)
    expect(at).toEqual({ left: 350, top: 500 - 56 - FS_GAP })
  })

  it('goes below a box too narrow to hold it', () => {
    const at = placeToolbar({ left: 300, top: 100, width: 300, height: 300 }, tool, stage)
    expect(at.top).toBe(400 + FS_GAP)
  })

  it('goes below a box too short to hold it', () => {
    const at = placeToolbar({ left: 300, top: 100, width: 200, height: 60 }, tool, stage)
    expect(at.top).toBe(160 + FS_GAP)
  })

  it('goes above a short box at the foot of the stage', () => {
    const at = placeToolbar({ left: 300, top: 500, width: 200, height: 80 }, tool, stage)
    expect(at.top).toBe(500 - FS_GAP - 56)
  })

  it('is pinned to the foot when there is no room above nor below', () => {
    const at = placeToolbar({ left: 0, top: 0, width: 200, height: 60 }, tool, {
      width: 1000,
      height: 100,
    })
    expect(at.top).toBe(100 - FS_GAP - 56)
    const cramped = placeToolbar(
      { left: 0, top: 0, width: 20, height: 20 },
      { width: 400, height: 200 },
      { width: 1000, height: 100 },
    )
    expect(cramped.top).toBe(FS_GAP)
  })

  it('stays inside the stage on both sides', () => {
    expect(placeToolbar({ left: 0, top: 0, width: 50, height: 300 }, tool, stage).left).toBe(FS_GAP)
    expect(placeToolbar({ left: 960, top: 0, width: 40, height: 300 }, tool, stage).left).toBe(
      1000 - 400 - FS_GAP,
    )
  })
})

describe('centred', () => {
  it('starts at the margin when the thing is wider than the stage', () => {
    expect(centred(100, 2000, 500)).toBe(FS_GAP)
  })
})

describe('placePopover', () => {
  const bar = { left: 300, top: 400, width: 400, height: 56 }
  const button = { left: 320, top: 410, width: 60, height: 40 }
  it('opens over the toolbar when there is room', () => {
    expect(placePopover(button, bar, { width: 200, height: 100 }, stage).top).toBe(
      400 - FS_GAP - 100,
    )
  })
  it('opens under it when there is not', () => {
    const high = { ...bar, top: 20 }
    expect(placePopover(button, high, { width: 200, height: 100 }, stage).top).toBe(
      20 + 56 + FS_GAP,
    )
  })
})
