import { describe, expect, it } from 'vitest'
import type { DomainError } from '../shared/errors'
import type { Result } from '../shared/result'
import {
  applyPracticalInfo,
  PRACTICAL_MAX,
  practicalInfoEquals,
  restorePracticalInfo,
  type PracticalInfoItem,
} from './practicalInfo'

const codeOf = (result: Result<unknown, DomainError>): string | null =>
  result.ok ? null : result.error.code

const dress = { kind: 'dress', text: 'Chic, pas de blanc' }
const gifts = { kind: 'gifts', text: 'Une cagnotte', url: 'https://www.leetchi.com/c/lea' }

describe('applyPracticalInfo', () => {
  it('keeps the blocks in the order sent, cleaned, with no title but for `other`', () => {
    const result = applyPracticalInfo([
      gifts,
      { kind: 'other', title: '  Photos  ', text: 'Le mur ouvre à 20 h' },
      { ...dress, text: '  Chic,\r\n\r\n\r\npas de blanc  ' },
    ])
    expect(result).toEqual({
      ok: true,
      value: [
        { kind: 'gifts', title: null, text: 'Une cagnotte', url: 'https://www.leetchi.com/c/lea' },
        { kind: 'other', title: 'Photos', text: 'Le mur ouvre à 20 h', url: null },
        { kind: 'dress', title: null, text: 'Chic,\npas de blanc', url: null },
      ],
    })
  })

  it('takes a blank title on a kind the page names as no title', () => {
    const result = applyPracticalInfo([{ ...dress, title: '  ' }])
    expect(result.ok && result.value[0]?.title).toBeNull()
  })

  it('takes an empty or null link as no link', () => {
    const result = applyPracticalInfo([
      { ...dress, url: '  ' },
      { kind: 'stay', text: 'Hôtel du port', url: null },
    ])
    expect(result.ok && result.value.map((item) => item.url)).toEqual([null, null])
  })

  it('accepts six blocks and refuses a seventh', () => {
    const six = [
      { kind: 'dress', text: 'a' },
      { kind: 'stay', text: 'b' },
      { kind: 'travel', text: 'c' },
      { kind: 'kids', text: 'd' },
      { kind: 'gifts', text: 'e' },
      { kind: 'other', title: 'f', text: 'f' },
    ]
    expect(applyPracticalInfo(six).ok).toBe(true)
    expect(codeOf(applyPracticalInfo([...six, { kind: 'other', title: 'g', text: 'g' }]))).toBe(
      'guestInvite.practicalInfoInvalid',
    )
  })

  it('refuses a kind twice, but not two `other` blocks', () => {
    expect(codeOf(applyPracticalInfo([dress, dress]))).toBe('guestInvite.practicalInfoInvalid')
    const others = [
      { kind: 'other', title: 'A', text: 'a' },
      { kind: 'other', title: 'B', text: 'b' },
    ]
    expect(applyPracticalInfo(others).ok).toBe(true)
  })

  it.each([
    ['not a list', { kind: 'dress' }],
    ['a block that is not an object', ['dress']],
    ['an unknown kind', [{ kind: 'music', text: 'a' }]],
    ['an unknown key', [{ ...dress, colour: 'red' }]],
    ['a title on a kind the page names', [{ ...dress, title: 'Tenue' }]],
    ['a link that is not text', [{ ...dress, url: 42 }]],
  ])('refuses %s', (_, raw) => {
    expect(codeOf(applyPracticalInfo(raw))).toBe('guestInvite.practicalInfoInvalid')
  })

  it('refuses an `other` block with no title, or one past 40 characters', () => {
    expect(codeOf(applyPracticalInfo([{ kind: 'other', text: 'a' }]))).toBe(
      'guestInvite.practicalTitleInvalid',
    )
    expect(applyPracticalInfo([{ kind: 'other', title: 'é'.repeat(40), text: 'a' }]).ok).toBe(true)
    expect(codeOf(applyPracticalInfo([{ kind: 'other', title: 'é'.repeat(41), text: 'a' }]))).toBe(
      'guestInvite.practicalTitleInvalid',
    )
  })

  it('refuses an empty text, one past 300 characters, and a fifth line', () => {
    expect(codeOf(applyPracticalInfo([{ ...dress, text: '   ' }]))).toBe(
      'guestInvite.practicalTextInvalid',
    )
    expect(codeOf(applyPracticalInfo([{ kind: 'dress' }]))).toBe('guestInvite.practicalTextInvalid')
    expect(applyPracticalInfo([{ ...dress, text: 'é'.repeat(300) }]).ok).toBe(true)
    expect(codeOf(applyPracticalInfo([{ ...dress, text: 'é'.repeat(301) }]))).toBe(
      'guestInvite.practicalTextInvalid',
    )
    expect(applyPracticalInfo([{ ...dress, text: 'a\nb\nc\nd' }]).ok).toBe(true)
    expect(codeOf(applyPracticalInfo([{ ...dress, text: 'a\nb\nc\nd\ne' }]))).toBe(
      'guestInvite.practicalTextInvalid',
    )
  })

  it.each([
    'http://www.leetchi.com/c/lea',
    'javascript:alert(1)',
    'https://user@www.leetchi.com/',
    'https://10.0.0.1/',
    `https://www.leetchi.com/${'a'.repeat(300)}`,
  ])('refuses the link %s', (url) => {
    expect(codeOf(applyPracticalInfo([{ ...gifts, url }]))).toBe('guestInvite.practicalUrlInvalid')
  })
})

describe('restorePracticalInfo', () => {
  it('is empty for what is not a list', () => {
    expect(restorePracticalInfo(null)).toEqual([])
    expect(restorePracticalInfo({ kind: 'dress' })).toEqual([])
  })

  it('drops what a rule refuses, keeps the first of a kind seen twice, and six at most', () => {
    const restored = restorePracticalInfo([
      { kind: 'dress', text: 'first' },
      { kind: 'dress', text: 'second' },
      { kind: 'music', text: 'x' },
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((title) => ({ kind: 'other', title, text: title })),
    ])
    expect(restored).toHaveLength(PRACTICAL_MAX)
    expect(restored[0]).toEqual({ kind: 'dress', title: null, text: 'first', url: null })
    expect(restored.slice(1).map((item) => item.title)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})

describe('restorePracticalInfo and a link that no longer holds', () => {
  it('drops the link alone and keeps the block and its text', () => {
    expect(
      restorePracticalInfo([
        { kind: 'gifts', text: 'Une cagnotte', url: 'http://plain.example.com' },
      ]),
    ).toEqual([{ kind: 'gifts', title: null, text: 'Une cagnotte', url: null }])
  })
})

describe('practicalInfoEquals', () => {
  const item: PracticalInfoItem = { kind: 'dress', title: null, text: 'a', url: null }

  it('is true for the same blocks in the same order', () => {
    expect(practicalInfoEquals([item], [{ ...item }])).toBe(true)
    expect(practicalInfoEquals([], [])).toBe(true)
  })

  it.each([
    ['a different length', [item, item]],
    ['a different kind', [{ ...item, kind: 'stay' as const }]],
    ['a different title', [{ ...item, title: 'x' }]],
    ['a different text', [{ ...item, text: 'b' }]],
    ['a different link', [{ ...item, url: 'https://a.fr' }]],
  ])('is false for %s', (_, other) => {
    expect(practicalInfoEquals([item], other)).toBe(false)
  })
})
