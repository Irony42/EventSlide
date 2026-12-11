/**
 * Veillée: a string of fairy lights, bokeh and gold dust behind the photographs; the arrival is a
 * light chase along the string and a gold star burst. Opts in to hiding the static garland: the
 * animated string is the only one on the wall.
 */
import { between, pickOf } from '../particles'
import { at, frame, glint, lightChase, lightString, rise, sparkBurst } from '../effects'
import { BULB_COLOURS, GOLD_SPARKS, bokeh, bulb, disc, ring, star4 } from '../sprites'
import type { AmbianceFx } from './types'

const LIGHTS = 30

export const veilleeFx = {
  ambient: { lights: LIGHTS, bokeh: 10, dust: 16 },
  // Draws with the shared lights (`--fx-gold`, `--fx-white`...) of tokens.css only.
  palette: [],
  burst: 70,
  hidesStaticGarland: true,
  createAmbient: ({ layer, stage, moving, rnd, pool, adopt }) => {
    const { unit, height } = stage
    const lights = pool('lights')
    const bokehs = pool('bokeh')
    const dust = pool('dust')
    const svgNs = 'http://www.w3.org/2000/svg'
    const wire = document.createElementNS(svgNs, 'svg')
    wire.setAttribute('viewBox', '0 0 1280 120')
    wire.setAttribute('preserveAspectRatio', 'none')
    wire.style.position = 'absolute'
    wire.style.left = '0'
    wire.style.top = '0'
    wire.style.width = '100%'
    wire.style.height = `${(120 * unit).toFixed(0)}px`
    wire.style.pointerEvents = 'none'
    for (let s = 0; s < 5; s += 1) {
      const path = document.createElementNS(svgNs, 'path')
      const x0 = s * 256
      path.setAttribute('d', `M${x0} 34 Q${x0 + 128} 86 ${x0 + 256} 34`)
      path.setAttribute('fill', 'none')
      path.setAttribute('stroke-width', '2.2')
      path.setAttribute('stroke-linecap', 'round')
      path.style.stroke = 'var(--fx-wire)'
      wire.appendChild(path)
    }
    layer.appendChild(wire)
    adopt(wire)
    const every = Math.max(1, Math.ceil(LIGHTS / Math.max(1, lights.cap)))
    lightString(stage).forEach((point, i) => {
      if (i % every !== 0) return
      const node = bulb(13 * unit, BULB_COLOURS[(i * 2) % BULB_COLOURS.length] ?? 'var(--fx-gold)')
      if (moving) {
        lights.add(
          node,
          [
            frame(at(point.x, point.y + 8 * unit, 0.9), 0.55),
            frame(at(point.x, point.y + 8 * unit, 1.25), 1),
            frame(at(point.x, point.y + 8 * unit, 0.9), 0.55),
          ],
          { duration: 5000, delay: -i * 240, iterations: Infinity, easing: 'ease-in-out' },
        )
      } else {
        node.style.transform = at(point.x, point.y + 8 * unit)
        node.style.opacity = '0.85'
        lights.place(node)
      }
    })
    const hues = ['var(--fx-gold)', 'var(--fx-amber)', 'var(--fx-ember)', 'var(--fx-gold)'] as const
    for (let i = 0; i < bokehs.cap; i += 1) {
      const size = between(rnd, 70, 210) * unit
      const node = bokeh(size, pickOf(rnd, hues))
      const x = between(rnd, 0.03, 0.97) * stage.width
      const opacity = between(rnd, 0.22, 0.5)
      if (moving)
        rise(
          bokehs,
          stage,
          node,
          x,
          size,
          between(rnd, 30000, 56000),
          opacity,
          between(rnd, -60, 60) * unit,
        )
      else {
        node.style.transform = at(x, between(rnd, 0.1, 0.9) * height)
        node.style.opacity = opacity.toFixed(2)
        bokehs.place(node)
      }
    }
    if (moving) {
      for (let i = 0; i < dust.cap; i += 1) {
        const size = between(rnd, 5, 10) * unit
        rise(
          dust,
          stage,
          disc(size, 'var(--fx-gold)'),
          between(rnd, 0.02, 0.98) * stage.width,
          size,
          between(rnd, 14000, 26000),
          0.9,
          between(rnd, -80, 80) * unit,
        )
      }
    }
  },
  fire: ({ front, stage, level, centre, spot }) => {
    let drawn = level === 'full' ? lightChase(front, stage) : 0
    if (
      front.add(
        ring(300 * stage.unit, 'var(--fx-gold)'),
        [frame(at(centre.x, centre.y, 0.15), 0.9), frame(at(centre.x, centre.y, 2.9), 0)],
        { duration: 1500, easing: 'cubic-bezier(.2,.7,.3,1)' },
      ) !== null
    )
      drawn += 1
    if (
      front.add(
        star4(130 * stage.unit, 'var(--fx-gold)'),
        [
          frame(at(centre.x, centre.y, 0, -140), 0),
          frame(at(centre.x, centre.y, 1.35, 12), 1, 0.16),
          frame(at(centre.x, centre.y, 1, 0), 1, 0.5),
          frame(at(centre.x, centre.y, 0.5, 40), 0),
        ],
        { duration: 3000, easing: 'ease-in-out' },
      ) !== null
    )
      drawn += 1
    drawn += sparkBurst(front, stage, centre.x, centre.y, 30, { colours: GOLD_SPARKS })
    for (let i = 0; i < 6; i += 1) {
      const { x, y } = spot()
      drawn += glint(front, stage, x, y, 200 + i * 150)
    }
    return drawn
  },
} as const satisfies AmbianceFx
