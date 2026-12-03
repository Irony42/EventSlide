import { expect, it } from 'vitest'
import source from './AuthPage.module.css?raw'

/**
 * The heading that takes programmatic focus (`focusTitle`: /signup, /signup/sent, /password/forgot) is
 * not a control: the global `:focus-visible` ring must not draw a box on it at load (carton audit,
 * 03/12/2026). /login never focused its heading and never showed one.
 */
it('draws no focus ring on the heading it focuses by itself', () => {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const rule = /\.title:focus-visible\s*\{([^{}]*)\}/.exec(css)?.[1] ?? ''

  expect(rule).toMatch(/box-shadow:\s*none/)
})
