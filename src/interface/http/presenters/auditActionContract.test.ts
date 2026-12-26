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

describe('the web’s list of audit actions', () => {
  it('holds every action the server can record, once', () => {
    const web = [...listed('CLIENT_AUDIT_ACTIONS'), ...listed('OPERATOR_ONLY_AUDIT_ACTIONS')]

    expect([...web].sort()).toEqual(Object.keys(AUDIT_ACTIONS).sort())
  })
})
