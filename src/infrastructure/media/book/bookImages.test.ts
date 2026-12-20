import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { liftFor, NO_FINISH } from '../../../domain/book/bookRetouch'
import { extractRect } from '../../../domain/book/bookFocal'
import {
  kraftTexture,
  meanLuminance,
  once,
  pixelsFor,
  prepareContain,
  prepareCover,
  reduce,
  shadowImage,
} from './bookImages'

const source = async (width: number, height: number): Promise<Uint8Array> =>
  sharp({ create: { width, height, channels: 3, background: { r: 90, g: 120, b: 160 } } })
    .jpeg()
    .toBuffer()

describe('pixelsFor', () => {
  it('turns millimetres into pixels at a resolution, never under one', () => {
    expect(pixelsFor(25.4, 300)).toBe(300)
    expect(pixelsFor(210, 150)).toBe(1240)
    expect(pixelsFor(0.001, 150)).toBe(1)
  })
})

describe('prepareCover', () => {
  it('fills the box exactly, whatever the shape of the photograph', async () => {
    for (const [w, h] of [
      [1600, 900],
      [900, 1600],
    ] as const) {
      const prepared = await prepareCover(await source(w, h), 400, 300, 82)
      expect([prepared.width, prepared.height]).toEqual([400, 300])
      expect((await sharp(prepared.jpeg).metadata()).format).toBe('jpeg')
    }
  })
})

describe('prepareContain', () => {
  it('keeps the shape of the photograph whole inside the box', async () => {
    const prepared = await prepareContain(await source(1600, 800), 400, 400, 82)

    expect([prepared.width, prepared.height]).toEqual([400, 200])
  })

  it('never enlarges a small photograph', async () => {
    const prepared = await prepareContain(await source(100, 50), 400, 400, 82)

    expect([prepared.width, prepared.height]).toEqual([100, 50])
  })
})

describe('reduce', () => {
  it('shrinks a prepared photograph to the asked size', async () => {
    const big = await prepareCover(await source(1600, 900), 800, 600, 90)

    const small = await reduce(big, 400, 300, 82)

    expect([small.width, small.height]).toEqual([400, 300])
    expect(small.jpeg.length).toBeLessThan(big.jpeg.length)
  })
})

describe('the generated images', () => {
  it('makes a transparent shadow once, and a kraft paper the same every time', async () => {
    const first = await shadowImage()
    expect(await shadowImage()).toBe(first)
    expect((await sharp(first).metadata()).hasAlpha).toBe(true)

    const paper = await kraftTexture()
    expect(await kraftTexture()).toBe(paper)
    expect((await sharp(paper).metadata()).width).toBe(256)
  })
})

describe('once', () => {
  it('makes a value once and gives the same one after', async () => {
    let made = 0
    const get = once(async () => ++made)

    expect(await get()).toBe(1)
    expect(await get()).toBe(1)
    expect(made).toBe(1)
  })

  it('does not keep a failure: the next call tries again', async () => {
    let calls = 0
    const get = once(async () => {
      calls += 1
      if (calls === 1) throw new Error('disk')
      return 'ok'
    })

    await expect(get()).rejects.toThrow('disk')
    expect(await get()).toBe('ok')
    expect(await get()).toBe('ok')
    expect(calls).toBe(2)
  })
})

describe('prepareCover with a focal point (spec 47, 4.10)', () => {
  /** A 600 x 300 photograph: red on its left half, blue on its right. */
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
  const redShare = async (bytes: Uint8Array): Promise<number> => {
    const { channels } = await sharp(bytes).stats()
    return channels[0]!.mean / 255
  }

  it('takes the region of the box nearest the point: left of the photograph, right of it, and the middle', async () => {
    const photo = await split()
    const left = await prepareCover(photo, 200, 200, 90, { x: 0, y: 0.5 })
    const right = await prepareCover(photo, 200, 200, 90, { x: 1, y: 0.5 })
    const middle = await prepareCover(photo, 200, 200, 90, { x: 0.5, y: 0.5 })
    // A 300 x 300 region at the left is all red, at the right all blue, centred it is half and half.
    expect(await redShare(left.jpeg)).toBeGreaterThan(0.9)
    expect(await redShare(right.jpeg)).toBeLessThan(0.1)
    expect(await redShare(middle.jpeg)).toBeCloseTo(0.5, 1)
    expect([left.width, left.height]).toEqual([200, 200])
  })

  it('a zoomed crop shows exactly the region the shared rule gives, and a crop without zoom is unchanged', async () => {
    const photo = await split()
    const image = { width: 600, height: 300 }
    for (const focal of [
      { x: 0.5, y: 0.5, zoom: 2 },
      { x: 0, y: 0.5, zoom: 3 },
      { x: 0.8, y: 0.2, zoom: 1.5 },
    ]) {
      const got = await prepareCover(photo, 200, 200, 90, focal)
      const rect = extractRect(image, 1, focal)
      const want = await sharp(photo)
        .rotate()
        .extract(rect)
        .resize(200, 200, { fit: 'cover' })
        .jpeg({ quality: 90 })
        .toBuffer()
      expect(got.jpeg.equals(want)).toBe(true)
    }
    // Zoom 2 on the red/blue seam: a 150 x 150 region centred on x = 300 is half red.
    const seam = await prepareCover(photo, 200, 200, 90, { x: 0.5, y: 0.5, zoom: 2 })
    expect(await redShare(seam.jpeg)).toBeCloseTo(0.5, 1)
    // Zoom 3 at the left edge: all red.
    expect(await redShare((await prepareCover(photo, 200, 200, 90, { x: 0, y: 0.5, zoom: 3 })).jpeg)).toBeGreaterThan(0.9)
    const plain = await prepareCover(photo, 200, 200, 90, { x: 0.3, y: 0.5 })
    const one = await prepareCover(photo, 200, 200, 90, { x: 0.3, y: 0.5, zoom: 1 })
    expect(one.jpeg.equals(plain.jpeg)).toBe(true)
  })

  it('keeps the box size and the book\'s own crop when there is no point', async () => {
    const photo = await split()
    const own = await prepareCover(photo, 200, 200, 90)
    const none = await prepareCover(photo, 200, 200, 90, null)
    expect(none.jpeg.equals(own.jpeg)).toBe(true)
  })

  it('reads the size of a photograph stored turned by its EXIF orientation', async () => {
    const turned = await sharp({ create: { width: 600, height: 300, channels: 3, background: '#00ff00' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer()
    const prepared = await prepareCover(turned, 100, 100, 90, { x: 0.5, y: 0.5 })
    expect([prepared.width, prepared.height]).toEqual([100, 100])
  })
})

describe('the printer encoding (spec 48, A1)', () => {
  /** The sampling factors of each colour component of a JPEG, read from its start-of-frame marker. */
  const sampling = (jpeg: Uint8Array): string[] => {
    const bytes = Buffer.from(jpeg)
    let at = 2
    while (at < bytes.length) {
      const marker = bytes[at + 1]!
      const length = bytes.readUInt16BE(at + 2)
      if (marker >= 0xc0 && marker <= 0xc2) {
        const count = bytes[at + 9]!
        return Array.from({ length: count }, (_, i) => bytes[at + 11 + i * 3]!.toString(16))
      }
      at += 2 + length
    }
    throw new Error('no start of frame')
  }

  /** A photograph with a little texture, so a JPEG of it has chroma worth keeping. */
  const textured = async (width: number, height: number): Promise<Uint8Array> => {
    const raw = Buffer.alloc(width * height * 3)
    for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 7919 + (i >> 5) * 31) & 0xff
    return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer()
  }

  it('writes full colour (4:4:4) for the printer, the usual 4:2:0 for the screen', async () => {
    const photo = await textured(800, 600)

    const print = await prepareCover(photo, 400, 300, 92, undefined, true)
    const screen = await prepareCover(photo, 400, 300, 82)

    expect(sampling(print.jpeg)).toEqual(['11', '11', '11'])
    expect(sampling(screen.jpeg)).toEqual(['22', '11', '11'])
  })

  it('gives a photograph that covers its box exactly the box (the printer, a large original)', async () => {
    const prepared = await prepareCover(await textured(1600, 1200), 800, 600, 92, undefined, true)

    expect([prepared.width, prepared.height]).toEqual([800, 600])
  })

  it('never enlarges a photograph for the printer, and the image keeps the box shape', async () => {
    // 400 x 300 on a square box of 2480 px: the largest square region is 300 x 300, so the image is 300 x 300.
    const prepared = await prepareCover(await source(400, 300), 2480, 2480, 92, undefined, true)
    const wide = await prepareCover(await source(400, 300), 2480, 1240, 92, undefined, true)

    expect([prepared.width, prepared.height]).toEqual([300, 300])
    expect([wide.width, wide.height]).toEqual([400, 200])
    expect(Math.abs(wide.width / wide.height - 2)).toBeLessThan(0.01)
  })

  it('still fills the box exactly for the screen, which enlarges as before', async () => {
    const prepared = await prepareCover(await source(400, 300), 2480, 2480, 82)

    expect([prepared.width, prepared.height]).toEqual([2480, 2480])
  })

  it('counts the region the host aimed at, not the whole photograph, when it keeps the shape of the box', async () => {
    // 1200 x 600, a point at the left: the region of a square box is 600 x 600, so a 1000 px box gets 600 px, not 1000.
    const prepared = await prepareCover(await source(1200, 600), 1000, 1000, 92, { x: 0, y: 0.5 }, true)

    expect([prepared.width, prepared.height]).toEqual([600, 600])
  })

  it('never enlarges a contained photograph for the printer and keeps its own shape', async () => {
    const small = await prepareContain(await source(100, 50), 400, 400, 92, true)
    const large = await prepareContain(await source(1600, 800), 400, 400, 92, true)

    expect([small.width, small.height]).toEqual([100, 50])
    expect([large.width, large.height]).toEqual([400, 200])
    expect(sampling(large.jpeg)).toEqual(['11', '11', '11'])
  })
})

describe('the retouch of a photograph (spec 48, 4.3)', () => {
  /** A seeded noisy photograph of one colour, with a black block and a white block that must stay where they are. */
  const photo = async (r: number, g: number, b: number): Promise<Uint8Array> => {
    const width = 400
    const height = 300
    const raw = Buffer.alloc(width * height * 3)
    let state = 12345
    for (let i = 0; i < width * height; i += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      const noise = ((state >>> 24) % 9) - 4
      const x = i % width
      const y = Math.floor(i / width)
      const black = x < 40 && y < 40
      const white = x >= width - 40 && y < 40
      raw[i * 3] = black ? 0 : white ? 255 : Math.max(0, Math.min(255, r + noise))
      raw[i * 3 + 1] = black ? 0 : white ? 255 : Math.max(0, Math.min(255, g + noise))
      raw[i * 3 + 2] = black ? 0 : white ? 255 : Math.max(0, Math.min(255, b + noise))
    }
    return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 98, chromaSubsampling: '4:4:4' }).toBuffer()
  }
  const LIFT = { gamma: 1.4, sharpen: false }
  const SHARPEN = { gamma: 1, sharpen: true }
  const pixels = async (jpeg: Uint8Array): Promise<{ data: Buffer; width: number }> => {
    const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true })
    return { data, width: info.width }
  }
  const at = ({ data, width }: { data: Buffer; width: number }, x: number, y: number): number[] => {
    const i = (y * width + x) * 3
    return [data[i]!, data[i + 1]!, data[i + 2]!]
  }

  it('measures the luminance of a photograph on a thumbnail, as Rec. 709 luma', async () => {
    expect(await meanLuminance(await photo(255, 0, 0))).toBeGreaterThan(40)
    expect(await meanLuminance(await photo(255, 0, 0))).toBeLessThan(70)
    expect(await meanLuminance(await photo(0, 255, 0))).toBeGreaterThan(170)
    expect(await meanLuminance(await photo(40, 40, 40))).toBeCloseTo(40, -1)
  })

  it('lifts a dark photograph by at least 10 % of its luminance, the black and the white staying put', async () => {
    const dark = await photo(40, 30, 50)
    const before = await prepareCover(dark, 400, 300, 92, null, true)

    const lifted = await prepareCover(dark, 400, 300, 92, null, true, LIFT)

    expect(await meanLuminance(lifted.jpeg)).toBeGreaterThan(1.1 * (await meanLuminance(before.jpeg)))
    const shown = await pixels(lifted.jpeg)
    for (const channel of at(shown, 10, 10)) expect(channel).toBeLessThanOrEqual(3)
    for (const channel of at(shown, 390, 10)) expect(channel).toBeGreaterThanOrEqual(252)
  })

  it('raises the mid-tones as x ** (1 / gamma) and does not turn the hue', async () => {
    const dark = await photo(40, 40, 40)

    const lifted = await prepareCover(dark, 400, 300, 92, null, true, LIFT)

    // A mean of 40 asks for the cap, 1.4: 255 * (40 / 255) ** (1 / 1.4) = 68.
    const [r, g, b] = at(await pixels(lifted.jpeg), 200, 200)
    expect(r).toBeGreaterThan(64)
    expect(r).toBeLessThan(72)
    expect(Math.abs(r! - g!)).toBeLessThanOrEqual(2)
    expect(Math.abs(g! - b!)).toBeLessThanOrEqual(2)
    const tinted = at(await pixels((await prepareCover(await photo(60, 36, 36), 400, 300, 92, null, true, LIFT)).jpeg), 200, 200)
    expect(tinted[0]).toBeGreaterThan(tinted[1]! * 1.45)
    expect(tinted[0]).toBeLessThan(tinted[1]! * 2.2)
  })

  it('keeps the levels of a photograph that is both lifted and sharpened (a convolution after a gamma breaks them in sharp)', async () => {
    const both = await prepareCover(await photo(40, 40, 40), 400, 300, 92, null, true, { gamma: 1.4, sharpen: true })

    const [r] = at(await pixels(both.jpeg), 200, 200)

    expect(r).toBeGreaterThan(64)
    expect(r).toBeLessThan(72)
  })

  it('leaves a normal photograph byte for byte as it was, the threshold being readable', async () => {
    const normal = await photo(150, 120, 100)
    // What the renderer asks for a photograph of that light: no lift at all.
    const asked = { gamma: liftFor(await meanLuminance(normal)), sharpen: false }
    expect(asked.gamma).toBe(1)

    for (const print of [false, true]) {
      const plain = await prepareCover(normal, 400, 300, 90, null, print, NO_FINISH)
      const retouched = await prepareCover(normal, 400, 300, 90, null, print, asked)
      expect(retouched.jpeg.equals(plain.jpeg)).toBe(true)
    }
    const contained = await prepareContain(normal, 400, 300, 90, true, NO_FINISH)
    expect((await prepareContain(normal, 400, 300, 90, true, asked)).jpeg.equals(contained.jpeg)).toBe(true)
  })

  it('lifts a contained photograph and one with a focal point too', async () => {
    const dark = await photo(40, 30, 50)
    const plainContain = await prepareContain(dark, 400, 300, 92, true)
    const plainFocal = await prepareCover(dark, 200, 200, 92, { x: 0.5, y: 0.5 }, true)

    const lit = await prepareContain(dark, 400, 300, 92, true, LIFT)
    const aimed = await prepareCover(dark, 200, 200, 92, { x: 0.5, y: 0.5 }, true, LIFT)

    expect(await meanLuminance(lit.jpeg)).toBeGreaterThan(1.1 * (await meanLuminance(plainContain.jpeg)))
    expect(await meanLuminance(aimed.jpeg)).toBeGreaterThan(1.1 * (await meanLuminance(plainFocal.jpeg)))
  })

  it('sharpens the edges by at most a quarter and leaves a flat area where it was', async () => {
    const edges = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#303030' } })
      .composite([
        { input: await sharp({ create: { width: 200, height: 300, channels: 3, background: '#d0d0d0' } }).png().toBuffer(), left: 200, top: 0 },
        { input: await sharp({ create: { width: 60, height: 60, channels: 3, background: '#808080' } }).png().toBuffer(), left: 70, top: 100 },
      ])
      .png()
      .toBuffer()
    // Edges as soft as a photograph's (a hard synthetic step would count its own overshoot as energy).
    const soft = await sharp(edges).blur(2.5).jpeg({ quality: 98, chromaSubsampling: '4:4:4' }).toBuffer()
    const energy = async (jpeg: Uint8Array): Promise<number> => {
      const shown = await pixels(jpeg)
      let sum = 0
      for (let y = 0; y < 300; y += 1) {
        for (let x = 1; x < 400; x += 1) sum += (at(shown, x, y)[0]! - at(shown, x - 1, y)[0]!) ** 2
      }
      // The spread of the gradient: what a sharper edge raises.
      return Math.sqrt(sum / (300 * 399))
    }
    const plain = await prepareCover(soft, 400, 300, 92, null, true)

    const sharp1 = await prepareCover(soft, 400, 300, 92, null, true, SHARPEN)

    const ratio = (await energy(sharp1.jpeg)) / (await energy(plain.jpeg))
    expect(ratio).toBeGreaterThan(1)
    expect(ratio).toBeLessThanOrEqual(1.25)
    // The middle of the dark and of the light areas, far from an edge.
    expect(Math.abs(at(await pixels(sharp1.jpeg), 20, 250)[0]! - at(await pixels(plain.jpeg), 20, 250)[0]!)).toBeLessThanOrEqual(1)
    expect(Math.abs(at(await pixels(sharp1.jpeg), 380, 250)[0]! - at(await pixels(plain.jpeg), 380, 250)[0]!)).toBeLessThanOrEqual(1)
  })
})
