import { describe, expect, it } from 'vitest'
import {
  MOMENTS,
  MOMENT_KINDS,
  hostMomentKindOf,
  isMomentKind,
  momentKindOf,
  momentOfferOf,
  startMoment,
} from './wallMoment'

describe('the moment catalogue', () => {
  it.each([
    ['minuit', 'newYear'],
    ['champagne', 'newYear'],
    ['veillee', 'christmas'],
    ['flocons', 'christmas'],
    ['sortilege', 'halloween'],
    ['billetdoux', 'valentine'],
    ['guinguette', 'tournee'],
    ['riviera', 'sante'],
    ['noces', 'maries'],
    ['cabaret', 'rideau'],
    ['bivouac', 'feu'],
  ])('%s wears %s', (ambiance, kind) => {
    expect(momentKindOf(ambiance)).toBe(kind)
  })

  it.each([
    'eventslide',
    'champs',
    'custom',
    'unknown',
    'toString',
    '__proto__',
    '',
    null,
    undefined,
  ])('gives %s no moment', (ambiance) => {
    expect(momentKindOf(ambiance)).toBeNull()
    expect(hostMomentKindOf(ambiance)).toBeNull()
    expect(momentOfferOf(ambiance)).toBeNull()
  })

  it('has an entry, with a positive length, for every kind', () => {
    for (const kind of MOMENT_KINDS) expect(MOMENTS[kind].lengthMs).toBeGreaterThan(0)
    expect(Object.keys(MOMENTS).sort()).toEqual([...MOMENT_KINDS].sort())
  })

  it('pins the lengths of the mock-ups', () => {
    expect(Object.fromEntries(MOMENT_KINDS.map((k) => [k, MOMENTS[k].lengthMs]))).toEqual({
      newYear: 30_000,
      christmas: 18_000,
      halloween: 16_500,
      valentine: 15_500,
      tournee: 17_000,
      sante: 17_000,
      maries: 18_000,
      rideau: 11_000,
      feu: 14_000,
    })
  })

  it("pins which are the date's and which the host's, with the day each midnight starts", () => {
    expect(MOMENTS.newYear).toMatchObject({ start: 'date', month: 1, day: 1, leadMs: 10_000 })
    expect(MOMENTS.christmas).toMatchObject({ start: 'date', month: 12, day: 25, leadMs: 3_000 })
    // Halloween and Saint-Valentin play at the midnight that ENDS 31/10 and 14/02: the day it starts.
    expect(MOMENTS.halloween).toMatchObject({ start: 'date', month: 11, day: 1, leadMs: 3_500 })
    expect(MOMENTS.valentine).toMatchObject({ start: 'date', month: 2, day: 15, leadMs: 3_500 })
    for (const kind of ['tournee', 'sante', 'maries', 'rideau', 'feu'] as const) {
      expect(MOMENTS[kind].start).toBe('host')
    }
  })

  it('offers the host only the moments it launches', () => {
    expect(hostMomentKindOf('noces')).toBe('maries')
    expect(hostMomentKindOf('minuit')).toBeNull()
    expect(hostMomentKindOf('sortilege')).toBeNull()
    expect(momentOfferOf('noces')).toEqual({ kind: 'maries', lengthSeconds: 18 })
    expect(momentOfferOf('cabaret')).toEqual({ kind: 'rideau', lengthSeconds: 11 })
    expect(momentOfferOf('veillee')).toBeNull()
  })

  it('knows its kinds', () => {
    expect(isMomentKind('maries')).toBe(true)
    expect(isMomentKind('nope')).toBe(false)
    expect(isMomentKind(null)).toBe(false)
  })

  it('starts at the instant given and ends one length later', () => {
    expect(startMoment('maries', 1_000)).toEqual({
      kind: 'maries',
      startedAtMs: 1_000,
      untilMs: 19_000,
    })
  })
})
