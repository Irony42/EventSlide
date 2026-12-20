import { describe, expect, it } from 'vitest'
import { buildSrgbProfile, srgbToLinear } from './srgbProfile'

const tagsOf = (profile: Buffer): Map<string, { offset: number; size: number }> => {
  const count = profile.readUInt32BE(128)
  const tags = new Map<string, { offset: number; size: number }>()
  for (let i = 0; i < count; i += 1) {
    const at = 132 + 12 * i
    tags.set(profile.toString('latin1', at, at + 4), {
      offset: profile.readUInt32BE(at + 4),
      size: profile.readUInt32BE(at + 8),
    })
  }
  return tags
}

describe('buildSrgbProfile', () => {
  const profile = buildSrgbProfile()

  it('is an RGB display profile whose header says so and whose size is its length', () => {
    expect(profile.toString('latin1', 36, 40)).toBe('acsp')
    expect(profile.toString('latin1', 16, 20)).toBe('RGB ')
    expect(profile.toString('latin1', 20, 24)).toBe('XYZ ')
    expect(profile.toString('latin1', 12, 16)).toBe('mntr')
    expect(profile.readUInt32BE(0)).toBe(profile.length)
  })

  it('has the tags a matrix profile needs, each inside the file, on a 4-byte boundary', () => {
    const tags = tagsOf(profile)
    for (const sig of ['desc', 'cprt', 'wtpt', 'rXYZ', 'gXYZ', 'bXYZ', 'rTRC', 'gTRC', 'bTRC']) {
      const tag = tags.get(sig)
      expect(tag, sig).toBeDefined()
      expect((tag?.offset ?? 1) % 4).toBe(0)
      expect((tag?.offset ?? 0) + (tag?.size ?? 0)).toBeLessThanOrEqual(profile.length)
    }
  })

  it('writes the sRGB red colorant and a curve that runs from 0 to 1 through the sRGB mid value', () => {
    const tags = tagsOf(profile)
    const red = tags.get('rXYZ')?.offset as number
    expect(profile.readInt32BE(red + 8) / 65536).toBeCloseTo(0.436, 3)
    const curve = tags.get('rTRC')?.offset as number
    const n = profile.readUInt32BE(curve + 8)
    const at = (i: number): number => profile.readUInt16BE(curve + 12 + 2 * i) / 65535
    expect(at(0)).toBe(0)
    expect(at(n - 1)).toBe(1)
    expect(at(511)).toBeCloseTo(srgbToLinear(511 / (n - 1)), 4)
    expect(at(511)).toBeLessThan(0.25)
  })

  it('is the same bytes every time', () => {
    expect(buildSrgbProfile().equals(profile)).toBe(true)
  })
})

describe('buildSrgbProfile layout', () => {
  const profile = buildSrgbProfile()

  it('shares one curve between the three channels and keeps the tags from overlapping', () => {
    const tags = tagsOf(profile)
    const r = tags.get('rTRC')
    expect(tags.get('gTRC')).toEqual(r)
    expect(tags.get('bTRC')).toEqual(r)
    const spans = [...new Map([...tags].map(([, t]) => [t.offset, t])).values()].sort(
      (a, b) => a.offset - b.offset,
    )
    spans.slice(1).forEach((t, i) => {
      expect(t.offset).toBeGreaterThanOrEqual((spans[i] as { offset: number; size: number }).offset + (spans[i] as { size: number }).size)
    })
  })

  it('writes the D50 white, the green and blue colorants, and a desc tag whose text count matches', () => {
    const tags = tagsOf(profile)
    expect(profile.readInt32BE(68) / 65536).toBeCloseTo(0.9642, 4)
    expect(profile.readInt32BE(76) / 65536).toBeCloseTo(0.8249, 4)
    expect(profile.readInt32BE((tags.get('gXYZ')?.offset as number) + 12) / 65536).toBeCloseTo(0.7169, 3)
    expect(profile.readInt32BE((tags.get('bXYZ')?.offset as number) + 16) / 65536).toBeCloseTo(0.7142, 3)
    const desc = tags.get('desc')?.offset as number
    const count = profile.readUInt32BE(desc + 8)
    expect(profile.toString('latin1', desc + 12, desc + 12 + count - 1)).toContain('sRGB')
    expect(profile[desc + 12 + count - 1]).toBe(0)
    expect(tags.get('desc')?.size).toBe(12 + count + 78)
  })
})
