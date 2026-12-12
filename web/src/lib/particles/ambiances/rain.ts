import { between, pickOf } from '../particles'
import { at, frame } from '../effects'
import { confettiPiece } from '../sprites'
import type { BurstContext } from './types'

/**
 * Paper confetti raining over the photograph that arrived, from its top edge to its foot: the arrival's
 * own shower. The shared `confetti` of `effects.ts` rains over the whole layer, which on a wall is every
 * other tile, the garland and the join card (art review 12/12).
 */
export const rainOver = (
  { front, stage, area }: BurstContext,
  count: number,
  colours: readonly string[],
  spreadMs: number,
): number => {
  const { rnd, unit, width, height } = stage
  const [x0, x1] = [area.x0 * width, area.x1 * width]
  const [top, foot] = [area.y0 * height, area.y1 * height]
  let added = 0
  for (let i = 0; i < count; i += 1) {
    const x = between(rnd, x0 + 0.05 * (x1 - x0), x1 - 0.05 * (x1 - x0))
    const dx = between(rnd, -0.06, 0.06) * (x1 - x0)
    const turn = between(rnd, 360, 900)
    if (
      front.add(
        confettiPiece(between(rnd, 6, 13) * unit, pickOf(rnd, colours)),
        [
          frame(at(x, top, 1, 0), 0),
          frame(at(x + dx * 0.1, top + (foot - top) * 0.06, 1, turn * 0.1), 1, 0.06),
          frame(at(x + dx * 0.8, top + (foot - top) * 0.8, 1, turn * 0.8), 1, 0.8),
          frame(at(x + dx, foot, 1, turn), 0),
        ],
        { duration: between(rnd, 3000, 4800), delay: between(rnd, 0, spreadMs), easing: 'linear' },
      ) !== null
    )
      added += 1
  }
  return added
}
