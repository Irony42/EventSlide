/** Flocons: snow in three depths; the arrival is a gust of flakes with a whoosh. */
import { at, frame, gust } from '../effects'
import { between } from '../particles'
import { flake } from '../sprites'
import type { AmbianceFx } from './types'

export const floconsFx = {
  ambient: { snow: 36 },
  // Draws with the shared lights (`--fx-gold`, `--fx-white`...) of tokens.css only.
  palette: [],
  burst: 40,
  createAmbient: ({ stage, moving, rnd, pool }) => {
    const { unit, height } = stage
    const snow = pool('snow')
    const depths = [
      { share: 0.45, size: [3, 5], dur: [22000, 34000], opacity: 0.7, sway: 20 },
      { share: 0.33, size: [6, 10], dur: [12000, 18000], opacity: 0.85, sway: 34 },
      { share: 0.22, size: [14, 22], dur: [7000, 11000], opacity: 0.95, sway: 50 },
    ] as const
    depths.forEach((depth, index) => {
      const count = Math.ceil(snow.cap * depth.share)
      for (let i = 0; i < count && snow.room > 0; i += 1) {
        const size = between(rnd, depth.size[0], depth.size[1]) * unit
        const node = flake(size)
        const x = rnd() * stage.width
        if (moving) {
          const dur = between(rnd, depth.dur[0], depth.dur[1])
          const sway = depth.sway * unit
          snow.add(
            node,
            [
              frame(at(x, -size), depth.opacity),
              frame(at(x + sway, height * 0.25), depth.opacity, 0.25),
              frame(at(x - sway, height * 0.5), depth.opacity, 0.5),
              frame(at(x + sway, height * 0.75), depth.opacity, 0.75),
              frame(at(x, height + size), depth.opacity),
            ],
            { duration: dur, delay: -rnd() * dur, iterations: Infinity, easing: 'linear' },
          )
        } else if (index < 2) {
          node.style.transform = at(x, rnd() * height)
          node.style.opacity = depth.opacity.toFixed(2)
          snow.place(node)
        }
      }
    })
  },
  fire: ({ front, stage, level }) => gust(front, stage, 36, level === 'full'),
} as const satisfies AmbianceFx
