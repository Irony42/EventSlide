import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { createSharpInterestPointFinder } from './sharpInterestPointFinder'

/** A dull grey picture with one saturated patch, centred at (cx, cy) shares. */
const patched = async (width: number, height: number, cx: number, cy: number): Promise<Buffer> => {
  const side = Math.round(Math.min(width, height) / 6)
  const patch = await sharp({
    create: { width: side, height: side, channels: 3, background: '#ff2020' },
  })
    .png()
    .toBuffer()
  return sharp({ create: { width, height, channels: 3, background: '#808080' } })
    .composite([
      { input: patch, left: Math.round(cx * width - side / 2), top: Math.round(cy * height - side / 2) },
    ])
    .jpeg()
    .toBuffer()
}

describe('the interest point of a picture (spec 53, P2)', () => {
  const finder = createSharpInterestPointFinder()

  it.each([
    ['a wide picture', 480, 270, 0.8, 0.5],
    ['a tall picture', 270, 480, 0.5, 0.2],
    ['a square picture, which needs no crop of its own shape', 480, 480, 0.8, 0.25],
  ])('is where the eye goes in %s, in shares of it', async (_, width, height, x, y) => {
    const point = await finder.find(await patched(width, height, x, y))

    expect(point).not.toBeNull()
    expect(Math.abs(point!.x - x)).toBeLessThan(0.12)
    expect(Math.abs(point!.y - y)).toBeLessThan(0.12)
  })

  it('answers nothing for bytes that are not a picture, without throwing', async () => {
    expect(await finder.find(Buffer.from('not a picture'))).toBeNull()
  })
})
