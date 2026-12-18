import { describe, expect, it } from 'vitest'
import {
  LIGHT_THEME_LUMINANCE,
  LONG_TITLE,
  NIGHT_MEAN,
  RISO_TOKENS,
  discOf,
  doubledTitleOffsetMm,
  doubledTitleSize,
  mixHex,
  multiplyHex,
  risoInks,
  toneLevel,
} from './bookRiso'
import { oklchToHex } from './bookColours'
import { accentPalette } from '../events/eventTheme'
import { RISO_TEXTS } from './bookRisoTexts'
import { EVENT_LANGUAGES } from '../events/eventLanguage'

describe('multiplyHex and mixHex', () => {
  it('multiplies channel by channel, as a press prints one ink over another', () => {
    expect(multiplyHex('#ffffff', '#2f4bb8')).toBe('#2f4bb8')
    expect(multiplyHex('#000000', '#f2548b')).toBe('#000000')
    expect(multiplyHex('#2f4bb8', '#f2548b')).toBe('#2d1964')
  })

  it('mixes a share of one colour into another', () => {
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000')
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
})

describe('risoInks', () => {
  const pink = RISO_TOKENS.pink

  it('keeps a dark theme overprinted: the shadow is the theme colour itself', () => {
    const inks = risoInks(pink)
    expect(inks.light).toBe(false)
    expect(inks.shadow).toBe(pink)
    expect(inks.blue).toBe('#2f4bb8')
    expect(inks.overlap).toBe(multiplyHex('#2f4bb8', pink))
    expect(inks.accentOnPaper).toBe(multiplyHex(pink, RISO_TOKENS.paper))
  })

  it('takes a light theme (yellow, amber) off the overprint and darkens the shadow of its titles', () => {
    for (const accent of ['#ffd62e', '#f5b800']) {
      const inks = risoInks(accent)
      expect(inks.light).toBe(true)
      expect(inks.shadow).toBe(mixHex(accent, '#000000', 0.5))
      expect(inks.shadow).not.toBe(accent)
    }
  })

  it('decides from the luminance, for every theme hue the app offers', () => {
    const lights: number[] = []
    for (let hue = 0; hue < 360; hue += 5) {
      const accent = oklchToHex(accentPalette(hue).accent)
      const inks = risoInks(accent)
      if (inks.light) lights.push(hue)
      expect(inks.light).toBe(inks.shadow !== accent)
    }
    // the greens and cyans of the palette (its accents are no lighter than 0.43), not the whole wheel
    expect(lights.length).toBeGreaterThan(0)
    expect(lights.length).toBeLessThan(40)
    expect(LIGHT_THEME_LUMINANCE).toBe(0.4)
  })
})

describe('doubled titles', () => {
  it('prints the second impression 1.2 mm off, 0.6 mm over 28 characters', () => {
    expect(doubledTitleOffsetMm('x'.repeat(LONG_TITLE))).toBe(1.2)
    expect(doubledTitleOffsetMm('x'.repeat(LONG_TITLE + 1))).toBe(0.6)
  })

  it('counts characters, not code units', () => {
    expect(doubledTitleOffsetMm('🎉'.repeat(LONG_TITLE))).toBe(1.2)
  })

  it('sets a short title at the big size, a long one smaller, and over 28 characters a little less again', () => {
    expect(doubledTitleSize('Léa', 52, 28)).toBe(52)
    expect(doubledTitleSize('x'.repeat(16), 52, 28)).toBe(52)
    expect(doubledTitleSize('x'.repeat(44), 52, 28)).toBeCloseTo(28 * 0.92, 5)
    const sizes = [16, 20, 24, 28, 29, 36, 44].map((n) => doubledTitleSize('x'.repeat(n), 52, 28))
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
  })
})

describe('toneLevel', () => {
  it('keeps every grey between 8 and 92 percent: no solid shadow, no bare highlight', () => {
    for (const night of [false, true]) {
      expect(toneLevel(0, night)).toBeCloseTo(0.08, 10)
      expect(toneLevel(1, night)).toBeCloseTo(0.92, 10)
      for (let g = 0; g <= 1; g += 0.01) {
        expect(toneLevel(g, night)).toBeGreaterThanOrEqual(0.08 - 1e-12)
        expect(toneLevel(g, night)).toBeLessThanOrEqual(0.92 + 1e-12)
      }
    }
    expect(toneLevel(-1, false)).toBeCloseTo(0.08, 10)
    expect(toneLevel(2, false)).toBeCloseTo(0.92, 10)
  })

  it('raises the shadows with a gamma of 0.7, and more for a night photograph', () => {
    expect(toneLevel(0.5, false)).toBeCloseTo(0.08 + 0.84 * 0.5 ** 0.7, 10)
    expect(toneLevel(0.25, true)).toBeGreaterThan(toneLevel(0.25, false))
    let last = -1
    for (let g = 0; g <= 1; g += 0.05) {
      expect(toneLevel(g, false)).toBeGreaterThanOrEqual(last)
      last = toneLevel(g, false)
    }
    expect(NIGHT_MEAN).toBe(0.35)
  })
})

describe('discOf', () => {
  it('is 42 percent of the short side across, its centre just past the bottom right corner', () => {
    const disc = discOf({ x: 100, y: 50, w: 300, h: 200 })
    expect(disc.r).toBeCloseTo(0.21 * 200, 10)
    expect(disc.cx).toBeGreaterThan(400)
    expect(disc.cy).toBeGreaterThan(250)
    // about a third of it lies on the print
    expect(disc.cx - disc.r).toBeLessThan(400)
    expect(disc.cx - disc.r).toBeGreaterThan(400 - 2 * disc.r)
  })
})

describe('the words of Riso', () => {
  it('are written in every language of an event', () => {
    for (const language of EVENT_LANGUAGES) {
      const texts = RISO_TEXTS[language]
      expect(texts.thanks.trim()).not.toBe('')
      expect(texts.bye.trim()).not.toBe('')
      expect(texts.proof.trim()).not.toBe('')
    }
  })
})
