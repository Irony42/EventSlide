import { describe, expect, it } from 'vitest'
import { staticBoxFacts } from './staticBoxFacts'

describe('staticBoxFacts', () => {
  it('hands back the booleans it was given, and a copy no caller can change', () => {
    const facts = {
      ffmpeg: true,
      voiceEnabled: true,
      voiceAvailable: true,
      publicUrlHttps: true,
      microphoneAllowed: true,
      vapid: false,
      smtp: false,
      telegram: false,
    }
    const reader = staticBoxFacts(facts)

    const first = reader.read() as { -readonly [K in keyof typeof facts]: boolean }
    first.ffmpeg = false

    expect(reader.read()).toEqual(facts)
  })
})
