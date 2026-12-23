import type { EventLanguage } from '../events/eventLanguage'

/** Spec 53, P10: the words of the day's timeline (the `contents` and `stats` pages). */
export interface DayTexts {
  readonly title: string
  /** The heading when the party runs over several days. */
  readonly days: string
  /** One sentence of figures; a figure of zero is left out. */
  readonly sentence: (figures: {
    readonly photos: number
    readonly guests: number
    readonly hearts: number
    readonly messages: number
  }) => string
  readonly page: (page: number) => string
  readonly midnight: string
}

/** "a, b and c." */
const listed = (parts: readonly string[], and: string): string =>
  parts.length < 2
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]!}`

type Words = readonly [one: string, many: string]

const sentenceOf =
  (
    words: { readonly photos: Words; readonly hearts: Words; readonly messages: Words },
    by: (guests: number) => string,
    and: string,
  ): DayTexts['sentence'] =>
  ({ photos, guests, hearts, messages }) => {
    const count = (n: number, [one, many]: Words): string => `${n}\u00a0${n === 1 ? one : many}`
    const first = count(photos, words.photos) + (guests > 0 ? ` ${by(guests)}` : '')
    return `${listed(
      [
        first,
        ...(hearts > 0 ? [count(hearts, words.hearts)] : []),
        ...(messages > 0 ? [count(messages, words.messages)] : []),
      ],
      and,
    )}.`
  }

export const BOOK_DAY_TEXTS: Readonly<Record<EventLanguage, DayTexts>> = {
  fr: {
    title: 'La journée',
    days: 'La fête',
    sentence: sentenceOf(
      { photos: ['photo', 'photos'], hearts: ['cœur', 'cœurs'], messages: ['mot', 'mots'] },
      (n) => `par ${n}\u00a0${n === 1 ? 'invité' : 'invités'}`,
      'et',
    ),
    page: (n) => `page ${n}`,
    midnight: 'minuit',
  },
  de: {
    title: 'Der Tag',
    days: 'Das Fest',
    sentence: sentenceOf(
      {
        photos: ['Foto', 'Fotos'],
        hearts: ['Herz', 'Herzen'],
        messages: ['Nachricht', 'Nachrichten'],
      },
      (n) => `von ${n}\u00a0${n === 1 ? 'Gast' : 'Gästen'}`,
      'und',
    ),
    page: (n) => `Seite ${n}`,
    midnight: '0 Uhr',
  },
  en: {
    title: 'The day',
    days: 'The celebration',
    sentence: sentenceOf(
      {
        photos: ['photo', 'photos'],
        hearts: ['heart', 'hearts'],
        messages: ['message', 'messages'],
      },
      (n) => `by ${n}\u00a0${n === 1 ? 'guest' : 'guests'}`,
      'and',
    ),
    page: (n) => `page ${n}`,
    midnight: 'midnight',
  },
  es: {
    title: 'El día',
    days: 'La fiesta',
    sentence: sentenceOf(
      {
        photos: ['foto', 'fotos'],
        hearts: ['corazón', 'corazones'],
        messages: ['mensaje', 'mensajes'],
      },
      (n) => `de ${n}\u00a0${n === 1 ? 'invitado' : 'invitados'}`,
      'y',
    ),
    page: (n) => `página ${n}`,
    midnight: '0 h',
  },
  it: {
    title: 'La giornata',
    days: 'La festa',
    sentence: sentenceOf(
      { photos: ['foto', 'foto'], hearts: ['cuore', 'cuori'], messages: ['messaggio', 'messaggi'] },
      (n) => `di ${n}\u00a0${n === 1 ? 'invitato' : 'invitati'}`,
      'e',
    ),
    page: (n) => `pagina ${n}`,
    midnight: '0:00',
  },
  nl: {
    title: 'De dag',
    days: 'Het feest',
    sentence: sentenceOf(
      {
        photos: ['foto', 'foto’s'],
        hearts: ['hartje', 'hartjes'],
        messages: ['berichtje', 'berichtjes'],
      },
      (n) => `van ${n}\u00a0${n === 1 ? 'gast' : 'gasten'}`,
      'en',
    ),
    page: (n) => `pagina ${n}`,
    midnight: '0 uur',
  },
  pt: {
    title: 'O dia',
    days: 'A festa',
    sentence: sentenceOf(
      {
        photos: ['foto', 'fotos'],
        hearts: ['coração', 'corações'],
        messages: ['mensagem', 'mensagens'],
      },
      (n) => `de ${n}\u00a0${n === 1 ? 'convidado' : 'convidados'}`,
      'e',
    ),
    page: (n) => `página ${n}`,
    midnight: '0h',
  },
}
