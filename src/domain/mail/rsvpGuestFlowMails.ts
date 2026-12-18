import type { ClientLocale } from '../clients/clientLocale'
import type { SlotsFreed } from '../guestMail/slotsFreed'
import { toSingleLine } from '../shared/plainText'
import type { EmailAddress } from '../users/emailAddress'
import type { OutgoingMail } from './outgoingMail'

/**
 * H1 and H2 (spec 45, section 3.2), the two notices of the `rsvp` family that tell a host about the guests' replies as they
 * come: **H1**, a place was freed while replies wait for one, and **H2**, the first reply of a guest arrived (and the daily
 * summary exists). Same shape as R3 to R5 (`rsvpFamilyMails.ts`): **figures only**, the event's name folded to one line, one
 * link, and a last line, without a link, saying where the family is switched off. Plain text, seven languages. Nothing a
 * guest typed is ever in them.
 *
 * Pure: a function of its arguments.
 */

/** A real no-break space, for the French spacing before `:` `;` `?` `!` and inside « ». */
const NBSP = String.fromCharCode(160)

interface Words {
  readonly greeting: string
  readonly freedSubject: (name: string) => string
  /** `free` places, `waiting` replies waiting, `fitting` of them that fit in those places. */
  readonly freedBody: (free: number, waiting: number, fitting: number) => string
  readonly freedOpen: string
  readonly firstSubject: (name: string) => string
  readonly firstBody: (name: string) => string
  readonly firstDigest: string
  readonly open: string
  readonly footer: string
}

const one = (n: number, singular: string, plural: string): string => (n === 1 ? singular : plural)

const WORDS: Readonly<Record<ClientLocale, Words>> = {
  fr: {
    greeting: 'Bonjour,',
    freedSubject: (name) => `Une place s’est libérée pour «${NBSP}${name}${NBSP}»`,
    freedBody: (free, waiting, fitting) =>
      `${free} ${one(free, 'place libre', 'places libres')}, ${waiting} ${one(waiting, 'réponse en attente', 'réponses en attente')} dont ${fitting} ${one(fitting, 'tient', 'tiennent')} dans ${one(free, 'cette place', 'ces places')}.`,
    freedOpen: `Les réponses en attente${NBSP}:`,
    firstSubject: (name) => `Première réponse à «${NBSP}${name}${NBSP}»`,
    firstBody: (name) => `Votre première réponse est arrivée pour «${NBSP}${name}${NBSP}».`,
    firstDigest: `Un résumé quotidien des réponses existe${NBSP}: il se coche sur la page des réponses.`,
    open: `Les réponses${NBSP}:`,
    footer: `Pour ne plus recevoir ces e-mails${NBSP}: menu du compte, Sécurité et e-mails.`,
  },
  en: {
    greeting: 'Hello,',
    freedSubject: (name) => `A place has opened up for "${name}"`,
    freedBody: (free, waiting, fitting) =>
      `${free} ${one(free, 'place free', 'places free')}, ${waiting} ${one(waiting, 'reply waiting', 'replies waiting')}, ${fitting} of which ${one(fitting, 'fits', 'fit')} in ${one(free, 'that place', 'those places')}.`,
    freedOpen: 'The replies on the waiting list:',
    firstSubject: (name) => `First reply to "${name}"`,
    firstBody: (name) => `Your first reply has arrived for "${name}".`,
    firstDigest: 'A daily summary of the replies exists: tick it on the replies page.',
    open: 'The replies:',
    footer: 'To stop receiving these e-mails: account menu, Security and e-mails.',
  },
  de: {
    greeting: 'Guten Tag,',
    freedSubject: (name) => `Ein Platz ist frei geworden für „${name}“`,
    freedBody: (free, waiting, fitting) =>
      `${free} ${one(free, 'Platz frei', 'Plätze frei')}, ${waiting} ${one(waiting, 'Antwort wartet', 'Antworten warten')}, davon ${one(fitting, 'passt', 'passen')} ${fitting} in ${one(free, 'diesen Platz', 'diese Plätze')}.`,
    freedOpen: 'Die wartenden Antworten:',
    firstSubject: (name) => `Erste Antwort auf „${name}“`,
    firstBody: (name) => `Ihre erste Antwort für „${name}“ ist eingetroffen.`,
    firstDigest:
      'Es gibt eine tägliche Zusammenfassung der Antworten: Sie lässt sich auf der Seite der Antworten ankreuzen.',
    open: 'Die Antworten:',
    footer: 'Um diese E-Mails nicht mehr zu erhalten: Kontomenü, Sicherheit und E-Mails.',
  },
  es: {
    greeting: 'Hola,',
    freedSubject: (name) => `Se ha liberado una plaza para «${name}»`,
    freedBody: (free, waiting, fitting) =>
      `${free} ${one(free, 'plaza libre', 'plazas libres')}, ${waiting} ${one(waiting, 'respuesta en espera', 'respuestas en espera')}, de las cuales ${fitting} ${one(fitting, 'cabe', 'caben')} en ${one(free, 'esa plaza', 'esas plazas')}.`,
    freedOpen: 'Las respuestas en espera:',
    firstSubject: (name) => `Primera respuesta a «${name}»`,
    firstBody: (name) => `Ha llegado su primera respuesta para «${name}».`,
    firstDigest:
      'Existe un resumen diario de las respuestas: se marca en la página de las respuestas.',
    open: 'Las respuestas:',
    footer: 'Para no recibir estos correos: menú de la cuenta, Seguridad y correos.',
  },
  it: {
    greeting: 'Buongiorno,',
    freedSubject: (name) => `Si è liberato un posto per «${name}»`,
    freedBody: (free, waiting, fitting) =>
      `${free} ${one(free, 'posto libero', 'posti liberi')}, ${waiting} ${one(waiting, 'risposta in attesa', 'risposte in attesa')}, di cui ${fitting} ${one(fitting, 'ci sta', 'ci stanno')} in ${one(free, 'quel posto', 'quei posti')}.`,
    freedOpen: 'Le risposte in attesa:',
    firstSubject: (name) => `Prima risposta a «${name}»`,
    firstBody: (name) => `È arrivata la sua prima risposta per «${name}».`,
    firstDigest:
      'Esiste un riepilogo giornaliero delle risposte: si attiva dalla pagina delle risposte.',
    open: 'Le risposte:',
    footer: 'Per non ricevere più queste e-mail: menu dell’account, Sicurezza ed e-mail.',
  },
  nl: {
    greeting: 'Goedendag,',
    freedSubject: (name) => `Er is een plek vrijgekomen voor “${name}”`,
    freedBody: (free, waiting, fitting) =>
      `${free} ${one(free, 'plek vrij', 'plekken vrij')}, ${waiting} ${one(waiting, 'antwoord wacht', 'antwoorden wachten')}, waarvan ${fitting} in ${one(free, 'die plek', 'die plekken')} ${one(fitting, 'past', 'passen')}.`,
    freedOpen: 'De wachtende antwoorden:',
    firstSubject: (name) => `Eerste antwoord op “${name}”`,
    firstBody: (name) => `Uw eerste antwoord voor “${name}” is binnen.`,
    firstDigest:
      'Er bestaat een dagelijks overzicht van de antwoorden: u vinkt het aan op de pagina met antwoorden.',
    open: 'De antwoorden:',
    footer: 'Om deze e-mails niet meer te ontvangen: accountmenu, Beveiliging en e-mails.',
  },
  pt: {
    greeting: 'Olá,',
    freedSubject: (name) => `Libertou-se uma vaga para “${name}”`,
    freedBody: (free, waiting, fitting) =>
      `${free} ${one(free, 'vaga livre', 'vagas livres')}, ${waiting} ${one(waiting, 'resposta em espera', 'respostas em espera')}, das quais ${fitting} ${one(fitting, 'cabe', 'cabem')} em ${one(free, 'essa vaga', 'essas vagas')}.`,
    freedOpen: 'As respostas em espera:',
    firstSubject: (name) => `Primeira resposta a “${name}”`,
    firstBody: (name) => `Chegou a sua primeira resposta para “${name}”.`,
    firstDigest: 'Existe um resumo diário das respostas: marca-se na página das respostas.',
    open: 'As respostas:',
    footer: 'Para deixar de receber estes e-mails: menu da conta, Segurança e e-mails.',
  },
}

interface Base {
  readonly to: EmailAddress
  readonly locale: ClientLocale
  /** The event's name, as the host typed it. */
  readonly eventName: string
  /** The page the mail points at, absolute. */
  readonly pageUrl: string
}

const mailOf = (
  to: EmailAddress,
  subject: string,
  lines: readonly string[],
  words: Words,
): OutgoingMail => ({
  to,
  subject,
  text: [words.greeting, '', ...lines, '', words.footer, '', 'EventSlide', ''].join('\n'),
})

/** H1, a place was freed and at least one waiting reply fits in it. Three numbers, no name. */
export const rsvpFreedMail = ({
  to,
  locale,
  eventName,
  pageUrl,
  found,
}: Base & { readonly found: SlotsFreed }): OutgoingMail => {
  const words = WORDS[locale]
  return mailOf(
    to,
    words.freedSubject(toSingleLine(eventName)),
    [words.freedBody(found.free, found.waiting, found.fitting), '', words.freedOpen, pageUrl],
    words,
  )
}

/** H2, the first reply of a guest, and the daily summary that exists. */
export const rsvpFirstMail = ({ to, locale, eventName, pageUrl }: Base): OutgoingMail => {
  const words = WORDS[locale]
  const name = toSingleLine(eventName)
  return mailOf(
    to,
    words.firstSubject(name),
    [words.firstBody(name), words.firstDigest, '', words.open, pageUrl],
    words,
  )
}

/** The replies page filtered on the waiting list (H1's link). */
export const rsvpWaitlistPageUrl = (publicUrl: string, slug: string): string =>
  `${publicUrl}/admin/events/${encodeURIComponent(slug)}/rsvps?tab=waitlist`
