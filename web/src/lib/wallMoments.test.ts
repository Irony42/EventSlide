import { describe, expect, it } from 'vitest'
import { TRANSLATIONS } from './i18n/testing/allTables'
import { SUPPORTED_LOCALES } from './i18n/locale'
import {
  hostMomentOf,
  isHostMoment,
  MOMENTS,
  WALL_MOMENT_KINDS,
  wallMomentOf,
  type WallMomentKind,
} from './wallMoments'

/** The server's table (`src/domain/slideshow/wallMoment.ts`): the web mirrors it, so it is pinned here. */
const TABLE: readonly [WallMomentKind, readonly string[], 'date' | 'host', number, number][] = [
  ['newYear', ['minuit', 'champagne'], 'date', 30_000, 10_000],
  ['christmas', ['veillee', 'flocons'], 'date', 18_000, 3_000],
  ['halloween', ['sortilege'], 'date', 16_500, 3_500],
  ['valentine', ['billetdoux'], 'date', 15_500, 3_500],
  ['tournee', ['guinguette'], 'host', 17_000, 0],
  ['sante', ['riviera'], 'host', 17_000, 0],
  ['maries', ['noces'], 'host', 18_000, 0],
  ['rideau', ['cabaret'], 'host', 11_000, 0],
  ['feu', ['bivouac'], 'host', 14_000, 0],
]

describe('the moments catalogue', () => {
  it.each(TABLE)(
    '%s: ambiances, start, length and lead are the server’s',
    (kind, ambiances, start, length, lead) => {
      expect(MOMENTS[kind]).toMatchObject({ start, lengthMs: length, leadMs: lead })
      expect([...MOMENTS[kind].ambiances]).toEqual(ambiances)
      for (const ambiance of ambiances) expect(wallMomentOf(ambiance)).toBe(kind)
    },
  )

  it('covers the nine keys and no more', () => {
    expect([...WALL_MOMENT_KINDS].sort()).toEqual(TABLE.map(([kind]) => kind).sort())
  })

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
