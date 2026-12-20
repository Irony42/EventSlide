import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import type { PhotoId } from '../../../../domain/shared/ids'
import { extractRect } from '../../../../domain/book/bookFocal'
import type { BookFocal } from '../../../../domain/book/bookDraft'
import { MM, type DrawContext } from './context'
import { imageFor } from './images'

const id = 'p1' as PhotoId

/** A 600 x 300 photograph, red on its left half, blue on its right (as in `bookImages.test.ts`). */
const split = async (): Promise<Uint8Array> =>
  sharp({ create: { width: 600, height: 300, channels: 3, background: '#0000ff' } })
    .composite([
      {
        input: await sharp({
          create: { width: 300, height: 300, channels: 3, background: '#ff0000' },
        })
          .png()
          .toBuffer(),
        left: 0,
        top: 0,
      },
    ])
    .jpeg({ quality: 95 })
    .toBuffer()

const contextOf = (
  bytes: Uint8Array,
  focal: BookFocal | undefined,
  prepared: DrawContext['prepared'],
): DrawContext =>
  ({
    mode: 'screen',
    withPrint: false,
    has: () => true,
    source: async () => bytes,
    prepared,
    input: { host: focal === undefined ? undefined : { focal: { [id]: focal } } },
  }) as unknown as DrawContext

describe('imageFor, the crop of a photograph in the PDF (spec 47, 4.10)', () => {
  const rect = { x: 0, y: 0, w: 40 * MM, h: 40 * MM }

  it('draws the region the shared rule gives, which is the one the page preview shows', async () => {
    const photo = await split()
    for (const focal of [
      { x: 0.5, y: 0.5, zoom: 2 },
      { x: 0, y: 0.5, zoom: 3 },
      { x: 0.7, y: 0.4 },
    ]) {
      const drawn = await imageFor(contextOf(photo, focal, new Map()), id, rect, 'cover')
      const w = drawn.width
      const want = await sharp(photo)
        .rotate()
        .extract(extractRect({ width: 600, height: 300 }, 1, focal))
        .resize(w, drawn.height, { fit: 'cover' })
        .jpeg({ quality: 82 })
        .toBuffer()
      expect(drawn.jpeg.equals(want)).toBe(true)
    }
  })

  it('keeps two crops of one photograph apart, even when only the zoom differs', async () => {
    const photo = await split()
    const prepared: DrawContext['prepared'] = new Map()
    const wide = await imageFor(contextOf(photo, { x: 0.5, y: 0.5 }, prepared), id, rect, 'cover')
    const tight = await imageFor(
      contextOf(photo, { x: 0.5, y: 0.5, zoom: 3 }, prepared),
      id,
      rect,
      'cover',
    )
    expect(tight.jpeg.equals(wide.jpeg)).toBe(false)
    const again = await imageFor(contextOf(photo, { x: 0.5, y: 0.5 }, prepared), id, rect, 'cover')
    expect(again).toBe(wide)
  })

  it('holds a cropped photograph as the region the host framed: a contained print of the slot’s shape', async () => {
    const photo = await split()
    // The box is shorter than the slot (room for a caption): the framed print, square like the slot, is contained in it.
    const box = { x: 0, y: 0, w: 40 * MM, h: 30 * MM }
    const framed = await imageFor(
      contextOf(photo, { x: 0, y: 0.5 }, new Map()),
      id,
      box,
      'contain',
      1,
    )
    // Region at the left edge: the red half, a square. Contained in 40 x 30, it is square.
    expect(framed.width).toBe(framed.height)
    const [r, , b] = (await sharp(framed.jpeg).raw().toBuffer()).subarray(0, 3)
    expect(r!).toBeGreaterThan(200)
    expect(b!).toBeLessThan(60)
    // No crop: the whole landscape photograph, contained.
    const whole = await imageFor(contextOf(photo, undefined, new Map()), id, box, 'contain', 1)
    expect(whole.width / whole.height).toBeCloseTo(2, 1)
  })

  it('keeps the whole photograph when the slot’s shape is not given, and a cropped print apart from the whole one', async () => {
    const photo = await split()
    const box = { x: 0, y: 0, w: 40 * MM, h: 30 * MM }
    const prepared: DrawContext['prepared'] = new Map()
    const ctx = contextOf(photo, { x: 0, y: 0.5 }, prepared)
    const noShape = await imageFor(ctx, id, box, 'contain')
    expect(noShape.width / noShape.height).toBeCloseTo(2, 1)
    const framed = await imageFor(ctx, id, box, 'contain', 1)
    expect(framed.width / framed.height).toBeCloseTo(1, 1)
    expect(await imageFor(ctx, id, box, 'contain', 1)).toBe(framed)
  })
})
