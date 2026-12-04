import type { ClientLocale } from '../clients/clientLocale'
import type { FeedbackOccasion } from '../feedback/feedbackOccasion'
import type { FeedbackRating } from '../feedback/hostFeedback'
import { toSingleLine } from '../shared/plainText'
import type { EmailAddress } from '../users/emailAddress'
import type { OutgoingMail } from './outgoingMail'

/**
 * The mails of the hosts' feedback (spec 43, ADR 0025):
 *
 * - {@link feedbackAskMail}, to each owner, **once per account**: "how was your evening?", a notice of the `event`
 *   family (it follows the account's switch, the quiet hours and the freshness of the notices). Seven languages, one
 *   link, the footer saying where the family is switched off;
 * - {@link feedbackReceivedMail} and {@link feedbackWithdrawnMail}, to the operator (`FEEDBACK_NOTIFY_EMAIL`): a new
 *   feedback with what the host wrote, and a published one taken back ("to remove from the site"). The operator reads
 *   French, like the signup notice.
 *
 * Plain text, pure: a function of its arguments.
 */

/** A real no-break space, for the French spacing before `:` `;` `!` `?` and inside « ». */
const NBSP = String.fromCharCode(160)

interface AskWords {
  readonly greeting: string
  readonly subject: string
  /** The evening's name is already one line. */
  readonly body: (name: string, photos: number) => string
  readonly open: string
  readonly footer: string
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

const ASK: Readonly<Record<ClientLocale, AskWords>> = {
  fr: {
    greeting: 'Bonjour,',
    subject: `Alors, cette soirée${NBSP}?`,
    body: (name, photos) =>
      `«${NBSP}${name}${NBSP}» a reçu ${plural(photos, 'photo', 'photos')}. Deux minutes pour nous dire ce que vous en avez pensé${NBSP}?`,
    open: `Donner mon avis${NBSP}:`,
    footer: `Pour ne plus recevoir ces e-mails${NBSP}: menu du compte, Sécurité et e-mails.`,
  },
  en: {
    greeting: 'Hello,',
    subject: 'So, how was the evening?',
    body: (name, photos) =>
      `"${name}" received ${plural(photos, 'photo', 'photos')}. Two minutes to tell us what you thought of it?`,
    open: 'Give my feedback:',
    footer: 'To stop receiving these e-mails: account menu, Security and e-mails.',
  },
  de: {
    greeting: 'Guten Tag,',
    subject: 'Und, wie war der Abend?',
    body: (name, photos) =>
      `„${name}“ hat ${plural(photos, 'Foto', 'Fotos')} erhalten. Zwei Minuten, um uns zu sagen, wie Sie es fanden?`,
    open: 'Meine Meinung abgeben:',
    footer: 'Um diese E-Mails nicht mehr zu erhalten: Kontomenü, Sicherheit und E-Mails.',
  },
  es: {
    greeting: 'Hola,',
    subject: '¿Y bien, qué tal la fiesta?',
    body: (name, photos) =>
      `«${name}» ha recibido ${plural(photos, 'foto', 'fotos')}. ¿Dos minutos para contarnos qué le pareció?`,
    open: 'Dar mi opinión:',
    footer: 'Para no recibir estos correos: menú de la cuenta, Seguridad y correos.',
  },
  it: {
    greeting: 'Buongiorno,',
    subject: 'Allora, com’è andata la serata?',
    body: (name, photos) =>
      `«${name}» ha ricevuto ${plural(photos, 'foto', 'foto')}. Due minuti per dirci che cosa ne ha pensato?`,
    open: 'Dare la mia opinione:',
    footer: 'Per non ricevere più queste e-mail: menu dell’account, Sicurezza ed e-mail.',
  },
  nl: {
    greeting: 'Hallo,',
    subject: 'Hoe was het feest?',
    body: (name, photos) =>
      `“${name}” kreeg ${plural(photos, 'foto', 'foto’s')}. Twee minuten om ons te vertellen wat je ervan vond?`,
    open: 'Mijn mening geven:',
    footer: 'Om deze e-mails niet meer te ontvangen: accountmenu, Beveiliging en e-mails.',
  },
  pt: {
    greeting: 'Olá,',
    subject: 'Então, como foi a festa?',
    body: (name, photos) =>
      `“${name}” recebeu ${plural(photos, 'foto', 'fotos')}. Dois minutos para nos contar o que achou?`,
    open: 'Dar minha opinião:',
    footer: 'Para deixar de receber estes e-mails: menu da conta, Segurança e e-mails.',
  },
}

export interface FeedbackAskMailInput {
  readonly to: EmailAddress
  readonly locale: ClientLocale
  /** The evening's name, as the host typed it. */
  readonly eventName: string
  /** The guests' photographs and clips it received. */
  readonly photos: number
  /** `/admin/feedback`, absolute. */
  readonly link: string
}

export const feedbackAskMail = ({
  to,
  locale,
  eventName,
  photos,
  link,
}: FeedbackAskMailInput): OutgoingMail => {
  const words = ASK[locale]
  return {
    to,
    subject: words.subject,
    text: [
      words.greeting,
      '',
      words.body(toSingleLine(eventName), photos),
      '',
      words.open,
      link,
      '',
      words.footer,
      '',
      'EventSlide',
      '',
    ].join('\n'),
  }
}

/** The operator's page of feedback. */
export const feedbackConsoleLink = (publicUrl: string): string => `${publicUrl}/admin/site/feedback`

/** The page of the host's own feedback. */
export const feedbackFormLink = (publicUrl: string): string => `${publicUrl}/admin/feedback`

const OCCASIONS: Readonly<Record<FeedbackOccasion, string>> = {
  wedding: 'mariage',
  birthday: 'anniversaire',
  family: 'fête de famille',
  friends: 'soirée entre amis',
  company: 'événement d’entreprise',
  association: 'association',
  other: 'autre',
}

export interface FeedbackReceivedMailInput {
  readonly to: EmailAddress
  readonly rating: FeedbackRating
  readonly text: string
  readonly locale: string
  readonly publish: boolean
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  /** `null` when the client's name is not known any more. */
  readonly clientName: string | null
  readonly link: string
}

const line = (label: string, value: string): string => `${label}${NBSP}: ${value}`

/** To the operator: a new feedback, with what the host wrote. */
export const feedbackReceivedMail = ({
  to,
  rating,
  text,
  locale,
  publish,
  signatureName,
  occasion,
  clientName,
  link,
}: FeedbackReceivedMailInput): OutgoingMail => ({
  to,
  subject: `Nouvel avis d’hôte${NBSP}: ${rating}/5${publish ? ', publication acceptée' : ''}`,
  text: [
    line('Note', `${rating}/5`),
    line('Langue', locale),
    line('Publication acceptée', publish ? 'oui' : 'non'),
    ...(publish
      ? [
          line('Signature', signatureName ?? 'anonyme'),
          line('Occasion', occasion === null ? '-' : OCCASIONS[occasion]),
        ]
      : []),
    line('Client', clientName === null ? '-' : toSingleLine(clientName)),
    '',
    text === '' ? '(pas de texte)' : text,
    '',
    line('La console', link),
    '',
  ].join('\n'),
})

export interface FeedbackWithdrawnMailInput {
  readonly to: EmailAddress
  readonly id: string
  readonly link: string
}

/** To the operator: a feedback that may be on the site was taken back, it must come off it. */
export const feedbackWithdrawnMail = ({
  to,
  id,
  link,
}: FeedbackWithdrawnMailInput): OutgoingMail => ({
  to,
  subject: `Avis retiré, à enlever du site`,
  text: [
    `L’auteur d’un avis dont il avait accepté la publication l’a retiré${NBSP}: s’il est sur le site, il est à enlever.`,
    line('Identifiant', id),
    '',
    line('La console', link),
    '',
  ].join('\n'),
})
