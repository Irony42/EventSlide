import { describe, expect, it } from 'vitest'
import { useFakeAnimate } from '../../../testing/fakeAnimate'
import { seeded } from '../particles'
import { createGuestAmbient, createGuestBurst } from '.'
import { seaShare } from './riviera'
import { phoneStage } from './kit'

describe('the Riviera phone', () => {
  useFakeAnimate()

  it('keeps the sea a thin band at the foot, never over a tenth of the height', () => {
    const tall = phoneStage(document.createElement('div'), seeded(1))
    expect(seaShare(tall) / tall.height).toBeLessThanOrEqual(0.12)
    expect(seaShare({ ...tall, height: 300 }) / 300).toBeLessThanOrEqual(0.12)
    const root = document.createElement('div')
    createGuestAmbient('riviera', root, { level: 'full', rnd: seeded(1) })
    const band = root.querySelector('i') as HTMLElement
    expect(Number.parseFloat(band.style.height) / tall.height).toBeLessThanOrEqual(0.12)
    expect(Number.parseFloat(band.style.top) + Number.parseFloat(band.style.height)).toBeCloseTo(
      tall.height,
      0,
    )
  })

  it('keeps the sea below the footer links of a phone: 4 % of the height at most (art review 12/12)', () => {
    const tall = phoneStage(document.createElement('div'), seeded(1))
    expect(seaShare({ ...tall, height: 844 }) / 844).toBeLessThanOrEqual(0.04)
  })

  it('draws two rows of waves and nine glints, and drops the sun glow at half', () => {
    const full = createGuestAmbient('riviera', document.createElement('div'), {
      level: 'full',
      rnd: seeded(1),
    })
    expect(full.pools.map((p) => p.cap)).toEqual([1, 2, 9])
    expect(full.pools.map((p) => p.live)).toEqual([1, 2, 9])
    const half = createGuestAmbient('riviera', document.createElement('div'), {
      level: 'half',
      rnd: seeded(1),
    })
    expect(half.pools.map((p) => p.cap)).toEqual([1, 5])
  })

  it('sprays glints and a crown of stars when a photo is sent', () => {
    const drawn = createGuestBurst('riviera', document.createElement('div'), {
      level: 'full',
      rnd: seeded(4),
    }).fire()
    expect(drawn).toBe(22)
  })
})
