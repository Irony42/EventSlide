import type { RsvpFormInput } from '../api/client/invite'

/**
 * The host's questions and menus as data (spec 30, lot 2, no React): how a typed list becomes the
 * list the server takes. **The server judges every value** (2 to 6 menus, 3 questions, the lengths);
 * this only reads lines and keeps the ids of the questions already saved.
 */

export const QUESTIONS_MAX = 3
export const MOMENTS_MAX = 4

/** A question as the panel holds it: `id` is `''` until the server has given it one. */
export interface QuestionDraft {
  readonly id: string
  readonly label: string
  readonly kind: 'text' | 'choice'
  readonly options?: readonly string[]
}

/**
 * A moment as the panel holds it: `id` is `''` until the server has given it one. Its programme
 * (spec 33) rides along, so renaming a moment never drops its day, its hour or its place.
 */
export interface MomentDraft {
  readonly id: string
  readonly label: string
  readonly day?: number
  readonly time?: string
  readonly place?: string
}

/**
 * The list the server takes: an existing moment keeps its id, a new one has none, and every part
 * of its programme is sent as it is (an absent part is sent as `null`, which the server stores as
 * nothing).
 */
export const momentsInput = (
  moments: readonly MomentDraft[],
): NonNullable<NonNullable<RsvpFormInput['form']>['moments']> =>
  moments.map((moment) => ({
    ...(moment.id === '' ? {} : { id: moment.id }),
    label: moment.label,
    day: moment.day ?? null,
    time: moment.time ?? null,
    place: moment.place ?? null,
  }))

/** A moment with one part of its programme set, or cleared when the value is empty. */
export const withSchedule = (
  moment: MomentDraft,
  part: 'day' | 'time' | 'place',
  value: number | string,
): MomentDraft => {
  const { [part]: _dropped, ...rest } = moment
  const cleaned = typeof value === 'string' ? value.trim() : value
  return cleaned === '' || cleaned === 0 ? rest : { ...rest, [part]: cleaned }
}

/** The non-empty lines of a text, each trimmed: "one per line". */
export const linesOf = (raw: string): readonly string[] =>
  raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

/** The list the server takes: an existing question keeps its id, a new one has none and gets it there. */
export const questionsInput = (
  questions: readonly QuestionDraft[],
): NonNullable<NonNullable<RsvpFormInput['form']>['questions']> =>
  questions.map((question) => ({
    ...(question.id === '' ? {} : { id: question.id }),
    label: question.label,
    kind: question.kind,
    ...(question.kind === 'choice' ? { options: question.options ?? [] } : {}),
  }))
