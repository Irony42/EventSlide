import type { PhotoProcessingGate } from '../../application/ports/photoProcessingGate'

export interface FifoPhotoProcessingGateOptions {
  /** How many pieces of work may run at once: a whole number, at least 1. */
  readonly limit: number
}

/**
 * The process-wide {@link PhotoProcessingGate}: a first-in first-out counting semaphore.
 *
 * Pure and in memory, no I/O and no timers, so it behaves the same under a test as under load.
 *
 * **A permit is handed over, never released and re-taken.** When a piece of work ends and
 * somebody is waiting, the permit goes straight to the head of the queue and the count of
 * running work does not move; a caller arriving in that same instant sees a full gate and queues
 * behind. That is what makes the order strict (no caller overtakes one that arrived before it)
 * and what makes the count exact: it can only rise in `acquire`, when it is below the limit and
 * nobody is queued, and fall when nobody is waiting.
 */
export const createFifoPhotoProcessingGate = ({
  limit,
}: FifoPhotoProcessingGateOptions): PhotoProcessingGate => {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError(`a photo processing gate needs a whole limit of at least 1, got ${limit}`)
  }

  let running = 0
  const queue: Array<() => void> = []

  const acquire = (): Promise<void> => {
    if (running < limit) {
      running += 1
      return Promise.resolve()
    }
    return new Promise<void>((resolve) => {
      queue.push(resolve)
    })
  }

  const release = (): void => {
    const next = queue.shift()
    if (next === undefined) {
      running -= 1
      return
    }
    next()
  }

  return {
    run: async <T>(work: () => Promise<T>): Promise<T> => {
      await acquire()
      try {
        return await work()
      } finally {
        release()
      }
    },
    waiting: () => queue.length,
    inUse: () => running,
  }
}
