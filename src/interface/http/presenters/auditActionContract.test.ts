import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '../../../domain/audit/auditAction'

/**
 * The web app cannot import the domain, so `web/src/lib/api/auditActions.ts` copies the names of the
 * audit actions. An action the web does not know is shown as "an action was recorded": this fails
 * first, and `auditLabels.test.ts` then fails until the new name has a sentence in every language.
 */

const SOURCE = readFileSync(join(process.cwd(), 'web/src/lib/api/auditActions.ts'), 'utf8')

const listed = (name: string): readonly string[] => {
  const body = new RegExp(`export const ${name} = \\[([^\\]]*)\\] as const`).exec(SOURCE)?.[1]
  if (body === undefined) throw new Error(`no list ${name}`)
  return [...body.matchAll(/'([^']+)'/g)].map((match) => match[1] ?? '')
}

/**
 * The actions recorded with no client, so an owner never reads them. **The reason is the point**: an
 * action written about a client and listed as the operator's alone would reach its owner as "an
 * action was recorded", so leaving the owner without a sentence is said here, with why.
 */
const NO_CLIENT: Readonly<Record<string, string>> = {
  'photo.takenDown': 'a takedown is not told to the host',
  'photo.restored': 'a takedown is not told to the host',
  'guestbook.takenDown': 'a takedown is not told to the host',
  'guestbook.restored': 'a takedown is not told to the host',
  'event.takenDown': 'a takedown is not told to the host',
  'event.restored': 'a takedown is not told to the host',
  'event.purgeHeld': 'a purge hold is not told to the host',
  'event.purgeReleased': 'a purge hold is not told to the host',
  'account.secondFactorEnrolled': 'about one account, not a client',
  'account.secondFactorDisabled': 'about one account, not a client',
  'account.recoveryCodesRegenerated': 'about one account, not a client',
  'account.recoveryCodeUsed': 'about one account, not a client',
  'account.mailPreferencesChanged': 'about one account, not a client',
  'account.hostAnnouncementSent': 'the operator writing to every host',
  'account.feedbackStatusSet': 'the operator sorting the feedback',
  'signup.approved': 'about a request, before or beside the client',
  'signup.opened': 'about a request, before or beside the client',
  'signup.refused': 'about a request that opened no client',
  'signup.expired': 'about a request that opened no client',
  'signup.dailyCeilingReached': 'about the box',
}

describe('the web’s list of audit actions', () => {
  it('holds every action the server can record, once', () => {
    const web = [...listed('CLIENT_AUDIT_ACTIONS'), ...listed('OPERATOR_ONLY_AUDIT_ACTIONS')]

    expect([...web].sort()).toEqual(Object.keys(AUDIT_ACTIONS).sort())
  })

  it('gives the owner a sentence for every action but those excused here', () => {
    expect([...listed('OPERATOR_ONLY_AUDIT_ACTIONS')].sort()).toEqual(Object.keys(NO_CLIENT).sort())
  })
})
