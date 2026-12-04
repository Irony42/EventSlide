import type { ClientLocale } from '../clients/clientLocale'
import { toSingleLine } from '../shared/plainText'
import type { EmailAddress } from '../users/emailAddress'
import type { OutgoingMail } from './outgoingMail'
import { withFrenchFirst } from '../shared/frenchFirst'

/**
 * The mail that tells a host what the operator did on their account or event (spec 32, A4): a photograph, a guestbook message or
 * an event taken down, a client suspended, resumed, put on the way out or erased at once.
 *
 * - **The event's name only** (or the space's, for an act on a client): never a guest's name, never the content that was removed,
 *   never an address of the photograph. "A photograph of the event X", nothing more.
 * - **The operator's reason for the host**, typed in a field of its own (not the audit reason), when there is one.
 * - **No link** (nothing to click: the host is told, not led somewhere). That promise covers **what the code adds**: the reason for
 *   the host is free text the operator typed, and a link or an address typed in it is carried as typed. How to contest it: answer this mail when the operator's
 *   contact address is configured (it is the `replyTo`), else write to the operator of the server.
 * - The day of the act is spelt in UTC, like the purge notices.
 * - Lifting a suspension is good news: it carries no "contest" sentence.
 *
 * Pure: a function of its arguments.
 */

export const TAKEDOWN_KINDS = [
  'photo',
  'guestbook',
  'event',
  'clientSuspended',
  'clientResumed',
  'clientOffboarded',
  'clientErased',
] as const

export type TakedownKind = (typeof TAKEDOWN_KINDS)[number]

interface Words {
  readonly greeting: string
  readonly photo: (name: string) => string
  readonly guestbook: (name: string) => string
  readonly event: (name: string) => string
  readonly suspended: (name: string) => string
  readonly resumed: (name: string) => string
  readonly offboarded: (name: string) => string
  /** The client and everything it held deleted at once (`eraseClient`): no window, nothing to export. */
  readonly erased: (name: string) => string
  /** The short subject of each kind: a name is host-written and long, the sentence is not a subject. */
  readonly subject: Readonly<Record<TakedownKind, (name: string) => string>>
  readonly on: (date: string) => string
  readonly purgeOn: (date: string) => string
  readonly reason: string
  readonly contestByReply: string
  readonly contestByWriting: string
}

const NBSP = String.fromCharCode(160)

const WORDS: Readonly<Record<ClientLocale, Words>> = {
  fr: {
    subject: {
      photo: (n) => `Une photo a été retirée de «${NBSP}${n}${NBSP}»`,
      guestbook: (n) => `Un message a été retiré de «${NBSP}${n}${NBSP}»`,
      event: (n) => `L’évènement «${NBSP}${n}${NBSP}» a été retiré`,
      clientSuspended: (n) => `L’espace «${NBSP}${n}${NBSP}» est suspendu`,
      clientResumed: (n) => `L’espace «${NBSP}${n}${NBSP}» est rétabli`,
      clientOffboarded: (n) => `L’espace «${NBSP}${n}${NBSP}» est clos`,
      clientErased: (n) => `L’espace «${NBSP}${n}${NBSP}» a été supprimé`,
    },
    greeting: 'Bonjour,',
    photo: (name) =>
      `Une photo de l’évènement «${NBSP}${name}${NBSP}» a été retirée par l’opérateur de ce serveur.`,
    guestbook: (name) =>
      `Un message du livre d’or de l’évènement «${NBSP}${name}${NBSP}» a été retiré par l’opérateur de ce serveur.`,
    event: (name) =>
      `L’évènement «${NBSP}${name}${NBSP}» a été retiré par l’opérateur de ce serveur${NBSP}: il n’est plus accessible.`,
    suspended: (name) =>
      `L’espace «${NBSP}${name}${NBSP}» a été suspendu par l’opérateur de ce serveur${NBSP}: vos invités n’y accèdent plus et vous pouvez le lire sans le modifier.`,
    resumed: (name) =>
      `La suspension de l’espace «${NBSP}${name}${NBSP}» a été levée${NBSP}: tout fonctionne de nouveau.`,
    offboarded: (name) =>
      `L’espace «${NBSP}${name}${NBSP}» est clos par l’opérateur de ce serveur${NBSP}: vos évènements en cours sont terminés.`,
    erased: (name) =>
      `L’espace «${NBSP}${name}${NBSP}» a été supprimé définitivement par l’opérateur de ce serveur, avec tout ce qu’il contenait${NBSP}: vos évènements, leurs photos et leurs messages, et votre compte. Rien ne peut être récupéré.`,
    on: (date) => `Le ${date}.`,
    purgeOn: (date) =>
      `Vos albums seront supprimés le ${date}. Téléchargez ce que vous voulez garder avant cette date.`,
    reason: `Motif${NBSP}:`,
    contestByReply: 'Pour contester cette décision, répondez à ce message.',
    contestByWriting: 'Pour contester cette décision, écrivez à l’opérateur de ce serveur.',
  },
  en: {
    subject: {
      photo: (n) => `A photo was removed from "${n}"`,
      guestbook: (n) => `A message was removed from "${n}"`,
      event: (n) => `The event "${n}" was taken down`,
      clientSuspended: (n) => `The space "${n}" is suspended`,
      clientResumed: (n) => `The space "${n}" is restored`,
      clientOffboarded: (n) => `The space "${n}" is closed`,
      clientErased: (n) => `The space "${n}" was deleted`,
    },
    greeting: 'Hello,',
    photo: (name) => `A photo of the event "${name}" was removed by this server's operator.`,
    guestbook: (name) =>
      `A guestbook message of the event "${name}" was removed by this server's operator.`,
    event: (name) =>
      `The event "${name}" was taken down by this server's operator: it can no longer be reached.`,
    suspended: (name) =>
      `The space "${name}" was suspended by this server's operator: your guests can no longer reach it and you can read it but not change it.`,
    resumed: (name) => `The suspension of the space "${name}" was lifted: everything works again.`,
    offboarded: (name) =>
      `The space "${name}" was closed by this server's operator: your running events are over.`,
    erased: (name) =>
      `The space "${name}" was permanently deleted by this server's operator, with everything it held: your events, their photos and messages, and your account. Nothing can be recovered.`,
    on: (date) => `On ${date}.`,
    purgeOn: (date) =>
      `Your albums will be deleted on ${date}. Download what you want to keep before then.`,
    reason: 'Reason:',
    contestByReply: 'To contest this decision, reply to this message.',
    contestByWriting: 'To contest this decision, write to the operator of this server.',
  },
  de: {
    subject: {
      photo: (n) => `Ein Foto wurde aus „${n}“ entfernt`,
      guestbook: (n) => `Eine Nachricht wurde aus „${n}“ entfernt`,
      event: (n) => `Die Veranstaltung „${n}“ wurde entfernt`,
      clientSuspended: (n) => `Der Bereich „${n}“ ist gesperrt`,
      clientResumed: (n) => `Der Bereich „${n}“ ist wieder freigegeben`,
      clientOffboarded: (n) => `Der Bereich „${n}“ ist beendet`,
      clientErased: (n) => `Der Bereich „${n}“ wurde gelöscht`,
    },
    greeting: 'Guten Tag,',
    photo: (name) =>
      `Ein Foto der Veranstaltung „${name}“ wurde vom Betreiber dieses Servers entfernt.`,
    guestbook: (name) =>
      `Eine Gästebuch-Nachricht der Veranstaltung „${name}“ wurde vom Betreiber dieses Servers entfernt.`,
    event: (name) =>
      `Die Veranstaltung „${name}“ wurde vom Betreiber dieses Servers entfernt: sie ist nicht mehr erreichbar.`,
    suspended: (name) =>
      `Der Bereich „${name}“ wurde vom Betreiber dieses Servers gesperrt: Ihre Gäste erreichen ihn nicht mehr, Sie können ihn lesen, aber nicht ändern.`,
    resumed: (name) =>
      `Die Sperre des Bereichs „${name}“ wurde aufgehoben: alles funktioniert wieder.`,
    offboarded: (name) =>
      `Der Bereich „${name}“ wurde vom Betreiber dieses Servers beendet: Ihre laufenden Veranstaltungen sind abgeschlossen.`,
    erased: (name) =>
      `Der Bereich „${name}“ wurde vom Betreiber dieses Servers endgültig gelöscht, mit allem, was er enthielt: Ihre Veranstaltungen, deren Fotos und Nachrichten sowie Ihr Konto. Nichts kann wiederhergestellt werden.`,
    on: (date) => `Am ${date}.`,
    purgeOn: (date) =>
      `Ihre Alben werden am ${date} gelöscht. Laden Sie vorher herunter, was Sie behalten möchten.`,
    reason: 'Grund:',
    contestByReply: 'Um diese Entscheidung anzufechten, antworten Sie auf diese Nachricht.',
    contestByWriting:
      'Um diese Entscheidung anzufechten, schreiben Sie an den Betreiber dieses Servers.',
  },
  es: {
    subject: {
      photo: (n) => `Se retiró una foto de «${n}»`,
      guestbook: (n) => `Se retiró un mensaje de «${n}»`,
      event: (n) => `Se retiró el evento «${n}»`,
      clientSuspended: (n) => `El espacio «${n}» está suspendido`,
      clientResumed: (n) => `El espacio «${n}» se ha restablecido`,
      clientOffboarded: (n) => `El espacio «${n}» está cerrado`,
      clientErased: (n) => `El espacio «${n}» ha sido eliminado`,
    },
    greeting: 'Hola,',
    photo: (name) => `El operador de este servidor ha retirado una foto del evento «${name}».`,
    guestbook: (name) =>
      `El operador de este servidor ha retirado un mensaje del libro de visitas del evento «${name}».`,
    event: (name) =>
      `El operador de este servidor ha retirado el evento «${name}»: ya no es accesible.`,
    suspended: (name) =>
      `El operador de este servidor ha suspendido el espacio «${name}»: sus invitados ya no acceden a él y usted puede leerlo pero no modificarlo.`,
    resumed: (name) =>
      `Se ha levantado la suspensión del espacio «${name}»: todo funciona de nuevo.`,
    offboarded: (name) =>
      `El operador de este servidor ha cerrado el espacio «${name}»: sus eventos en curso han terminado.`,
    erased: (name) =>
      `El operador de este servidor ha eliminado definitivamente el espacio «${name}» con todo lo que contenía: sus eventos, sus fotos y mensajes, y su cuenta. No se puede recuperar nada.`,
    on: (date) => `El ${date}.`,
    purgeOn: (date) =>
      `Sus álbumes se eliminarán el ${date}. Descargue lo que quiera conservar antes de esa fecha.`,
    reason: 'Motivo:',
    contestByReply: 'Para impugnar esta decisión, responda a este mensaje.',
    contestByWriting: 'Para impugnar esta decisión, escriba al operador de este servidor.',
  },
  it: {
    subject: {
      photo: (n) => `Una foto è stata rimossa da «${n}»`,
      guestbook: (n) => `Un messaggio è stato rimosso da «${n}»`,
      event: (n) => `L’evento «${n}» è stato rimosso`,
      clientSuspended: (n) => `Lo spazio «${n}» è sospeso`,
      clientResumed: (n) => `Lo spazio «${n}» è ripristinato`,
      clientOffboarded: (n) => `Lo spazio «${n}» è chiuso`,
      clientErased: (n) => `Lo spazio «${n}» è stato eliminato`,
    },
    greeting: 'Buongiorno,',
    photo: (name) => `L’operatore di questo server ha rimosso una foto dell’evento «${name}».`,
    guestbook: (name) =>
      `L’operatore di questo server ha rimosso un messaggio del libro degli ospiti dell’evento «${name}».`,
    event: (name) =>
      `L’operatore di questo server ha rimosso l’evento «${name}»: non è più raggiungibile.`,
    suspended: (name) =>
      `L’operatore di questo server ha sospeso lo spazio «${name}»: i suoi ospiti non vi accedono più e lei può leggerlo ma non modificarlo.`,
    resumed: (name) =>
      `La sospensione dello spazio «${name}» è stata revocata: tutto funziona di nuovo.`,
    offboarded: (name) =>
      `L’operatore di questo server ha chiuso lo spazio «${name}»: i suoi eventi in corso sono terminati.`,
    erased: (name) =>
      `L’operatore di questo server ha eliminato definitivamente lo spazio «${name}» con tutto ciò che conteneva: i suoi eventi, le loro foto e i loro messaggi, e il suo account. Non si può recuperare nulla.`,
    on: (date) => `Il ${date}.`,
    purgeOn: (date) =>
      `I suoi album verranno eliminati il ${date}. Scarichi ciò che vuole conservare prima di quella data.`,
    reason: 'Motivo:',
    contestByReply: 'Per contestare questa decisione, risponda a questo messaggio.',
    contestByWriting: 'Per contestare questa decisione, scriva all’operatore di questo server.',
  },
  nl: {
    subject: {
      photo: (n) => `Er is een foto verwijderd uit “${n}”`,
      guestbook: (n) => `Er is een bericht verwijderd uit “${n}”`,
      event: (n) => `Het evenement “${n}” is verwijderd`,
      clientSuspended: (n) => `De omgeving “${n}” is opgeschort`,
      clientResumed: (n) => `De omgeving “${n}” is hersteld`,
      clientOffboarded: (n) => `De omgeving “${n}” is gesloten`,
      clientErased: (n) => `De omgeving “${n}” is verwijderd`,
    },
    greeting: 'Hallo,',
    photo: (name) =>
      `Een foto van het evenement “${name}” is verwijderd door de beheerder van deze server.`,
    guestbook: (name) =>
      `Een bericht uit het gastenboek van het evenement “${name}” is verwijderd door de beheerder van deze server.`,
    event: (name) =>
      `Het evenement “${name}” is verwijderd door de beheerder van deze server: het is niet meer bereikbaar.`,
    suspended: (name) =>
      `De omgeving “${name}” is opgeschort door de beheerder van deze server: je gasten komen er niet meer in en jij kunt hem lezen maar niet wijzigen.`,
    resumed: (name) => `De opschorting van de omgeving “${name}” is opgeheven: alles werkt weer.`,
    offboarded: (name) =>
      `De omgeving “${name}” is gesloten door de beheerder van deze server: je lopende evenementen zijn afgelopen.`,
    erased: (name) =>
      `De omgeving “${name}” is definitief verwijderd door de beheerder van deze server, met alles wat erin stond: je evenementen, hun foto’s en berichten, en je account. Er kan niets worden teruggehaald.`,
    on: (date) => `Op ${date}.`,
    purgeOn: (date) =>
      `Je albums worden op ${date} verwijderd. Download vóór die datum wat je wilt bewaren.`,
    reason: 'Reden:',
    contestByReply: 'Wil je deze beslissing aanvechten? Antwoord dan op dit bericht.',
    contestByWriting:
      'Wil je deze beslissing aanvechten? Schrijf dan naar de beheerder van deze server.',
  },
  pt: {
    subject: {
      photo: (n) => `Uma foto foi removida de “${n}”`,
      guestbook: (n) => `Uma mensagem foi removida de “${n}”`,
      event: (n) => `O evento “${n}” foi removido`,
      clientSuspended: (n) => `O espaço “${n}” está suspenso`,
      clientResumed: (n) => `O espaço “${n}” foi restabelecido`,
      clientOffboarded: (n) => `O espaço “${n}” foi encerrado`,
      clientErased: (n) => `O espaço “${n}” foi excluído`,
    },
    greeting: 'Olá,',
    photo: (name) => `Uma foto do evento “${name}” foi removida pelo operador deste servidor.`,
    guestbook: (name) =>
      `Uma mensagem do livro de recados do evento “${name}” foi removida pelo operador deste servidor.`,
    event: (name) =>
      `O evento “${name}” foi removido pelo operador deste servidor: ele não está mais acessível.`,
    suspended: (name) =>
      `O espaço “${name}” foi suspenso pelo operador deste servidor: seus convidados não conseguem mais acessá-lo e você pode lê-lo, mas não alterá-lo.`,
    resumed: (name) => `A suspensão do espaço “${name}” foi encerrada: tudo funciona de novo.`,
    offboarded: (name) =>
      `O espaço “${name}” foi encerrado pelo operador deste servidor: seus eventos em andamento terminaram.`,
    erased: (name) =>
      `O espaço “${name}” foi excluído definitivamente pelo operador deste servidor, com tudo o que continha: seus eventos, suas fotos e mensagens, e sua conta. Nada pode ser recuperado.`,
    on: (date) => `Em ${date}.`,
    purgeOn: (date) =>
      `Seus álbuns serão excluídos em ${date}. Baixe o que você quiser guardar antes dessa data.`,
    reason: 'Motivo:',
    contestByReply: 'Para contestar esta decisão, responda a esta mensagem.',
    contestByWriting: 'Para contestar esta decisão, escreva para o operador deste servidor.',
  },
}

const dayIn = (locale: ClientLocale, at: Date): string =>
  withFrenchFirst(
    new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(at),
    locale,
  )

export interface TakedownMailInput {
  readonly to: EmailAddress
  readonly locale: ClientLocale
  readonly kind: TakedownKind
  /** The event's name for a removal, the space's name for an act on a client: host-written, folded to one line here. */
  readonly name: string
  readonly at: Date
  /** The operator's reason for the host, already folded by `parseHostReason`, or `null`. */
  readonly reason: string | null
  /** The operator's contact address when it is configured: where a reply goes. */
  readonly replyTo: EmailAddress | null
  /** For an offboarding: the day the albums are deleted. */
  readonly purgeAt?: Date | null
}

export const takedownMail = ({
  to,
  locale,
  kind,
  name,
  at,
  reason,
  replyTo,
  purgeAt = null,
}: TakedownMailInput): OutgoingMail => {
  const words = WORDS[locale]
  const label = toSingleLine(name)
  const sentence = {
    photo: words.photo,
    guestbook: words.guestbook,
    event: words.event,
    clientSuspended: words.suspended,
    clientResumed: words.resumed,
    clientOffboarded: words.offboarded,
    clientErased: words.erased,
  }[kind](label)
  const lines = [sentence, words.on(dayIn(locale, at))]
  if (kind === 'clientOffboarded' && purgeAt !== null)
    lines.push(words.purgeOn(dayIn(locale, purgeAt)))
  if (reason !== null) lines.push(`${words.reason} ${reason}`)
  // Nothing to contest on good news, and nothing left to contest about once everything is gone: a reply still reaches the
  // operator when their address is configured (`replyTo`).
  if (kind !== 'clientResumed' && kind !== 'clientErased') {
    lines.push(replyTo === null ? words.contestByWriting : words.contestByReply)
  }
  const mail: OutgoingMail = {
    to,
    subject: words.subject[kind](label),
    text: [words.greeting, '', ...lines, '', 'EventSlide', ''].join('\n'),
    ...(replyTo === null ? {} : { replyTo }),
  }
  return mail
}
