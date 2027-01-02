import { describe, expect, it } from 'vitest'
import { pathsOfKind, shapeViolations } from './overviewShape'
import { SERVER_STATUS_SHAPE } from './serverStatus'

describe('the server status shape', () => {
  it('declares exactly three free-text fields: the two versions, and the client behind an open wall', () => {
    expect(pathsOfKind(SERVER_STATUS_SHAPE, 'label')).toEqual([
      'identity.appVersion',
      'identity.nodeVersion',
      'now.walls[].clientName',
    ])
  })

  it('identifies an event by its id alone', () => {
    expect(pathsOfKind(SERVER_STATUS_SHAPE, 'id')).toEqual([
      'now.walls[].eventId',
      'now.walls[].clientId',
    ])
  })

  it('refuses an undeclared key, so a field cannot ride along', () => {
    expect(shapeViolations(SERVER_STATUS_SHAPE, { surprise: 1 }).map((v) => v.problem)).toContain(
      'unexpectedKey',
    )
  })
})
