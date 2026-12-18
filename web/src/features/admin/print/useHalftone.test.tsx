import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useHalftone } from './useHalftone'

let loads = 0
let unreadable = false

beforeEach(() => {
  loads = 0
  unreadable = false
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 40
      naturalHeight = 20
      onload: (() => void) | null = null
      set src(_: string) {
        loads++
        queueMicrotask(() => this.onload?.())
      }
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    drawImage: () => {
      if (unreadable) throw new Error('tainted')
    },
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).fill(128),
    }),
  })) as never)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useHalftone', () => {
  it('is null with no picture, then holds the discs and the natural size', async () => {
    expect(renderHook(() => useHalftone(null, 1, 50, 50)).result.current).toBeNull()
    const { result } = renderHook(() => useHalftone('data:image/png;base64,AAA1', 1, 50, 50))
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(result.current?.natural).toEqual({ width: 40, height: 20 })
    expect(result.current?.discs.length).toBeGreaterThan(0)
  })

  it('does not decode a picture it already read', async () => {
    const url = 'data:image/png;base64,AAA2'
    const first = renderHook(() => useHalftone(url, 1, 50, 50))
    await waitFor(() => expect(first.result.current).not.toBeNull())
    const before = loads
    const second = renderHook(() => useHalftone(url, 1, 50, 50))
    expect(second.result.current).not.toBeNull()
    expect(loads).toBe(before)
  })

  it('leaves the frame empty, not the page broken, for a picture the canvas cannot read', async () => {
    unreadable = true
    const { result } = renderHook(() => useHalftone('data:image/png;base64,AAA3', 1, 50, 50))
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(result.current?.discs).toEqual([])
  })
})

describe('useHalftone, edge cases', () => {
  it('leaves the frame empty when the canvas has no 2d context', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => null) as never)
    const { result } = renderHook(() => useHalftone('data:image/png;base64,AAA4', 1, 50, 50))
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(result.current?.discs).toEqual([])
  })

  it('ignores a picture that finished loading after the card was gone', async () => {
    const url = 'data:image/png;base64,AAA5'
    const { unmount } = renderHook(() => useHalftone(url, 1, 50, 50))
    unmount()
    await Promise.resolve()
    const again = renderHook(() => useHalftone(url, 1, 50, 50))
    expect(again.result.current).toBeNull()
    await waitFor(() => expect(again.result.current).not.toBeNull())
  })

  it('forgets the oldest picture once it holds twelve', async () => {
    for (let i = 0; i < 14; i++) {
      const { result } = renderHook(() => useHalftone(`data:image/png;base64,EVICT${i}`, 1, 50, 50))
      await waitFor(() => expect(result.current).not.toBeNull())
    }
    const before = loads
    const oldest = renderHook(() => useHalftone('data:image/png;base64,EVICT0', 1, 50, 50))
    expect(oldest.result.current).toBeNull()
    await waitFor(() => expect(oldest.result.current).not.toBeNull())
    expect(loads).toBe(before + 1)
  })
})
