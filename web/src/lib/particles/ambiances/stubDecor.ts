/**
 * The placeholder every not-yet-built ambiance draws, so the registry is complete and every guard
 * runs on it from day one. A builder deletes the import of this file when the real scene lands:
 * nothing else uses it.
 */
import { between } from '../particles'
import { sparkBurst } from '../effects'
import { disc } from '../sprites'
import type { AmbientContext, BurstContext } from './types'

/** `count` twinkling lights scattered over the layer (placed, still, when the level does not move). */
export const twinkleField = (
  { stage, moving, rnd, pool }: AmbientContext,
  family: string,
  count: number,
  colour: string,
): void => {
  const target = pool(family)
  for (let i = 0; i < Math.min(count, target.cap); i += 1) {
    const node = disc(between(rnd, 4, 9) * stage.unit, colour)
    node.style.left = `${(rnd() * 100).toFixed(1)}%`
    node.style.top = `${(rnd() * 80).toFixed(1)}%`
    if (moving) {
      const dur = between(rnd, 3000, 7000)
      target.add(node, [{ opacity: 0.2 }, { opacity: 0.9 }, { opacity: 0.2 }], {
        duration: dur,
        delay: -rnd() * dur,
        iterations: Infinity,
        easing: 'ease-in-out',
      })
    } else {
      node.style.opacity = '0.6'
      target.place(node)
    }
  }
}

/** A small burst of sparks at the middle of the photo area. */
export const sparkSalvo = (
  { front, stage, centre }: BurstContext,
  count: number,
  colours: readonly string[],
): number => sparkBurst(front, stage, centre.x, centre.y, count, { colours })
