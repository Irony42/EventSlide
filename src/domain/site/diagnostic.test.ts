import { describe, expect, it } from 'vitest'
import {
  type BoxFacts,
  DIAGNOSTIC_CHECKS,
  evaluateDiagnostic,
  type DiagnosticState,
} from './diagnostic'

const EVERYTHING: BoxFacts = {
  ffmpeg: true,
  voiceEnabled: true,
  voiceAvailable: true,
  publicUrlHttps: true,
  microphoneAllowed: true,
  vapid: true,
  smtp: true,
  telegram: true,
}

const stateOf = (facts: BoxFacts, id: string, secure = true): DiagnosticState | undefined =>
  evaluateDiagnostic(facts, secure).find((item) => item.id === id)?.state

describe('evaluateDiagnostic', () => {
  it('lists every check once, in the order of the console, and all ok on a complete box', () => {
    const items = evaluateDiagnostic(EVERYTHING, true)

    expect(items.map((item) => item.id)).toEqual([...DIAGNOSTIC_CHECKS])
    expect(items.every((item) => item.state === 'ok')).toBe(true)
  })

  it.each([
    ['ffmpeg', { ffmpeg: false }],
    ['publicUrl', { publicUrlHttps: false }],
    ['microphone', { microphoneAllowed: false }],
    ['push', { vapid: false }],
    ['mail', { smtp: false }],
    ['telegram', { telegram: false }],
  ] as const)('reports %s as missing when its fact is false', (id, change) => {
    expect(stateOf({ ...EVERYTHING, ...change }, id)).toBe('missing')
  })

  it('reports https from the request the operator made, not from the configuration', () => {
    expect(stateOf(EVERYTHING, 'https', false)).toBe('missing')
    expect(stateOf({ ...EVERYTHING, publicUrlHttps: false }, 'https', true)).toBe('ok')
  })

  it('tells a voice switched off from a voice that has no encoder', () => {
    expect(stateOf({ ...EVERYTHING, voiceEnabled: false, voiceAvailable: false }, 'voice')).toBe(
      'off',
    )
    expect(stateOf({ ...EVERYTHING, voiceAvailable: false }, 'voice')).toBe('missing')
  })
})
