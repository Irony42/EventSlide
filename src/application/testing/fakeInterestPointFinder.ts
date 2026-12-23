import type { AutoFocal } from '../../domain/photos/autoFocal'
import type { InterestPointFinder } from '../ports/interestPointFinder'

export interface FakeInterestPointFinder extends InterestPointFinder {
  /** The bytes it was asked about, in order. */
  readonly seen: Uint8Array[]
}

/** Answers `answer` for every picture, or what `answer` says for its bytes. */
export const createFakeInterestPointFinder = (
  answer: AutoFocal | null | ((bytes: Uint8Array) => AutoFocal | null) = { x: 0.25, y: 0.3 },
): FakeInterestPointFinder => {
  const seen: Uint8Array[] = []
  return {
    seen,
    async find(bytes) {
      seen.push(bytes)
      return typeof answer === 'function' ? answer(bytes) : answer
    },
  }
}
