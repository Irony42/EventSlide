import type { EventLanguage } from '../events/eventLanguage'

/** The words of the two last pages (spec 53, P8), by language. */
export interface EndingTexts {
  /** The guests of the list who gave no first name, said last. */
  readonly unnamed: (count: number) => string
  /** Under the photograph that closes the book; `author` is `null` when names are off or the guest has none. */
  readonly lastPhoto: (author: string | null, time: string) => string
}

/** "a la 1:18" and "à 1h18": Spanish and Portuguese say the first hour in the singular. */
const isFirstHour = (time: string): boolean => /^0?1\D/.test(time)

export const ENDING_TEXTS: Readonly<Record<EventLanguage, EndingTexts>> = {
  fr: {
    unnamed: (n) => (n === 1 ? 'un invité sans prénom' : `${n} invités sans prénom`),
    lastPhoto: (author, time) =>
      author === null
        ? `La dernière photo, à ${time}`
        : `La dernière photo, par ${author} à ${time}`,
  },
  de: {
    unnamed: (n) => (n === 1 ? 'ein Gast ohne Vornamen' : `${n} Gäste ohne Vornamen`),
    lastPhoto: (author, time) =>
      author === null
        ? `Das letzte Foto, um ${time} Uhr`
        : `Das letzte Foto, von ${author} um ${time} Uhr`,
  },
  en: {
    unnamed: (n) => (n === 1 ? 'one guest without a name' : `${n} guests without a name`),
    lastPhoto: (author, time) =>
      author === null ? `The last photo, at ${time}` : `The last photo, by ${author} at ${time}`,
  },
  es: {
    unnamed: (n) => (n === 1 ? 'un invitado sin nombre' : `${n} invitados sin nombre`),
    lastPhoto: (author, time) => {
      const at = `${isFirstHour(time) ? 'a la' : 'a las'} ${time}`
      return author === null ? `La última foto, ${at}` : `La última foto, de ${author} ${at}`
    },
  },
  it: {
    unnamed: (n) => (n === 1 ? 'un invitato senza nome' : `${n} invitati senza nome`),
    lastPhoto: (author, time) => {
      const at = isFirstHour(time) ? `all’${time}` : `alle ${time}`
      return author === null ? `L’ultima foto, ${at}` : `L’ultima foto, di ${author} ${at}`
    },
  },
  nl: {
    unnamed: (n) => (n === 1 ? 'een gast zonder voornaam' : `${n} gasten zonder voornaam`),
    lastPhoto: (author, time) =>
      author === null
        ? `De laatste foto, om ${time}`
        : `De laatste foto, door ${author} om ${time}`,
  },
  pt: {
    unnamed: (n) => (n === 1 ? 'um convidado sem nome' : `${n} convidados sem nome`),
    lastPhoto: (author, time) => {
      const at = `${isFirstHour(time) ? 'à' : 'às'} ${time}`
      return author === null ? `A última foto, ${at}` : `A última foto, de ${author} ${at}`
    },
  },
}
