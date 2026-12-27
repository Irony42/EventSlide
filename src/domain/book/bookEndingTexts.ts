import type { EventLanguage } from '../events/eventLanguage'

/** The words of the two last pages (spec 53, P8), by language. */
export interface EndingTexts {
  /** The guests the list does not name (no first name, or one the fonts do not carry), said last. */
  readonly others: (count: number) => string
  /** Under the photograph that closes the book; `author` is `null` when names are off or the guest has none. */
  readonly lastPhoto: (author: string | null, time: string) => string
}

/** "a la 1:18" and "à 1h18": Spanish and Portuguese say the first hour in the singular. */
const isFirstHour = (time: string): boolean => /^0?1\D/.test(time)

export const ENDING_TEXTS: Readonly<Record<EventLanguage, EndingTexts>> = {
  fr: {
    others: (n) => (n === 1 ? 'un autre invité' : `${n} autres invités`),
    lastPhoto: (author, time) =>
      author === null
        ? `La dernière photo, à ${time}`
        : `La dernière photo, par ${author} à ${time}`,
  },
  de: {
    others: (n) => (n === 1 ? 'ein weiterer Gast' : `${n} weitere Gäste`),
    lastPhoto: (author, time) =>
      author === null
        ? `Das letzte Foto, um ${time} Uhr`
        : `Das letzte Foto, von ${author} um ${time} Uhr`,
  },
  en: {
    others: (n) => (n === 1 ? 'one other guest' : `${n} other guests`),
    lastPhoto: (author, time) =>
      author === null ? `The last photo, at ${time}` : `The last photo, by ${author} at ${time}`,
  },
  es: {
    others: (n) => (n === 1 ? 'otro invitado' : `otros ${n} invitados`),
    lastPhoto: (author, time) => {
      const at = `${isFirstHour(time) ? 'a la' : 'a las'} ${time}`
      return author === null ? `La última foto, ${at}` : `La última foto, de ${author} ${at}`
    },
  },
  it: {
    others: (n) => (n === 1 ? 'un altro invitato' : `altri ${n} invitati`),
    lastPhoto: (author, time) => {
      const at = isFirstHour(time) ? `all’${time}` : `alle ${time}`
      return author === null ? `L’ultima foto, ${at}` : `L’ultima foto, di ${author} ${at}`
    },
  },
  nl: {
    others: (n) => (n === 1 ? 'nog een gast' : `nog ${n} gasten`),
    lastPhoto: (author, time) =>
      author === null
        ? `De laatste foto, om ${time}`
        : `De laatste foto, door ${author} om ${time}`,
  },
  pt: {
    others: (n) => (n === 1 ? 'outro convidado' : `outros ${n} convidados`),
    lastPhoto: (author, time) => {
      const at = `${isFirstHour(time) ? 'à' : 'às'} ${time}`
      return author === null ? `A última foto, ${at}` : `A última foto, de ${author} ${at}`
    },
  },
}
