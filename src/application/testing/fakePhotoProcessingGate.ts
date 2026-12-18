import type { PhotoProcessingGate } from '../ports/photoProcessingGate'

/**
 * A {@link PhotoProcessingGate} a test drives in memory: the same first-in first-out counting
 * semaphore as the real one (`src/infrastructure/media/fifoPhotoProcessingGate.ts`, held to the
 * same promises by `photoProcessingGateContract`), plus what a test needs to look at.
 *
 * With no limit it never makes anybody wait: that is the **explicit pass-through** a test that is
 * not about the gate hands to `uploadPhotos` (see {@link aPassThroughGate}). The dep is required
 * on purpose, so a caller cannot reach the image processor without naming the gate it goes through.
 *
 * - `peak` is the most work that ever ran at once, so "never more than N" is a number to assert.
 * - `running` is what runs now.
 */
export class FakePhotoProcessingGate implements PhotoProcessingGate {
  peak = 0

  private active = 0
  private readonly queue: Array<() => void> = []

  constructor(private readonly limit: number = Number.POSITIVE_INFINITY) {
    if (limit !== Number.POSITIVE_INFINITY && (!Number.isInteger(limit) || limit < 1)) {
      throw new RangeError(
        `a photo processing gate needs a whole limit of at least 1, got ${limit}`,
      )
    }
  }

  get running(): number {
    return this.active
  }

  waiting(): number {
    return this.queue.length
  }

  inUse(): number {
    return this.active
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    await this.acquire()
    try {
      return await work()
    } finally {
      this.release()
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.limit) {
      this.take()
      return Promise.resolve()
    }
    return new Promise<void>((resolve) => {
      this.queue.push(() => {
        this.take()
        resolve()
      })
    })
  }

  private take(): void {
    this.active += 1
    this.peak = Math.max(this.peak, this.active)
  }

  private release(): void {
    this.active -= 1
    this.queue.shift()?.()
  }
}

/** The gate of a test that is not about the gate: nobody ever waits. */
export const aPassThroughGate = (): FakePhotoProcessingGate => new FakePhotoProcessingGate()
