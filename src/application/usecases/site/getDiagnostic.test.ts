import { describe, expect, it } from 'vitest'
import type { BoxFacts } from '../../../domain/site/diagnostic'
import { makeGetDiagnostic } from './getDiagnostic'

const FACTS: BoxFacts = {
  ffmpeg: false,
  voiceEnabled: true,
  voiceAvailable: false,
  publicUrlHttps: true,
  microphoneAllowed: true,
  vapid: false,
  smtp: true,
  telegram: false,
}

describe('getDiagnostic', () => {
  it('evaluates the facts the reader gives and the request it is handed', async () => {
    const result = await makeGetDiagnostic({ facts: { read: () => FACTS } })({
      requestSecure: false,
    })

    expect(result.ok && result.value.checks).toEqual([
      { id: 'ffmpeg', state: 'missing' },
      { id: 'voice', state: 'missing' },
      { id: 'https', state: 'missing' },
      { id: 'publicUrl', state: 'ok' },
      { id: 'microphone', state: 'ok' },
      { id: 'push', state: 'missing' },
      { id: 'mail', state: 'ok' },
      { id: 'telegram', state: 'missing' },
    ])
  })
})
