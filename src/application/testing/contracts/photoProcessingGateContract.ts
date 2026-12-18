import { describe, expect, it } from 'vitest'
import type { PhotoProcessingGate } from '../../ports/photoProcessingGate'

/**
 * The shared `PhotoProcessingGate` contract, run against the in-memory fake a use case test
 * drives and the process-wide adapter the container builds.
 *
 * What has to be the same: **never more than `limit` pieces of work running, strictly in the order
 * they asked, and a permit that comes back whichever way the work ends**. A fake that let one
 * more through, or served a late arrival first, would make every ring-2 test of the upload a lie.
 */

interface Held {
  readonly id: number
  started: boolean
  finished: boolean
  readonly finish: (how: 'resolve' | 'reject') => void
  readonly outcome: Promise<'resolved' | 'rejected'>
}

/** Lets every continuation that is already due run, without a timer: a macrotask comes after all microtasks. */
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

/** A small seeded generator (mulberry32): the interleavings are random but a failure is reproducible. */
const seeded = (seed: number): (() => number) => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A gate plus a way to submit work that stays open until the test says how it ends. */
const harness = (gate: PhotoProcessingGate) => {
  const startedOrder: number[] = []
  const submitted: Held[] = []
  let running = 0
  let peak = 0

  const submit = (): Held => {
    const id = submitted.length
    let finish: Held['finish'] = () => undefined
    const gateOpen = new Promise<'resolve' | 'reject'>((resolve) => {
      finish = resolve
    })
    const held: Held = {
      id,
      started: false,
      finished: false,
      finish: (how) => finish(how),
      outcome: gate
        .run(async () => {
          held.started = true
          startedOrder.push(id)
          running += 1
          peak = Math.max(peak, running)
          const how = await gateOpen
          running -= 1
          held.finished = true
          if (how === 'reject') throw new Error(`job ${id} failed`)
          return id
        })
        .then(
          () => 'resolved' as const,
          () => 'rejected' as const,
        ),
    }
    submitted.push(held)
    return held
  }

  return {
    submit,
    submitted,
    startedOrder,
    running: () => running,
    peak: () => peak,
  }
}

export const photoProcessingGateContract = (
  name: string,
  makeGate: (limit: number) => PhotoProcessingGate,
): void => {
  describe(`PhotoProcessingGate contract: ${name}`, () => {
    describe('what it refuses at construction', () => {
      it.each([0, -1, 1.5, Number.NaN])('refuses a limit of %s', (limit) => {
        expect(() => makeGate(limit)).toThrow(RangeError)
      })

      it('accepts a limit of 1', () => {
        expect(() => makeGate(1)).not.toThrow()
      })
    })

    it('says how many permits are held, never more than the limit, and none once the work ends', async () => {
      const gate = makeGate(2)
      const h = harness(gate)

      expect(gate.inUse()).toBe(0)
      const [a, b, c] = [h.submit(), h.submit(), h.submit()] as [Held, Held, Held]
      await settle()
      expect(gate.inUse()).toBe(2)
      a.finish('resolve')
      await settle()
      expect(gate.inUse()).toBe(2)
      b.finish('resolve')
      c.finish('reject')
      await settle()
      expect(gate.inUse()).toBe(0)
    })

    it('gives the caller what the work returned', async () => {
      const gate = makeGate(2)

      await expect(gate.run(async () => 'rendered')).resolves.toBe('rendered')
    })

    it('gives the caller what the work threw, as it was', async () => {
      const gate = makeGate(2)
      const failure = new Error('sharp gave up')

      await expect(
        gate.run(async () => {
          throw failure
        }),
      ).rejects.toBe(failure)
    })

    it('starts work at once when a permit is free, and again when earlier work has finished', async () => {
      const gate = makeGate(2)
      const h = harness(gate)

      const first = h.submit()
      await settle()
      expect(first.started).toBe(true)

      first.finish('resolve')
      await settle()
      const later = h.submit()
      await settle()

      expect(later.started).toBe(true)
      expect(gate.waiting()).toBe(0)
    })

    it('makes the work after the limit wait until one running piece ends', async () => {
      const gate = makeGate(2)
      const h = harness(gate)

      const [a, b, c] = [h.submit(), h.submit(), h.submit()] as [Held, Held, Held]
      await settle()

      expect([a.started, b.started, c.started]).toEqual([true, true, false])
      expect(gate.waiting()).toBe(1)

      b.finish('resolve')
      await settle()

      expect(c.started).toBe(true)
      expect(gate.waiting()).toBe(0)
      expect(h.running()).toBe(2)
      a.finish('resolve')
      c.finish('resolve')
      await settle()
    })

    it('serves a limit of one one piece at a time', async () => {
      const gate = makeGate(1)
      const h = harness(gate)

      const [a, b] = [h.submit(), h.submit()] as [Held, Held]
      await settle()

      expect([a.started, b.started]).toEqual([true, false])
      a.finish('resolve')
      await settle()
      expect(b.started).toBe(true)
      b.finish('resolve')
      await settle()
    })

    it.each(['reject', 'resolve'] as const)(
      'gives the permit back when the work ends by %s, so the next in line runs',
      async (how) => {
        const gate = makeGate(1)
        const h = harness(gate)

        const [a, b] = [h.submit(), h.submit()] as [Held, Held]
        await settle()
        a.finish(how)
        await settle()

        expect(await a.outcome).toBe(how === 'reject' ? 'rejected' : 'resolved')
        expect(b.started).toBe(true)
        b.finish('resolve')
        await settle()
      },
    )

    it('gives the permit back when the work throws before it returns a promise', async () => {
      const gate = makeGate(1)
      const h = harness(gate)

      const refused = gate.run((): Promise<never> => {
        throw new Error('threw at once')
      })
      const rejection = expect(refused).rejects.toThrow('threw at once')
      const next = h.submit()
      await settle()

      await rejection
      expect(next.started).toBe(true)
      next.finish('resolve')
      await settle()
    })

    it('does not leak a permit across a hundred failures', async () => {
      const gate = makeGate(2)

      for (let i = 0; i < 100; i += 1) {
        await gate
          .run(async () => {
            throw new Error('nope')
          })
          .catch(() => undefined)
      }
      const h = harness(gate)
      const [a, b] = [h.submit(), h.submit()] as [Held, Held]
      await settle()

      expect([a.started, b.started]).toEqual([true, true])
      a.finish('resolve')
      b.finish('resolve')
      await settle()
    })

    it('queues a newcomer behind the work that is already waiting, even as a permit comes free', async () => {
      const gate = makeGate(1)
      const h = harness(gate)

      const [a, b] = [h.submit(), h.submit()] as [Held, Held]
      await settle()
      a.finish('resolve')
      // No wait: `c` arrives while `b` has not started yet.
      const c = h.submit()
      await settle()

      expect([b.started, c.started]).toEqual([true, false])
      b.finish('resolve')
      await settle()
      expect(c.started).toBe(true)
      c.finish('resolve')
      await settle()
    })

    describe.each([1, 2, 3, 5])('over random interleavings with a limit of %i', (limit) => {
      it.each([1, 2, 3, 4, 5, 6, 7, 8])(
        'never runs more than the limit, serves in arrival order and ends with an empty gate (seed %i)',
        async (seed) => {
          const random = seeded(seed * 7919 + limit)
          const gate = makeGate(limit)
          const h = harness(gate)

          for (let step = 0; step < 200; step += 1) {
            const live = h.submitted.filter((job) => job.started && !job.finished)
            const pick = random()
            if (pick < 0.5 || live.length === 0) {
              h.submit()
            } else {
              live[Math.floor(random() * live.length)]?.finish(
                random() < 0.3 ? 'reject' : 'resolve',
              )
            }
            await settle()
            expect(h.running()).toBeLessThanOrEqual(limit)
            // Work is never left waiting while there is a free permit.
            expect(h.running() === limit || gate.waiting() === 0).toBe(true)
          }

          // Drain: finish whatever runs until nothing is left.
          for (;;) {
            const live = h.submitted.filter((job) => job.started && !job.finished)
            if (live.length === 0) break
            live[0]?.finish(random() < 0.3 ? 'reject' : 'resolve')
            await settle()
          }
          await Promise.all(h.submitted.map((job) => job.outcome))

          expect(h.peak()).toBeLessThanOrEqual(limit)
          expect(h.startedOrder).toEqual(h.submitted.map((job) => job.id))
          expect(gate.waiting()).toBe(0)
          expect(h.running()).toBe(0)
        },
      )
    })
  })
}
