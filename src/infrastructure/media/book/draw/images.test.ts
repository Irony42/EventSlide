import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import type { PhotoSource } from '../../../../application/ports/bookRenderer'
import { asPhotoId } from '../../../../domain/shared/ids'
import type { Prepared } from '../bookImages'
import { MM, type DrawContext, type Rect } from './context'
import { imageFor } from './images'

const ID = asPhotoId('p1')

const photo = async (width: number, height: number): Promise<Uint8Array> => {
  const raw = Buffer.alloc(width * height * 3)
  for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 7919 + (i >> 5) * 31) & 0xff
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer()
}

/** The luminance quantisation table of a JPEG, summed: the quality it was written at, as a number. */
const dqtSum = (jpeg: Uint8Array): number => {
  const bytes = Buffer.from(jpeg)
  let at = 2
  while (at < bytes.length) {
    const marker = bytes[at + 1]!
    const length = bytes.readUInt16BE(at + 2)
    if (marker === 0xdb) {
      let sum = 0
      for (let i = 0; i < 64; i += 1) sum += bytes[at + 5 + i]!
      return sum
    }
    at += 2 + length
  }
  throw new Error('no quantisation table')
}

const mm = (w: number, h: number): Rect => ({ x: 0, y: 0, w: w * MM, h: h * MM })

const contextOf = (
  bytes: Uint8Array,
  over: { readonly mode: 'screen' | 'print'; readonly withPrint: boolean },
  asked: [string, PhotoSource][] = [],
): DrawContext =>
  ({
    ...over,
    input: {},
    prepared: new Map<string, Prepared>(),
    has: () => true,
    source: async (id: string, from: PhotoSource) => {
      asked.push([id, from])
      return bytes
    },
  }) as unknown as DrawContext

describe('imageFor (spec 48, A1)', () => {
  it('draws a big box of the printer version from the original and a small one from display, a screen book always from display', async () => {
    const bytes = await photo(600, 400)
    const asked: [string, PhotoSource][] = []

    await imageFor(contextOf(bytes, { mode: 'print', withPrint: true }, asked), ID, mm(210, 210), 'cover')
    await imageFor(contextOf(bytes, { mode: 'print', withPrint: true }, asked), ID, mm(90, 60), 'cover')
    await imageFor(contextOf(bytes, { mode: 'screen', withPrint: false }, asked), ID, mm(210, 210), 'cover')

    expect(asked).toEqual([
      [ID, 'original'],
      [ID, 'display'],
      [ID, 'display'],
    ])
  })

  it('writes the printer image at JPEG q92 and the screen one at q82', async () => {
    const bytes = await photo(1200, 800)
    const reference = (quality: number): Promise<Buffer> =>
      sharp(bytes).resize(400, 300).jpeg({ quality, mozjpeg: false }).toBuffer()

    const print = await imageFor(contextOf(bytes, { mode: 'print', withPrint: true }), ID, mm(33.87, 25.4), 'cover')
    const screen = await imageFor(contextOf(bytes, { mode: 'screen', withPrint: false }), ID, mm(67.73, 50.8), 'cover')

    expect(dqtSum(print.jpeg)).toBe(dqtSum(await reference(92)))
    expect(dqtSum(screen.jpeg)).toBe(dqtSum(await reference(82)))
  })

  it('reduces the screen copy of a printer image to 150 dpi, and leaves it alone when the photograph has fewer pixels than that', async () => {
    const large = await imageFor(
      contextOf(await photo(4000, 3000), { mode: 'screen', withPrint: true }),
      ID,
      mm(210, 210),
      'cover',
    )
    const small = await imageFor(
      contextOf(await photo(400, 300), { mode: 'screen', withPrint: true }),
      ID,
      mm(210, 210),
      'cover',
    )

    expect([large.width, large.height]).toEqual([1240, 1240])
    // 400 x 300 gives a 300 x 300 region: the screen copy has no more pixels than that.
    expect([small.width, small.height]).toEqual([300, 300])
  })
})
