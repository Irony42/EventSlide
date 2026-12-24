import { describe, expect, it } from 'vitest'
import type { SiteClientDto } from '../../lib/api/dto'
import { aSiteClient } from '../../testing/siteFixtures'
import {
  isServerOrder,
  SERVER_ORDER,
  sortAfterPress,
  sortClients,
  type ClientColumn,
  type SortDirection,
} from './clientOrder'

const aClientNamed = (
  name: string,
  overrides: Partial<SiteClientDto> = {},
  usage: Partial<SiteClientDto['usage']> = {},
): SiteClientDto =>
  aSiteClient({ id: name, name, ...overrides, usage: { ...aSiteClient().usage, ...usage } })

const namesBy = (
  clients: readonly SiteClientDto[],
  column: ClientColumn,
  direction: SortDirection,
) => sortClients(clients, { column, direction }, 'fr').map((client) => client.name)

describe('the order of the clients', () => {
  // One value per column, never in the same order twice, so a column read for another is seen.
  const small = aClientNamed(
    'Alpha',
    { signupNote: 'Mariage', createdAt: '2026-06-02T10:00:00.000Z' },
    {
      eventCount: 9,
      liveEventCount: 0,
      memberCount: 1,
      usedBytes: 20,
      lastPhotoAt: '2026-07-01T10:00:00.000Z',
    },
  )
  const middle = aClientNamed(
    'Beta',
    {
      signupNote: 'Anniversaire',
      createdAt: '2026-06-03T10:00:00.000Z',
      suspendedAt: '2026-07-01T10:00:00.000Z',
    },
    {
      eventCount: 10,
      liveEventCount: 0,
      memberCount: 3,
      usedBytes: 3,
      lastPhotoAt: '2026-07-03T10:00:00.000Z',
    },
  )
  const large = aClientNamed(
    'Gamma',
    {
      signupNote: 'Soirée',
      createdAt: '2026-06-01T10:00:00.000Z',
      suspendedAt: '2026-07-01T10:00:00.000Z',
      purgeAfter: '2026-08-01T10:00:00.000Z',
    },
    {
      eventCount: 1,
      liveEventCount: 1,
      memberCount: 2,
      usedBytes: 100,
      lastPhotoAt: '2026-07-02T10:00:00.000Z',
    },
  )
  const clients = [middle, small, large]

  it.each<[ClientColumn, readonly string[]]>([
    ['name', ['Alpha', 'Beta', 'Gamma']],
    ['occasion', ['Beta', 'Alpha', 'Gamma']],
    ['status', ['Alpha', 'Beta', 'Gamma']],
    ['events', ['Gamma', 'Alpha', 'Beta']],
    ['members', ['Alpha', 'Gamma', 'Beta']],
    ['storage', ['Beta', 'Alpha', 'Gamma']],
    ['lastPhoto', ['Alpha', 'Gamma', 'Beta']],
    ['created', ['Gamma', 'Alpha', 'Beta']],
  ])('orders by what the column %s shows, both ways', (column, ascending) => {
    expect(namesBy(clients, column, 'ascending')).toEqual(ascending)
    expect(namesBy(clients, column, 'descending')).toEqual([...ascending].reverse())
  })

  it.each<SortDirection>(['ascending', 'descending'])(
    'puts a client with nothing in the column last when it is %s',
    (direction) => {
      const silent = aClientNamed('Silent', { signupNote: null }, { lastPhotoAt: null })
      const listed = [silent, small, middle]

      expect(namesBy(listed, 'lastPhoto', direction).at(-1)).toBe('Silent')
      expect(namesBy(listed, 'occasion', direction).at(-1)).toBe('Silent')
    },
  )

  it.each<SortDirection>(['ascending', 'descending'])(
    'keeps the order of the server between two clients that tie when it is %s',
    (direction) => {
      const listed = [
        aClientNamed('Newest', {}, { lastPhotoAt: null }),
        aClientNamed('Older', {}, { lastPhotoAt: null }),
        aClientNamed('Oldest', {}, { lastPhotoAt: null }),
      ]

      expect(namesBy(listed, 'members', direction)).toEqual(['Newest', 'Older', 'Oldest'])
      expect(namesBy(listed, 'lastPhoto', direction)).toEqual(['Newest', 'Older', 'Oldest'])
    },
  )

  it('reads names as a person does: accents and capitals aside, and numbers as numbers', () => {
    const listed = ['Zoé', 'salle 10', 'Élodie', 'Salle 2', 'Fanny'].map((name) =>
      aClientNamed(name),
    )

    expect(namesBy(listed, 'name', 'ascending')).toEqual([
      'Élodie',
      'Fanny',
      'Salle 2',
      'salle 10',
      'Zoé',
    ])
  })

  it('leaves the rows it was given as they were', () => {
    const listed = [middle, small, large]

    namesBy(listed, 'name', 'ascending')

    expect(listed).toEqual([middle, small, large])
  })
})

describe('what a press on a column gives', () => {
  it.each<[ClientColumn, SortDirection]>([
    ['name', 'ascending'],
    ['occasion', 'ascending'],
    ['status', 'descending'],
    ['events', 'descending'],
    ['members', 'descending'],
    ['storage', 'descending'],
    ['lastPhoto', 'descending'],
  ])('sorts by %s, %s first', (column, direction) => {
    expect(sortAfterPress(SERVER_ORDER, column)).toEqual({ column, direction })
  })

  it('turns the sorted column the other way round, and back', () => {
    const once = sortAfterPress(SERVER_ORDER, 'created')

    expect(once).toEqual({ column: 'created', direction: 'ascending' })
    expect(sortAfterPress(once, 'created')).toEqual(SERVER_ORDER)
  })

  it('comes back to the newest clients first from another column', () => {
    expect(sortAfterPress({ column: 'name', direction: 'descending' }, 'created')).toEqual(
      SERVER_ORDER,
    )
  })
})

describe('the order the server already gives', () => {
  it('is the newest clients first, and no other', () => {
    expect(isServerOrder({ column: 'created', direction: 'descending' })).toBe(true)
    expect(isServerOrder({ column: 'created', direction: 'ascending' })).toBe(false)
    expect(isServerOrder({ column: 'lastPhoto', direction: 'descending' })).toBe(false)
  })
})
