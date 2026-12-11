import { describe, expect, it } from 'vitest'
import { bat, beam, card, ember, heart, leaf, pennant, petal, seed, waveGlint } from './sprites'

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

  it('anchors a beam at its apex, so it sweeps about the top', () => {
    const node = beam(160, 600, COLOUR)
    expect(node.style.transformOrigin).toBe('50% 0px')
    expect(node.style.marginTop).toMatch(/^0/)
  })
})
