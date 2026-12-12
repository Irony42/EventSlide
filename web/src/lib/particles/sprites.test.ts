import { describe, expect, it } from 'vitest'
import {
  BOKEH_RIM_STEP,
  DISC_CORE_WHITE,
  DISC_SOLID_AT,
  bat,
  beam,
  bokeh,
  card,
  disc,
  ember,
  heart,
  leaf,
  pennant,
  petal,
  seed,
  waveGlint,
} from './sprites'

const COLOUR = 'var(--fx-gold)'

describe('the shared sprites of the « wahou » ambiances', () => {
  const sprites: [string, HTMLElement][] = [
    ['petal', petal(20, COLOUR)],
    ['heart', heart(20, COLOUR)],
    ['bat', bat(40, COLOUR)],
    ['ember', ember(12, COLOUR)],
    ['seed', seed(14, COLOUR)],
    ['leaf', leaf(30, COLOUR)],
    ['beam', beam(160, 600, COLOUR)],
    ['waveGlint', waveGlint(60, COLOUR)],
    ['card', card(40, COLOUR)],
    ['pennant', pennant(24, COLOUR)],
  ]

  it.each(sprites)(
    '%s is one absolutely placed, invisible-until-animated element',
    (_name, node) => {
      expect(node.tagName).toBe('I')
      expect(node.children).toHaveLength(0)
      expect(node.style.position).toBe('absolute')
      expect(node.style.opacity).toBe('0')
      expect(node.style.pointerEvents).toBe('none')
    },
  )

  it.each(sprites)('%s paints only through a token, never a raw colour', (_name, node) => {
    const painted = `${node.style.background} ${node.style.border} ${node.style.boxShadow}`
    expect(painted).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('feathers a bokeh towards its edge instead of drawing a bright rim line', () => {
    const mixes = [...bokeh(200, COLOUR).style.background.matchAll(/(\d+)%, transparent\)/g)].map(
      ([, share]) => Number(share),
    )
    expect(mixes.length).toBeGreaterThanOrEqual(3)
    mixes.slice(1).forEach((share, i) => {
      expect(share - mixes[i]!).toBeLessThanOrEqual(BOKEH_RIM_STEP)
    })
  })

  it('paints a spark disc solid in its own colour from the middle out: no white heart a pale ground swallows', () => {
    const background = disc(24, COLOUR).style.background
    // The gradient's stops, split on the commas outside any parenthesis.
    const inner = background.slice(background.indexOf('(') + 1, background.lastIndexOf(')'))
    const stops: string[] = []
    let depth = 0
    let from = 0
    ;[...inner].forEach((c, i) => {
      if (c === '(') depth += 1
      else if (c === ')') depth -= 1
      else if (c === ',' && depth === 0) {
        stops.push(inner.slice(from, i).trim())
        from = i + 1
      }
    })
    stops.push(inner.slice(from).trim())
    stops.shift()
    // The core is the colour, at most lightly warmed: never the white that read as a hollow ring on the Noces blush.
    const core = new RegExp(
      String.raw`^color-mix\(in oklch, var\(--fx-gold\) (\d+)%, var\(--fx-white\)\) 0 `,
    )
    const share = Number(core.exec(stops[0]!)?.[1])
    expect(share).toBeGreaterThanOrEqual(100 - DISC_CORE_WHITE)
    expect(stops.some((stop) => stop.startsWith('var(--fx-white)'))).toBe(false)
    // Full colour early: the ring of colour and the core are one.
    const solid = Number(new RegExp(String.raw`^var\(--fx-gold\) (\d+)%`).exec(stops[1]!)?.[1])
    expect(solid).toBeLessThanOrEqual(DISC_SOLID_AT)
    expect(DISC_SOLID_AT).toBeLessThanOrEqual(30)
    expect(DISC_CORE_WHITE).toBeLessThanOrEqual(15)
  })

  it('anchors a beam at its apex, so it sweeps about the top', () => {
    const node = beam(160, 600, COLOUR)
    expect(node.style.transformOrigin).toBe('50% 0px')
    expect(node.style.marginTop).toMatch(/^0/)
  })
})
