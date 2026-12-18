import { describe, expect, it } from 'vitest'
import {
  SHORT_MESSAGE_MAX,
  circleCandidates,
  circledWordOf,
  wordIndexIn,
  defaultCircledWord,
  graphemeCount,
  readableLink,
  shortMessageOf,
} from './cardTexts'

describe('shortMessageOf', () => {
  it('has nothing to print for no word, or a blank one', () => {
    expect(shortMessageOf(null)).toBeNull()
    expect(shortMessageOf('  \n ')).toBeNull()
  })

  it('returns a word that fits as it is, line breaks folded to spaces', () => {
    expect(shortMessageOf('Apéro à 19 h,\ndîner à 20 h 30.')).toBe('Apéro à 19 h, dîner à 20 h 30.')
  })

  it('keeps a word of exactly 140 characters whole', () => {
    const word = 'x'.repeat(SHORT_MESSAGE_MAX)

    expect(shortMessageOf(word)).toBe(word)
  })

  it('cuts a longer one at a whole word, with an ellipsis, inside 140', () => {
    const word = Array.from({ length: 60 }, (_, i) => `mot${i}`).join(' ')

    const short = shortMessageOf(word)

    expect(short).not.toBeNull()
    expect([...(short ?? '')].length).toBeLessThanOrEqual(SHORT_MESSAGE_MAX)
    expect(short?.endsWith('…')).toBe(true)
    // Whole words only: what precedes the ellipsis is the beginning of the host's word, ending on a word.
    const kept = (short ?? '').slice(0, -1)
    expect(word.startsWith(kept)).toBe(true)
    expect(word.charAt(kept.length)).toBe(' ')
  })

  it('drops the comma or the dash that would end up before the ellipsis', () => {
    const word = `${'a'.repeat(130)}, ${'b'.repeat(30)}`

    expect(shortMessageOf(word)).toBe(`${'a'.repeat(130)}…`)
  })

  it('cuts a single word longer than the card at the limit, rather than print nothing', () => {
    const short = shortMessageOf('x'.repeat(300))

    expect([...(short ?? '')].length).toBe(SHORT_MESSAGE_MAX)
    expect(short?.endsWith('…')).toBe(true)
  })

  it('counts characters as a reader sees them: an emoji is one, and is never cut in two', () => {
    const word = '🎉'.repeat(200)

    const short = shortMessageOf(word)

    expect([...(short ?? '')]).toHaveLength(SHORT_MESSAGE_MAX)
    expect(short).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/)
  })

  it('counts a grapheme as one: a family emoji and a letter with a combining accent are never cut', () => {
    const family = '👨‍👩‍👧‍👦'
    const accented = 'é'
    expect(graphemeCount(family)).toBe(1)
    expect(graphemeCount(accented)).toBe(1)

    const short = shortMessageOf(family.repeat(200))

    expect(graphemeCount(short ?? '')).toBe(SHORT_MESSAGE_MAX)
    expect(short?.slice(0, -1)).toBe(family.repeat(SHORT_MESSAGE_MAX - 1))
    expect(shortMessageOf(accented.repeat(200))?.slice(0, -1)).toBe(
      accented.repeat(SHORT_MESSAGE_MAX - 1),
    )
  })

  it('cuts a text with no usable space at a grapheme, not at an early space', () => {
    const word = `Venez ${'x'.repeat(300)}`

    const short = shortMessageOf(word)

    expect(graphemeCount(short ?? '')).toBe(SHORT_MESSAGE_MAX)
    expect(short?.startsWith('Venez xxxx')).toBe(true)
  })

  it('takes the limit it is given', () => {
    expect(shortMessageOf('un deux trois quatre cinq six', 14)).toBe('un deux trois…')
  })
})

describe('readableLink', () => {
  it('is the host and the path, with no scheme', () => {
    expect(readableLink('https://app.eventslide.fr/i/7QX0M4TZ2KD9WB3H')).toBe(
      'app.eventslide.fr/i/7QX0M4TZ2KD9WB3H',
    )
  })

  it('keeps a port, and drops a trailing slash', () => {
    expect(readableLink('http://localhost:4300/i/ABC/')).toBe('localhost:4300/i/ABC')
  })

  it('returns what is not a URL as it came', () => {
    expect(readableLink('pas un lien')).toBe('pas un lien')
  })
})

describe('the word circled on a Seyès card', () => {
  it('offers the words of three letters or more, each once, punctuation off', () => {
    expect(circleCandidates('Apportez un plat, on fournit les verres. Un plat !')).toEqual([
      'Apportez',
      'plat',
      'fournit',
      'les',
      'verres',
    ])
    expect(circleCandidates(null)).toEqual([])
  })

  it('circles by default the last word of four letters or more of the first sentence', () => {
    expect(defaultCircledWord('Apportez un plat, on fournit les verres.')).toBe('verres')
    expect(defaultCircledWord('Venez avec un dessert. Et un sourire.')).toBe('dessert')
    expect(defaultCircledWord('Oui !')).toBeNull()
    expect(defaultCircledWord(null)).toBeNull()
  })

  it('keeps the host’s word if the printed word still holds it, else falls back to the default', () => {
    const word = 'Apportez un plat, on fournit les verres.'
    expect(circledWordOf(word, 'plat')).toBe('plat')
    expect(circledWordOf(word, 'PLAT')).toBe('PLAT')
    expect(circledWordOf(word, 'gâteau')).toBe('verres')
    expect(circledWordOf(word, undefined)).toBe('verres')
    expect(circledWordOf('Oui !', 'plat')).toBeNull()
    expect(circledWordOf(null, 'plat')).toBeNull()
  })

  it('finds the circled word as a whole word, never inside another one', () => {
    expect(wordIndexIn('un plateau, un plat', 'plat')).toBe(15)
    expect(wordIndexIn('Désormais, des fleurs', 'des')).toBe(11)
    expect(wordIndexIn('Demonstration', 'mon')).toBe(-1)
    expect(wordIndexIn('mon plat', 'MON')).toBe(0)
    expect(wordIndexIn('(plat)', 'plat')).toBe(1)
    expect(wordIndexIn('c++ en fête', 'c++')).toBe(0)
    expect(wordIndexIn('plat', '')).toBe(-1)
    // A word that only occurs inside another is not held by the printed word: fall back.
    expect(circledWordOf('Désormais, apportez un dessert.', 'des')).toBe('dessert')
  })
})
