import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import PDFDocument from 'pdfkit'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import type { PhotoId } from '../../../../domain/shared/ids'
import {
  captionPlace,
  PAGE_PT,
  RISO_WIDE_STRIP_MM,
} from '../../../../domain/book/bookCaptionLayout'
import { CENTRE_FOCAL, extractRect, usedFocal } from '../../../../domain/book/bookFocal'
import type { BookFocal } from '../../../../domain/book/bookDraft'
import type { Prepared } from '../bookImages'
import { MM, type DrawContext } from './context'
import { drawEndpaper } from './endpapers'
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

/**
 * Spec 53, P2: preview and PDF show the same part of a photograph. The preview's half is the web's own `aimFor` and
 * `focalRegion`, fed with what `presentBookPages` sends; the PDF's half is `imageFor`, fed with what the renderer gets.
 */
describe('the region of a crop, preview and PDF (spec 53, P2)', () => {
  interface Aim {
    readonly x: number
    readonly y: number
    readonly zoom?: number
  }
  interface Size {
    readonly width: number
    readonly height: number
  }
  interface WebGeometry {
    readonly RISO_WIDE_H: number
    readonly RISO_WIDE_CAPTION: { x: number; y: number; w: number; h: number }
    readonly aimFor: (place: { focal: Aim | null; autoFocal: Aim | null }) => Aim | null
    readonly focalRegion: (
      image: Size,
      aspect: number,
      focal: Aim,
    ) => { left: number; top: number; width: number; height: number }
  }
  const webGeometry = async (): Promise<WebGeometry> =>
    (await import(
      /* @vite-ignore */ pathToFileURL(
        join(process.cwd(), 'web/src/features/admin/book/bookGeometry.ts'),
      ).href
    )) as WebGeometry

  /** Every pixel differs from its neighbours, so a region off by one shows in the bytes. */
  const noisy = async ({ width, height }: Size): Promise<Uint8Array> => {
    const raw = Buffer.alloc(width * height * 3)
    for (let i = 0; i < width * height; i += 1) {
      raw[i * 3] = (i % width) % 256
      raw[i * 3 + 1] = Math.floor(i / width) % 256
      raw[i * 3 + 2] = (i * 37) % 256
    }
    return sharp(raw, { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 95 })
      .toBuffer()
  }

  const shapes = [
    { width: 600, height: 300 },
    { width: 300, height: 600 },
    { width: 480, height: 480 },
  ]
  const boxes = [
    { name: 'wide', w: 80, h: 40 },
    { name: 'tall', w: 40, h: 80 },
    { name: 'square', w: 50, h: 50 },
  ]
  const points = [
    { name: 'no point', host: null, auto: null },
    { name: 'the automatic point', host: null, auto: { x: 0.9, y: 0.1 } },
    { name: 'the host’s point over it', host: { x: 0.2, y: 0.8 }, auto: { x: 0.9, y: 0.1 } },
  ]

  it.each(boxes.flatMap((box) => points.map((point) => ({ ...box, ...point, box: box.name }))))(
    'is the same in a $box box with $name',
    async ({ w, h, host, auto }) => {
      const web = await webGeometry()
      for (const shape of shapes) {
        const bytes = await noisy(shape)
        const rect = { x: 0, y: 0, w: w * MM, h: h * MM }
        const ctx = {
          ...contextOf(bytes, host ?? undefined, new Map()),
          input: {
            host: host === null ? undefined : { focal: { [id]: host } },
            autoFocal: auto === null ? undefined : { [id]: auto },
          },
        } as unknown as DrawContext

        const drawn = await imageFor(ctx, id, rect, 'cover')
        const aim = web.aimFor({ focal: host, autoFocal: usedFocal(null, auto, false) })
        const shown = web.focalRegion(shape, w / h, aim ?? { x: 0.5, y: 0.5 })
        const region = {
          left: Math.round(shown.left),
          top: Math.round(shown.top),
          width: Math.round(shown.width),
          height: Math.round(shown.height),
        }
        expect(extractRect(shape, w / h, usedFocal(host, auto, false) ?? CENTRE_FOCAL)).toEqual(
          region,
        )
        const want = await sharp(bytes)
          .extract(region)
          .resize(drawn.width, drawn.height, { fit: 'cover' })
          .jpeg({ quality: 82 })
          .toBuffer()
        expect(drawn.jpeg.equals(want)).toBe(true)
      }
    },
  )

  it.each([
    ['the automatic point', undefined, { x: 0.9, y: 0.1 }],
    ['the host’s point over it', { x: 0.1, y: 0.5 }, { x: 0.9, y: 0.1 }],
  ])('crops a tile of the endpaper mosaic around %s', async (_name, host, auto) => {
    const bytes = await noisy({ width: 600, height: 300 })
    const tiles = new Map<string, Prepared>()
    const ctx = {
      ...contextOf(bytes, host, new Map()),
      doc: new PDFDocument(),
      endpaper: { thumbs: new Map([[id, bytes]]), tiles },
      input: {
        colours: { paper: '#ffffff' },
        endpapers: { kind: 'mosaic', tiles: [id], seed: 'seed' },
        host: host === undefined ? undefined : { focal: { [id]: host } },
        autoFocal: { [id]: auto },
      },
    } as unknown as DrawContext

    await drawEndpaper(ctx, 0)

    const tile = tiles.get(`screen|${id}`)!
    const side = { width: tile.width, height: tile.height }
    const region = extractRect({ width: 600, height: 300 }, 1, usedFocal(host, auto, false)!)
    const want = await sharp(bytes).extract(region).resize(side.width, side.height).raw().toBuffer()
    const got = await sharp(tile.jpeg).raw().toBuffer()
    // The tile's own JPEG quality moves pixels a little; a region off by the point moves them by tens.
    const off = got.reduce((sum, v, i) => sum + Math.abs(v - want[i]!), 0) / got.length
    expect(off).toBeLessThan(8)
  })

  it("gives Riso's double page the same strip and caption box in the preview and the PDF", async () => {
    const web = await webGeometry()
    expect(web.RISO_WIDE_H).toBeCloseTo(((210 - RISO_WIDE_STRIP_MM) / 210) * 100, 6)
    const box = captionPlace(
      'riso',
      { template: 'wide', w: 2 * PAGE_PT, h: PAGE_PT, hero: true },
      true,
    ).box!
    // The preview's box is in percent of the right-hand page, the PDF's in points of the spread.
    const percent = (pt: number): number => (pt / PAGE_PT) * 100
    expect(web.RISO_WIDE_CAPTION.x).toBeCloseTo(percent(box.x - PAGE_PT), 6)
    expect(web.RISO_WIDE_CAPTION.y).toBeCloseTo(percent(box.y), 6)
    expect(web.RISO_WIDE_CAPTION.w).toBeCloseTo(percent(box.w), 6)
    expect(web.RISO_WIDE_CAPTION.h).toBeCloseTo(percent(box.h), 6)
  })

  it('recrops a contained print by the host’s point only, never by the automatic one', async () => {
    const bytes = await noisy({ width: 600, height: 300 })
    const box = { x: 0, y: 0, w: 40 * MM, h: 40 * MM }
    const ctx = {
      ...contextOf(bytes, undefined, new Map()),
      input: { autoFocal: { [id]: { x: 0.9, y: 0.1 } } },
    } as unknown as DrawContext

    const drawn = await imageFor(ctx, id, box, 'contain', 1)

    expect(drawn.width / drawn.height).toBeCloseTo(2, 2)
  })
})
