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

  // UX pass 07/12, H18: grey on dark was unreadable from the back of the room.
  it.each(['.title', '.howTo', '.row'])(
    'reads %s in the primary ink, never a dimmer one',
    (selector) => {
      expect(body(selector)).toMatch(/color:\s*var\(--text-primary\)/)
    },
  )

  it('sets the prompts in the wall’s caption size, bold', () => {
    expect(body('.row')).toMatch(/font-size:\s*var\(--text-lg\)/)
    expect(body('.row')).toMatch(/font-weight:\s*600/)
    expect(body('.howTo')).toMatch(/font-size:\s*var\(--text-lg\)/)
    expect(body('.howTo')).toMatch(/font-weight:\s*600/)
  })
})
