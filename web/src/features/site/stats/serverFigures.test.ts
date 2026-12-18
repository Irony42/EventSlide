import { describe, expect, it } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { aSiteServer } from '../../../testing/aSiteServer'
import {
  durationText,
  loadText,
  loopPeak,
  millisecondsText,
  NBSP,
  percentOf,
  secondsBetween,
} from './serverFigures'

const text = fr.siteStats.server

describe('durationText', () => {
  it('keeps the two coarsest units that matter', () => {
    expect(durationText(2 * 86_400 + 6 * 3600 + 59, text)).toBe(`2${NBSP}j 6${NBSP}h`)
    expect(durationText(3 * 3600 + 12 * 60, text)).toBe(`3${NBSP}h 12${NBSP}min`)
    expect(durationText(8 * 60 + 30, text)).toBe(`8${NBSP}min`)
    expect(durationText(0, text)).toBe(`0${NBSP}min`)
  })
})

describe('secondsBetween', () => {
  it('counts whole seconds and never goes below zero', () => {
    expect(secondsBetween(1000, 4900)).toBe(3)
    expect(secondsBetween(5000, 1000)).toBe(0)
  })
})

describe('loadText and millisecondsText', () => {
  it('writes the load with two decimals and a duration with its unit, in the reader’s language', () => {
    expect(loadText(42, 'fr')).toBe('0,42')
    expect(loadText(42, 'en')).toBe('0.42')
    expect(millisecondsText(1234, 'en')).toBe(`1,234${NBSP}ms`)
  })
})

describe('percentOf', () => {
  it('rounds, and answers 0 for no total', () => {
    expect(percentOf(1, 3)).toBe(33)
    expect(percentOf(5, 0)).toBe(0)
  })
})

describe('loopPeak', () => {
  it('is the largest 99th percentile of the day, or the current one before any history', () => {
    const base = aSiteServer()
    expect(loopPeak({ ...base, loop: { p99Ms: 4, maxMs: 4 }, history: [] })).toBe(4)
    expect(loopPeak(base)).toBe(Math.max(4, ...base.history.map((point) => point.loopP99Ms)))
    expect(loopPeak({ ...base, loop: { p99Ms: 90, maxMs: 90 } })).toBe(90)
  })
})
