import { afterEach, describe, expect, it, vi } from 'vitest'
import { canShareText, shareText } from './shareMessage'

const setShare = (share: ((data: ShareData) => Promise<void>) | undefined) => {
  Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true })
}
afterEach(() => {
  Reflect.deleteProperty(navigator, 'share')
})

describe('shareText', () => {
  it('knows whether the browser has a share sheet', () => {
    expect(canShareText()).toBe(false)
    setShare(vi.fn(async () => undefined))
    expect(canShareText()).toBe(true)
  })

  it('hands the message as text alone', async () => {
    const share = vi.fn(async () => undefined)
    setShare(share)

    expect(await shareText('Merci ! https://x.test/g/abc')).toBe('shared')
    expect(share).toHaveBeenCalledWith({ text: 'Merci ! https://x.test/g/abc' })
  })

  it('treats a closed share sheet as nothing', async () => {
    setShare(vi.fn(async () => Promise.reject(new DOMException('closed', 'AbortError'))))

    expect(await shareText('x')).toBe('dismissed')
  })

  it('reports any other failure', async () => {
    setShare(vi.fn(async () => Promise.reject(new DOMException('no', 'NotAllowedError'))))

    expect(await shareText('x')).toBe('failed')
  })
})
