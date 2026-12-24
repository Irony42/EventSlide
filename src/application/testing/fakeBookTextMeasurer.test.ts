import { describe, expect, it } from 'vitest'
import { FakeBookTextMeasurer } from './fakeBookTextMeasurer'

const request = (text: string) => ({
  style: 'classique' as const,
  role: 'body' as const,
  text,
  width: 100,
  height: 24,
  size: 10,
  floor: 5,
})

describe('FakeBookTextMeasurer', () => {
  it('says ok, smaller or overflow, and remembers what it was asked', () => {
    const measurer = new FakeBookTextMeasurer()
    expect(measurer.measure(request('Bonjour'))).toEqual({
      fit: 'ok',
      size: 10,
      height: 12,
      lineHeight: 12,
    })
    expect(measurer.measure(request('x'.repeat(60)))).toEqual({
      fit: 'smaller',
      size: 5,
      height: 12,
      lineHeight: 6,
    })
    expect(measurer.measure(request('x'.repeat(400)))).toEqual({
      fit: 'overflow',
      size: 5,
      height: 60,
      lineHeight: 6,
    })
    expect(measurer.requests).toHaveLength(3)
  })
})
