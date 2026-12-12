import { expect, it } from 'vitest'
import source from './base.css?raw'
import tokens from './tokens.css?raw'

/**
 * The ambiances' edge strips belong to the page (carton audit, 03/12/2026): a `position: fixed` strip
 * stayed on the glass while the page scrolled under it, and the Noces double rule, the Cabaret
 * scallops and the footer bands cut through headings and links on a phone. They are absolute, at the
 * top and the foot of a `body` that is their containing block and at least a screen high.
 */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  selector: (m[1] ?? '').trim(),
  body: m[2] ?? '',
}))

it('paints the edge strips in the flow of the page, not on the glass', () => {
  const strips = rules.filter(({ body }) => body.includes('--z-wall-caption'))
  expect(strips.length).toBeGreaterThan(0)
  for (const { body } of strips) {
    expect(body).toMatch(/position:\s*absolute/)
    expect(body).not.toMatch(/position:\s*fixed/)
  }
})

it('makes the body the strips’ containing block, in every ambiance that has them', () => {
  const holder = rules.find(
    ({ selector, body }) =>
      /^:is\(/.test(selector) && !selector.includes('::') && /position:\s*relative/.test(body),
  )
  expect(holder).toBeDefined()
  for (const name of [
    'guinguette',
    'riviera',
    'champs',
    'bivouac',
    'cabaret',
    'noces',
    'veillee',
    'flocons',
    'minuit',
    'champagne',
    'billetdoux',
    'sortilege',
  ])
    expect(holder?.selector).toContain(`data-event-ambiance='${name}'`)
})

it('gives the Billet doux and Sortilège ambiances their top and bottom ornaments', () => {
  for (const name of ['billetdoux', 'sortilege']) {
    const start = tokens.indexOf(`[data-event-ambiance='${name}'],`)
    expect(start).toBeGreaterThan(-1)
    const end = tokens.indexOf('\n}', start)
    const block = tokens.slice(start, end)
    expect(block).toMatch(/--decor-top:\s*url\(/)
    expect(block).toMatch(/--decor-bottom:\s*url\(/)
  }
})

it('ends a Champs phone page on the meadow, not on the linen, while its decor draws the wheat', () => {
  // Art review 12/12: the linen strip sat under the phone's two rows of wheat as a cream band.
  const hidden = rules.find(
    ({ selector, body }) =>
      selector.includes("data-event-ambiance='champs'") &&
      selector.includes(
        "[data-fx-surface='phone'][data-fx-layer='ambient'][data-fx-ambiance='champs']",
      ) &&
      selector.endsWith('::after') &&
      /content:\s*none/.test(body),
  )
  expect(hidden).toBeDefined()
  // With no decor mounted the linen is still the page's foot.
  const linen = rules.find(
    ({ selector, body }) =>
      selector.includes("data-event-ambiance='champs'") &&
      !selector.includes('data-fx-surface') &&
      selector.endsWith('::after') &&
      body.includes('--decor-weave'),
  )
  expect(linen).toBeDefined()
})
