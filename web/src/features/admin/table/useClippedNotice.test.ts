import { describe, expect, it } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { tooMuchTextOf } from './useClippedNotice'

const sentences = { withA5: fr.admin.tableTooMuchText, alone: fr.admin.tableTooMuchTextFixed }

describe('the too-much-text notice', () => {
  it('suggests the A5 where the host may choose it', () => {
    expect(tooMuchTextOf(sentences, 'a6')).toContain('A5')
    expect(tooMuchTextOf(sentences, 'a5')).toContain('A5')
  })

  it('never suggests the A5 for a door hanger or a goose board', () => {
    for (const face of ['door', 'board'] as const) {
      expect(tooMuchTextOf(sentences, face)).not.toContain('A5')
    }
    expect(fr.admin.tableTooMuchTextFixed).toBe(
      'Trop de texte pour ce dessin\u00a0: raccourcissez.',
    )
  })
})
