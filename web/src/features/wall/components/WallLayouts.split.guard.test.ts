import { describe, expect, it } from 'vitest'
import source from './WallLayouts.module.css?raw'

/** The split's panes (front audit, B): the caption stays attached to its photograph. */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')

const body = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')

describe('the split layout', () => {
  it('centres each photograph and its caption as one piece, instead of floating the photo mid-pane', () => {
    expect(body('.pane')).toMatch(/grid-template-rows:\s*auto auto/)
    expect(body('.pane')).toMatch(/align-content:\s*center/)
  })

  it('caps a photograph by the pane’s own height, so a portrait never pushes its caption off', () => {
    expect(body('.split')).toMatch(/container-type:\s*size/)
    expect(body('.paneImage')).toMatch(/max-block-size:\s*calc\(100cqb/)
  })
})
