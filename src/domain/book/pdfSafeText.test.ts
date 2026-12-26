import { describe, expect, it } from 'vitest'
import { dropsLetters, pdfSafeParagraphs, pdfSafeText } from './pdfSafeText'

describe('pdfSafeText', () => {
  it('keeps accented Latin, Cyrillic and Greek as written', () => {
    expect(pdfSafeText('Zoë, Łukasz, Çağla — Дмитрий, Ελένη', 80)).toBe(
      'Zoë, Łukasz, Çağla — Дмитрий, Ελένη',
    )
  })
  it('omits emoji, including keycaps and flags, without leaving a box or a double space', () => {
    expect(pdfSafeText('Super 🎉 soirée 👨‍👩‍👧 !', 80)).toBe('Super soirée !')
    expect(pdfSafeText('1️⃣ 🇫🇷 ok', 80)).toBe('1 ok')
  })
  it('omits control characters and glyphs outside the font', () => {
    expect(pdfSafeText('a\u0007b‮c', 80)).toBe('abc')
    expect(pdfSafeText('日本語 Anna', 80)).toBe('Anna')
    expect(pdfSafeText('שלום', 80)).toBe('')
  })
  it('is empty when nothing drawable remains', () => {
    expect(pdfSafeText('🎉🎉', 80)).toBe('')
    expect(pdfSafeText('', 80)).toBe('')
  })
  it('cuts to the length of the cell by characters, not code units', () => {
    expect(pdfSafeText('abcdef', 3)).toBe('abc')
    expect(pdfSafeText('ab  cd', 3)).toBe('ab')
    expect(pdfSafeText('𝐀𝐁𝐂', 2)).toBe('')
  })
})

describe('pdfSafeParagraphs: the texts that keep their line breaks', () => {
  it('keeps each line break and one blank line, whatever the client sends as a new line', () => {
    expect(pdfSafeParagraphs('À nos parents\r\n\r\nMerci !\rLou & Sam\u2028Fin', 200)).toBe(
      'À nos parents\n\nMerci !\nLou & Sam\nFin',
    )
    expect(pdfSafeParagraphs('a\n\n\n\nb', 80)).toBe('a\n\nb')
  })
  it('treats each line as a single-line text: emoji and missing glyphs left out, edges trimmed', () => {
    expect(pdfSafeParagraphs('\n  Bravo 🎉  \n日本語\n  à tous  \n', 200)).toBe('Bravo\n\nà tous')
    expect(pdfSafeParagraphs('🎉\n🎉', 80)).toBe('')
  })
  it('is what pdfSafeText gives for a text of one line', () => {
    for (const raw of ['  Merci  à tous 🎉 ', 'é  b', 'abcdef']) {
      expect(pdfSafeParagraphs(raw, 5)).toBe(pdfSafeText(raw, 5))
    }
  })
})

describe('dropsLetters: whether the printed text loses letters of the written one', () => {
  it('is true for the writing systems the fonts lack, and for letters drawn as symbols', () => {
    for (const raw of ['王秀英', 'Léa מזל טוב', 'مبروك', 'Zoë ひ', '𝓛é𝓪']) {
      expect(dropsLetters(raw), raw).toBe(true)
    }
  })

  it('is false for what is printed, and for an emoji or a mark that is no letter', () => {
    for (const raw of ['Zoë Ђорђе Ελένη 2026 !', 'Bravo 🎉', 'ℹ️ Infos', '« Oui » → ok', '。']) {
      expect(dropsLetters(raw), raw).toBe(false)
    }
  })
})
