import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { duotonePending, whenDuotoneReady } from './duotoneReady'

const photo = (state: string): HTMLElement => {
  const element = document.createElement('div')
  element.dataset['duotone'] = state
  document.body.appendChild(element)
  return element
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('whenDuotoneReady', () => {
  it('sees a pending photograph, and not a ready or a fallback one', () => {
    photo('ready')
    photo('fallback')
    expect(duotonePending()).toBe(false)
    photo('pending')
    expect(duotonePending()).toBe(true)
  })

  it('resolves once the photograph is ready', async () => {
    const element = photo('pending')
    setTimeout(() => (element.dataset['duotone'] = 'ready'), 80)
    const started = Date.now()
    const readyAt = whenDuotoneReady(document, 2_000).then(() => Date.now())
    await vi.advanceTimersByTimeAsync(2_000)
    expect((await readyAt) - started).toBeGreaterThanOrEqual(80)
    expect((await readyAt) - started).toBeLessThan(2_000)
    expect(duotonePending()).toBe(false)
  })

  it('gives up after its timeout', async () => {
    photo('pending')
    const started = Date.now()
    const readyAt = whenDuotoneReady(document, 120).then(() => Date.now())
    await vi.advanceTimersByTimeAsync(1_000)
    expect((await readyAt) - started).toBeGreaterThanOrEqual(120)
    expect((await readyAt) - started).toBeLessThan(1_000)
    expect(duotonePending()).toBe(true)
  })
})
