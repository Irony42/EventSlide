import type { ClientLocale } from '../clients/clientLocale'
import type { GuestInviteContent } from '../guestInvites/guestInviteContent'
import type { GuestRsvp, RsvpAnswer } from '../guestRsvps/rsvp'
import { guestMailSafeLine } from '../guestMail/guestMailSafeLine'
import { DEFAULT_NOTICE_TIME_ZONE, usableTimeZone } from '../notices/quietHours'
import { withFrenchFirst } from '../shared/frenchFirst'
import type { EmailAddress } from '../users/emailAddress'
import type { OutgoingMail } from './outgoingMail'

/**
 * The nine mails a guest who gave an address receives (spec 45, section 8): G1 `receipt`, G2 `recover`, G3 `promoted`, G4
 * `changed`, G5 `eve`, G6 `maybeNudge`, G7 `album`, G8 `cancelled`, G8b `restored`. Plain text, seven languages (the
 * invitation's own), the invitation's tone: « vous », short sentences, no exclamation mark, signed "EventSlide, pour <title>".
 *
 * **A template receives {@link GuestMailFacts} and nothing wider.** Nothing a guest typed (name, companions, diet,
 * message, answers to the questions, the word of an absent guest) is in it, and of what the host typed only the title and
 * the venue's name, each **one line, 80 characters, `null` when it holds a web address or a phone number** (`guestMailSafeLine`): never the
 * postal address, the programme or the host's word. The form is public, an address may be typed by a third party, and a host
 * who signed up alone must not make our relay carry a text of their choosing. Every fact is built by {@link guestMailBase}
 * and {@link receiptDetails}, so the filtering is not the caller's to remember.
 *
 * Every mail ends with why it is received and the link to stop it, and carries **two links** (the action and "stop"), plus
 * a `List-Unsubscribe` when the box is served over https. Pure: a function of its arguments.
 */

/** A real no-break space, for the French spacing before `:` `;` `?` and inside « ». */
const NBSP = String.fromCharCode(160)

/** The party's start as a guest reads it: the day and the hour, in the invitation's zone and language. */
export interface GuestMailWhen {
  readonly day: string
  /** `null` while no hour is known (spec 54): the mail then says the day alone. */
  readonly time: string | null
}

interface Common {
  readonly locale: ClientLocale
  /** One filtered line, or `null`: the mail then says "your invitation". */
  readonly title: string | null
  /** One filtered line, or `null`: the mail then leaves the venue out. */
  readonly venueName: string | null
  readonly when: GuestMailWhen
  /** The invitation's public page, `/i/<invite>`. */
  readonly pageUrl: string
  /** The page where "stop" is a button (`/i/<invite>/stop#s=<stop token>`). */
  readonly stopUrl: string
  /** `POST /api/i/mail-stop/<stop token>`, for `List-Unsubscribe`: `null` unless the box is served over https. */
  readonly unsubscribeUrl: string | null
}

export type GuestMailFacts = Common &
  (
    | {
        readonly kind: 'receipt'
        readonly answer: RsvpAnswer
        /** How many people the reply stands for (`yes`, `maybe`, `waitlist`); not told for a `no`. */
        readonly people: number
        /** `/i/<invite>#r=<token>`, or the household's own link: the one link that edits the reply. */
        readonly editUrl: string
      }
    | { readonly kind: 'recover'; readonly links: readonly string[] }
    | { readonly kind: 'promoted' }
    | {
        readonly kind: 'changed'
        /** Set when the day or the hour changed: the new one. */
        readonly newWhen: GuestMailWhen | null
        readonly venueChanged: boolean
        readonly addressChanged: boolean
        /** The venue's name or the address was **cleared**: the mail says it is no longer announced, not that it is on the page. */
        readonly venueRemoved?: boolean
        readonly addressRemoved?: boolean
      }
    | { readonly kind: 'eve'; readonly evening: boolean }
    | { readonly kind: 'maybeNudge'; readonly deadline: string }
    | {
        readonly kind: 'album'
        readonly galleryUrl: string
        readonly endsOn: string | null
        readonly protectedByPassword: boolean
      }
    | { readonly kind: 'cancelled' }
    | { readonly kind: 'restored' }
  )

interface Words {
  readonly greeting: string
  readonly yourInvitation: string
  readonly quote: (text: string) => string
  readonly signature: (label: string) => string
  readonly footer: (stopUrl: string) => readonly string[]
  readonly answers: Readonly<Record<RsvpAnswer, string>>
  readonly people: (n: number) => string
  readonly whenLine: (when: GuestMailWhen) => string
  readonly venueLine: (venue: string) => string
  readonly receiptSubject: string
  readonly receiptIntro: (answer: string, people: string) => string
  readonly receiptEdit: string
  readonly recoverSubject: string
  readonly recoverIntro: (n: number) => string
  readonly recoverNote: (n: number) => string
  readonly promotedSubject: string
  readonly promotedIntro: string
  readonly promotedPage: string
  readonly changedSubject: string
  readonly changedIntro: string
  readonly newWhenLine: (when: GuestMailWhen) => string
  readonly newVenueLine: (venue: string) => string
  readonly venueChangedLine: string
  readonly addressChangedLine: string
  readonly venueRemovedLine: string
  readonly addressRemovedLine: string
  readonly changedPage: string
  readonly eveSubject: (evening: boolean) => string
  readonly evePage: string
  readonly nudgeSubject: (deadline: string) => string
  readonly nudgeIntro: (deadline: string) => string
  readonly nudgePage: string
  readonly albumSubject: string
  readonly albumIntro: string
  readonly albumUntil: (day: string) => string
  readonly albumPassword: string
  readonly cancelledSubject: (day: string) => string
  readonly cancelledPage: string
  readonly restoredSubject: (day: string) => string
  readonly restoredIntro: (day: string) => string
  readonly restoredPage: string
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many)

const WORDS: Readonly<Record<ClientLocale, Words>> = {
  fr: {
    greeting: 'Bonjour,',
    yourInvitation: 'votre invitation',
    quote: (t) => `«${NBSP}${t}${NBSP}»`,
    signature: (label) => `EventSlide, pour ${label}`,
    footer: (url) => [
      'Vous recevez ce message parce que vous avez répondu à cette invitation et demandé des nouvelles par e-mail.',
      `Ne plus en recevoir${NBSP}: ${url}`,
    ],
    answers: {
      yes: 'Je viens',
      maybe: 'Peut-être',
      no: 'Je ne viens pas',
      waitlist: 'Liste d’attente',
    },
    people: (n) => `${n} ${n > 1 ? 'personnes' : 'personne'}`,
    whenLine: (w) =>
      w.time === null ? `Quand${NBSP}: ${w.day}.` : `Quand${NBSP}: ${w.day}, ${w.time}.`,
    venueLine: (v) => `Lieu${NBSP}: ${v}.`,
    receiptSubject: 'Votre réponse est notée',
    receiptIntro: (answer, people) => `Votre réponse est notée${NBSP}: ${answer}${people}.`,
    receiptEdit: `Pour la modifier ou l’effacer, ouvrez ce lien. Il est personnel, ne le partagez pas${NBSP}:`,
    recoverSubject: 'Retrouver votre lien',
    recoverIntro: (n) =>
      n > 1
        ? `Vous avez demandé à retrouver vos liens${NBSP}: un par réponse.`
        : 'Vous avez demandé à retrouver votre lien.',
    recoverNote: (n) =>
      n > 1
        ? 'Chaque lien vaut une heure et s’ouvre une seule fois. En l’ouvrant, vous remplacez l’ancien lien de modification de cette réponse.'
        : 'Ce lien vaut une heure et s’ouvre une seule fois. En l’ouvrant, vous remplacez votre ancien lien de modification.',
    promotedSubject: `Une place s’est libérée${NBSP}: vous êtes attendu`,
    promotedIntro: `Une place s’est libérée${NBSP}: vous êtes attendu.`,
    promotedPage: `Tout est sur la page de l’invitation${NBSP}:`,
    changedSubject: 'L’invitation a changé',
    changedIntro: 'L’invitation a changé.',
    newWhenLine: (w) =>
      w.time === null
        ? `Nouvelle date${NBSP}: ${w.day}.`
        : `Nouvelle date et nouvelle heure${NBSP}: ${w.day}, ${w.time}.`,
    newVenueLine: (v) => `Nouveau lieu${NBSP}: ${v}.`,
    venueChangedLine: 'Le lieu a changé, il est sur la page.',
    addressChangedLine: 'L’adresse a changé, ouvrez votre invitation pour la voir.',
    venueRemovedLine: 'Le lieu n’est plus annoncé.',
    addressRemovedLine: 'L’adresse n’est plus annoncée.',
    changedPage: `La page de l’invitation${NBSP}:`,
    eveSubject: (evening) => (evening ? 'C’est demain soir' : 'C’est demain'),
    evePage: `L’adresse, le programme et le lien pour rejoindre le mur sont sur la page${NBSP}:`,
    nudgeSubject: (d) => `Pouvez-vous confirmer avant le ${d}${NBSP}?`,
    nudgeIntro: (d) =>
      `Vous avez répondu «${NBSP}peut-être${NBSP}». Pouvez-vous confirmer avant le ${d}${NBSP}?`,
    nudgePage: `Pour confirmer ou changer votre réponse${NBSP}:`,
    albumSubject: 'Les photos de la soirée sont en ligne',
    albumIntro: `Les photos de la soirée sont en ligne${NBSP}:`,
    albumUntil: (day) => `Le lien est ouvert jusqu’au ${day}.`,
    albumPassword: `Il est protégé par un mot de passe${NBSP}: l’hôte vous le donnera.`,
    cancelledSubject: (day) => `La fête du ${day} est annulée`,
    cancelledPage: `La page de l’invitation reste en ligne${NBSP}:`,
    restoredSubject: (day) => `Finalement, la fête du ${day} a bien lieu`,
    restoredIntro: (day) => `Bonne nouvelle${NBSP}: la fête du ${day} a bien lieu.`,
    restoredPage: `La page de l’invitation${NBSP}:`,
  },
  en: {
    greeting: 'Hello,',
    yourInvitation: 'your invitation',
    quote: (t) => `"${t}"`,
    signature: (label) => `EventSlide, for ${label}`,
    footer: (url) => [
      'You are receiving this message because you replied to this invitation and asked for news by e-mail.',
      `Stop receiving them: ${url}`,
    ],
    answers: {
      yes: 'I am coming',
      maybe: 'Maybe',
      no: 'I am not coming',
      waitlist: 'Waiting list',
    },
    people: (n) => `${n} ${plural(n, 'person', 'people')}`,
    whenLine: (w) => (w.time === null ? `When: ${w.day}.` : `When: ${w.day}, ${w.time}.`),
    venueLine: (v) => `Where: ${v}.`,
    receiptSubject: 'Your reply is noted',
    receiptIntro: (answer, people) => `Your reply is noted: ${answer}${people}.`,
    receiptEdit: 'To change or erase it, open this link. It is personal, do not share it:',
    recoverSubject: 'Find your link again',
    recoverIntro: (n) =>
      n > 1
        ? 'You asked to find your links again: one per reply.'
        : 'You asked to find your link again.',
    recoverNote: (n) =>
      n > 1
        ? 'Each link works for one hour and opens once. Opening it replaces the old edit link of that reply.'
        : 'This link works for one hour and opens once. Opening it replaces your old edit link.',
    promotedSubject: 'A place has opened up: you are expected',
    promotedIntro: 'A place has opened up: you are expected.',
    promotedPage: 'Everything is on the invitation page:',
    changedSubject: 'The invitation has changed',
    changedIntro: 'The invitation has changed.',
    newWhenLine: (w) =>
      w.time === null ? `New date: ${w.day}.` : `New date and time: ${w.day}, ${w.time}.`,
    newVenueLine: (v) => `New venue: ${v}.`,
    venueChangedLine: 'The venue has changed, it is on the page.',
    addressChangedLine: 'The address has changed, open your invitation to see it.',
    venueRemovedLine: 'The venue is no longer announced.',
    addressRemovedLine: 'The address is no longer announced.',
    changedPage: 'The invitation page:',
    eveSubject: (evening) => (evening ? 'It is tomorrow evening' : 'It is tomorrow'),
    evePage: 'The address, the programme and the link to join the wall are on the page:',
    nudgeSubject: (d) => `Can you confirm before ${d}?`,
    nudgeIntro: (d) => `You answered "maybe". Can you confirm before ${d}?`,
    nudgePage: 'To confirm or change your reply:',
    albumSubject: 'The photos of the evening are online',
    albumIntro: 'The photos of the evening are online:',
    albumUntil: (day) => `The link is open until ${day}.`,
    albumPassword: 'It is protected by a password: the host will give it to you.',
    cancelledSubject: (day) => `The party of ${day} is cancelled`,
    cancelledPage: 'The invitation page stays online:',
    restoredSubject: (day) => `The party of ${day} is on after all`,
    restoredIntro: (day) => `Good news: the party of ${day} is on after all.`,
    restoredPage: 'The invitation page:',
  },
  de: {
    greeting: 'Guten Tag,',
    yourInvitation: 'Ihre Einladung',
    quote: (t) => `„${t}“`,
    signature: (label) => `EventSlide, für ${label}`,
    footer: (url) => [
      'Sie erhalten diese Nachricht, weil Sie auf diese Einladung geantwortet und Neuigkeiten per E-Mail angefordert haben.',
      `Keine weiteren Nachrichten erhalten: ${url}`,
    ],
    answers: {
      yes: 'Ich komme',
      maybe: 'Vielleicht',
      no: 'Ich komme nicht',
      waitlist: 'Warteliste',
    },
    people: (n) => `${n} ${plural(n, 'Person', 'Personen')}`,
    whenLine: (w) => (w.time === null ? `Wann: ${w.day}.` : `Wann: ${w.day}, ${w.time} Uhr.`),
    venueLine: (v) => `Ort: ${v}.`,
    receiptSubject: 'Ihre Antwort ist vermerkt',
    receiptIntro: (answer, people) => `Ihre Antwort ist vermerkt: ${answer}${people}.`,
    receiptEdit:
      'Um sie zu ändern oder zu löschen, öffnen Sie diesen Link. Er ist persönlich, geben Sie ihn nicht weiter:',
    recoverSubject: 'Ihren Link wiederfinden',
    recoverIntro: (n) =>
      n > 1
        ? 'Sie haben darum gebeten, Ihre Links wiederzufinden: einer pro Antwort.'
        : 'Sie haben darum gebeten, Ihren Link wiederzufinden.',
    recoverNote: (n) =>
      n > 1
        ? 'Jeder Link gilt eine Stunde und lässt sich nur einmal öffnen. Wenn Sie ihn öffnen, ersetzen Sie den alten Bearbeitungslink dieser Antwort.'
        : 'Dieser Link gilt eine Stunde und lässt sich nur einmal öffnen. Wenn Sie ihn öffnen, ersetzen Sie Ihren alten Bearbeitungslink.',
    promotedSubject: 'Ein Platz ist frei geworden: Sie sind dabei',
    promotedIntro: 'Ein Platz ist frei geworden: Sie werden erwartet.',
    promotedPage: 'Alles steht auf der Einladungsseite:',
    changedSubject: 'Die Einladung hat sich geändert',
    changedIntro: 'Die Einladung hat sich geändert.',
    newWhenLine: (w) =>
      w.time === null
        ? `Neues Datum: ${w.day}.`
        : `Neues Datum und neue Uhrzeit: ${w.day}, ${w.time} Uhr.`,
    newVenueLine: (v) => `Neuer Ort: ${v}.`,
    venueChangedLine: 'Der Ort hat sich geändert, er steht auf der Seite.',
    addressChangedLine:
      'Die Adresse hat sich geändert, öffnen Sie Ihre Einladung, um sie zu sehen.',
    venueRemovedLine: 'Der Ort wird nicht mehr angekündigt.',
    addressRemovedLine: 'Die Adresse wird nicht mehr angekündigt.',
    changedPage: 'Die Einladungsseite:',
    eveSubject: (evening) => (evening ? 'Morgen Abend ist es so weit' : 'Morgen ist es so weit'),
    evePage: 'Adresse, Programm und der Link zum Beitreten der Wand stehen auf der Seite:',
    nudgeSubject: (d) => `Können Sie bis zum ${d} zusagen?`,
    nudgeIntro: (d) =>
      `Sie haben mit „Vielleicht“ geantwortet. Können Sie bis zum ${d} zu- oder absagen?`,
    nudgePage: 'Um Ihre Antwort zu bestätigen oder zu ändern:',
    albumSubject: 'Die Fotos des Abends sind online',
    albumIntro: 'Die Fotos des Abends sind online:',
    albumUntil: (day) => `Der Link ist bis zum ${day} geöffnet.`,
    albumPassword: 'Er ist mit einem Passwort geschützt: Sie erhalten es vom Gastgeber.',
    cancelledSubject: (day) => `Die Feier am ${day} ist abgesagt`,
    cancelledPage: 'Die Einladungsseite bleibt online:',
    restoredSubject: (day) => `Die Feier am ${day} findet doch statt`,
    restoredIntro: (day) => `Gute Nachricht: Die Feier am ${day} findet doch statt.`,
    restoredPage: 'Die Einladungsseite:',
  },
  es: {
    greeting: 'Hola,',
    yourInvitation: 'su invitación',
    quote: (t) => `«${t}»`,
    signature: (label) => `EventSlide, para ${label}`,
    footer: (url) => [
      'Recibe este mensaje porque respondió a esta invitación y pidió recibir noticias por correo.',
      `Dejar de recibirlos: ${url}`,
    ],
    answers: { yes: 'Voy', maybe: 'Quizá', no: 'No voy', waitlist: 'Lista de espera' },
    people: (n) => `${n} ${plural(n, 'persona', 'personas')}`,
    whenLine: (w) => (w.time === null ? `Cuándo: ${w.day}.` : `Cuándo: ${w.day}, ${w.time}.`),
    venueLine: (v) => `Dónde: ${v}.`,
    receiptSubject: 'Su respuesta queda anotada',
    receiptIntro: (answer, people) => `Su respuesta queda anotada: ${answer}${people}.`,
    receiptEdit: 'Para modificarla o borrarla, abra este enlace. Es personal, no lo comparta:',
    recoverSubject: 'Recuperar su enlace',
    recoverIntro: (n) =>
      n > 1
        ? 'Ha pedido recuperar sus enlaces: uno por respuesta.'
        : 'Ha pedido recuperar su enlace.',
    recoverNote: (n) =>
      n > 1
        ? 'Cada enlace vale una hora y se abre una sola vez. Al abrirlo, sustituye el antiguo enlace de modificación de esa respuesta.'
        : 'Este enlace vale una hora y se abre una sola vez. Al abrirlo, sustituye su antiguo enlace de modificación.',
    promotedSubject: 'Se ha liberado una plaza: le esperamos',
    promotedIntro: 'Se ha liberado una plaza: le esperamos.',
    promotedPage: 'Todo está en la página de la invitación:',
    changedSubject: 'La invitación ha cambiado',
    changedIntro: 'La invitación ha cambiado.',
    newWhenLine: (w) =>
      w.time === null ? `Nueva fecha: ${w.day}.` : `Nueva fecha y hora: ${w.day}, ${w.time}.`,
    newVenueLine: (v) => `Nuevo lugar: ${v}.`,
    venueChangedLine: 'El lugar ha cambiado, está en la página.',
    addressChangedLine: 'La dirección ha cambiado, abra su invitación para verla.',
    venueRemovedLine: 'El lugar ya no se anuncia.',
    addressRemovedLine: 'La dirección ya no se anuncia.',
    changedPage: 'La página de la invitación:',
    eveSubject: (evening) => (evening ? 'Es mañana por la noche' : 'Es mañana'),
    evePage: 'La dirección, el programa y el enlace para unirse a la pantalla están en la página:',
    nudgeSubject: (d) => `¿Puede confirmar antes del ${d}?`,
    nudgeIntro: (d) => `Respondió «quizá». ¿Puede confirmar antes del ${d}?`,
    nudgePage: 'Para confirmar o cambiar su respuesta:',
    albumSubject: 'Las fotos de la fiesta ya están en línea',
    albumIntro: 'Las fotos de la fiesta ya están en línea:',
    albumUntil: (day) => `El enlace está abierto hasta el ${day}.`,
    albumPassword: 'Está protegido con una contraseña: el anfitrión se la dará.',
    cancelledSubject: (day) => `La fiesta del ${day} se ha cancelado`,
    cancelledPage: 'La página de la invitación sigue en línea:',
    restoredSubject: (day) => `Al final, la fiesta del ${day} sí se celebra`,
    restoredIntro: (day) => `Buenas noticias: la fiesta del ${day} sí se celebra.`,
    restoredPage: 'La página de la invitación:',
  },
  it: {
    greeting: 'Buongiorno,',
    yourInvitation: 'il suo invito',
    quote: (t) => `«${t}»`,
    signature: (label) => `EventSlide, per ${label}`,
    footer: (url) => [
      'Riceve questo messaggio perché ha risposto a questo invito e ha chiesto di ricevere notizie via e-mail.',
      `Non riceverne più: ${url}`,
    ],
    answers: { yes: 'Vengo', maybe: 'Forse', no: 'Non vengo', waitlist: 'Lista d’attesa' },
    people: (n) => `${n} ${plural(n, 'persona', 'persone')}`,
    whenLine: (w) => (w.time === null ? `Quando: ${w.day}.` : `Quando: ${w.day}, ${w.time}.`),
    venueLine: (v) => `Dove: ${v}.`,
    receiptSubject: 'La sua risposta è registrata',
    receiptIntro: (answer, people) => `La sua risposta è registrata: ${answer}${people}.`,
    receiptEdit: 'Per modificarla o cancellarla, apra questo link. È personale, non lo condivida:',
    recoverSubject: 'Ritrovare il suo link',
    recoverIntro: (n) =>
      n > 1
        ? 'Ha chiesto di ritrovare i suoi link: uno per risposta.'
        : 'Ha chiesto di ritrovare il suo link.',
    recoverNote: (n) =>
      n > 1
        ? 'Ogni link vale un’ora e si apre una sola volta. Aprendolo, sostituisce il vecchio link di modifica di quella risposta.'
        : 'Questo link vale un’ora e si apre una sola volta. Aprendolo, sostituisce il suo vecchio link di modifica.',
    promotedSubject: 'Si è liberato un posto: la aspettiamo',
    promotedIntro: 'Si è liberato un posto: la aspettiamo.',
    promotedPage: 'Tutto è sulla pagina dell’invito:',
    changedSubject: 'L’invito è cambiato',
    changedIntro: 'L’invito è cambiato.',
    newWhenLine: (w) =>
      w.time === null ? `Nuova data: ${w.day}.` : `Nuova data e nuovo orario: ${w.day}, ${w.time}.`,
    newVenueLine: (v) => `Nuovo luogo: ${v}.`,
    venueChangedLine: 'Il luogo è cambiato, è sulla pagina.',
    addressChangedLine: 'L’indirizzo è cambiato, apra il suo invito per vederlo.',
    venueRemovedLine: 'Il luogo non è più annunciato.',
    addressRemovedLine: 'L’indirizzo non è più annunciato.',
    changedPage: 'La pagina dell’invito:',
    eveSubject: (evening) => (evening ? 'È domani sera' : 'È domani'),
    evePage: 'L’indirizzo, il programma e il link per unirsi al muro sono sulla pagina:',
    nudgeSubject: (d) => `Può confermare entro il ${d}?`,
    nudgeIntro: (d) => `Ha risposto «forse». Può confermare entro il ${d}?`,
    nudgePage: 'Per confermare o cambiare la sua risposta:',
    albumSubject: 'Le foto della serata sono online',
    albumIntro: 'Le foto della serata sono online:',
    albumUntil: (day) => `Il link è aperto fino al ${day}.`,
    albumPassword: 'È protetto da una password: gliela comunicherà l’organizzatore.',
    cancelledSubject: (day) => `La festa del ${day} è annullata`,
    cancelledPage: 'La pagina dell’invito resta online:',
    restoredSubject: (day) => `La festa del ${day} si farà, dopotutto`,
    restoredIntro: (day) => `Buone notizie: la festa del ${day} si farà.`,
    restoredPage: 'La pagina dell’invito:',
  },
  nl: {
    greeting: 'Hallo,',
    yourInvitation: 'uw uitnodiging',
    quote: (t) => `“${t}”`,
    signature: (label) => `EventSlide, voor ${label}`,
    footer: (url) => [
      'U ontvangt dit bericht omdat u op deze uitnodiging hebt gereageerd en nieuws per e-mail hebt gevraagd.',
      `Geen berichten meer ontvangen: ${url}`,
    ],
    answers: { yes: 'Ik kom', maybe: 'Misschien', no: 'Ik kom niet', waitlist: 'Wachtlijst' },
    people: (n) => `${n} ${plural(n, 'persoon', 'personen')}`,
    whenLine: (w) => (w.time === null ? `Wanneer: ${w.day}.` : `Wanneer: ${w.day}, ${w.time}.`),
    venueLine: (v) => `Waar: ${v}.`,
    receiptSubject: 'Uw antwoord is genoteerd',
    receiptIntro: (answer, people) => `Uw antwoord is genoteerd: ${answer}${people}.`,
    receiptEdit:
      'Om het te wijzigen of te wissen, opent u deze link. Hij is persoonlijk, deel hem niet:',
    recoverSubject: 'Uw link terugvinden',
    recoverIntro: (n) =>
      n > 1
        ? 'U hebt gevraagd uw links terug te vinden: één per antwoord.'
        : 'U hebt gevraagd uw link terug te vinden.',
    recoverNote: (n) =>
      n > 1
        ? 'Elke link geldt één uur en opent maar één keer. Door hem te openen vervangt u de oude wijzigingslink van dat antwoord.'
        : 'Deze link geldt één uur en opent maar één keer. Door hem te openen vervangt u uw oude wijzigingslink.',
    promotedSubject: 'Er is een plaats vrijgekomen: u wordt verwacht',
    promotedIntro: 'Er is een plaats vrijgekomen: u wordt verwacht.',
    promotedPage: 'Alles staat op de uitnodigingspagina:',
    changedSubject: 'De uitnodiging is gewijzigd',
    changedIntro: 'De uitnodiging is gewijzigd.',
    newWhenLine: (w) =>
      w.time === null ? `Nieuwe datum: ${w.day}.` : `Nieuwe datum en tijd: ${w.day}, ${w.time}.`,
    newVenueLine: (v) => `Nieuwe locatie: ${v}.`,
    venueChangedLine: 'De locatie is gewijzigd, ze staat op de pagina.',
    addressChangedLine: 'Het adres is gewijzigd, open uw uitnodiging om het te zien.',
    venueRemovedLine: 'De locatie wordt niet meer aangekondigd.',
    addressRemovedLine: 'Het adres wordt niet meer aangekondigd.',
    changedPage: 'De uitnodigingspagina:',
    eveSubject: (evening) => (evening ? 'Het is morgenavond' : 'Het is morgen'),
    evePage: 'Het adres, het programma en de link om de muur te openen staan op de pagina:',
    nudgeSubject: (d) => `Kunt u vóór ${d} bevestigen?`,
    nudgeIntro: (d) => `U hebt “misschien” geantwoord. Kunt u vóór ${d} bevestigen?`,
    nudgePage: 'Om uw antwoord te bevestigen of te wijzigen:',
    albumSubject: 'De foto’s van de avond staan online',
    albumIntro: 'De foto’s van de avond staan online:',
    albumUntil: (day) => `De link blijft geopend tot ${day}.`,
    albumPassword: 'Hij is beveiligd met een wachtwoord: de organisator geeft het u.',
    cancelledSubject: (day) => `Het feest van ${day} is afgelast`,
    cancelledPage: 'De uitnodigingspagina blijft online:',
    restoredSubject: (day) => `Het feest van ${day} gaat toch door`,
    restoredIntro: (day) => `Goed nieuws: het feest van ${day} gaat toch door.`,
    restoredPage: 'De uitnodigingspagina:',
  },
  pt: {
    greeting: 'Olá,',
    yourInvitation: 'o seu convite',
    quote: (t) => `“${t}”`,
    signature: (label) => `EventSlide, para ${label}`,
    footer: (url) => [
      'Você recebe esta mensagem porque respondeu a este convite e pediu novidades por e-mail.',
      `Deixar de receber: ${url}`,
    ],
    answers: { yes: 'Eu vou', maybe: 'Talvez', no: 'Eu não vou', waitlist: 'Lista de espera' },
    people: (n) => `${n} ${plural(n, 'pessoa', 'pessoas')}`,
    whenLine: (w) => (w.time === null ? `Quando: ${w.day}.` : `Quando: ${w.day}, ${w.time}.`),
    venueLine: (v) => `Onde: ${v}.`,
    receiptSubject: 'Sua resposta foi registrada',
    receiptIntro: (answer, people) => `Sua resposta foi registrada: ${answer}${people}.`,
    receiptEdit: 'Para alterá-la ou apagá-la, abra este link. Ele é pessoal, não o compartilhe:',
    recoverSubject: 'Reencontrar o seu link',
    recoverIntro: (n) =>
      n > 1
        ? 'Você pediu para reencontrar os seus links: um por resposta.'
        : 'Você pediu para reencontrar o seu link.',
    recoverNote: (n) =>
      n > 1
        ? 'Cada link vale uma hora e abre uma única vez. Ao abri-lo, você substitui o antigo link de alteração dessa resposta.'
        : 'Este link vale uma hora e abre uma única vez. Ao abri-lo, você substitui o seu antigo link de alteração.',
    promotedSubject: 'Uma vaga foi liberada: esperamos você',
    promotedIntro: 'Uma vaga foi liberada: esperamos você.',
    promotedPage: 'Tudo está na página do convite:',
    changedSubject: 'O convite mudou',
    changedIntro: 'O convite mudou.',
    newWhenLine: (w) =>
      w.time === null ? `Nova data: ${w.day}.` : `Nova data e novo horário: ${w.day}, ${w.time}.`,
    newVenueLine: (v) => `Novo local: ${v}.`,
    venueChangedLine: 'O local mudou, ele está na página.',
    addressChangedLine: 'O endereço mudou, abra o seu convite para vê-lo.',
    venueRemovedLine: 'O local já não é anunciado.',
    addressRemovedLine: 'O endereço já não é anunciado.',
    changedPage: 'A página do convite:',
    eveSubject: (evening) => (evening ? 'É amanhã à noite' : 'É amanhã'),
    evePage: 'O endereço, a programação e o link para entrar no telão estão na página:',
    nudgeSubject: (d) => `Você pode confirmar até ${d}?`,
    nudgeIntro: (d) => `Você respondeu “talvez”. Pode confirmar até ${d}?`,
    nudgePage: 'Para confirmar ou mudar a sua resposta:',
    albumSubject: 'As fotos da festa estão no ar',
    albumIntro: 'As fotos da festa estão no ar:',
    albumUntil: (day) => `O link fica aberto até ${day}.`,
    albumPassword: 'Ele é protegido por senha: o anfitrião vai passá-la a você.',
    cancelledSubject: (day) => `A festa de ${day} foi cancelada`,
    cancelledPage: 'A página do convite continua no ar:',
    restoredSubject: (day) => `A festa de ${day} acontece, afinal`,
    restoredIntro: (day) => `Boas notícias: a festa de ${day} acontece, afinal.`,
    restoredPage: 'A página do convite:',
  },
}

/** The day of a party as a mail writes it: the weekday and the date in the guest's language, where the party is. */
const dayOf = (at: Date, timeZone: string, locale: ClientLocale): string =>
  withFrenchFirst(
    new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(at),
    locale,
  )

const timeOf = (at: Date, timeZone: string, locale: ClientLocale): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at)

/**
 * The day and the hour of an instant in the invitation's zone and the guest's language; no hour when the host
 * gave none.
 */
export const guestMailWhen = (
  at: Date,
  timeZone: string | null,
  locale: ClientLocale,
  timeKnown: boolean,
): GuestMailWhen => {
  const zone = usableTimeZone(timeZone, DEFAULT_NOTICE_TIME_ZONE)
  return { day: dayOf(at, zone, locale), time: timeKnown ? timeOf(at, zone, locale) : null }
}

/** A local day typed `YYYY-MM-DD` (a deadline) as a mail writes it, with no weekday: the day is the day, in any zone. */
export const guestMailDay = (day: string, locale: ClientLocale): string =>
  withFrenchFirst(
    new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(`${day}T00:00:00.000Z`)),
    locale,
  )

/**
 * The day an instant falls on **in the invitation's zone**, as a mail writes a deadline (no weekday): a link that closes at
 * 23:30 in Paris on the 17th is the 17th for the guest, not the 18th that UTC says.
 */
export const guestMailDayIn = (at: Date, timeZone: string | null, locale: ClientLocale): string => {
  const zone = usableTimeZone(timeZone, DEFAULT_NOTICE_TIME_ZONE)
  // `en-CA` writes the date as YYYY-MM-DD.
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at)
  return guestMailDay(day, locale)
}

/** The links a guest mail carries. */
export interface GuestMailLinks {
  readonly pageUrl: string
  readonly stopUrl: string
  readonly unsubscribeUrl: string | null
}

/**
 * What every guest mail says of the invitation: **the one place the host's words are filtered**. It reads the whole content
 * and keeps the start (rendered in the invitation's zone), the title (or `eventName` when the host left it blank) and the
 * venue's name, each through `guestMailSafeLine`. It never reads the postal address, the word, the programme.
 */
export const guestMailBase = (input: {
  readonly content: GuestInviteContent
  /** The event's name, shown when the invitation has no title of its own. */
  readonly eventName: string
  readonly startsAt: Date
  readonly links: GuestMailLinks
}): Common => ({
  locale: input.content.language,
  title: guestMailSafeLine(input.content.title ?? input.eventName),
  venueName: guestMailSafeLine(input.content.venueName),
  when: guestMailWhen(
    input.startsAt,
    input.content.timeZone,
    input.content.language,
    input.content.startTimeKnown,
  ),
  pageUrl: input.links.pageUrl,
  stopUrl: input.links.stopUrl,
  unsubscribeUrl: input.links.unsubscribeUrl,
})

/** G1's two facts about the reply: how it was answered and for how many. Nothing else of the reply leaves it. */
export const receiptDetails = (
  rsvp: Pick<GuestRsvp, 'answer' | 'people'>,
): { readonly answer: RsvpAnswer; readonly people: number } => ({
  answer: rsvp.answer,
  people: rsvp.people,
})

const subjectOf = (words: Words, facts: GuestMailFacts): string => {
  switch (facts.kind) {
    case 'receipt':
      return words.receiptSubject
    case 'recover':
      return words.recoverSubject
    case 'promoted':
      return words.promotedSubject
    case 'changed':
      return words.changedSubject
    case 'eve':
      return words.eveSubject(facts.evening)
    case 'maybeNudge':
      return words.nudgeSubject(facts.deadline)
    case 'album':
      return words.albumSubject
    case 'cancelled':
      return words.cancelledSubject(facts.when.day)
    case 'restored':
      return words.restoredSubject(facts.when.day)
  }
}

/** "Quand : …" and, when the venue is known, "Lieu : …". */
const placeLines = (words: Words, facts: Common): readonly string[] => [
  words.whenLine(facts.when),
  ...(facts.venueName === null ? [] : [words.venueLine(facts.venueName)]),
]

/** The body between the greeting and the signature, one block of lines per kind. */
const bodyOf = (words: Words, facts: GuestMailFacts): readonly string[] => {
  switch (facts.kind) {
    case 'receipt': {
      const people = facts.answer === 'no' ? '' : ` (${words.people(facts.people)})`
      return [
        words.receiptIntro(words.answers[facts.answer], people),
        ...placeLines(words, facts),
        '',
        words.receiptEdit,
        facts.editUrl,
      ]
    }
    case 'recover':
      return [
        words.recoverIntro(facts.links.length),
        words.recoverNote(facts.links.length),
        '',
        ...(facts.links.length > 1
          ? facts.links.map((link, index) => `${index + 1}. ${link}`)
          : facts.links),
      ]
    case 'promoted':
      return [
        words.promotedIntro,
        ...placeLines(words, facts),
        '',
        words.promotedPage,
        facts.pageUrl,
      ]
    case 'changed':
      return [
        words.changedIntro,
        ...(facts.newWhen === null ? [] : [words.newWhenLine(facts.newWhen)]),
        ...(facts.venueRemoved === true
          ? [words.venueRemovedLine]
          : !facts.venueChanged
            ? []
            : [
                facts.venueName === null
                  ? words.venueChangedLine
                  : words.newVenueLine(facts.venueName),
              ]),
        ...(facts.addressRemoved === true
          ? [words.addressRemovedLine]
          : facts.addressChanged
            ? [words.addressChangedLine]
            : []),
        '',
        words.changedPage,
        facts.pageUrl,
      ]
    case 'eve':
      return [
        `${words.eveSubject(facts.evening)}.`,
        ...placeLines(words, facts),
        '',
        words.evePage,
        facts.pageUrl,
      ]
    case 'maybeNudge':
      return [words.nudgeIntro(facts.deadline), '', words.nudgePage, facts.pageUrl]
    case 'album':
      return [
        words.albumIntro,
        facts.galleryUrl,
        ...(facts.endsOn === null ? [] : ['', words.albumUntil(facts.endsOn)]),
        ...(facts.protectedByPassword ? [words.albumPassword] : []),
      ]
    case 'cancelled':
      return [`${subjectOf(words, facts)}.`, '', words.cancelledPage, facts.pageUrl]
    case 'restored':
      return [
        words.restoredIntro(facts.when.day),
        ...placeLines(words, facts),
        '',
        words.restoredPage,
        facts.pageUrl,
      ]
  }
}

/**
 * One mail to one guest. **The recipient is the address the guest gave for that reply**, read again just before the send.
 * `listUnsubscribe` is set only when the facts carry a one-click URL (https boxes).
 */
export const guestMail = (to: EmailAddress, facts: GuestMailFacts): OutgoingMail => {
  const words = WORDS[facts.locale]
  const label = facts.title === null ? words.yourInvitation : words.quote(facts.title)
  const text = [
    words.greeting,
    '',
    ...(facts.title === null ? [] : [label, '']),
    ...bodyOf(words, facts),
    '',
    words.signature(label),
    '',
    ...words.footer(facts.stopUrl),
    '',
  ].join('\n')
  return {
    to,
    subject: subjectOf(words, facts),
    text,
    ...(facts.unsubscribeUrl === null ? {} : { listUnsubscribe: { url: facts.unsubscribeUrl } }),
  }
}
