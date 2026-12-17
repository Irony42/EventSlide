import { describe, expect, it } from 'vitest'
import { pathsOfKind, shapeViolations } from './overviewShape'
import { SERVER_STATUS_SHAPE } from './serverStatus'

describe('the server status shape', () => {
  it('declares exactly two free-text fields: the version of the application and the one of Node', () => {
    expect(pathsOfKind(SERVER_STATUS_SHAPE, 'label')).toEqual([
      'identity.appVersion',
      'identity.nodeVersion',
    ])
  })

  it('refuses an undeclared key, so a field cannot ride along', () => {
    expect(shapeViolations(SERVER_STATUS_SHAPE, { surprise: 1 }).map((v) => v.problem)).toContain(
      'unexpectedKey',
    )
  })
})
