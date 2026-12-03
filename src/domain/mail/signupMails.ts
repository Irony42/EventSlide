import { DomainError } from '../shared/errors'
import { err, ok, type Result } from '../shared/result'
import type { ClientLocale } from '../clients/clientLocale'
import type { EmailAddress } from '../users/emailAddress'
import type { OutgoingMail } from './outgoingMail'

/**
 * The four messages self-service signup adds (spec 31 section 8, ADR 0018), in the seven languages the
 * product speaks. Everything `invitationMail` and `passwordResetMail` argue applies: plain text only,
 * **one link** on a line of its own, no image, no tracking, no second URL, and no word about whether
 * the address already has an account (the confirmation is the same for every address, which is what
 * keeps the form from being an oracle).
 *
 * - {@link signupConfirmationMail}: to the visitor, a link to confirm the address (valid 24 hours).
 * - {@link signupRefusedMail}: to the visitor, when an operator refused and chose to say so. No reason.
 *   The one link is the self-hosting guide. Reply goes to the contact address.
 * - {@link signupOperatorNoticeMail}: to the operator, a count and a link to the console. It carries
 *   no address and no name: a mailbox is not where a stranger's data should travel.
 * - {@link welcomeMail}: to the first owner of a fresh client, three first steps. The one link is the
 *   guides; a question goes to the contact address, named in the text and set as the reply address.
 *
 * Pure: a function of its arguments.
 */

/** The no-break space French puts before : ; ! ? and inside « ». Built, so no editor shows it as a plain space. */
const NBSP = String.fromCodePoint(0xa0)

const HELLO: Readonly<Record<ClientLocale, string>> = {
  fr: 'Bonjour,',
  en: 'Hello,',
  de: 'Guten Tag,',
  es: 'Hola,',
  it: 'Buongiorno,',
  nl: 'Hallo,',
  pt: 'Olá,',
}

/* ------------------------------------------------------------------------------------------------ */

export interface SignupConfirmationMailInput {
  readonly to: EmailAddress
  readonly locale: ClientLocale
  /** The absolute URL carrying the token. */
  readonly link: string
  /** How long the link works, in whole hours. */
  readonly lifetimeHours: number
  /**
   * Whether the box is in mode `open`, where the page behind the link asks for a password (spec 37). In `review`
   * the page is the button alone and the mail says nothing about choosing one. Even in `open` it does not promise
   * an immediate opening: the disk guard may hold the request back.
   */
  readonly open: boolean
}

interface ConfirmationTemplate {
  readonly subject: string
  readonly intro: string
  readonly open: (hours: number) => string
  /** What the page behind the link does (spec 37): the password is chosen there, and the account opens with it. */
  readonly page: string
  readonly ignore: string
}

const CONFIRMATION: Readonly<Record<ClientLocale, ConfirmationTemplate>> = {
  fr: {
    subject: 'Confirmez votre adresse pour créer votre compte EventSlide',
    intro: 'Quelqu’un a demandé la création d’un compte EventSlide avec cette adresse.',
    open: (hours) =>
      hours === 1
        ? `Pour confirmer que c’est bien vous, ouvrez ce lien dans l’heure qui vient${NBSP}:`
        : `Pour confirmer que c’est bien vous, ouvrez ce lien dans les ${hours} heures qui viennent${NBSP}:`,
    page: 'Sur la page, choisissez votre mot de passe pour ouvrir votre compte.',
    ignore: `Vous n’avez rien demandé${NBSP}? Ignorez ce message, rien ne sera créé.`,
  },
  en: {
    subject: 'Confirm your address to create your EventSlide account',
    intro: 'Someone asked for an EventSlide account to be created with this address.',
    open: (hours) =>
      `To confirm it was you, open this link within the next ${hours === 1 ? 'hour' : `${hours} hours`}:`,
    page: 'On the page, choose your password to open your account.',
    ignore: 'You did not ask for this? Ignore this message, nothing will be created.',
  },
  de: {
    subject: 'Bestätigen Sie Ihre Adresse, um Ihr EventSlide-Konto zu erstellen',
    intro: 'Jemand hat die Erstellung eines EventSlide-Kontos mit dieser Adresse beantragt.',
    open: (hours) =>
      `Um zu bestätigen, dass Sie es waren, öffnen Sie diesen Link innerhalb der nächsten ${hours === 1 ? 'Stunde' : `${hours} Stunden`}:`,
    page: 'Wählen Sie auf der Seite Ihr Passwort, um Ihr Konto zu eröffnen.',
    ignore: 'Sie haben nichts beantragt? Ignorieren Sie diese Nachricht, es wird nichts erstellt.',
  },
  es: {
    subject: 'Confirme su dirección para crear su cuenta de EventSlide',
    intro: 'Alguien ha solicitado crear una cuenta de EventSlide con esta dirección.',
    open: (hours) =>
      `Para confirmar que fue usted, abra este enlace ${hours === 1 ? 'en la próxima hora' : `en las próximas ${hours} horas`}:`,
    page: 'En la página, elija su contraseña para abrir su cuenta.',
    ignore: '¿No ha pedido nada? Ignore este mensaje, no se creará nada.',
  },
  it: {
    subject: 'Confermi il suo indirizzo per creare il suo account EventSlide',
    intro: 'Qualcuno ha richiesto la creazione di un account EventSlide con questo indirizzo.',
    open: (hours) =>
      `Per confermare che è stato lei, apra questo link ${hours === 1 ? 'entro la prossima ora' : `entro le prossime ${hours} ore`}:`,
    page: 'Nella pagina, scelga la password per aprire il suo account.',
    ignore: 'Non ha chiesto nulla? Ignori questo messaggio, non verrà creato nulla.',
  },
  nl: {
    subject: 'Bevestig je e-mailadres om je EventSlide-account aan te maken',
    intro: 'Iemand heeft gevraagd om een EventSlide-account aan te maken met dit e-mailadres.',
    open: (hours) =>
      `Om te bevestigen dat jij het was, open je deze link binnen ${hours === 1 ? 'het komende uur' : `de komende ${hours} uur`}:`,
    page: 'Kies op de pagina je wachtwoord om je account te openen.',
    ignore: 'Heb je dit niet aangevraagd? Negeer dit bericht, er wordt niets aangemaakt.',
  },
  pt: {
    subject: 'Confirme seu endereço para criar sua conta no EventSlide',
    intro: 'Alguém pediu a criação de uma conta no EventSlide com este endereço.',
    open: (hours) =>
      `Para confirmar que foi você, abra este link ${hours === 1 ? 'na próxima hora' : `nas próximas ${hours} horas`}:`,
    page: 'Na página, escolha sua senha para abrir sua conta.',
    ignore: 'Você não pediu nada? Ignore esta mensagem, nada será criado.',
  },
}

export const signupConfirmationMail = ({
  to,
  locale,
  link,
  lifetimeHours,
  open,
}: SignupConfirmationMailInput): Result<OutgoingMail, DomainError> => {
  // "within the next 1.5 hours" or "NaN hours" is a bug in the caller, not a mail to send.
  if (!Number.isInteger(lifetimeHours) || lifetimeHours < 1) {
    return err(DomainError.invalid('signup.confirmation.lifetimeInvalid'))
  }
  const template = CONFIRMATION[locale]
  const before = [HELLO[locale], '', template.intro, '', template.open(lifetimeHours)].join('\n')
  const after = [...(open ? [template.page, ''] : []), template.ignore, '', 'EventSlide'].join('\n')
  return ok({
    to,
    subject: template.subject,
    text: `${before}\n\n${link}\n\n${after}\n`,
  })
}

/**
 * Where a confirmation link points: a path under the public origin, token in the path (see
 * `invitationLink`), and the person's language in the query so the page opens in the language of the mail.
 * The query holds a locale code only, never anything about the person.
 */
export const signupConfirmLink = (publicUrl: string, token: string, locale: ClientLocale): string =>
  `${publicUrl}/signup/confirm/${encodeURIComponent(token)}?lang=${locale}`

/* ------------------------------------------------------------------------------------------------ */

export interface SignupRefusedMailInput {
  readonly to: EmailAddress
  readonly locale: ClientLocale
  /** The self-hosting documentation. */
  readonly selfHostLink: string
  /** Answers to this mail go here; absent on a box that names no contact. */
  readonly replyTo?: EmailAddress
}

interface RefusedTemplate {
  readonly subject: string
  readonly body: string
  readonly selfHost: string
}

const REFUSED: Readonly<Record<ClientLocale, RefusedTemplate>> = {
  fr: {
    subject: 'Votre demande de compte EventSlide',
    body: 'Je ne peux pas ouvrir de compte pour le moment.',
    selfHost: `Vous pouvez héberger EventSlide vous-même, le guide est ici${NBSP}:`,
  },
  en: {
    subject: 'Your EventSlide account request',
    body: 'I cannot open an account for the moment.',
    selfHost: 'You can host EventSlide yourself, the guide is here:',
  },
  de: {
    subject: 'Ihre Anfrage für ein EventSlide-Konto',
    body: 'Ich kann im Moment kein Konto eröffnen.',
    selfHost: 'Sie können EventSlide selbst hosten, die Anleitung finden Sie hier:',
  },
  es: {
    subject: 'Su solicitud de cuenta de EventSlide',
    body: 'Por el momento no puedo abrir una cuenta.',
    selfHost: 'Puede alojar EventSlide usted mismo, la guía está aquí:',
  },
  it: {
    subject: 'La sua richiesta di account EventSlide',
    body: 'Al momento non posso aprire un account.',
    selfHost: 'Può ospitare EventSlide da sé, la guida è qui:',
  },
  nl: {
    subject: 'Je aanvraag voor een EventSlide-account',
    body: 'Ik kan op dit moment geen account openen.',
    selfHost: 'Je kunt EventSlide zelf hosten, de handleiding staat hier:',
  },
  pt: {
    subject: 'Seu pedido de conta no EventSlide',
    body: 'No momento não posso abrir uma conta.',
    selfHost: 'Você pode hospedar o EventSlide por conta própria, o guia está aqui:',
  },
}

export const signupRefusedMail = ({
  to,
  locale,
  selfHostLink,
  replyTo,
}: SignupRefusedMailInput): OutgoingMail => {
  const template = REFUSED[locale]
  const text = [
    HELLO[locale],
    '',
    template.body,
    '',
    template.selfHost,
    '',
    selfHostLink,
    '',
    'EventSlide',
    '',
  ].join('\n')
  return { to, subject: template.subject, text, ...(replyTo === undefined ? {} : { replyTo }) }
}

/* ------------------------------------------------------------------------------------------------ */

export type SignupNoticeKind = 'opened' | 'waiting'

export interface SignupOperatorNoticeMailInput {
  readonly to: EmailAddress
  readonly locale: ClientLocale
  /** `opened`: accounts opened by themselves. `waiting`: requests that need a decision. */
  readonly kind: SignupNoticeKind
  /** How many, at least one. */
  readonly count: number
  /** A second count to tell in the same mail: what the throttle held back, of the other kind. */
  readonly also?: { readonly kind: SignupNoticeKind; readonly count: number }
  /** The console page that lists them. */
  readonly link: string
}

interface NoticeTemplate {
  readonly subjects: Readonly<Record<SignupNoticeKind, (count: number) => string>>
  readonly open: string
}

const NOTICE: Readonly<Record<ClientLocale, NoticeTemplate>> = {
  fr: {
    subjects: {
      opened: (n) => (n === 1 ? '1 nouveau compte EventSlide' : `${n} nouveaux comptes EventSlide`),
      waiting: (n) => (n === 1 ? '1 inscription à valider' : `${n} inscriptions à valider`),
    },
    open: `Le détail est dans la console${NBSP}:`,
  },
  en: {
    subjects: {
      opened: (n) => (n === 1 ? '1 new EventSlide account' : `${n} new EventSlide accounts`),
      waiting: (n) => (n === 1 ? '1 signup to review' : `${n} signups to review`),
    },
    open: 'The details are in the console:',
  },
  de: {
    subjects: {
      opened: (n) => (n === 1 ? '1 neues EventSlide-Konto' : `${n} neue EventSlide-Konten`),
      waiting: (n) => (n === 1 ? '1 Anmeldung zu prüfen' : `${n} Anmeldungen zu prüfen`),
    },
    open: 'Die Einzelheiten stehen in der Konsole:',
  },
  es: {
    subjects: {
      opened: (n) =>
        n === 1 ? '1 cuenta nueva de EventSlide' : `${n} cuentas nuevas de EventSlide`,
      waiting: (n) => (n === 1 ? '1 registro por revisar' : `${n} registros por revisar`),
    },
    open: 'Los detalles están en la consola:',
  },
  it: {
    subjects: {
      opened: (n) => (n === 1 ? '1 nuovo account EventSlide' : `${n} nuovi account EventSlide`),
      waiting: (n) => (n === 1 ? '1 iscrizione da verificare' : `${n} iscrizioni da verificare`),
    },
    open: 'I dettagli sono nella console:',
  },
  nl: {
    subjects: {
      opened: (n) => (n === 1 ? '1 nieuw EventSlide-account' : `${n} nieuwe EventSlide-accounts`),
      waiting: (n) =>
        n === 1 ? '1 aanmelding om te beoordelen' : `${n} aanmeldingen om te beoordelen`,
    },
    open: 'De details staan in de console:',
  },
  pt: {
    subjects: {
      opened: (n) => (n === 1 ? '1 nova conta no EventSlide' : `${n} novas contas no EventSlide`),
      waiting: (n) => (n === 1 ? '1 cadastro para revisar' : `${n} cadastros para revisar`),
    },
    open: 'Os detalhes estão no console:',
  },
}

export const signupOperatorNoticeMail = ({
  to,
  locale,
  kind,
  count,
  also,
  link,
}: SignupOperatorNoticeMailInput): Result<OutgoingMail, DomainError> => {
  // A notice about nothing is a bug in the caller, not a mail to send.
  if (!Number.isInteger(count) || count < 1) {
    return err(DomainError.invalid('signup.notice.countInvalid'))
  }
  if (also !== undefined && (!Number.isInteger(also.count) || also.count < 1)) {
    return err(DomainError.invalid('signup.notice.countInvalid'))
  }
  const template = NOTICE[locale]
  const lines = [template.subjects[kind](count)]
  if (also !== undefined) lines.push(template.subjects[also.kind](also.count))
  const subject = lines.join(' · ')
  return ok({ to, subject, text: `${lines.join('\n')}\n\n${template.open}\n\n${link}\n` })
}

/** The operator's page of signups. */
export const signupConsoleLink = (publicUrl: string): string => `${publicUrl}/admin/site/signups`

/* ------------------------------------------------------------------------------------------------ */

export interface WelcomeMailInput {
  readonly to: EmailAddress
  readonly locale: ClientLocale
  /** The site's guides, the one link. */
  readonly guidesLink: string
  /** The contact address: named in the text, and where a reply goes. */
  readonly contact: EmailAddress
}

interface WelcomeTemplate {
  readonly subject: string
  readonly intro: string
  readonly steps: readonly [string, string, string]
  readonly guides: string
  readonly question: (contact: string) => string
}

const WELCOME: Readonly<Record<ClientLocale, WelcomeTemplate>> = {
  fr: {
    subject: 'Bienvenue sur EventSlide',
    intro: `Votre compte est prêt. Pour commencer${NBSP}:`,
    steps: [
      '1. Créez votre événement.',
      '2. Imprimez le QR code pour vos invités.',
      '3. Testez le mur avec quelques photos.',
    ],
    guides: `Les guides pas à pas sont ici${NBSP}:`,
    question: (contact) => `Une question${NBSP}? Écrivez à ${contact}.`,
  },
  en: {
    subject: 'Welcome to EventSlide',
    intro: 'Your account is ready. To get started:',
    steps: [
      '1. Create your event.',
      '2. Print the QR code for your guests.',
      '3. Try the wall with a few photos.',
    ],
    guides: 'The step-by-step guides are here:',
    question: (contact) => `A question? Write to ${contact}.`,
  },
  de: {
    subject: 'Willkommen bei EventSlide',
    intro: 'Ihr Konto ist bereit. So fangen Sie an:',
    steps: [
      '1. Erstellen Sie Ihre Veranstaltung.',
      '2. Drucken Sie den QR-Code für Ihre Gäste.',
      '3. Testen Sie die Wand mit ein paar Fotos.',
    ],
    guides: 'Die Schritt-für-Schritt-Anleitungen finden Sie hier:',
    question: (contact) => `Eine Frage? Schreiben Sie an ${contact}.`,
  },
  es: {
    subject: 'Bienvenido a EventSlide',
    intro: 'Su cuenta está lista. Para empezar:',
    steps: [
      '1. Cree su evento.',
      '2. Imprima el código QR para sus invitados.',
      '3. Pruebe el muro con unas fotos.',
    ],
    guides: 'Las guías paso a paso están aquí:',
    question: (contact) => `¿Una pregunta? Escriba a ${contact}.`,
  },
  it: {
    subject: 'Benvenuto su EventSlide',
    intro: 'Il suo account è pronto. Per iniziare:',
    steps: [
      '1. Crei il suo evento.',
      '2. Stampi il QR code per i suoi ospiti.',
      '3. Provi il muro con qualche foto.',
    ],
    guides: 'Le guide passo passo sono qui:',
    question: (contact) => `Una domanda? Scriva a ${contact}.`,
  },
  nl: {
    subject: 'Welkom bij EventSlide',
    intro: 'Je account is klaar. Zo begin je:',
    steps: [
      '1. Maak je evenement aan.',
      '2. Print de QR-code voor je gasten.',
      '3. Test het scherm met een paar foto’s.',
    ],
    guides: 'De stapsgewijze handleidingen staan hier:',
    question: (contact) => `Een vraag? Schrijf naar ${contact}.`,
  },
  pt: {
    subject: 'Boas-vindas ao EventSlide',
    intro: 'Sua conta está pronta. Para começar:',
    steps: [
      '1. Crie seu evento.',
      '2. Imprima o QR code para seus convidados.',
      '3. Teste o telão com algumas fotos.',
    ],
    guides: 'Os guias passo a passo estão aqui:',
    question: (contact) => `Alguma dúvida? Escreva para ${contact}.`,
  },
}

export const welcomeMail = ({
  to,
  locale,
  guidesLink,
  contact,
}: WelcomeMailInput): OutgoingMail => {
  const template = WELCOME[locale]
  const text = [
    HELLO[locale],
    '',
    template.intro,
    '',
    ...template.steps,
    '',
    template.guides,
    '',
    guidesLink,
    '',
    template.question(contact.value),
    '',
    'EventSlide',
    '',
  ].join('\n')
  return { to, subject: template.subject, text, replyTo: contact }
}
