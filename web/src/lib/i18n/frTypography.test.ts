import frSource from './fr.ts?raw'
import { describe, expect, it } from 'vitest'

/**
 * French puts a no-break space (U+00A0) before `: ; ! ?` and inside « ». The rule holds for the whole of `fr.ts`,
 * not only for one feature (see `guestInviteSpacing.test.ts`): an editor draws both spaces alike, so only a test
 * keeps them apart. The file is read as text and every string literal is judged, functions and templates included,
 * because a function-valued sentence cannot be rendered here without its arguments. Comments and the code inside
 * `${ }` are not copy and are skipped.
 */

const BACKSLASH = String.fromCharCode(92)

/** The text parts of every string literal of a TypeScript source, escapes left as written. */
const literalsOf = (source: string): string[] => {
  const found: string[] = []
  let i = 0

  const readString = (quote: string): void => {
    i += 1
    let text = ''
    while (i < source.length) {
      const c = source[i]
      if (c === BACKSLASH) {
        text += c + source[i + 1]
        i += 2
      } else if (c === quote) {
        found.push(text)
        i += 1
        return
      } else if (quote === '`' && c === '$' && source[i + 1] === '{') {
        found.push(text)
        text = ''
        i += 2
        readExpression()
      } else {
        text += c
        i += 1
      }
    }
    throw new Error('unterminated string literal')
  }

  const readExpression = (): void => {
    let depth = 1
    while (i < source.length && depth > 0) {
      const c = source[i]
      if (c === "'" || c === '"' || c === '`') readString(c)
      else {
        if (c === '{') depth += 1
        if (c === '}') depth -= 1
        i += 1
      }
    }
  }

  while (i < source.length) {
    const c = source[i]
    const next = source[i + 1]
    if (c === '/' && next === '/') {
      const end = source.indexOf('\n', i)
      i = end < 0 ? source.length : end
    } else if (c === '/' && next === '*') {
      i = source.indexOf('*/', i + 2) + 2
    } else if (c === "'" || c === '"' || c === '`') readString(c)
    else i += 1
  }
  return found
}

const NO_BREAK = ' '
const literals = literalsOf(frSource)
  // The file writes a few no-break spaces as an escape sequence: they are the right character.
  .map((text) => text.replaceAll(`${BACKSLASH}u00a0`, NO_BREAK))
  .filter((text) => /[:;!?«»]/.test(text))

describe('the French typography of fr.ts', () => {
  it('has sentences to judge', () => {
    expect(literals.length).toBeGreaterThan(300)
  })

  it('has no ordinary space before : ; ! ?', () => {
    // `?layout=` is the query of an address the reader types, not a question mark: it keeps its plain space.
    expect(literals.filter((text) => / (?:[:;!]|\?(?![a-z]+=))/.test(text))).toEqual([])
  })

  it('leaves the query of an address alone', () => {
    expect(literals.filter((text) => text.includes('?layout=')).length).toBeGreaterThan(0)
    expect(literals.filter((text) => /\xa0\?[a-z]+=/.test(text))).toEqual([])
  })

  it('has no ordinary space inside « »', () => {
    expect(literals.filter((text) => /« | »/.test(text))).toEqual([])
  })

  it('does use the no-break space where the sign follows a word', () => {
    const joined = literals.join('\n')

    for (const sign of [':', ';', '!', '?']) expect(joined).toContain(`${NO_BREAK}${sign}`)
    expect(joined).toContain(`«${NO_BREAK}`)
    expect(joined).toContain(`${NO_BREAK}»`)
  })
})
