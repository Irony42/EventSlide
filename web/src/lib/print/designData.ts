import { rngOf } from './seeded'

/**
 * Small pure facts the designs of spec 46 read off the host's texts: the vintage of Conserve, the
 * table's number, the day of a date line, and the cut-out words of Fanzine.
 */

/** The year in a date text (`Samedi 7 juin 2026`), else the year of `today` (the print day). */
export const yearOf = (date: string | null, today: Date): string =>
  /\b(?:19|20)\d\d\b/.exec(date ?? '')?.[0] ?? String(today.getFullYear())

/** The first number of the table field (`Table 4` gives `4`), else `null`. */
export const tableNumber = (table: string | null): string | null =>
  /\d+/.exec(table ?? '')?.[0] ?? null

/** A date line cut at its commas and its dots in the middle (`Samedi 14 juin, salle des fêtes`). */
export const splitDate = (date: string | null): readonly string[] =>
  (date ?? '')
    .split(/\s*·\s*|,\s+/)
    .map((part) => part.trim())
    .filter((part) => part !== '')

/** The day of a date line: what stands before the first comma. */
export const dayOf = (date: string | null): string | null => splitDate(date)[0] ?? null

/** How one word of the Fanzine title is cut and set: its style, its tilt, its lift, its edge. */
export type CutStyle = 'slab' | 'type' | 'hand' | 'solid'

export interface CutWord {
  readonly text: string
  readonly style: CutStyle
  /** Degrees, within 1.5 either way. */
  readonly rotate: number
  /** Vertical lift in em, within 0.06 either way. */
  readonly lift: number
  /** A `clip-path` polygon: the torn edge of the paper. */
  readonly clip: string
}

/** A torn-paper polygon: twelve points, each corner moved in by up to `reach` percent. */
export const tornEdge = (random: () => number, reachX = 6, reachY = 6): string => {
  const jx = () => (random() * reachX).toFixed(1)
  const jy = () => (random() * reachY).toFixed(1)
  const points: readonly (readonly [string | number, string | number])[] = [
    [jx(), jy()],
    [22, jy()],
    [48, jy()],
    [76, jy()],
    [100, jy()],
    [100 - Number(jx()), 50],
    [100, 100 - Number(jy())],
    [70, 100 - Number(jy())],
    [40, 100 - Number(jy())],
    [12, 100 - Number(jy())],
    [0, 100 - Number(jy())],
    [jx(), 55],
  ]
  return `polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(',')})`
}

const CYCLE: readonly CutStyle[] = ['slab', 'type', 'hand', 'slab']

/**
 * A token made only of punctuation (`: ; ! ? »`) belongs to the word before it, and an opening `«`
 * to the word after it, with a no-break space between: a mark never gets a paper scrap of its own.
 * Only regular spaces split the title, so a no-break space the host typed stays where it is.
 */
const gluePunctuation = (tokens: readonly string[]): string[] => {
  const out: string[] = []
  let pending = ''
  for (const token of tokens) {
    if (/^[«]+$/.test(token)) {
      pending += token + ' '
    } else if (/^[:;!?»….,]+$/.test(token) && out.length > 0) {
      out[out.length - 1] += ' ' + token
    } else {
      out.push(pending + token)
      pending = ''
    }
  }
  if (pending !== '') out.push(pending.trim())
  return out
}

/**
 * The title of Fanzine as cut-out words, seeded by the title itself (the same title is always the
 * same collage). A word with a digit is black and solid; the others cycle through slab, typewriter
 * and marker. `band` is the torn edge of the typed strip, drawn after the words from the same seed.
 */
export const fanzineCut = (
  title: string,
): { readonly words: readonly CutWord[]; readonly band: string } => {
  const random = rngOf(`fanzine:${title}`)
  const words = gluePunctuation(title.split(/[ \t\r\n]+/).filter((word) => word !== '')).map(
    (text, index): CutWord => {
      const style: CutStyle = /\d/.test(text) ? 'solid' : (CYCLE[index % 4] ?? 'slab')
      const rotate = Number((random() * 3 - 1.5).toFixed(2))
      const lift = Number((random() * 0.12 - 0.06).toFixed(3))
      return { text, style, rotate, lift, clip: tornEdge(random) }
    },
  )
  // The strip carries four lines of text: its edge may only nick its padding.
  return { words, band: tornEdge(random, 5, 2.5) }
}
