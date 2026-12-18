import { afterEach, describe, expect, it, vi } from 'vitest'
import { duotoneOf, hashOf, rgbOfCss, type DuotoneRequest } from './duotone'

/** A picture that loads (or fails) as soon as its source is set, as a decoded data URL does. */
const stubImage = (outcome: 'load' | 'error', natural = { width: 400, height: 300 }): void => {
  class FakeImage {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    naturalWidth = natural.width
    naturalHeight = natural.height
    set src(_value: string) {
      queueMicrotask(() => (outcome === 'load' ? this.onload?.() : this.onerror?.()))
    }
  }
  vi.stubGlobal('Image', FakeImage)
}

interface FakeContext {
  fillStyle: string
  readonly drawn: number[][]
  readonly puts: number
  fillRect(): void
  clearRect(): void
  drawImage(image: unknown, ...args: number[]): void
  getImageData(x: number, y: number, w: number, h: number): ImageData
  putImageData(): void
}

const fakeContext = (pixel?: readonly number[]): FakeContext => {
  const state = { puts: 0 }
  const drawn: number[][] = []
  return {
    fillStyle: '',
    drawn,
    get puts() {
      return state.puts
    },
    fillRect: () => undefined,
    clearRect: () => undefined,
    drawImage: (_image: unknown, ...args: number[]) => {
      drawn.push(args)
    },
    getImageData: (_x, _y, w, h) =>
      ({
        data: pixel ? Uint8ClampedArray.from(pixel) : new Uint8ClampedArray(w * h * 4).fill(128),
        width: w,
        height: h,
      }) as ImageData,
    putImageData: () => {
      state.puts++
    },
  }
}

const withCanvas = (context: FakeContext | null): void => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (() => context) as unknown as HTMLCanvasElement['getContext'],
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,DUO')
}

let counter = 0
const request = (over: Partial<DuotoneRequest> = {}): DuotoneRequest => ({
  url: `data:image/jpeg;base64,picture-${++counter}`,
  ratio: 4 / 3,
  focusX: 50,
  focusY: 50,
  width: 40,
  ink: [90, 45, 140],
  ...over,
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the duotone of a picture', () => {
  it('hands back a PNG data URL once the picture has been thresholded onto a canvas', async () => {
    const context = fakeContext()
    withCanvas(context)
    stubImage('load')
    await expect(duotoneOf(request())).resolves.toBe('data:image/png;base64,DUO')
    expect(context.puts).toBe(1)
  })

  it('draws the picture covering the box at the host framing', async () => {
    const context = fakeContext()
    withCanvas(context)
    stubImage('load', { width: 400, height: 300 })
    await duotoneOf(request({ width: 40, ratio: 1, focusX: 0, focusY: 0 }))
    // 40 x 40 box, a 4:3 picture: scaled to the height, pinned to the left edge.
    const [x, y, w, h] = context.drawn[0] ?? []
    expect([x, y]).toEqual([0, 0])
    expect(w).toBeCloseTo(53.33, 1)
    expect(h).toBeCloseTo(40)
  })

  it('does not redo a request it already holds', async () => {
    const context = fakeContext()
    withCanvas(context)
    stubImage('load')
    const same = request()
    await duotoneOf(same)
    await duotoneOf({ ...same })
    expect(context.puts).toBe(1)
  })

  it('rejects when the picture cannot be read, and tries again next time', async () => {
    withCanvas(fakeContext())
    stubImage('error')
    const same = request()
    await expect(duotoneOf(same)).rejects.toThrow('the picture could not be read')
    stubImage('load')
    await expect(duotoneOf(same)).resolves.toBe('data:image/png;base64,DUO')
  })

  it('rejects when there is no canvas to draw on', async () => {
    withCanvas(null)
    stubImage('load')
    await expect(duotoneOf(request())).rejects.toThrow('no 2d canvas')
  })

  it('rejects with a plain error when the canvas throws something that is not one', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw 'tainted'
    })
    stubImage('load')
    await expect(duotoneOf(request())).rejects.toThrow('duotone failed')
  })

  it('forgets the oldest picture once it holds more than a dozen', async () => {
    const context = fakeContext()
    withCanvas(context)
    stubImage('load')
    const first = request()
    await duotoneOf(first)
    for (let i = 0; i < 12; i++) await duotoneOf(request())
    const before = context.puts
    await duotoneOf(first)
    expect(context.puts).toBe(before + 1)
  })
})

describe('the colour a CSS colour resolves to', () => {
  it('reads an opaque colour back from the canvas pixel', () => {
    withCanvas(fakeContext([12, 34, 56, 255]))
    expect(rgbOfCss('rebeccapurple')).toEqual([12, 34, 56])
  })

  it('refuses a colour that is not opaque', () => {
    withCanvas(fakeContext([12, 34, 56, 128]))
    expect(rgbOfCss('rgba(0 0 0 / 50%)')).toBeNull()
  })

  it('answers null with no canvas', () => {
    withCanvas(null)
    expect(rgbOfCss('red')).toBeNull()
  })

  it('answers null when the canvas throws', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(rgbOfCss('red')).toBeNull()
  })
})

describe('the hash of a cache key', () => {
  it('tells two pictures apart even when only their middle differs', () => {
    expect(hashOf('data:aaaa-one-zzzz')).not.toBe(hashOf('data:aaaa-two-zzzz'))
    expect(hashOf('same')).toBe(hashOf('same'))
  })
})
