import { describe, expect, it } from 'vitest'
import { photoProcessingGateContract } from './contracts/photoProcessingGateContract'
import { FakePhotoProcessingGate, aPassThroughGate } from './fakePhotoProcessingGate'

photoProcessingGateContract('fake', (limit) => new FakePhotoProcessingGate(limit))

describe('FakePhotoProcessingGate', () => {
  it('lets everything through at once when it has no limit, and says how many ran together', async () => {
    const gate = aPassThroughGate()
    const open: Array<() => void> = []
    const jobs = [1, 2, 3, 4, 5].map(() =>
      gate.run(() => new Promise<void>((resolve) => open.push(resolve))),
    )
    await new Promise((resolve) => setImmediate(resolve))

    expect(gate.running).toBe(5)
    expect(gate.waiting()).toBe(0)
    open.forEach((resolve) => resolve())
    await Promise.all(jobs)
    expect(gate.peak).toBe(5)
    expect(gate.running).toBe(0)
  })
})
