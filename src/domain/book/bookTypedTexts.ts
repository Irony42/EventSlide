import { type EventLanguage } from '../events/eventLanguage'
import { localParts } from './bookTime'

/**
 * The few words of the covers and chapter openers the host may choose (spec 49, PR 2), by language: the school-notebook
 * cover (`cahier`) and the suffix after the giant hour of the `hour` opener. A figure, a title and a name come from the
 * plan; none of these words is a guest's.
 */
export interface TypedTexts {
  /** The cahier's header, and the value of its subject line: "Les photos de la soirée". */
  readonly cahierHeader: string
  readonly cahierName: string
  readonly cahierSubject: string
  readonly cahierYear: string
  /** After the giant hour of a chapter ("21 h"): small, in the accent colour. May be empty. */
  readonly hourSuffix: string
}

export const TYPED_TEXTS: Readonly<Record<EventLanguage, TypedTexts>> = {
  fr: {
    cahierHeader: 'Les photos de la soirée',
    cahierName: 'Nom',
    cahierSubject: 'Matière',
    cahierYear: 'Année',
    hourSuffix: '\u00a0h',
  },
  en: {
    cahierHeader: 'The photos of the evening',
    cahierName: 'Name',
    cahierSubject: 'Subject',
    cahierYear: 'Year',
    hourSuffix: ':00',
  },
  de: {
    cahierHeader: 'Die Fotos des Abends',
    cahierName: 'Name',
    cahierSubject: 'Fach',
    cahierYear: 'Jahr',
    hourSuffix: '\u00a0Uhr',
  },
  es: {
    cahierHeader: 'Las fotos de la velada',
    cahierName: 'Nombre',
    cahierSubject: 'Asignatura',
    cahierYear: 'Año',
    hourSuffix: '\u00a0h',
  },
  it: {
    cahierHeader: 'Le foto della serata',
    cahierName: 'Nome',
    cahierSubject: 'Materia',
    cahierYear: 'Anno',
    hourSuffix: ':00',
  },
  nl: {
    cahierHeader: 'De foto’s van de avond',
    cahierName: 'Naam',
    cahierSubject: 'Vak',
    cahierYear: 'Jaar',
    hourSuffix: '\u00a0uur',
  },
  pt: {
    cahierHeader: 'As fotos da noite',
    cahierName: 'Nome',
    cahierSubject: 'Matéria',
    cahierYear: 'Ano',
    hourSuffix: '\u00a0h',
  },
}

/** The hour (00 to 23, two digits) a chapter starts at, in the book's time zone: the giant figure of the `hour` opener. */
export const chapterHourOf = (startMs: number, timeZone: string): string =>
  String(localParts(startMs, timeZone).hour).padStart(2, '0')

/** The year the evening happened in, in the book's time zone: the cahier's last line. */
export const yearOf = (ms: number, timeZone: string): string =>
  String(new Date(localParts(ms, timeZone).dayNumber * 86_400_000).getUTCFullYear())
