import { describe, expect, it } from 'vitest'
import source from './WallMissions.module.css?raw'

/** The missions panel (front audit, B): no browser indent on the list, no cut-off prompt. */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')

const body = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')

describe('the missions panel', () => {
  it('has no default list indent, so the icons sit on the panel’s own margin', () => {
    expect(body('.list')).toMatch(/padding:\s*0/)
    expect(body('.list')).toMatch(/margin:\s*0/)
  })

  it('lets a sixty-character prompt wrap on three lines before it truncates', () => {
    expect(body('.prompt')).toMatch(/-webkit-line-clamp:\s*3/)
  })
})
