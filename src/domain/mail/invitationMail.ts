import type { ClientLocale } from '../clients/clientLocale'
import type { ClientRole } from '../clients/clientRole'
import type { EmailAddress } from '../users/emailAddress'
import type { AccountTokenEventRole } from '../users/accountToken'
import type { OutgoingMail } from './outgoingMail'
import { toSingleLine } from '../shared/plainText'

/**
 * The message that carries an invitation link (docs/ROADMAP.md §10.3; free plan G2-09, paid
 * plan P3-10), in the seven languages the product speaks.
 *
 * **Everything `passwordResetMail` argues applies, and one more thing does.** Plain text only,
 * one link, on a line of its own, no image and no second URL: an invitation link is a password
 * reset for an account that does not exist yet, and a message that is only text has nothing
 * else to go wrong.
 *
 * **It is neutral about who is writing.** The recipient may never have heard of the host, the
 * operator or the person who typed their address; an invitation mail is also the one message
 * this product sends to a stranger on someone else's say-so. So it says what it offers and
 * what it costs to ignore it: nothing happens until the link is opened. It does not name the
 * inviter, which is a person's name the recipient did not choose to receive, and it never says
 * whether the address already has an account — the mail is the same for an address that does
 * and one that does not, which is what keeps the invitation form from being an oracle for who
 * uses the box.
 *
 * What it does name is the **target**: the event, or the client's space. That is content a
 * person typed (CLAUDE.md §6) and is printed as written, in whatever language it was written
 * in, only folded to one line (`toSingleLine`: invisible characters removed, spaces collapsed) so a name cannot lay out the message,
 * and left out altogether when it carries something a mail client would turn into a link or a number to call
 * ({@link printableName}).
 *
 * Pure: a function of its arguments. The lifetime it quotes is passed in, so the message can
 * never promise longer than the token lives.
 */

/** What the link opens, as the mail needs to say it: a client's space carries the role. */
export type InvitationMailTarget =
  | { readonly kind: 'event'; readonly name: string; readonly role: AccountTokenEventRole }
  | { readonly kind: 'client'; readonly name: string; readonly role: ClientRole }

export interface InvitationMailInput {
  readonly to: EmailAddress
  readonly locale: ClientLocale
  /** The absolute URL carrying the token. */
  readonly link: string
  readonly target: InvitationMailTarget
  /** How long the link works, in whole days. */
  readonly lifetimeDays: number
}

type Offer = 'moderateEvent' | 'coHostEvent' | 'manageClient' | 'joinClient'

interface Template {
  readonly subjects: {
    readonly event: string
    readonly coHostEvent: string
    readonly client: string
  }
  readonly greeting: string
  /** What is offered; `name` is already flattened, or `null` when it is not printed ({@link printableName}). */
  readonly offer: Readonly<Record<Offer, (name: string | null) => string>>
  readonly open: (days: number) => string
  readonly ignore: string
}

const TEMPLATES: Readonly<Record<ClientLocale, Template>> = {
  fr: {
    subjects: {
      event: 'Invitation à modérer un événement sur EventSlide',
      coHostEvent: 'Invitation à co-organiser un événement sur EventSlide',
      client: 'Invitation à rejoindre EventSlide',
    },
    greeting: 'Bonjour,',
    offer: {
      moderateEvent: (name) =>
        name === null
          ? 'Vous êtes invité(e) à modérer un événement sur EventSlide.'
          : `Vous êtes invité(e) à modérer l'événement «\u00a0${name}\u00a0» sur EventSlide.`,
      coHostEvent: (name) =>
        name === null
          ? 'Vous êtes invité(e) à co-organiser un événement sur EventSlide\u00a0: réglages, invitations, photos et album.'
          : `Vous êtes invité(e) à co-organiser «\u00a0${name}\u00a0» sur EventSlide\u00a0: réglages, invitations, photos et album.`,
      manageClient: (name) =>
        name === null
          ? 'Vous êtes invité(e) à gérer un espace EventSlide.'
          : `Vous êtes invité(e) à gérer l'espace EventSlide «\u00a0${name}\u00a0».`,
      joinClient: (name) =>
        name === null
          ? 'Vous êtes invité(e) à rejoindre un espace EventSlide.'
          : `Vous êtes invité(e) à rejoindre l'espace EventSlide «\u00a0${name}\u00a0».`,
    },
    open: (days) =>
      `Pour accepter, ouvrez ce lien dans les ${days} jours qui viennent. Il ne peut servir qu'une seule fois\u00a0:`,
    ignore:
      "Si vous n'attendiez pas cette invitation, ignorez ce message : rien ne se passe tant que ce lien n'est pas ouvert.",
  },
  en: {
    subjects: {
      event: 'You are invited to moderate an event on EventSlide',
      coHostEvent: 'You are invited to co-host an event on EventSlide',
      client: 'You are invited to EventSlide',
    },
    greeting: 'Hello,',
    offer: {
      moderateEvent: (name) =>
        name === null
          ? 'You have been invited to moderate an event on EventSlide.'
          : `You have been invited to moderate the event "${name}" on EventSlide.`,
      coHostEvent: (name) =>
        name === null
          ? 'You have been invited to co-host an event on EventSlide: settings, invitations, photos and album.'
          : `You have been invited to co-host the event "${name}" on EventSlide: settings, invitations, photos and album.`,
      manageClient: (name) =>
        name === null
          ? 'You have been invited to manage an EventSlide space.'
          : `You have been invited to manage the EventSlide space "${name}".`,
      joinClient: (name) =>
        name === null
          ? 'You have been invited to join an EventSlide space.'
          : `You have been invited to join the EventSlide space "${name}".`,
    },
    open: (days) =>
      `To accept, open this link within the next ${days} days. It can only be used once:`,
    ignore:
      'If you were not expecting this invitation, ignore this message: nothing happens until this link is opened.',
  },
  de: {
    subjects: {
      event: 'Einladung zur Moderation einer Veranstaltung auf EventSlide',
      coHostEvent: 'Einladung zur Mitorganisation einer Veranstaltung auf EventSlide',
      client: 'Einladung zu EventSlide',
    },
    greeting: 'Guten Tag,',
    offer: {
      moderateEvent: (name) =>
        name === null
          ? 'Sie wurden eingeladen, eine Veranstaltung auf EventSlide zu moderieren.'
          : `Sie wurden eingeladen, die Veranstaltung „${name}“ auf EventSlide zu moderieren.`,
      coHostEvent: (name) =>
        name === null
          ? 'Sie wurden eingeladen, eine Veranstaltung auf EventSlide mitzuorganisieren: Einstellungen, Einladungen, Fotos und Album.'
          : `Sie wurden eingeladen, die Veranstaltung „${name}“ auf EventSlide mitzuorganisieren: Einstellungen, Einladungen, Fotos und Album.`,
      manageClient: (name) =>
        name === null
          ? 'Sie wurden eingeladen, einen EventSlide-Bereich zu verwalten.'
          : `Sie wurden eingeladen, den EventSlide-Bereich „${name}“ zu verwalten.`,
      joinClient: (name) =>
        name === null
          ? 'Sie wurden eingeladen, einem EventSlide-Bereich beizutreten.'
          : `Sie wurden eingeladen, dem EventSlide-Bereich „${name}“ beizutreten.`,
    },
    open: (days) =>
      `Zum Annehmen öffnen Sie diesen Link innerhalb der nächsten ${days} Tage. Er kann nur einmal verwendet werden:`,
    ignore:
      'Wenn Sie diese Einladung nicht erwartet haben, ignorieren Sie diese Nachricht: Es passiert nichts, solange dieser Link nicht geöffnet wird.',
  },
  es: {
    subjects: {
      event: 'Invitación para moderar un evento en EventSlide',
      coHostEvent: 'Invitación a coorganizar un evento en EventSlide',
      client: 'Invitación a EventSlide',
    },
    greeting: 'Hola,',
    offer: {
      moderateEvent: (name) =>
        name === null
          ? 'Le han invitado a moderar un evento en EventSlide.'
          : `Le han invitado a moderar el evento «${name}» en EventSlide.`,
      coHostEvent: (name) =>
        name === null
          ? 'Le han invitado a coorganizar un evento en EventSlide: ajustes, invitaciones, fotos y álbum.'
          : `Le han invitado a coorganizar el evento «${name}» en EventSlide: ajustes, invitaciones, fotos y álbum.`,
      manageClient: (name) =>
        name === null
          ? 'Le han invitado a gestionar un espacio de EventSlide.'
          : `Le han invitado a gestionar el espacio de EventSlide «${name}».`,
      joinClient: (name) =>
        name === null
          ? 'Le han invitado a unirse a un espacio de EventSlide.'
          : `Le han invitado a unirse al espacio de EventSlide «${name}».`,
    },
    open: (days) =>
      `Para aceptar, abra este enlace en los próximos ${days} días. Solo puede usarse una vez:`,
    ignore:
      'Si no esperaba esta invitación, ignore este mensaje: no ocurre nada mientras no se abra este enlace.',
  },
  it: {
    subjects: {
      event: 'Invito a moderare un evento su EventSlide',
      coHostEvent: 'Invito a co-organizzare un evento su EventSlide',
      client: 'Invito a EventSlide',
    },
    greeting: 'Buongiorno,',
    offer: {
      moderateEvent: (name) =>
        name === null
          ? 'È stato invitato a moderare un evento su EventSlide.'
          : `È stato invitato a moderare l'evento «${name}» su EventSlide.`,
      coHostEvent: (name) =>
        name === null
          ? 'È stato invitato a co-organizzare un evento su EventSlide: impostazioni, inviti, foto e album.'
          : `È stato invitato a co-organizzare l'evento «${name}» su EventSlide: impostazioni, inviti, foto e album.`,
      manageClient: (name) =>
        name === null
          ? 'È stato invitato a gestire uno spazio EventSlide.'
          : `È stato invitato a gestire lo spazio EventSlide «${name}».`,
      joinClient: (name) =>
        name === null
          ? 'È stato invitato a unirsi a uno spazio EventSlide.'
          : `È stato invitato a unirsi allo spazio EventSlide «${name}».`,
    },
    open: (days) =>
      `Per accettare, apra questo link entro i prossimi ${days} giorni. Può essere usato una sola volta:`,
    ignore:
      'Se non si aspettava questo invito, ignori questo messaggio: non succede nulla finché questo link non viene aperto.',
  },
  nl: {
    subjects: {
      event: 'Uitnodiging om een evenement op EventSlide te modereren',
      coHostEvent: 'Uitnodiging om een evenement op EventSlide mee te organiseren',
      client: 'Uitnodiging voor EventSlide',
    },
    greeting: 'Hallo,',
    offer: {
      moderateEvent: (name) =>
        name === null
          ? 'Je bent uitgenodigd om een evenement op EventSlide te modereren.'
          : `Je bent uitgenodigd om het evenement “${name}” op EventSlide te modereren.`,
      coHostEvent: (name) =>
        name === null
          ? 'Je bent uitgenodigd om een evenement op EventSlide mee te organiseren: instellingen, uitnodigingen, foto’s en album.'
          : `Je bent uitgenodigd om het evenement “${name}” op EventSlide mee te organiseren: instellingen, uitnodigingen, foto’s en album.`,
      manageClient: (name) =>
        name === null
          ? 'Je bent uitgenodigd om een EventSlide-omgeving te beheren.'
          : `Je bent uitgenodigd om de EventSlide-omgeving “${name}” te beheren.`,
      joinClient: (name) =>
        name === null
          ? 'Je bent uitgenodigd om je aan te sluiten bij een EventSlide-omgeving.'
          : `Je bent uitgenodigd om je aan te sluiten bij de EventSlide-omgeving “${name}”.`,
    },
    open: (days) =>
      `Om te accepteren, open je deze link binnen de komende ${days} dagen. Hij kan maar één keer worden gebruikt:`,
    ignore:
      'Verwachtte je deze uitnodiging niet? Negeer dan dit bericht: er gebeurt niets zolang deze link niet wordt geopend.',
  },
  pt: {
    subjects: {
      event: 'Convite para moderar um evento no EventSlide',
      coHostEvent: 'Convite para coorganizar um evento no EventSlide',
      client: 'Convite para o EventSlide',
    },
    greeting: 'Olá,',
    offer: {
      moderateEvent: (name) =>
        name === null
          ? 'Você recebeu um convite para moderar um evento no EventSlide.'
          : `Você recebeu um convite para moderar o evento “${name}” no EventSlide.`,
      coHostEvent: (name) =>
        name === null
          ? 'Você recebeu um convite para coorganizar um evento no EventSlide: configurações, convites, fotos e álbum.'
          : `Você recebeu um convite para coorganizar o evento “${name}” no EventSlide: configurações, convites, fotos e álbum.`,
      manageClient: (name) =>
        name === null
          ? 'Você recebeu um convite para gerenciar um espaço do EventSlide.'
          : `Você recebeu um convite para gerenciar o espaço do EventSlide “${name}”.`,
      joinClient: (name) =>
        name === null
          ? 'Você recebeu um convite para entrar em um espaço do EventSlide.'
          : `Você recebeu um convite para entrar no espaço do EventSlide “${name}”.`,
    },
    open: (days) =>
      `Para aceitar, abra este link nos próximos ${days} dias. Ele só pode ser usado uma vez:`,
    ignore:
      'Se você não esperava este convite, ignore esta mensagem: nada acontece enquanto este link não for aberto.',
  },
}

/**
 * Something a mail client would turn into a link or a number to call: a scheme, `www.`, an address
 * (`@`), a dot between letters (`pay-here.example`), or nine digits or more in a row, single spaces,
 * dots or dashes allowed between them (`01 23 45 67 89`, `+33.6.12.34.56.78`). A slash is not a
 * separator, and eight digits are not enough, so a date (`12/06/2026`, `12.06.2026`) or a span of
 * two years (`2025-2026`) is not a number to call; a French number has ten, a Belgian one nine.
 *
 * Both err on the side of leaving a name out, on purpose: a dot glued between two words
 * (`St.Louis`) or a run of three years reads as a lure here, and the mail then says "an event",
 * which costs the recipient a word and nothing else. They lower the risk, they do not remove it: a
 * short number, or a lure with no link and no number, still prints inside its quotes, in a message
 * that is plain text with one link of the box's own.
 */
const LINKISH = /:\/\/|www\.|@|\p{L}\.\p{L}{2}/iu
const PHONEISH = /\p{Nd}(?:[ .-]?\p{Nd}){8,}/u

/**
 * The target's name as the mail may print it, or `null` when it must not be printed.
 *
 * The invitation goes to a stranger, from the box's own sender and domain, with words a host chose:
 * on a box with open signup, anyone can make an event called "Payment refused, call 01 23 45 67 89"
 * and have this mail carry it to any address (security review 05/12, L3). Quoting it is not enough:
 * the mail client links an address or a domain wherever it stands, and a number reads as one to call.
 * So a name that carries either is left out and the sentence names "an event" instead; the link still
 * opens the right one, and the page behind it shows the name in the box's own frame. An ordinary name
 * (`Mariage de Camille & Sacha 2026`) is printed as before.
 */
export const printableName = (raw: string): string | null => {
  const name = toSingleLine(raw)
  // Judged on the compatibility form, printed as written: NFKC folds the fullwidth dot, at sign and
  // digits (`．`, `＠`, `０１`) that some clients link or dial like their ASCII twins.
  const judged = name.normalize('NFKC')
  if (name === '' || LINKISH.test(judged) || PHONEISH.test(judged)) return null
  return name
}

const offerFor = (target: InvitationMailTarget): Offer => {
  if (target.kind === 'event') return target.role === 'cohost' ? 'coHostEvent' : 'moderateEvent'
  return target.role === 'owner' ? 'manageClient' : 'joinClient'
}

export const invitationMail = ({
  to,
  locale,
  link,
  target,
  lifetimeDays,
}: InvitationMailInput): OutgoingMail => {
  const template = TEMPLATES[locale]
  const offer = template.offer[offerFor(target)](printableName(target.name))

  const before = [template.greeting, '', offer, '', template.open(lifetimeDays)].join('\n')
  const after = [template.ignore, '', 'EventSlide'].join('\n')

  return {
    to,
    subject:
      target.kind === 'event' && target.role === 'cohost'
        ? template.subjects.coHostEvent
        : template.subjects[target.kind],
    text: `${before}\n\n${link}\n\n${after}\n`,
  }
}

/**
 * Where an invitation link points: a **path** under the instance's public origin, with the
 * token in it rather than in a query string — for the reason `passwordResetLink` gives. This
 * box's own request log writes it as `/invite/:token` (`loggablePath`), and a reverse proxy in
 * front of it is the operator's own: its access log must be told not to record `/invite/*`, as
 * the hosted instance's is (free plan F-13 and G5-02).
 *
 * `publicUrl` is the configured origin without a trailing slash (the config loader strips it), so this
 * only joins.
 */
export const invitationLink = (publicUrl: string, token: string): string =>
  `${publicUrl}/invite/${encodeURIComponent(token)}`
