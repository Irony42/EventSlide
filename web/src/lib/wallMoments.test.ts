import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DATE_RULES } from '../features/wall/midnightMoment'
import { TRANSLATIONS } from './i18n/testing/allTables'
import { SUPPORTED_LOCALES } from './i18n/locale'
import { hostMomentOf, isHostMoment, MOMENTS, WALL_MOMENT_KINDS, wallMomentOf } from './wallMoments'

/**
 * The server's catalogue (`src/domain/slideshow/wallMoment.ts`), read from its source: the web mirrors
 * it, and this is the one test that holds both sides to the same table. Read as text, like the other
 * guard tests, because the web does not import the server's code.
 */
interface ServerMoment {
  readonly start: 'date' | 'host'
  readonly lengthMs: number
  readonly leadMs: number
  /** The day the date moment's midnight starts; absent on a host moment. */
  readonly month?: number
  readonly day?: number
  readonly ambiances: readonly string[]
}

const SERVER_SOURCE = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../../../src/domain/slideshow/wallMoment.ts'),
  'utf8',
)

/** The body of `<declaration> = {...}` in the server's source, or a failure naming it. */
const objectBody = (declaration: string): string => {
  const at = SERVER_SOURCE.indexOf(declaration)
  if (at < 0) throw new Error(`${declaration} not found in wallMoment.ts`)
  const open = SERVER_SOURCE.indexOf('{', SERVER_SOURCE.indexOf('=', at))
  const close = SERVER_SOURCE.indexOf('\n}', open)
  return SERVER_SOURCE.slice(open + 1, close)
}

const SERVER: Readonly<Record<string, ServerMoment>> = (() => {
  const ambiancesOf = new Map<string, string[]>()
  for (const [, ambiance, kind] of objectBody('const AMBIANCE_MOMENTS').matchAll(
    /^\s*(\w+): '(\w+)',?$/gm,
  )) {
    ambiancesOf.set(kind as string, [
      ...(ambiancesOf.get(kind as string) ?? []),
      ambiance as string,
    ])
  }
  const table: Record<string, ServerMoment> = {}
  for (const [, kind, fields] of objectBody('export const MOMENTS').matchAll(
    /^\s*(\w+): \{([^}]*)\}/gm,
  )) {
    const read = Object.fromEntries(
      [...(fields as string).matchAll(/(\w+): '?([\w]+)'?/g)].map(([, key, value]) => [
        key,
        /^[\d_]+$/.test(value as string) ? Number((value as string).replace(/_/g, '')) : value,
      ]),
    )
    table[kind as string] = {
      start: read['start'],
      lengthMs: read['lengthMs'],
      leadMs: read['leadMs'] ?? 0,
      ...(read['month'] === undefined ? {} : { month: read['month'], day: read['day'] }),
      ambiances: ambiancesOf.get(kind as string) ?? [],
    }
  }
  return table
})()

describe('the moments catalogue', () => {
  it('reads the server’s nine keys, and they are the web’s', () => {
    expect(Object.keys(SERVER)).toHaveLength(9)
    expect([...WALL_MOMENT_KINDS].sort()).toEqual(Object.keys(SERVER).sort())
  })

  it.each(WALL_MOMENT_KINDS)('%s: ambiances, start, length and lead are the server’s', (kind) => {
    const server = SERVER[kind]
    expect(server).toBeDefined()
    if (server === undefined) return
    expect(MOMENTS[kind]).toMatchObject({
      start: server.start,
      lengthMs: server.lengthMs,
      leadMs: server.leadMs,
    })
    expect([...MOMENTS[kind].ambiances]).toEqual(server.ambiances)
    for (const ambiance of server.ambiances) expect(wallMomentOf(ambiance)).toBe(kind)
  })

  it.each(Object.keys(DATE_RULES) as (keyof typeof DATE_RULES)[])(
    '%s: the server’s date is the day the wall’s midnight starts',
    (kind) => {
      expect(SERVER[kind]?.start).toBe('date')
      expect({ month: SERVER[kind]?.month, day: SERVER[kind]?.day }).toEqual(DATE_RULES[kind].after)
    },
  )

  it.each(['eventslide', 'champs', 'custom', '', '__proto__', 'toString', null, undefined])(
    'gives %s no moment',
    (ambiance) => {
      expect(wallMomentOf(ambiance)).toBeNull()
      expect(hostMomentOf(ambiance)).toBeNull()
    },
  )

  it('says a moment is the host’s only for the five of the remote', () => {
    expect(WALL_MOMENT_KINDS.filter(isHostMoment)).toEqual([
      'tournee',
      'sante',
      'maries',
      'rideau',
      'feu',
    ])
    expect(hostMomentOf('noces')).toBe('maries')
    expect(hostMomentOf('sortilege')).toBeNull()
  })

  it.each(WALL_MOMENT_KINDS)(
    '%s: the length the host is told is what the greeting lasts',
    (kind) => {
      const spec = MOMENTS[kind]
      expect(spec.shownSeconds * 1000).toBe(spec.lengthMs - spec.leadMs)
    },
  )
})

describe.each(SUPPORTED_LOCALES)('the setting’s sentences, in %s', (locale) => {
  const text = TRANSLATIONS[locale]
  it.each(WALL_MOMENT_KINDS)(
    '%s: says how long, and names the remote’s button for a host moment',
    (kind) => {
      const sentence = text.admin.appearance.moment.sentences[kind](MOMENTS[kind].shownSeconds)
      expect(sentence).toContain(String(MOMENTS[kind].shownSeconds))
      if (isHostMoment(kind)) expect(sentence).toContain(text.wall.moments.names[kind])
    },
  )
})
