/** Champagne: slow bubbles and gold glints; the arrival is a rush of bubbles, a sheen and glints. */
import { between, jitterMs } from '../particles'
import { at, bubbleRush, glint, rise, sheenSweep } from '../effects'
import { bubble } from '../sprites'
import type { AmbianceFx } from './types'

export const champagneFx = {
  ambient: { bubbles: 24, glints: 10 },
  // Draws with the shared lights (`--fx-gold`, `--fx-white`...) of tokens.css only.
  palette: [],
  burst: 32,
  createAmbient: ({ stage, moving, rnd, pool, scheduler }) => {
    const { unit, height } = stage
    const bubbles = pool('bubbles')
    const glints = pool('glints')
    for (let i = 0; i < bubbles.cap; i += 1) {
      const size = between(rnd, 8, 30) * unit
      const node = bubble(size)
      const x = rnd() * stage.width
      if (moving) {
        rise(
          bubbles,
          stage,
          node,
          x,
          size,
          between(rnd, 16000, 30000),
          0.9,
          between(rnd, 8, 24) * unit,
        )
      } else {
        node.style.transform = at(x, rnd() * height)
        node.style.opacity = '0.55'
        bubbles.place(node)
      }
    }
    if (moving) {
      scheduler.every(
        () => jitterMs(1500, 3000, rnd),
        () => {
          glint(
            glints,
            stage,
            between(rnd, 0.1, 0.9) * stage.width,
            between(rnd, 0.1, 0.8) * height,
          )
        },
      )
    }
  },
  fire: ({ front, stage, level, area, spot }) =>
    bubbleRush(front, stage, 22, area.x0 - 0.1, area.x1 + 0.1) +
    (level === 'full' ? sheenSweep(front, stage, 'var(--fx-ivory)', 200) : 0) +
    Array.from({ length: 6 }, (_unused, i) => {
      const { x, y } = spot()
      return glint(front, stage, x, y, 400 + i * 220)
    }).reduce((a, b) => a + b, 0),
} as const satisfies AmbianceFx
