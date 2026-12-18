import { describe, expect, it } from 'vitest'
import { dayOf, fanzineCut, splitDate, tableNumber, tornEdge, yearOf } from './designData'
import { rngOf } from './seeded'

describe('what the designs read off the host’s texts', () => {
  const june = new Date('2027-06-01T10:00:00Z')

  it('reads the vintage in the date, else the year of the print day', () => {
    expect(yearOf('Samedi 7 juin 2026, chez Jo', june)).toBe('2026')
    expect(yearOf('Samedi 7 juin 1999', june)).toBe('1999')
    expect(yearOf('Samedi 7 juin, chez Jo', june)).toBe('2027')
    expect(yearOf(null, june)).toBe('2027')
    // A number that is not a year (a phone number, a street) is not a vintage.
    expect(yearOf('12 rue des Forges, 31337', june)).toBe('2027')
  })

  it('reads the first number of the table', () => {
    expect(tableNumber('Table 4')).toBe('4')
    expect(tableNumber('Table des amis 12 bis')).toBe('12')
    expect(tableNumber('Au salon')).toBeNull()
    expect(tableNumber(null)).toBeNull()
  })

  it('cuts a date at its commas and its dots in the middle, and names the day', () => {
    expect(splitDate('Samedi 14 juin, salle des fêtes de Vaux')).toEqual([
      'Samedi 14 juin',
      'salle des fêtes de Vaux',
    ])
    expect(splitDate('14 juin 2026 · Domaine des Tilleuls')).toEqual([
      '14 juin 2026',
      'Domaine des Tilleuls',
    ])
    // A comma in a number is not a cut.
    expect(splitDate('Prix 1,5 euro')).toEqual(['Prix 1,5 euro'])
    expect(splitDate(null)).toEqual([])
    expect(dayOf('Samedi 14 juin, salle')).toBe('Samedi 14 juin')
    expect(dayOf('')).toBeNull()
  })
})

describe('the cut-out title of Fanzine', () => {
  it('is the same collage for the same title, and another for another', () => {
    expect(fanzineCut('Les 18 ans de Maël')).toEqual(fanzineCut('Les 18 ans de Maël'))
    expect(fanzineCut('Les 18 ans de Maël')).not.toEqual(fanzineCut('Les 19 ans de Maël'))
  })

  it('cuts one scrap a word, whatever the spaces', () => {
    expect(fanzineCut('  Les   18 ans ').words.map((w) => w.text)).toEqual(['Les', '18', 'ans'])
    expect(fanzineCut('').words).toEqual([])
    expect(fanzineCut('Bonne fête !').words.map((w) => w.text)).toEqual(['Bonne', 'fête !'])
    expect(fanzineCut('Dis : « oui »').words.map((w) => w.text)).toEqual(['Dis :', '« oui »'])
    expect(fanzineCut('Joyeux anniv !').words.map((w) => w.text)).toEqual(['Joyeux', 'anniv !'])
  })

  it('cycles slab, typewriter, marker, slab, and sets a word with a digit solid', () => {
    const styles = fanzineCut('un deux trois quatre cinq').words.map((w) => w.style)
    expect(styles).toEqual(['slab', 'type', 'hand', 'slab', 'slab'])
    expect(fanzineCut('Les 18 ans').words.map((w) => w.style)).toEqual(['slab', 'solid', 'hand'])
  })

  it('tilts a scrap by 1.5 degrees at most and lifts it by 0.06 em at most', () => {
    for (let i = 0; i < 40; i++) {
      for (const word of fanzineCut(`mot${i} autre${i} troisieme${i}`).words) {
        expect(Math.abs(word.rotate)).toBeLessThanOrEqual(1.5)
        expect(Math.abs(word.lift)).toBeLessThanOrEqual(0.06)
      }
    }
  })

  it('tears a scrap by 6 percent at most, and the typed strip by 2.5 at most from the top and the bottom', () => {
    const points = (clip: string) =>
      [...clip.matchAll(/(-?[\d.]+)% (-?[\d.]+)%/g)].map(
        (m) => [Number(m[1]), Number(m[2])] as const,
      )
    const cut = fanzineCut('Les 18 ans de Maël')
    for (const word of cut.words) {
      expect(points(word.clip)).toHaveLength(12)
      for (const [x, y] of points(word.clip)) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThanOrEqual(100)
        // Each corner is the edge of the box, torn in by 6 % at most.
        expect(Math.min(y, 100 - y) <= 6 || y === 50 || y === 55).toBe(true)
      }
    }
    for (const [, y] of points(cut.band)) {
      expect(Math.min(y, 100 - y) <= 2.5 || y === 50 || y === 55).toBe(true)
    }
    expect(points(tornEdge(rngOf('x'), 0, 0))[0]).toEqual([0, 0])
  })
})
