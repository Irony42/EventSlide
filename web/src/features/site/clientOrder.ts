import type { SiteClientDto } from '../../lib/api/dto'
import type { Locale } from '../../lib/i18n/locale'
import { standingOf, type ClientStanding } from './siteLabels'

/**
 * The order the operator reads the clients in: one column at a time, either way.
 *
 * View-state and nothing else. The server lists the clients newest first and in no other order, so
 * an order chosen here is only true of the rows that were read: `ClientsPage` reads the listing to
 * its end before it leaves {@link SERVER_ORDER}.
 */

export type ClientColumn =
  'name' | 'occasion' | 'status' | 'events' | 'members' | 'storage' | 'lastPhoto' | 'created'

/** The two values `aria-sort` takes for a sorted column, so the state is what the header says. */
export type SortDirection = 'ascending' | 'descending'

export interface ClientSort {
  readonly column: ClientColumn
  readonly direction: SortDirection
}

/** The order `GET /api/site/clients` answers in: the only one its first page alone can show. */
export const SERVER_ORDER: ClientSort = { column: 'created', direction: 'descending' }

export const isServerOrder = (sort: ClientSort): boolean =>
  sort.column === SERVER_ORDER.column && sort.direction === SERVER_ORDER.direction

/**
 * What the first press on a column gives: words from A, and everything else from its largest value,
 * since the client that sent a photo last, or holds the most, is what the operator is looking for.
 */
const FIRST_DIRECTION: Readonly<Record<ClientColumn, SortDirection>> = {
  name: 'ascending',
  occasion: 'ascending',
  status: 'descending',
  events: 'descending',
  members: 'descending',
  storage: 'descending',
  lastPhoto: 'descending',
  created: 'descending',
}

/** The order a press on `column` gives: the other way round if it is the sorted one already. */
export const sortAfterPress = (current: ClientSort, column: ClientColumn): ClientSort => {
  if (current.column !== column) return { column, direction: FIRST_DIRECTION[column] }
  return { column, direction: current.direction === 'ascending' ? 'descending' : 'ascending' }
}

/** How far a client is from its normal life: the ones that need the operator are the largest. */
const STANDING_RANK: Readonly<Record<ClientStanding, number>> = {
  active: 0,
  suspended: 1,
  offboarding: 2,
}

/** The value a column is ordered by; `null` where the cell has nothing to say. */
type SortValue = string | number | null

const valueOf = (client: SiteClientDto, column: ClientColumn): SortValue => {
  switch (column) {
    case 'name':
      return client.name
    case 'occasion':
      return client.signupNote
    case 'status':
      return STANDING_RANK[standingOf(client)]
    case 'events':
      return client.usage.eventCount
    case 'members':
      return client.usage.memberCount
    case 'storage':
      return client.usage.usedBytes
    case 'lastPhoto':
      return client.usage.lastPhotoAt === null ? null : Date.parse(client.usage.lastPhotoAt)
    case 'created':
      return Date.parse(client.createdAt)
  }
}

/**
 * The clients in the order asked for.
 *
 * A client with nothing in the column comes last **both ways**: "no photo yet" is not the oldest
 * photo, and a screen of empty cells answers nobody. Two clients that tie keep the order the server
 * gave them, newest first, both ways too.
 */
export const sortClients = (
  clients: readonly SiteClientDto[],
  { column, direction }: ClientSort,
  locale: Locale,
): readonly SiteClientDto[] => {
  // The reader's alphabet: "Élodie" is with the E's, and "Salle 2" is before "Salle 10".
  const words = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  const sign = direction === 'ascending' ? 1 : -1
  return [...clients].sort((left, right) => {
    const a = valueOf(left, column)
    const b = valueOf(right, column)
    if (a === null || b === null) return Number(a === null) - Number(b === null)
    return typeof a === 'string' || typeof b === 'string'
      ? sign * words.compare(String(a), String(b))
      : sign * (a - b)
  })
}
