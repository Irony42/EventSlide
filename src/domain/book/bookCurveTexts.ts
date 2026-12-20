import type { EventLanguage } from '../events/eventLanguage'
import { BOOK_TEXTS } from './bookTexts'
import { formatClock } from './bookTime'

/** A space that never breaks a line: a clock reading or a count stays on one line in its box. */
const NBSP = '\u00a0'
export const tight = (text: string): string => text.replaceAll(' ', NBSP)

/** The width of one bar of the curve: a quarter of an hour, or an hour when the evening runs over three days. */
export type CurveUnit = 15 | 60

/**
 * The words of the evening's curve (spec 49, PR 5), by language. None is a guest's: a figure and a clock reading
 * come from the plan, the rest is written here.
 */
export interface CurveTexts {
  readonly title: string
  /** "Photos received every quarter of an hour, from 8:00 PM to 1:00 AM". */
  readonly subtitle: (unit: CurveUnit, from: string, to: string) => string
  /** The line under the chart: the peak and the total. */
  readonly caption: (unit: CurveUnit, time: string, peak: string, total: string) => string
  /** The label of an hour on the axis: "22 h", "10 PM". */
  readonly tick: (hour: number) => string
  /** The text a screen reader says for the chart. */
  readonly label: (unit: CurveUnit, time: string, peak: string) => string
}

const PM = (hour: number): string =>
  `${hour % 12 === 0 ? 12 : hour % 12}${NBSP}${hour < 12 ? 'AM' : 'PM'}`

export const CURVE_TEXTS: Readonly<Record<EventLanguage, CurveTexts>> = {
  fr: {
    title: 'La courbe de la soirée',
    subtitle: (unit, from, to) =>
      `Photos reçues ${unit === 15 ? 'par quart d’heure' : 'par heure'}, de ${from} à ${to}`,
    caption: (unit, time, peak, total) =>
      `Le pic\u00a0: ${time}, ${peak} en ${unit === 15 ? 'un quart d’heure' : 'une heure'}. Au total, ${total}.`,
    tick: (hour) => `${hour}${NBSP}h`,
    label: (unit, time, peak) =>
      `Photos ${unit === 15 ? 'par quart d’heure' : 'par heure'}, pic à ${time} avec ${peak}`,
  },
  en: {
    title: 'The curve of the evening',
    subtitle: (unit, from, to) =>
      `Photos received ${unit === 15 ? 'every quarter hour' : 'every hour'}, from ${from} to ${to}`,
    caption: (unit, time, peak, total) =>
      `The peak: ${time}, ${peak} in ${unit === 15 ? 'a quarter of an hour' : 'one hour'}. ${total} in all.`,
    tick: PM,
    label: (unit, time, peak) =>
      `Photos ${unit === 15 ? 'per quarter hour' : 'per hour'}, peaking at ${time} with ${peak}`,
  },
  de: {
    title: 'Die Kurve des Abends',
    subtitle: (unit, from, to) =>
      `Fotos pro ${unit === 15 ? 'Viertelstunde' : 'Stunde'}, von ${from} bis ${to}`,
    caption: (unit, time, peak, total) =>
      `Der Höhepunkt: ${time}, ${peak} in ${unit === 15 ? 'einer Viertelstunde' : 'einer Stunde'}. Insgesamt ${total}.`,
    tick: (hour) => `${hour}${NBSP}Uhr`,
    label: (unit, time, peak) =>
      `Fotos ${unit === 15 ? 'pro Viertelstunde' : 'pro Stunde'}, Höhepunkt um ${time} mit ${peak}`,
  },
  es: {
    title: 'La curva de la velada',
    subtitle: (unit, from, to) =>
      `Fotos recibidas ${unit === 15 ? 'cada cuarto de hora' : 'cada hora'}, de ${from} a ${to}`,
    caption: (unit, time, peak, total) =>
      `El pico: ${time}, ${peak} en ${unit === 15 ? 'un cuarto de hora' : 'una hora'}. En total, ${total}.`,
    tick: (hour) => `${hour}${NBSP}h`,
    label: (unit, time, peak) =>
      `Fotos ${unit === 15 ? 'por cuarto de hora' : 'por hora'}, pico a las ${time} con ${peak}`,
  },
  it: {
    title: 'La curva della serata',
    subtitle: (unit, from, to) =>
      `Foto ricevute ${unit === 15 ? 'ogni quarto d’ora' : 'ogni ora'}, dalle ${from} alle ${to}`,
    caption: (unit, time, peak, total) =>
      `Il picco: ${time}, ${peak} in ${unit === 15 ? 'un quarto d’ora' : 'un’ora'}. In tutto, ${total}.`,
    tick: (hour) => `${hour}:00`,
    label: (unit, time, peak) =>
      `Foto ${unit === 15 ? 'per quarto d’ora' : 'per ora'}, picco alle ${time} con ${peak}`,
  },
  nl: {
    title: 'De avondcurve',
    subtitle: (unit, from, to) =>
      `Foto’s per ${unit === 15 ? 'kwartier' : 'uur'}, van ${from} tot ${to}`,
    caption: (unit, time, peak, total) =>
      `De piek: ${time}, ${peak} in ${unit === 15 ? 'een kwartier' : 'een uur'}. In totaal ${total}.`,
    tick: (hour) => `${hour}${NBSP}u`,
    label: (unit, time, peak) =>
      `Foto’s ${unit === 15 ? 'per kwartier' : 'per uur'}, piek om ${time} met ${peak}`,
  },
  pt: {
    title: 'A curva da noite',
    subtitle: (unit, from, to) =>
      `Fotos recebidas ${unit === 15 ? 'a cada quarto de hora' : 'a cada hora'}, das ${from} às ${to}`,
    caption: (unit, time, peak, total) =>
      `O pico: ${time}, ${peak} em ${unit === 15 ? 'um quarto de hora' : 'uma hora'}. No total, ${total}.`,
    tick: (hour) => `${hour}h`,
    label: (unit, time, peak) =>
      `Fotos ${unit === 15 ? 'por quarto de hora' : 'por hora'}, pico às ${time} com ${peak}`,
  },
}

/** A clock reading that stays on one line. */
export const clockOf = (hour: number, minute: number, language: EventLanguage): string =>
  tight(formatClock(hour, minute, language))

/** "41 photos" without a break. */
export const photosOf = (count: number, language: EventLanguage): string =>
  tight(BOOK_TEXTS[language].photoCount(count))
