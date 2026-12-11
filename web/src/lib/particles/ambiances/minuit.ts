/**
 * Minuit: twinkling stars, a shooting star now and then and a dim back firework every 8 to 14 s;
 * the arrival is a ~3 s salvo (and a gold wash at full).
 */
import { between, jitterMs } from '../particles'
import { edgeFlash, firework, frame } from '../effects'
import { GOLD_SPARKS, NEW_YEAR_SPARKS, disc, star4, streak } from '../sprites'
import type { AmbianceFx } from './types'

export const minuitFx = {
  ambient: { stars: 56, sky: 46 },
  // Draws with the shared lights (`--fx-gold`, `--fx-white`...) of tokens.css only.
  palette: [],
  burst: 111,
  createAmbient: ({ stage, moving, rnd, pool, scheduler }) => {
    const { unit, height } = stage
    const stars = pool('stars')
    const sky = pool('sky')
    for (let i = 0; i < stars.cap; i += 1) {
      const cross = i % 9 === 0
      const size = (cross ? between(rnd, 9, 14) : between(rnd, 3, 7)) * unit
      const node = cross ? star4(size, 'var(--fx-ivory)') : disc(size, 'var(--fx-white)')
      node.style.left = `${(rnd() * 100).toFixed(1)}%`
      node.style.top = `${(rnd() * 78).toFixed(1)}%`
      if (moving) {
        const dur = between(rnd, 2600, 6000)
        stars.add(node, [{ opacity: 0.12 }, { opacity: 0.95 }, { opacity: 0.12 }], {
          duration: dur,
          delay: -rnd() * dur,
          iterations: Infinity,
          easing: 'ease-in-out',
        })
      } else {
        node.style.opacity = '0.6'
        stars.place(node)
      }
    }
    if (moving) {
      scheduler.every(
        () => jitterMs(7000, 13000, rnd),
        () => {
          const x = between(rnd, 0.35, 0.8) * stage.width
          const y = between(rnd, 0.04, 0.24) * height
          const node = streak(150 * unit, 2 * unit, 'var(--fx-ivory)')
          node.style.transform = 'rotate(24deg)'
          sky.add(
            node,
            [
              frame(`translate3d(${x}px, ${y}px, 0) rotate(24deg)`, 0),
              frame(
                `translate3d(${x - 40 * unit}px, ${y + 18 * unit}px, 0) rotate(24deg)`,
                1,
                0.12,
              ),
              frame(`translate3d(${x - 330 * unit}px, ${y + 150 * unit}px, 0) rotate(24deg)`, 0),
            ],
            { duration: 1500, easing: 'ease-in' },
          )
        },
      )
      scheduler.every(
        () => jitterMs(8000, 14000, rnd),
        () => {
          firework(sky, stage, {
            x: between(rnd, 0.1, 0.9) * stage.width,
            y: between(rnd, 0.1, 0.45) * height,
            back: true,
            colours: GOLD_SPARKS,
          })
        },
      )
    }
  },
  fire: ({ front, stage, level, spot }) => {
    // The glows (full-layer wash, sheen band, light halos) are the paint-heavy sprites: the `still` rung drops them.
    let drawn = level === 'full' ? edgeFlash(front, 'var(--fx-gold)') : 0
    ;[0, 450, 900, 1500, 2200].forEach((delayMs) => {
      const { x, y } = spot()
      drawn +=
        firework(front, stage, { x, y, delayMs, durationMs: 2600, colours: NEW_YEAR_SPARKS }) > 0
          ? 1
          : 0
    })
    return drawn
  },
} as const satisfies AmbianceFx
