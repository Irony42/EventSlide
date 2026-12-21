import { describe, expect, it } from 'vitest'
import type { RsvpDto } from '../../../lib/api/dto'
import {
  DEFAULT_PEOPLE_SETTINGS,
  addedKey,
  digestOf,
  listPeople,
  parseAddedNames,
  peopleToPrint,
  pruneSettings,
  replyKey,
  type PeopleSettings,
} from './tablePeople'

const reply = (over: Partial<RsvpDto> & { id: string; name: string }): RsvpDto => ({
  householdId: null,
  answer: 'yes',
  adults: 1,
  kids: 0,
  diet: null,
  message: null,
  source: 'open',
  hasMail: false,
  mailOnPromote: false,
  details: { companions: [], meals: [], answers: [], moments: [], showName: true },
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...over,
})

const withDetails = (companions: string[], meals: string[]): RsvpDto['details'] => ({
  companions,
  meals,
  answers: [],
  moments: [],
  showName: true,
})

const OPTIONS = ['Poisson', 'Végé']
const companionOf = (first: string) => `Accompagnant de ${first}`
const list = (rsvps: RsvpDto[], options: readonly string[] = OPTIONS) =>
  listPeople(rsvps, options, companionOf)

describe('listPeople', () => {
  it('lists only the yes replies, by name, accents and case ignored', () => {
    const people = list([
      reply({ id: 'b', name: 'élodie Roux' }),
      reply({ id: 'c', name: 'Zoé', answer: 'maybe' }),
      reply({ id: 'd', name: 'Marc', answer: 'no' }),
      reply({ id: 'e', name: 'Léa', answer: 'waitlist' }),
      reply({ id: 'a', name: 'Claire Dupont' }),
    ])
    expect(people.map((person) => person.name)).toEqual(['Claire Dupont', 'élodie Roux'])
  })

  it('gives a line for each person more, counting adults and children', () => {
    const people = list([reply({ id: 'a', name: 'Claire Dupont', adults: 2, kids: 2 })])
    expect(people.map((person) => person.key)).toEqual([
      replyKey('a', 0),
      replyKey('a', 1),
      replyKey('a', 2),
      replyKey('a', 3),
    ])
  })

  it('names a companion by the first name given at its position, else « Accompagnant de Claire »', () => {
    const people = list([
      reply({
        id: 'a',
        name: 'Claire Dupont',
        adults: 3,
        details: withDetails(['Paul', ''], []),
      }),
    ])
    expect(people.map((person) => person.name)).toEqual([
      'Claire Dupont',
      'Paul',
      'Accompagnant de Claire',
    ])
  })

  it('keeps a companion given after an empty one at its own position', () => {
    const people = list([
      reply({ id: 'a', name: 'Claire', adults: 3, details: withDetails(['', 'Jo'], []) }),
    ])
    expect(people.map((person) => person.name)).toEqual(['Claire', 'Accompagnant de Claire', 'Jo'])
  })

  it('reads the meal at the person’s position, the guest being first', () => {
    const people = list([
      reply({
        id: 'a',
        name: 'Claire',
        adults: 2,
        details: withDetails(['Paul'], ['Végé', 'Poisson']),
      }),
    ])
    expect(people.map((person) => person.meal)).toEqual(['Végé', 'Poisson'])
  })

  it('prints no meal for a person who chose none or whose meal is no longer offered', () => {
    const people = list(
      [reply({ id: 'a', name: 'Claire', adults: 2, details: withDetails([], ['Boeuf', '']) })],
      OPTIONS,
    )
    expect(people.map((person) => person.meal)).toEqual([null, null])
  })

  it('counts at least the guest when the reply says nobody', () => {
    expect(list([reply({ id: 'a', name: 'Claire', adults: 0, kids: 0 })])).toHaveLength(1)
  })
})

describe('peopleToPrint', () => {
  const listed = list([
    reply({
      id: 'a',
      name: 'Claire Dupont',
      adults: 2,
      details: withDetails(['Paul Martin'], ['Végé', 'Poisson']),
    }),
  ])

  it('leaves out the people the host unticked', () => {
    const settings: PeopleSettings = { ...DEFAULT_PEOPLE_SETTINGS, excluded: [replyKey('a', 1)] }
    expect(peopleToPrint(listed, settings, '').map((person) => person.key)).toEqual([
      replyKey('a', 0),
    ])
  })

  it('writes the first name only, or the name as the reply has it', () => {
    expect(peopleToPrint(listed, DEFAULT_PEOPLE_SETTINGS, '')[0]?.name).toBe('Claire')
    const full = { ...DEFAULT_PEOPLE_SETTINGS, nameForm: 'full' } as const
    expect(peopleToPrint(listed, full, '')[0]?.name).toBe('Claire Dupont')
    // A companion has a first name: it is kept whole in both forms.
    expect(peopleToPrint(listed, full, '')[1]?.name).toBe('Paul Martin')
  })

  it('keeps the meal on the back only when asked', () => {
    expect(peopleToPrint(listed, DEFAULT_PEOPLE_SETTINGS, '')[0]?.meal).toBe('Végé')
    const off = { ...DEFAULT_PEOPLE_SETTINGS, mealOnBack: false }
    expect(peopleToPrint(listed, off, '')[0]?.meal).toBeNull()
  })

  it('uses the table of the person, else the one of the screen, cut to 18 characters', () => {
    const settings: PeopleSettings = {
      ...DEFAULT_PEOPLE_SETTINGS,
      tables: { [replyKey('a', 1)]: 'Table des amis du lycée de Claire' },
    }
    const printed = peopleToPrint(listed, settings, '4')
    expect(printed[0]?.table).toBe('4')
    expect(printed[1]?.table).toBe('Table des amis du ')
    expect([...(printed[1]?.table ?? '')]).toHaveLength(18)
  })

  it('appends the added names, which can be left out like the others', () => {
    const settings: PeopleSettings = {
      ...DEFAULT_PEOPLE_SETTINGS,
      added: ['Traiteur Dubois', 'Léo', 'Mamie'],
      excluded: [addedKey(1)],
    }
    expect(
      peopleToPrint(listed, settings, '')
        .slice(2)
        .map((person) => person.name),
    ).toEqual(['Traiteur', 'Mamie'])
  })
})

describe('parseAddedNames', () => {
  it('reads one name a line, drops the blank lines and cuts the long ones', () => {
    const names = parseAddedNames(`  Léo  \r\n\n   \nMamie   Jo\n${'x'.repeat(70)}`)
    expect(names).toEqual(['Léo', 'Mamie Jo', 'x'.repeat(60)])
  })

  it('keeps at most a thousand names', () => {
    expect(
      parseAddedNames(Array.from({ length: 1200 }, (_, i) => `n${i}`).join('\n')),
    ).toHaveLength(1000)
  })
})

describe('pruneSettings', () => {
  const settings: PeopleSettings = {
    ...DEFAULT_PEOPLE_SETTINGS,
    excluded: [
      replyKey('a', 1),
      replyKey('a', 0),
      replyKey('gone', 0),
      addedKey(5),
      replyKey('m', 0),
    ],
    tables: { [replyKey('a', 2)]: '3', [replyKey('a', 0)]: '4' },
    added: ['Léo'],
  }
  const rsvps = [
    reply({ id: 'a', name: 'Claire', adults: 2 }),
    reply({ id: 'm', name: 'Maybe', answer: 'maybe' }),
  ]

  it('forgets the positions that are gone, the erased replies and the missing added names', () => {
    const pruned = pruneSettings(settings, rsvps)
    expect(pruned.excluded).toEqual([replyKey('a', 1), replyKey('a', 0), replyKey('m', 0)])
    expect(pruned.tables).toEqual({ [replyKey('a', 0)]: '4' })
  })

  it('returns the same object when nothing is forgotten', () => {
    const calm = { ...DEFAULT_PEOPLE_SETTINGS, excluded: [replyKey('a', 0)] }
    expect(pruneSettings(calm, rsvps)).toBe(calm)
  })
})

describe('digestOf', () => {
  it('changes with a name, a meal or a table and is short', () => {
    const base = [{ key: 'a', name: 'Claire', first: 'Claire', meal: null, table: '' }]
    const digest = digestOf(base)
    expect(digest.length).toBeLessThan(20)
    expect(digestOf([{ ...base[0]!, name: 'Clara' }])).not.toBe(digest)
    expect(digestOf([{ ...base[0]!, meal: 'Végé' }])).not.toBe(digest)
    expect(digestOf([{ ...base[0]!, table: '4' }])).not.toBe(digest)
    expect(digestOf(base)).toBe(digest)
  })
})
