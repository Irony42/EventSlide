import { describe, expect, it } from 'vitest'
import { CLIENT_AUDIT_ACTIONS } from '../../lib/api/auditActions'
import type { ClientAuditEntryDto } from '../../lib/api/dto'
import { de } from '../../lib/i18n/de'
import { en } from '../../lib/i18n/en'
import { es } from '../../lib/i18n/es'
import { fr } from '../../lib/i18n/fr'
import { it as italian } from '../../lib/i18n/it'
import { nl } from '../../lib/i18n/nl'
import { pt } from '../../lib/i18n/pt'
import { auditSentence } from './auditLabels'

const entry = (action: string): ClientAuditEntryDto => ({
  seq: 1,
  at: '2026-06-20T10:00:00.000Z',
  action,
  actor: { kind: 'member', label: null },
  subject: { type: 'client', id: 'client-1' },
  details: {},
})

describe('the owner’s log', () => {
  it.each(Object.entries({ fr, en, de, es, it: italian, nl, pt }))(
    'has a sentence for every action written about a client (%s)',
    (_language, t) => {
      const unnamed = CLIENT_AUDIT_ACTIONS.filter(
        (action) => auditSentence(entry(action), t) === t.clientSpace.actionOther,
      )

      expect(unnamed).toEqual([])
    },
  )

  it('says "an action was recorded" for a name of the object prototype', () => {
    for (const action of ['constructor', 'toString', '__proto__']) {
      expect(auditSentence(entry(action), fr)).toBe(fr.clientSpace.actionOther)
    }
  })
})
