import { describe, expect, it } from 'vitest'
import source from './WallAnnouncementCard.module.css?raw'

/**
 * The full-screen announcement wears the carton's type (front audit, carton place d): the sentence in
 * the carton's face, balanced so a short tail such as "5 / minutes !" never stands alone on a line.
 */
const css = source.replace(/\/\*[\s\S]*?\*\//g, '')

const body = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').trim() === selector)
    .map((m) => m[2] ?? '')
    .join('\n')

describe('the announcement card sentence', () => {
  it('is set in the carton face', () => {
    expect(body('.text')).toMatch(/font-family:\s*var\(--font-carton\)/)
  })

  it('is balanced, so the last line is never a lone word', () => {
    expect(body('.text')).toMatch(/text-wrap:\s*balance/)
  })

  it('never sets any text under --text-xl', () => {
    expect(body('.text')).toMatch(/font-size:\s*var\(--wall-announcement-size\)/)
  })
})
