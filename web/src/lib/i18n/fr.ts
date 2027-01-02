/**
 * Every user-facing string, in one place, and the source of truth for what a string is.
 *
 * Three rules the rest of the app depends on:
 *
 * 1. **The server never sends French.** It sends a stable machine code
 *    (`photo.notFound`, `event.quotaExceeded`); this file decides the wording. 1.0
 *    hardcoded French inside route handlers, so the wording could not change without
 *    editing the server and could not be translated at all.
 * 2. **Vouvoiement throughout.** A guest is somebody else's guest at somebody else's
 *    wedding — the app is the host's voice, not a friend's. Mixed registers read as
 *    sloppy, so the choice is made once, here.
 * 3. **This file decides which keys exist.** `de.ts`, `en.ts`, `es.ts` and `it.ts` are
 *    typed from `typeof fr`, so a key added here that they do not carry fails
 *    `npm run typecheck` (`translations.ts` explains the derivation). **Every section is
 *    translated** — the guest's, the host's and the room's alike.
 *
 * Tone: sentence case, no exclamation-mark inflation, and an error says what to do
 * next rather than what went wrong internally.
 *
 * **Adding a string.** Put it in the section it belongs to, as here, and the four other
 * tables stop compiling until they carry it too — if you are adding a key you are adding
 * five. The `/* ---- Added by … ---- *\/` banners in this file mark where a feature
 * branch appended, so two branches touching one section merge without meeting; they are
 * this file's convention only, and the four translations carry no copy of them.
 *
 * **What is not in this file, and must never be.** An event's name, a photo's caption, a
 * guest's display name and a mission's prompt are *content* — a person wrote them and no
 * table translates them. `content.test.ts` enforces it.
 */

import { formattersFor } from './formatters'
import type { CuratedAccent } from '../../design-system/eventTheme'
import type { BookLength } from '../bookStyle'
import type { InvitationOnlyDesign, PrintDesign } from '../print/printDesigns'
import type { PrintSwatch } from '../print/printColours'
import type {
  AlbumBookStyle,
  EventStatus,
  EventTemplateKey,
  NoticeAudience,
  NoticePublication,
  ReactionKind,
  SiteAuditEntryDto,
  ThemeFonts,
  ThemeFrame,
  ThemeGround,
  ThemeAmbiance,
  WallLayout,
} from '../api/dto'

/**
 * French counting, from `Intl` rather than from a hand-written ternary.
 *
 * The ternaries this replaces were the English rule: `count === 1 ? singular : plural`
 * puts zero in the plural, and French puts zero in the singular — so every counted
 * phrase in this file read "0 photos" where French wants "0 photo". Each of the seven
 * tables holds its own set of formatters and the phrases read identically across them.
 */
const t = formattersFor('fr')

/**
 * "de" or "d’" before a name, for the line under a guest's first photo ("Première photo
 * d’Alice", not "de Alice").
 *
 * The elision is for a vowel, an accented vowel, `y` and an *h* — the mute h of Hugo and
 * Hélène. It is deliberately simple: the few first names that begin with an aspirated h
 * (Hans, Henri in some families) would be elided too, and a table of exceptions would be wrong
 * for somebody else. A name is content, not copy, so a guess that is right for nearly every name
 * beats asking the guest how to say theirs.
 */
export const deBefore = (name: string): string =>
  /^[aeiouyàâäéèêëîïôöùûüh]/i.test(name) ? `d’${name}` : `de ${name}`

export const fr = {
  app: {
    name: 'EventSlide',
    loading: 'Chargement…',
    loadFailed: 'Chargement impossible',
    retry: 'Réessayer',
    cancel: 'Annuler',
    close: 'Fermer',
    save: 'Enregistrer',
    confirm: 'Confirmer',
    /**
     * The accessible name of the language picker (roadmap 1.5).
     *
     * Translated like everything else in this section, even though the control it names
     * shows every language in its own name: a guest using a screen reader hears this
     * label, and hearing it in a language they do not read is the same failure the
     * picker exists to fix.
     */
    language: 'Langue',
  },

  join: {
    title: 'Rejoindre la soirée',
    codeLabel: 'Code de la soirée',
    codeHint: 'Le code indiqué sur le carton ou à l’écran.',
    nameLabel: 'Votre prénom',
    nameHint: (max: number) =>
      `Il apparaîtra sous vos photos (${t.number(max)} caractères au plus). Vous pouvez le laisser vide.`,
    submit: 'Rejoindre',
    submitting: 'Connexion…',
    welcome: (eventName: string) => `Bienvenue à ${eventName}`,
    logoAlt: (eventName: string) => `Logo de ${eventName}`,
    anonymous: 'Rester anonyme',
    /* Navigation pass, batch A: leaving a wrong event, a code that opens nothing, the way to the organiser area. */
    notYourEvening: 'Ce n’est pas votre soirée ?',
    notOpenHint:
      'Si vous avez scanné un QR code, la soirée n’est peut-être pas encore ouverte, ou elle est déjà terminée. Réessayez dans un moment, ou demandez à l’organisateur.',
    /* Spec 55, 4.6: said to everyone a code or a page does not let in; it never says whether the event exists. */
    albumHint: 'La fête est passée\u00a0? Demandez à l’organisateur le lien de l’album.',
    /* UX pass H2: "not your evening" asks before it wipes the device. */
    leaveTitle: 'Quitter cette soirée sur ce téléphone ?',
    leaveBody:
      'Les photos et messages vocaux qui attendent d’être envoyés depuis ce téléphone seront supprimés. Pour gérer ou supprimer vos photos déjà envoyées, il faudra rejoindre la soirée de nouveau. Elles restent à l’écran.',
    leaveConfirm: 'Quitter la soirée',
    leaveCancel: 'Rester',
    /* Draft event (UX pass G8b): a right code on an event that has not opened. */
    notOpenYetTitle: 'Cette soirée n’est pas encore ouverte',
    notOpenYetOpensAt: (when: string) => ['Ouverture prévue', `${when}.`].join(' : '),
    notOpenYetLater: 'Votre code est bon. Revenez un peu plus tard, ou demandez à l’organisateur.',
    tryAgain: 'Réessayer',
    otherCode: 'Saisir un autre code',
    organiserLink: 'Espace organisateur',
  },

  upload: {
    intro: 'Ajoutez vos photos, elles apparaîtront sur l’écran après validation.',
    addPhotos: 'Choisir parmi vos photos',
    takePhoto: 'Prendre une photo',
    captionPlaceholder:
      'Un mot pour accompagner vos photos\u00a0? Il s’affichera avec elles sur l’écran.',
    captionPlaceholderClip:
      'Un mot pour accompagner votre vidéo\u00a0? Il s’affichera avec elle sur l’écran.',
    takePhotoOrClip: 'Prendre une photo ou une vidéo',
    addPhotosOrClips: 'Choisir parmi vos photos et vidéos',
    clipLimitLine: (seconds: number) =>
      `Vidéo\u00a0: ${t.number(seconds)}\u00a0s maximum, diffusée sans le son.`,
    sendWithClip: (count: number) =>
      t.count(count, {
        one: 'Envoyer la photo et la vidéo',
        other: `Envoyer les ${t.number(count)} photos et la vidéo`,
      }),
    pickOneClipOnly: 'Une vidéo à la fois\u00a0: seule la première est gardée.',
    pickRefused: (name: string, withClips: boolean) =>
      withClips
        ? `«\u00a0${name}\u00a0» n’est ni une photo ni une vidéo\u00a0: il a été ignoré.`
        : `«\u00a0${name}\u00a0» n’est pas une photo\u00a0: il a été ignoré.`,
    pickHeavy: (name: string) =>
      `«\u00a0${name}\u00a0» est très volumineux\u00a0: sa préparation peut prendre un moment.`,
    pickClipStillSending:
      'Une vidéo est déjà en route\u00a0: choisissez la suivante une fois qu’elle sera arrivée.',
    captionLabel: 'Légende',
    captionHint: (max: number) => `${t.number(max)} caractères maximum.`,
    send: 'Envoyer',
    sendCount: (count: number) =>
      t.count(count, {
        one: 'Envoyer la photo',
        other: `Envoyer les ${t.number(count)} photos`,
      }),
    queueEmpty: 'Aucune photo sélectionnée pour le moment.',
    foldPane: 'Réduire',
    /* The pane while a guestbook message is written (spec 55, 3.9): one line that leads back to it. */
    writingBack: 'Revenir aux photos',
    writingPhotos: (count: number) =>
      t.count(count, { one: '1 photo choisie', other: `${t.number(count)} photos choisies` }),
    writingVideo: '1 vidéo choisie',
    writingPhotosAndVideo: (count: number) =>
      t.count(count, {
        one: '1 photo et 1 vidéo choisies',
        other: `${t.number(count)} photos et 1 vidéo choisies`,
      }),
    openPane: 'Envoyer une photo',
    openPaneReady: (count: number) =>
      t.count(count, {
        one: 'Rouvrir le volet : 1 photo prête',
        other: `Rouvrir le volet\u00a0: ${t.number(count)} photos prêtes`,
      }),
    itemPending: 'Prête',
    itemUploading: 'Envoi en cours',
    itemDone: 'Envoyée',
    itemDuplicate: 'Déjà envoyée',
    itemFailed: 'Échec',
    // The guest's own photos, whatever the host decided: being told a photo is waiting
    // beats wondering whether the upload worked.
    mine: 'Vos envois',
    statusPending: 'En attente de validation',
    statusPublished: 'À l’écran',
    statusRejected: 'Non retenue',
    statusHidden: 'Retirée de l’écran',
    deleteOwn: 'Supprimer',
    deleteOwnConfirm: 'Supprimer cette photo ? Cette action est définitive.',
    eraseOpen: 'Supprimer tout ce que j’ai envoyé',
    eraseTitle: 'Tout supprimer ?',
    eraseBody:
      'Vos photos, vos vidéos, vos légendes, vos réactions et votre prénom seront effacés de la soirée : de l’écran, de l’album et de la liste de l’organisateur. C’est définitif.',
    eraseLimits:
      'Une copie déjà enregistrée par l’organisateur, par un autre invité ou par quelqu’un qui a fait une capture, ne peut pas être reprise.',
    eraseConfirm: 'Oui, tout supprimer',
    eraseCancel: 'Non, je garde',
    eraseFailed: 'La suppression n’a pas abouti. Réessayez, ou demandez à l’organisateur.',
    eraseDoneTitle: 'C’est fait',
    eraseDone:
      'Tout ce que vous aviez envoyé a été supprimé de la soirée. Vous n’êtes plus rattaché à cette soirée sur ce téléphone.',
    revokedTitle: 'Votre accès a été retiré',
    revokedBody:
      'L’organisateur a retiré votre accès : vous ne pouvez plus envoyer de photos. Vous pouvez encore effacer tout ce que vous avez envoyé.',

    /* ---------- guest surface: features/join + features/guest-upload ---------- */

    itemPreparing: 'Préparation…',
    queueLabel: 'Photos à envoyer',
    queueSummary: (done: number, total: number) =>
      t.count(done, {
        one: `${t.number(done)} envoyée sur ${t.number(total)}`,
        other: `${t.number(done)} envoyées sur ${t.number(total)}`,
      }),
    queueFailed: (count: number) =>
      t.count(count, {
        one: 'Un envoi a échoué.',
        other: `${t.number(count)} envois ont échoué.`,
      }),
    /**
     * What the pane says once every photo of the batch has arrived, in one line: how many, and
     * how many of them the event already held. The rows behind it keep each photo's own word.
     * Counted by `t.count`, so the agreement is the language's own, zero included.
     */
    queueDone: (arrived: number, already: number) => {
      if (already > 0 && already === arrived) {
        return t.count(arrived, {
          one: 'Cette photo était déjà là',
          other: `Ces ${t.number(arrived)} photos étaient déjà là`,
        })
      }
      const sent = t.count(arrived, {
        one: `${t.number(arrived)} photo envoyée`,
        other: `${t.number(arrived)} photos envoyées`,
      })
      if (already === 0) return sent
      const there = t.count(already, {
        one: `${t.number(already)} était déjà là`,
        other: `${t.number(already)} étaient déjà là`,
      })
      return `${sent} (${there})`
    },
    queueViewMine: 'Voir mes envois',
    queueDetails: 'Détails',
    queueDismiss: 'Masquer le récapitulatif',
    itemAlt: (position: number) => `Photo ${position} à envoyer`,
    itemProgress: (position: number) => `Envoi de la photo ${position}`,
    removeItem: (position: number) => `Retirer la photo ${position}`,
    retryItem: (position: number) => `Réessayer l’envoi de la photo ${position}`,
    captionRemaining: (remaining: number) =>
      t.count(remaining, {
        one: `${t.number(remaining)} caractère restant.`,
        other: `${t.number(remaining)} caractères restants.`,
      }),
    signedAs: (name: string) => `Vos photos apparaîtront sous le nom ${name}.`,
    signedAnonymous: 'Vos photos apparaîtront sans nom.',
    mineEmpty: 'Vous n’avez encore envoyé aucune photo.',
    mineFailed: 'La liste de vos envois n’a pas pu être mise à jour. Réessayez.',
    mineAlt: 'Votre photo',
    /* "Levez les yeux" (UX review 2026-10-30): a photo of the guest's goes from waiting to on the wall. */
    photoDeveloped: 'Validée ! Elle passe à l’écran dans un instant : levez les yeux.',
    photoDevelopedAway: 'Passée à l’écran.',
    deleteOwnNumbered: (position: number) => `Supprimer la photo ${position}`,
    notJoinedTitle: 'Rejoignez la soirée pour envoyer vos photos',
    notJoinedHint: 'Scannez à nouveau le QR code, ou saisissez le code de la soirée.',
    notJoinedAction: 'Saisir le code',
    /* Navigation pass, batch A: a gallery the server no longer serves. */
    galleryUnavailable:
      'Cette soirée n’est plus disponible. Vous ne pouvez plus y envoyer de photos.',
    rowUnavailable: 'Soirée indisponible.',
    galleryUnavailableAction: 'Saisir à nouveau le code',

    /* ---- Added by photo missions (ROADMAP 2.1). Keep additions inside this block. ---- */

    /**
     * The host's prompts, as a guest reads them.
     *
     * The words *around* the list are translated; the prompts themselves are not, and
     * never will be — a prompt is content the host typed in the language the evening is
     * held in, not interface copy. A German guest at a French wedding reads a French
     * prompt under a German label, which is the right way round: the prompt names
     * something that happened in that room.
     */
    missionsTitle: 'Missions',
    missionsHint: 'Touchez une mission, puis envoyez votre photo.',
    missionDone: 'Fait',
    missionChosen: 'Choisie',
    /** A once-for-the-evening prompt somebody else already answered. */
    missionDoneByRoom: 'Déjà photographiée',
    missionFor: (prompt: string) => `Ces photos compteront pour «\u00a0${prompt}\u00a0».`,

    /* ---- Added by the offline outbox. Keep additions inside this block. ---- */

    /**
     * The state a saturated venue Wi-Fi produces, said as reassurance rather than as an
     * error. A guest told "Échec" sends the photo again; a guest told it is on its way
     * puts the phone back in their pocket, which is the entire point of the feature.
     */
    itemQueued: 'Partira dès que le réseau revient',
    /**
     * Said for every photo the outbox gave up on — out of time, past the per-event
     * limit, or refused by the server on its merits. Deliberately one sentence for all
     * three: the guest's next move is identical, and three shades of "it did not go"
     * would only make them read more.
     */
    itemExpiredHint: 'Cette photo n’a pas pu être envoyée. Renvoyez-la si vous l’avez encore.',
    offlineTitle: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo attend le réseau`,
        other: `${t.number(count)} photos attendent le réseau`,
      }),
    offlineHint:
      'Elles sont enregistrées sur votre téléphone et partiront dès que la connexion revient. Vous pouvez fermer cette page.',
    offlineSending: 'Envoi des photos en attente…',
    offlineRetry: 'Envoyer maintenant',

    /* ---- Added by the guest traps and end-of-evening pass (revue UX 30/10: INV-1, 4, 7, 8). Keep additions inside this block. ---- */

    /**
     * Where this phone has no Background Sync (every iPhone): the photos leave only while
     * a page of the app is open, so "you can close this page" would be a lie that costs the
     * evening's photos. Said instead of `offlineHint`, which stays for the browsers that can.
     */
    offlineHintNoSync:
      'Elles sont enregistrées sur votre téléphone et partiront dès que la connexion revient. Gardez cette page ouverte jusque-là.',
    /** Before the guest presses « Envoyer »: nothing has left the phone yet, and the line must not read like an upload that stalled. */
    queueReady: (count: number) =>
      t.count(count, {
        one: 'Une photo prête : appuyez sur Envoyer.',
        other: `${t.number(count)} photos prêtes\u00a0: appuyez sur Envoyer.`,
      }),
    /** Stands where « Voir les photos de la soirée » is while photos are on their way: leaving would cancel them. */
    leaveWaitCount: (done: number, total: number) =>
      `Patientez, envoi en cours (${t.number(done)}/${t.number(total)})`,
    leaveWait: 'Patientez, envoi en cours…',
    /** The evening is closed: a quiet thank-you in place of the warning, counted from the list already on screen. */
    endedTitle: 'C’est fini pour ce soir.',
    endedThanks: (count: number) =>
      t.count(count, {
        one: 'Merci pour votre photo !',
        other: `Merci pour vos ${t.number(count)} photos\u00a0!`,
      }),
    endedThanksNone: 'Merci d’avoir été des nôtres !',
    endedAlbum: 'Les organisateurs partageront l’album.',
    endedPending: (count: number) =>
      t.count(count, {
        one: 'Une photo attend encore la validation de l’organisateur.',
        other: `${t.number(count)} photos attendent encore la validation de l’organisateur.`,
      }),
    queueClosed: (count: number) =>
      t.count(count, {
        one: 'La soirée est terminée\u00a0: cette photo n’a pas été envoyée.',
        other: 'La soirée est terminée\u00a0: ces photos n’ont pas été envoyées.',
      }),

    /* ---- Added by the installable app (roadmap 1.2). ---- */

    installTitle: 'Gardez la soirée à portée de main',
    /**
     * Says what it is for, not what it is. "Installer l'application" invites the
     * question a guest at a wedding will not stop to answer; "retrouvez-la sans le QR
     * code" is the reason they would want it.
     */
    installHint:
      'Ajoutez-la à votre écran d’accueil pour retrouver la soirée plus tard, sans chercher le QR code.',
    /** iOS gives no prompt at all, so the route through the share menu is the feature. */
    /**
     * No location given for the Share button, deliberately: it is at the bottom on an
     * iPhone and at the top on an iPad, and the property this browser was recognised by
     * cannot tell the two apart. Naming the wrong corner is worse than naming none.
     */
    installIosHint: 'Ouvrez le menu Partager, puis choisissez « Sur l’écran d’accueil ».',
    installAction: 'Ajouter à l’écran d’accueil',
    installDismiss: 'Masquer cette proposition',

    /* ---- Added by short video clips (roadmap 1.4). ---- */

    /**
     * The chosen video's region, worded as "vidéo" and never as "clip": `clip` is the code's
     * word for the thing; a guest at a wedding films a video. The pickers that choose it are the
     * photo pickers (`takePhotoOrClip`, `addPhotosOrClips`).
     */
    clipSection: 'Vidéo',
    /**
     * What the limits are, said with the chosen video. The line under the pickers
     * (`clipLimitLine`) says the length and the muted wall before one is chosen.
     *
     * The numbers come from the event, not from this bundle: they are the deployment's
     * `MAX_CLIP_SECONDS` and `MAX_CLIP_BYTES`, and a guest who reads them films a
     * shorter sequence instead of losing four minutes of venue Wi-Fi to a refusal.
     *
     * The second sentence is the other thing they cannot guess and would be annoyed to
     * discover: **the wall plays a clip muted.** A room with a DJ in it is not a room
     * that hears a projector, so a guest filming a speech should know before they film
     * it rather than after it is on the screen.
     */
    clipHint: (seconds: number, megabytes: number) =>
      `${t.number(seconds)} secondes et ${t.number(megabytes)} Mo maximum. La vidéo est diffusée sans le son.`,
    clipSend: 'Envoyer la vidéo',
    /** The picker's label once a recording is in hand: pressing it opens the picker. */
    /**
     * The button that empties the composer. Named after what it does, not after what the
     * guest might do next: it and the picker above were both "choisir une autre vidéo",
     * so a screen-reader user activating one of them watched the composer empty and no
     * picker open.
     */
    clipDiscard: 'Retirer cette vidéo',
    clipCancel: 'Annuler l’envoi',
    /**
     * Once the bytes are on the box there is nothing left to cancel, and the screen says
     * so rather than offering a button that lies.
     *
     * A real cancellation is not a missing button, it is a reshaping of the spine: the
     * transcode queue deduplicates **per event**, so two guests who forward the same
     * video from the group chat share one job — cancelling it would delete somebody
     * else's clip. `queued` may also only become `running`, and there is no route for a
     * guest to touch a job at all. So the honest thing is to stop promising it and to
     * name what actually happens next.
     */
    clipAlreadySent:
      'Cette vidéo est déjà sur le serveur. Elle sera traitée, puis proposée à l’organisateur.',
    /** The chosen file, before anything has been sent. */
    clipChosen: 'Vidéo prête à être envoyée',
    clipSize: (megabytes: number) => `${t.number(megabytes)} Mo`,
    /**
     * The refusals this surface makes for itself, before a byte leaves the phone.
     *
     * Both name the limit rather than saying "trop grande": a guest who is told the
     * number can act on it, and the number is the one this deployment actually enforces.
     */
    clipTooLarge: (megabytes: number) =>
      `Cette vidéo dépasse ${t.number(megabytes)} Mo. Filmez une séquence plus courte.`,
    clipTooLong: (seconds: number) =>
      `Cette vidéo dépasse ${t.number(seconds)} secondes. Filmez une séquence plus courte.`,
    clipNotAVideo: 'Ce fichier n’est pas une vidéo.',
    /**
     * The trim screen (spec 16), opened in place of a "too long" refusal. Nothing on it
     * can be wrong: the handles keep the range valid, so there is no error sentence here.
     */
    clipTrimTitle: (seconds: number) => `Choisissez les ${t.number(seconds)} secondes à garder`,
    clipTrimStart: 'Début de l’extrait',
    clipTrimEnd: 'Fin de l’extrait',
    clipTrimValue: (seconds: number) => `${t.number(seconds)} secondes`,
    clipTrimSummary: (seconds: number, maxSeconds: number) =>
      `Extrait\u00a0: ${t.number(seconds)} s sur ${t.number(maxSeconds)} s au plus`,
    clipTrimPlay: 'Lire l’extrait',
    clipTrimPause: 'Mettre en pause',
    clipTrimNoPreview: 'Aperçu indisponible sur cet appareil. L’extrait sera bien découpé.',
    clipTrimWholeFileSent:
      'Seul l’extrait choisi est conservé. Si ce téléphone ne sait pas le découper, la vidéo entière est envoyée avant d’être coupée.',
    clipSendTrimmed: 'Envoyer cet extrait',
    /**
     * The four states the job actually has, in the guest's words.
     *
     * Polled from the server rather than guessed at: a progress bar that reaches 100%
     * and then says nothing for forty seconds is how a guest concludes it failed and
     * sends the same eighty megabytes again.
     */
    clipUploading: 'Envoi de la vidéo…',
    clipQueued: 'En file d’attente…',
    clipRunning: 'Traitement de la vidéo…',
    clipDone: 'Vidéo envoyée. Elle apparaîtra à l’écran après validation.',
    clipProgress: 'Envoi de la vidéo',
    /**
     * `429 clip.queueFull`, which is the box being busy and **not** the guest's fault.
     *
     * Worded as a delay rather than as an error, and it carries the server's own
     * `Retry-After`: the condition clears in about a minute, and a guest told "réessayez
     * dans 30 secondes" waits, where a guest told "erreur" presses the button four more
     * times and makes the queue worse.
     */
    clipQueueFullRetry: (seconds: number) =>
      seconds <= 1
        ? 'Beaucoup de vidéos sont en cours de traitement. Réessayez dans un instant.'
        : `Beaucoup de vidéos sont en cours de traitement. Réessayez dans ${t.number(seconds)} secondes.`,
    /** The wait is over and the button is back. Said, so the change is not silent. */
    clipQueueFreed: 'La file s’est libérée. Vous pouvez renvoyer la vidéo.',
    /**
     * The box is still working on it after several minutes, and the screen has stopped
     * asking.
     *
     * Not "échec": the clip may very well arrive. What has ended is the watching, and the
     * sentence points the guest at the one place it will turn up — which is the whole
     * reason "Vos envois" exists.
     */
    clipStillWorking:
      'Le traitement de cette vidéo prend plus de temps que prévu. Rechargez la page dans quelques minutes pour savoir si elle a abouti.',
    /**
     * Said when the network drops mid-upload, and it is the honest half of a deliberate
     * decision: **a clip is not kept in the offline outbox.**
     *
     * A photo is stored on the device and leaves by itself. Eighty megabytes cannot be —
     * a phone holding a video it can never drain is a phone whose queue never empties,
     * and the photos behind it never leave either. So the video is not promised, and the
     * guest is told why rather than watching a row say "en attente du réseau" all
     * evening for bytes nothing will ever send.
     */
    clipNotQueued:
      'Les vidéos ne sont pas mises en attente sur votre téléphone : elles sont trop lourdes. Réessayez quand la connexion revient.',
    /** In "Vos envois", where a clip's thumbnail is its image d’aperçu. */
    mineClipAlt: 'Votre vidéo',
    mineClipBadge: 'Vidéo',
    /**
     * The same badge once the duration is known.
     *
     * It reads identically to `moderation.videoLength`, which is what "Vos envois" used
     * to render — a scope bug rather than reuse, back when `moderation` was French in
     * every language. Both are translated now, so the bug is gone on its own; the
     * duplication stays because a moderator's badge and a guest's badge are owned by
     * different audiences and free to diverge.
     */
    mineClipLength: (seconds: number) => `Vidéo · ${t.number(seconds)} s`,
    mineMission: (prompt: string) => `Mission\u00a0: ${prompt}`,
    mineChallenge: 'Défi',

    /* ---- Added by the privacy notice (roadmap 5.1). Keep additions inside this block. ---- */

    /**
     * The header line for an event that publishes on arrival.
     *
     * `intro` above promises a validation, which is false on such an event — and the
     * notice under it now says so in so many words, so the two cannot be allowed to
     * disagree on one screen. Chosen from the notice's `publication`, never guessed.
     */
    introImmediate: 'Ajoutez vos photos, elles apparaîtront tout de suite sur l’écran.',
    /**
     * The way back to the notice once it has been read, and the title of the dialog it
     * opens. Worded as the guest's question rather than as "Confidentialité", which is a
     * legal page's word and not something a wedding guest looks for.
     */
    noticeLink: 'Comment vos photos sont utilisées',
    noticeTitle: 'Avant votre première photo',
    /**
     * The same card shown again, because what the notice states has changed since the guest
     * agreed. It says that the rules changed, and that it cannot tell which (the client
     * only knows the revision moved): a notice that reappears unexplained reads as a bug.
     */
    noticeEyebrow: 'Bon à savoir',
    noticeChangedTitle: 'Ces informations ont changé',
    noticeChangedHint:
      'Les règles ont changé depuis votre accord, sans que nous puissions dire lesquelles. Le détail les donne toutes.',
    noticeAcknowledge: 'J’ai compris',
    /**
     * The gist above the folded detail (spec 55, 3.10): three short answers, each read from the notice the
     * server sent (`noticeGist`): who sees a photo, how long it stays, how one is taken down.
     */
    noticeGist: {
      seen: {
        afterReview:
          'Validées, vos photos vont à l’écran, chez les invités et dans l’album que l’organisateur peut partager.',
        immediate:
          'Vos photos vont tout de suite à l’écran, chez les invités et dans l’album que l’organisateur peut partager.',
      } satisfies Record<NoticePublication, string>,
      held: 'Jusqu’à la révélation, seuls l’organisateur et son équipe les voient.',
      heldAt: (time: string) =>
        `Jusqu’à la révélation à ${time}, seuls l’organisateur et son équipe les voient.`,
      heldOn: (when: string) =>
        `Jusqu’à la révélation, le ${when}, seuls l’organisateur et son équipe les voient.`,
      keptDays: (days: number) =>
        t.count(days, {
          one: `Elles sont effacées ${t.number(days)} jour après que l’organisateur a terminé la soirée.`,
          other: `Elles sont effacées ${t.number(days)} jours après que l’organisateur a terminé la soirée.`,
        }),
      keptUntilErased: 'Elles restent jusqu’à ce que l’organisateur les efface.',
      askHost: 'Pour en faire retirer une, demandez à l’organisateur.',
      selfRemovalSeconds: (seconds: number) =>
        t.count(seconds, {
          one: `${t.number(seconds)} seconde après l’envoi pour supprimer une photo non validée\u00a0; ensuite, demandez à l’organisateur.`,
          other: `${t.number(seconds)} secondes après l’envoi pour supprimer une photo non validée\u00a0; ensuite, demandez à l’organisateur.`,
        }),
      selfRemovalMinutes: (minutes: number) =>
        t.count(minutes, {
          one: `${t.number(minutes)} minute après l’envoi pour supprimer une photo non validée\u00a0; ensuite, demandez à l’organisateur.`,
          other: `${t.number(minutes)} minutes après l’envoi pour supprimer une photo non validée\u00a0; ensuite, demandez à l’organisateur.`,
        }),
      selfRemovalHours: (hours: number) =>
        t.count(hours, {
          one: `${t.number(hours)} heure après l’envoi pour supprimer une photo non validée\u00a0; ensuite, demandez à l’organisateur.`,
          other: `${t.number(hours)} heures après l’envoi pour supprimer une photo non validée\u00a0; ensuite, demandez à l’organisateur.`,
        }),
    },
    noticeReadDetail: 'Lire le détail',
    /** The four questions of roadmap 5.1, as the guest would ask them. */
    noticeWhatHappens: 'Ce que deviennent vos photos',
    noticeWhoSees: 'Qui voit vos photos',
    noticeHowLong: 'Combien de temps elles sont gardées',
    noticeRemoval: 'Pour en faire retirer une',
    /** True of every event — the ingest pipeline strips it — so it has no setting. */
    noticeMetadataStripped:
      'La position et les informations sur l’appareil sont retirées de chaque photo à son arrivée.',
    noticePublication: {
      afterReview: 'L’organisateur valide chaque photo avant qu’elle passe à l’écran.',
      immediate:
        'Elles passent à l’écran dès leur arrivée. L’organisateur peut en retirer à tout moment.',
    } satisfies Record<NoticePublication, string>,
    /**
     * One sentence per audience, keyed by the server's list. `sharedGallery` is on every
     * event and says "s’il en crée un" for the reason `privacyNotice.ts` gives: the link
     * usually comes the morning after, when this guest will not be asked again. "Et celles
     * à qui ce lien est transféré", because a link is not a guest list.
     */
    noticeAudiences: {
      wall: 'Toute personne qui regarde l’écran de la soirée, dans la salle ou par son lien, une fois la photo affichée.',
      guestFeed:
        'Les autres invités de la soirée, sur leur téléphone, dans « Les photos de la soirée » : ils voient la photo affichée à l’écran, avec votre prénom si vous en avez donné un, et sa légende.',
      organisers:
        'L’organisateur et son équipe, qui voient tout ce que vous envoyez et peuvent télécharger les photos passées à l’écran.',
      sharedGallery:
        'Les personnes à qui l’organisateur envoie un lien privé vers l’album, s’il en crée un, et celles à qui ce lien est transféré : elles peuvent voir et télécharger en pleine résolution les photos affichées à l’écran, jusqu’à ce que le lien expire ou soit retiré.',
    } satisfies Record<NoticeAudience, string>,
    /** Said after the audiences, only on an evening where saving is on (spec 24). */
    noticeGuestSave:
      'Les autres invités peuvent enregistrer votre photo sur leur téléphone, sans le lieu ni l’appareil de prise de vue. Une copie enregistrée ne peut pas être reprise.',
    /**
     * "après que l’organisateur a terminé la soirée", for the reason `admin.retentionHint`
     * spells out: the clock starts when the host ends the event, and "après la fête" would
     * promise a deletion that an event left open never reaches. The guest reads "soirée"
     * (vocabulary pass: "galerie" is not a word for the event any more) and the host's button
     * says "Terminer".
     */
    noticeRetentionDays: (days: number) =>
      t.count(days, {
        one: `Elles sont effacées automatiquement ${t.number(days)} jour après que l’organisateur a terminé la soirée.`,
        other: `Elles sont effacées automatiquement ${t.number(days)} jours après que l’organisateur a terminé la soirée.`,
      }),
    /** Said as what it is. The product's default keeps the album, and a guest may ask. */
    noticeRetentionNone:
      'Aucune suppression automatique n’est prévue : elles restent jusqu’à ce que l’organisateur les efface.',
    noticeRemovalSeconds: (seconds: number) =>
      t.count(seconds, {
        one: `Vous pouvez en supprimer une vous-même dans la seconde qui suit l’envoi, tant qu’elle n’a pas été validée.`,
        other: `Vous pouvez en supprimer une vous-même dans les ${t.number(seconds)} secondes qui suivent l’envoi, tant qu’elle n’a pas été validée.`,
      }),
    noticeRemovalMinutes: (minutes: number) =>
      t.count(minutes, {
        one: `Vous pouvez en supprimer une vous-même dans la minute qui suit l’envoi, tant qu’elle n’a pas été validée.`,
        other: `Vous pouvez en supprimer une vous-même dans les ${t.number(minutes)} minutes qui suivent l’envoi, tant qu’elle n’a pas été validée.`,
      }),
    noticeRemovalHours: (hours: number) =>
      t.count(hours, {
        one: `Vous pouvez en supprimer une vous-même dans l’heure qui suit l’envoi, tant qu’elle n’a pas été validée.`,
        other: `Vous pouvez en supprimer une vous-même dans les ${t.number(hours)} heures qui suivent l’envoi, tant qu’elle n’a pas été validée.`,
      }),
    /**
     * Always the last line, because it is always true: a moderator can delete any photo
     * of their event. The sentence after it (noticeErasure) names the guest's own "delete everything
     * I sent" button, roadmap 5.2.
     */
    noticeRemovalOtherwise:
      'Sinon, demandez à l’organisateur : il peut supprimer n’importe quelle photo.',
    noticeRemovalAskHost: 'Demandez à l’organisateur : il peut supprimer n’importe quelle photo.',
    noticeErasure: (action: string, section: string) =>
      `Vous pouvez aussi tout supprimer depuis votre téléphone\u00a0: «\u00a0${action}\u00a0», sous «\u00a0${section}\u00a0».`,
    /** `clipDone` for an event that publishes on arrival, for `introImmediate`'s reason. */
    clipDoneImmediate: 'Vidéo envoyée. Elle passe à l’écran.',

    /* ---- Added by guest reactions (a guest reacts to a photo of theirs on the wall). ---- */

    /**
     * The five reactions, as the words a screen reader says. The glyph on a button is
     * decoration and colour is never the signal, so this is what tells a guest which
     * button is which.
     *
     * One short word each, in the first person where a feeling is named: it is read
     * between a photo and the next control, and a sentence there is a sentence too many.
     */
    reactionKinds: {
      love: 'J’adore',
      laugh: 'Haha',
      wow: 'Waouh',
      cheers: 'Santé',
      clap: 'Bravo',
    } satisfies Record<ReactionKind, string>,
    /** The row's name. Numbered like `deleteOwnNumbered`, so two rows are never one label. */
    reactionsGroup: (position: number) => `Réagir à la photo ${t.number(position)}`,
    reactionsFailed: 'Les réactions n’ont pas pu être chargées.',

    /* -------------------------- end guest surface --------------------------- */
  },

  /**
   * The guestbook, guest side (spec 01). What guests and hosts write is never translated: these
   * are only the words around it.
   */
  guestbook: {
    title: 'Livre d’or',
    helpManual: 'Un petit mot pour la soirée. L’organisateur le lit avant de l’afficher.',
    helpAuto: 'Votre mot apparaît dans le livre d’or.',
    open: 'Laisser un mot',
    label: 'Votre message',
    placeholder: 'Votre message…',
    counter: (length: number, max: number) => `${t.number(length)} / ${t.number(max)}`,
    counterNear: (left: number) =>
      t.count(left, {
        one: 'Il reste 1 caractère.',
        other: `Il reste ${t.number(left)} caractères.`,
      }),
    counterFull: 'Limite atteinte.',
    send: 'Envoyer mon message',
    cancel: 'Annuler',
    thanksManual: 'Merci ! Votre message s’affichera une fois validé par l’organisateur.',
    thanksAuto: 'Merci ! Votre message est dans le livre d’or.',
    mine: 'Mes messages',
    statusPending: 'En attente de validation',
    statusPublished: 'À l’écran',
    statusPublishedNotOnWall: 'Publié, pas affiché à l’écran',
    statusRejected: 'Non retenu',
    statusHidden: 'Retiré de l’écran',
    remove: 'Retirer ce message',
    removeTitle: 'Retirer ce message pour de bon ?',
    removeConfirm: 'Retirer',
    removeCancel: 'Garder',
    removed: 'Message retiré.',
    tooLong: (max: number) => `Message trop long (${t.number(max)} caractères au plus).`,
    /** By the server's code, for what a message can be refused for. */
    errors: {
      'guestbook.empty': 'Écrivez au moins un mot.',
      'guestbook.invalid': 'Ce message ne peut pas être envoyé tel quel.',
      'guestbook.tooManyLines': 'Message trop haut : gardez-le plus court.',
      'guestbook.limitReached':
        'Vous avez déjà laissé 3 messages, texte ou vocaux. Retirez-en un pour en laisser un autre.',
      'guestbook.voiceDisabled': 'Les messages vocaux sont désactivés pour l’instant.',
      'guestbook.voiceEventFull': 'Le livre d’or est plein.',
      'voice.queueFull': 'Réessayez dans un instant.',
      'voice.unsupportedFormat': 'Ce fichier n’est pas un message vocal lisible.',
      'voice.notAudio': 'Ce fichier n’est pas un message vocal lisible.',
      'voice.corrupt': 'Ce fichier n’est pas un message vocal lisible.',
      'voice.tooLong': 'Ce message vocal est trop long.',
      'voice.tooShort': 'Ce message vocal est trop court.',
      'guestbook.eventFull': 'Le livre d’or est complet.',
      'guestbook.disabled': 'Le livre d’or n’est pas ouvert pour le moment.',
      'event.notAcceptingUploads': 'Le livre d’or n’est pas ouvert pour le moment.',
      'guestbook.deleteForbidden':
        'Ce message ne peut plus être retiré. Demandez à l’organisateur : il peut le supprimer.',
      'event.guestSelfDeleteDisabled':
        'L’organisateur n’a pas activé le retrait. Demandez-lui : il peut supprimer un message.',
      'guestbook.notFound': 'Ce message n’existe plus.',
      'guestbook.deleteFailed':
        'Le retrait n’a pas abouti. Réessayez, ou demandez à l’organisateur.',
      'rate.limited': 'Trop de messages d’un coup, réessayez dans une minute.',
    },
    /** `upload.eraseBody` for an event with a guestbook. */
    eraseBody:
      'Vos photos, vos vidéos, vos légendes, vos messages du livre d’or, y compris vos messages vocaux, vos réactions et votre prénom seront effacés de la soirée : de l’écran, de l’album et de la liste de l’organisateur. C’est définitif.',
    /** The notice's four titles, and one added sentence each, for an event with a guestbook. */
    noticeWhatHappens: 'Ce que deviennent vos photos et vos messages',
    noticeWhoSees: 'Qui voit vos photos et vos messages',
    noticeHowLong: 'Combien de temps ils sont gardés',
    noticeRemoval: 'Pour en faire retirer un',
    noticeMessagePublication: {
      afterReview:
        'Un message du livre d’or est lu par l’organisateur avant de pouvoir passer à l’écran.',
      immediate:
        'Un message du livre d’or peut passer à l’écran dès son envoi. L’organisateur peut le retirer à tout moment.',
    } satisfies Record<NoticePublication, string>,
    noticeMessageAudience:
      'Vos messages sont lus par l’organisateur et son équipe, et peuvent s’afficher sur l’écran de la soirée. Ils ne figurent pas dans « Les photos de la soirée ».',
    /** Spec 26: the photo book may carry a guest's words, with their first name, and be printed. */
    noticeMessageBook:
      'L’organisateur peut mettre vos mots, avec votre prénom, dans le livre photo de la soirée, qu’il peut faire imprimer.',
    noticeMessageRetention:
      'Vos messages sont gardés aussi longtemps que les photos, et effacés avec elles.',
    noticeMessageRemoval:
      'Un message se retire comme une photo, depuis « Mes messages » et dans les mêmes conditions.',
  },

  /**
   * The voice message of the guestbook, guest side (spec 25): recording it, listening before sending,
   * where it stands afterwards and what the privacy notice says about it. What a guest says is never
   * translated and never appears here, only the words around it. Never "IA", "intelligent" or
   * "transcription" in a sentence of this table: nothing listens to a voice but the organiser.
   */
  guestbookVoice: {
    open: 'Laisser un message vocal',
    record: 'Enregistrer',
    stop: 'Arrêter',
    clock: (elapsed: string, max: string) => `${elapsed} / ${max}`,
    recordingAnnounce: 'Enregistrement en cours',
    nearEnd: 'Il reste 10 secondes',
    recordedAnnounce: (duration: string) => `Enregistrement terminé, ${duration}`,
    closeToTheMicrophone: 'Parlez de près : les personnes autour de vous peuvent s’entendre',
    listen: 'Écouter',
    listenPause: 'Mettre en pause',
    restart: 'Recommencer',
    send: 'Envoyer mon message vocal',
    cancel: 'Annuler',
    captionLabel: 'Un mot pour l’accompagner',
    micBlocked:
      'Le micro est bloqué. Autorisez-le dans les réglages du navigateur, puis revenez ici.',
    micUnavailableHere:
      'Le micro n’est pas disponible sur cette page. Rouvrez le lien de l’évènement.',
    micMissing:
      'Aucun micro n’a pu être utilisé sur cet appareil. Vous pouvez écrire un mot à la place.',
    tooShort: 'Message trop court : parlez au moins une seconde.',
    writeInstead: 'Écrire un mot à la place',
    openInBrowser: 'Pour laisser un message vocal, ouvrez cette page dans Safari ou Chrome.',
    previewFailed: 'L’aperçu ne se lit pas ici, vous pouvez quand même envoyer',
    interrupted: (duration: string) =>
      `L’enregistrement s’est arrêté parce que la page a été quittée. Il dure ${duration}.`,
    notKept: 'L’enregistrement n’a pas pu être gardé sur votre téléphone. Recommencez.',
    helpManual: 'L’organisateur décide de garder votre message.',
    helpAuto:
      'Votre message est gardé dans le livre d’or. Seuls l’organisateur et son équipe peuvent l’écouter.',
    thanksManual: 'Merci ! L’organisateur décidera de garder votre message.',
    thanksAuto: 'Merci ! Votre message vocal est bien reçu.',
    waitingNetwork: 'Votre message vocal attend un réseau.',
    offlineHintKeepOpen:
      'Gardez cette page ouverte : vos photos et votre message vocal partiront dès que le réseau revient.',
    keptOnPhone: 'Votre enregistrement reste sur votre téléphone.',
    messageLabel: (duration: string | null) =>
      duration === null ? 'Message vocal' : `Message vocal, ${duration}`,
    statusProcessing: 'En traitement',
    statusPublished: 'Dans le livre d’or',
    failed: 'Votre message vocal n’a pas pu être enregistré. Réenregistrez-le.',
    retry: 'Réessayer',
    localWaiting: 'En attente d’un réseau',
    localBlocked: 'Gardé sur votre téléphone',
    saveToPhone: 'Enregistrer sur mon téléphone',
    deleteLocal: 'Supprimer',
    noticeVoiceAudience:
      'Votre message vocal est visible de l’organisateur et de son équipe seulement.',
    noticeVoiceNeverRoom:
      'Il n’est jamais diffusé sur l’écran de la salle ni entendu par les autres invités.',
    noticeVoicePublication: {
      afterReview: 'L’organisateur décide de garder votre message.',
      immediate: 'Votre message est gardé tout de suite dans l’album, sans écoute préalable.',
    } satisfies Record<NoticePublication, string>,
    noticeVoiceRetention:
      'Il est gardé comme vos photos et il part dans l’album que l’organisateur télécharge.',
    noticeVoiceRetentionDays: (count: number) =>
      t.count(count, {
        one: 'Il est gardé comme vos photos (1 jour après que l’organisateur a terminé la soirée) et il part dans l’album que l’organisateur télécharge.',
        other: `Il est gardé comme vos photos (${t.number(count)} jours après que l’organisateur a terminé la soirée) et il part dans l’album que l’organisateur télécharge.`,
      }),
    noticeVoiceMicrophone:
      'Le micro ne sert que pendant l’enregistrement. L’enregistrement reste sur votre téléphone tant que vous n’avez pas envoyé.',
    noticeVoiceSealed:
      'Les messages vocaux restent secrets jusqu’à la fin de la soirée, sauf décision de l’organisateur.',
    noticeVoiceRemovalSeconds: (count: number) =>
      t.count(count, {
        one: 'Vous pouvez retirer votre message vocal pendant 1 seconde après l’envoi.',
        other: `Vous pouvez retirer votre message vocal pendant ${t.number(count)} secondes après l’envoi.`,
      }),
    noticeVoiceRemovalMinutes: (count: number) =>
      t.count(count, {
        one: 'Vous pouvez retirer votre message vocal pendant 1 minute après l’envoi.',
        other: `Vous pouvez retirer votre message vocal pendant ${t.number(count)} minutes après l’envoi.`,
      }),
    noticeVoiceRemovalHours: (count: number) =>
      t.count(count, {
        one: 'Vous pouvez retirer votre message vocal pendant 1 heure après l’envoi.',
        other: `Vous pouvez retirer votre message vocal pendant ${t.number(count)} heures après l’envoi.`,
      }),
    noticeVoiceRemovalAskHost: 'Pour retirer un message vocal, demandez à l’organisateur.',
  },

  moderation: {
    title: 'Modération',
    // Navigation pass, batch C: the way to the other console.
    openMobile: 'Version téléphone, photo par photo',
    intro: 'Rien n’apparaît à l’écran sans votre validation.',
    pending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo en attente`,
        other: `${t.number(count)} photos en attente`,
      }),
    empty: 'Rien à valider pour l’instant.',
    emptyHint: 'Les nouvelles photos arrivent ici automatiquement.',
    introAuto: 'Les photos vont directement à l’écran.',
    introAutoHeld: 'Sans validation\u00a0: à l’écran à la révélation.',
    introAutoMessages: 'Les messages sont publiés sans attendre votre validation.',
    modeSettingLink: 'Régler',
    modeSettingName: 'Régler la modération',
    emptyHintAuto:
      'Les nouvelles photos sont publiées sans validation\u00a0: retrouvez-les sous «\u00a0À l’écran\u00a0».',
    publish: 'Publier',
    reject: 'Refuser',
    hide: 'Retirer de l’écran',
    undo: 'Annuler',
    undone: 'Décision annulée.',
    selectAll: 'Tout sélectionner',
    clearSelection: 'Tout désélectionner',
    bulkPublish: (count: number) => `Publier (${t.number(count)})`,
    bulkReject: (count: number) => `Refuser (${t.number(count)})`,
    bulkSkipped: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo ignorée\u00a0: action impossible.`,
        other: `${t.number(count)} photos ignorées\u00a0: action impossible.`,
      }),
    filterAll: 'Toutes',
    filterPending: 'En attente',
    filterPublished: 'À l’écran',
    filterPublishedMessages: 'Dans le livre d’or',
    filterRejected: 'Refusées',
    filterHidden: 'Retirées',
    by: (name: string) => `par ${name}`,
    byAnonymous: 'Invité anonyme',
    shortcuts: 'Raccourcis',
    shortcutsLine:
      'J/K naviguer · P publier · R refuser · H retirer de l’écran · Z annuler (sauf un refus) · Espace sélectionner · Échap désélectionner · F favori',
    /* ---- Added by features/moderation. Keep additions inside this block. ---- */
    queueLabel: 'Photos à modérer',
    filterLabel: 'Filtrer par état',
    emptyFiltered: 'Aucune photo dans cette catégorie.',
    emptyFilteredHint: 'Changez de filtre pour voir les autres photos.',
    loadFailed: 'La file de modération n’a pas pu être chargée.',
    live: 'Mises à jour en direct',
    liveLost: 'Connexion perdue — nouvelle tentative en cours.',
    // The word beside the border colour and the icon, so the status survives stage
    // lighting and a red-green colourblind host.
    statePending: 'En attente',
    statePublished: 'À l’écran',
    stateRejected: 'Refusée',
    stateHidden: 'Retirée de l’écran',
    selected: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo sélectionnée`,
        other: `${t.number(count)} photos sélectionnées`,
      }),
    /**
     * Goes inside "la photo de …", where `byAnonymous` would read as "de Invité
     * anonyme". The standalone caption line keeps `byAnonymous`.
     */
    anonymousInName: 'l’invité anonyme',
    selectPhoto: (author: string) => `Sélectionner la photo de ${author}`,
    publishPhoto: (author: string) => `Publier la photo de ${author}`,
    rejectPhoto: (author: string) => `Refuser la photo de ${author}`,
    hidePhoto: (author: string) => `Retirer de l’écran la photo de ${author}`,
    enlargePhoto: (author: string) => `Agrandir la photo de ${author}`,
    photoOf: (author: string) => `Photo de ${author}`,
    photoAlt: (author: string) => `Photo envoyée par ${author}`,
    photoAltWithCaption: (caption: string, author: string) =>
      `${caption} — photo envoyée par ${author}`,
    previousPhoto: 'Photo précédente',
    nextPhoto: 'Photo suivante',
    bulkHide: (count: number) => `Retirer de l’écran (${t.number(count)})`,
    published: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo publiée.`,
        other: `${t.number(count)} photos publiées.`,
      }),
    refused: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo refusée.`,
        other: `${t.number(count)} photos refusées.`,
      }),
    removed: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo retirée de l’écran. Elle reste dans votre album.`,
        other: `${t.number(count)} photos retirées de l’écran. Elles restent dans votre album.`,
      }),
    // Spec 08: the host's favourites, starred in the moderation console.
    highlight: 'Favori',
    highlightAddHint: 'Mettre en favori',
    highlightRemoveHint: 'Retirer des favoris',
    decisionFailed: 'La décision n’a pas pu être enregistrée. Réessayez.',
    undoFailed: 'L’annulation n’a pas pu être enregistrée. Réessayez.',
    /**
     * Deleting a photo for good, from the viewer: the way a moderator frees the disk after a test,
     * or removes what must not stay anywhere. Refusing keeps the file; this does not.
     */
    deletePhoto: 'Supprimer',
    deletePhotoOf: (author: string) => `Supprimer définitivement la photo de ${author}`,
    confirmDeleteTitle: 'Supprimer cette photo ?',
    confirmDeleteBody:
      'Elle disparaît de l’écran, de l’album et du téléphone de son auteur, et son fichier est effacé du serveur. Rien ne la fera revenir. Une copie déjà enregistrée par un invité reste sur son téléphone.',
    confirmDeleteLabel: 'Supprimer définitivement',
    deleted: 'Photo supprimée.',
    deleteFailed: 'La photo n’a pas pu être supprimée. Réessayez.',
    dimensions: (width: number, height: number) => `${width} × ${height} pixels`,
    /**
     * Said out loud rather than left blank. A card with no caption line at all is
     * indistinguishable from one whose caption failed to arrive, and the host is about
     * to decide what gets projected with that photo.
     */
    noCaption: 'Sans légende',

    /* ---- Moderation traps pass (MOD-1, MOD-4, MOD-9, MOD-13). Keep additions inside this block. ---- */
    /** Z with nothing on offer: said, never ignored. */
    nothingToUndo: 'Rien à annuler.',
    /** Z after refusing a photo that was waiting: nothing takes that back, so say where it went. */
    refusalNotUndoable:
      'Un refus ne s’annule pas. La photo est dans Refusées : vous pouvez l’y publier.',
    /** The action on "photo publiée": what it does is take the photo back off the screen. */
    undoPublish: 'Retirer',
    /** After a refusal from "En attente", which nothing takes back. */
    seeRejected: 'Voir dans Refusées',
    /** The same decision as `publish`, worded for where the photo comes from. */
    republish: 'Remettre à l’écran',
    republishPhoto: (author: string) => `Remettre à l’écran la photo de ${author}`,
    publishAnyway: 'Publier quand même',
    publishAnywayPhoto: (author: string) => `Publier quand même la photo de ${author}`,
    /** A key that has nothing to do on this photo, and says why. */
    alreadyOnScreen: 'Cette photo est déjà à l’écran.',
    alreadyRefused: 'Cette photo est déjà refusée.',
    messageAlreadyPublished: 'Ce message est déjà publié.',
    messageAlreadyRefused: 'Ce message est déjà refusé.',
    messageNotPublished: 'Ce message n’est pas publié.',
    notOnScreen: 'Cette photo n’est pas à l’écran.',
    /** Under the viewer's buttons: what the two verbs cost a guest. */
    decisionsExplained:
      'Retirer de l’écran : la photo reste dans votre album. Refuser : elle sort de l’album et son auteur la voit « Non retenue ».',
    /** Tooltips on the two filters. */
    filterRejectedHint: 'Sorties de l’album. L’invité les voit « Non retenues ».',
    filterHiddenHint: 'Retirées de l’écran. Elles restent dans votre album.',
    /** Before a bulk refusal that nothing takes back. */
    confirmRejectTitle: (count: number) => `Refuser ${t.number(count)} photos\u00a0?`,
    confirmRejectBody:
      'Leurs auteurs les verront « Non retenues » et elles sortiront de l’album. Cette décision ne s’annule pas.',
    confirmRejectLabel: (count: number) => `Refuser ${t.number(count)} photos`,

    /* ---- Added by short video clips (roadmap 1.4). ---- */

    /**
     * A clip, on the two surfaces that judge one.
     *
     * The badge is on the card because the decision starts before the host opens
     * anything: "this one is fifteen seconds of video" changes how long they are about
     * to spend, and a poster frame alone does not say it.
     */
    videoBadge: 'Vidéo',
    videoLength: (seconds: number) => `Vidéo · ${seconds} s`,
    /**
     * The whole point of the clip work on this surface. A moderator deciding whether
     * fifteen seconds of video goes on a wall in front of two hundred people cannot do
     * it from a still frame — the thing that gets someone into trouble is rarely in the
     * first frame.
     */
    watchVideo: (author: string) => `Regarder la vidéo de ${author}`,
    playVideo: (author: string) => `Lire la vidéo de ${author}`,
    pauseVideo: (author: string) => `Mettre en pause la vidéo de ${author}`,
    videoOf: (author: string) => `Vidéo de ${author}`,
    videoAlt: (author: string) => `Vidéo envoyée par ${author}`,
    videoAltWithCaption: (caption: string, author: string) =>
      `${caption} — vidéo envoyée par ${author}`,
    /**
     * The host is watching, and hearing nothing.
     *
     * A browser that refuses unmuted playback is met with a muted retry rather than
     * with nothing — a silent clip is a far better decision than a poster frame. But it
     * is said out loud, because a moderator judging fifteen seconds of a speech would
     * otherwise approve it on half the evidence and never know.
     */
    videoMuted: 'Le son n’a pas pu être activé : cette vidéo est lue sans le son.',
    /**
     * The degradation, said rather than left as a button that does nothing.
     *
     * A console that cannot decode a clip still has to let the host decide, and the
     * poster frame plus this sentence is a worse decision than watching it — but it is a
     * decision, and it is an honest one.
     */
    videoUnplayable: 'Cette vidéo ne peut pas être lue ici. Seule l’image d’aperçu s’affiche.',
    /* Spec 15: the guestbook's tab in the console. Its own block, at the end. */
    tabPhotos: 'Photos',
    tabMessages: 'Messages',
    tabsLabel: 'Ce que vous modérez',
    tabCounted: (label: string, count: number) => `${label}, ${t.number(count)} à valider`,
    tabFresh: (label: string, count: number) =>
      t.count(count, {
        one: `${label}, ${t.number(count)} nouveau à relire`,
        other: `${label}, ${t.number(count)} nouveaux à relire`,
      }),
    messagesPendingAnnounce: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} message en attente`,
        other: `${t.number(count)} messages en attente`,
      }),
    messagesEmptyFiltered: 'Aucun message dans cette catégorie.',
    messagesEmptyFilteredHint: 'Changez de filtre pour voir les autres messages.',
    messagesEmpty: 'Aucun message à valider pour l’instant.',
    messagesEmptyHint: 'Les mots laissés par vos invités arrivent ici automatiquement.',
    messagesEmptyHintAuto:
      'Les nouveaux messages sont publiés sans validation\u00a0: retrouvez-les sous «\u00a0À l’écran\u00a0».',
    messagesEmptyHintAutoOffWall:
      'Les nouveaux messages sont publiés sans validation : retrouvez-les sous « Publiés ».',
    messagePublished: (author: string) => `Message de ${author} publié.`,
    messageRejected: (author: string) => `Message de ${author} refusé.`,
    messageHidden: (author: string) => `Message de ${author} retiré de l’écran.`,
    messageRemoved: (author: string) => `Message de ${author} retiré du livre d’or.`,
    messagesListLabel: 'Messages du livre d’or',
    messagesLoadFailed: 'Les messages n’ont pas pu être chargés.',
    /* Spec 15, phone console: messages. */
    messageOf: (author: string) => `Message de ${author}`,
    onScreenMessagesTitle: 'Derniers messages à l’écran',
    onScreenMessagesEmpty: 'Aucun message à l’écran pour l’instant.',
    publishedMessagesTitle: 'Derniers messages publiés',
    publishedMessagesEmpty: 'Aucun message publié pour l’instant.',
    publishMessageOf: (author: string) => `Publier le message de ${author}`,
    rejectMessageOf: (author: string) => `Refuser le message de ${author}`,
    readMessage: 'Lire',
    readMessageOf: (author: string) => `Lire le message de ${author}`,
  },

  /* The guest's view of the evening: the published photographs, with the reactions. */
  feed: {
    title: 'Les photos de la soirée',
    link: 'Voir les photos de la soirée',
    back: 'Envoyer vos photos',
    refresh: 'Actualiser',
    more: 'Voir plus de photos',
    empty: 'Aucune photo n’est encore à l’écran.',
    emptyHint: 'Les photos validées par les organisateurs apparaîtront ici.',
    failed: 'Les photos n’ont pas pu être chargées. Réessayez.',
    own: 'Votre photo',
    /* Navigation pass, batch A: a gallery the server no longer serves. */
    unavailable: 'Cette soirée n’est plus affichée.',
    unavailableHint:
      'Elle est terminée, et il n’y a plus de photos à voir ici. Demandez le lien de l’album aux organisateurs.',
    /* Spec 24: saving a photograph from the feed. */
    saving: 'Enregistrement…',
    saveReady: 'Appuyez pour l’enregistrer',
    /** The accessible name of a save button: its word, then the photograph it is under. */
    saveNamed: (action: string, description: string) => `${action}\u00a0: ${description}`,
    /* UX pass H3: what the button under a photograph does is a download, so it says so. */
    download: 'Télécharger',
    saveDownloaded: 'Photo téléchargée.',
    saveNetworkFailed: 'La photo n’a pas pu être récupérée. Réessayez quand le réseau revient.',
    saveBusy: 'Beaucoup d’invités enregistrent en même temps. Réessayez dans un instant.',
    saveGone: 'Cette photo n’est plus disponible.',
    saveMediaMissing: 'La photo n’a pas pu être récupérée.',
    saveDisabled: 'L’organisateur a désactivé l’enregistrement.',
    saveRevoked: 'L’organisateur a retiré votre accès.',
    /** A lapsed access reads by the state of the evening: open, the code reopens it; over, only the album's link is left. */
    saveExpiredOpen:
      'Votre accès à la soirée a expiré. Rouvrez la soirée depuis le code ou le lien reçu.',
    saveExpiredClosed:
      'Votre accès à la soirée a expiré. Demandez le lien de l’album aux organisateurs.',
    saveHelpSheet:
      'Dans la feuille qui s’ouvre, choisissez « Enregistrer l’image » pour la mettre dans Photos.',
    saveHelpFiles:
      'La photo est dans l’app Fichiers, dossier Téléchargements. Pour qu’elle aille dans Photos, ouvrez la soirée dans Safari : dans la messagerie, touchez Partager, puis « Ouvrir dans Safari ».',
    /* The live feed (ADR 0026): the pill that counts what arrived while the guest was scrolled, and the placeholder of a removed photo. */
    newPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} nouvelle photo`,
        other: `${t.number(count)} nouvelles photos`,
      }),
    /** The accessible name of that pill. */
    newPhotosShow: (count: number) =>
      t.count(count, {
        one: 'Afficher la nouvelle photo',
        other: `Afficher les ${t.number(count)} nouvelles photos`,
      }),
    retired: 'Photo retirée',
    retiredHint: 'Cette photo a été retirée de la soirée.',
  },

  wall: {
    empty: 'Les premières photos vont bientôt arriver',
    offline: 'Nouvelles photos en attente du réseau',
    paused: 'Mur en pause',

    /* ---- Spec 11: the souvenir counter and the new-photo signal. Keep additions inside this block. ---- */
    souvenirCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} souvenir partagé`,
        other: `${t.number(count)} souvenirs partagés`,
      }),
    arrivalPhoto: 'Nouvelle photo ajoutée',
    arrivalClip: 'Nouvelle vidéo ajoutée',
    arrivalPhotos: (count: number) => `${t.number(count)} nouvelles photos`,
    arrivalClips: (count: number) => `${t.number(count)} nouvelles vidéos`,
    arrivalMixed: (count: number) => `${t.number(count)} nouveaux souvenirs`,

    /* ---- Spec 21: scheduled announcements on the wall. The text inside is the host's, never translated. ---- */
    announcementSay: (text: string) => `Annonce\u00a0: ${text}.`,
    /* The midnight moment (31/12 and 24/12): the greetings, the clock's caption and the line a screen reader gets. */
    momentNewYear: 'Bonne année',
    momentChristmas: 'Joyeux Noël',
    momentClock: 'Minuit approche',
    momentNewYearSay: (year: number) => `Minuit\u00a0: bonne année ${year}\u00a0!`,
    momentChristmasSay: 'Minuit\u00a0: joyeux Noël\u00a0!',
    /* The other moments (Halloween, Saint-Valentin and the host's five): the words on the wall and the line a screen reader gets. */
    moments: {
      /** The host's moments by name: the remote's button and the settings' sentence say them as written here. */
      names: {
        tournee: 'Tournée générale',
        sante: 'Santé !',
        maries: 'Vive les mariés',
        rideau: 'Lever de rideau',
        feu: 'Le feu s’avive',
      },
      title: {
        halloween: 'Joyeux Halloween',
        valentine: 'Joyeuse Saint-Valentin',
        tournee: 'Tournée générale',
        sante: 'Santé !',
        maries: 'Vive les mariés !',
        rideau: 'Mesdames et messieurs',
        feu: 'Sous les étoiles',
      },
      sub: {
        halloween: 'Minuit a sonné · bonbons ou sort !',
        valentine: 'Pour vous deux',
        tournee: 'Le bal est ouvert, trinquons sous les lampions',
        sante: 'Le soleil se couche sur la baie',
        maries: 'À leur bonheur',
        rideau: 'Le spectacle va commencer',
        feu: 'Le feu s’avive · bonne nuit à tous',
      },
      /** The small line above the clock (the date) and above the letter. */
      caption: { halloween: '31 octobre', valentine: 'Pour vous deux' },
      say: {
        halloween: 'Minuit : joyeux Halloween !',
        valentine: 'Minuit : joyeuse Saint-Valentin !',
        tournee: 'Tournée générale !',
        sante: 'Santé !',
        maries: 'Vive les mariés !',
        rideau: 'Lever de rideau : mesdames et messieurs, le spectacle va commencer.',
        feu: 'Le feu s’avive.',
      },
    },
    announcementIn: (time: string) => `dans ${time}`,
    announcementImminent: (time: string) => `dans un instant · ${time}`,
    /* A discreet announcement's pill (spec 21): rounded up to the minute, two minutes and over; the last minute has its own words. */
    announcementMinutesLeft: (minutes: number) => `encore ${minutes} min`,
    announcementLastMinute: 'moins d’1 min',

    /* ---- Added by features/wall. Keep additions inside this block. ---- */
    // The accessible name of the inline QR. Read by nothing in the room, but the wall
    // is also opened on a laptop while a host sets the projector up.
    qrTitle: 'QR code pour rejoindre la soirée',
    // A photo's alt text. 1.0 used the filename, which reads aloud as IMG_4821.jpg.
    photoBy: (name: string) => `Photo envoyée par ${name}`,
    photoByAnonymous: 'Photo envoyée par un invité',
    errorTitle: 'Les photos n’ont pas pu être chargées',
    errorHint: 'Nouvelle tentative en cours. Vérifiez le réseau du lieu si l’écran reste vide.',
    // The event is not served to the room: not open yet, archived, or its client suspended. The
    // server answered, so the venue's network is fine and neither line sends a host to look at it.
    notServedTitle: 'Cet écran n’est pas disponible',
    notServedHint:
      'L’adresse est peut-être incorrecte, ou la soirée est archivée. Si elle n’ouvre que plus tard, cet écran s’allumera tout seul.',
    dismissJoinCard: 'Masquer le rappel du code',
    shortcuts: 'Raccourcis clavier',
    shortcutsHint:
      'Espace met en pause, les flèches changent de photo, F passe en plein écran, L change la disposition, Q masque ou affiche le QR code.',
    /* Navigation pass, batch A: how to leave the wall. */
    leaveHint: 'Pour quitter : Échap ou F sortent du plein écran, puis fermez l’onglet.',
    mixedHint:
      'Le mur alterne vue d’ensemble et photo en grand : L (ou ?layout=) fixe une mise en page sur cet écran et arrête l’alternance jusqu’au rechargement de la page.',
    /* Spec 12: the muted-speaker icon, and the S key in the shortcuts. */
    soundActivate: 'Activer le son sur cet écran',
    soundShortcutHint: 'S active le son sur cet écran, s’il est activé dans les réglages.',
    /* "Levez les yeux" (UX review 2026-10-30): the line under a guest's first photo on the wall. */
    firstPhotoOf: (name: string) => `Première photo ${deBefore(name)}`,

    /* ---- Before and after the evening (UX review 30/10, MUR-2 to MUR-9). Keep additions inside this block. ---- */
    // The corner card's title: what to do, in a verb a guest reads from ten metres.
    sendPrompt: 'Envoyez vos photos sur l’écran',
    // Under the code, for the phone that cannot read the QR. The host is interpolated as given; the code itself is the big line above (UX pass 07/12, H21).
    typeCodeAt: (host: string) => `ou tapez le code sur ${host}`,
    // The invitation's title where a layout gives it a place of its own (joinSlot.ts). The
    // spotlight's cartel and the filmstrip's ticket keep `sendPrompt`, which says the whole verb.
    invitePrompt: {
      tile: 'Votre photo ici',
      cell: 'La prochaine est la vôtre',
      print: 'Votre photo ici',
      tag: 'Accrochez la vôtre',
      seam: 'Envoyez les vôtres',
    },
    // An empty wall of an event the host has closed: nobody can send a photo any more.
    emptyClosed: 'Merci d’être venus !',
    // In the shortcuts panel, only when the browser could not keep the screen awake itself.
    keepAwakeHint: 'Désactivez la mise en veille de cet ordinateur.',

    /* ---- The settings panel on the wall (spec 13). Keep additions to it inside this block. ---- */
    panel: {
      open: 'Réglages',
      pause: 'Pause',
      resume: 'Reprendre',
      fullscreen: 'Plein écran',
      /* Spec 17: what the owner bar's icons say on hover and on focus, with their key. */
      openTip: 'Réglages (R)',
      pauseTip: 'Pause (Espace)',
      resumeTip: 'Reprendre (Espace)',
      fullscreenTip: 'Plein écran (F)',
      /* UX pass 07/12, G6: the few seconds' hint the owner sees when the wall opens. */
      ownerHintFullscreen: 'plein écran',
      ownerHintSettings: 'réglages',
      ownerHintHelp: 'aide',
      /* A key and what it does, as the hint writes each pair (the key itself is never translated). */
      ownerHintKey: (key: string, label: string) => [key, label].join(' : '),
      /* Spec 17: the drawer's section row and the current value under each section's title. */
      sectionJump: 'Aller à la section',
      summaryNone: 'Aucun',
      summaryHidden: 'Masqué',
      summaryOff: 'Désactivé',
      rhythmAuto: 'Auto',
      summaryRhythm: (n: number) => `${n} s`,
      barLabel: 'Commandes du mur',
      panelLabel: 'Réglages du mur',
      title: 'Réglages',
      close: 'Fermer les réglages',
      sectionDisplay: 'Affichage',
      sectionAmbiance: 'Ambiance',
      sectionQr: 'QR code',
      forAll: 'Pour tous les écrans',
      thisScreen: 'Cet écran seulement',
      thisScreenHint:
        'Ces commandes ne changent que cet écran et sont perdues au rechargement de la page.',
      screenLayout: (name: string) => `Mise en page de cet écran\u00a0: ${name} (touche L)`,
      screenShows: (name: string) => `Cet écran affiche ${name} (touche L)`,
      backToEvent: 'Revenir au réglage de l’évènement',
      hideQr: 'Masquer la carte QR',
      showQr: 'Montrer la carte QR',
      saving: 'Enregistrement…',
      saved: 'Enregistré',
      saveFailed: 'Impossible d’enregistrer, réessayez',
      sessionExpired: 'Votre session a expiré. Reconnectez-vous pour régler le mur.',
      signIn: 'Se connecter',
      signInToSet: 'Se connecter pour régler ce mur',
      openHint: 'R ouvre les réglages du mur.',
      remotePaused: 'En pause depuis la télécommande',
      resumeAll: 'Reprendre pour tous les écrans',
      remotePausedHint: 'Le mur est en pause depuis la télécommande : Espace ne le relance pas.',
      /* Spec 12: the state of this screen's speakers, in the "Son" section. */
      soundScreenOn: 'Cet écran : son activé.',
      soundScreenOff: 'Cet écran : son désactivé.',
    },

    /* ---- Wall layouts (roadmap 2.3). Keep additions to them inside this block. ---- */
    /**
     * The dispositions, named for the one person who ever reads them: the host standing
     * at the projector with the shortcuts dialog open. Nothing here is projected — the
     * room sees photographs, not the name of the grid they are in — so these are working
     * words a host would use, not translations of the code's names. The same holds in the
     * other six tables: translate what a host at a projector would call the grid, not
     * `spotlight`.
     *
     * `satisfies Record<WallLayout, string>` is the same guard `useLayoutParam` uses: a
     * layout added to the contract fails to compile here until it is named, and a name
     * that is not a layout is rejected as an excess property.
     */
    layoutNames: {
      spotlight: 'Plein écran',
      mosaic: 'Mosaïque',
      polaroid: 'Polaroïd',
      filmstrip: 'Pellicule',
      collage: 'Collage',
      split: 'Côte à côte',
      clothesline: 'Corde à linge',
    } satisfies Record<WallLayout, string>,
    layoutOrder: (names: readonly string[]) =>
      `Dispositions, dans l’ordre\u00a0: ${names.join(', ')}.`,

    /* ---- Short video clips (roadmap 1.4). Keep additions inside this block. ---- */
    /**
     * A clip's accessible name. Distinct from a photo's, because "photo envoyée par
     * Léa" on an element that moves and has sound is the wrong description of it.
     *
     * Nobody in the room hears this: the wall is projected. It is read on the laptop a
     * host sets the projector up from, which is the one place this screen is ever
     * driven by a keyboard.
     */
    videoBy: (name: string) => `Vidéo envoyée par ${name}`,
    videoByAnonymous: 'Vidéo envoyée par un invité',

    /** The signature under a guestbook card (spec 01) when the guest gave no name. */
    guestbookAnonymous: 'Un invité',

    /* ---- Added by photo missions (ROADMAP 2.1). Keep additions inside this block. ---- */

    /**
     * The corner panel's own words, in the language the host set on the event — a guest's
     * phone cannot answer "what language is this room", and the host can.
     *
     * The prompts themselves are not here at all. They are content the host typed, and
     * they arrive on the wall response. So this panel routinely renders a translated
     * heading over untranslated prompts, which is not a defect: the heading is the
     * product speaking and the prompt is the host speaking, and they are allowed to be in
     * different languages because they are different voices.
     */
    missionsTitle: 'Missions',
    /* UX pass 07/12, H18: under the panel's title, what to do to take part. */
    missionsHowTo: 'Envoyez la photo depuis votre téléphone',
    missionDone: 'Fait',
    /**
     * What the wall prints beside a per-guest prompt, in place of a tick.
     *
     * A tick would be wrong for something two hundred people can each answer, and it is
     * the only place `scope` changes a pixel.
     */
    missionGuests: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} invité`,
        other: `${t.number(count)} invités`,
      }),
    /**
     * The mission of the moment, inside the invitation (the missions' place on the wall, 03/12): which
     * one of how many, and the word the room reads under a prompt nobody has answered yet.
     */
    missionTurn: (position: number, total: number) =>
      `Mission ${t.number(position)} sur ${t.number(total)}`,
    missionYours: 'À vous !',
    /** The mission carton's last line: where the room sends its photograph. */
    missionCartonSend: (code: string, host: string | null) =>
      host === null
        ? `Envoyez la vôtre avec le code ${code}`
        : `Envoyez la vôtre\u00a0: tapez le code ${code} sur ${host}`,
  },

  admin: {
    events: 'Vos évènements',
    breadcrumbLabel: 'Fil d’Ariane',
    newEvent: 'Nouvel évènement',
    eventName: 'Nom de l’évènement',
    eventNameHint: 'Visible par vos invités, par exemple « Camille & Sacha ».',
    slug: 'Fin du lien',
    joinCode: 'Code de la soirée',
    rotateJoinCode: 'Changer le code',
    rotateJoinCodeHint:
      'Les QR codes déjà imprimés, le lien déjà envoyé ou mis sur un site ne fonctionneront plus\u00a0: il faudra les réimprimer et le renvoyer. Les invités déjà connectés le restent.',
    openWall: 'Ouvrir l’écran',
    remoteTile: 'Télécommande',
    openModeration: 'Modérer',
    download: 'Télécharger l’album',
    statusDraft: 'Brouillon',
    statusLive: 'En cours',
    statusClosed: 'Terminée',
    statusArchived: 'Archivée',
    archivedEvents: (count: number) => `Archivées (${t.number(count)})`,
    goLive: 'Ouvrir aux invités',
    closeEvent: 'Terminer la soirée',
    reopenEvent: 'Rouvrir',
    archiveEvent: 'Archiver',
    photos: (count: number) =>
      t.count(count, { one: `${t.number(count)} photo`, other: `${t.number(count)} photos` }),
    guests: (count: number) =>
      t.count(count, { one: `${t.number(count)} invité`, other: `${t.number(count)} invités` }),
    /** Beside the total, while the evening is live: how many were seen in the last five minutes. */
    guestsHereNow: (count: number) => `dont ${t.number(count)} ici en ce moment`,
    stats: {
      title: 'Statistiques de la soirée',
      tile: 'Statistiques',
      loading: 'Chargement des statistiques…',
      empty:
        'Rien à compter pour l’instant. Les chiffres apparaissent dès que des invités rejoignent l’évènement.',
      emptyAction: 'Voir le QR code',
      figureUploads: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} envoi reçu`,
          other: `${t.number(count)} envois reçus`,
        }),
      figureGuests: (count: number) =>
        t.count(count, { one: `${t.number(count)} invité`, other: `${t.number(count)} invités` }),
      figureHere: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} ici maintenant`,
          other: `${t.number(count)} ici maintenant`,
        }),
      figurePending: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} en attente`,
          other: `${t.number(count)} en attente`,
        }),
      timelineTitle: 'Envois dans le temps',
      timelineCaption: 'Envois par heure',
      hourColumn: 'Heure',
      uploadsColumn: 'Envois',
      timelineEmpty: 'Aucun envoi pour l’instant.',
      peak: (hour: string, count: number) =>
        `Pic\u00a0: ${hour}, ${t.count(count, { one: `${t.number(count)} envoi`, other: `${t.number(count)} envois` })}`,
      statusTitle: 'Envois par statut',
      statusPublished: 'Publiés',
      statusPending: 'En attente',
      statusRejected: 'Refusés',
      statusHidden: 'Masqués',
      publishedShare: 'Part des envois publiés',
      guestsTitle: 'Invités',
      guestsJoined: 'Arrivés',
      guestsContributors: 'Ayant envoyé au moins un fichier',
      guestsRevoked: 'Retirés par vous',
      reactionsTitle: 'Réactions',
      reactionsTotal: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} réaction`,
          other: `${t.number(count)} réactions`,
        }),
      topTitle: 'Ceux qui ont le plus partagé',
      topEmpty: 'Personne n’a encore publié d’envoi.',
      topLine: (photos: number, reactions: number) =>
        `${t.count(photos, { one: `${t.number(photos)} envoi publié`, other: `${t.number(photos)} envois publiés` })} · ${t.count(reactions, { one: `${t.number(reactions)} réaction reçue`, other: `${t.number(reactions)} réactions reçues` })}`,
      anonymous: (guests: number, photos: number) =>
        `Les invités sans prénom sont regroupés\u00a0: ${t.count(guests, { one: `${t.number(guests)} invité`, other: `${t.number(guests)} invités` })}, ${t.count(photos, { one: `${t.number(photos)} envoi`, other: `${t.number(photos)} envois` })}.`,
      engagementTitle: 'Après la soirée',
      engagementNone:
        'Pas encore mesuré : aucune ouverture du lien d’album, aucun ZIP lancé ni aucune photo enregistrée.',
      albumOpens: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} ouverture du lien d’album`,
          other: `${t.number(count)} ouvertures du lien d’album`,
        }),
      zipLaunches: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} ZIP lancé`,
          other: `${t.number(count)} ZIP lancés`,
        }),
      guestSaves: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} photo enregistrée par les invités`,
          other: `${t.number(count)} photos enregistrées par les invités`,
        }),
      measuredSince: (date: string) => `Mesuré depuis le ${date}. Avant, rien n’était compté.`,
      engagementNote:
        'Une ouverture est un chargement de la page d’album, pas une personne. Un ZIP lancé n’est pas forcément terminé. Un enregistrement est une demande acceptée, pas une photo forcément arrivée sur le téléphone. Ces chiffres sont indicatifs.',
      retention:
        'Ces chiffres disparaissent avec l’évènement, à sa suppression ou à l’échéance de conservation.',
    },
    storageUsed: (used: string, total: string) => `${used} sur ${total}`,
    settings: 'Réglages',
    moderationMode: 'Modération',
    moderationManual: 'Valider chaque photo',
    moderationAuto: 'Publier automatiquement',
    moderationManualEffect:
      'Chaque envoi (photo, vidéo, message) attend votre accord avant d’arriver à l’écran.',
    moderationAutoEffect: 'Les envois arrivent à l’écran sans validation.',
    /**
     * "Les photos et les vidéos", because both are true.
     *
     * `transcodeNextClip` publishes a finished clip with an `automatic` reviewer under
     * `auto` exactly as photo ingest does, so a guest's video reaches the projector with
     * nobody having watched it. The sentence said "les photos" and a host reading it had
     * no reason to think a clip was covered — and a clip is the one that runs for six
     * seconds with sound in front of the room.
     *
     * Shown on the settings page the moment `auto` is selected, and on the two template
     * cards that set it. One string for one choice: a second wording for the create form
     * would be the same disclosure said two ways, and the weaker one would win by
     * arriving first.
     */
    moderationAutoWarning:
      'Les photos, les vidéos et les messages du livre d’or apparaîtront à l’écran sans validation. À réserver aux évènements entre proches.',
    allowCaptions: 'Autoriser les légendes',
    allowReactions: 'Autoriser les réactions',
    learnMore: 'En savoir plus',
    /**
     * The host's switch over video (roadmap 1.4).
     *
     * The hint used to name **one** cause for the box being unticked — "créées avant
     * l’arrivée de cette fonctionnalité" — which was the only cause there was until
     * roadmap 3.5 shipped a Conférence template that unticks it deliberately. A host who
     * created that event this morning was then told its gallery predated a release from
     * last year, which is simply false and is the kind of sentence that makes a host stop
     * believing the rest of the page.
     *
     * So it now explains the *state* and lists the causes rather than asserting one. It
     * is written for any deliberately-off event, not only for the template's.
     */
    allowClips: 'Autoriser les vidéos',
    allowClipsHint: 'Les invités peuvent envoyer de courtes vidéos, en plus des photos.',
    allowClipsMore:
      'Quand la case est décochée, les vidéos sont refusées : parce que vous l’avez décochée, parce que le modèle choisi à la création l’a réglé ainsi, ou parce que l’évènement est antérieur à cette fonctionnalité. Cochez-la pour les autoriser.',
    /** The host's switch over saving from the feed (spec 24). */
    allowGuestSave: 'Les invités peuvent enregistrer les photos de la soirée',
    allowGuestSaveHint:
      'Chaque invité peut garder sur son téléphone une photo affichée à l’écran, en haute qualité, sans le lieu ni l’appareil de prise de vue. Changer ce réglage pendant la soirée fait relire la notice aux invités avant leur prochaine photo.',
    allowGuestSaveMore:
      'Vous gardez la main sur l’album : une photo que vous retirez ne peut plus être enregistrée, mais une photo déjà enregistrée reste sur le téléphone de la personne, et vous ne pouvez pas empêcher la copie d’une seule photo sans la retirer. Une fois la soirée terminée, un invité dont l’accès a expiré ne peut plus enregistrer : envoyez-lui le lien de l’album, qui donne aussi la pleine résolution.',
    allowGuestbook: 'Ouvrir le livre d’or',
    allowGuestbookHint:
      'Les invités laissent un court message. Décoché : le livre d’or est fermé, les messages déjà écrits sont conservés.',
    guestbookOnWall: 'Afficher les messages sur l’écran de la salle',
    guestbookOnWallHint:
      'Décoché : les messages publiés restent dans le livre d’or mais n’apparaissent pas à l’écran.',
    /** The "Create your wall" line on the guest pages: shown only on a box that takes signups. */
    guestSignupInvite: 'Proposer à vos invités de créer leur propre mur',
    guestSignupInviteHint:
      'Une ligne discrète en bas de l’album partagé, de l’invitation et des photos de la soirée, avec un lien vers l’inscription de ce site.',
    guestSignupInviteMore:
      'Jamais sur l’écran de la salle, jamais pendant l’envoi d’une photo. Le lien ne dit rien de votre évènement.',
    allowGuestSelfDelete: 'Autoriser les invités à supprimer leurs photos',

    /* ---- The language the room's screen speaks (roadmap 1.5). ---- */

    /**
     * Named for the screen it changes and for nothing else.
     *
     * It is **not** "la langue de la soirée", and the hint says so at length — a host who
     * read that wording would reasonably expect their consignes to be translated, and they
     * never will be. No single field could describe the content's language anyway: a
     * caption is written by whichever guest wrote it.
     */
    wallLanguage: 'Langue de l’écran de la salle',
    wallLanguageHint:
      'Les mots de l’écran de la salle : « Rejoignez la soirée », « Missions », les messages d’attente.',
    wallLanguageMore:
      'Ce que vous et vos invités écrivez — le nom de l’évènement, les légendes, les consignes — s’affiche tel quel et n’est jamais traduit. Vos invités choisissent leur propre langue sur leur téléphone ; ce réglage ne les concerne pas.',

    /* ---- Wall display block of the settings page (spec 13). Keep additions to it inside this block. ---- */
    wallDisplay: {
      title: 'Affichage du mur',
      forAll: 'Pour tous les écrans',
      hint: 'Ces choix sont enregistrés pour l’évènement : tous les écrans de la salle les suivent.',
      layout: 'Mise en page',
      layoutHint:
        'Une touche L, ou une adresse avec ?layout=, garde la priorité sur l’écran concerné.',
      layoutUnset: 'Au choix de chaque écran',
      interval: 'Rythme',
      intervalHint: 'Le temps pendant lequel chaque photo reste à l’écran.',
      intervalDefault: 'Par défaut (une photo toutes les 8 s)',
      intervalSeconds: (n: number) => `Une photo toutes les ${n} s`,
      mixed: 'Alterner mur et diaporama',
      mixedHint: 'Le mur affiche une vue d’ensemble, puis une photo en grand, tour à tour.',
      mixedWall: 'Temps sur le mur',
      mixedSlideshow: 'Temps sur le diaporama',
      freshLane: 'Nouvelles photos en priorité',
      freshLaneHint: 'Une photo publiée prend la diapositive suivante, trois de suite au plus.',
      tilt: 'Photos légèrement inclinées',
      tiltHint: 'Polaroïds et corde à linge : un angle fixe de quelques degrés.',
      showTime: 'Heure d’envoi sous la photo',
      showTimeHint:
        'L’heure à laquelle la photo a été envoyée, selon l’horloge de l’écran de la salle.',
      // Spec 11.
      onScreen: 'À l’écran',
      souvenirCounter: 'Afficher le compteur de souvenirs',
      souvenirCounterHint:
        'Un compteur discret, en haut au centre : « 17 souvenirs partagés ». Il compte les photos et les vidéos visibles au mur.',
      newPhotoSignal: 'Signaler les nouvelles photos',
      newPhotoSignalHint:
        'Un message bref, en haut au centre, quand une photo ou une vidéo vient d’apparaître au mur. Jamais le nom de l’invité.',
      // Spec 14: the invitation card.
      qrTitle: 'QR code',
      qrVisible: 'Afficher le QR sur le mur',
      qrVisibleHint:
        'Les invités qui arrivent tard n’auront plus le QR. Le mur vide garde son invitation.',
      qrOnly: 'En plein écran, le QR seul sans le texte',
      qrOnlyHint:
        'Les autres dispositions gardent le code et l’adresse à côté du QR, comme le mur vide.',
      qrSize: 'Taille du QR',
      qrSizeValue: (n: number) => `× ${String(Math.round(n * 100) / 100).replace('.', ',')}`,
      qrSizeSmall: 'Petit',
      qrSizeMedium: 'Moyen',
      qrSizeLarge: 'Grand',
      qrSizeHint:
        'Le QR ne descend jamais sous un seuil lisible : un lien long le garde plus grand.',
      qrPlacement: 'Position',
      qrCorners: {
        'top-start': 'En haut à gauche',
        'top-end': 'En haut à droite',
        'bottom-start': 'En bas à gauche',
        'bottom-end': 'En bas à droite',
      },
      qrPlacementHint:
        'Le coin vaut pour la mise en page Plein écran. Les autres placent le QR dans leur propre composition : une case de la mosaïque, un tirage, une étiquette sur la corde…',
    },
    wallSound: {
      title: 'Son',
      hint: 'Un court son quand une photo ou un clip est publié sur le mur. Éteint par défaut.',
      enable: 'Un son à chaque nouvelle photo',
      enableHint:
        'Chaque écran doit aussi être activé sur place : un clic sur le mur (ou la touche S) suffit.',
      tone: 'Son',
      toneNames: { chime: 'Carillon', bell: 'Cloche', drop: 'Goutte', pop: 'Pop' },
      tonePlay: (name: string) => `Écouter\u00a0: ${name}`,
      volume: 'Volume',
      volumeValue: (n: number) => `Volume ${n} %`,
      test: 'Tester',
      testHint: 'Joue le son choisi sur cet ordinateur, à ce volume.',
    },

    /* ---- Per-event theming (roadmap 2.2). Kept to seven keys, three of them records,
            because a single choice with four options does not deserve four strings. ---- */
    theme: 'Apparence',
    themeAccentNames: {
      violet: 'Couleur de l’ambiance (par défaut)',
      rose: 'Rose',
      azure: 'Bleu',
      teal: 'Turquoise',
    } satisfies Record<CuratedAccent, string>,
    themeFontsNames: {
      sans: 'Éditoriale',
      serif: 'Classique',
    } satisfies Record<ThemeFonts, string>,
    themeFrame: 'Cadre des photos',
    themeFrameNames: {
      soft: 'Coins arrondis',
      square: 'Coins droits',
      round: 'Coins très arrondis',
    } satisfies Record<ThemeFrame, string>,
    themeAmbiance: 'Ambiance',
    themeAmbianceNames: {
      eventslide: 'EventSlide',
      guinguette: 'Guinguette',
      riviera: 'Riviera',
      champs: 'Champs d’or',
      bivouac: 'Bivouac',
      cabaret: 'Cabaret',
      noces: 'Noces',
      veillee: 'Veillée',
      flocons: 'Flocons',
      minuit: 'Minuit',
      champagne: 'Champagne',
      billetdoux: 'Billet doux',
      sortilege: 'Sortilège',
      custom: 'Sur mesure',
    } satisfies Record<ThemeAmbiance, string>,

    /* ---- The screen that follows the creation of an event: the date, then the logo, are asked for early. ---- */
    welcome: {
      title: (name: string) => `«\u00a0${name}\u00a0» est créé`,
      lead: 'Rien n’est obligatoire : vous pourrez tout compléter depuis la page de la soirée.',
      dateTitle: 'Date de la soirée',
      dateHint: 'La même date sert au mur, à l’invitation et aux pages de vos invités.',
      dateLink: 'Choisir la date',
      later: 'Plus tard',
      continue: 'Continuer',
    },
    /* ---- The Apparence page (/appearance): what guests and the room see, with a preview. ---- */
    appearance: {
      title: 'Apparence',
      lead: 'Ce que voient vos invités sur leur téléphone et sur l’écran de la salle.',
      imagesTitle: 'Vos images',
      imagesHelp:
        'Elles habillent tout ce que voient vos invités. L’aperçu les montre dans l’ambiance choisie.',
      ambianceTitle: 'Ambiance',
      ambianceHelp:
        'Le décor de la soirée : photo de fond, police du nom, couleurs. Cliquez : l’aperçu change tout de suite.',
      /**
       * « Moment spécial » (right under the ambiances, only for an ambiance that has one): one switch and one
       * sentence that says what happens, when and for how long. `seconds` is the greeting's length.
       */
      moment: {
        title: 'Moment spécial',
        tryLink: 'Voir un essai',
        sentences: {
          newYear: (seconds: number) =>
            `À minuit le 31 décembre, un compte à rebours puis «\u00a0Bonne année\u00a0» s’affichent sur tout l’écran pendant ${seconds} secondes.`,
          christmas: (seconds: number) =>
            `À minuit le 24 décembre, quelques secondes d’horloge puis «\u00a0Joyeux Noël\u00a0» sur tout l’écran pendant ${seconds} secondes.`,
          halloween: (seconds: number) =>
            `À minuit le 31 octobre, l’horloge sonne puis «\u00a0Joyeux Halloween\u00a0» s’affiche sur tout l’écran pendant ${seconds} secondes, avec des chauves-souris.`,
          valentine: (seconds: number) =>
            `À minuit le 14 février, une enveloppe s’ouvre sur «\u00a0Joyeuse Saint-Valentin\u00a0» pendant ${seconds} secondes.`,
          tournee: (seconds: number) =>
            `Un bouton «\u00a0Tournée générale\u00a0» sur la télécommande du mur lance des fanions, des confettis et le message pendant ${seconds} secondes.`,
          sante: (seconds: number) =>
            `Un bouton «\u00a0Santé\u00a0!\u00a0» sur la télécommande du mur lance le coucher de soleil sur la mer et le message pendant ${seconds} secondes.`,
          maries: (seconds: number) =>
            `Un bouton «\u00a0Vive les mariés\u00a0» sur la télécommande du mur lance une pluie de pétales et le message pendant ${seconds} secondes.`,
          rideau: (seconds: number) =>
            `Un bouton «\u00a0Lever de rideau\u00a0» sur la télécommande du mur ferme le rideau, puis l’ouvre sur une pluie d’or, pendant ${seconds} secondes.`,
          feu: (seconds: number) =>
            `Un bouton «\u00a0Le feu s’avive\u00a0» sur la télécommande du mur gonfle les braises, fait filer des étoiles et affiche le message pendant ${seconds} secondes.`,
        },
      },
      /** One sentence per ambiance, under its picture: what it looks like. */
      sentences: {
        eventslide: 'Violet profond et lumière douce, la tenue de la maison.',
        guinguette: 'Bois, crème et guirlandes d’ampoules : une fête au jardin.',
        riviera: 'Bleu marine et voile blanche, un soir de bord de mer.',
        champs: 'Herbes hautes et miel dans la lumière dorée.',
        bivouac: 'Nuit bleue et braises, un feu de camp sous les étoiles.',
        cabaret: 'Ébène et or champagne, un rideau de velours.',
        noces: 'Blanc et ivoire, avec des roses rouges.',
        veillee: 'Vert sapin et or chaud, un sapin illuminé un soir de réveillon.',
        flocons: 'Neige, sapins et tricot rouge, un Noël tout blanc.',
        minuit: 'Bleu de minuit et or, des feux d’artifice sur les toits.',
        champagne: 'Crème et or pâle, des bulles de champagne.',
        billetdoux:
          'Bordeaux et crème, une enveloppe cachetée de rouge, des pétales et des lumières douces.',
        sortilege:
          'Nuit indigo et orange citrouille, une grande lune, des branches nues et des citrouilles allumées.',
        custom: 'Votre fond, clair ou foncé, teinté à votre goût.',
      } satisfies Record<ThemeAmbiance, string>,
      /** Who it is for, after the label: `Pour : …`. « Sur mesure » has none. */
      audiences: {
        eventslide: 'Va avec tout',
        guinguette: 'Anniversaire, fête de village',
        riviera: 'Fête d’été, terrasse',
        champs: 'Mariage champêtre',
        bivouac: 'Soirée entre amis',
        cabaret: 'Gala, soirée habillée',
        noces: 'Mariage',
        veillee: 'Noël en famille',
        flocons: 'Noël, fête d’hiver',
        minuit: 'Nouvel An, réveillon',
        champagne: 'Nouvel An, soirée habillée',
        billetdoux: 'Saint-Valentin',
        sortilege: 'Halloween',
      } satisfies Record<Exclude<ThemeAmbiance, 'custom'>, string>,
      audience: (audience: string) => `Pour\u00a0: ${audience}`,
      customCardAction: 'Ouvrir l’éditeur',
      outOfSeasonSummary: (count: number) => `Hors saison (${count})`,
      outOfSeasonHint: 'Pour une fête à une autre période de l’année.',
      seasonalTitle: 'De saison',
      yearRoundTitle: 'Toute l’année',
      currentAmbiance: '(ambiance actuelle)',
      colourTitle: 'Couleur',
      colourHelp: 'Celle des boutons et de la carte QR. Les quatre restent lisibles à dix mètres.',
      /** The first swatch: no hue of the host's, the ambiance's own accent. */
      colourFromAmbiance: 'De l’ambiance',
      messageTitle: 'Message d’accueil',
      detailsTitle: 'Détails de l’écran de la salle',
      fontsLegend: 'Police du nom sur l’écran',
      fontsAmbiance: 'Celle de l’ambiance',
      fontsClassic: 'Classique',
      fontsAmbianceSummary: 'police de l’ambiance',
      fontsClassicSummary: 'police classique',
      previewTitle: 'Aperçu',
      previewWallPhotos: 'Avec des photos',
      previewWallWaiting: 'Avant les premières photos',
      previewNote:
        'Photos d’exemple. Ce que vous changez ici est enregistré et visible tout de suite par vos invités.',
      previewBig: 'Voir en grand',
      previewClose: 'Fermer',
      /** The summary row the settings page keeps in place of the controls. */
      rowEdit: 'Modifier',
      rowEditLabel: 'Modifier l’apparence',
      rowWithLogo: 'avec logo',
      rowWithoutLogo: 'sans logo',
    },

    /** The optional row under the templates: the in-season ambiances, offered first at creation. */
    seasonalAmbianceTitle: 'Une ambiance de saison ?',
    seasonalAmbianceHint:
      'Facultatif. Elle remplace l’ambiance du modèle et rien d’autre : le reste du modèle ne change pas. Vous pourrez en changer à tout moment.',
    seasonalAmbianceNone: 'Garder l’ambiance habituelle',

    /* ---- Event templates (roadmap 3.5). The names of the four evenings, plus the two
            sentences that carry the whole feature: a template is a starting point, and
            nothing here is final. The per-setting wording is reused from the settings
            form below, so the create card and the settings page cannot describe the same
            value differently. ---- */
    template: 'Type d’évènement',
    templateHint:
      'Un point de départ, adapté au genre de soirée. Tous ces réglages restent modifiables à tout moment, avant comme pendant l’évènement.',
    templateNone: 'Sans modèle',
    /**
     * The pre-selected option, which was the only one that said nothing about itself.
     *
     * "Réglages par défaut" describes where the values come from and not what they are,
     * and the value it was quietest about is the one ROADMAP section 7 names as a
     * decision rather than a default: `retentionDays: null` keeps photographs of other
     * people's families indefinitely. The other four cards list their consequences
     * precisely so a preset is not a box whose effects are discovered later; the option a
     * host lands on owes them the same.
     *
     * Both halves are pinned against the domain's own defaults by
     * `eventTemplateContract.test.ts`, so a changed default cannot leave this sentence
     * quietly false.
     */
    templateNoneSummary:
      'Réglages par défaut : chaque photo validée avant l’écran, conservation illimitée.',
    templateNoneSummaryCapped: (retention: string) =>
      `Réglages par défaut\u00a0: chaque photo validée avant l’écran, suppression automatique ${retention}, le maximum de votre espace.`,
    templateRetentionCapNote: 'le maximum de votre espace',
    templateChanges: 'Ce modèle règle :',
    moreOptions: 'Plus d’options',
    /* The heading of the miniature beside each card. A sample rather than the event's name:
       nothing has been typed yet when a host chooses, and the real name is content, which no
       table translates. It is set in the template's own face, so the face is what shows. */
    templatePreviewSample: 'Votre évènement',
    templateClipsOn: 'Vidéos autorisées',
    templateClipsOff: 'Vidéos désactivées',
    templateSelfDeleteOn: 'Effacement photo par photo autorisé',
    templateSelfDeleteOff: 'Effacement photo par photo désactivé',
    templateGuestSaveOn: 'Les invités peuvent enregistrer les photos',
    templateGuestSaveOff: 'Enregistrement des photos par les invités désactivé',
    templateVoiceOn: 'Messages vocaux dans le livre d’or activés',
    templateVoiceOff: 'Messages vocaux désactivés',
    templateVoiceSealed: 'Messages vocaux gardés secrets jusqu’à la révélation',
    templateNames: {
      wedding: 'Mariage',
      birthday: 'Anniversaire',
      conference: 'Conférence',
      party: 'Soirée',
      disposable: 'Appareil jetable',
    } satisfies Record<EventTemplateKey, string>,

    retention: 'Suppression automatique',
    retentionNever: 'Jamais',
    /**
     * "après la fin de la soirée", counted by `Intl` rather than by hand.
     *
     * The retention clock starts at `closedAt` and `Event.expiresAt` answers `null` until
     * the host ends the evening, so a bare "après la fin" named something the server does not
     * measure: the same words meant "never" to a host who leaves the wall open and a real
     * countdown to one who ends it that night. It says "la fin de la soirée" because that is
     * what the button ("Terminer la soirée") and the badge ("Terminée") call the act that
     * starts the clock; it used to say "la clôture", a word the host never read on a button.
     *
     * The plural goes through `t.count` because French agrees zero and one with the
     * singular: a hand-written `${days} jours` reads "1 jours" on the one-day option.
     */
    retentionDays: (days: number) =>
      t.count(days, {
        one: `${t.number(days)} jour après la fin de la soirée`,
        other: `${t.number(days)} jours après la fin de la soirée`,
      }),
    /**
     * What `retentionDays: null` actually is, said as a consequence rather than as
     * "Jamais".
     *
     * `retentionNever` is the right word for an *option* in a list headed "Suppression
     * automatique" — the question there is when it happens and the answer is never. On a
     * card with no such heading it is a bare word that could mean anything, and what it
     * means is that photographs of other people's families are kept indefinitely, which
     * ROADMAP section 7 calls out as a decision rather than a neutral default.
     */
    retentionUnlimited: 'Conservation illimitée',
    moderators: 'Modérateurs',

    /* ---- Added by features/admin (auth, event management). ---- */
    loading: 'Chargement de vos évènements…',
    eventLoading: 'Chargement de l’évènement…',
    eventsEmpty: 'Aucun évènement pour le moment.',
    create: 'Créer l’évènement',
    duplicate: {
      link: 'Dupliquer',
      fromLabel: 'Repartir d’une de vos soirées',
      fromScratch: 'Partir de zéro',
      heading: (eventName: string) => `Repartir de la soirée «\u00a0${eventName}\u00a0»`,
      copyName: (eventName: string) => `${eventName} (copie)`,
      intro: 'Reprend les réglages de la soirée, pas ce que les invités y ont déposé.',
      carried:
        'Ce qui est repris\u00a0: l’apparence, la modération, les missions, le livre d’or et les messages vocaux, l’appareil jetable (sans l’heure de révélation), le message d’accueil, le logo, la photo du lieu, les infos pratiques de l’invitation et les questions de réponse.',
      notCarried:
        'Ce qui ne l’est pas\u00a0: les photos, les invités, leurs réponses, les liens de partage, les modérateurs et les connexions Telegram. Les dates sont à choisir de nouveau, et l’adresse et le code de la soirée sont nouveaux.',
      submit: 'Créer à partir de cette soirée',
      none: 'Vous n’avez pas encore de soirée à reprendre.',
      unknownSource: 'Cette soirée n’existe pas ou n’est pas à vous.',
    },
    slugHint: 'Facultatif. Laissez vide pour la déduire du nom.',
    slugPreviewLabel: 'Lien de la soirée',
    slugPreviewEmpty: 'Saisissez un nom pour voir le lien.',
    startsAtLabel: 'Date de la soirée',
    startsAtHint:
      'Facultatif. La même date sert au mur, à l’invitation et aux pages de vos invités. Sans heure, aucune heure ne s’affiche.',
    templateModerationManual: 'Photos validées avant l’écran',
    templateModerationAuto: 'Photos directement à l’écran',
    slugRandomSuffixNote:
      'Six caractères tirés au hasard terminent le lien, pour qu’il ne se devine pas.',
    joinLink: 'Lien pour vos invités',
    printCards: 'Imprimer des cartes ou une affiche',
    qrScanPrompt: 'Scannez pour envoyer vos photos.',
    qrAlt: (eventName: string) => `QR code pour rejoindre ${eventName}`,
    printKitTitle: 'Cartes et affiche',
    printNavLabel: 'Impression',
    printNavTable: 'Table',
    printNavNew: 'Nouveau',
    /* Spec 52: the Table screen of the printing page. Content (a challenge, a dish, a name) is never translated. */
    tableKitIntro:
      'Les défis photo, le menu et les marque-places à poser sur les tables, avec le QR code de la soirée.',
    tablePanelLabel: 'Atelier de table',
    tablePanelObject: 'Objet',
    tablePanelCollection: 'Collection',
    tablePanelContent: 'Contenu',
    tablePanelColour: 'Couleur',
    tablePanelPrint: 'Impression',
    tableObjectNames: {
      service: 'Le service complet',
      defis: 'Défis photo',
      cartes: 'Cartes défi',
      menu: 'Menu',
      places: 'Marque-places',
    },
    tableObjectHints: {
      service: 'Tout d’un coup\u00a0: fiches, cartes, menus et marque-places.',
      defis: 'Une fiche pour chaque table, avec la liste des défis.',
      cartes: 'Une carte par défi, à piocher ou à poser.',
      menu: 'Le menu de la soirée, trois par feuille.',
      places: 'Un chevalet par personne, avec son nom et son plat.',
    },
    tableCollectionLead: 'Un même univers dessine les quatre objets.',
    tableCollectionNames: {
      essentiel: 'Essentiel',
      bistrot: 'Bistrot',
      ligne: 'Ligne',
      marche: 'Marché',
      hotel: 'Hôtel',
      jeux: 'Jeux',
    },
    tableCollectionHints: {
      essentiel: 'Sobre, lisible de loin, peu d’encre.',
      bistrot: 'Zinc, ardoise et carte de fidélité.',
      ligne: 'Plan de ligne, panneaux et plaque de rue.',
      marche: 'Ardoise de primeur, liste de courses, torchon brodé.',
      hotel: 'Porte-clé de chambre, accroche-porte, carte du service à table.',
      jeux: 'Carte à jouer, lame de tarot, jeu de l’oie, sept familles.',
    },
    tableCollectionColour: 'Couleur du dessin',
    tableCollectionPreview: (collection: string) => `Choisir la collection ${collection}`,
    tableTableLabel: 'Table (facultatif)',
    tableTableHint: '18 caractères au plus. Imprimé sur chaque objet.',
    tableMissionsLead: 'Les défis de la soirée, tels que les invités les verront.',
    tableMissionsCount: (count: number) => (count === 1 ? '1 défi' : `${count} défis`),
    tableMissionsEdit: 'Modifier les défis',
    tableMissionsNone: 'Aucun défi pour le moment. Ajoutez-en pour les imprimer.',
    tableMissionsExample: 'exemple',
    tableMissionsExampleNote: 'Le défi d’exemple n’est pas imprimé.',
    tableModeratorNote:
      'Vous pouvez imprimer les défis et leurs cartes. Le menu et les marque-places sont réservés à l’hôte.',
    tableMenuLead: 'Le menu de la soirée, imprimé sur les tables et montré sur l’invitation.',
    tableMenuCourse: (number: number) => `Moment ${number}`,
    tableMenuCourseLabel: 'Nom du moment (facultatif)',
    tableMenuCourseLabelHint: 'Entrée, plat, dessert…',
    tableMenuDish: (number: number) => `Plat ${number}`,
    tableMenuAddCourse: 'Ajouter un moment',
    tableMenuAddDish: 'Ajouter un plat',
    tableMenuRemoveCourse: (number: number) => `Retirer le moment ${number}`,
    tableMenuRemoveDish: (course: number, dish: number) =>
      `Retirer le plat ${dish} du moment ${course}`,
    tableMenuFromForm: 'Reprendre les plats du formulaire',
    tableMenuFromFormLabel: 'Plat',
    tableMenuLimits: '7 moments, 6 plats par moment et 16 plats au plus.',
    tableMenuSave: 'Enregistrer le menu',
    tableMenuSaving: 'Enregistrement…',
    tableMenuSaved: 'Menu enregistré.',
    tableMenuUnsaved: 'Modifications non enregistrées.',
    tableMenuShowOnInvite: 'Montrer le menu sur l’invitation',
    tableMenuInviteOn: 'L’invitation est activée\u00a0: les invités voient le menu.',
    tableMenuInviteOff: 'Visible quand l’invitation est activée.',
    tableMenuInviteLink: 'Aller aux invitations',
    tableMenuSaveFirst: 'Enregistrez le menu avant d’imprimer.',
    tableMenuEmpty:
      'Ajoutez un moment pour écrire le menu. Sans menu, la feuille reste à remplir à la main.',
    tableMenuLoadFailed: 'Le menu n’a pas pu être lu.',
    tableMenuLine: (courses: number) =>
      courses === 0 ? 'Pas de menu' : `Menu\u00a0: ${courses} moment${courses === 1 ? '' : 's'}`,
    tableMenuLineEdit: 'Modifier',
    tablePlacesHostOnly: 'Réservé à l’hôte de la soirée.',
    tablePlacesNone: 'Personne n’a encore répondu oui.',
    tablePlacesNoneErased: 'Les réponses ont été effacées.',
    tablePlacesNoneAdded: 'Seuls les noms ajoutés seront imprimés.',
    tablePlacesExampleNote:
      'Ce marque-place est un exemple, il n’est pas imprimé : personne n’a encore répondu oui. Ajoutez des noms, ou attendez les réponses.',
    tablePlacesLead: 'Un marque-place pour chaque personne qui vient, accompagnants compris.',
    tablePlacesCount: (count: number) =>
      count === 1 ? '1 marque-place' : `${count} marque-places`,
    tablePlacesFailed: 'Les réponses n’ont pas pu être lues.',
    tablePlacesNameForm: 'Forme du nom',
    tablePlacesNameFirst: 'Prénom seul',
    tablePlacesNameFull: 'Prénom et nom',
    tablePlacesMealOnBack: 'Imprimer le plat choisi au dos',
    tablePlacesSkip: (name: string) => `Imprimer un marque-place pour ${name}`,
    tablePlacesTableOf: (name: string) => `Table de ${name}`,
    tablePlacesCompanionOf: (first: string) => `Accompagnant de ${first}`,
    tablePlacesAdd: 'Ajouter des noms',
    tablePlacesAddHint:
      'Un nom par ligne\u00a0: traiteur, enfants, invités qui n’ont pas répondu. Gardés dans ce navigateur, 90 jours.',
    tablePlacesAddButton: 'Ajouter ces noms',
    tablePlacesMore: (count: number) => `Voir les ${count} suivants`,
    tablePlacesClear: 'Vider la liste',
    tablePlacesClearHint:
      'Efface les noms ajoutés, les cases décochées et les tables saisies, de ce navigateur.',
    tablePrintLead:
      'Choisissez le format, puis imprimez. Le QR code est relu avant chaque impression.',
    tableDefisFormat: 'Format des défis',
    tableDefisA6: 'A6, quatre par feuille',
    tableDefisA5: 'A5, deux par feuille',
    tableDefisSuggestA5: 'Vos défis tiendront mieux en A5.',
    tableDefisFixedDoor:
      'Cette collection dessine les défis sur un accroche-porte de 95\u00a0×\u00a0200\u00a0mm, trois par feuille A4 paysage\u00a0: le choix A6 ou A5 ne s’applique pas.',
    tableDefisFixedBoard:
      'Cette collection dessine les défis sur un plateau de jeu de l’oie de 287\u00a0×\u00a0200\u00a0mm, sur une feuille A4 paysage\u00a0: le choix A6 ou A5 ne s’applique pas.',
    tableBoardReminder: 'Pour le plateau\u00a0: impression sans marge, ou à 97\u00a0%.',
    tablePlacesBatch: 'Lot de marque-places',
    tablePlacesBatchHint: 'Au plus 300 marque-places par impression.',
    tablePlacesBatchRange: (from: number, to: number) => `Places ${from} à ${to}`,
    tableSummaryObject: 'Objet',
    tableSummaryCollection: 'Collection',
    tableSummaryLanguage: 'Langue',
    tableSummarySheets: 'Feuilles',
    tableSheetsCount: (count: number) => (count === 1 ? '1 feuille' : `${count} feuilles`),
    tableTooMuchText: 'Trop de texte pour ce dessin\u00a0: raccourcissez, ou choisissez l’A5.',
    /* The collections whose challenges have no A5: the same notice without the way out. */
    tableTooMuchTextFixed: 'Trop de texte pour ce dessin\u00a0: raccourcissez.',
    tableSplitNotice:
      'Ce navigateur ne mélange pas les pages à la française et à l’italienne\u00a0: le service complet s’imprime en deux fois.',
    tableSplitPortrait: 'Imprimer les pages en portrait',
    tableSplitLandscape: 'Imprimer les pages en paysage',
    tableObjectPreview: 'Aperçu de l’objet',
    printKitCrumb: 'Cartes et affiche',
    printKitIntro:
      'Imprimez de quoi poser sur les tables : le QR code, le code de secours et trois lignes d’explication.',
    printKitFormat: 'Format',
    printKitInk: 'Couleur du QR',
    printInkBlack: 'Noir (le plus sûr)',
    printInkEvent: 'Couleur de l’évènement',
    printKitLogo: 'Logo de l’évènement au centre du QR',
    printKitLogoHint:
      'Le QR code passe en correction d’erreurs maximale : il reste lisible, mais il est un peu plus dense.',
    printFormatA4: 'Affiche A4 (1 par feuille)',
    printFormatA5: 'Affiche A5 (2 par feuille)',
    printFormatCard: 'Cartes de table A6 (4 par feuille)',
    printKitLanguage: 'Langue du support',
    printKitLanguageHint: 'C’est la langue de la soirée, pas celle de votre écran.',
    printKitPrint: 'Imprimer',
    printKitPrinting: 'Mise à jour du code…',
    printKitHelp:
      'Dans la fenêtre d’impression, choisissez A4, échelle 100 %, sans en-têtes ni pieds de page. Votre navigateur y propose aussi « Enregistrer au format PDF ». Utilisez le bouton Imprimer : Ctrl+P ne vérifie pas le code.',
    printKitCodeChanged:
      'Le code de la soirée a changé : le support ci-dessous est à jour. Jetez les anciens.',
    printKitClosed:
      'Cette soirée est fermée : les invités qui scannent ne peuvent plus rejoindre. Si vous la rouvrez, le même code redevient valable.',
    printKitDraft: 'Pas encore ouverte aux invités.',
    printKitArchived: 'Cet évènement est archivé : son QR code ne mène plus nulle part.',
    printKitBack: 'Retour à l’évènement',
    printKitLongLink: 'Le lien est long, le QR code sera petit. Préférez l’affiche.',
    printKitPreview: 'Aperçu de la feuille',
    /* Spec 28: the designs of the printed card and what the host writes on it. */
    printDesignNames: {
      essentiel: 'Essentiel',
      classique: 'Classique',
      ticket: 'Ticket de caisse',
      bd: 'Bande dessinée',
      magazine: 'Magazine',
      souvenir: 'Souvenir',
      postale: 'Carte postale',
      billet: 'Billet',
      embarquement: 'Carte d’embarquement',
      jetable: 'Appareil jetable',
      affiche: 'Affiche',
      confettis: 'Confettis',
      seventies: 'Années 70',
      nuit: 'Nuit',
      guirlande: 'Guirlande',
      quine: 'Quine',
      carreau: 'Carreau',
      conserve: 'Conserve',
      fanzine: 'Fanzine',
      grille: 'Grille',
      seyes: 'Cahier Seyès',
      roneo: 'Ronéo',
      carnet: 'Carnet de bal',
      bocal: 'Bocal',
      cuvee: 'Cuvée',
    } satisfies Record<PrintDesign | InvitationOnlyDesign, string>,
    printSwatchNames: {
      coral: 'Corail',
      raspberry: 'Framboise',
      plum: 'Prune',
      lavender: 'Lavande',
      navy: 'Bleu nuit',
      ocean: 'Océan',
      fir: 'Sapin',
      olive: 'Olive',
      mustard: 'Moutarde',
      terracotta: 'Terre cuite',
      charcoal: 'Anthracite',
    } satisfies Record<PrintSwatch, string>,
    printKitDesign: 'Modèle',
    printKitTexts: 'Textes de la carte',
    printKitTitleField: 'Titre',
    printKitTitleHint: 'Laissé vide, c’est le nom de la soirée.',
    printKitTagline: 'Accroche',
    printKitNote: 'Petit mot',
    printKitDate: 'Date et lieu',
    printKitTable: 'Table',
    printKitDateExample: '14 juin 2026 · Domaine des Tilleuls',
    printKitTableHint: 'Numéro ou nom, facultatif.',
    printKitOptional: 'Facultatif.',
    printKitSteps: 'Les trois étapes, sur les modèles qui ont la place',
    printKitPhoto: 'Photo',
    printKitPhotoChoose: 'Choisir une photo',
    printKitPhotoRemove: 'Retirer la photo',
    printKitPhotoHint:
      'La photo reste dans ce navigateur : elle n’est pas envoyée, et un autre appareil ne la verra pas.',
    printKitPhotoFailed: 'Cette image ne peut pas être lue. Essayez une photo JPEG ou PNG.',
    printKitFocusX: 'Cadrage horizontal',
    printKitFocusY: 'Cadrage vertical',
    printKitColour: 'Couleur de la carte',
    printKitColourEvent: 'Couleur de la soirée',
    printKitColourCustom: 'Autre couleur',
    printKitInkHeavy: 'Fond plein : ce modèle utilise beaucoup d’encre.',
    printKitDisc: 'Disque de la Grille',
    printDiscFill: 'Disque plein',
    printDiscOutline: 'Disque en contour',
    printKitMotif: 'Motif du carreau',
    printMotifDaisy: 'Marguerite',
    printMotifLozenge: 'Losange',
    printMotifCross: 'Croix',
    printKitBorder: 'Bordure du carreau',
    printBorderFull: 'Bordure pleine',
    printBorderThin: 'Bordure fine',
    printKitTin: 'Boîte de la conserve',
    printTinSolid: 'Pleine',
    printTinLines: 'Filets seuls',
    printWorkshopLabel: 'Réglages de la carte',
    printPanelTexts: 'Textes',
    printPanelColours: 'Couleurs',
    printPanelPrint: 'Impression',
    printKitColoursHint:
      'Carte et QR code ensemble\u00a0: vous jugez le contraste d’un coup d’œil.',
    printFormatShortCard: 'Cartes A6 ×4',
    printFormatShortA5: 'A5 ×2',
    printFormatShortA4: 'Affiche A4',
    printToolbarLabel: 'Format et impression',
    printViewLabel: 'Aperçu',
    printViewCard: 'Une carte',
    printViewSheet: 'La feuille',
    printSeeBig: 'Voir en grand',
    printCloseBig: 'Fermer l’aperçu',
    printPhotoDragHint: 'Glissez la photo sur la carte pour la cadrer, ou utilisez les curseurs.',
    printPanelPrintLead:
      'Vérifiez la feuille, puis lancez l’impression depuis la barre au-dessus de l’aperçu.',
    storageLabel: 'Espace photos utilisé',
    storage: (used: string) => `${used} utilisés`,
    rotateJoinCodeTitle: 'Changer le code de la soirée ?',
    codeRotated: 'Nouveau code actif. L’ancien ne fonctionne plus.',
    settingsReadOnly: 'Cet évènement est archivé : ses réglages ne peuvent plus être modifiés.',
    // What a moderator is shown in place of a form every save of which the server would refuse.
    settingsOwnerOnly: 'Seul l’organisateur de l’évènement peut modifier ses réglages.',
    /* The settings page in sections, saved as the host changes it. */
    settingsPage: {
      guests: 'Invités',
      guestbook: 'Livre d’or',
      wall: 'Écran de la salle',
      schedule: 'Horaires et conservation',
      autosave: 'Chaque changement est enregistré tout de suite.',
      autosaveExceptDate:
        'Chaque changement est enregistré tout de suite, sauf la date de la soirée, qui a son bouton.',
      saving: 'Enregistrement…',
      saved: 'Modifications enregistrées',
      saveFailed: 'La dernière modification n’a pas été enregistrée.',
      manual: 'Chaque photo validée',
      auto: 'Publication automatique',
      clipsOn: 'vidéos autorisées',
      clipsOff: 'pas de vidéos',
      guestSaveOn: 'photos enregistrables',
      guestSaveOff: 'photos non enregistrables',
      /** Said only when the host turned the "Create your wall" line off, on a box that takes signups. */
      signupInviteOff: 'sans invitation à créer un mur',
      open: 'Ouvert',
      closed: 'Fermé',
      onWall: 'messages à l’écran',
      voice: 'messages vocaux',
      on: 'Activé',
      off: 'Désactivé',
      timed: 'révélation à heure fixe',
      byHand: 'révélation à la main',
      qrOn: 'QR affiché',
      qrOff: 'sans QR',
      sound: 'son à chaque photo',
      opensAt: 'Ouverture programmée',
      opensByHand: 'Ouverture à la main',
      closesAt: 'fin programmée',
      closesByHand: 'fin à la main',
      keptForever: 'photos gardées sans limite',
      deletedAfter: (days: number) =>
        t.count(days, {
          one: `photos supprimées ${t.number(days)} jour après la fin`,
          other: `photos supprimées ${t.number(days)} jours après la fin`,
        }),
      confirmAutoTitle: 'Publier automatiquement ?',
      confirmRevealTitle: 'Activer l’appareil jetable maintenant ?',
    },
    retentionHint:
      'Le délai court une fois la soirée terminée. Tant qu’elle n’est pas terminée, rien n’est supprimé.',
    selfDeleteGrace: 'Délai de suppression',
    selfDeleteGraceHint: 'Pendant ce délai, un invité peut retirer lui-même sa photo.',
    graceNone: 'Aucun délai',
    graceSeconds: (seconds: number) =>
      t.count(seconds, {
        one: `${t.number(seconds)} seconde`,
        other: `${t.number(seconds)} secondes`,
      }),
    graceMinutes: (minutes: number) =>
      t.count(minutes, {
        one: `${t.number(minutes)} minute`,
        other: `${t.number(minutes)} minutes`,
      }),
    graceHours: (hours: number) =>
      t.count(hours, { one: `${t.number(hours)} heure`, other: `${t.number(hours)} heures` }),
    maxPhotosPerGuest: 'Photos par invité',
    maxPhotosUnlimited: 'Sans limite',
    guestList: 'Invités',
    guestsEmpty: 'Personne n’a encore rejoint la soirée.',
    guestsEmptyHint: 'Les invités apparaissent ici dès qu’ils scannent le QR code.',
    lastSeen: (when: string) => `Dernière activité\u00a0: ${when}`,
    dateUnknown: 'Date inconnue',
    guestRevokedBadge: 'Accès retiré',
    revokeGuest: 'Retirer l’accès',
    searchGuest: 'Chercher un invité',
    noGuestMatch: 'Aucun invité ne correspond.',
    guestsWithoutPhotos: (count: number) => `Sans photo (${t.number(count)})`,
    guestActions: (name: string) => `Actions pour ${name}`,
    revokeGuestTitle: 'Retirer l’accès de cet invité ?',
    revokeGuestHint:
      'Ses photos déjà publiées restent à l’écran, mais il ne pourra plus en envoyer.',
    guestRevoked: 'L’accès a été retiré.',
    moderatorsEmpty: 'Vous êtes seul à modérer cet évènement.',
    moderatorEmail: 'Adresse e-mail du modérateur',
    moderatorEmailHint:
      'Il recevra une invitation, valable sept jours, pour modérer cet évènement uniquement.',
    moderatorsArchived:
      'Cet évènement est archivé : vous ne pouvez plus inviter personne. Vous pouvez encore retirer un accès.',
    moderatorEmailCohost: 'Adresse e-mail du co-organisateur',
    moderatorEmailCohostHint:
      'Il recevra une invitation, valable sept jours, pour gérer cet évènement avec vous.',
    inviteSubmit: 'Inviter',
    /** An invitation went out by e-mail: nothing to copy. */
    moderatorInviteSent: (email: string) => `Une invitation a été envoyée à ${email}.`,
    /** No mail relay, or it refused: the link is for the host to pass on, once. */
    inviteLinkCreated: (email: string) =>
      `Ce lien n’a pas été envoyé par e-mail. Transmettez-le vous-même à ${email}\u00a0: il ne sert qu’une fois et reste valable sept jours.`,
    inviteLinkUrl: 'Lien à transmettre',
    inviteLinkCopy: 'Copier le lien',
    inviteLinkCopied: 'Lien copié.',
    /** No clipboard (an address that is not secure) or a refusal: the field is selectable. */
    inviteLinkCopyFailed: 'Copie impossible ici : sélectionnez le lien et copiez-le vous-même.',
    revokeModerator: 'Retirer',
    revokeModeratorTitle: 'Retirer ce modérateur ?',
    revokeModeratorHint:
      'Il perdra l’accès à cet évènement. Ses décisions passées sont conservées.',
    moderatorRevoked: 'Le modérateur a été retiré.',
    pendingInvitations: 'Invitations en attente',
    pendingInvitationsHint:
      'Le lien d’une invitation n’est affiché qu’une fois. Pour le transmettre de nouveau, demandez un nouveau lien : il remplace l’ancien.',
    invitationMailedUntil: (until: string) => `Envoyée par e-mail, valable jusqu’au ${until}`,
    invitationLinkUntil: (until: string) => `Lien à transmettre, valable jusqu’au ${until}`,
    invitationResend: 'Renvoyer',
    invitationNewLink: 'Nouveau lien',
    invitationCancel: 'Annuler l’invitation',
    invitationCancelled: 'L’invitation a été annulée.',
    roleOwner: 'Organisateur',
    roleModerator: 'Modérateur',
    roleCohost: 'Co-organisateur',
    moderatorsPanelTitle: 'Organisateurs et modérateurs',
    inviteRole: 'Rôle de la personne invitée',
    inviteRoleModerator: 'Modérateur',
    inviteRoleCohost: 'Co-organisateur',
    inviteRoleModeratorHint:
      'Modérateur\u00a0: valide les photos et pilote l’écran pendant la soirée.',
    inviteRoleCohostHint:
      'Co-organisateur\u00a0: gère l’évènement avec vous (réglages, invitations, réponses, album). Il ne peut ni le supprimer, ni changer la durée de conservation, ni inviter d’autres co-organisateurs.',
    makeCohost: 'Passer en co-organisateur',
    makeModerator: 'Passer en modérateur',
    makeCohostTitle: (name: string) => `Passer ${name} en co-organisateur\u00a0?`,
    makeCohostHint:
      'Cette personne pourra modifier les réglages, les invitations et les réponses, et inviter des modérateurs. Elle ne pourra pas supprimer l’évènement.',
    makeModeratorTitle: (name: string) => `Passer ${name} en modérateur\u00a0?`,
    makeModeratorHint:
      'Elle ne pourra plus modifier les réglages ni les invitations. Les liens d’album qu’elle a créés cesseront de fonctionner.',
    memberRoleChanged: 'Le rôle a été modifié.',
    retentionOwnerOnly: 'La durée de conservation est réservée à l’organisateur.',
    lastOwnerHint: 'Le dernier organisateur ne peut pas être retiré.',
    purge: 'Supprimer l’évènement',
    purgeGuestsNotice: (count: number) =>
      count === 1
        ? '1 invité a laissé une adresse. Pour le prévenir, annulez la fête d’abord : supprimer l’évènement efface son adresse tout de suite, sans e-mail.'
        : `${count} invités ont laissé une adresse. Pour les prévenir, annulez la fête d’abord\u00a0: supprimer l’évènement efface leurs adresses tout de suite, sans e-mail.`,
    purgeGuestsAction: 'Annuler la fête d’abord',
    purgeTitle: 'Supprimer définitivement cet évènement ?',
    purgeWarning:
      'Toutes les photos, les invités et l’album seront supprimés. Cette action est définitive.',
    purgeConfirmLabel: 'Adresse de l’évènement',
    purgeConfirmHint: (slug: string) =>
      `Saisissez «\u00a0${slug}\u00a0» pour confirmer la suppression.`,
    purged: (name: string) => `${name} a été supprimé.`,

    /* ------------------------------------------------------------------------
     * Scheduled opening and end (docs/ROADMAP.md §3.4).
     *
     * Times are typed and shown in the browser's timezone — the host's own laptop,
     * which is at the venue — so "18:00" means 18:00 where the party is. Only the
     * instant travels to the server. See web/src/features/admin/eventSchedule.ts.
     * ---------------------------------------------------------------------- */
    scheduleHint:
      'Laissez vide pour ouvrir et terminer la soirée vous-même. Les heures sont celles de votre ordinateur.',
    scheduleOpenAt: 'Ouvrir aux invités le',
    scheduleCloseAt: 'Terminer la soirée le',
    scheduleCloseAtHint: 'Les photos et l’album sont conservés : terminer la soirée n’efface rien.',
    scheduleSaved: 'L’horaire a été enregistré.',
    scheduleNone: 'Aucun horaire : vous ouvrez et vous terminez la soirée vous-même.',
    /** Rendered as a reminder under the fields once a schedule is armed. */
    scheduleArmed: (opensAt: string, closesAt: string) =>
      `Ouverture le ${opensAt}, fin le ${closesAt}.`,
    scheduleOpensOnly: (opensAt: string) =>
      `Ouverture le ${opensAt}. Vous terminerez la soirée vous-même.`,
    scheduleClosesOnly: (closesAt: string) => `Fin le ${closesAt}. Vous ouvrirez vous-même.`,
    /**
     * The sweep threw a schedule away because the event could not change state then —
     * an archived event, or a closing on an evening that never started. Says what
     * happened, and that the host has to act if they still want it.
     */
    scheduleDiscarded: (when: string) =>
      `L’horaire automatique n’a pas pu s’appliquer le ${when}\u00a0: l’évènement ne pouvait pas changer d’état à ce moment-là. Il a été effacé. Enregistrez-en un nouveau si vous en voulez un.`,

    /* ---- Added by the host lifecycle pass (revue UX 30/10: HOT-1, 2, 4, 5, 10, 13). ---- */

    /** One toast per move, in what changed for the room (HOT-13). */
    noticeOpened: 'Soirée ouverte aux invités.',
    noticeClosed: 'Soirée terminée. Les invités ne peuvent plus envoyer.',
    endHint:
      'Les invités ne pourront plus envoyer de photos. Vous pourrez rouvrir la soirée ensuite.',
    endHintPending: (count: number) =>
      t.count(count, {
        one: '1 photo attend encore votre validation.',
        other: `${t.number(count)} photos attendent encore votre validation.`,
      }),
    noticeReopened: 'Soirée rouverte : les invités peuvent de nouveau envoyer.',
    noticeArchived: 'Soirée archivée. L’album reste téléchargeable.',
    /** From a draft nothing ever ran, so there is no album to keep: only what stops is said. */
    noticeArchivedDraft: 'Soirée archivée.',
    /** Archiving is terminal: the dialog says what stops and what stays (HOT-4, NAV-1). */
    archiveTitle: (eventName: string) => `Archiver ${eventName}\u00a0?`,
    archiveHint:
      'L’écran s’arrête, les réglages se figent, c’est définitif. L’album reste téléchargeable.',
    /** Archiving a draft: no screen was running and no album exists, so only the freeze is said. */
    archiveDraftHint:
      'Les réglages se figent et la soirée ne pourra plus être ouverte : c’est définitif.',
    openTitle: (eventName: string) => `Ouvrir ${eventName} aux invités\u00a0?`,
    openHint:
      'Tous ceux qui ont le QR code pourront envoyer des photos. Il ne sera plus possible de revenir au brouillon.',
    /** The wall tile in a draft: the screen can be plugged in early (HOT-1). */
    wallDraftHint: 'S’allumera tout seul dès l’ouverture aux invités',
    wallDraftHintOwner:
      'Pour voir le mur avant l’ouverture, lancez «\u00a0Tester mon évènement\u00a0»',
    /** After the toast of a new code: the printed QR is now out of date (HOT-2). */
    codeRotatedAction: 'Imprimer de nouvelles cartes',
    /* The event page's "Maintenant" card, one heading per status (the page D layout). */
    nowDraftEyebrow: 'Avant la soirée',
    nowDraftTitle: 'Tout est prêt ?',
    nowDraftSettings: 'Choisir l’ambiance et les horaires',
    nowDraftPrint: 'Imprimer les cartes de table',
    nowDraftWall: 'Tester l’écran sur le vidéoprojecteur',
    nowDraftModerators: 'Inviter quelqu’un à modérer avec vous',
    nowDraftLogo: 'Ajouter votre logo',
    nowLiveEyebrow: 'En direct',
    nowLiveTitle: 'La soirée est en cours',
    nowClosedEyebrow: 'Soirée terminée',
    nowClosedTitle: 'Place aux souvenirs',
    accessEndedHint:
      'La soirée est terminée : le lien et le QR code ne permettent plus d’envoyer de photos.',
    accessEndedLink: 'Voir le QR code et le lien',
    afterPendingNotice:
      'Des photos attendent votre accord. Tant que vous ne les validez pas, elles ne seront pas dans l’album.',
    afterPendingAction: 'Modérer les photos',
    nowArchivedEyebrow: 'Évènement archivé',
    nowArchivedTitle: 'L’album reste à vous',
    moderationWaiting: (count: number) =>
      count === 1 ? '1 photo attend votre accord' : `${count} photos attendent votre accord`,
    moderationNothingWaiting: 'Rien n’attend votre accord',
    wallTileHint: 'Dans un nouvel onglet, pour le vidéoprojecteur',
    downloadHint: 'L’album complet, en un fichier ZIP',
    accessTitle: 'Pour rejoindre la soirée',
    qrDraftNotice:
      'Ce lien et ce QR code ne fonctionneront qu’une fois la soirée ouverte aux invités.',
    qrDraftNoticeOn: (dateTime: string) =>
      `Ce lien et ce QR code ne fonctionneront qu’à l’ouverture aux invités, prévue le ${dateTime}.`,
    copyJoinLink: 'Copier le lien',
    joinLinkCopied: 'Lien copié.',
    joinLinkCopyFailed: 'Le lien n’a pas pu être copié : sélectionnez-le à la main.',
    siteSnippet: {
      button: 'Pour un site ou un faire-part',
      title: 'Mettre le lien sur votre site de mariage ou votre faire-part en ligne',
      help: 'Collez-le dans une page de votre site (Mariages.net, Zola, Wix…). Les invités qui l’ouvrent avant la fête voient qu’elle n’a pas encore commencé. Après la fête, ce lien ne mène plus à rien\u00a0: remplacez-le par celui de l’album.',
      tabsLabel: 'Format à copier',
      textTab: 'Texte',
      htmlTab: 'HTML',
      textLabel: 'Texte à coller',
      htmlLabel: 'HTML à coller',
      copy: 'Copier',
      downloadQr: 'Télécharger le QR (PNG)',
      qrFailed: 'L’image du QR n’a pas pu être créée. Réessayez, ou essayez un autre navigateur.',
      rotateReminder:
        'Si vous changez le code de la soirée, ce lien ne marchera plus\u00a0: remplacez-le sur votre site.',
      albumFold: 'Pour votre site ou votre faire-part',
      albumHint:
        'Collez le texte ou le HTML dans une page de votre site. Copiez-le maintenant\u00a0: après avoir quitté la page, ce lien ne s’affiche plus.',
      albumPasswordHint:
        'Ce lien a un mot de passe, qui n’est écrit nulle part ici\u00a0: un mot de passe collé sur un site public n’en est plus un. Donnez-le à vos invités par un autre moyen.',
    },
    qrEnlarge: 'Afficher le QR code en grand',
    qrEnlargedHint: 'Vos invités scannent cet écran, ou tapent le code.',
    /* The first visit's guided tour of this page (features/admin/eventTour.ts). */
    tourButton: 'Visite guidée',
    tourWelcomeTitle: 'Bienvenue dans votre soirée',
    tourWelcomeBody: (name: string) =>
      `C’est ici que vous préparez «\u00a0${name}\u00a0», que vous la pilotez le jour J et que vous récupérez l’album ensuite. On fait le tour de l’écran\u00a0?`,
    tourWelcomeModeratorTitle: 'Bienvenue dans l’équipe',
    tourWelcomeModeratorBody: (name: string) =>
      `Vous modérez «\u00a0${name}\u00a0». On fait le tour de ce que vous trouverez ici\u00a0?`,
    tourNowTitle: 'Ce qui compte maintenant',
    tourNowBody:
      'Cette carte suit la soirée : avant, ce qu’il reste à préparer ; pendant, la modération et l’écran ; après, l’album. Commencez toujours par elle.',
    tourAccessTitle: 'Faire entrer vos invités',
    tourAccessBody:
      'Ils scannent ce QR code ou tapent le code : ni appli, ni compte. Imprimez les cartes de table, ou affichez le QR en grand le jour J.',
    tourOpenTitle: 'Rien ne part avant l’ouverture',
    tourOpenBody:
      'Tant que la soirée est en brouillon, personne ne peut envoyer de photo. Ouvrez-la ici le moment venu, ou programmez l’ouverture dans les réglages.',
    tourCloseTitle: 'Terminer la soirée au bon moment',
    tourCloseBody:
      'Les invités envoient leurs photos jusqu’à ce que vous terminiez la soirée ici, ou à l’heure prévue dans les réglages.',
    tourAfterTitle: 'Rouvrir ou archiver',
    tourAfterBody:
      'La soirée est terminée : plus aucun envoi. Rouvrez-la si besoin, ou archivez-la une fois l’album récupéré.',
    tourEveningTitle: 'Les deux gestes du jour J',
    tourEveningBodyManual:
      'Modérer : chaque photo attend votre accord avant d’apparaître, depuis l’ordinateur ou le téléphone. Ouvrir l’écran : la page à mettre en plein écran sur le vidéoprojecteur.',
    tourEveningBodyAuto:
      'Modérer : les photos s’affichent dès leur arrivée, et vous retirez d’un geste celles qui n’ont rien à faire à l’écran. Ouvrir l’écran : la page à mettre en plein écran sur le vidéoprojecteur.',
    tourOverviewTitle: 'Tout le reste est ici',
    tourOverviewBody:
      'Livre d’or, défi photo, invités, album… Le menu range tout l’évènement en trois moments : préparer, la soirée, après. Chaque sujet a sa page.',
    /* The phone's variants: the tab bar takes the side menu's place (features/admin/eventTour.ts). */
    tourEveningPhoneTitle: 'Le jour J, tout est dans « Soirée »',
    tourEveningPhoneBodyManual:
      'La modération (chaque photo attend votre accord) et l’écran à mettre en plein écran sur le vidéoprojecteur.',
    tourEveningPhoneBodyAuto:
      'La modération (les photos s’affichent dès leur arrivée, vous retirez celles qui n’ont rien à faire à l’écran) et l’écran à mettre en plein écran sur le vidéoprojecteur.',
    tourOverviewPhoneBody:
      'Ces trois onglets rangent tout l’évènement : préparer, la soirée, après. Livre d’or, défi photo, invités, album… chaque sujet a sa page.',
    tourEndTitle: 'À vous de jouer',
    tourEndBody: 'Ce bouton relance la visite quand vous voulez. Bonne soirée !',
    overviewHints: {
      remote: 'Mettre en pause, mettre une photo en avant',
      guestbook: 'Les mots laissés par vos invités',
      challenge: 'Un défi photo chronométré',
      missions: 'Des idées de photos à relever',
      moderators: 'Modérer à plusieurs',
      bestOf: 'Vos photos favorites',
      book: 'Un livre photo à imprimer',
      stats: 'Qui a posté quoi, et quand',
      settings: 'Date et heure, qui voit les photos, écran',
    },
    /** What is armed, beside the badge (HOT-10). */
    autoOpenAt: (time: string) => `Ouverture automatique à ${time}`,
    autoOpenOn: (dateTime: string) => `Ouverture automatique le ${dateTime}`,
    autoCloseAt: (time: string) => `Fin automatique à ${time}`,
    autoCloseOn: (dateTime: string) => `Fin automatique le ${dateTime}`,
    autoEdit: 'Modifier l’horaire',
    /** The link in the warning that the schedule was thrown away: there is none left to edit. */
    scheduleDiscardedAction: 'Définir un nouvel horaire',

    /* ---- Added by photo missions (ROADMAP 2.1). Keep additions inside this block. ---- */

    missionsTitle: 'Missions photo',
    missionsHint:
      'Une courte liste de consignes que vos invités voient comme une check-list, et que l’écran affiche dans un coin.',
    missionsEmpty: 'Aucune mission pour le moment.',
    missionPrompt: 'Consigne',
    missionPromptHint: (max: number) =>
      `${t.number(max)} caractères maximum. Écrite dans la langue de la soirée\u00a0: elle n’est pas traduite.`,
    missionScope: 'À relever',
    missionScopeGuest: 'Par invité',
    missionScopeEvent: 'Une fois pour la soirée',
    missionScopeHint:
      'Par invité : chacun peut la relever. Une fois : la première photo validée la coche pour tout le monde.',
    missionAdd: 'Ajouter la mission',
    missionSave: 'Enregistrer',
    missionCancel: 'Annuler',
    /**
     * The word on the button, and the sentence a screen reader hears.
     *
     * Twelve rows of "Modifier" are twelve identical accessible names, which is exactly
     * the list a screen-reader user cannot navigate. The visible label stays one word
     * because the row already says which prompt it is about.
     */
    missionEditShort: 'Modifier',
    missionDeleteShort: 'Supprimer',
    missionEdit: (prompt: string) => `Modifier «\u00a0${prompt}\u00a0»`,
    missionDelete: (prompt: string) => `Supprimer «\u00a0${prompt}\u00a0»`,
    /**
     * Said plainly, because the host is about to be told that deleting is safe. It is:
     * the schema unfiles the photographs and removes none of them.
     */
    missionDeleteTitle: 'Supprimer cette mission ?',
    missionDeleteAction: 'Supprimer la mission',
    missionDeleteConfirm:
      'Les photos déjà envoyées restent dans l’album : elles ne compteront simplement plus pour cette mission.',
    missionAdded: 'La mission a été ajoutée.',
    missionSaved: 'La mission a été enregistrée.',
    missionDeleted: 'La mission a été supprimée.',
    /** What the room has done with it. Counted on every read, never stored. */
    missionAnswered: (photos: number, guests: number) =>
      `${t.count(photos, {
        one: `${t.number(photos)} photo`,
        other: `${t.number(photos)} photos`,
      })}, ${t.count(guests, {
        one: `${t.number(guests)} invité`,
        other: `${t.number(guests)} invités`,
      })}`,
    missionUnanswered: 'Pas encore relevée',
    missionsFull: (max: number) =>
      `${t.number(max)} missions au maximum\u00a0: c’est ce qui garde la liste lisible à dix mètres.`,
    missionIdeas: {
      title: 'Des idées\u00a0?',
      occasionLegend: 'Occasion',
      occasions: {
        any: 'Toutes occasions',
        wedding: 'Mariage',
        birthday: 'Anniversaire',
        family: 'Fête de famille',
        season: 'Fêtes de fin d’année',
        friends: 'Soirée entre amis',
        company: 'Évènement d’entreprise',
      },
      language: (language: string) => `Langue des idées\u00a0: ${language}, celle de la soirée.`,
      add: 'Ajouter',
      addIdea: (idea: string) => `Ajouter «\u00a0${idea}\u00a0»`,
      added: 'Ajoutée',
      evening: 'Toute la soirée',
      addSix: 'Ajouter ces 6',
      ideasAdded: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} idée ajoutée`,
          other: `${t.number(count)} idées ajoutées`,
        }),
      ideasAddedOf: (added: number, total: number) =>
        t.count(added, {
          one: `${t.number(added)} idée ajoutée sur ${t.number(total)}`,
          other: `${t.number(added)} idées ajoutées sur ${t.number(total)}`,
        }),
    },
    /* ---- Added by the shared gallery (ROADMAP 4.1). ---- */
    shareLink: 'Partager l’album',
    shareLinkHint:
      'Un lien à envoyer après la soirée : les photos publiées, à télécharger en pleine résolution.',
    shareLinkNone: 'Aucun lien n’est actif.',
    shareLinkActive: (date: string) => `Ouvert jusqu’au ${date}`,
    /**
     * The one reason a host cannot read off the dates: a co-owner made the link and has
     * since been switched off, or is no longer an owner. Said plainly, with the way out.
     */
    shareLinkUnavailable:
      'Ce lien ne s’ouvre plus : il a expiré, ou la personne qui l’a créé n’organise plus l’évènement.',
    shareLinkProtected: 'Protégé par un mot de passe',
    shareLinkUnprotected: 'Sans mot de passe',
    shareLinkLifetime: 'Durée d’ouverture',
    shareLinkDays: (days: number) =>
      t.count(days, { one: `${t.number(days)} jour`, other: `${t.number(days)} jours` }),
    shareLinkPassword: 'Mot de passe',
    shareLinkPasswordHint: (min: number) =>
      `Au moins ${t.number(min)} caractères. Communiquez-le à part du lien.`,
    shareLinkCreate: 'Créer le lien',
    shareLinkReplace: 'Remplacer par un nouveau lien',
    shareLinkReplaceHint: 'Le lien actuel cessera immédiatement de fonctionner.',
    shareLinkStillWorks:
      'Le lien déjà envoyé fonctionne toujours. Par sécurité, il ne peut pas être réaffiché.',
    shareLinkNewFold: 'Créer un nouveau lien (l’ancien sera coupé)',
    /** Only its digest is stored, so this is the one moment the address exists. */
    shareLinkCreated: 'Voici le lien. Copiez-le maintenant : il ne sera plus affiché.',
    // Spec 08: the best-of panel on the event page.
    bestOf: 'Best-of',
    bestOfHint: 'Vos photos favorites, à emporter après la soirée.',
    bestOfCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} favori`,
        other: `${t.number(count)} favoris`,
      }),
    bestOfNone: 'Aucun favori pour l’instant. Étoilez vos photos préférées dans la modération.',
    bestOfPreselect: 'Pré-sélectionner les plus aimées',
    bestOfPreselected: (added: number) =>
      t.count(added, {
        one: `${t.number(added)} photo ajoutée aux favoris, parmi les plus aimées. Vous pouvez en retirer ou en ajouter.`,
        other: `${t.number(added)} photos ajoutées aux favoris, parmi les plus aimées. Vous pouvez en retirer ou en ajouter.`,
      }),
    bestOfPhoto: (n: number) => `Photo favorite ${n}`,
    bestOfRemove: (name: string) => `Retirer des favoris\u00a0: ${name}`,
    bestOfRemoved: 'Retirée des favoris.',
    bestOfShown: (shown: number, total: number) =>
      `${t.number(shown)} favoris affichés sur ${t.number(total)}\u00a0; le ZIP les contient tous.`,
    bestOfPreselectNothing:
      'Aucune photo à ajouter : les plus aimées sont déjà en favori, ou personne n’a encore réagi.',
    bestOfDownload: 'Télécharger les favoris (ZIP)',
    exportBusy: (seconds: number | null) =>
      seconds === null
        ? 'Un export est déjà en cours pour votre compte.'
        : `Un export est déjà en cours pour votre compte. ${t.count(seconds, {
            one: `Réessayez dans ${t.number(seconds)} seconde.`,
            other: `Réessayez dans ${t.number(seconds)} secondes.`,
          })}`,
    exportNotReady: (seconds: number | null) =>
      seconds === null
        ? 'Le serveur prépare déjà d’autres exports.'
        : `Le serveur prépare déjà d’autres exports. ${t.count(seconds, {
            one: `Réessayez dans ${t.number(seconds)} seconde.`,
            other: `Réessayez dans ${t.number(seconds)} secondes.`,
          })}`,
    exportFailed: 'Le téléchargement n’a pas pu démarrer. Réessayez dans un instant.',
    // Spec 04: the photo book (a PDF of the published album) on the event page.
    book: 'Livre photo',
    bookHint: 'Un livre PDF de l’album, prêt à envoyer ou à faire imprimer.',
    bookStyleLegend: 'Style',
    bookStyleNames: {
      classique: 'Classique',
      magazine: 'Magazine',
      souvenir: 'Souvenir',
      noir: 'Album noir',
      planche: 'Planche-contact',
      collection: 'Collection',
      gazette: 'La Gazette',
      riso: 'Riso',
    } satisfies Record<AlbumBookStyle, string>,
    bookStyleHints: {
      classique: 'Sobre, papier ivoire',
      magazine: 'Grandes photos, grands titres',
      souvenir: 'Polaroïds et mots manuscrits',
      noir: 'Pages noires, photos tenues par des coins',
      planche: 'Planche de vues, cercles au crayon',
      collection: 'Vignettes numérotées à coller',
      gazette: 'Un journal de la soirée, en colonnes',
      riso: 'Deux encres, photos en une teinte',
    } satisfies Record<AlbumBookStyle, string>,
    bookStyleFromWall: 'Choisi d’après l’ambiance de votre mur.',
    bookNoirInkNote:
      'Encre forte : pages noires pleines, à demander à l’imprimeur en noir riche. La couverture est en toile noire.',
    bookPlancheInkNote:
      'Encre moyenne à forte : fond baryté clair, bandes de film noires pleines. La couverture est un rouleau de pellicule.',
    bookCollectionInkNote:
      'Encre moyenne : fond bleu pâle, couverture en aplat de la couleur de la soirée.',
    bookGazetteInkNote:
      'Encre moyenne : papier journal clair, bandeaux de la couleur de la soirée. La couverture est une une de journal.',
    bookRisoInkNote:
      'Encre moyenne à forte (aplats) : deux encres seulement, le bleu et la couleur de la soirée. Si cette couleur est claire, le disque n’est plus imprimé en surimpression sur le bleu. Une version sans transparence est préparée pour l’imprimeur.',
    bookTitle: 'Titre',
    bookSubtitle: 'Sous-titre',
    bookSubtitleHint: 'Vide : la date de la soirée.',
    bookPhotosLegend: 'Photos',
    bookSelectionAll: (count: number) => `Toutes les photos (${t.number(count)})`,
    bookSelectionAllTooMany: (max: number) =>
      `Plus de ${t.number(max)} photos\u00a0: choisissez une sélection.`,
    bookSelectionBest: 'Une sélection',
    bookSelectionBestHint:
      'Les photos étoilées, au moins une par photographe, puis les plus aimées, réparties sur toute la soirée.',
    bookLengthLegend: 'Longueur de la sélection',
    bookLengthNames: {
      short: 'Courte',
      medium: 'Moyenne',
      long: 'Longue',
    } satisfies Record<BookLength, string>,
    bookLengthChip: (name: string, photos: number) => `${name} · ${t.number(photos)} photos`,
    bookCoverKindLegend: 'Modèle de couverture',
    bookCoverKinds: {
      auto: 'Celle du style',
      plain: 'Sobre',
      photoFull: 'Photo pleine page',
      cloth: 'Toile et étiquette',
      masthead: 'Une de journal',
      typeBig: 'Titre géant',
      cahier: 'Protège-cahier',
      roll: 'Tête de rouleau',
    },
    bookOpenerKindLegend: 'Ouverture des chapitres',
    bookOpenerKinds: {
      auto: 'Celle du style',
      hour: 'Heure géante',
      contact: 'Planche du chapitre',
      bandeau: 'Bandeau de journal',
      glassine: 'Papier calque',
      tab: 'Onglet de couleur',
      flat: 'Aplat de couleur',
    },
    bookOptionsLegend: 'Contenu',
    bookShowAuthors: 'Prénoms',
    bookShowAuthorsHint:
      'Sous les photos, sous les mots du livre d’or et sur la page de remerciements.',
    bookShowCaptions: 'Légendes',
    bookGuestbook: 'Mots du livre d’or',
    bookGuestbookHint: (count: number, max: number) =>
      `${t.count(count, { one: '1 message écrit', other: `${t.number(count)} messages écrits` })}.${count > max ? ` Les ${t.number(max)} premiers iront dans le livre.` : ''} Les messages vocaux ne vont pas dans le livre.`,
    bookTimeline: 'La courbe de la soirée',
    bookTimelineHint:
      'Une page de plus\u00a0: les photos reçues par quart d’heure, avec le pic de la soirée.',
    bookHourFooter: 'L’heure en bas des pages',
    bookHourFooterHint:
      'L’heure de la première photo de chaque page de photos, en petit, au pied de la page.',
    bookMissions: 'Un chapitre par mission',
    bookMissionsHint:
      'Pour chaque mission relevée au moins 3 fois : une double page, avec la plus aimée en ouverture et les réponses en planche. Sans effet s’il n’y en a pas.',
    bookEndpapersLegend: 'Pages de garde',
    bookEndpapers: {
      none: 'Sans',
      colour: 'Aplat',
      pattern: 'Papier dominoté',
      mosaic: 'Mosaïque de la soirée',
    },
    bookEndpapersHint:
      'Deux pages au début et deux à la fin du livre, comme la feuille collée à l’intérieur de la couverture. Le papier dominoté est généré pour votre soirée ; la mosaïque réunit les photos du livre.',
    bookGuestbookObjectLegend: 'Mise en page des mots',
    bookGuestbookObjects: {
      auto: 'Selon le style',
      postcards: 'Cartes postales',
      letters: 'Papier à lettres',
      columns: 'Colonnes',
      cards: 'Fiches',
      pencil: 'Crayon gras',
      back: 'Dos de photo',
    },
    bookPrintVersion: 'Version pour l’imprimeur',
    bookPrintVersionHint:
      'Deux fichiers en plus, avec fonds perdus, à envoyer à un imprimeur en ligne.',
    bookPrintPresetLegend: 'Préréglage d’imprimeur',
    bookPrintPresets: {
      standard: 'Standard EventSlide',
      glued: 'Reliure collée',
      layflat: 'Layflat (à plat)',
      noBleed: 'Fond perdu ajouté par l’imprimeur',
    },
    bookPrintPresetHints: {
      standard: 'Le fichier habituel : 3 mm de fond perdu, couverture en deux pages, sans dos.',
      glued:
        'Couverture en une planche avec un dos calculé d’après le nombre de pages, 3 mm de fond perdu.',
      layflat:
        'Livre qui s’ouvre à plat : couverture en une planche avec dos, doubles pages gardées d’un seul tenant.',
      noBleed: 'Pas de fond perdu : l’imprimeur l’ajoute. Couverture en deux pages.',
    },
    bookRetouch: 'Retouche automatique',
    bookRetouchHint:
      'Éclaircit un peu les photos sombres dans les PDF et accentue légèrement la version pour l’imprimeur. L’aperçu à côté du formulaire n’est pas retouché.',
    bookFormNote: 'Seules les photos publiées sont incluses.',
    bookCreate: 'Créer le livre',
    bookRebuild: 'Refaire le livre',
    bookRecreate: 'Refaire le livre',
    bookWorking: 'Livre en préparation…',
    bookWorkingDetail: (style: string, target: number | null) =>
      `Style ${style}, ${target === null ? 'toutes les photos' : `environ ${t.number(target)} photos`}. Vous pouvez quitter la page.`,
    bookDone: (photos: number, ofAlbum: number | null, pages: number, until: string | null) =>
      `Livre prêt\u00a0: ${t.count(pages, { one: `${t.number(pages)} page`, other: `${t.number(pages)} pages` })}, ${t.count(photos, { one: `${t.number(photos)} photo`, other: `${t.number(photos)} photos` })}${ofAlbum === null ? '' : ` (l’album en compte maintenant ${t.number(ofAlbum)})`}.${until === null ? '' : ` Disponible jusqu’au ${until}.`}`,
    bookDownload: 'Télécharger le livre',
    bookDownloadMeta: (size: string) => `PDF · ${size}`,
    bookDownloadPrintInterior: 'Les pages, pour l’imprimeur',
    bookDownloadPrintCover: 'La couverture, pour l’imprimeur',
    bookPrintSkippedTooManyPages: (pages: number, max: number) =>
      `Version imprimeur non produite\u00a0: le livre fait ${t.number(pages)} pages, les imprimeurs en acceptent ${t.number(max)} au plus. Choisissez une sélection plus courte et refaites le livre.`,
    bookPrintSkippedTooLarge:
      'Version imprimeur non produite : ses fichiers sont trop lourds. Choisissez une sélection plus courte et refaites le livre.',
    bookHelpLink: 'Comment le faire imprimer ?',
    bookHelpIntro: 'La version imprimeur, ce sont deux fichiers faits du même livre.',
    bookHelpStep1:
      'Choisissez un imprimeur en ligne qui accepte un PDF pour un livre carré de 21 × 21 cm, à couverture rigide.',
    bookHelpStep2:
      'Envoyez l’intérieur et la couverture. Le fichier de couverture contient deux pages (la quatrième, puis la première) ou, avec les préréglages « Reliure collée » et « Layflat (à plat) », une seule planche avec le dos.',
    bookHelpStep3:
      'Avec les préréglages « Standard EventSlide » et « Fond perdu ajouté par l’imprimeur », composez le dos avec l’outil de l’imprimeur. Dans tous les cas, commandez d’abord un exemplaire d’essai.',
    bookDelete: 'Supprimer le livre',
    bookDeleteTitle: 'Supprimer le livre ?',
    bookDeleteHint:
      'Le fichier est effacé du serveur. Vous pourrez en refaire un, dans la limite de trois par jour.',
    bookStale:
      'Le livre a été retiré parce qu’un contenu a été supprimé ou qu’une légende a changé. Recréez-le : vos choix sont gardés.',
    bookReadyTitle: (style: string) => `Livre prêt, en style ${style}`,
    bookReadyMade: (
      version: number,
      kind: 'today' | 'yesterday' | 'on',
      day: string,
      time: string,
    ) => {
      const when =
        kind === 'today'
          ? `aujourd’hui à ${time}`
          : kind === 'yesterday'
            ? `hier à ${time}`
            : `le ${day} à ${time}`
      return version > 0 ? `Version ${t.number(version)}, créée ${when}.` : `Créé ${when}.`
    },
    bookReadyContents: (pages: number, photos: number, ofAlbum: number | null) =>
      `${t.count(pages, { one: `${t.number(pages)} page`, other: `${t.number(pages)} pages` })}, ${t.count(photos, { one: `${t.number(photos)} photo`, other: `${t.number(photos)} photos` })}${ofAlbum === null ? '' : ` (l’album en compte maintenant ${t.number(ofAlbum)})`}.`,
    bookReadyUntil: (until: string) => `À télécharger avant le ${until}.`,
    bookOutdated: 'Ce PDF n’est plus à jour.',
    bookOutdatedStyle: (style: string) => `Vous êtes passé au style ${style} depuis.`,
    bookOutdatedSettings: 'Vous avez changé des réglages depuis.',
    bookOutdatedPages: 'Vous avez modifié des pages depuis.',
    bookOutdatedPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo a été publiée depuis.`,
        other: `${t.number(count)} photos ont été publiées depuis.`,
      }),
    bookOutdatedHandPages: 'Il contient les pages que vous aviez retouchées à la main.',
    bookOutdatedMessages: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} message du livre d’or est arrivé depuis.`,
        other: `${t.number(count)} messages du livre d’or sont arrivés depuis.`,
      }),
    bookValidatedStyle: (style: string) => `En style ${style}.`,
    bookFileScreen: 'Le livre à regarder',
    bookFilesOpen: 'Fichiers et impression',
    bookVersionDownload: (version: number) => `Télécharger la version ${t.number(version)}`,
    bookMore: 'Autres actions',
    bookFailed: 'Le livre n’a pas pu être fait. Réessayez dans un moment.',
    bookFailedTooLarge: 'L’album est trop volumineux pour un seul livre.',
    // Spec 08, step 2: the highlight video.
    reelTitle: 'Montage vidéo',
    reelHint: 'Un diaporama vidéo de vos favoris, du plus ancien au plus récent.',
    reelCreate: 'Créer le montage vidéo',
    reelRedo: 'Recréer le montage',
    reelQueued: 'Montage en attente de son tour…',
    reelRunning: 'Montage en cours, cela peut prendre quelques minutes…',
    reelFailed: 'Le montage a échoué.',
    reelStale: 'Vos favoris ont changé : ce montage n’est plus à jour. Recréez-le.',
    reelDownload: 'Télécharger le montage (MP4)',
    reelPlayer: 'Aperçu du montage vidéo',
    reelAsked: 'Le montage est lancé.',
    reelReady: (count: number) => `Montage prêt, ${t.number(count)} photos.`,
    shareLinkUrl: 'Adresse du lien',
    shareLinkCopy: 'Copier le lien',
    shareLinkCopied: 'Lien copié.',
    // Navigation pass, batch C: a copy that failed, and the link that is never shown again.
    shareLinkCopyFailed:
      'La copie a échoué. L’adresse est sélectionnée : copiez-la avec Ctrl+C (ou en appuyant longuement sur un téléphone).',
    shareLinkLeaveWarning:
      'Cette adresse ne sera plus jamais affichée et vous ne l’avez pas copiée. Quitter la page quand même ?',
    shareLinkRevoke: 'Désactiver le lien',
    shareLinkRevokeTitle: 'Désactiver ce lien ?',
    shareLinkRevokeHint:
      'Personne ne pourra plus ouvrir l’album avec ce lien, même avec le mot de passe. Vous pourrez en créer un nouveau.',
    shareLinkRevoked: 'Le lien a été désactivé.',

    /* ---- The host's own photograph of their venue (ADR 0010, decision 8). ---- */
    venuePhoto: 'Photo de votre lieu',
    venuePhotoHint:
      'Remplace la photo de l’ambiance derrière l’écran de vos invités et celui de la salle. Elle est réduite et débarrassée de ses métadonnées, position GPS comprise, puis voilée pour que le texte reste lisible.',
    venuePhotoPreviewAlt: 'Aperçu de la photo de votre lieu',
    venuePhotoDefault: 'Aucune photo de votre lieu : l’ambiance montre sa photo par défaut.',
    venuePhotoChoose: 'Choisir une photo',
    venuePhotoReplace: 'Remplacer la photo',
    venuePhotoRemove: 'Revenir à la photo par défaut',
    venuePhotoBusy: 'Envoi de la photo…',
    venuePhotoSaved: 'La photo de votre lieu est enregistrée.',
    venuePhotoRemoved: 'La photo par défaut est rétablie.',
    welcomeMessage: 'Message d’accueil',
    welcomeMessageHint:
      'Quelques mots affichés à vos invités quand ils rejoignent la soirée. Écrivez dans la langue de vos invités : ce texte n’est pas traduit. Il est visible par toute personne qui a le QR code : n’y mettez rien de privé.',
    welcomeMessagePlaceholder:
      'Bienvenue ! Prenez des photos, on les verra sur l’écran dans la salle.',
    welcomeMessageClear: 'Effacer le message',
    welcomeMessageCount: (count: number, max: number): string => `${count} / ${max}`,
    logo: 'Logo de l’évènement',
    logoHint:
      'PNG sur fond transparent de préférence (PNG, JPEG ou WebP). Il apparaît sur la page de vos invités, sur l’écran de la salle, sur l’invitation et au centre du QR code imprimé, jamais sur les photos.',
    logoPreviewAlt: 'Aperçu du logo de l’évènement',
    logoNone: 'Aucun logo pour le moment.',
    logoChoose: 'Choisir un logo',
    logoReplace: 'Remplacer le logo',
    logoRemove: 'Retirer le logo',
    logoBusy: 'Envoi du logo…',
    logoSaved: 'Le logo est enregistré.',
    logoRemoved: 'Le logo est retiré.',
    customAmbianceCreate: 'Créer mon ambiance (sur mesure)',
    customAmbianceEdit: 'Modifier mon ambiance',
    customAmbianceTitle: 'Votre ambiance sur mesure',
    customAmbianceCrumb: 'Sur mesure',
    customAmbianceIntro:
      'Choisissez un fond clair ou foncé, sa teinte, votre couleur d’accent et une typographie. Les aperçus montrent les vrais écrans avec vos choix, et rien n’est enregistré avant « Enregistrer ».',
    customGround: 'Fond',
    customGroundNames: { light: 'Clair', dark: 'Foncé' } satisfies Record<ThemeGround, string>,
    customGroundHue: 'Teinte du fond',
    customGroundHueHint:
      'De 0° à 359° : seule la teinte se choisit, la clarté est fixée pour que tout reste lisible.',
    customAccentHue: 'Couleur d’accent',
    customAccentHueHint:
      'Toutes les teintes sont permises, y compris celles qui rappellent le vert, le jaune ou le rouge de l’application : le texte du bouton reste lisible sur chacune, et une alerte garde toujours une icône et un mot.',
    customFaces: 'Typographie',
    customFacesHint:
      'Les polices et les angles des boutons de l’une des ambiances, chacune montrée dans sa propre police.',
    customPreview: 'Aperçu',
    customPreviewHint:
      'Illustration de ce que verront vos invités et la salle, avec des photos d’exemple.',
    customPreviewPhone: 'Écran de vos invités',
    customPreviewWall: 'Écran de la salle',
    customPreviewCaption: 'Quelle belle soirée !',
    customPreviewAuthor: 'Léa',
    customKept:
      'Votre choix est conservé tel que vous l’avez laissé : modifiez-le, puis enregistrez à nouveau.',
    customSaved: 'Votre ambiance est enregistrée.',
    customLeaveWarning: 'Votre ambiance n’est pas enregistrée. Quitter la page\u00a0?',
  },

  /** The guestbook, host side (spec 01). What guests write is never translated. */
  guestbookHost: {
    title: 'Livre d’or',
    anonymous: 'Invité sans nom',
    statusPending: 'En attente',
    statusPublished: 'À l’écran',
    statusRejected: 'Non retenu',
    statusHidden: 'Retiré de l’écran',
    statusRemoved: 'Retiré',
    removeFromBook: 'Retirer du livre d’or',
    removeFromBookOf: (author: string) => `Retirer du livre d’or le message de ${author}`,
    copyId: 'Copier l’identifiant',
    idCopied: 'Identifiant copié.',
    copyFailed: (id: string) => `Copie impossible. Identifiant\u00a0: ${id}`,
  },

  /**
   * The voice messages in the host's console and settings (spec 25): the card, the secret, the
   * action that keeps what waits, and the settings section. What a guest says is never here.
   * The interface says "gardé secret" / "kept secret", never the code's word for it. Never "IA",
   * "intelligent" or "transcription" in a sentence of this table.
   */
  guestbookVoiceHost: {
    cardLabel: (author: string, duration: string) => `Message vocal de ${author}, ${duration}`,
    duration: (duration: string) => `Durée\u00a0: ${duration}`,
    voiceBadge: 'Message vocal',
    processing: 'En traitement',
    processingCount: (count: number) =>
      t.count(count, {
        one: '1 message vocal en traitement',
        other: `${t.number(count)} messages vocaux en traitement`,
      }),
    sealedCard: 'Gardé secret jusqu’à la fin de la soirée',
    sealedCardReveal: 'Gardé secret jusqu’à la révélation de la soirée',
    sealedUntil: (time: string) => `Gardé secret jusqu’à ${time}`,
    sealedUntilOrReveal: (time: string) =>
      `Gardé secret jusqu’à ${time}, ou jusqu’à la révélation de la soirée si elle vient avant`,
    notListened: 'Vous n’avez pas écouté ce message',
    cannotHide: 'Un message vocal ne se masque pas : il n’est jamais à l’écran.',
    keepPending: (count: number) =>
      t.count(count, {
        one: 'Garder le message vocal en attente',
        other: `Garder les ${t.number(count)} messages vocaux en attente`,
      }),
    keepConfirm: 'Vous n’avez pas écouté tous ces messages vocaux. Les garder dans l’album\u00a0?',
    keepConfirmLabel: 'Les garder',
    kept: (count: number) =>
      t.count(count, {
        one: '1 message vocal gardé.',
        other: `${t.number(count)} messages vocaux gardés.`,
      }),
    settingsEnabled: 'Messages vocaux',
    settingsEnabledHint:
      'Allumer les messages vocaux en cours de soirée fait relire la notice à chaque invité avant son prochain envoi : mieux vaut les allumer avant.',
    settingsSealed: 'Garder les messages vocaux secrets jusqu’à la fin de la soirée',
    settingsSealedReveal: 'Garder les messages vocaux secrets jusqu’à la révélation',
    settingsSealedHint:
      'Vous ne pourrez pas les écouter avant. Vous pouvez quand même décider de les garder ou de les refuser.',
    settingsSealedRevealHint:
      'Comme la révélation est activée, ils s’ouvrent quand vous révélez la soirée, ou à sa fin. Vous ne pourrez pas les écouter avant.',
    settingsSealedRevealMore: 'Vous pouvez quand même décider de les garder ou de les refuser.',
    openNow: 'Ouvrir maintenant',
    openConfirmTitle: 'Ouvrir les messages vocaux ?',
    openConfirmBody: 'Vous pourrez les écouter dès maintenant. Cette action est définitive.',
    opened: 'Les messages vocaux sont ouverts.',
    insecure: 'Cette adresse n’est pas sécurisée : vos invités ne pourront pas enregistrer',
  },

  /* ---- Added by spec 31: signing up for an account by oneself. ---- */
  signup: {
    title: 'Créer un compte',
    intro: 'Une adresse, votre nom, et un lien de confirmation vous attend dans votre boîte.',
    clientName: 'Votre nom ou celui de votre association',
    clientNameHint:
      'Par exemple «\u00a0Léa et Hugo\u00a0» ou «\u00a0Association Les Pieds Agiles\u00a0». 80 caractères au plus.',
    clientNameMissing: 'Indiquez votre nom ou celui de votre association.',
    note: 'Pour quelle occasion\u00a0?',
    noteHint:
      'Quelques mots sur votre évènement. 300 caractères au plus. N’indiquez rien de sensible (santé, religion…)\u00a0: ce texte sert seulement à ouvrir votre compte.',
    eventDate: 'Date de l’évènement',
    eventDateOutOfRange: 'Indiquez une date comprise entre hier et dans deux ans.',
    submit: 'Créer mon compte',
    notice:
      'Votre adresse sert seulement à vous écrire pour ce compte. La demande est effacée au plus tard 60\u00a0jours après l’envoi.',
    unavailable: 'L’inscription n’est pas ouverte sur ce serveur.',
    haveAccount: 'Vous avez déjà un compte\u00a0?',
    loginPrompt: 'Pas encore de compte\u00a0?',
    loginLink: 'Créer un compte',
    sentTitle: 'Regardez votre boîte',
    sent: 'Un lien pour confirmer votre adresse vous attend (valable 24\u00a0h). Rien reçu\u00a0? Vérifiez les indésirables.',
    busyTitle: 'Beaucoup de demandes aujourd’hui',
    busy: 'Beaucoup de demandes aujourd’hui, revenez demain.',
    confirmTitle: 'Confirmer votre adresse',
    confirmIntro: (email: string) =>
      `Vous vous inscrivez avec ${email}. Appuyez sur le bouton pour confirmer cette adresse.`,
    confirmSubmit: 'Confirmer mon adresse',
    confirmPasswordIntro: (email: string) =>
      `Vous vous inscrivez avec ${email}. Choisissez votre nom et un mot de passe\u00a0: en validant, votre adresse est confirmée et votre compte s’ouvre tout de suite.`,
    confirmPasswordSubmit: 'Confirmer et ouvrir mon compte',
    confirmByMail: 'Je préfère recevoir un lien par e-mail',
    heldBeforeConfirm:
      'Je valide les comptes à la main pour l’instant\u00a0: après votre confirmation, je vous écris dès que votre espace est ouvert.',
    welcomeToast: 'Votre compte est ouvert. Bienvenue\u00a0!',
    signInTitle: 'Votre compte est ouvert',
    signInDone:
      'Votre compte est ouvert\u00a0: connectez-vous avec le mot de passe que vous venez de choisir.',
    reviewTitle: 'Adresse confirmée',
    reviewDone:
      'Merci, votre adresse est confirmée. Je valide chaque compte à la main, en général dans la journée. Vous recevrez un mail avec le lien pour choisir votre mot de passe.',
    mailTitle: 'Votre espace est ouvert',
    mailDone:
      'Votre espace est ouvert\u00a0: un e-mail avec le lien pour y accéder arrive dans votre boîte. Rien reçu\u00a0? Vérifiez les indésirables.',
    pendingTitle: 'Adresse confirmée',
    pendingDone:
      'Votre adresse est confirmée. J’ouvre votre compte dès que possible\u00a0; vous recevrez alors un e-mail avec le lien pour choisir votre mot de passe. Si vous en aviez saisi un, il n’a pas été conservé.',
    spentTitle: 'Ce lien a déjà servi',
    spent:
      'Ce lien a déjà servi. Si votre compte est ouvert, connectez-vous\u00a0; sinon, vous recevrez un e-mail dès qu’il est prêt.',
    invalidTitle: 'Ce lien n’est pas valable',
    invalid:
      'Il est peut-être incomplet\u00a0: ouvrez-le de nouveau depuis l’e-mail. Sinon, recommencez l’inscription pour en recevoir un nouveau.',
    expiredTitle: 'Ce lien a expiré',
    expired:
      'Un lien de confirmation vaut 24 h. Recommencez l’inscription pour en recevoir un nouveau.',
    restart: 'Recommencer l’inscription',
  },
  auth: {
    title: 'Connexion',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    submit: 'Se connecter',
    // The sign-in form refuses an empty box itself, before asking the server.
    credentialsMissing: 'Renseignez votre adresse e-mail et votre mot de passe.',
    logout: 'Se déconnecter',
    changePassword: 'Changer de mot de passe',
    currentPassword: 'Mot de passe actuel',
    newPassword: 'Nouveau mot de passe',
    newPasswordHint: (min: number) =>
      `Au moins ${min} caractères. Une phrase est plus sûre qu’un mot.`,
    confirmPassword: 'Confirmer le nouveau mot de passe',

    /* ---- Added by features/auth. ---- */
    changePasswordIntro: 'Choisissez un mot de passe que vous n’utilisez pas ailleurs.',
    passwordSaved: 'Mot de passe enregistré.',
    // The refusal of a prompt that asks for the password and nothing else (change it, confirm
    // oneself, set up the second factor): the address is already known there, so naming it
    // would make a wrong password read as a wrong account.
    passwordIncorrect: 'Mot de passe incorrect.',
    deleteAccount: 'Supprimer mon compte',
    deleteAccountIntro:
      'Votre adresse, votre mot de passe et vos accès sont effacés. Vos évènements, s’il vous en reste, doivent d’abord être supprimés ou confiés à quelqu’un d’autre. Il restera, au plus quelques jours, les sessions déjà ouvertes, et dans le journal d’audit des lignes anonymes : un identifiant qui ne renvoie plus à personne, sans votre nom ni votre adresse. Cette action est définitive.',
    deleteAccountConfirm: 'Entrez votre mot de passe pour confirmer.',
    deleteAccountSubmit: 'Supprimer définitivement mon compte',
    deleteAccountDone: 'Votre compte est supprimé.',
    deleteAccountCode: 'Code de votre application d’authentification',
    deleteAccountCodeHint:
      'À remplir seulement si vous avez activé un second facteur ; sinon, laissez vide.',
    deleteAccountHoldsEvents:
      'Vous possédez encore au moins un évènement. Supprimez-le ou confiez-le à quelqu’un d’autre, puis réessayez. Besoin d’aide ? Contactez l’opérateur du site.',
    deleteAccountHoldsMedia:
      'Vous avez déposé des photos ou des vidéos dans un évènement : votre compte ne peut pas être supprimé en libre-service. Contactez l’opérateur du site.',
    deleteAccountHoldsReviews:
      'Vous avez modéré des photos : votre compte ne peut pas être supprimé en libre-service. Contactez l’opérateur du site.',
    deleteAccountLastOwner:
      'Vous êtes le seul propriétaire de votre espace, qui compte encore des membres ou des évènements. Ajoutez un autre propriétaire, ou contactez l’opérateur du site.',

    /* ---- Added by G2-13: the second factor. ---- */
    secondFactorTitle: 'Vérification en deux étapes',
    secondFactorIntro:
      'Saisissez le code à six chiffres affiché par votre application d’authentification.',
    secondFactorCode: 'Code à six chiffres',
    secondFactorSubmit: 'Vérifier',
    secondFactorRecoveryToggle: 'Utiliser un code de secours',
    secondFactorAppToggle: 'Utiliser le code de l’application',
    secondFactorRecoveryIntro:
      'Saisissez l’un des codes de secours remis lors de l’activation. Chacun ne sert qu’une fois.',
    recoveryCode: 'Code de secours',
    secondFactorRestart: 'Recommencer avec le mot de passe',
    securityTitle: 'Sécurité du compte',
    /** The account menu's entry and the page's title: the page also holds the e-mail switches (spec 32). */
    securityMenu: 'Sécurité et e-mails',
    mailPreferences: {
      title: 'E-mails',
      legend: 'Me prévenir par e-mail de',
      intro:
        'Les e-mails que ce serveur vous écrit au sujet de vos évènements. Ils ne portent que des chiffres et vos propres mots, jamais le nom, le régime ou le mot d’un invité.',
      rsvpLabel: 'Réponses des invités',
      rsvpHint:
        'Le rappel avant la date limite, le résumé une fois les réponses closes et l’avis « complet » quand toutes les places sont prises. Le résumé quotidien se coche évènement par évènement, sur la page des réponses.',
      eventLabel: 'Vie de vos évènements',
      eventHint:
        'Une archive, un livre photo ou un film prêt, la fin d’un évènement avec ses chiffres, le mur qui va se fermer dans la journée, une invitation acceptée.',
      always:
        'Quoi que vous cochiez ici, vous recevez toujours les e-mails de sécurité de votre compte (mot de passe, vérification en deux étapes, compte désactivé ou supprimé) et l’avertissement avant l’effacement des réponses.',
      saving: 'Enregistrement…',
      failed: 'Le choix n’a pas pu être enregistré. Réessayez dans un instant.',
      loadFailed: 'Les choix d’e-mails n’ont pas pu être lus.',
      retry: 'Réessayer',
    },
    securityNothingToSet: 'Votre compte n’a rien à régler sur cette page.',
    securityUnavailable:
      'Ce serveur n’a pas de clé de chiffrement pour la vérification en deux étapes. Demandez à son administrateur de la configurer.',
    setupIntro:
      'Une application d’authentification (Aegis, 1Password, Google Authenticator…) génère un code à six chiffres qui s’ajoute à votre mot de passe.',
    setupStart: 'Activer la vérification',
    setupScan:
      'Scannez ce QR code avec votre application. Sans caméra, saisissez la clé à la main.',
    setupQrLabel: 'QR code de configuration',
    setupKeyLabel: 'Clé de configuration',
    setupConfirm: 'Confirmer',
    recoveryCodesTitle: 'Codes de secours',
    recoveryCodesIntro:
      'Si vous perdez votre téléphone, chacun de ces dix codes vous ouvre la porte une fois. Notez-les maintenant : ils ne seront plus affichés.',
    recoveryCodesCopy: 'Copier les codes',
    recoveryCodesCopied: 'Codes copiés.',
    recoveryCodesCopyFailed:
      'Copie impossible ici : sélectionnez les codes et copiez-les vous-même.',
    recoveryCodesSaved: 'J’ai noté mes codes',
    securityEnabled: 'La vérification en deux étapes est active sur ce compte.',
    securityManageIntro:
      'Pour renouveler vos codes de secours ou désactiver la vérification, confirmez d’abord votre identité.',
    stepUpSubmit: 'Confirmer mon identité',
    stepUpDone: 'Identité confirmée pour cinq minutes.',
    recoveryCodesRegenerate: 'Générer de nouveaux codes de secours',
    secondFactorDisable: 'Désactiver la vérification',
    secondFactorDisabled: 'Vérification en deux étapes désactivée.',

    /* ---- Added by G2-10: the invitation page, the reset by e-mail and the account menu. ---- */
    invitationTitle: 'Invitation',
    invitationToCohost: (name: string) =>
      `Vous êtes invité(e) comme co-organisateur de «\u00a0${name}\u00a0».`,
    invitationToModerate: (name: string) =>
      `Vous avez reçu une invitation à modérer l’évènement «\u00a0${name}\u00a0».`,
    invitationToOwn: (name: string) =>
      `Vous avez reçu une invitation à créer et gérer les évènements de «\u00a0${name}\u00a0».`,
    invitationToJoin: (name: string) =>
      `Vous avez reçu une invitation à rejoindre l’équipe de «\u00a0${name}\u00a0».`,
    invitationExpires: (when: string) => `Valable jusqu’au ${when}.`,
    invitationChoose:
      'Choisissez votre nom et un mot de passe : votre compte est créé en validant ce formulaire.',
    invitationName: 'Votre nom',
    invitationNameHint: 'Il s’affiche dans la liste des personnes qui ont accès.',
    invitationConfirmPassword: 'Confirmer le mot de passe',
    invitationSubmit: 'Créer mon compte et accepter',
    invitationAccepted: 'Invitation acceptée.',
    invitationHaveAccount: 'Vous avez déjà un compte ?',
    invitationSignedInAs: (email: string) => `Vous êtes connecté avec ${email}.`,
    invitationAcceptAs: 'Accepter avec ce compte',
    invitationUseAnother: 'Utiliser un autre compte',
    /* ---- Added by G2-20: the terms of use an invitation's acceptance agrees to. ---- */
    invitationAcceptTerms: (version: string) =>
      `J’accepte les conditions d’utilisation (version ${version}), dont les clauses de sous-traitance.`,
    invitationReadTerms: 'Lire les conditions d’utilisation',
    /** The title of every dead link, invitation or reset: one sentence, whatever killed it. */
    deadLinkTitle: 'Ce lien n’est pas valable',
    forgotLink: 'Mot de passe oublié ?',
    forgotTitle: 'Mot de passe oublié',
    forgotIntro:
      'Saisissez l’adresse e-mail de votre compte. Si un compte l’utilise, vous recevrez un lien pour choisir un nouveau mot de passe.',
    forgotSubmit: 'Envoyer le lien',
    forgotSentTitle: 'Consultez votre messagerie',
    forgotSent:
      'Si un compte utilise cette adresse, un message avec un lien vient d’être envoyé. Le lien est valable une heure et ne sert qu’une fois.',
    forgotUnavailable:
      'Ce serveur ne peut pas envoyer d’e-mail : le mot de passe ne peut pas y être réinitialisé de cette façon. Demandez à la personne qui l’administre.',
    backToLogin: 'Retour à la connexion',
    resetTitle: 'Nouveau mot de passe',
    resetIntro:
      'Choisissez un mot de passe que vous n’utilisez pas ailleurs. Vous serez déconnecté de tous vos appareils.',
    resetSubmit: 'Changer le mot de passe',
    resetDoneTitle: 'Mot de passe changé',
    resetDone:
      'Toutes vos sessions ont été fermées. Connectez-vous avec votre nouveau mot de passe.',
    resetAskAgain: 'Demander un nouveau lien',
    accountMenu: 'Compte',
    accountSignedInAs: (email: string) => `Connecté en tant que ${email}`,
    logoutEverywhere: 'Se déconnecter partout',
    logoutEverywhereTitle: 'Se déconnecter partout ?',
    logoutEverywhereHint:
      'Votre session sera fermée sur tous vos appareils, celui-ci compris, et il faudra vous reconnecter. Utile si vous avez perdu un appareil ou utilisé un ordinateur partagé.',

    /* ---- Navigation pass, batch D: accounts and sign-in. ---- */
    alreadySignedIn: 'Vous êtes déjà connecté. Redirection…',
    forgotNoMail:
      'Mot de passe oublié ? Ce serveur n’envoie pas d’e-mail : demandez à la personne qui l’administre de le réinitialiser.',
    changePasswordForced:
      'Votre mot de passe a été choisi pour vous : remplacez-le avant d’aller plus loin. Vous reviendrez ensuite là où vous alliez.',
    menuMustChange:
      'Changez d’abord votre mot de passe : le reste de votre espace est fermé jusque-là.',
    securityBack: 'Retour',
    secondFactorEnabled: 'Vérification en deux étapes activée.',
    recoveryCodesLeaveTitle: 'Quitter sans avoir noté vos codes ?',
    recoveryCodesLeaveHint:
      'Ces codes ne s’affichent qu’une fois : en quittant cette page, vous ne pourrez plus les relire. Pour en obtenir de nouveaux, il faudra confirmer de nouveau votre identité.',
    recoveryCodesLeaveStay: 'Rester et noter mes codes',
    recoveryCodesLeaveGo: 'Quitter quand même',
    deadInvitationSignIn: 'Si vous l’avez déjà acceptée, votre compte existe : connectez-vous.',
    deadInvitationSignedIn:
      'Vous êtes déjà connecté : si vous l’aviez acceptée avec ce compte, vos évènements s’y trouvent.',
  },

  /**
   * The host’s words for a code whose sentence in `errors` speaks to a guest. `ConsoleWording`
   * lays them over `errors` for the signed-in console; a guest’s screens never read them.
   */
  consoleErrors: {
    'event.notFound': 'Vous n’avez pas accès à cet évènement, ou il n’existe plus.',
  },

  /**
   * Server error codes to French. The key is the `error.code` the API returns.
   *
   * Each message says what the reader can do next. `unknown` is the fallback and is
   * deliberately vague about internals — a stack trace or a SQL fragment never reaches
   * a guest's phone.
   */
  errors: {
    /* ---- Added by spec 43: the hosts' feedback. ---- */
    'feedback.alreadyGiven': 'Vous avez déjà donné votre avis. Merci !',
    'feedback.notPublishable': 'Son auteur n’a pas accepté la publication.',
    'feedback.notAsked': 'Cette soirée n’attend pas d’avis de votre part.',
    'feedback.notFound': 'Cet avis n’existe plus.',
    'feedback.withdrawn': 'Cet avis a été retiré par son auteur.',
    'feedback.notWithdrawn': 'Seul un avis retiré peut être effacé.',
    'feedback.ratingInvalid': 'Choisissez de un à cinq cœurs.',
    'feedback.textInvalid': 'Ce texte contient un caractère qui n’est pas accepté.',
    'feedback.textTooLong': 'Ce texte est trop long.',
    'feedback.textRequired': 'Pour publier votre avis, écrivez-nous quelques mots.',
    'feedback.publishInvalid': 'Ce choix de publication n’est pas accepté.',
    'feedback.localeInvalid': 'Cette langue n’est pas prise en charge.',
    'feedback.signatureInvalid': 'Ce prénom contient un caractère qui n’est pas accepté.',
    'feedback.signatureTooLong': 'Ce prénom est trop long.',
    'feedback.occasionInvalid': 'Cette occasion n’est pas dans la liste.',
    /* ---- Added by features/site: codes the operator’s console can receive. ---- */
    'clientName.empty': 'Donnez un nom au client.',
    'clientName.tooLong': 'Ce nom est trop long.',
    'clientName.invalid': 'Ce nom contient un caractère qui n’est pas accepté.',
    'clientCeilings.maxEventsInvalid': 'Ce nombre d’évènements n’est pas accepté.',
    'clientCeilings.maxEventsPerPeriodInvalid':
      'Ce nombre d’évènements par période n’est pas accepté.',
    'clientCeilings.maxTotalBytesInvalid': 'Ce stockage total n’est pas accepté.',
    'clientCeilings.maxEventQuotaBytesInvalid': 'Ce quota d’évènement n’est pas accepté.',
    'clientCeilings.maxRetentionDaysInvalid':
      'Cette durée de conservation n’est pas acceptée : de 1 à 3 650 jours.',
    'clientCeilings.maxLiveDaysInvalid':
      'Cette durée d’évènement en cours n’est pas acceptée : de 1 à 365 jours.',
    'clientCeilings.periodStartedAtInvalid': 'Ce début de période n’est pas accepté.',
    'clientCeilings.clipsAllowedInvalid': 'Ce réglage des vidéos n’est pas accepté.',
    'clientCeilings.channelsAllowedInvalid': 'Ce réglage des messageries n’est pas accepté.',
    'clientCeilings.booksAllowedInvalid': 'Ce réglage des livres photo n’est pas accepté.',
    'clientCeilings.liveAllowedInvalid': 'Ce réglage d’ouverture n’est pas accepté.',
    'siteLookup.queryInvalid':
      'Saisissez un identifiant, un code, une adresse ou un nom d’évènement (300 caractères au plus).',
    'takedown.hostReasonInvalid': 'Le motif pour l’hôte doit tenir en 500 caractères au plus.',
    'hostAnnouncement.subjectInvalid':
      'L’objet doit tenir sur une ligne de 150 caractères au plus.',
    'hostAnnouncement.textInvalid': 'Le message doit faire de 1 à 5000 caractères.',
    'hostAnnouncement.linkInvalid':
      'Le lien doit être une adresse en https:// de 500 caractères au plus, sans espace.',
    'hostAnnouncement.mailerRequired':
      'Cette instance n’envoie pas de courrier : aucune annonce ne peut partir.',
    'hostAnnouncement.noRecipients': 'Aucun propriétaire actif à qui écrire.',
    'hostAnnouncement.duplicate':
      'Cette annonce vient d’être enregistrée\u00a0: les mêmes mots sont en cours d’envoi ou sont partis il y a moins de dix minutes.',
    'audit.reasonInvalid':
      'Le motif doit tenir sur une ligne de 200 caractères au plus, sans adresse e-mail.',
    'reset.mailerRequired':
      'Cette instance n’envoie pas de courrier : aucun lien de réinitialisation ne peut être émis.',
    'reset.mailNotSent': 'Le serveur de messagerie a refusé le message. Aucun lien n’a été émis.',
    'reset.approverUnavailable':
      'Ce compte n’appartient à aucun client, ou à plusieurs : aucun propriétaire ne peut approuver la demande.',
    'reset.requestNotFound': 'Cette demande n’existe pas, ou n’a pas encore été approuvée.',
    'reset.tooManyForAddress':
      'Cette adresse a déjà reçu plusieurs réinitialisations. Réessayez dans une heure.',
    'account.disabled': 'Ce compte est désactivé.',
    'account.operatorProtected': 'Le compte d’un opérateur ne peut être ni désactivé ni supprimé.',
    'account.holdsEvents': 'Ce compte possède un évènement : transférez-le ou purgez-le d’abord.',
    'account.holdsMedia':
      'Ce compte a déposé des photos ou des vidéos, dont les fichiers resteraient sur le disque.',
    'account.holdsReviews': 'Ce compte a modéré des photos, dont les lignes portent son nom.',
    'account.lastClientOwner':
      'Ce compte est le seul propriétaire d’un client qui a encore des membres ou des évènements : ajoutez un propriétaire, ou mettez fin à l’engagement du client.',
    'client.graceInvalid': 'Ce délai n’est pas accepté. Indiquez un nombre entier de jours.',
    'client.offboarding':
      'La fin d’engagement de ce client est en cours : sa suspension ne se lève pas.',
    'client.purgeHeld':
      'Un évènement de ce client a sa purge gelée pour garder une preuve. Levez le gel avant de supprimer le client.',
    'client.eraseIncomplete':
      'La suppression n’a pas pu aller jusqu’au bout. Ce qui est supprimé l’est, aucun e-mail n’est parti et le client reste suspendu : réessayez, ou la purge automatique terminera.',
    unknown: 'Une erreur est survenue. Réessayez dans un instant.',
    network: 'Connexion interrompue. Vérifiez votre réseau puis réessayez.',
    'request.invalid': 'Les informations envoyées ne sont pas valides.',

    'auth.invalidCredentials': 'Adresse e-mail ou mot de passe incorrect.',
    'auth.required': 'Connectez-vous pour continuer.',
    'auth.forbidden': 'Vous n’avez pas les droits pour cette action.',
    'auth.passwordChangeRequired': 'Choisissez un nouveau mot de passe avant de continuer.',
    'auth.invalidToken': 'Ce lien n’est plus valable. Demandez-en un nouveau.',
    'auth.invalidSecondFactor':
      'Ce code n’est pas valable. Attendez le suivant dans votre application, ou utilisez un code de secours.',
    'auth.secondFactorExpired': 'Cette connexion a expiré. Recommencez avec votre mot de passe.',
    'auth.tooManySecondFactorAttempts': 'Trop de codes erronés. Réessayez dans un quart d’heure.',
    'auth.secondFactorRequired': 'Ce compte doit d’abord passer la vérification en deux étapes.',
    'auth.stepUpRequired': 'Confirmez votre identité pour continuer.',
    'signup.notPending': 'Cette demande a déjà été traitée.',
    'signup.notFound': 'Cette demande n’existe plus.',
    'auth.secondFactorAlreadyEnrolled':
      'La vérification en deux étapes est déjà active sur ce compte.',
    'auth.noEnrolmentInProgress': 'Aucune activation n’est en cours. Recommencez.',
    'auth.secondFactorUnavailable':
      'Ce serveur ne peut pas vérifier le code de l’application pour le moment. Utilisez un code de secours.',
    'auth.totpCodeInvalid': 'Saisissez les six chiffres affichés par l’application.',
    'auth.secondFactorNotEnrolled':
      'La vérification en deux étapes n’est pas active sur ce compte.',
    'feature.unavailable': 'Cette fonction n’est pas disponible sur ce serveur.',

    // The rehearsal (spec 38).
    'preparation.keyInvalid': 'Cette étape de la préparation n’existe pas.',
    'preparation.testNotAllowed':
      'Le test n’est possible que pour un évènement en préparation ou ouvert.',
    'preparation.testTokenInvalid':
      'Ce lien de test a expiré. Recommencez depuis la page de votre évènement.',
    'preparation.testAlreadySent':
      'Une photo de test a déjà été envoyée. Recommencez depuis la page de votre évènement pour en envoyer une autre.',
    'preparation.testSingleFile': 'Le test prend une seule photo à la fois.',

    'event.notFound': 'Ce code ne correspond à aucune soirée ouverte.',
    'event.guestsFull':
      'Cette soirée a atteint son nombre maximal d’invités. Prévenez l’organisateur.',
    'event.notAcceptingUploads': 'Cette soirée n’accepte plus de photos.',
    'event.quotaExceeded': 'La soirée a atteint sa capacité. Prévenez l’organisateur.',
    'event.slugUnavailable': 'Cette adresse est déjà utilisée.',
    'event.customSlugNotAllowed': 'Cette instance ne permet pas de choisir sa propre adresse.',
    'event.creationRateLimited': 'Vous avez créé trop d’évènements récemment. Réessayez plus tard.',
    'event.quotaAboveCeiling': 'Ce quota dépasse la limite que ce serveur autorise.',
    'event.duplicateFailed':
      'La copie n’a pas pu être terminée. Rien n’a été créé, vous pouvez réessayer.',
    'event.creationNotAllowed': 'Votre compte ne peut pas créer d’évènement sur ce serveur.',
    'client.notFound': 'Ce compte client est introuvable.',
    'client.suspended':
      'Le compte dont dépend cet évènement est suspendu : cette action n’est pas possible.',
    'client.ownerRequired': 'Seul un propriétaire du compte peut consulter cette page.',
    'client.ceilingReached': 'Votre compte a atteint le nombre d’évènements autorisé.',
    'client.storageFull': 'La soirée a atteint sa capacité. Prévenez l’organisateur.',
    'client.liveNotAllowed': 'Votre compte ne peut pas ouvrir d’évènement pour le moment.',
    'client.liveWindowOver':
      'La durée d’ouverture de cet évènement est écoulée : il ne peut plus être rouvert.',
    'client.retentionAboveCeiling':
      'Cette durée de conservation dépasse celle que votre compte autorise.',
    'client.clipsNotAllowed': 'Les vidéos ne sont pas disponibles pour cette soirée.',
    'event.immutable': 'Cet évènement est archivé et ne peut plus être modifié.',
    'event.illegalTransition': 'Ce changement d’état n’est pas possible.',

    'guest.revoked': 'Votre accès a été retiré par l’organisateur.',
    'guestToken.expired': 'Votre accès a expiré. Scannez à nouveau le QR code.',
    'guestToken.malformed': 'Votre accès n’est plus valide. Scannez à nouveau le QR code.',
    'guestToken.badSignature': 'Votre accès n’est plus valide. Scannez à nouveau le QR code.',

    'photo.notFound': 'Cette photo n’existe plus.',
    'photo.illegalTransition': 'Cette action n’est pas possible sur cette photo.',
    'moderation.statusChanged':
      'Cette photo a été modifiée entre-temps : elle n’est pas remise à l’écran.',
    'highlight.notPublished': 'Seule une photo publiée peut être mise en favori.',
    'highlight.empty': 'Aucun favori pour l’instant.',
    'book.alreadyRunning': 'Un livre est déjà en préparation.',
    'book.empty': 'Aucune photo publiée pour l’instant : il n’y a pas de livre à faire.',
    'book.draftExists':
      'Un brouillon existe déjà : revenez au livre automatique pour en refaire un.',
    'book.draftConflict': 'Le brouillon a changé entre-temps : rechargez-le avant de continuer.',
    'book.proofBlocking': 'Il reste des points rouges à corriger avant de valider le livre.',
    'book.editInvalid': 'Cette modification n’est pas possible sur ce livre.',
    'book.dailyLimitReached':
      'Vous avez atteint la limite de livres pour aujourd’hui. Réessayez demain.',
    'book.unavailable': 'Les livres photo sont indisponibles pour le moment.',
    'book.notAllowed': 'Votre espace n’inclut pas les livres photo.',
    'book.notFound': 'Ce livre n’est plus disponible. Refaites-le.',
    'book.titleEmpty': 'Donnez un titre au livre.',
    'book.titleTooLong': 'Ce titre est trop long.',
    'book.subtitleTooLong': 'Ce sous-titre est trop long.',
    'export.alreadyRunning': 'Une archive est déjà en préparation.',
    'export.notClosed': 'L’archive se prépare une fois l’évènement terminé.',
    'export.noRoom':
      'Le serveur n’a pas assez de place pour préparer l’archive. Téléchargez l’album directement, ou prévenez l’exploitant.',
    'export.tooLarge':
      'L’archive dépasserait la taille que le serveur accepte de préparer. Téléchargez l’album directement.',
    'export.dailyLimitReached':
      'La limite d’archives préparées par jour est atteinte pour cet évènement. Réessayez demain, ou téléchargez l’album directement.',
    'export.unavailable':
      'La préparation d’archives est désactivée sur ce serveur. Téléchargez l’album directement.',
    'export.notFound': 'Cette archive n’est plus disponible. Préparez-la de nouveau.',
    'reel.notEnoughPhotos': 'Il faut au moins trois favoris publiés pour faire un montage.',
    'reel.tooManyPhotos': 'Trop de favoris pour un montage : retirez-en quelques-uns.',
    'reel.alreadyRunning': 'Un montage est déjà en cours.',
    'reel.queueFull': 'Beaucoup de montages sont en attente. Réessayez dans quelques minutes.',
    'reel.notAllowed': 'Le montage vidéo n’est pas inclus dans votre offre.',
    'reel.transcoderUnavailable': 'Le montage vidéo n’est pas disponible sur ce serveur.',
    'reel.notReady': 'Le montage n’est pas prêt.',
    'reel.eventUnavailable': 'Cet évènement n’est plus disponible.',
    'reel.renderFailed': 'Le montage n’a pas pu être fait. Réessayez.',
    'reel.storageFailed': 'Le montage n’a pas pu être enregistré. Réessayez.',
    'reel.timedOut': 'Le montage a pris trop de temps. Réessayez.',
    'reel.cancelled': 'Le montage a été interrompu. Réessayez.',

    'image.unsupportedFormat':
      'Ce fichier n’est pas une photo. Formats acceptés : JPEG, PNG, HEIC, WebP.',
    'image.corrupt': 'Cette photo semble abîmée. Essayez-en une autre.',
    'image.animated': 'Les images animées ne sont pas acceptées.',
    'image.renderFailed': 'Cette photo n’a pas pu être traitée. Essayez-en une autre.',
    'image.renderUnavailable':
      'Cette photo n’a pas pu être traitée pour l’instant : le serveur est momentanément indisponible. Réessayez dans un instant.',
    'upload.tooLarge': 'Cette photo dépasse la taille maximale.',
    'upload.tooManyFiles': 'Trop de photos en une fois. Envoyez-les en plusieurs lots.',

    'caption.tooLong': 'Légende trop longue.',
    'caption.empty': 'La légende est vide.',

    'password.tooShort': 'Mot de passe trop court.',
    'password.tooLong': 'Mot de passe trop long.',
    'password.tooCommon': 'Ce mot de passe est trop courant.',
    'password.sameAsEmail': 'Le mot de passe ne peut pas être votre adresse e-mail.',
    'password.sameAsName': 'Le mot de passe ne peut pas être votre nom.',
    'password.tooRepetitive': 'Ce mot de passe est trop répétitif.',
    'password.unchanged': 'Choisissez un mot de passe différent de l’actuel.',
    'password.mismatch': 'Les deux mots de passe ne correspondent pas.',

    /* ---- Added by features/admin: codes the host-facing forms can receive. ---- */
    'eventName.empty': 'Donnez un nom à votre évènement.',
    'eventName.tooShort': 'Ce nom est trop court.',
    'eventName.tooLong': 'Ce nom est trop long.',
    'eventName.malformed': 'Le nom doit contenir au moins une lettre ou un chiffre.',
    'slug.tooShort': 'L’adresse doit comporter au moins deux caractères.',
    'slug.tooLong': 'Cette adresse est trop longue.',
    'slug.malformed':
      'L’adresse n’accepte que des lettres sans accent, des chiffres et des tirets.',
    'slug.reserved': 'Cette adresse est réservée. Choisissez-en une autre.',
    'logo.tooLarge': 'Ce logo est trop lourd, même réduit. Essayez-en un autre.',
    'logo.notFound': 'Ce logo n’existe plus.',
    'logo.saveFailed': 'Le logo n’a pas pu être enregistré. Réessayez.',
    'eventSettings.welcomeInvalid': 'Ce message n’est pas valide.',
    'eventSettings.welcomeTooLong': 'Ce message est trop long.',
    'eventSettings.welcomeTooManyLines': 'Ce message compte trop de lignes.',
    'eventSettings.saveFailed': 'Les réglages n’ont pas pu être enregistrés. Réessayez.',
    'eventSettings.revealInPast': 'L’heure de la révélation doit être dans le futur.',
    'eventSettings.revealDone':
      'La soirée est déjà révélée : l’heure ne peut plus être déplacée ni effacée.',
    'eventSettings.revealInstantInvalid': 'Cette heure de révélation n’est pas valide.',
    'eventSettings.graceSecondsInvalid': 'Ce délai de suppression n’est pas accepté.',
    'eventSettings.retentionDaysInvalid': 'Ce délai de conservation n’est pas accepté.',
    'eventSettings.maxPhotosPerGuestInvalid': 'Ce nombre de photos par invité n’est pas accepté.',
    // The picker offers only the five the build carries, so a host meets this through the
    // API or a tab left open across a deploy that removed one.
    'wallMixed.wallTooShort':
      'La durée sur le mur doit être comprise entre 30 secondes et 60 minutes.',
    'wallMixed.wallTooLong':
      'La durée sur le mur doit être comprise entre 30 secondes et 60 minutes.',
    'wallMixed.slideshowTooShort':
      'La durée du diaporama doit être comprise entre 15 secondes et 30 minutes.',
    'wallMixed.slideshowTooLong':
      'La durée du diaporama doit être comprise entre 15 secondes et 30 minutes.',
    'eventSettings.wallLanguageInvalid':
      'Cette langue n’est pas disponible. Choisissez-en une dans la liste.',
    'email.malformed': 'Cette adresse e-mail n’est pas valide.',
    'user.notFound': 'Aucun compte ne correspond à cette adresse e-mail.',
    'membership.alreadyExists': 'Cette personne modère déjà cet évènement.',
    'invitation.tooManyForAddress':
      'Cette adresse a déjà reçu plusieurs invitations. Réessayez dans une heure.',
    'invitation.notFound':
      'Cette invitation n’est plus valable. Demandez-en une nouvelle à la personne qui vous l’a envoyée.',
    'invitation.signInRequired':
      'Un compte utilise déjà l’adresse de cette invitation. Connectez-vous avec ce compte : vous reviendrez ici pour accepter.',
    'terms.notAccepted': 'Pour continuer, cochez la case qui accepte les conditions d’utilisation.',
    'invitation.wrongAccount':
      'Cette invitation est destinée à une autre adresse e-mail que celle de ce compte.',
    'invitation.credentialsRequired':
      'Connectez-vous avec le compte invité, ou choisissez un nom et un mot de passe.',
    'accountName.empty': 'Indiquez votre nom.',
    'accountName.tooLong': 'Ce nom est trop long.',

    'displayName.tooLong': 'Prénom trop long.',
    // Not "six caractères": JOIN_CODE_LENGTH is configurable (6 à 10), so the one thing
    // true on every deployment is that this code does not have the right length.
    'joinCode.wrongLength': 'Ce code n’a pas le bon nombre de caractères.',
    'joinCode.malformed': 'Ce code contient un caractère inattendu.',

    'reaction.rateLimited': 'Doucement — attendez un instant avant de réagir à nouveau.',
    'rate.limited': 'Trop de tentatives. Patientez un instant.',

    /* ---- Codes docs/API.md documents that had no copy of their own yet. Each one
            reached a guest as the generic `unknown` sentence, which told them nothing
            about a refusal the host had deliberately configured. ---- */
    'event.captionsNotAllowed': 'Les légendes ne sont pas activées pour cette soirée.',
    'event.reactionsDisabled': 'Les réactions ne sont pas activées pour cette soirée.',
    'event.guestSelfDeleteDisabled':
      'L’organisateur ne permet pas aux invités de supprimer leurs photos.',
    'photo.captionEditForbidden': 'Cette légende ne peut plus être modifiée.',
    'photo.deleteForbidden': 'Vous ne pouvez plus supprimer cette photo vous-même.',
    'reaction.alreadyExists': 'Vous avez déjà réagi ainsi à cette photo.',
    'reaction.notPublished': 'Cette photo n’est pas encore à l’écran.',
    'reaction.notFound': 'Cette réaction n’existe plus.',
    'reaction.ownPhoto': 'Vous ne pouvez pas réagir à votre propre photo.',
    'upload.noFiles': 'Aucune photo n’a été reçue. Sélectionnez-en une puis réessayez.',
    'upload.unexpectedField': 'Cet envoi n’a pas pu être lu. Réessayez.',
    // The page's CSRF cookie is gone or stale — a tab left open all evening, or a
    // reverse proxy that dropped it. Reloading re-issues it, so that is the advice.
    'request.csrfMissing': 'Cette page a expiré. Rechargez-la puis réessayez.',
    'request.csrfMismatch': 'Cette page a expiré. Rechargez-la puis réessayez.',

    /* ---- Codes the use cases answer with that docs/API.md names only in passing or
            does not list. `event.photoLimitReached` is the important one: it is the
            per-guest cap, the only refusal a host deliberately configures, and without
            its own sentence it reaches the guest as the generic one. ---- */
    'event.photoLimitReached': 'Vous avez atteint le nombre de photos autorisé.',
    'photo.pixelBudgetExceeded': 'Cette photo est trop grande. Réduisez-la puis réessayez.',
    'upload.rejected': 'Cet envoi n’a pas pu être lu. Réessayez.',
    'event.notModeratable': 'Cet évènement est archivé : les décisions ne s’appliquent plus.',
    'membership.lastOwner': 'Un évènement doit garder au moins un organisateur.',
    'membership.notFound': 'Cette personne ne modère pas cet évènement.',
    'membership.notChangeable': 'Le rôle de cette personne ne peut pas être modifié ici.',
    'guest.notFound': 'Cet invité n’apparaît plus dans la liste. Actualisez la page.',

    /* ---- Added by the scheduled open and close (docs/ROADMAP.md §3.4). These live
            here and not in the `admin` block above because `messageForCode` resolves a
            server error code against `fr.errors` and nothing else. ---- */
    'event.scheduleOutOfOrder': 'La fin doit venir après l’ouverture.',
    /**
     * The likeliest mistake with this form: it is 21:30, the host picks 02:00 for the
     * closing and leaves the date on today. The sentence names the fix rather than the
     * rule, because the date field is what they have to change.
     */
    'event.scheduleInPast':
      'Cette heure est déjà passée. Vérifiez la date : pour la fin de soirée, choisissez le lendemain.',
    'event.scheduleInvalid': 'Ces dates ne sont pas lisibles. Choisissez-les à nouveau.',

    /* ---- Per-event theming (roadmap 2.2). The picker offers only choices the server
            accepts, so a host meets these through the API or a build one deploy ahead —
            and each still says which way to move rather than only that it refused. ---- */
    'eventTheme.accentHueInvalid':
      'Cette couleur n’est pas reconnue. Choisissez-en une dans la liste.',
    'eventTheme.accentUnreadable':
      'Cette couleur ne serait pas lisible à l’écran de la salle. Choisissez-en une dans la liste.',
    'eventTheme.accentTooCloseToStatus':
      'Cette couleur ressemble trop aux couleurs d’état de l’application. Choisissez une autre teinte.',

    /* ---- Added by the short video clips (docs/ROADMAP.md 1.4). They live here and not
            in a feature block because `messageForCode` resolves a server error code
            against `fr.errors` and nothing else.

            Two of them carry most of the weight. `clip.queueFull` must not read like
            `event.quotaExceeded` — the gallery is not full, the machine is busy for a
            minute — and `clip.transcoderUnavailable` must not read like
            `clip.unsupportedFormat`: the file is fine, this server cannot process it,
            and a guest told otherwise spends the evening trying other files. ---- */
    'event.clipsNotAllowed': 'Les vidéos ne sont pas activées pour cette soirée.',
    'clip.queueFull': 'Beaucoup de vidéos sont en cours de traitement. Réessayez dans une minute.',
    'clip.transcoderUnavailable':
      'Ce serveur ne peut pas traiter les vidéos. Prévenez l’organisateur.',
    'clip.unsupportedFormat': 'Ce fichier n’est pas une vidéo. Formats acceptés : MP4, MOV, WebM.',
    'clip.corrupt': 'Cette vidéo semble abîmée. Essayez-en une autre.',
    'clip.noVideoStream': 'Ce fichier ne contient pas d’image. Essayez-en un autre.',
    'clip.durationUnknown': 'La durée de cette vidéo est illisible. Essayez-en une autre.',
    'clip.tooShort': 'Cette vidéo est trop courte.',
    'clip.tooLong': 'Cette vidéo est trop longue. Filmez une séquence plus courte.',
    'clip.trimInvalid': 'Cet extrait n’est pas valable. Choisissez-en un autre.',
    'clip.trimOutOfRange': 'L’extrait choisi dépasse la fin de la vidéo. Choisissez-en un autre.',
    'clip.transcodeFailed': 'Cette vidéo n’a pas pu être traitée. Essayez-en une autre.',
    'clip.transcodeTimedOut': 'Cette vidéo est trop lourde à traiter. Essayez-en une autre.',
    'clip.storageFailed': 'Cette vidéo n’a pas pu être enregistrée. Réessayez.',
    'clip.sourceMissing': 'Cette vidéo n’est plus disponible. Envoyez-la à nouveau.',
    'clip.stageFailed': 'Cette vidéo n’a pas pu être reçue. Réessayez.',
    'clip.abandoned': 'Le traitement de cette vidéo a été interrompu. Envoyez-la à nouveau.',
    'clip.sourceByteSizeInvalid': 'Ce fichier est vide. Choisissez-en un autre.',
    'clip.transcodeCancelled':
      'Le traitement de cette vidéo a été interrompu. Elle sera reprise automatiquement.',
    'clip.probeUnreadable': 'Cette vidéo n’a pas pu être analysée. Réessayez.',
    'clip.pixelBudgetExceeded':
      'Cette vidéo est trop grande. Filmez dans une définition plus basse.',
    'clipJob.notFound': 'Cette vidéo n’existe plus.',
    'clipJob.illegalTransition': 'Cette action n’est pas possible sur cette vidéo.',
    // A player corrects itself from the `Content-Range` on the 416 and never shows this;
    // it is here because every code the API can answer with has a sentence of its own,
    // and a code with no copy renders as the generic one if anything ever does show it.
    'photo.rangeNotSatisfiable': 'Cette partie du fichier n’existe pas.',

    /* ---- Added by photo missions (ROADMAP 2.1). ---- */
    'mission.notFound': 'Cette mission n’existe plus. Rechargez la page.',
    'mission.duplicate': 'Cette mission existe déjà.',
    'mission.limitReached': 'Vous avez atteint le nombre de missions autorisé.',
    'mission.promptEmpty': 'Écrivez la consigne de la mission.',
    'mission.promptTooLong': 'Cette consigne est trop longue pour l’écran.',
    'mission.promptInvalid': 'Cette consigne n’est pas valide.',
    'challenge.alreadyRunning': 'Un défi est déjà en cours. Arrêtez-le avant d’en lancer un autre.',
    'challenge.limit': 'Cet évènement a atteint le nombre de défis autorisé.',
    'challenge.eventNotOpen': 'Un défi ne peut se lancer que pendant que l’évènement est ouvert.',
    'challenge.durationInvalid': 'Cette durée n’est pas valide.',
    'announcement.textInvalid': 'Écrivez le texte de l’annonce (80 caractères au plus).',
    'announcement.atInvalid': 'Cette heure est déjà passée. Utilisez « Lancer maintenant ».',
    'announcement.kindInvalid': 'Ce type d’annonce n’est pas valide.',
    'announcement.durationInvalid': 'Cette durée n’est pas valide pour ce type d’annonce.',
    'announcement.countdownInvalid': 'Ce compte à rebours n’est pas valide pour ce type d’annonce.',
    'announcement.notFound': 'Cette annonce n’existe plus. Rechargez la page.',
    'announcement.overlap': 'Une autre annonce est prévue à ce moment-là.',
    'announcement.showing': 'Une annonce est déjà à l’écran.',
    'announcement.locked': 'Cette annonce est à l’écran : retirez-la pour la corriger.',
    'announcement.limit': 'Vous avez atteint 50 annonces. Supprimez-en.',
    'announcement.eventNotOpen': 'L’évènement n’est pas ouvert : l’annonce ne sera pas montrée.',
    'wallRemote.eventNotOpen': 'La télécommande sert pendant l’évènement.',
    'wallRemote.notOnWall':
      'Cette photo n’est pas visible sur le mur, on ne peut pas la mettre en avant.',
    'wallRemote.durationInvalid': 'Cette durée n’est pas valide.',
    'wallRemote.momentDisabled': 'Le moment spécial est désactivé : réglez-le dans Apparence.',
    'wallRemote.noMoment': 'Cette ambiance n’a pas de moment à lancer.',
    'announcement.notShowing': 'Cette annonce n’est plus à l’écran.',
    /* ---- Added by the shared gallery (ROADMAP 4.1). ---- */
    'gallery.notAvailable': 'Ce lien n’est plus disponible.',
    'gallery.passwordRequired': 'Cet album est protégé par un mot de passe.',
    'gallery.wrongPassword': 'Mot de passe incorrect.',
    'gallery.tooManyAttempts': 'Trop de tentatives. Réessayez dans un quart d’heure.',
    'gallery.cursorInvalid': 'La liste des photos a changé. Rechargez la page.',
    'shareLink.lifetimeInvalid': 'Choisissez une durée entre 1 et 90 jours.',
    'shareLink.mailing':
      'Les e-mails du lien précédent sont encore en cours d’envoi. Réessayez dans un instant.',

    /* ---- Added by the upload concurrency cap and the free-disk-space guard
            (G3-06 / P4-10). `upload.busy` clears in seconds — the client may retry at
            once — and must not read like `event.quotaExceeded`: the gallery is not
            full, the box is briefly busy. `storage.boxFull` is not the guest's fault
            and names no fix a guest could apply, unlike every other upload refusal
            above. ---- */
    'upload.busy': 'Beaucoup d’envois sont en cours. Réessayez dans un instant.',
    'upload.timedOut': 'L’envoi a pris trop de temps. Réessayez.',
    'storage.boxFull':
      'Il n’y a plus assez de place pour enregistrer ce fichier. Prévenez l’organisateur.',
    /* ---- The host's venue photograph (ADR 0010, decision 8). ---- */
    'venuePhoto.tooLarge': 'Cette photo est trop lourde, même réduite. Essayez-en une autre.',
    'venuePhoto.notFound': 'Cette photo n’existe plus.',
    'venuePhoto.saveFailed': 'La photo n’a pas pu être enregistrée. Réessayez.',
    /* ---- Added by spec 29: the host's invitation form. ---- */
    'guestInvite.titleTooLong': 'Ce titre est trop long\u00a0: 80 caractères au plus.',
    'guestInvite.titleInvalid': 'Ce titre n’est pas valide.',
    'guestInvite.venueTooLong': 'Ce nom de lieu est trop long\u00a0: 80 caractères au plus.',
    'guestInvite.venueInvalid': 'Ce nom de lieu n’est pas valide.',
    'guestInvite.addressTooLong': 'Cette adresse est trop longue\u00a0: 160 caractères au plus.',
    'guestInvite.addressTooManyLines': 'L’adresse tient sur deux lignes au plus.',
    'guestInvite.addressInvalid': 'Cette adresse n’est pas valide.',
    'guestInvite.messageTooLong': 'Votre mot est trop long\u00a0: 500 caractères au plus.',
    'guestInvite.messageTooManyLines': 'Votre mot tient sur huit lignes au plus.',
    'guestInvite.messageInvalid': 'Ce mot n’est pas valide.',
    'guestInvite.startsAtInvalid': 'Cette date de début n’est pas valide.',
    'guestInvite.endsAtInvalid': 'Cette date de fin n’est pas valide.',
    'guestInvite.endBeforeStart': 'La fin doit être après le début.',
    'guestInvite.tooLong': 'La fin doit tomber dans les 7 jours qui suivent le début.',
    'guestInvite.endNeedsStart': 'Ajoutez un début avant la fin.',
    'guestInvite.badTimeZone': 'Ce fuseau horaire n’est pas reconnu.',
    'guestInvite.timeZoneRequired': 'Choisissez le fuseau horaire de la fête.',
    'guestInvite.languageInvalid': 'Cette langue n’est pas proposée.',
    'guestInvite.needsDate': 'Ajoutez la date de la soirée avant d’activer l’invitation.',
    'guestInvite.dateBelongsToEvent':
      'La date se change maintenant avec le bouton « Enregistrer la date ». Rechargez la page.',
    'event.endNeedsTime': 'Une heure de fin demande une heure de début.',
    'guestInvite.eventArchived':
      'L’évènement est archivé\u00a0: l’invitation ne peut plus changer.',
    'guestInvite.eventClosed': 'L’évènement est terminé : la fête ne peut plus être annulée.',
    'rsvp.notFound': 'Cette réponse n’existe plus.',
    'rsvp.closed': 'Les réponses sont closes.',
    'rsvp.off': 'L’organisateur ne demande pas de réponse pour l’instant.',
    'rsvp.tooMany': 'Cette invitation a atteint son nombre maximal de réponses.',
    'rsvp.emailInvalid': 'Cette adresse e-mail n’est pas valide.',
    'rsvp.emailOff': 'Cette invitation n’envoie pas d’e-mails pour l’instant.',
    'rsvp.emailTooManyChanges':
      'Vous avez changé d’adresse trop souvent aujourd’hui. Réessayez demain.',
    'rsvp.inviteRequired': 'Enregistrez d’abord l’invitation.',
    'rsvp.nameEmpty': 'Indiquez votre prénom et nom.',
    'rsvp.nameInvalid': 'Ce nom n’est pas valide.',
    'rsvp.nameTooLong': 'Ce nom est trop long\u00a0: 60 caractères au plus.',
    'rsvp.answerInvalid': 'Choisissez une réponse.',
    'rsvp.maybeNotOffered': '«\u00a0Peut-être\u00a0» n’est pas proposé pour cette fête.',
    'rsvp.adultsRequired': 'Il faut au moins un adulte.',
    'rsvp.partyTooBig': 'Vous êtes trop nombreux pour ce formulaire.',
    'rsvp.countInvalid': 'Ce nombre de personnes n’est pas valide.',
    'rsvp.dietInvalid': 'Ce texte n’est pas valide.',
    'rsvp.dietTooLong': 'Ce texte est trop long\u00a0: 120 caractères au plus.',
    'rsvp.messageInvalid': 'Ce mot n’est pas valide.',
    'rsvp.messageTooLong': 'Ce mot est trop long\u00a0: 280 caractères au plus.',
    'rsvp.messageTooManyLines': 'Ce mot tient sur quatre lignes au plus.',
    'rsvp.enabledInvalid': 'Ce réglage n’est pas valide.',
    'rsvp.deadlineInvalid': 'Cette date limite n’est pas valide.',
    'rsvp.deadlineNeedsDate': 'Ajoutez d’abord la date de la soirée.',
    'rsvp.deadlineAfterStart': 'La date limite ne peut pas dépasser le jour de la fête.',
    'rsvp.formInvalid': 'Ce réglage du formulaire n’est pas valide.',
    'rsvp.partyMaxInvalid': 'Le nombre de personnes va de 1 à 10.',
    'rsvp.companionsInvalid': 'Ces prénoms ne sont pas valides.',
    'rsvp.companionTooLong': 'Un prénom est trop long\u00a0: 40 caractères au plus.',
    'rsvp.companionsTooMany': 'Il y a trop de prénoms pour le nombre de personnes.',
    'rsvp.mealsInvalid': 'Ces menus ne sont pas valides\u00a0: de 2 à 6 menus, tous différents.',
    'rsvp.mealsTooMany': 'Il y a plus de menus que de personnes.',
    'rsvp.mealNotOffered':
      'Les menus ont changé\u00a0: la page vient d’être mise à jour. Choisissez à nouveau.',
    'rsvp.answersInvalid': 'Ces réponses ne sont pas valides.',
    'rsvp.answerTooLong': 'Une réponse est trop longue\u00a0: 120 caractères au plus.',
    'rsvp.answerNotAnOption':
      'Les choix ont changé\u00a0: la page vient d’être mise à jour. Choisissez à nouveau.',
    'eventMenu.invalid': 'Ce menu n’est pas valide\u00a0: 7 moments au plus.',
    'eventMenu.courseLabelInvalid': 'Le nom d’un moment fait 30 caractères au plus.',
    'eventMenu.dishInvalid': 'Un plat fait 80 caractères au plus.',
    'eventMenu.tooManyDishes': 'Il y a trop de plats\u00a0: 6 par moment et 16 au plus.',
    'guestInvite.practicalInfoInvalid':
      'Ces infos pratiques ne sont pas valides\u00a0: six blocs au plus, un seul de chaque genre.',
    'guestInvite.practicalTextInvalid':
      'Le texte d’un bloc fait de 1 à 300 caractères, sur quatre lignes au plus.',
    'guestInvite.practicalTitleInvalid': 'Donnez un titre au bloc, 40 caractères au plus.',
    'guestInvite.practicalUrlInvalid':
      'Ce lien n’est pas valide\u00a0: il doit commencer par https:// et désigner un site.',
    'guestInvite.addressAfterReplyInvalid': 'Ce réglage n’est pas valide.',
    'guestInvite.addressForReplies': 'L’adresse est montrée à ceux qui viennent.',
    'rsvp.momentScheduleInvalid':
      'Ce programme n’est pas valide\u00a0: une heure comme 16\u00a0h\u00a030, un lieu de 80 caractères au plus.',
    'rsvp.questionsInvalid':
      'Ces questions ne sont pas valides\u00a0: trois au plus, et de 2 à 6 choix pour une question à choix.',
    'rsvp.momentsInvalid':
      'Ces moments ne sont pas valides\u00a0: quatre au plus, tous différents.',
    'rsvp.momentsRequired': 'Choisissez au moins un moment.',
    'household.momentsInvalid': 'Ces moments ne sont pas valides pour ce foyer.',
    'rsvp.capacityInvalid': 'Le nombre de places va de 1 à 2000.',
    'rsvp.full':
      'Il ne reste pas assez de places pour ce nombre\u00a0: réduisez-le ou prévenez l’organisateur.',
    'household.nameEmpty': 'Indiquez un nom de foyer.',
    'household.nameInvalid': 'Ce nom de foyer n’est pas valide.',
    'household.nameTooLong': 'Ce nom est trop long\u00a0: 80 caractères au plus.',
    'household.placesInvalid': 'Le nombre de places va de 1 à 10.',
    'household.placesExceeded':
      'Cette réponse compte plus de personnes que le foyer n’a de places.',
    'household.tooMany': 'La liste est pleine\u00a0: 500 foyers au plus.',
    'household.notFound': 'Ce foyer n’existe plus.',
    'household.alreadyAnswered': 'Une autre réponse est déjà associée à ce foyer.',
    'household.importTooLong': 'La liste est trop longue\u00a0: 300 lignes au plus.',
    'household.importInvalid': 'Cette liste n’est pas valide.',
    'household.tokenInvalid': 'Ce lien de foyer n’est pas valide.',
    'guestInvite.notFound': 'Cette invitation n’existe pas encore. Enregistrez-la d’abord.',
  },

  /**
   * Design-system primitives and the app shell.
   *
   * Separate from the feature sections because a primitive's copy — the label on a
   * dialog's close button, the name of the toast region — would otherwise be reworded
   * once per feature folder that renders it.
   */
  ui: {
    dialogClose: 'Fermer la fenêtre',
    tourStep: (step: number, total: number) => `Étape ${step} sur ${total}`,
    tourNext: 'Suivant',
    tourPrevious: 'Précédent',
    tourSkip: 'Passer',
    tourFinish: 'Terminer',
    tourLater: 'Plus tard',
    tourStart: 'Faire le tour',
    dismissNotification: 'Masquer cette notification',
    /**
     * The narrow space before the sign is French and not universal: English writes
     * "80%". `Intl` owns that difference, so no table has to remember it.
     */
    percent: (value: number) => t.percent(value),
    optional: 'Facultatif',
  },

  shell: {
    skipToContent: 'Aller au contenu principal',
    sessionChecking: 'Vérification de votre session…',
    sessionFailed: 'Impossible de vérifier votre session. Vérifiez votre réseau puis réessayez.',
    crashTitle: 'Cet écran s’est arrêté',
    crashHint: 'Rien n’est perdu : vos photos sont sur le serveur. Réessayez pour reprendre.',
    notFoundTitle: 'Page introuvable',
    notFoundHint: 'Cette adresse n’existe pas. Vérifiez le lien ou revenez à l’accueil.',
    notFoundHome: 'Revenir à l’accueil',
    /* Navigation pass, batch B: the way home from a 404 or a crash, and the expired-session banner. */
    hostHome: 'Aller à vos évènements',
    sessionExpired: 'Votre session a expiré.',
    sessionExpiredAction: 'Reconnectez-vous',
    /** Under the banner, where sign-in opens beside the page instead of in its place. */
    sessionExpiredKeeps:
      'La connexion s’ouvre dans un nouvel onglet\u00a0: revenez ensuite ici, ce que vous avez saisi est resté.',
    crashAutoRetry: 'Nouvelle tentative automatique dans un instant…',
  },

  /* ======================================================================== */
  /* ==== Added by features/moderation: the phone console (ROADMAP 3.1). ==== */
  /* ==== Its own block, at the end of the file and after a section no    ==== */
  /* ==== feature adds to, so a branch appending inside `moderation` or   ==== */
  /* ==== `wall` above merges without meeting this one. Everything the    ==== */
  /* ==== phone console can reuse — the verbs, the states, the counts —   ==== */
  /* ==== it takes from `moderation`; only what is new to the gesture is  ==== */
  /* ==== here.                                                          ==== */
  /* ======================================================================== */
  mobileModeration: {
    /**
     * Deliberately not `moderation.title`.
     *
     * The two consoles are two addresses, and a heading that read the same on both
     * would let a mistyped route resolve to the wrong screen unnoticed — which is the
     * exact failure `router.test.tsx` names one case per admin address to catch.
     */
    title: 'Modération sur téléphone',
    // Navigation pass, batch C: the way to the other console.
    openConsole: 'Version complète, pour ordinateur',
    intro: 'Glissez la photo vers la droite pour publier, vers la gauche pour refuser.',
    /** The second half of the gesture: the host has gone far enough to decide. */
    releaseToPublish: 'Relâchez pour publier',
    releaseToReject: 'Relâchez pour refuser',
    /**
     * The photo that has just arrived in the host's hand, for the live region.
     *
     * The card is replaced silently when a decision lands, so without this a host using
     * a screen reader is told what they published and nothing about what they are now
     * deciding. Two sentences rather than a colon, because this is read aloud.
     */
    nowDeciding: (photo: string) => `Photo à modérer. ${photo}`,
    /**
     * Named more fully than `moderation.undo`, which is the label on the toast the
     * decision itself raises. Both are on screen at once here, and two buttons reading
     * "Annuler" is two buttons a screen reader cannot tell apart.
     */
    undoLast: 'Annuler la dernière décision',
    /**
     * Why the undo is greyed out, said once rather than per decision.
     *
     * A refusal cannot be taken back: nothing puts a photo back to "en attente", and
     * the only verb that would reverse it is `publish` — which would throw a photo the
     * host has just turned down onto the projector with no approval behind it. So the
     * console says what it can do instead of offering something it cannot.
     */
    undoUnavailable: 'Seule une publication peut être annulée.',

    /* ---- Moderation traps pass (MOD-2). Keep additions inside this block. ---- */
    onScreenTitle: 'Dernières photos à l’écran',
    onScreenHint: 'Touchez « Retirer » sous une photo pour la retirer de l’écran.',
    onScreenEmpty: 'Rien à l’écran pour l’instant.',
  },
  /* ======================================================================== */
  /* ==== Added by the shared gallery (ROADMAP 4.1): the guest who opens  ==== */
  /* ==== the link the host sent. A guest surface, in the reader's own    ==== */
  /* ==== language; the event's name and every caption are content.      ==== */
  /* ======================================================================== */
  gallery: {
    title: 'Album partagé',
    opening: 'Ouverture de l’album…',
    /**
     * One sentence for every way a link can stop working, and deliberately no more: the
     * server answers an expired, a revoked and a mistyped link identically, so the screen
     * cannot tell them apart either — and should not, since the reader may be somebody the
     * link was forwarded to. The host's console is where the reason is shown.
     */
    unavailableTitle: 'Ce lien n’est plus disponible',
    unavailableHint:
      'Il a peut-être expiré ou été désactivé. Demandez un nouveau lien à la personne qui vous l’a envoyé.',
    lockedTitle: 'Album protégé',
    lockedHint: 'Saisissez le mot de passe qui vous a été communiqué avec le lien.',
    passwordLabel: 'Mot de passe',
    unlock: 'Ouvrir l’album',
    photoCount: (count: number) =>
      t.count(count, { one: `${t.number(count)} photo`, other: `${t.number(count)} photos` }),
    availableUntil: (date: string) => `Disponible jusqu’au ${date}`,
    /** Said because it is true and because it is the first thing a careful guest wonders. */
    privacyNote:
      'Les photos se téléchargent en pleine résolution, sans leurs données de localisation.',
    downloadAll: 'Tout télécharger (.zip)',
    downloadBusy: (seconds: number | null) =>
      seconds === null
        ? 'Trop de téléchargements de l’album sont déjà en cours. Réessayez dans un instant.'
        : `Trop de téléchargements de l’album sont déjà en cours. ${t.count(seconds, {
            one: `Réessayez dans ${t.number(seconds)} seconde.`,
            other: `Réessayez dans ${t.number(seconds)} secondes.`,
          })}`,
    downloadNotReady: (seconds: number | null) =>
      seconds === null
        ? 'Le serveur est très sollicité pour l’instant. Réessayez dans un instant.'
        : `Le serveur est très sollicité pour l’instant. ${t.count(seconds, {
            one: `Réessayez dans ${t.number(seconds)} seconde.`,
            other: `Réessayez dans ${t.number(seconds)} secondes.`,
          })}`,
    downloadFailed: 'Le téléchargement n’a pas pu démarrer. Rechargez la page, puis réessayez.',
    download: 'Télécharger l’original',
    downloadClip: 'Télécharger la vidéo',
    /** The accessible name of a tile: sixty tiles must not share one. */
    openPhoto: (position: number) => `Agrandir la photo ${t.number(position)}`,
    /** The fallback `alt` of a photograph with no caption. */
    photoAlt: (position: number) => `Photo ${t.number(position)} de l’album`,
    clipBadge: 'Vidéo',
    empty: 'Aucune photo n’a encore été publiée dans cet album.',
    loadMore: 'Afficher plus de photos',
    previousPhoto: 'Photo précédente',
    nextPhoto: 'Photo suivante',
    viewerTitle: (position: number, total: number) =>
      `Photo ${t.number(position)} sur ${t.number(total)}`,
  },
  /* ======================================================================== */
  /* ==== Added by the AGPL source offer (G1-04 / P1-05): the footer on   ==== */
  /* ==== the guest and host screens, and the /about page. Its own block, ==== */
  /* ==== at the end of the file, so a branch appending to a section      ==== */
  /* ==== above merges without meeting it. A reader's own language on     ==== */
  /* ==== both: the wall carries no footer, so none of this is projected. ==== */
  /* ======================================================================== */
  about: {
    /**
     * The link every guest and host screen carries, and **the licence obligation** — AGPL
     * section 13 entitles a user of a network service to the source of what they are using.
     * It names the licence beside the words "code source" so a reader who knows what that
     * means recognises it at a glance. There is no setting that hides it.
     */
    sourceCode: 'Code source (AGPL-3.0)',
    /** Said to a screen reader, once, because the link opens a new tab and so loses the page. */
    opensInNewTab: 'ouvre un nouvel onglet',
    /** The footer's other link: the page below. */
    aboutLink: 'À propos',
    /* Navigation pass, batch A: a way back from the page. */
    back: 'Retour',
    home: 'Accueil',

    title: 'À propos d’EventSlide',
    intro:
      'EventSlide est un logiciel libre : vous pouvez en lire, en modifier et en redistribuer le code source selon les termes de sa licence.',
    versionLabel: 'Version',
    licenseLabel: 'Licence',
    sourceLabel: 'Code source',
    /** Under the link, because the version above it is the version the link points at. */
    sourceNote: 'Ce lien mène au code source de la version indiquée ci-dessus.',
    /**
     * The licence notices of the libraries the application is built from (roadmap G1-07):
     * the licences of React and the others ask that their text travel with the code, and
     * this is the page that carries it. The link opens a plain-text file the build writes.
     */
    noticesLabel: 'Licences tierces',
    noticesLink: 'Notices des bibliothèques incluses',
    noticesNote: 'Le texte des licences des bibliothèques libres que l’application contient.',

    /**
     * The support link (roadmap G4-02), shown only where the operator set `DONATION_URL`: in
     * the host footer, on `/about`, and in the card a host meets once their event is closed.
     * Never on the wall and never on a guest screen. The verb is "soutenir", not "payer" or
     * "acheter": a donation is not a price, and nothing below says otherwise.
     */
    supportLink: 'Soutenir le projet',
    /** The card's and the /about section's heading. */
    supportTitle: 'Le projet vit de dons',
    supportIntro: 'EventSlide est un logiciel libre, gratuit et sans publicité.',
    /**
     * **The promise, in the product.** A donation changes nothing for the donor: no tier, no
     * badge, no priority, no longer retention. Said wherever the link is offered, so nobody
     * gives expecting a favour and nobody withholds expecting to be penalised.
     */
    supportNoCounterpart: 'Un don ne débloque rien : le service est le même pour tout le monde.',
    /** `BUDGET_URL`: the public ledger the donations are accounted in. */
    budgetLink: 'Voir le budget public',
    /** The close control on the card; the choice is remembered for that event on this device. */
    supportDismiss: 'Masquer ce message',

    /**
     * The operator's own pages and the way to report a piece of content (roadmap G2-17 /
     * P3-18), each shown only where the operator configured an address — a self-hosted box
     * shows none of them. The footer carries the legal three on every screen, the help link on
     * the host's screens and the report link on the guests', and `/about` lists them all but
     * the report link, which the footer already has.
     */
    termsLink: 'Conditions d’utilisation',
    privacyLink: 'Politique de confidentialité',
    legalNoticeLink: 'Mentions légales',
    /** `SUPPORT_URL`: help for the host, not the donation link above. */
    helpLink: 'Aide',
    /** `REPORT_URL`: where anyone can report a content they think is illegal (DSA art. 16). */
    reportLink: 'Signaler un contenu',
    /** The /about section naming whoever runs this instance, drawn only once it has a name. */
    operatorTitle: 'Qui exploite cette instance',
    operatorNameLabel: 'Opérateur',
    operatorContactLabel: 'Contact',
    /**
     * The line of the guest's privacy notice that names the operator. Its answer is the
     * operator's own name, which is content and is never translated.
     */
    operatorHostedBy: 'Hébergé par',
  },
  /**
   * The client's own space (roadmap §10.9; G2-16 / P3-17): the banner over a ceiling, the screen
   * of a suspended account, and the page where an owner reads their limits, what waits for
   * their approval and what the operator did on their account. Only on a box with `SITE_ADMIN=on`.
   *
   * **No name of a person or of a client is interpolated into a phrase here**: the client's name
   * is content and is printed beside the sentence, never inside it.
   */
  clientSpace: {
    bannerLabel: 'Limites de votre compte',
    warningTitle: 'Vous approchez d’une limite de votre compte',
    reachedTitle: 'Une limite de votre compte est atteinte',
    eventsMeter: (used: number, max: number) => `Évènements\u00a0: ${used} sur ${max}`,
    eventsPerPeriodMeter: (used: number, max: number) =>
      `Évènements créés sur la période\u00a0: ${used} sur ${max}`,
    storageMeter: (used: string, max: string) => `Stockage\u00a0: ${used} sur ${max}`,
    liveNotAllowed: 'L’ouverture de nouveaux évènements est suspendue sur votre compte.',
    contactHint: 'Pour lever une limite, contactez votre opérateur.',
    contactAction: 'Contacter l’opérateur',
    suspendedTitle: 'Votre compte est suspendu',
    suspendedBody:
      'Tant que la suspension dure, vous ne pouvez ni créer, ni ouvrir, ni modifier un évènement, les photos ne sont plus consultables et le public ne voit plus vos murs. Si une fin de service est annoncée, la page de chaque soirée permet de télécharger son album.',
    spaceLink: 'Espace client',
    spaceTitle: 'Espace client',
    limitsTitle: 'Limites et usage',
    noLimits: 'Votre opérateur n’a fixé aucune limite à votre compte.',
    // Navigation pass, batch C: an account that belongs to no client.
    noClient: 'Votre compte n’est rattaché à aucun client.',
    noClientHint:
      'Il n’y a donc ni limite ni usage à consulter ici. Vos évènements, eux, sont sur la page « Vos évènements ».',
    roleOwner: 'Propriétaire',
    roleMember: 'Membre',
    pendingTitle: 'En attente de votre accord',
    pendingHint:
      'Votre opérateur a invité ces personnes dans votre compte. Elles n’y entrent qu’avec l’accord d’un propriétaire.',
    pendingEmpty: 'Rien n’attend votre accord.',
    pendingValidUntil: (date: string) => `Valable jusqu’au ${date}`,
    approve: 'Approuver',
    approved: 'Invitation approuvée.',
    auditTitle: 'Journal des actions',
    auditHint:
      'Tout ce que votre opérateur, le système ou votre équipe a fait sur votre compte, du plus récent au plus ancien.',
    auditEmpty: 'Aucune action enregistrée pour le moment.',
    auditMore: 'Voir les actions plus anciennes',
    actorOperator: 'Opérateur',
    actorMember: 'Votre équipe',
    actorSystem: 'Système',
    actorIntegration: 'Intégration',
    actionCeilingsChanged: 'Vos limites ont été modifiées.',
    actionPeriodReset: 'Votre période a été renouvelée.',
    actionInvitationIssued: 'Une invitation a été émise.',
    actionInvitationIssuedPending: 'Une invitation a été émise ; elle attend votre accord.',
    actionInvitationApproved: 'Une invitation a été approuvée.',
    actionResetRequested: 'Une réinitialisation de mot de passe a été demandée pour un membre.',
    actionResetApproved: 'Une réinitialisation de mot de passe a été approuvée.',
    actionResetMailed: 'Un lien de réinitialisation a été envoyé au membre.',
    actionResetShown: 'Un lien de réinitialisation a été remis à l’opérateur.',
    actionTermsAccepted: 'Une personne a accepté les conditions d’utilisation.',
    actions: {
      'client.created': 'Votre espace a été ouvert.',
      'client.renamed': 'Votre espace a été renommé.',
      'client.suspended': 'Votre espace a été suspendu.',
      'client.resumed': 'La suspension de votre espace a été levée.',
      'client.offboarded': 'La fin de l’engagement a été lancée\u00a0: les albums seront purgés.',
      'client.finalized': 'L’espace a été supprimé à la fin de l’engagement.',
      'client.erased': 'L’espace a été supprimé par l’opérateur.',
      'account.disabled': 'Le compte d’un membre a été désactivé.',
      'account.enabled': 'Le compte d’un membre a été réactivé.',
      'account.deleted': 'Le compte d’un membre a été supprimé.',
      'event.memberRoleChanged': 'Le rôle d’un membre d’un évènement a été changé.',
      'event.memberRemoved': 'Un membre a quitté un évènement ou en a été retiré.',
      'event.revealed': 'Les photos d’une soirée ont été révélées.',
      'event.voiceOpened': 'L’écoute des messages vocaux d’un évènement a été ouverte.',
      'event.voicesKept': 'Des messages vocaux en attente ont été gardés.',
      'event.shareLinkRevoked': 'Le lien de l’album d’un évènement a été retiré.',
      'event.albumMailed': 'L’envoi du lien de l’album aux invités a été demandé.',
      'event.guestInviteSaved': 'L’invitation d’un évènement a été enregistrée.',
      'event.guestInviteEnabled': 'Le lien d’invitation d’un évènement a été activé.',
      'event.guestInviteDisabled': 'Le lien d’invitation d’un évènement a été désactivé.',
      'event.guestInviteRotated': 'Le lien d’invitation d’un évènement a été remplacé.',
      'event.guestMailsSwitched': 'Le réglage des e-mails aux invités a été changé.',
      'event.guestInviteCancelled': 'Une fête a été annulée.',
      'event.guestInviteRestored': 'Une fête annulée a été rétablie.',
      'event.menuSaved': 'Le menu d’un évènement a été enregistré.',
      'event.dateSaved': 'La date d’un évènement a été enregistrée.',
      'event.rsvpFormSaved': 'Les réglages des réponses d’un évènement ont été enregistrés.',
      'event.rsvpsClosed': 'Les réponses à une invitation ont été closes.',
      'event.rsvpsReopened': 'Les réponses à une invitation ont été rouvertes.',
      'event.rsvpHostAdded': 'Une réponse a été saisie à la main.',
      'event.rsvpHostEdited': 'Une réponse a été modifiée à la main.',
      'event.rsvpHostDeleted': 'Une réponse a été supprimée.',
      'event.rsvpsExported': 'La liste des réponses a été téléchargée.',
      'event.householdsImported': 'Une liste de foyers a été importée.',
      'event.householdDeleted': 'Un foyer a été supprimé.',
      'event.householdTokenRotated': 'Le lien d’un foyer a été remplacé.',
    },
    actionOther: 'Une action a été enregistrée.',
    liveWindowEnd: (date: string) => `L’évènement se termine le ${date}.`,
  },

  /* ---- Spec 31: the operator’s page of signup requests (`/admin/site/signups`). ---- */
  /* ---- Spec 32, A8: the operator’s page of announcements to the hosts (`/admin/site/announcements`). ---- */
  siteAnnouncements: {
    nav: 'Annonces',
    title: 'Annonces aux hôtes',
    hint: 'Un changement de conditions, de sous-traitant, l’arrêt du service\u00a0: écrivez-le ici et il part à chaque propriétaire d’un espace, une fois par adresse. Vous écrivez dans la langue de votre choix\u00a0: rien n’est traduit.',
    subject: 'Objet',
    subjectHint: 'Une ligne, 150 caractères au plus.',
    text: 'Message',
    textHint: '5000 caractères au plus. Les retours à la ligne sont gardés.',
    link: 'Lien (facultatif)',
    linkHint: 'Une adresse en https://, le seul lien du message.',
    preview: 'Aperçu',
    previewEmpty: 'Écrivez un objet et un message pour voir le mail.',
    audience: (n: number) =>
      t.count(n, {
        one: `Cette annonce partira à ${t.number(n)} compte (propriétaires actifs d’au moins un espace).`,
        other: `Cette annonce partira à ${t.number(n)} comptes (propriétaires actifs d’au moins un espace).`,
      }),
    send: 'Envoyer l’annonce',
    confirmTitle: 'Envoyer cette annonce\u00a0?',
    confirmBody: (n: number) =>
      t.count(n, {
        one: `Elle part à ${t.number(n)} compte, par paquets et dans la limite d’e-mails du jour, et ne peut pas être rappelée.`,
        other: `Elle part à ${t.number(n)} comptes, par paquets et dans la limite d’e-mails du jour, et ne peut pas être rappelée.`,
      }),
    sent: (n: number) =>
      t.count(n, {
        one: `Annonce enregistrée\u00a0: elle part à ${t.number(n)} compte.`,
        other: `Annonce enregistrée\u00a0: elle part à ${t.number(n)} comptes.`,
      }),
    past: 'Annonces envoyées',
    pastCaption: 'Annonces aux hôtes et leur avancement',
    refresh: 'Actualiser',
    loading: 'Chargement des annonces',
    none: 'Aucune annonce pour le moment.',
    colSubject: 'Objet',
    colWritten: 'Écrite le',
    colProgress: 'Avancement',
    going: (sent: number, owed: number) =>
      t.count(owed, {
        one: `En cours\u00a0: ${t.number(sent)} sur ${t.number(owed)} envoyé`,
        other: `En cours\u00a0: ${t.number(sent)} sur ${t.number(owed)} envoyés`,
      }),
    done: (n: number, date: string) =>
      t.count(n, {
        one: `Terminée le ${date}\u00a0: ${t.number(n)} envoyé`,
        other: `Terminée le ${date}\u00a0: ${t.number(n)} envoyés`,
      }),
  },

  /**
   * The "Create your wall" line at the foot of the shared album, the invitation and the feed of the evening's photos:
   * a guest who liked the evening may open a wall of their own. Never on the wall, the upload page or the join screen.
   */
  signupInvite: {
    /** The shared album and the feed: a wall like this one exists. */
    line: 'Un mur photo comme celui-ci pour votre fête ?',
    /** The invitation: no wall exists yet. */
    lineInvitation: 'Une fête en vue ? Lancez votre propre mur photo.',
    action: 'Créer le mien',
  },

  siteSignups: {
    nav: 'Inscriptions',
    navPending: (count: number) => `Inscriptions (${count})`,
    title: 'Inscriptions',
    hintOpen:
      'Les comptes s’ouvrent d’eux-mêmes dès que la personne a confirmé son adresse. Voici ceux des 30 derniers jours.',
    hintReview:
      'Chaque personne a confirmé son adresse. Rien ne s’ouvre avant votre validation, et une demande sans réponse disparaît au bout de 30 jours.',
    tabsLabel: 'Demandes d’inscription',
    tabOpened: 'Comptes ouverts',
    tabPending: 'À valider',
    tabProcessed: 'Traitées',
    openedHeading: 'Comptes ouverts ces 30 derniers jours',
    heldHeading: 'Demandes retenues',
    heldHint:
      'La place disque ne permettait pas d’ouvrir ces comptes tout seuls\u00a0: à vous de valider ou de refuser.',
    processedHint: 'Les demandes refusées, gardées 30 jours.',
    emptyOpened: 'Aucun compte ouvert ces 30 derniers jours.',
    emptyPending: 'Aucune demande à valider.',
    emptyProcessed: 'Aucune demande refusée.',
    /** The operator's card: where the requests come from (anonymous counters). */
    originsTitle: 'D’où viennent les demandes',
    originsHint:
      'Compteurs anonymes, sans adresse ni évènement, conservés au-delà des 60 jours des demandes.',
    originColumn: 'Origine',
    requestsColumn: 'Demandes',
    openedAccountsColumn: 'Comptes ouverts',
    last30Column: '30 derniers jours',
    allTimeColumn: 'Depuis le début',
    originGallery: 'Album partagé',
    originInvitation: 'Invitation',
    originFeed: 'Photos de la soirée',
    originDirect: 'Accès direct',
    originsError: 'Les compteurs n’ont pas pu être lus.',
    originsRetry: 'Réessayer',
    /** The operator's list: the pages of the showcase site the requests start from. */
    pagesTitle: 'Pages du site d’où viennent les demandes',
    pagesHint:
      'Les vingt pages les plus actives du site, classées par demandes sur les 30 derniers jours. Compteurs anonymes, sans adresse ni évènement.',
    pageColumn: 'Page du site',
    pagesEmpty: 'Aucune demande ne vient encore d’une page du site.',
    pagesError: 'Les pages n’ont pas pu être lues.',
    pagesRetry: 'Réessayer',
    tableLabel: 'Demandes d’inscription',
    emailColumn: 'Adresse',
    spaceColumn: 'Espace',
    occasionColumn: 'Occasion',
    eventDateColumn: 'Date de l’évènement',
    languageColumn: 'Langue',
    confirmedColumn: 'Confirmée le',
    openedColumn: 'Ouvert le',
    decidedColumn: 'Refusée le',
    actionsColumn: 'Actions',
    none: '—',
    existingAccount: 'Compte existant',
    clientLink: 'Fiche du client',
    approve: 'Valider',
    refuse: 'Refuser',
    approveTitle: (name: string) => `Valider l’inscription de «\u00a0${name}\u00a0»`,
    approveIntro:
      'Le client s’ouvre avec les plafonds ci-dessous, préremplis avec ceux de l’instance, et l’invitation part à l’adresse de la personne.',
    existingAccountNotice: 'Compte existant\u00a0: la personne devra se connecter pour accepter',
    approveConfirm: 'Valider et envoyer l’invitation',
    approvedDone: (name: string) => `Compte «\u00a0${name}\u00a0» ouvert, invitation envoyée.`,
    refuseTitle: (name: string) => `Refuser l’inscription de «\u00a0${name}\u00a0»`,
    refuseBody: 'La demande est refusée. Aucun motif n’est conservé.',
    notify: 'Prévenir la personne',
    notifyHint: 'Un mail neutre, sans motif.',
    refuseConfirm: 'Refuser la demande',
    refusedDone: 'Demande refusée.',
    actions: {
      'signup.approved': 'Inscription validée, compte ouvert.',
      'signup.opened': 'Inscription ouverte automatiquement.',
      'signup.refused': 'Inscription refusée.',
      'signup.expired': 'Demande d’inscription expirée sans décision.',
      'signup.dailyCeilingReached': 'Plafond d’inscriptions du jour atteint.',
    },
  },

  /* ---- Added by features/site: the operator’s console (G2-15 / P3-16). ---- */
  siteStats: {
    nav: 'Statistiques',
    title: 'Statistiques',
    subnavLabel: 'Parties de la page',
    firstMeasures: 'Premières mesures, la courbe se dessine dans quelques minutes.',
    chartSummary: (label: string, min: string, max: string, last: string) =>
      `${label}\u00a0: minimum ${min}, maximum ${max}, dernière valeur ${last}`,
    sections: {
      server: 'Serveur',
      activity: 'Activité',
      languages: 'Langues',
      evenings: 'Soirées',
      albums: 'Albums',
      accounts: 'Clients et comptes',
      journey: 'Parcours',
    },
    server: {
      title: 'Le serveur',
      intro:
        'Ce que la boîte voit d’elle-même, en direct. Aucun chemin, aucune adresse : des tailles et des durées.',
      health: { ok: 'Tout va bien', watch: 'À surveiller', alert: 'Alerte' },
      refreshed: (seconds: number) =>
        `Serveur relu il y a ${seconds}\u00a0s · toutes les 10\u00a0s`,
      pause: 'Pause',
      resume: 'Reprendre',
      paused: 'En pause : les chiffres ne se mettent plus à jour.',
      refreshFailed: 'La relecture a échoué : les chiffres affichés ne sont pas à jour.',
      version: 'Version',
      node: 'Node',
      started: 'Appli démarrée',
      startedAgo: (since: string) => `il y a ${since}`,
      machineUp: 'Machine allumée',
      machineUpSince: (since: string) => `depuis ${since}`,
      cores: 'Cœurs',
      daysHours: (days: number, hours: number) => `${days}\u00a0j ${hours}\u00a0h`,
      hoursMinutes: (hours: number, minutes: number) => `${hours}\u00a0h ${minutes}\u00a0min`,
      minutes: (minutes: number) => `${minutes}\u00a0min`,
      unreadable: 'Illisible',
      disk: {
        title: 'Disque des photos',
        free: 'libres',
        used: (used: string, total: string) => `${used} utilisés sur ${total}`,
        growth: (perDay: string) => `+${perDay}/jour`,
        full: (days: number) => `plein dans environ ${days}\u00a0jours`,
        noTrend: 'Tendance disponible après 7 jours de relevés.',
        trendLabel: 'Espace utilisé sur 30 jours',
      },
      memory: {
        title: 'Mémoire de l’appli',
        container: 'conteneur',
        process: 'processus',
        of: (limit: string) => `sur ${limit}`,
        noLimit: 'sans plafond',
        detail: (heap: string) => `tas JS ${heap}`,
        curveLabel: 'Mémoire de l’appli, dernières 24 heures',
      },
      cpu: {
        title: 'Processeur',
        unit: (cores: number) => `charge sur ${cores}\u00a0cœurs`,
        averages: (five: string, fifteen: string) => `5\u00a0min ${five} · 15\u00a0min ${fifteen}`,
        curveLabel: 'Charge du processeur, dernières 24 heures',
      },
      machine: {
        title: 'Mémoire de la machine',
        free: (total: string) => `libres sur ${total}`,
        hint: 'l’appli, le serveur web, le système et le cache disque',
      },
      loop: {
        title: 'Réactivité',
        hint: (max: string) => `retard de la boucle Node (p99) · pic 24\u00a0h ${max}`,
        curveLabel: 'Retard de la boucle Node, dernières 24 heures',
      },
      database: {
        title: 'Base SQLite',
        hint: (wal: string) => `journal WAL ${wal}`,
        sameDisk: 'même disque que les photos',
        otherDisk: 'disque à part',
      },
      temp: {
        title: 'Fichiers temporaires',
        hint: (total: string) => `sur ${total} (compté dans la mémoire du conteneur)`,
        shared: 'Même disque',
        sharedHint: 'que les photos, pas de chiffre à part',
      },
      errors: {
        title: 'Erreurs serveur',
        hint: (last: string | null) =>
          last === null
            ? 'réponses 5xx en 24 h · aucune'
            : `réponses 5xx en 24\u00a0h · dernière ${last}`,
      },
      response: {
        title: 'Temps de réponse',
        hint: (p95: string) => `médiane · p95 ${p95} (envois exclus)`,
      },
      reserve: {
        title: 'Réserve des inscriptions',
        allows: (required: string, free: string) => `${required} demandés, ${free} libres`,
        blocks: (required: string, free: string) =>
          `${required} demandés, ${free} libres\u00a0: les inscriptions sont retenues`,
      },
      nowTitle: 'En ce moment',
      uploads: {
        title: 'Envois en cours',
        places: (max: number) => `/ ${max} places`,
        hint: (clips: number, clipPlaces: number) => `clips\u00a0: ${clips} / ${clipPlaces}`,
      },
      processing: {
        title: 'Photos en traitement',
        hint: (waiting: number) => `redimension et vignettes · en attente\u00a0: ${waiting}`,
      },
      clips: {
        title: 'Clips en conversion',
        idle: 'file vide',
        hint: (queued: number, average: string | null, failed: number) =>
          `en attente\u00a0: ${queued}${average === null ? '' : ` · ${average} en moyenne`} · échecs 24\u00a0h\u00a0: ${failed}`,
      },
      walls: {
        title: 'Murs ouverts',
        hint: 'écrans connectés en direct',
        byEvent: 'Murs ouverts par évènement',
        screensColumn: 'Écrans',
        noClient: 'Sans client',
      },
      phones: { title: 'Téléphones connectés', hint: 'pages d’invités ouvertes' },
      live: { title: 'Soirées en direct', hint: 'ouvertes aux envois' },
      servicesTitle: 'Services',
      mails: {
        title: 'Mails aujourd’hui',
        cap: (cap: number) => `/ ${cap}`,
        hint: 'plafond du jour de l’instance',
      },
      push: { title: 'Notifications push', hint: 'téléphones abonnés' },
      telegram: {
        title: 'Telegram',
        hint: (late: number) => `groupes reliés · envois en retard\u00a0: ${late}`,
      },
      backups: {
        title: 'Sauvegardes',
        value: 'vues par l’hôte',
        hint: 'pas lisibles depuis l’appli : l’alerte Telegram de l’hôte s’en charge',
      },
      memoryChart: {
        title: 'Mémoire de l’appli, 24 h',
        hint: 'Une mesure par quart d’heure, plafond du conteneur en haut.',
      },
      loadChart: {
        title: 'Charge du processeur, 24 h',
        hint: 'Charge sur 1 minute ; 4 = quatre cœurs pleins.',
      },
      resetNote:
        'Les courbes gardent 24 h en mémoire, une mesure par minute : elles repartent de zéro quand l’appli redémarre.',
    },
    instance: {
      periodNamed: (label: string) => `Période\u00a0: ${label}.`,
      barTip: (label: string, value: string, share: string | null) =>
        `${label}\u00a0: ${value}${share === null ? '' : ` (${share})`}`,
      periodLegend: 'Période',
      period: { '7d': '7 jours', '30d': '30 jours', '90d': '90 jours', all: 'Depuis le début' },
      scope:
        'Des comptes sur toute l’instance : vos propres évènements et les photos d’essai sont exclus.',
      range: (from: string, to: string) => `Du ${from} au ${to}.`,
      rangeAll: (to: string) => `Depuis le début, jusqu’au ${to}.`,
      loadFailed: 'Les statistiques n’ont pas pu être chargées.',
      notCounted: 'Pas encore compté',
      noData: 'Rien à afficher sur cette période.',
      changeUp: (percent: string) => `+${percent} sur la période d’avant`,
      changeDown: (percent: string) => `-${percent} sur la période d’avant`,
      changeSame: 'stable sur la période d’avant',
      changeNew: 'rien sur la période d’avant',
      activity: {
        title: 'Activité',
        intro: 'Ce que l’instance a reçu.',
        photos: 'Photos reçues',
        clips: 'Clips',
        clipsHint: (hours: number, minutes: number) =>
          `${hours}\u00a0h ${minutes}\u00a0min de vidéo`,
        guests: 'Invités venus',
        guestsHint: (channel: string) => `dont ${channel} par Telegram`,
        senders: 'Invités qui envoient',
        sendersHint: (arrived: number, perSender: string | null) =>
          `${t.count(arrived, { one: `${t.number(arrived)} invité arrivé`, other: `${t.number(arrived)} invités arrivés` })} sur la période${perSender === null ? '' : ` · ${perSender} photos chacun`}`,
        reactions: 'Réactions',
        reactionsHint: (perPhoto: string) => `${perPhoto} par photo`,
        events: 'Soirées tenues',
        eventsHint: (minPhotos: number, median: string | null) =>
          median === null
            ? `au moins ${minPhotos} photos d’invités`
            : `au moins ${minPhotos} photos · médiane ${median}`,
        data: 'Données reçues',
        dataHint: (photo: string | null, clip: string | null) =>
          [photo === null ? null : `${photo} par photo`, clip === null ? null : `${clip} par clip`]
            .filter((part) => part !== null)
            .join(' · '),
        highlighted: 'Photos mises en avant',
        highlightedHint: 'par les hôtes, sur le mur',
      },
      daily: {
        title: 'Ce qui arrive, jour par jour',
        intro: 'Photos et clips reçus chaque jour. Survolez une barre pour le détail.',
        photos: 'Photos',
        clips: 'Clips',
        label: (days: number, photos: string, clips: string, busiest: string | null) =>
          `Photos et clips reçus par jour, sur ${days}\u00a0jours\u00a0: ${photos} photos et ${clips} clips${busiest === null ? '' : `. Jour le plus chargé\u00a0: ${busiest}`}.`,
      },
      heat: {
        title: 'Quand les photos arrivent',
        intro: 'Moyenne par heure et par jour de la semaine, à l’heure de l’instance.',
        label: 'Photos et clips reçus, selon le jour de la semaine et l’heure',
        summary: (weekday: string, hour: number, average: string, perWeek: string) =>
          `Pic\u00a0: ${weekday}, ${hour}\u00a0h, ${average} par heure en moyenne\u00a0; ${perWeek} par semaine en moyenne.`,
        summaryNone: 'Aucun envoi sur la période.',
        less: 'moins',
        more: 'plus',
        tip: (weekday: string, hour: number, average: string) =>
          `${weekday}, ${hour}\u00a0h\u00a0: ${average} par heure en moyenne`,
      },
      load: {
        title: 'Charge des envois',
        intro: 'Pour savoir si les limites d’envoi tiennent.',
        peak: 'Pic d’envoi',
        peakUnit: '/min',
        peakNone: 'aucun envoi',
        busy: 'Refus « occupé »',
        busyHint: 'l’instance était au maximum de ses envois',
        tooLarge: 'Envois trop gros',
        tooLargeHint: 'refusés au-delà de la taille permise',
        quota: 'Quotas atteints',
        quotaHint: 'fichiers refusés faute de place',
      },
      origin: {
        title: 'D’où viennent les photos',
        intro: 'Canal d’arrivée de chaque envoi.',
        app: 'Appli (navigateur)',
        channel: 'Telegram',
        host: 'Hôte, depuis son espace',
      },
      fate: {
        title: 'Ce que deviennent les photos',
        published: 'Publiées',
        pending: 'En attente',
        rejected: 'Refusées par l’hôte',
        hidden: 'Masquées par l’hôte',
        takenDown: 'Retirées par l’opérateur',
        moderation: (manual: string, auto: string) =>
          `Modération des soirées créées sur la période\u00a0: ${manual} valident chaque photo, ${auto} publient d’office.`,
      },
      sizes: {
        title: 'Taille des soirées',
        intro: 'Soirées qui ont reçu des photos d’invités, selon le nombre de photos reçues.',
        byGuests: 'Et selon le nombre d’invités',
        range: (from: string, to: string) => `${from} à ${to}`,
        atLeast: (from: string) => `${from} et plus`,
        small: (share: string) => `${share} des soirées tiennent sous 10\u00a0Go.`,
      },
      languages: {
        title: 'Les langues',
        intro:
          'Trois façons de compter : qui organise, ce qu’on envoie aux invités, ce que les invités lisent.',
        hosts: { title: 'Hôtes', hint: 'Langue des mails, par client créé sur la période.' },
        invitations: {
          title: 'Invitations',
          hint: 'Langue de l’invitation, par évènement qui en a une.',
        },
        guests: {
          title: 'Invités',
          hint: 'Langue de la page à l’arrivée, par invité venu.',
          notCounted:
            'Rayé : pas encore compté. Le compteur démarre avec cette version, les premiers chiffres arrivent avec les prochaines soirées.',
        },
        callout: (guestShare: string, language: string, hosts: number, total: number) =>
          `À lire ensemble\u00a0: ${guestShare} des invités lisent ${language}, alors que ${hosts} clients sur ${total} l’écrivent.`,
      },
      evenings: {
        title: 'Ce que font les invités',
        intro: 'Sur la période, toutes soirées confondues.',
        reactions: 'Réactions',
        missions: 'Missions',
        withMissions: 'Soirées avec missions',
        withoutMissions: 'Soirées sans',
        missionsHint: (photos: number) =>
          t.count(photos, {
            one: `${t.number(photos)} photo de mission.`,
            other: `${t.number(photos)} photos de mission.`,
          }),
        guestbook: 'Livre d’or',
        words: 'Mots écrits',
        voices: 'Messages vocaux',
        guestbookHint: (events: number) =>
          t.count(events, {
            one: `${t.number(events)} soirée a reçu au moins un mot.`,
            other: `${t.number(events)} soirées ont reçu au moins un mot.`,
          }),
        invitations: 'Invitations ouvertes',
        invitationsHint: 'évènements créés avec une page d’invitation',
        replies: 'Réponses',
        repliesHint: (yes: string, no: string, households: number) =>
          `${yes} oui · ${no} non · ${t.count(households, { one: `${t.number(households)} foyer`, other: `${t.number(households)} foyers` })}`,
        announcements: 'Annonces au mur',
        announcementsHint: 'envoyées par les hôtes',
        remote: 'Télécommande',
        remoteHint: 'soirées pilotées depuis un téléphone',
      },
      albums: {
        title: 'Après la soirée',
        intro: 'Ce que deviennent les albums.',
        shared: 'Albums partagés',
        sharedHint: (opens: string) =>
          `lien de partage actif à la fin de la période · ${opens} ouvertures`,
        archives: 'Archives téléchargées',
        archivesHint: 'téléchargements sur la période',
        books: 'Livres photo',
        booksHint: (ready: string) => `demandés · ${ready} prêts`,
        reels: 'Films souvenirs',
        reelsHint: 'générés',
        purgeHeld: 'Purges retenues',
        purgeHeldHint: 'évènements gardés par l’opérateur, en ce moment',
      },
      accounts: {
        title: 'Clients et comptes',
        intro: 'Qui utilise l’instance.',
        clients: 'Clients',
        clientsHint: (created: string, suspended: string) =>
          `${created} créés sur la période · ${suspended} suspendus`,
        accounts: 'Comptes',
        accountsHint: (seen: string) => `${seen} connectés sur la période`,
        events: 'Évènements',
        eventsHint: (created: string, live: string) =>
          `${created} créés sur la période · ${live} en direct`,
        rating: 'Avis des hôtes',
        ratingOutOf: '/ 5',
        ratingNone: 'aucun avis',
        ratingHint: (count: number, fresh: string) =>
          `${t.count(count, { one: `${t.number(count)} avis`, other: `${t.number(count)} avis` })} · ${fresh} à lire`,
        secondFactor: 'Vérification en 2 étapes',
        secondFactorHint: 'comptes qui l’ont activée',
        storage: 'Stockage alloué',
        storageHint: (used: string) => `promis aux clients · ${used} utilisés`,
        signups: 'Demandes d’inscription',
        signupStatus: {
          approved: 'Approuvées',
          pending: 'En attente',
          refused: 'Refusées',
          expired: 'Expirées',
          unconfirmed: 'Jamais confirmées',
          approving: 'En cours d’approbation',
        },
        signupLanguages: 'Par langue de la demande',
      },
    },
  },
  site: {
    /** The operator's activation card: where the signups stop (counts only, GET /api/site/activation). */
    activation: {
      title: 'Activation',
      intro:
        'Où les inscrits s’arrêtent. Des comptes calculés depuis la base, sans outil de mesure ni cookie.',
      periodLegend: 'Période',
      period7d: '7 derniers jours',
      period30d: '30 derniers jours',
      period90d: '90 derniers jours',
      periodAll: 'Depuis toujours',
      accountsHeading: 'Comptes créés sur la période',
      eventsHeading: 'Évènements créés sur la période',
      stepColumn: 'Étape',
      countColumn: 'Nombre',
      shareColumn: 'Part de la première ligne',
      accountsCreated: 'Comptes clients créés',
      accountsWithEvent: 'Ont créé un évènement',
      eventsCreated: 'Évènements créés',
      eventsWithGuestPhoto: 'Ont reçu une première photo d’un invité',
      eventsFinished: (n: number) => `Ont atteint ${n} photos d’invités`,
      eventsShared: 'Dont l’album a été partagé ou exporté',
      note: 'Votre propre compte, ses évènements, les photos de répétition et les photos retirées ne comptent pas. Les deux tableaux comptent des choses différentes : ne comparez pas leurs lignes entre elles.',
    },
    /** The operator's diagnostic: which optional capability works (states only, GET /api/site/diagnostic). */
    diagnostic: {
      title: 'Diagnostic',
      intro:
        'Ce qui marche sur cette installation, et ce qui manque. Rien n’est envoyé à l’extérieur et aucune valeur secrète n’est affichée.',
      stateOk: 'En ordre',
      stateMissing: 'Manquant',
      stateOff: 'Désactivé',
      checks: {
        ffmpeg: {
          label: 'ffmpeg',
          problem:
            'Sans ffmpeg, pas de vidéos, pas de messages vocaux ni de film des meilleurs moments. Installez ffmpeg ou renseignez FFMPEG_PATH (INSTALL.md).',
        },
        voice: {
          label: 'Messages vocaux',
          problem:
            'Les invités n’ont pas de bouton micro : il faut ffmpeg (OPERATING.md, « Voice messages »).',
        },
        https: {
          label: 'HTTPS',
          problem:
            'Cette requête n’est pas arrivée en https telle que l’application la voit : la session et le micro peuvent échouer. Servez le site en https et réglez TRUST_PROXY_HOPS (INSTALL.md).',
        },
        publicUrl: {
          label: 'Adresse publique',
          problem:
            'PUBLIC_URL n’est pas une adresse https : les liens et QR codes d’invitation seront faux. Renseignez PUBLIC_URL (INSTALL.md).',
        },
        microphone: {
          label: 'Micro sur les pages invités',
          problem:
            'Le navigateur refusera le micro : l’application n’accorde pas microphone=(self) dans Permissions-Policy sur les pages invités (OPERATING.md, « Diagnostic »).',
        },
        push: {
          label: 'Notifications push',
          problem:
            'Aucune notification dans le navigateur des hôtes. Générez les clés avec npm run push:keys, puis renseignez les trois variables VAPID_* (OPERATING.md).',
        },
        mail: {
          label: 'E-mail',
          problem:
            'Aucune invitation, réinitialisation ni relance par e-mail : le lien est à copier à la main. Renseignez SMTP_URL et MAIL_FROM (OPERATING.md).',
        },
        telegram: {
          label: 'Bot Telegram',
          problem:
            'Pas de canal Telegram pour les invités. Renseignez TELEGRAM_BOT_TOKEN (TELEGRAM.md).',
        },
      },
    },
    menuLink: 'Console de l’opérateur',
    consoleTitle: 'Console de l’opérateur',
    consoleIntro:
      'Vous voyez ici des formes et des tailles, jamais ce que vos clients ont fabriqué : aucune photo, aucun nom d’évènement.',
    navLabel: 'Sections de la console',
    navClients: 'Clients',
    navAccounts: 'Comptes',
    navAudit: 'Journal',
    factorTitle: 'Vérification en deux étapes requise',
    factorEnrol:
      'Cette instance l’exige de l’opérateur et votre compte ne l’a pas encore activée. Activez-la, puis revenez ici.',
    factorEnrolLink: 'Activer la vérification en deux étapes',
    factorSignIn:
      'Cette connexion n’a pas passé la vérification en deux étapes. Reconnectez-vous et saisissez le code de votre application.',
    factorSignOut: 'Se reconnecter',
    stepUpTitle: 'Confirmez votre identité',
    stepUpIntro:
      'Cette action change une instance partagée. Saisissez votre mot de passe, et le code de votre application si vous en avez une : la confirmation vaut cinq minutes.',
    more: 'Voir la suite',

    clientsTitle: 'Clients',
    clientsHint:
      'Un client, c’est un compte, ses évènements et ses limites. Vous lisez ses tailles, jamais ses contenus.',
    newClient: 'Nouveau client',
    clientsEmpty: 'Aucun client pour le moment.',
    clientsEmptyHint:
      'Ouvrez un client : son propriétaire reçoit une invitation et choisit lui-même son mot de passe.',
    clientsTableLabel: 'Les clients de l’instance',
    clientColumn: 'Client',
    occasionColumn: 'Occasion',
    statusColumn: 'État',
    eventsColumn: 'Évènements',
    membersColumn: 'Membres',
    storageColumn: 'Stockage',
    lastPhotoColumn: 'Dernière photo',
    noPhotoYet: 'Aucune',
    createdColumn: 'Ouvert le',
    statusActive: 'Actif',
    statusSuspended: 'Suspendu',
    statusOffboarding: 'Fin d’engagement',
    eventsCell: (total: number, live: number) => `${t.number(total)} (${t.number(live)} en cours)`,
    storageOf: (used: string, max: string) => `${used} sur ${max}`,
    noCeiling: 'Sans limite',

    newClientTitle: 'Ouvrir un client',
    newClientIntro:
      'Le client est ouvert sans membre ni évènement, et son propriétaire est invité par e-mail, ou par un lien à lui transmettre si l’instance n’envoie pas de courrier. Vous ne choisissez jamais son mot de passe.',
    clientName: 'Nom du client',
    ownerEmail: 'Adresse e-mail du propriétaire',
    inviteLanguage: 'Langue de l’invitation',
    defaultsHint:
      'Les limites sont celles que cette instance donne par défaut à un nouveau client. Videz un champ pour ne fixer aucune limite.',
    createClient: 'Ouvrir le client',
    clientCreated: 'Client ouvert.',

    invitationMailed: (email: string) => `Une invitation a été envoyée à ${email}.`,
    invitationPending:
      'L’invitation est écrite, mais elle ne s’ouvre qu’avec l’accord d’un propriétaire du client.',
    invitationLinkTitle: 'Aucun e-mail n’est parti',
    invitationLinkBody:
      'Cette instance ne peut pas envoyer de courrier, ou le serveur de messagerie a refusé celui-ci. Ce lien est la seule copie : transmettez-le à son destinataire, puis fermez cet encadré.',
    invitationLinkLabel: 'Lien d’invitation',
    copyLink: 'Copier le lien',
    linkCopied: 'Lien copié.',
    linkCopyFailed: 'Copie impossible ici : sélectionnez le lien et copiez-le vous-même.',
    invitationValidUntil: (date: string) => `Valable jusqu’au ${date}.`,

    ceilingsLegend: 'Limites',
    maxEvents: 'Évènements, au plus',
    maxEventsPerPeriod: 'Évènements créés par période, au plus',
    maxTotalGigabytes: 'Stockage total, en Go',
    maxEventQuotaGigabytes: 'Quota d’un évènement, en Go',
    maxRetentionDays: 'Conservation après la fin de l’évènement, en jours, au plus',
    maxLiveDays: 'Durée d’un évènement en cours, en jours, au plus',
    clipsAllowed: 'Vidéos autorisées',
    booksAllowed: 'Livres photo (PDF) autorisés',
    channelsAllowed: 'Groupes de messagerie (Telegram) autorisés',
    liveAllowed: 'Ouverture d’évènements autorisée',
    renewPeriod: 'Renouveler la période maintenant',
    renewPeriodHint: 'Remet à zéro le compteur d’évènements créés sur la période.',
    emptyMeansNone: 'Vide : aucune limite.',
    notANumber: 'Saisissez un nombre positif.',

    allClients: 'Tous les clients',
    memberCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} membre`,
        other: `${t.number(count)} membres`,
      }),
    periodEvents: (count: number) => `Créés sur la période\u00a0: ${t.number(count)}`,
    suspendedSince: (date: string) => `Suspendu depuis le ${date}.`,
    purgeOn: (date: string) => `Les albums seront purgés au plus tard le ${date}.`,
    suspend: 'Suspendre',
    suspendTitle: 'Suspendre ce client ?',
    suspendBody:
      'Les invités ne peuvent plus rejoindre ses évènements ni y envoyer de photos, le public ne voit plus ses écrans ni ses albums, et ses membres ne peuvent plus rien modifier. Rien n’est supprimé et aucun compte n’est désactivé.',
    suspended: 'Client suspendu.',
    resume: 'Lever la suspension',
    resumeTitle: 'Lever la suspension ?',
    resumeBody:
      'Les écrans et les albums du client redeviennent visibles aussitôt, et ses invités peuvent de nouveau rejoindre et envoyer des photos.',
    resumed: 'Suspension levée.',
    rename: 'Renommer',
    renameTitle: 'Nom du client',
    renamed: 'Client renommé.',
    ceilingsTitle: 'Limites',
    ceilingsReason: 'Motif du changement',
    ceilingsReasonHint:
      'Une phrase sur une ligne, 200 caractères au plus, sans adresse e-mail. Elle est inscrite au journal de l’opérateur et le client ne la lit pas. Motifs non financiers seulement : taille d’un évènement, capacité, abus.',
    ceilingsSave: 'Enregistrer les limites',
    ceilingsSaved: 'Limites enregistrées.',
    ceilingsUnchanged: 'Aucune limite n’a changé.',
    inviteTitle: 'Inviter dans ce client',
    inviteIntro:
      'Une personne entre dans le compte du client, jamais dans un évènement. Si le client a déjà des évènements ou des membres, un propriétaire doit approuver l’invitation.',
    inviteEmail: 'Adresse e-mail',
    inviteRole: 'Rôle',
    inviteSend: 'Inviter',
    roleOwner: 'Propriétaire',
    roleMember: 'Membre',
    eventsTitle: 'Évènements',
    eventsHint: 'Des formes et des tailles seulement : ni nom, ni adresse, ni photo.',
    eventsEmpty: 'Ce client n’a aucun évènement.',
    eventsTableLabel: 'Les évènements du client',
    eventColumn: 'Évènement',
    eventStatusColumn: 'État',
    photosColumn: 'Photos',
    usedColumn: 'Espace utilisé',
    startsColumn: 'Début prévu',
    eventLabel: (short: string) => `Évènement ${short}`,
    /** The client page's figures (spec 44, track C): the card of totals and the events table's added columns. */
    clientStats: {
      title: 'Les chiffres de ce client',
      intro: 'Tous ses évènements, depuis l’ouverture. Des comptes, jamais un contenu.',
      photos: 'Photos reçues',
      photosOfHost: (n: number) => `dont ${t.number(n)} de l’hôte`,
      clips: 'Clips',
      clipMinutes: (n: number) => `${t.number(n)} min de vidéo`,
      clipSeconds: (n: number) => `${t.number(n)} s de vidéo`,
      guests: 'Invités venus',
      guestsOfTelegram: (n: number) => `dont ${t.number(n)} par Telegram`,
      senders: 'Invités qui envoient',
      sendsEach: (a: string) => `${a} envois chacun`,
      reactions: 'Réactions',
      reactionsPerPhoto: (a: string) => `${a} par photo`,
      languages: 'Langues des invités',
      notCounted: 'pas encore compté',
      none: '–',
      clipsColumn: 'Clips',
      guestsColumn: 'Invités',
      sendersColumn: 'Envoyeurs',
      reactionsColumn: 'Réactions',
      peakColumn: 'Pic',
      peakValue: (n: number) => `${t.number(n)}\u00a0/min`,
      invitationColumn: 'Invitation',
      invitationNone: 'aucune',
      rhythmColumn: 'Rythme',
      rhythmPeak: (count: number) =>
        t.count(count, {
          one: `Pic à ${t.number(count)} photo en un quart d’heure`,
          other: `Pic à ${t.number(count)} photos en un quart d’heure`,
        }),
    },
    eventStatuses: {
      draft: 'Brouillon',
      live: 'En cours',
      closed: 'Terminée',
      archived: 'Archivée',
    } satisfies Record<EventStatus, string>,
    photoCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo`,
        other: `${t.number(count)} photos`,
      }),
    auditLink: 'Voir le journal de ce client',

    accountsTitle: 'Comptes',
    accountsHint:
      'Les adresses des personnes qui ont un compte sur cette instance, et rien d’autre : ni nom affiché, ni mot de passe.',
    accountsEmpty: 'Aucun compte pour le moment.',
    accountsTableLabel: 'Les comptes de l’instance',
    addressColumn: 'Adresse',
    roleColumn: 'Rôle sur l’instance',
    accountStateColumn: 'État',
    lastLoginColumn: 'Dernière connexion',
    termsColumn: 'Conditions acceptées',
    termsNone: 'Aucune trace',
    termsAccepted: (version: string, at: string) => `Version ${version}, le ${at}`,
    ownedColumn: 'Évènements possédés',
    clientsColumn: 'Clients',
    siteRoleOperator: 'Opérateur',
    accountActive: 'Actif',
    accountDisabled: 'Désactivé',
    neverSignedIn: 'Jamais',
    mustChange: 'Doit changer son mot de passe',
    resetPassword: 'Réinitialiser le mot de passe',
    resetTitle: 'Réinitialiser ce mot de passe ?',
    resetBody:
      'Un lien valable une heure part vers l’adresse du compte, et nulle part ailleurs : vous ne le voyez que sur une instance qui n’envoie pas de courrier.',
    resetSent: 'Le lien a été envoyé à l’adresse du compte.',
    resetPending: 'En attente d’un propriétaire',
    resetPendingBody:
      'Cette instance n’envoie pas de courrier. Un autre propriétaire du client doit approuver la demande avant que le lien vous soit remis.',
    resetRequestId: 'Identifiant de la demande',
    resetHowToApprove:
      'Transmettez cet identifiant à un autre propriétaire du client qui n’opère pas lui-même l’instance. Il approuve la demande par l’API, connecté à son compte et avec l’en-tête X-CSRF-Token (voir docs/API.md), car aucun écran ne le propose\u00a0:',
    resetFetch: 'Récupérer le lien approuvé',
    resetLinkTitle: 'Lien de réinitialisation',
    resetLinkBody:
      'Il ne sert qu’une fois. Transmettez-le au titulaire du compte, puis fermez cet encadré.',

    auditTitle: 'Journal',
    auditHint:
      'Tout ce qui s’est fait sur l’instance, du plus récent au plus ancien. Le motif d’un changement de limites est la phrase de l’opérateur.',
    auditEmpty: 'Aucune action enregistrée pour le moment.',
    auditMore: 'Voir les actions plus anciennes',
    auditShowAll: 'Voir tout le journal',

    /* ---- Navigation pass, batch D: the console's links and the invitation link. ---- */
    exitsLabel: 'Quitter la console',
    accountsLink: 'Voir tous les comptes',
    noClient: 'Aucun',
    auditFilteredFor: (name: string) => `Journal du client «\u00a0${name}\u00a0».`,
    auditToClient: 'Voir ce client',
    linkLeaveTitle: 'Quitter sans avoir copié le lien ?',
    linkLeaveHint:
      'Aucun e-mail n’est parti : ce lien n’est affiché qu’ici, une seule fois. En quittant cette page, vous ne pourrez plus le copier ; il faudra en émettre un nouveau.',
    linkLeaveStay: 'Rester et copier le lien',
    linkLeaveGo: 'Quitter quand même',
    auditReason: (reason: string) => `Motif\u00a0: ${reason}`,
    auditAccount: (short: string) => `compte ${short}`,
    actors: {
      operator: 'Opérateur',
      member: 'Membre',
      system: 'Système',
      integration: 'Intégration',
    } satisfies Record<SiteAuditEntryDto['actor']['kind'], string>,
    actions: {
      'client.created': 'Client ouvert.',
      'client.renamed': 'Client renommé.',
      'client.ceilingsChanged': 'Limites modifiées.',
      'client.periodReset': 'Période renouvelée.',
      'client.suspended': 'Client suspendu.',
      'client.resumed': 'Suspension levée.',
      'account.hostAnnouncementSent': 'Annonce envoyée aux hôtes.',
      'account.feedbackStatusSet': 'Statut d’un avis d’hôte modifié.',
      'invitation.issued': 'Invitation émise.',
      'invitation.approved': 'Invitation approuvée par un propriétaire.',
      'account.resetRequested': 'Réinitialisation de mot de passe demandée.',
      'account.resetApproved': 'Réinitialisation approuvée par un propriétaire.',
      'account.resetIssued': 'Réinitialisation émise.',
      'account.disabled': 'Compte désactivé.',
      'client.offboarded': 'Fin d’engagement lancée.',
      'client.finalized': 'Client supprimé à l’issue de la fin d’engagement.',
      'client.erased': 'Client supprimé définitivement par l’opérateur, sans délai.',
      'account.enabled': 'Compte réactivé.',
      'account.deleted': 'Compte supprimé.',
      'account.termsAccepted': 'Conditions d’utilisation acceptées.',
      'account.secondFactorEnrolled': 'Vérification en deux étapes activée.',
      'account.secondFactorDisabled': 'Vérification en deux étapes désactivée.',
      'account.recoveryCodesRegenerated': 'Codes de secours renouvelés.',
      'account.recoveryCodeUsed': 'Un code de secours a servi.',
      'account.mailPreferencesChanged': 'Choix d’e-mails modifié.',
      'photo.takenDown': 'Photo retirée.',
      'photo.restored': 'Photo remise en ligne.',
      'guestbook.takenDown': 'Message du livre d’or retiré.',
      'guestbook.restored': 'Message du livre d’or remis en ligne.',
      'event.takenDown': 'Évènement retiré.',
      'event.restored': 'Évènement remis en ligne.',
      'event.purgeHeld': 'Purge d’un évènement gelée.',
      'event.purgeReleased': 'Purge d’un évènement reprise.',
    },
    actionInvitationIssuedPending: 'Invitation émise ; elle attend l’accord d’un propriétaire.',
    actionOther: 'Une action a été enregistrée.',
    accountActionsColumn: 'Actions sur le compte',
    disableAccount: 'Désactiver',
    enableAccount: 'Réactiver',
    deleteAccount: 'Supprimer',
    disableTitle: (address: string) => `Désactiver le compte de ${address}\u00a0?`,
    disableBody:
      'Toutes ses sessions prennent fin à l’instant et la personne ne peut plus se connecter. Rien n’est supprimé : le réactiver lui rend l’accès, mais elle devra se reconnecter.',
    accountDisabledDone: 'Compte désactivé.',
    accountEnabledDone: 'Compte réactivé.',
    deleteTitle: (address: string) => `Supprimer le compte de ${address}\u00a0?`,
    deleteBody:
      'C’est la réponse à une demande d’effacement. Le compte, ses appartenances, les invitations qui lui étaient adressées, son second facteur et les liens de partage qu’il a créés disparaissent. Les lignes du journal qu’il a écrites restent, sans son nom, et les invitations qu’il a émises aussi. Son adresse reste dans ses sessions en cours (sept jours au plus) et dans les liens déjà émis jusqu’à leur expiration. Cette action est définitive.',
    accountDeletedDone: 'Compte supprimé.',
    offboardTitle: 'Fin d’engagement',
    offboardIntro:
      'Les évènements en cours sont terminés, les brouillons archivés, le client est suspendu, et ses albums sont purgés au plus tard à l’issue du délai que vous donnez : c’est le temps dont il dispose pour exporter ce qu’il veut garder (la rétention propre à un évènement ou les limites du client peuvent purger plus tôt). Puis les comptes qui n’appartenaient qu’à lui et ne tiennent rien d’autre sont supprimés, et le client avec eux.',
    graceDays: 'Délai avant la purge, en jours',
    graceDaysHint: 'Un nombre entier de jours : les limites sont celles du serveur.',
    offboardAction: 'Mettre fin à l’engagement',
    offboardConfirmTitle: 'Mettre fin à l’engagement de ce client ?',
    offboardConfirmBody: (days: number) =>
      t.count(days, {
        one: `Dans ${t.number(days)} jour au plus tard, les albums de ce client seront purgés, puis le client sera supprimé avec les comptes qui ne lui appartenaient qu’à lui et ne tiennent rien d’autre. Sans possibilité de retour\u00a0: ni la date ni la suspension ne pourront être changées. D’ici là, ses évènements en cours sont terminés, ses brouillons archivés et le client suspendu.`,
        other: `Dans ${t.number(days)} jours au plus tard, les albums de ce client seront purgés, puis le client sera supprimé avec les comptes qui ne lui appartenaient qu’à lui et ne tiennent rien d’autre. Sans possibilité de retour\u00a0: ni la date ni la suspension ne pourront être changées. D’ici là, ses évènements en cours sont terminés, ses brouillons archivés et le client suspendu.`,
      }),
    offboardedDone: 'Fin d’engagement lancée.',
    offboardingRunning:
      'Cet engagement prend fin : les albums seront purgés au plus tard à la date indiquée plus haut.',
    daysNotWhole: 'Indiquez un nombre entier de jours.',
    eraseTitle: 'Supprimer définitivement',
    eraseIntro:
      'Supprime tout de suite ce client et tout ce qu’il contient : ses évènements, leurs photos, vidéos et messages, sa demande d’inscription, les comptes qui n’appartenaient qu’à lui, puis le client lui-même. Aucun délai pour exporter, et rien ne peut être récupéré. Un évènement dont la purge est gelée l’empêche.',
    eraseAction: 'Supprimer définitivement',
    eraseConfirmTitle: 'Supprimer ce client et tout ce qu’il contient ?',
    eraseConfirmBody:
      'Ses évènements, leurs photos, vidéos et messages, sa demande d’inscription et les comptes qui n’appartenaient qu’à lui sont supprimés maintenant. Un compte qui appartient aussi à un autre client est seulement retiré de celui-ci. Cette action est définitive.',
    eraseTypeName: 'Pour confirmer, tapez le nom du client',
    erasedDone: 'Client supprimé.',
    takedownNav: 'Retrait',
    takedownTitle: 'Retirer sans regarder',
    takedownIntro:
      'Retirez une photo ou un évènement signalé à partir de son identifiant, sans jamais l’ouvrir : cette console ne montre ni vignette, ni légende, ni nom d’invité, ni adresse de média. Chaque acte demande un motif, qui est écrit au journal de l’instance et que le client ne lit pas. Retirer n’arrête pas la purge : pour conserver le contenu comme preuve, retirez-le puis gelez sa purge.',
    takedownEventTitle: 'Un évènement',
    takedownEventIntro:
      'Cherchez l’évènement signalé par son adresse, son code de la soirée ou son nom exact. Vous ne voyez de lui que son identifiant et son état.',
    takedownEventLabel: 'Adresse, code ou nom exact',
    takedownEventAction: 'Chercher l’évènement',
    takedownEventNone:
      'Aucun évènement ne correspond. Le nom doit être exact : une partie de nom ne suffit pas.',
    takedownEventHeading: (id: string) => `Évènement ${id}`,
    takedownClient: 'Ouvrir le client',
    takedownNoClient: 'Sans client',
    takedownStateDown: 'Retiré',
    takedownStateUp: 'En ligne',
    takedownStateHeld: 'Purge gelée',
    takedownStateFree: 'Purge normale',
    takedownEventDown: 'Retirer l’évènement',
    takedownEventUp: 'Remettre en ligne',
    takedownHold: 'Geler la purge',
    takedownRelease: 'Reprendre la purge',
    takedownPhotoTitle: 'Une photo',
    takedownPhotoIntro:
      'Collez l’identifiant de la photo tel que le signalement le donne (le dernier élément de son adresse, avant le nom de la variante). Vous ne voyez que l’évènement auquel elle appartient et son état.',
    takedownPhotoLabel: 'Identifiant de la photo',
    takedownPhotoAction: 'Chercher la photo',
    takedownPhotoNone: 'Aucune photo ne porte cet identifiant.',
    takedownPhotoHeading: (id: string) => `Photo ${id}`,
    takedownPhotoOf: (id: string) => `Dans l’évènement ${id}`,
    takedownPhotoDown: 'Retirer la photo',
    takedownPhotoUp: 'Remettre la photo',
    takedownGuestbookTitle: 'Un message du livre d’or',
    takedownGuestbookIntro:
      'Collez l’identifiant du message tel que le signalement le donne. Vous ne voyez que l’évènement auquel il appartient et son état, jamais son texte.',
    takedownGuestbookLabel: 'Identifiant du message',
    takedownGuestbookAction: 'Chercher le message',
    takedownGuestbookNone: 'Aucun message ne porte cet identifiant.',
    takedownGuestbookHeading: (id: string) => `Message ${id}`,
    takedownGuestbookOf: (id: string) => `Dans l’évènement ${id}`,
    takedownGuestbookDown: 'Retirer le message',
    takedownGuestbookUp: 'Remettre le message',
    hostNotice: {
      notify: 'Prévenir l’hôte',
      notifyHint:
        'Un e-mail part aux propriétaires, avec le motif ci-dessous. Décochez seulement si l’hôte ne doit pas être prévenu (voir la procédure de l’instance).',
      dialogHint:
        'Coché, les propriétaires reçoivent un e-mail dès l’acte, avant d’avoir pu réagir ; chaque retrait envoie son propre e-mail. Décochez si l’hôte peut être la personne concernée.',
      reason: 'Motif pour l’hôte',
      reasonHint:
        'Ce que l’hôte lira, 500 caractères au plus. Distinct du motif du journal, que l’hôte ne lit jamais.',
    },
    takedownReason: 'Motif',
    takedownReasonHint:
      'Une phrase sur une seule ligne, de 200 caractères au plus, sans adresse e-mail. Elle est écrite au journal de l’instance.',
    takedownUnknown:
      'État inconnu : l’acte est passé ou non, relancez la recherche pour le savoir.',
    takedownDone: 'C’est fait.',
    takedownOps: {
      eventDown: {
        title: 'Retirer cet évènement ?',
        body: 'Le mur, le flux des invités, le lien de l’album et l’espace de l’hôte répondent comme si l’évènement n’existait pas, et les écrans ouverts se ferment. Rien n’est supprimé. La conservation continue : pour garder le contenu comme preuve, gelez aussi sa purge.',
        confirm: 'Retirer l’évènement',
      },
      eventUp: {
        title: 'Remettre cet évènement en ligne ?',
        body: 'Le mur, les invités, l’album et l’hôte le retrouvent tel qu’il était.',
        confirm: 'Remettre en ligne',
      },
      purgeHold: {
        title: 'Geler la purge de cet évènement ?',
        body: 'Le balayage de rétention l’ignore, et ni l’hôte ni un invité ne peuvent plus supprimer l’évènement ou une photo. Rien n’est caché : le gel ne se voit pas dans la salle. Les sauvegardes ne sont pas gelées.',
        confirm: 'Geler la purge',
      },
      purgeRelease: {
        title: 'Reprendre la purge de cet évènement ?',
        body: 'L’évènement redevient purgeable à son échéance, qui peut être passée : le prochain balayage le purgera alors.',
        confirm: 'Reprendre la purge',
      },
      photoDown: {
        title: 'Retirer cette photo ?',
        body: 'Elle disparaît à l’instant du mur, du flux des invités, du lien de l’album et des écrans de l’hôte, et les écrans ouverts l’oublient. Le fichier est conservé. L’hôte ne peut pas la remettre.',
        confirm: 'Retirer la photo',
      },
      photoUp: {
        title: 'Remettre cette photo ?',
        body: 'Elle reparaît avec l’état que l’hôte lui avait donné.',
        confirm: 'Remettre la photo',
      },
      guestbookDown: {
        title: 'Retirer ce message ?',
        body: 'Il disparaît à l’instant du mur, de la file de l’hôte et de la liste de son auteur, et les écrans ouverts l’oublient. Le texte est conservé. L’hôte ne peut pas le remettre, et son auteur ne retrouve pas la place qu’il occupait.',
        confirm: 'Retirer le message',
      },
      guestbookUp: {
        title: 'Remettre ce message ?',
        body: 'Il reparaît avec l’état que l’hôte lui avait donné.',
        confirm: 'Remettre le message',
      },
    },
  },

  /**
   * The name of each page in the browser tab (`PageTitle`, WCAG 2.4.2).
   *
   * One entry per address the router serves, and `pageTitles.test.tsx` mounts them all, so
   * a page that ships without one fails there instead of in a tab strip. Short nouns
   * rather than sentences — the tab truncates from the right and `PageTitle` appends the
   * product name — and **never content**: an event's name, a caption or an invitation's
   * token does not come through here, so a title can neither leak nor be translated wrongly.
   */
  /** The text on the printed sheet, in the language of the evening (spec 02). */
  printKit: {
    title: 'Partagez vos photos de la soirée',
    step1: 'Scannez le QR code avec l’appareil photo de votre téléphone.',
    step2: 'Envoyez vos photos.',
    step3: 'Elles rejoignent l’écran de la soirée.',
    fallback: (code: string, address: string) =>
      `Pas de QR code\u00a0? Tapez le code ${code} sur ${address}.`,
    /* Spec 28: the words the designs print around the host's own. */
    table: (name: string) => `Table ${name}`,
    ourEvening: 'notre soirée',
    scanMe: 'Scannez-moi !',
    greetings: 'Bons baisers de',
    seeYou: 'À tout de suite sur l’écran !',
    toScreen: 'À : l’écran de la salle',
    ticketGuest: 'Billet invité',
    freeEntry: 'Entrée libre',
    dateLabel: 'Date',
    tableLabel: 'Table',
    seatLabel: 'Place',
    everywhere: 'Partout',
    freeSeat: 'Libre',
    tonight: 'Ce soir',
    scan: 'Scannez',
    stubLine: 'Vos photos passent sur l’écran de la soirée.',
    boarding: 'Carte d’embarquement',
    partyClass: 'Classe fête',
    fromCode: 'TEL',
    toCode: 'ECR',
    fromName: 'Votre téléphone',
    toName: 'L’écran de la salle',
    flight: 'Vol spécial',
    gate: 'Porte',
    allGates: 'Toutes',
    boardingTime: 'Embarquement',
    now: 'Maintenant',
    shortSteps: '1. Scannez · 2. Envoyez · 3. Regardez l’écran',
    shots: 'Pellicule sans fin',
    partyIso: 'ISO fête',
    issue: 'Numéro spécial',
    headline: 'À la une',
    freeIssue: 'Gratuit',
    forAll: 'pour tous',
    coverCta: 'Scannez, publiez : vous faites la une',
    receipt1: 'Photos de la soirée',
    receipt2: 'Fous rires',
    receipt3: 'Selfies ratés',
    receipt4: 'Pas de danse',
    price: '0,00',
    total: 'Total',
    unlimited: 'Illimité',
    receiptFoot: 'Ticket n° 000142 · Merci !',
    boom: 'Scannez !',
    meanwhileTable: (table: string) => `Pendant ce temps, à la table ${table}…`,
    meanwhile: 'Pendant ce temps, sur l’écran…',
    /* Spec 46: the fixed words of the designs, one block per design. */
    designs: {
      quine: { sticker: 'BINGO\n!', free: 'Libre' },
      conserve: {
        vintage: 'Millésime',
        limited: 'Édition\nlimitée',
        contest: 'Hors\nconcours',
        grandPrize: 'Grand prix',
        tableNo: (n: string) => `table n° ${n}`,
        evening: 'de la fête',
        ingredients: 'Ingrédients :',
        net: 'Poids net : 1 soirée',
      },
    },
    /* Spec 52: the words the table objects print around the host's own (the Essentiel collection). */
    tableKit: {
      defisHeading: 'Les défis photo de la soirée',
      defisHow: 'Une photo par défi\u00a0: scannez, choisissez le défi, envoyez.',
      cardNumber: (number: number) => `Défi n° ${number}`,
      cardOf: (total: number) => `sur ${total}`,
      cardCta: 'Votre photo du défi, c’est ici.',
      menuTitle: 'Menu',
      menuQr: 'Les photos de ce soir, c’est par ici\u00a0: scannez.',
      menuOr: 'ou',
      placeHello: (first: string) => `Bonsoir ${first},`,
      placeHelloNameless: 'Bonsoir,',
      placeSay: 'Vos photos de la soirée vont sur le mur\u00a0: scannez le code.',
      placeMeal: (meal: string) => `Votre plat\u00a0: ${meal}`,
      companionOf: (first: string) => `Accompagnant de ${first}`,
      exampleMission: 'Votre plus belle photo de la soirée',
      examplePerson: { first: 'Claire', last: 'Martin' },
      bistrot: {
        loyaltyTitle: 'Carte de fidélité',
        stampWords: 'Bon pour une photo',
        stampHere: 'Tamponnez ici',
        loyaltyHow: 'Une photo postée, une case tamponnée\u00a0: scannez, choisissez le défi.',
        bill: 'L’addition',
        billTotal: 'Total à régler',
        billOne: '1 photo',
        billQty: '1\u00a0×',
        billCta: 'On règle ici, en photo.',
        slate: 'L’ardoise du jour\u00a0: vos photos, au mur\u00a0!',
        slateHow: 'Scannez avec l’appareil photo du téléphone.',
        lid: 'Fermer le couvercle avant de frotter',
        strike: 'Une photo\u00a0? Craquez\u00a0: scannez, elle part au mur.',
        tonight: (m: string) => `Ce soir\u00a0: ${m}`,
      },
      ligne: {
        defisTitle: 'Ligne des défis',
        terminus: 'Terminus\u00a0: le mur',
        defisHow: 'Une photo par station\u00a0: scannez, choisissez le défi.',
        station: (i: number, n: number) => `Station ${i} sur ${n}`,
        transfer: 'Correspondance',
        cardCta: 'Scannez\u00a0: la photo part au mur.',
        menuLine: (n: number) => `Ligne ${n}`,
        menuLineNameless: 'Ligne du repas',
        toDessert: 'Direction le dessert',
        transferPhotos: 'Correspondance photos',
        menuCta: 'Scannez\u00a0: vos photos rejoignent le mur.',
        plate: 'Place',
        hello: (f: string) => `Bonsoir ${f}.`,
        helloNameless: 'Bonsoir.',
        say: 'Vos photos rejoignent le mur de la soirée\u00a0: scannez.',
      },
      /* Spec 52, PR 6: the Marché collection's own words. */
      marche: {
        stitchedMenu: 'MENU',
        menuPatchTitle: 'La tablée en photos',
        menuPatchText: 'Scannez\u00a0: vos photos vont au mur.',
        listTitle: 'À rapporter ce soir',
        listPostTitle: 'Sans oublier\u00a0:',
        listPostText: 'poster chaque photo ici.',
        recipeNumber: (number: number) => `Recette n°\u00a0${number}`,
        recipeIngredients: 'Ingrédients\u00a0:',
        recipeIngredientsText: 'un téléphone, deux amis au moins, une pincée d’audace.',
        recipeCta: 'Envoyer la recette réussie\u00a0: scannez.',
        placeCategory: 'Catégorie extra',
        placePrice: 'Prix\u00a0: inestimable',
        placeHello: (first: string) => `Bonsoir ${first},`,
        placeHelloNameless: 'Bonsoir,',
        placeSay: 'Scannez l’étiquette\u00a0: vos photos vont au mur de la soirée.',
        placeMeal: (meal: string) => `Votre plat\u00a0: ${meal}`,
      },
      /* The Hôtel collection (spec 52 PR 5): fixed words, humour included. */
      hotel: {
        serviceTitle: 'Service à table',
        conciergeTitle: 'La conciergerie',
        conciergeText: 'garde vos photos\u00a0: scannez, elles iront au mur.',
        defisTitle: 'Défis du soir',
        defisAsk: 'Cochez chaque défi photographié.',
        deskTitle: 'La réception',
        deskText: 'Scannez\u00a0: vos photos sont déposées au mur.',
        absence: 'Pendant votre absence',
        forLabel: 'Pour\u00a0:',
        called: 'a téléphoné',
        willReturn: 'repassera',
        wantsPhoto: 'demande une photo',
        urgentTick: 'urgent',
        reply: 'Répondre à la réception\u00a0: scannez.',
        dnd: 'Prière de ne pas déranger',
        butPhoto: (first: string) => `…sauf pour une photo, ${first}.`,
        butPhotoNameless: '…sauf pour une photo.',
        say: 'Scannez\u00a0: vos photos rejoignent le mur de la soirée.',
      },
      /* The Jeux collection (spec 52 PR 5). */
      jeux: {
        menuName: 'Le Menu',
        menuText: 'Atout photo\u00a0: scannez, vos photos vont au mur.',
        boardTitle: 'Le jeu de l’oie des défis',
        boardRules:
          'Chaque case réussie se joue en photo\u00a0: scannez, choisissez le défi, envoyez. Cochez la case. Premier à l’arrivée\u00a0: la table entière gagne le droit de se lever pour danser.',
        start: 'Départ',
        finish: 'Arrivée',
        finishText: 'Toutes les photos au mur',
        goose: 'L’oie\u00a0: rejouez une photo',
        bridge: 'Le pont\u00a0: avancez de deux cases',
        well: 'Le puits\u00a0: attendez qu’on vous photographie',
        familyIn: 'Dans la famille',
        iAsk: 'je demande…',
        won: 'Carte gagnée quand la photo est au mur\u00a0: scannez.',
        play: (first: string) => `À vous de jouer, ${first}\u00a0!`,
        playNameless: 'À vous de jouer\u00a0!',
        say: 'Scannez\u00a0: vos photos rejoignent le mur de la soirée.',
      },
    },
  },
  /** The timed photo challenge (spec 10): the console's panel. The prompt inside it is content, never translated. */
  challenge: {
    title: 'Défi photo',
    /** The console's name for it, beside the missions: the guest and the wall keep `title`. */
    hostTitle: 'Défi chronométré',
    hint: 'Tapez ce que vous demandez à la salle. Le texte n’apparaît qu’au lancement.',
    prompt: 'Texte du défi',
    /** The text box's counter: how much of the sixty characters is used. */
    promptCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    recent: 'Derniers défis',
    ideasTitle: 'Idées',
    /** Ready-made challenges the host may take as they are or correct; each is at most 60 characters. */
    ideas: [
      'Un selfie avec votre voisin de table',
      'Toute la table dans la photo',
      'Le plus beau sourire de la soirée',
      'Une photo de vos pieds sur la piste',
      'Un toast à l’objectif',
      'Une grimace, tous ensemble',
    ],
    moreIdeas: 'Voir plus d’idées',
    fewerIdeas: 'Voir moins d’idées',
    fromMission: 'Une de mes missions',
    duration: 'Durée',
    minutes: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} minute`,
        other: `${t.number(count)} minutes`,
      }),
    launch: 'Lancer en défi',
    stop: 'Arrêter',
    remaining: (time: string) => `Défi en cours · ${time}`,
    notOpen: 'Un défi se lance quand l’évènement est ouvert.',
    ended: 'Défi terminé',
    answers: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo`,
        other: `${t.number(count)} photos`,
      }),
    /** Said once to a screen reader when a challenge begins; the prompt in it is content. */
    announceStart: (prompt: string) => `Début du défi photo\u00a0: ${prompt}`,
    /** The box above "Envoyer" while a challenge runs (spec 18): checked, the photo answers it. */
    participate: 'Je participe au défi',
    announceEnd: 'Fin du défi photo',
  },
  /** The disposable camera (spec 23): the host's section, band and confirmation. The guest's and the wall's sentences come with their own surfaces. */
  reveal: {
    title: 'Appareil jetable',
    hint: 'Les photos restent cachées pour les invités et la salle jusqu’à la révélation. Vous les voyez dès leur arrivée.',
    enabled: 'Activer l’appareil jetable',
    timed: 'Révéler à une heure précise',
    timedHint:
      'Sans heure, c’est vous qui révélez, avec le bouton « Révéler maintenant » de la page de l’évènement.',
    at: 'Heure de la révélation',
    atLocked: 'La soirée est déjà révélée : l’heure ne peut plus être déplacée.',
    shots: 'Poses par invité',
    shotsHint:
      'Une pose, c’est une photo envoyée. Sans limite, chaque invité envoie autant de photos qu’il le souhaite.',
    shotsMore: 'Cette limite vaut aussi sans révélation.',
    film: 'Rendu pellicule',
    filmHint:
      'Sur les écrans, les photos prennent l’aspect d’une pellicule. Vos originaux et les téléchargements restent intacts.',
    liveWarning:
      'Des photos sont déjà arrivées : celles qui sont à l’écran disparaîtront jusqu’à la révélation.',
    countdown: (hours: number, minutes: number) =>
      hours > 0
        ? `Révélation dans ${t.number(hours)} h ${String(minutes).padStart(2, '0')}`
        : `Révélation dans ${t.number(minutes)} min`,
    soon: 'Révélation dans moins d’une minute',
    manual: 'Les photos restent cachées jusqu’à ce que vous les révéliez.',
    scheduledFor: (when: string) => `Révélation prévue le ${when}`,
    waiting: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo publiée attend la révélation`,
        other: `${t.number(count)} photos publiées attendent la révélation`,
      }),
    revealNow: 'Révéler maintenant',
    editTime: 'Modifier l’heure',
    revealedAt: (time: string) => `Révélé à ${time}`,
    revealedOn: (when: string) => `Révélé le ${when}`,
    confirmTitle: 'Révéler maintenant ?',
    confirmPublished: (count: number) =>
      count === 0
        ? 'Aucune photo n’est encore publiée.'
        : t.count(count, {
            one: 'La photo publiée apparaîtra sur le mur et dans les téléphones.',
            other: `Les ${t.number(count)} photos publiées apparaîtront sur le mur et dans les téléphones.`,
          }),
    confirmPending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo attend encore une décision\u00a0: elle restera cachée.`,
        other: `${t.number(count)} photos attendent encore une décision\u00a0: elles resteront cachées.`,
      }),
    definitive: 'Cette action est définitive.',
    closeTitle: (name: string) => `Terminer «\u00a0${name}\u00a0»\u00a0?`,
    closeHeld:
      'Les photos n’ont pas encore été révélées. Une fois la soirée terminée, elles restent cachées tant que vous ne les révélez pas, et la conservation des photos court à partir de la fin de la soirée.',
    closedNotRevealed:
      'Les photos n’ont pas été révélées. La soirée est terminée : elles restent cachées tant que vous ne les révélez pas.',
    closesBefore:
      'La fin programmée de la soirée arrive avant la révélation. Sans révélation, les photos resteront cachées.',
    templateOn: 'Photos cachées jusqu’à la révélation',
    templateOff: 'Sans révélation différée',
    templateFilmOn: 'Rendu pellicule à l’écran',
    templateFilmOff: 'Sans rendu pellicule',
    /* The projected wall before the reveal (spec 23): the hour, then what waits for it. */
    wallAt: (time: string) => `Révélation à ${time}`,
    wallOn: (when: string) => `Révélation le ${when}`,
    wallSoon: 'Révélation bientôt',
    developing: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo en cours de développement`,
        other: `${t.number(count)} photos en cours de développement`,
      }),
    /* The guest's phone (spec 23): the roll, the veiled photographs, the hour and the moment of the reveal. */
    poses: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} pose restante`,
        other: `${t.number(count)} poses restantes`,
      }),
    freshRoll: (count: number) =>
      t.count(count, {
        one: `Pellicule neuve\u00a0: ${t.number(count)} pose`,
        other: `Pellicule neuve\u00a0: ${t.number(count)} poses`,
      }),
    rollEmpty: 'Pellicule terminée : votre appareil est vide',
    rollKept: (kept: number) =>
      t.count(kept, {
        one: 'Vous aviez 1 pose, la première est gardée.',
        other: `Vous aviez ${t.number(kept)} poses, les ${t.number(kept)} premières sont gardées.`,
      }),
    undeveloped: 'Sera développée à la révélation',
    guestAt: (time: string) => `Révélation à ${time}`,
    guestOn: (when: string) => `Révélation le ${when}`,
    /* A day written out and its hour, for the line that says when the photos are developed (once, in the reader's language). */
    guestDayAt: (day: string, hour: string) => `${day} à ${hour}`,
    guestLeft: (hours: number, minutes: number) =>
      hours > 0
        ? `dans ${t.number(hours)} h ${String(minutes).padStart(2, '0')}`
        : `dans ${t.number(minutes)} min`,
    guestSoon: 'dans moins d’une minute',
    guestManual: 'Les organisateurs révéleront les photos pendant la soirée.',
    /* Retouches 17/11: the console banner, the guest's line under the title, the notice's clauses, the waiting wall. */
    bannerManual: 'Révélation au bouton',
    bannerWaiting: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo attend`,
        other: `${t.number(count)} photos attendent`,
      }),
    guestIntro: 'Prenez vos photos : elles seront développées à la révélation.',
    guestIntroAt: (time: string) =>
      `Prenez vos photos\u00a0: elles seront développées à la révélation, à ${time}.`,
    guestIntroOn: (when: string) =>
      `Prenez vos photos\u00a0: elles seront développées à la révélation, le ${when}.`,
    noticeHeld: {
      afterReview:
        'L’organisateur valide chaque photo, et les photos validées ne passent à l’écran qu’à la révélation. Lui et ses modérateurs les voient dès leur envoi.',
      immediate:
        'Elles passent à l’écran à la révélation, pas avant. L’organisateur et ses modérateurs les voient dès leur envoi et peuvent en retirer à tout moment.',
    } satisfies Record<NoticePublication, string>,
    noticeShots: (count: number) =>
      t.count(count, {
        one: `Vous avez ${t.number(count)} pose\u00a0: une pose, c’est une photo envoyée.`,
        other: `Vous avez ${t.number(count)} poses\u00a0: une pose, c’est une photo envoyée.`,
      }),
    noticeFilm:
      'Le rendu pellicule n’existe qu’à l’écran : votre photo d’origine est conservée telle quelle.',
    wallDeveloping: 'Les photos se développeront à la révélation',
    developedNow: (count: number) =>
      t.count(count, {
        one: 'Votre photo vient d’être développée.',
        other: `Vos ${t.number(count)} photos viennent d’être développées.`,
      }),
    feedAt: (time: string) => `Les photos seront révélées à ${time}`,
    feedOn: (when: string) => `Les photos seront révélées le ${when}`,
    feedSoon: 'Les photos seront bientôt révélées',
    feedHint:
      'Elles apparaîtront ici à la révélation. Vos propres photos restent dans votre liste.',
    /* The shared gallery (spec 23): a link that opens before the reveal, and what a download is. */
    galleryHeld: (when: string) => `Les photos seront révélées le ${when}.`,
    galleryHeldSoon: 'Les photos seront bientôt révélées.',
    galleryOriginal:
      'Les photos se téléchargent en pleine résolution, sans effet pellicule ni données de localisation.',
  },
  /** Messaging channels (spec 27): the settings switch, the "Groupe Telegram" panel and the badge of the moderation console. The group's title is content, never translated. */
  channels: {
    settingsSection: 'Messageries',
    allowTelegram: 'Recevoir les photos d’un groupe Telegram',
    allowTelegramHint:
      'Les photos et vidéos envoyées dans le groupe passent par Telegram avant d’arriver ici ; seuls le prénom et une empreinte du compte Telegram sont gardés. Elles suivent le même mode de validation que celles des invités.',
    on: 'Activé',
    off: 'Désactivé',
    notAllowed: 'Non inclus dans votre offre',
    noBot: 'Cette installation n’a pas de bot Telegram : l’opérateur doit en configurer un.',
    notLive: 'Un groupe ne peut être associé que pendant que la soirée est ouverte.',
    title: 'Groupe Telegram',
    hint: 'Les photos postées dans un groupe Telegram arrivent ici, comme celles des invités.',
    step1: (bot: string) => `Ajoutez @${bot} à votre groupe Telegram.`,
    step2: 'Dans le groupe, envoyez :',
    /** The word that connects a group, as the bot's profile lists it in this language (the bot accepts them all). */
    bindCommand: 'soiree',
    copyCommand: 'Copier la commande',
    copied: 'Commande copiée',
    copyFailed: 'La commande n’a pas pu être copiée : sélectionnez-la et copiez-la à la main.',
    visibility:
      'Le bot doit voir les photos : nommez-le administrateur du groupe, ou utilisez un bot dont le mode confidentialité est désactivé (ce réglage ne vaut que pour les groupes que le bot rejoint ensuite : retirez-le puis ajoutez-le de nouveau).',
    listTitle: 'Groupes associés',
    none: 'Aucun groupe n’est associé pour l’instant.',
    boundOn: (date: string) => `associé le ${date}`,
    photos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo reçue`,
        other: `${t.number(count)} photos reçues`,
      }),
    unlink: 'Dissocier',
    ownerOnlyUnlink: 'Seul le propriétaire de la soirée peut dissocier un groupe.',
    unlinkConfirmTitle: 'Dissocier ce groupe ?',
    unlinkConfirmBody: (title: string) =>
      `Le bot cessera de prendre les photos de «\u00a0${title}\u00a0». Il le dira dans le groupe et y restera\u00a0: vous pouvez l’en retirer vous-même.`,
    unlinked: 'Groupe dissocié',
    viaTelegram: 'via Telegram',
  },
  /** Scheduled announcements (spec 21): the host's panel and the wall drawer's section. The text inside is content, never translated. */
  announcement: {
    title: 'Annonces',
    hint: 'Une phrase pour toute la salle, à l’heure choisie. Elle n’apparaît qu’au moment voulu.',
    text: 'Texte de l’annonce',
    /** The text box's counter: how much of the eighty characters is used. */
    textCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    ideasTitle: 'Idées',
    /**
     * Ready-made announcements (spec 54, 1.11): `label` is the word on the button, `text` the sentence
     * the room reads, at most 80 characters. A word alone on the wall ("Gâteau") says nothing.
     */
    ideas: [
      { label: 'Gâteau', text: 'C’est l’heure du gâteau\u00a0!' },
      { label: 'Discours', text: 'Place aux discours\u00a0!' },
      { label: 'Première danse', text: 'C’est l’heure de la première danse\u00a0!' },
      { label: 'Ouverture du buffet', text: 'Le buffet ouvre, servez-vous\u00a0!' },
      { label: 'Dernière chanson', text: 'Voici la dernière chanson de la soirée\u00a0!' },
    ],
    /** The same for a discreet one, which says something that stays true for a while. */
    ideasDiscreet: [
      { label: 'Buffet', text: 'Le buffet est ouvert' },
      { label: 'Photobooth', text: 'Le photobooth vous attend' },
      { label: 'Bar', text: 'Dernier service au bar' },
    ],
    time: 'Heure',
    timeHint: 'Laissez vide pour utiliser « Lancer maintenant ».',
    /** The line that says which moment the typed time is: the day, the time, and how far away it is. */
    resolvedToday: (time: string, lead: string) => `Aujourd’hui ${time}, dans ${lead}`,
    resolvedTomorrow: (time: string, lead: string) => `Demain ${time}, dans ${lead}`,
    resolvedOn: (date: string, time: string, lead: string) => `${date} ${time}, dans ${lead}`,
    /** How far away, from whole minutes: "1 h 12", "45 min". */
    lead: (minutes: number) => {
      if (minutes <= 0) return 'un instant'
      if (minutes < 60) return `${minutes} min`
      const rest = minutes % 60
      const hours = Math.floor(minutes / 60)
      return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`
    },
    far: 'Plus de 12 heures d’ici : vérifiez l’heure et le jour.',
    kind: 'Type d’annonce',
    kindFullscreen: 'Plein écran',
    kindFullscreenHelp: 'Une carte au milieu de l’écran, quelques secondes.',
    kindDiscreet: 'Discrète',
    kindDiscreetHelp: 'Un texte discret sur les photos, de 5 à 30 minutes.',
    countdown: 'Compte à rebours',
    countdownNone: 'Aucun',
    duration: 'Durée à l’écran',
    /** A span of seconds as the chips say it: under a minute in seconds, from a minute in minutes. */
    span: (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`),
    schedule: 'Programmer',
    launchNow: 'Lancer maintenant',
    save: 'Enregistrer',
    cancel: 'Annuler',
    edit: 'Modifier',
    relaunch: 'Relancer',
    remove: 'Supprimer',
    withdraw: 'Retirer de l’écran',
    editing: 'Modification d’une annonce',
    textOnly: 'Cette annonce est à l’écran : seul son texte peut changer.',
    listLabel: 'Annonces de la soirée',
    empty: 'Aucune annonce pour le moment.',
    loadFailed: 'Les annonces n’ont pas pu être chargées.',
    eventOver:
      'La soirée est terminée : les annonces ne peuvent plus être modifiées. Rouvrez l’évènement pour en lancer une.',
    notLive:
      'L’évènement n’est pas encore ouvert : l’annonce ne sera montrée qu’une fois l’écran ouvert.',
    /** The state the row is in, in words: never by colour alone. */
    states: {
      upcoming: 'À venir',
      counting: 'Compte à rebours',
      showing: 'À l’écran',
      over: 'Passée',
    },
  },
  /** The deletion of the album and its verified archive, on the host's event page (spec 22). The date is the server's, never the machine's; no sentence here says why a date has passed. */
  exportPurge: {
    advanced: 'Vérification avancée',
    deletesOn: (date: string, days: number) =>
      `Cet album sera supprimé le ${date} (${t.count(days, { one: 'dans 1 jour', other: `dans ${t.number(days)} jours` })}).`,
    deletesToday: (date: string) => `Cet album sera supprimé aujourd’hui, le ${date}.`,
    passed: 'La date de suppression prévue est passée.',
    downloadFirst: 'Téléchargez-le avant : après cette date il n’existera plus nulle part.',
    downloadAlbum: 'Télécharger l’album',
    directNote:
      'Le serveur ne peut pas vérifier ce téléchargement direct : le fichier MANIFEST.sha256 qu’il contient vous permet de le vérifier chez vous.',
    prepare: 'Préparer une archive vérifiée',
    downloadArchive: 'Télécharger l’archive',
    rebuild: 'Refaire l’archive',
    working:
      'Archive en préparation. Vous pouvez quitter cette page : elle se met à jour toute seule.',
    digest: 'Empreinte SHA-256',
    ready: (entries: number, size: string, sealedOn: string, until: string | null) =>
      `Archive prête\u00a0: ${t.count(entries, { one: `${t.number(entries)} fichier`, other: `${t.number(entries)} fichiers` })}, ${size}, vérifiée le ${sealedOn}.${until === null ? '' : ` Disponible jusqu’au ${until}.`}`,
    sent: (date: string) =>
      `Archive envoyée en entier le ${date}. Vérifiez votre fichier avant de supprimer quoi que ce soit.`,
    incomplete: (missing: number) =>
      `Archive prête, mais ${t.count(missing, { one: `${t.number(missing)} fichier manquait`, other: `${t.number(missing)} fichiers manquaient` })} sur le disque du serveur\u00a0: ${t.count(missing, { one: 'il n’y est pas.', other: 'ils n’y sont pas.' })}`,
    voiceSecret: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} message vocal est encore gardé secret\u00a0: il partirait sans avoir été écouté.`,
        other: `${t.number(count)} messages vocaux sont encore gardés secrets\u00a0: ils partiraient sans avoir été écoutés.`,
      }),
    voicePending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} message vocal attend votre décision\u00a0: il ne sera pas dans l’album.`,
        other: `${t.number(count)} messages vocaux attendent votre décision\u00a0: ils ne seront pas dans l’album.`,
      }),
    retired: 'L’archive a été retirée parce qu’une photo a été effacée. Préparez-la de nouveau.',
    changed:
      'L’album a changé depuis la préparation de l’archive, elle n’est donc plus proposée. Préparez-la de nouveau.',
    noRoom:
      'Le serveur n’a pas assez de place pour préparer l’archive. Téléchargez l’album directement, ou prévenez l’exploitant.',
    tooLarge:
      'L’archive dépasserait la taille que le serveur accepte de préparer. Téléchargez l’album directement.',
    failed:
      'L’archive n’a pas pu être préparée. Réessayez ; si cela se répète, contactez l’exploitant.',
    deleteNow: 'Supprimer maintenant',
    deleteWithout: 'Supprimer sans archive…',
    needsArchive:
      'Pour supprimer l’album maintenant, préparez d’abord l’archive vérifiée et téléchargez-la en entier.',
    needsDownload: 'Pour supprimer l’album maintenant, téléchargez d’abord l’archive en entier.',
    needsComplete:
      'L’archive est incomplète : des fichiers manquaient sur le disque du serveur. Vous pouvez tout de même supprimer l’album, après confirmation.',
    wordPrompt: (word: string) =>
      `Cet album n’a pas été archivé complètement. Pour le supprimer quand même, tapez ${word}.`,
    confirmWord: 'SUPPRIMER',
    wordLabel: 'Mot de confirmation',
  },
  /* Added by spec 29 (guest invitations): the page a guest opens from an invitation. */
  /** The page a mail's "stop" link opens (spec 45). */
  guestMailStop: {
    title: 'Ne plus recevoir d’e-mails',
    sub: 'Plus aucun e-mail ne partira vers votre adresse pour cette fête. Votre réponse reste enregistrée.',
    button: 'Ne plus recevoir d’e-mails',
    done: 'C’est fait. Vous ne recevrez plus de mail pour cette fête.',
    failed: 'Cela n’a pas pu être fait. Réessayez dans un instant.',
    missing: 'Ce lien est incomplet. Ouvrez-le depuis l’e-mail que vous avez reçu.',
  },

  guestInvite: {
    page: {
      eyebrow: 'Invitation',
      when: 'Quand',
      where: 'Où',
      itinerary: 'Itinéraire',
      agenda: 'Ajouter à mon agenda',
      join: 'Rejoindre le mur photo',
      answer: 'Répondre à l’invitation',
      live: 'La soirée a commencé',
      tonight:
        'Le soir même, revenez sur cette page pour partager vos photos sur le mur de la soirée.',
      notOpen: 'Le mur photo n’est pas encore ouvert.',
      over: 'Cette soirée est terminée. Merci d’être venu·e.',
      cancelled: 'La fête est annulée. Les réponses sont closes.',
      gone: 'Cette invitation n’est plus disponible',
      goneSub: 'Le lien a peut-être été changé par l’organisateur. Demandez-lui le nouveau.',
      report: 'Signaler cette invitation',
      madeWith: 'Invitation créée avec EventSlide',
      otherTz: (when: string, place: string) => `Soit ${when} à ${place}`,
      loading: 'Chargement de l’invitation',
      failed: 'L’invitation n’a pas pu être chargée. Vérifiez votre connexion.',
      busy: 'Beaucoup de monde ouvre cette invitation en ce moment. Réessayez dans un instant.',
      retry: 'Réessayer',
      logoAlt: (title: string) => `Logo de ${title}`,
      programme: 'Programme',
      practical: 'Infos pratiques',
      practicalKinds: {
        dress: 'Tenue',
        stay: 'Hébergement',
        travel: 'Venir, se garer',
        kids: 'Enfants',
        gifts: 'Liste, cagnotte',
      },
      menu: 'Au menu',
      openLink: 'Ouvrir le lien',
      addressAfterReply: (maybe: boolean) =>
        maybe
          ? 'L’adresse s’affiche quand vous répondez «\u00a0Je viens\u00a0» ou «\u00a0Peut-être\u00a0».'
          : 'L’adresse s’affiche quand vous répondez «\u00a0Je viens\u00a0».',
    },
    host: {
      crumb: 'Invitations',
      title: 'Invitations',
      formTitle: 'Le texte',
      titleLabel: 'Titre',
      titleHint: (name: string) => `défaut\u00a0: ${name}`,
      venueLabel: 'Lieu',
      addressLabel: 'Adresse',
      addressHint: '2 lignes',
      addressWarning:
        'Toute personne qui a le lien de l’invitation voit cette adresse jusqu’à la fin de la soirée.',
      messageLabel: 'Votre mot',
      messageCount: (count: number, max: number) => `${count} / ${max}`,
      lineCount: (count: number, max: number) => `${count} / ${max} lignes`,
      languageLabel: 'Langue de l’invitation',
      languageHint: 'libellés fixes seulement',
      linkIntro: 'Une fois activée, l’invitation a un lien et un QR code.',
      activate: 'Activer l’invitation',
      activateNeedsDate: 'Ajoutez la date de la soirée pour pouvoir activer l’invitation.',
      linkLabel: 'Adresse du lien',
      copy: 'Copier',
      copied: 'Lien copié.',
      copyFailed: 'Le navigateur a refusé la copie. Sélectionnez le lien et copiez-le à la main.',
      rotate: 'Changer le lien',
      rotateTitle: 'Changer le lien de l’invitation\u00a0?',
      rotateBody:
        'L’ancien lien et les QR codes déjà imprimés cesseront de marcher. Pensez à réimprimer et à renvoyer le nouveau lien. Le code de la soirée ne change pas.',
      rotateConfirm: 'Changer le lien',
      rotated: 'Nouveau lien. L’ancien ne marche plus.',
      /** The bar's menu of rarer acts (spec 54, 5.9). */
      more: 'Plus',
      cancelParty: 'Annuler la fête',
      cancelTitle: 'Annuler la fête ?',
      cancelBody:
        'Les invités qui ouvrent le lien voient « La fête est annulée ». La page reste en ligne, mais les réponses se ferment ; chacun peut encore lire ou effacer sa réponse.',
      cancelMailNone: 'Personne ne sera prévenu par e-mail : aucun invité n’a laissé d’adresse.',
      cancelMailOne: '1 invité sera prévenu par e-mail.',
      cancelMail: (count: number) => `${count} invités seront prévenus par e-mail.`,
      cancelConfirm: 'Annuler la fête',
      cancelDone: 'Fête annulée. Les réponses sont closes.',
      cancelledStatus: 'La fête est annulée. Les réponses sont closes.',
      restoreParty: 'Rétablir',
      restoreTitle: 'Rétablir la fête ?',
      restoreBody:
        'La page de l’invitation redevient celle d’une fête qui a lieu. Les réponses restent closes : rouvrez-les depuis la page Réponses si vous le souhaitez.',
      restoreMailNone: 'Personne ne sera prévenu par e-mail.',
      restoreMailOne: '1 invité prévenu de l’annulation recevra un e-mail.',
      restoreMail: (count: number) =>
        `${count} invités prévenus de l’annulation recevront un e-mail.`,
      cancelMailInviteOff:
        'L’invitation est désactivée : la page répond « introuvable » et personne ne sera prévenu par e-mail. L’annulation s’affichera si vous la réactivez.',
      restoreMailInviteOff: 'L’invitation est désactivée : personne ne sera prévenu par e-mail.',
      mailsOff:
        'L’envoi d’e-mails aux invités est coupé pour cette soirée : personne ne sera prévenu par e-mail.',
      mailNoRelay:
        'Cette installation ne peut pas envoyer d’e-mails : personne ne sera prévenu par e-mail.',
      mailNoStart: 'L’invitation n’a pas de date : personne ne sera prévenu par e-mail.',
      restoreMailBegun: 'La fête a déjà commencé : personne ne sera prévenu du rétablissement.',
      mailUnknown: 'Impossible de vérifier combien d’invités seront prévenus par e-mail.',
      restoreConfirm: 'Rétablir la fête',
      restoreDone: 'Fête rétablie.',
      disable: 'Désactiver',
      disabled:
        'Invitation désactivée. La page répond «\u00a0introuvable\u00a0»\u00a0; la réactiver redonne le même lien.',
      enabled: 'Invitation activée. Le lien et le QR code existent.',
      openNote:
        'Dès que vous ouvrez la soirée, même pour un essai, la page de l’invitation affiche le bouton pour rejoindre le mur.',
      formatsLabel: 'Formats de l’invitation',
      tabPrint: 'Carte imprimée',
      tabImage: 'Image à partager',
      tabEmail: 'E-mail',
      locked: 'Ajoutez la date et activez l’invitation pour la partager.',
      nonexistentHour:
        'Cette heure n’existe pas ce jour-là dans ce fuseau (passage à l’heure d’été). Choisissez-en une autre.',
      loadFailed: 'Les invitations n’ont pas pu être chargées.',
      ownerOnly: 'Seul le propriétaire de l’évènement écrit l’invitation.',
      printFormatLegend: 'Format',
      printFormatCard: 'Carte A6 · 4 par A4',
      printFormatA5: 'A5 · 2 par A4',
      shortLabel: 'Mot sur la carte',
      shortCount: (count: number, max: number) => `${count} / ${max}`,
      shortAuto: 'auto',
      /* Spec 46: the circled word of the Cahier Seyès card, and what a card gives up to keep every text at 7 pt. */
      circledLegend: 'Mot entouré',
      circledHint:
        'Le mot que le stylo entoure sur la carte Cahier Seyès\u00a0: un mot du petit mot.',
      circledAuto: 'Automatique',
      /* Spec 46 (Ronéo): the stamp's choice. */
      stampLegend: 'Tampon',
      stampHint:
        'Le tampon de la carte Ronéo. « Gratuit » est une affirmation : choisissez-le seulement si l’entrée l’est.',
      /* Spec 46 (Bocal and Cuvée): the eco mode and the collar. */
      ecoLegend: 'Mode éco',
      ecoLabel: 'Imprimer le vichy en trame à 25\u00a0%',
      ecoHint: 'Le chapeau de vichy reste lisible et l’encre baisse d’un cran.',
      collarLegend: 'Collerette',
      collarLine: 'Filet',
      collarFull: 'Pleine',
      collarHint:
        'La collerette de la carte Cuvée\u00a0: un simple filet, ou un aplat de couleur (encre élevée).',
      degradedDress:
        'Pour que tout tienne en 7 pt au moins sur ce dessin, la ligne «\u00a0tenue\u00a0» est retirée.',
      degradedProgramme:
        'Pour que tout tienne en 7 pt au moins sur ce dessin, le programme est retiré.',
      degradedWord:
        'Pour que tout tienne en 7 pt au moins sur ce dessin, le petit mot est raccourci.',
      degradedTooLong:
        'Ce dessin n’a pas la place\u00a0: raccourcissez le titre, le lieu ou l’adresse.',
      degradedHousehold: (name: string) =>
        `Le nom de foyer «\u00a0${name}\u00a0» est trop long pour ce dessin\u00a0: raccourcissez-le, ou choisissez un autre dessin.`,
      shortHint: 'Le mot complet est sur la page de l’invitation.',
      shortReset: 'Revenir au mot automatique',
      printA5Help:
        'Pour l’A5, imprimez depuis Chrome, Edge ou Firefox\u00a0: Safari ne sait pas tourner la feuille.',
      photoHint:
        'La photo reste dans ce navigateur\u00a0: EventSlide ne l’envoie nulle part, et un autre appareil ne la verra pas.',
      photoNotKept:
        'La photo n’a pas pu être gardée sur cet appareil\u00a0: elle disparaîtra quand vous quitterez la page.',
      printButton: 'Imprimer',
      previewLabel: 'Aperçu de la carte',
      printPerHouseholdLegend: 'Cartes pour les foyers',
      printPerHouseholdFailed: 'La liste des foyers n’a pas pu être lue.',
      printPerHouseholdStale:
        'La liste des foyers n’a pas pu être relue\u00a0: rien n’est imprimé. Vérifiez votre connexion puis réessayez.',
      printHouseholdQrAlt: (name: string) => `Code QR du lien personnel de ${name}`,
      printPerHousehold: 'Une carte par foyer',
      printPerHouseholdHint: (households: number, sheets: number) =>
        `${households} ${t.count(households, { one: 'carte', other: 'cartes' })} à imprimer, sur ${sheets} ${t.count(sheets, { one: 'feuille', other: 'feuilles' })}. Le nom du foyer est sur la carte.`,
      printPerHouseholdPrivacy:
        'Le QR de chaque carte ouvre le lien personnel de son foyer\u00a0: remettez la carte à ce foyer seulement. Le lien secret n’est écrit nulle part en clair.',
      printPerHouseholdPreview:
        'L’aperçu montre la première feuille\u00a0; l’impression les contient toutes.',
      printHelp:
        'Dans la fenêtre d’impression, choisissez une échelle de 100\u00a0% et aucune marge. L’adresse est imprimée sur la carte\u00a0: ne la donnez qu’aux invités que vous avez choisis.',
      lookTitle: 'L’apparence',
      moreTitle: 'Adresse, mot et langue',
      moreAddress: 'adresse',
      moreMessage: 'mot',
      photoNone: 'aucune',
      photoChosen: 'photo choisie',
      colourMore: 'Plus de couleurs',
      colourAll: 'Toutes les couleurs',
      sharePanelTitle: 'Partager et imprimer',
      entryShareSummary: 'Carte, image, e-mail, page de l’invité',
      shareLocked: 'Ajoutez la date et activez l’invitation pour pouvoir partager et imprimer.',
      repliesSummary: (until: string | null, options: number) =>
        `${until === null ? 'Demandées' : `Demandées jusqu’au ${until}`}\u00a0·\u00a0${options} ${options === 1 ? 'option' : 'options'}`,
      fieldProblem: (field: string, message: string) => `${field}\u00a0: ${message}`,
      practicalTitle: 'Infos pratiques',
      practicalNone: 'aucune',
      practicalHint:
        'Ce que les invités demandent souvent\u00a0: la tenue, où dormir, comment venir. Six blocs au plus, dans l’ordre de votre choix.',
      practicalAdd: 'Ajouter un bloc',
      practicalKinds: {
        dress: 'Tenue',
        stay: 'Hébergement',
        travel: 'Venir, se garer',
        kids: 'Enfants',
        gifts: 'Liste, cagnotte',
        other: 'Autre',
      },
      practicalTitleLabel: 'Titre du bloc',
      practicalTextLabel: 'Texte',
      practicalUrlLabel: 'Lien',
      practicalUrlHint: 'Facultatif. Une adresse qui commence par https://',
      practicalUp: (name: string) => `Monter «\u00a0${name}\u00a0»`,
      practicalDown: (name: string) => `Descendre «\u00a0${name}\u00a0»`,
      practicalRemove: (name: string) => `Retirer «\u00a0${name}\u00a0»`,
      practicalFull: 'Six blocs au plus.',
      practicalWarning:
        'Ces blocs sont montrés à toute personne qui a le lien, même quand l’adresse est réservée à ceux qui viennent.',
      addressAfterReplyLabel:
        'Montrer l’adresse seulement à ceux qui répondent «\u00a0Je viens\u00a0»',
      addressAfterReplyHint:
        'Le nom du lieu reste visible. Une fois les réponses closes, l’adresse est montrée à tous. L’e-mail et la carte imprimée la gardent.',
      addressAfterReplyNeedsReplies: 'Activez d’abord les réponses des invités.',
      repliesUnavailable: 'Réglages non chargés',
      statusOn: 'Invitation active',
      statusOff: 'Invitation désactivée',
      statusBarLabel: 'Lien de l’invitation',
      saving: 'Enregistrement…',
      savedAuto: 'Enregistré',
      saveFailed: 'La dernière modification n’a pas été enregistrée.',
      saveRetry: 'Réessayer',
      leaveWarning:
        'Des modifications de l’invitation ne sont pas encore enregistrées. Quitter la page\u00a0?',
      lockedTitle: 'Votre invitation n’est pas encore prête',
      lockedStepDate: 'Ajouter la date de la soirée',
      lockedStepActivate: 'Activer l’invitation',
      lockedDateFocus: 'Saisir la date',
      tabGuest: 'Page de l’invité',
      guestStateLegend: 'Moment',
      guestStateUpcoming: 'Avant la soirée',
      guestStateJoinable: 'Pendant',
      guestStateOver: 'Après',
      guestHelp:
        'Ce que voit un invité qui scanne le QR code ou ouvre le lien. Le soir même, la page mène au mur photo.',
      guestOpen: 'Ouvrir la page',
      guestCopy: 'Copier le lien',
      guestPreviewLabel: 'Aperçu de la page de l’invité',
      previewEnlarge: 'Voir l’aperçu en grand',
      previewClose: 'Fermer l’aperçu',
      lookLocked:
        'Le modèle, la couleur et la photo se règlent ici dès que l’invitation est prête.',
    },
    image: {
      sameLook:
        'Le modèle, la couleur et la photo se règlent sur l’écran de la carte, dans «\u00a0L’apparence\u00a0».',
      formatLegend: 'Format',
      formatSquare: 'Carré',
      formatStory: 'Story',
      addressLegend: 'Adresse sur l’image',
      addressLabel: 'Montrer l’adresse',
      addressHint:
        'Une story est vue par tous vos abonnés\u00a0: sans adresse, seuls ceux qui ont le lien la verront.',
      textLabel: 'Texte qui accompagne l’image',
      textNote: 'cette fois seulement',
      share: 'Partager',
      download: 'Télécharger l’image',
      copy: 'Copier le texte',
      rendering: 'Préparation de l’image…',
      copied: 'Texte copié.',
      copiedBeforeShare:
        'Texte copié\u00a0: collez-le sous l’image si l’application ne l’a pas repris.',
      copyFailed: 'Le texte n’a pas pu être copié\u00a0: sélectionnez-le dans le champ.',
      renderFailed: 'L’image n’a pas pu être produite sur cet appareil.',
      retry: 'Réessayer',
      revertText: 'Revenir au texte automatique',
      downloaded: 'Image téléchargée.',
      shareFailed:
        'Le partage n’a pas abouti\u00a0: téléchargez l’image et envoyez-la depuis votre téléphone.',
      previewLabel: 'Aperçu de l’image',
      help: 'Sur téléphone, «\u00a0Partager\u00a0» ouvre WhatsApp, Instagram, Messages… avec l’image et le texte. Le texte est aussi copié, au cas où l’application l’oublierait.',
      fileName: 'invitation',
    },
    email: {
      subjectLabel: 'Objet',
      bodyLabel: 'Message',
      bodyNote: 'cette fois seulement',
      counter: (length: number, max: number) =>
        `Lien mailto\u00a0: ${length} / ${max} caractères encodés`,
      counterCut: 'mot coupé, la fin renvoie à la page',
      open: 'Ouvrir dans ma messagerie',
      copy: 'Copier le texte',
      copied: 'Texte copié.',
      copyFailed: 'Le texte n’a pas pu être copié\u00a0: sélectionnez-le dans le champ.',
      download: 'Télécharger l’image',
      rendering: 'Préparation de l’image…',
      renderFailed: 'L’image n’a pas pu être produite sur cet appareil.',
      retry: 'Réessayer',
      revertText: 'Revenir au texte automatique',
      size: (kilobytes: number) => `${kilobytes} Ko`,
      bccAdvice:
        'Mettez vos invités en copie cachée (Cci) pour ne pas partager leurs adresses entre eux. EventSlide n’envoie rien et ne garde aucune adresse.',
      previewLabel: 'Aperçu du message',
      previewHeader: 'Nouveau message',
      previewTo: 'À',
      previewToValue: 'vous-même',
      previewBcc: 'Cci',
      previewBccValue: 'vos invités',
      attachmentNote: '(si vous la joignez)',
      fileName: 'invitation',
    },
    card: {
      eyebrow: 'Invitation',
      more: 'Tous les détails sur la page de l’invitation.',
      link: (link: string) => `Infos et mur photo\u00a0: ${link}`,
      entry: 'Entrée\u00a0: vous',
      hourLabel: 'Heure',
      placeLabel: 'Lieu',
      stubLine: 'Tous les détails, et le soir même le mur photo.',
      startLabel: 'Début',
      endLabel: 'Fin',
      storyTop: 'Vous êtes invité·e',
      /* Spec 46 (Cahier Seyès): the words of the invitation cards. */
      subject: 'Sujet\u00a0:',
      replyBefore: 'Réponse avant',
      noted: 'À noter',
      stampVenez: 'Venez nombreux',
      stampFree: 'Gratuit',
      programme: 'Au programme\u00a0:',
      forHousehold: 'Pour\u00a0: ',
      /* Spec 46 (Carnet de bal): the programme's title and the last line of the dance card. */
      eveningProgramme: 'Au programme de la soirée',
      dance: 'Votre danse\u00a0:',
      /* Spec 46 (Bocal and Cuvée): the jar's and the bottle's mentions. */
      jarOccasions:
        'Crémaillère, Anniversaire, Fête, Soirée, Réunion, Pot, Repas, Brunch, Barbecue, Cuvée',
      jarDefault: 'Fête maison',
      jarMadeOn: 'Mis en fête le',
      jarEatAt: 'À consommer sans modération chez',
      jarEatSoon: 'À consommer sans modération bientôt',
      jarAddressSoon: 'l’adresse suit',
      jarContains: 'Contient\u00a0: des amis',
      jarContainsMore: 'Contient\u00a0: des amis et de la bonne humeur',
      jarComposition: 'Composition\u00a0:',
      jarDress: 'Tenue conseillée\u00a0:',
      jarAdvice: 'Conseil du pot\u00a0:',
      jarOpen: 'À ouvrir sans attendre\u00a0:',
      cuveeCollar: 'Mis en fête à la propriété',
      cuveeVintage: 'Millésime',
      cuveeAppellation: 'Appellation Soirée Contrôlée',
      cuveeContent: 'Teneur en bons moments\u00a0: 100\u00a0%',
      cuveeClean: 'Sans conservateur. Contient des fous rires.',
      cuveeTasting: 'Notes de dégustation\u00a0:',
      cuveeLater: 'Le lieu et l’heure suivent.',
      dress: 'Tenue\u00a0: ',
      replyLink: 'Répondre\u00a0: ',
      detailsLink: 'Détails\u00a0: ',
      infos: 'Infos et mur photo',
      shareIntro: (title: string) => `${title}\u00a0: vous êtes invité·e.`,
      mailHello: 'Bonjour,',
      mailIntro: (title: string) => `${title}, et vous êtes invité·e.`,
      whenLabel: 'Quand',
      whereLabel: 'Où',
      mailDetails: 'Tous les détails, et le soir même le mur photo de la fête\u00a0:',
      mailSubject: (title: string, day: string) => `Invitation\u00a0: ${title}, ${day}`,
      mailMore: '(suite sur la page de l’invitation)',
    },
  },

  /**
   * The menu of one event (`eventLayout/`): the three moments, one entry per subject, the phone's
   * tab bar, and the few words of the pages that only exist because the event page was cut up.
   */
  /**
   * The guests' replies on the invitation's page (spec 30): the guest's block. Read in the
   * invitation's language, like the rest of the page. The host's panel and page come with their own
   * namespaces in later pull requests.
   */
  rsvp: {
    guest: {
      title: 'Serez-vous là\u00a0?',
      deadline: (day: string) => `Merci de répondre avant le ${day}.`,
      yes: 'Je viens',
      maybe: 'Peut-être',
      no: 'Je ne peux pas',
      nameLabel: 'Votre prénom et nom',
      namePlaceholder: 'Pour que l’organisateur vous reconnaisse',
      howManyLabel: 'Combien serez-vous\u00a0?',
      howManyHint: (max: number) => `vous compris, ${max} au plus`,
      adults: 'Adultes',
      people: 'Personnes',
      kids: 'Enfants',
      kidsHint: 'moins de 12 ans',
      less: 'Moins',
      more: 'Plus',
      dietLabel: 'Allergies ou régime',
      dietHint: 'facultatif, vu seulement par l’organisateur',
      dietPlaceholder: 'Ex. sans gluten',
      messageLabel: 'Un mot pour l’organisateur',
      optional: 'facultatif',
      send: 'Envoyer ma réponse',
      save: 'Enregistrer mes changements',
      cancel: 'Annuler',
      notice:
        'Votre réponse n’est vue que par l’organisateur. Elle est effacée au plus tard deux mois après la fête (ou après le dernier changement de sa date, s’il est plus tard). Vous pouvez la modifier ou la supprimer avec votre lien.',
      showNameLabel: 'Montrer mon prénom aux autres invités',
      mailLabel: 'Recevoir mon lien et les nouvelles de la fête par e-mail',
      mailAddressLabel: 'Votre adresse e-mail',
      mailHint:
        'Un e-mail avec votre lien part tout de suite. L’organisateur ne voit jamais votre adresse, et chaque e-mail permet de ne plus rien recevoir en un clic.',
      mailHeld: (masked: string) => `Les e-mails de cette fête partent à ${masked}.`,
      mailChangeLabel: 'Une autre adresse',
      mailStopLabel: 'Ne plus recevoir d’e-mails pour cette fête',
      recoverAsk: 'Vous avez déjà répondu ? Recevoir mon lien',
      recoverLabel: 'L’adresse e-mail donnée avec votre réponse',
      recoverSend: 'Recevoir mon lien',
      recoverDone: 'Si cette adresse a été donnée avec une réponse, un e-mail part.',
      recoverBusy: 'Trop de demandes pour le moment. Réessayez plus tard.',
      recoverFailed: 'La demande n’a pas pu partir. Réessayez.',
      recoverExpired: 'Ce lien n’est plus valable. Demandez-en un nouveau.',
      recoverOpenFailed: 'Le lien n’a pas pu être ouvert : la connexion a échoué. Réessayez.',
      recoverRetry: 'Réessayer',
      recoverEmpty: 'Saisissez l’adresse donnée avec votre réponse.',
      mailSent: (masked: string) => `Un e-mail avec votre lien part à ${masked}.`,
      noticeNames:
        'Votre réponse est vue par l’organisateur. Seul votre prénom peut être montré à toute personne qui a le lien de l’invitation, si vous cochez la case. Elle est effacée au plus tard deux mois après la fête (ou après le dernier changement de sa date, s’il est plus tard). Vous pouvez la modifier ou la supprimer avec votre lien.',
      noticeCount:
        'Votre réponse est vue par l’organisateur. Le nombre de personnes qui viennent est montré à toute personne qui a le lien de l’invitation. Elle est effacée au plus tard deux mois après la fête (ou après le dernier changement de sa date, s’il est plus tard). Vous pouvez la modifier ou la supprimer avec votre lien.',
      showNameShown: (first: string) =>
        `Sera montré\u00a0: «\u00a0${first}\u00a0» (le premier mot de votre nom)`,
      recapShowName: 'Votre prénom est montré aux autres invités',
      doneYes: (first: string) => `C’est noté, ${first}`,
      doneMaybe: 'Noté\u00a0: peut-être',
      doneNo: (first: string) => `Dommage, ${first}`,
      maybeSub: 'L’organisateur compte sur une réponse ferme avant la fête.',
      noSub:
        'L’organisateur a bien reçu votre réponse. Vous pouvez changer d’avis tant que les réponses sont ouvertes.',
      recapYes: 'Vous venez',
      recapMaybe: 'Peut-être',
      person: { one: 'personne', other: 'personnes' },
      child: { one: 'enfant', other: 'enfants' },
      recapKids: (count: number, label: string) => `dont ${count} ${label}`,
      proofCountOne: '1 personne a dit oui',
      proofCount: (count: number) => `${count} personnes ont dit oui`,
      proofNameOne: (name: string) => `${name} vient`,
      proofNames: (names: string) => `${names} viennent`,
      proofNamesAndOne: (names: string) => `${names} et 1 autre viennent`,
      proofNamesAndMany: (names: string, others: number) => `${names} et ${others} autres viennent`,
      recapNo: 'Vous ne venez pas',
      recapDiet: (diet: string) => `Régime\u00a0: ${diet}`,
      recapMessage: (message: string) => `Votre mot\u00a0: ${message}`,
      edit: 'Modifier ma réponse',
      delete: 'Supprimer ma réponse',
      deleteAsk: 'Supprimer ma réponse\u00a0?',
      deleteSub:
        'L’organisateur ne la verra plus. Vous pourrez répondre à nouveau tant que les réponses sont ouvertes.',
      deleteYes: 'Oui, supprimer',
      deleted: 'Votre réponse est supprimée.',
      linkTitle: 'Pour modifier depuis un autre appareil',
      copy: 'Copier',
      copied: 'Lien copié',
      closedTitle: 'Les réponses sont closes',
      closedSub: 'Un changement\u00a0? Prévenez l’organisateur directement.',
      earlier: (summary: string) => `Vous aviez répondu\u00a0: ${summary}`,
      failed: 'La réponse n’a pas pu être envoyée. Vérifiez votre connexion et réessayez.',
      busy: 'Beaucoup de monde répond en ce moment. Réessayez dans un instant.',
      householdGreeting: (name: string) => `Bonjour ${name}`,
      householdPlaces: (n: number) =>
        n === 1 ? 'Une place prévue pour vous' : `${n} places prévues pour vous`,
      householdFailed:
        'Le lien de votre foyer n’a pas pu être lu. Vérifiez votre connexion puis réessayez.',
      householdRetry: 'Réessayer',
      householdIncomplete:
        'Ce lien de foyer est incomplet\u00a0: il a sans doute été coupé en route. Copiez-le en entier, ou demandez-le à l’organisateur.',
      householdNotYours: 'Ce n’est pas votre foyer\u00a0?',
      replyNotYours: 'Ce n’est pas votre réponse\u00a0?',
      olderReply: (name: string) =>
        `Cet appareil garde aussi une réponse enregistrée sous le nom «\u00a0${name}\u00a0».`,
      olderReplyDelete: 'Supprimer cette réponse',
      householdGone:
        'Ce lien de foyer ne fonctionne plus. Demandez-en un nouveau à l’organisateur, ou répondez ci-dessous.',
      forgotten:
        'Cet appareil ne retrouve plus votre réponse\u00a0: elle a été supprimée ou le lien a changé.',
      companionsLabel: 'Prénoms de ceux qui viennent avec vous',
      companionLabel: (n: number) => `Accompagnant ${n}`,
      companionPlaceholder: 'Prénom',
      you: 'Vous',
      personLabel: (n: number) => `Personne ${n}`,
      peopleLabel: 'Prénoms et menus',
      firstNameLabel: 'Votre prénom',
      householdNameHint: (name: string) => `Sans prénom, la réponse est au nom de ${name}.`,
      mealPick: 'Choisir un menu',
      myMeal: 'Votre menu',
      mealsLabel: 'Menus',
      mealFor: (who: string) => `Menu de ${who}`,
      personFallback: (n: number) => `personne ${n}`,
      answerPick: 'Choisir',
      recapCompanions: (names: string) => `Avec vous\u00a0: ${names}`,
      recapMeals: (meals: string) => `Menus\u00a0: ${meals}`,
      recapAnswer: (label: string, value: string) => `${label}\u00a0: ${value}`,
      recapAsked: (question: string, value: string) => `${question} ${value}`,
      momentsLabel: 'À quels moments serez-vous là\u00a0?',
      momentsHint: 'au moins un',
      recapMoments: (moments: string) => `Moments\u00a0: ${moments}`,
      momentsGone: 'Le moment que vous aviez choisi n’existe plus\u00a0: choisissez-en un.',
      fullTitle: 'C’est complet',
      fullSub:
        'Il n’y a plus de place. Vous pouvez vous inscrire sur la liste d’attente\u00a0: l’organisateur vous prévient si une place se libère.',
      waitlistJoin: 'M’inscrire sur la liste d’attente',
      doneWaitlist: 'Vous êtes sur la liste d’attente',
      waitlistSub:
        'L’organisateur vous prévient si une place se libère. Vous pouvez changer d’avis tant que les réponses sont ouvertes.',
      recapWaitlist: 'Sur la liste d’attente',
      limitedPlaces: 'Places limitées.',
      stayWaitlist:
        'Vous restez sur la liste d’attente tant que l’organisateur ne vous a pas fait passer.',
      stayWaitlistChoice: 'Rester sur la liste d’attente',
      trap: 'Ne pas remplir ce champ',
      tooLarge: 'Votre réponse est trop longue pour être envoyée. Raccourcissez vos textes.',
    },
    host: {
      absentNote: 'Laisser les absents écrire un mot au livre d’or',
      absentNoteHint:
        'Un invité qui répond non peut laisser un mot, qui passe par la modération du livre d’or. Le livre d’or doit être ouvert.',
      title: 'Réponses des invités',
      stateOff: 'Non demandées',
      stateOpen: 'Demandées',
      stateClosed: 'Fermées',
      needsInvite:
        'Enregistrez d’abord l’invitation (titre et date)\u00a0: les réponses se demandent sur sa page.',
      askLabel: 'Demander une réponse',
      askHint: 'Le bloc «\u00a0Serez-vous là\u00a0?\u00a0» apparaît sur la page de l’invitation.',
      deadlineLabel: 'Date limite',
      deadlineHint:
        'Affichée aux invités. Les réponses restent ouvertes jusqu’à la fin de ce jour, puis se ferment\u00a0: changez la date pour les rouvrir.',
      deadlineClear: 'Retirer la date limite',
      closeAction: 'Fermer les réponses',
      reopenAction: 'Rouvrir les réponses',
      closedNote:
        'Fermées\u00a0: la page de l’invitation dit «\u00a0Les réponses sont closes\u00a0».',
      closesOn: (date: string) =>
        `Sans date limite, les réponses se ferment au début de la fête, le ${date}.`,
      erasedOn: (date: string) => `Les réponses seront effacées le ${date}.`,
      offNote: 'Les invités voient la carte sans formulaire de réponse.',
      presetPartyNote: 'peut-être, nombre de personnes',
      presetWeddingNote: 'menus, prénoms',
      presetCustomNote: 'vos choix',
      essentialsTitle: 'L’essentiel',
      moreOptionsTitle: 'Plus d’options',
      groupMeals: 'Repas et accompagnants',
      groupPlaces: 'Places et visibilité',
      groupAbsent: 'Mot des absents',
      groupData: 'Vos données et celles des invités',
      summaryCompanions: 'prénoms',
      summaryMeals: (count: number) => `${count} menus`,
      summaryNone: 'non',
      summaryOneMoment: 'un seul',
      summaryNoLimit: 'sans limite',
      summaryPlaces: (count: number) =>
        `${count} ${t.count(count, { one: 'place', other: 'places' })}`,
      summaryNothingShown: 'rien de visible',
      summaryCountShown: 'nombre visible',
      summaryNamesShown: 'prénoms visibles',
      summaryYes: 'oui',
      summaryNo: 'non',
      summaryMore: 'en savoir plus',
      presetLabel: 'Type de fête',
      presetParty: 'Fête',
      presetWedding: 'Mariage',
      presetCustom: 'Sur mesure',
      presetHint:
        'Un mariage ne propose pas «\u00a0Peut-être\u00a0», accepte 6 personnes par réponse et demande le prénom des accompagnants\u00a0; une fête, l’inverse.',
      maybeLabel: 'Proposer «\u00a0Peut-être\u00a0»',
      maybeHint: 'Pratique pour un anniversaire, souvent retiré pour un mariage.',
      sizeLabel: 'Nombre de personnes',
      sizeHint: 'L’invité dit combien il vient, lui compris.',
      sizeMax: 'Au plus',
      sizeUnit: 'par réponse',
      sizeRange: (min: number, max: number) => `Entre ${min} et ${max}`,
      kidsLabel: 'Compter les enfants à part',
      kidsHint: 'Utile pour le traiteur et les menus enfants.',
      dietLabel: 'Allergies et régimes',
      dietHint:
        'Texte libre facultatif. Donnée de santé\u00a0: vue par vous seul, effacée avec les réponses.',
      saving: 'Enregistrement…',
      saved: 'Enregistré',
      retry: 'Réessayer',
      loadFailed: 'Les réglages des réponses n’ont pas pu être chargés.',
      fewTitle: 'Pourquoi si peu d’obligatoire',
      few: 'Le prénom et la réponse suffisent. Chaque champ en plus fait perdre des réponses\u00a0: les questions viennent après le «\u00a0oui\u00a0», sur le même écran.',
      noContactTitle: 'Aucune adresse, aucun numéro',
      noContact:
        'EventSlide n’envoie ni e-mail ni SMS. L’invité garde son lien privé\u00a0; vous relancez depuis vos propres applications.',
      erasedTitle: 'Effacées après la fête',
      erased:
        'Les réponses disparaissent 30 jours après que la soirée est fermée, ou 60 jours après son début (ou après le dernier changement de sa date, s’il est plus tard). Exportez-les avant.',
      previewName: 'Camille',
      archived: 'L’évènement est archivé\u00a0: les réglages ne peuvent plus changer.',
      openUntil: (day: string) => `Réponses ouvertes jusqu’au ${day} inclus.`,
      closedByDate: 'Fermées par la date limite\u00a0: changez-la pour rouvrir les réponses.',
      reopenNeedsDate: 'La date limite est passée\u00a0: changez-la pour pouvoir rouvrir.',
      stateFull: 'Complet',
      companionsLabel: 'Prénoms des accompagnants',
      companionsHint: 'L’invité note le prénom de chaque personne qui vient avec lui.',
      companionsNeedSize:
        'Les prénoms se demandent pour chaque personne en plus de l’invité\u00a0: activez aussi le nombre de personnes.',
      visibilityLabel: 'Qui vient',
      visibilityHint:
        'Ce que la page de l’invitation dit des réponses, à toute personne qui a le lien. Jamais les «\u00a0non\u00a0», les «\u00a0peut-être\u00a0», les mots ni les régimes. Sur une petite fête, le nombre peut révéler la réponse d’une seule personne. Quitter «\u00a0prénoms\u00a0» retire les cases cochées\u00a0: les invités devront cocher à nouveau.',
      visibilityOff: 'Rien',
      visibilityCount: 'Le nombre de personnes qui viennent',
      visibilityNames: 'Le nombre, et les prénoms de ceux qui acceptent',
      mealsLabel: 'Menus au choix',
      mealsHint: 'Un menu par personne, demandé seulement à ceux qui viennent.',
      mealsOptionsLabel: 'Les menus',
      mealsOptionsHint: 'Un par ligne, de 2 à 6.',
      questionsTitle: 'Vos questions',
      questionsHint:
        'Trois au plus, posées à ceux qui répondent «\u00a0oui\u00a0» ou «\u00a0peut-être\u00a0». Retirer une question n’efface pas les réponses déjà données.',
      questionAdd: 'Ajouter une question',
      questionLabelLabel: 'La question',
      questionKindLabel: 'Type de réponse',
      questionKindText: 'Texte libre',
      questionKindChoice: 'Choix',
      questionOptionsLabel: 'Les choix',
      questionOptionsHint: 'Un par ligne, de 2 à 6.',
      questionRemove: (label: string) => `Retirer la question «\u00a0${label}\u00a0»`,
      questionConfirm: 'Ajouter la question',
      questionsFull: 'Trois questions au plus.',
      momentsTitle: 'Plusieurs moments',
      momentsHint:
        'Par exemple un brunch et une soirée. Quatre au plus. Chaque invité coche les moments où il sera\u00a0; un foyer peut n’être invité qu’à certains. Retirer un moment retire les choix des invités pour celui-ci.',
      momentAdd: 'Ajouter un moment',
      momentLabelLabel: (n: number) => `Moment ${n}`,
      momentPlaceholder: 'Ex. Brunch du dimanche',
      momentRemove: (label: string) => `Retirer le moment «\u00a0${label}\u00a0»`,
      momentsFull: 'Quatre moments au plus.',
      momentRemoveTitle: (label: string) => `Retirer le moment «\u00a0${label}\u00a0»\u00a0?`,
      momentRemoveBody: (count: number) =>
        count === 0
          ? 'Aucune réponse n’a choisi ce moment. Pour corriger un nom, renommez le moment plutôt que de le retirer.'
          : `${count} ${count === 1 ? 'réponse a' : 'réponses ont'} choisi ce moment et perdront ce choix. Pour corriger un nom, renommez le moment plutôt que de le retirer.`,
      momentRemoveUnknown:
        'Les réponses déjà données pour ce moment perdront ce choix. Pour corriger un nom, renommez le moment plutôt que de le retirer.',
      momentRemoveYes: 'Retirer le moment',
      momentDayLabel: 'Jour',
      momentDaySame: 'Le jour de la fête',
      momentDayAfter: (n: number) => (n === 1 ? 'Le lendemain' : `${n} jours après`),
      momentTimeLabel: 'Heure',
      momentPlaceLabel: 'Lieu',
      momentPlaceHint: 'Le nom du lieu, montré à tous les invités.',
      capacityLabel: 'Places limitées',
      capacityHint:
        'Au-delà du nombre de personnes fixé, un «\u00a0oui\u00a0» va sur la liste d’attente et vous la promouvez à la main. Vos propres ajouts ne sont pas limités.',
      capacityField: 'Personnes au plus',
      capacityFieldHint: 'de 1 à 2000, enfants compris',
      presetConfirmTitle: 'Remplacer vos réglages\u00a0?',
      presetConfirm: (kind: string) =>
        `Vos choix de «\u00a0Peut-être\u00a0», de nombre de personnes, d’enfants et de prénoms des accompagnants seront remplacés par ceux d’${kind}.`,
      presetConfirmYes: 'Remplacer',
      presetKindParty: 'une fête',
      presetKindWedding: 'un mariage',
    },
    /** The host's replies page (spec 30, lot 1). */
    absent: {
      offer: 'Laisser un mot au livre d’or',
      title: 'Un mot au livre d’or',
      hint: 'Votre mot est signé de votre prénom et passe par la modération de l’évènement avant d’être lu.',
      label: 'Votre mot',
      signatureLabel: 'Signé',
      signatureHint:
        'Votre prénom, que vous pouvez changer. Videz le champ pour signer «\u00a0Un invité absent\u00a0».',
      anonymous: 'Un invité absent',
      send: 'Envoyer mon mot',
      sent: 'Merci, votre mot est envoyé.',
      sentSub: 'Il sera lu par l’organisateur.',
      unavailable: 'Le livre d’or n’accepte plus de mot pour le moment.',
      already: 'Vous avez déjà laissé un mot.',
    },
    digest: {
      label: 'Recevoir un résumé par e-mail (au plus un par jour)',
      hint: 'Les chiffres seulement, jamais le nom d’un invité.',
      offByAccount: 'Vous avez coupé les e-mails des réponses dans Sécurité et e-mails.',
      failed: 'Le choix n’a pas pu être enregistré. Réessayez dans un instant.',
    },
    push: {
      // What the service worker shows (it has no locale table of its own: `lib/push/pushNotice.ts` holds the
      // same words, and a test holds the two together).
      noticeOne: 'Une nouvelle réponse',
      noticeMany: (count: number) => `${count}\u00a0nouvelles réponses`,
      noticeSome: 'De nouvelles réponses',
      label: 'Notification du navigateur',
      hint: 'Ce navigateur vous prévient quand des réponses arrivent, sans dire qui a répondu ni quoi.',
      unsupported: 'Ce navigateur ne sait pas afficher de notifications.',
      addToHomeScreen:
        'Sur iPhone, ajoutez d’abord EventSlide à l’écran d’accueil, puis ouvrez-le depuis son icône : les notifications n’existent que dans l’application installée.',
      denied:
        'Les notifications sont bloquées pour ce site : autorisez-les dans les réglages du navigateur, puis revenez ici.',
      failed: 'La notification n’a pas pu être activée. Réessayez dans un instant.',
      offFailed: 'La notification n’a pas pu être désactivée. Réessayez dans un instant.',
    },
    list: {
      crumb: 'Réponses',
      title: 'Réponses',
      loadFailed: 'Les réponses n’ont pas pu être chargées.',
      retry: 'Réessayer',
      settings: 'Réglages',
      reply: { one: 'réponse', other: 'réponses', zero: 'réponse' },
      person: { one: 'personne', other: 'personnes', zero: 'personne' },
      adult: { one: 'adulte', other: 'adultes', zero: 'adulte' },
      child: { one: 'enfant', other: 'enfants', zero: 'enfant' },
      expected: {
        one: 'personne attendue',
        other: 'personnes attendues',
        zero: 'personne attendue',
      },
      line: { one: 'ligne', other: 'lignes', zero: 'ligne' },
      menuNew: { one: 'nouvelle réponse', other: 'nouvelles réponses', zero: 'nouvelle réponse' },
      deadlineSub: (d: string) => `date limite le ${d}`,
      closedSub: 'réponses fermées',
      tilesLabel: 'Les chiffres',
      tileYes: 'Viennent',
      tileMaybe: 'Peut-être',
      tileNo: 'Ne viennent pas',
      tileMaybeDetail: (replies: string, people: string) => `${replies} · ${people}`,
      adultsKids: (a: string, k: string) => `${a}, ${k}`,
      barSummary: (parts: string) => `Répartition des réponses\u00a0: ${parts}`,
      legendItem: (label: string, count: number, unit: string) =>
        `${label}\u00a0: ${count} ${unit}`,
      barUpTo: (n: number) => `, jusqu’à ${n} avec les «\u00a0peut-être\u00a0»`,
      tabsLabel: 'Filtrer les réponses',
      tabAll: 'Toutes',
      tabYes: 'Viennent',
      tabMaybe: 'Peut-être',
      tabNo: 'Ne viennent pas',
      searchLabel: 'Chercher un nom',
      add: 'Ajouter une réponse',
      export: 'Exporter (tableur)',
      colName: 'Nom',
      colAnswer: 'Réponse',
      colPeople: 'Pers.',
      colDiet: 'Régime',
      colCompanions: 'Avec',
      colMeals: 'Menus',
      colMessage: 'Mot',
      colReceived: 'Reçue',
      answerYes: 'Vient',
      answerMaybe: 'Peut-être',
      answerNo: 'Ne vient pas',
      answerWaitlist: 'Liste d’attente',
      none: '—',
      peopleKids: (a: number, k: number) => `${a} + ${k} enf.`,
      mealCount: (meal: string, count: number) => `${meal}\u00a0×\u00a0${count}`,
      showMore: (n: number) => `Afficher les ${n} autres`,
      rowsOf: (s: number, t: number) => `${s} sur ${t}.`,
      rowsAll: (n: number, w: string) =>
        `${n} ${w}. Une réponse reçue de vive voix\u00a0? «\u00a0Ajouter une réponse\u00a0» en haut du tableau.`,
      noneHere: 'Aucune réponse ici.',
      emptyTitle: 'Aucune réponse pour le moment',
      emptyBody:
        'Les réponses apparaissent ici dès que vos invités répondent, sans recharger la page.',
      emptyOff:
        'Vous ne demandez pas encore de réponse. Activez-les dans les réglages de l’invitation.',
      detailPeople: 'Personnes',
      detailDiet: 'Régime',
      detailCompanions: 'Accompagnants',
      detailMeals: 'Menus',
      detailShowName: 'Prénom montré aux invités',
      detailYes: 'Oui',
      detailMessage: 'Mot',
      detailReceived: 'Reçue',
      sourceOpen: 'lien commun',
      sourceHost: 'saisie par vous',
      sourceHousehold: 'lien du foyer',
      receivedVia: (d: string, s: string) => `${d} · ${s}`,
      edit: 'Modifier',
      remove: 'Supprimer',
      deleteNote:
        'Supprimer sert aux doublons et aux réponses fantaisistes\u00a0: le lien commun n’identifie personne. Le lien privé de l’invité cesse alors de marcher.',
      closeDetail: 'Fermer',
      formAddTitle: 'Ajouter une réponse',
      formEditTitle: 'Modifier la réponse',
      formHint:
        'Le même formulaire que l’invité, rempli par vous\u00a0: pour une réponse reçue au téléphone ou de vive voix. Les limites de places ne vous retiennent pas.',
      formName: 'Nom',
      formAnswer: 'Réponse',
      formAdults: 'Adultes',
      formKids: 'Enfants',
      formDiet: 'Régime ou allergie',
      formCompanion: (n: number) => `Accompagnant ${n}`,
      formMeal: (who: string) => `Menu de ${who}`,
      formQuestionNone: '—',
      formMessage: 'Mot',
      formSave: 'Enregistrer',
      formSaving: 'Enregistrement…',
      deleteTitle: (n: string) => `Supprimer la réponse de ${n}\u00a0?`,
      deleteBody: 'Elle disparaît de la liste et des chiffres. Cette action est définitive.',
      deleteYes: 'Supprimer',
      latestTitle: 'Dernières réponses',
      latestYes: (n: string) => `${n} vient`,
      latestYesMany: (n: string, p: number) => `${n} vient à ${p}`,
      latestMaybe: (n: string) => `${n} viendra peut-être`,
      latestNo: (n: string) => `${n} ne vient pas`,
      notifyTitle: 'Être prévenu',
      notifyApp: 'Pastille dans l’appli',
      notifyAppHint:
        'Le nombre de nouvelles réponses, sur l’entrée «\u00a0Réponses\u00a0» du menu de l’évènement.',
      notifyLive: 'Tableau en direct',
      notifyLiveHint: 'Ouvert, il se met à jour seul à chaque réponse.',
      notifyNoEmail: 'L’instance n’envoie aucun e-mail aux invités.',
      mailToggleLabel: 'Proposer aux invités de recevoir des e-mails',
      mailToggleHint:
        'Une case apparaît sur le formulaire de réponse. Vous ne voyez jamais les adresses\u00a0: seulement combien d’invités en ont donné une.',
      mailCountNone: 'Aucun invité n’a demandé à recevoir les nouvelles par e-mail.',
      mailCountOne: '1 invité recevra les nouvelles par e-mail.',
      mailCount: (count: number) => `${count} invités recevront les nouvelles par e-mail.`,
      mailUnsentOne: '1 e-mail à un invité n’a pas pu partir à temps.',
      mailUnsent: (count: number) => `${count} e-mails à des invités n’ont pas pu partir à temps.`,
      mailIcon: 'Recevra les e-mails',
      mailFailed: 'Le choix n’a pas pu être enregistré. Réessayez dans un instant.',
      catererTitle: 'Traiteur',
      catererHint:
        'Ce qu’il faut lui dire\u00a0: ceux qui viennent, sans les «\u00a0peut-être\u00a0».',
      catererAdults: 'Adultes',
      catererKids: 'Enfants',
      catererMaybe: 'Peut-être (pas comptés)',
      catererMeals: 'Menus',
      catererNoMeals: 'Aucun menu choisi pour le moment.',
      catererDiets: 'Régimes et allergies',
      catererPrivate: 'Données de santé\u00a0: vues par vous seul, jamais sur la page des invités.',
      catererExport: 'Exporter pour le traiteur (CSV)',
      catererPrint: 'Imprimer la liste',
      printTitle: (event: string) => `Invités qui viennent · ${event}`,
      printConfidential: 'Document confidentiel\u00a0: il contient des régimes.',
      printTotals: (adults: number, kids: number) =>
        `Adultes\u00a0: ${adults} · Enfants\u00a0: ${kids}`,
      printPeople: (n: number) => `Personnes\u00a0: ${n}`,
      colMoments: 'Moments',
      detailMoments: 'Moments',
      formMoments: 'Moments',
      momentsTitle: 'Par moment',
      momentLine: (label: string, yes: string, maybe: string | null) =>
        `${label}\u00a0: ${yes}${maybe === null ? '' : ` (+ ${maybe} avec les «\u00a0peut-être\u00a0»)`}`,
      catererMoments: 'Par moment',
      printMoments: 'Moments',
      momentNoneLine: (people: string) => `Sans moment\u00a0: ${people}`,
      formMomentsHint: 'au moins un, pour ceux qui viennent',
      tabWaitlist: 'Liste d’attente',
      tileWaitlist: 'Liste d’attente',
      promote: 'Promouvoir',
      detailWaitlistHint:
        'Sur la liste d’attente\u00a0: cette réponse ne compte pas dans les places.',
      promoteOver: (capacity: number) => `Cette promotion dépasse la capacité de ${capacity}.`,
      promoteAnyway: 'Promouvoir quand même',
      promoteMail: 'Confirmer et prévenir par e-mail',
      promoteMailAnyway: 'Confirmer quand même et prévenir par e-mail',
      promoteMailHeld:
        'Le mail à l’invité partira dès que la limite d’envois du jour le permettra.',
      promoteMailUnsent: 'Le mail à l’invité n’a pas pu partir. La réponse est bien confirmée.',
      overCapacity: (capacity: number) => `au-delà de la capacité de ${capacity}`,
      waitlistOrderHint: 'Du plus ancien au plus récent\u00a0: promouvez dans cet ordre.',
      tileNoReply: 'Sans réponse',
      tileNoReplyDetail: (households: string, places: number) =>
        `${households} · ${places} ${t.count(places, { one: 'place', other: 'places' })}`,
      household: { one: 'foyer', other: 'foyers', zero: 'foyer' },
      guests: 'Liste d’invités',
      detailHousehold: 'Foyer',
      detailHouseholdNone: 'Aucun foyer',
      detailHouseholdHint: 'Classez cette réponse sous un foyer de votre liste.',
      detailHouseholdFile: 'Associer',
      detailHouseholdUnfile: 'Détacher',
    },
    households: {
      title: 'Liste d’invités',
      backToReplies: 'Réponses',
      intro:
        'Facultatif. Saisissez vos foyers (un nom et un nombre de places, jamais d’adresse e-mail ni de numéro). Chaque foyer reçoit son lien personnel. EventSlide n’envoie rien\u00a0: vous relancez depuis vos propres applications.',
      loadFailed: 'La liste n’a pas pu être chargée.',
      retry: 'Réessayer',
      summary: (households: number, places: number) =>
        `${households} ${t.count(households, { one: 'foyer', other: 'foyers' })} · ${places} ${t.count(places, { one: 'place', other: 'places' })}`,
      filtersLabel: 'Filtrer la liste',
      filterAll: 'Tous',
      filterPending: 'Sans réponse',
      filterAnswered: 'Ont répondu',
      searchLabel: 'Chercher un foyer',
      add: 'Ajouter un foyer',
      importList: 'Coller une liste',
      remindAll: (n: number) => `Relancer les ${n} sans réponse`,
      colMoments: 'Moments',
      momentsAll: 'Tous',
      formMoments: 'Moments invités',
      formMomentsHint: 'Par défaut, un foyer est invité à tous les moments.',
      colHousehold: 'Foyer',
      colPlaces: 'Places',
      colStatus: 'Réponse',
      colLink: 'Lien personnel',
      statusPending: 'Sans réponse',
      statusReminded: (date: string) => `Relancé le ${date}`,
      statusYes: (people: number) => `Vient · ${people}`,
      statusMaybe: (people: number) => `Peut-être · ${people}`,
      statusNo: 'Ne vient pas',
      statusWaitlist: 'Liste d’attente',
      copyLink: 'Copier le lien',
      linkCopied: 'Lien copié.',
      copyFailed: (link: string) =>
        `La copie n’a pas marché. Copiez le lien à la main\u00a0: ${link}`,
      edit: 'Modifier',
      remove: 'Supprimer',
      rotate: 'Changer le lien',
      moreFor: (name: string) => `Autres actions pour ${name}`,
      viewReply: 'Voir la réponse',
      noneHere: 'Aucun foyer ici.',
      emptyTitle: 'Aucun foyer pour le moment',
      emptyBody:
        'Ajoutez un foyer, ou collez votre liste d’un coup\u00a0: une ligne par foyer, «\u00a0Famille Martin ; 4\u00a0».',
      noInvite: 'Enregistrez d’abord l’invitation\u00a0: le lien de chaque foyer en dépend.',
      noInviteLink: 'Ouvrir l’invitation',
      formAddTitle: 'Ajouter un foyer',
      formEditTitle: 'Modifier le foyer',
      formHint: 'Un nom et le nombre de places que vous gardez pour lui. Rien d’autre.',
      formName: 'Nom du foyer',
      formNamePlaceholder: 'Ex. Famille Martin',
      formPlaces: 'Places',
      formPlacesHint: 'de 1 à 10',
      formSave: 'Enregistrer',
      formSaving: 'Enregistrement…',
      importTitle: 'Coller une liste',
      importHint:
        'Une ligne par foyer\u00a0: «\u00a0Famille Martin ; 4\u00a0». Une liste copiée depuis un tableur convient aussi (le nom, une tabulation, les places). Sans nombre, un foyer a une place. 300 lignes au plus.',
      importLabel: 'Votre liste',
      importPlaceholder: 'Famille Martin ; 4\nLéa Durand ; 2',
      importSubmit: 'Ajouter ces foyers',
      importSending: 'Ajout…',
      importDone: (n: number) => (n <= 1 ? `${n} foyer ajouté.` : `${n} foyers ajoutés.`),
      importNothing: 'Aucun foyer à ajouter.',
      importSkippedTitle: 'Lignes laissées de côté',
      importSkippedLine: (line: number, reason: string) => `Ligne ${line}\u00a0: ${reason}`,
      importReasons: {
        name: 'nom vide ou de plus de 80 caractères',
        places: 'nombre de places à écrire de 1 à 10',
        duplicate: 'nom déjà dans la liste',
      },
      importClose: 'Fermer',
      deleteTitle: (name: string) => `Supprimer «\u00a0${name}\u00a0»\u00a0?`,
      deleteBody:
        'Le foyer sort de la liste et son lien cesse de marcher. Sa réponse, s’il en a donné une, reste dans les réponses.',
      deleteYes: 'Supprimer le foyer',
      rotateTitle: (name: string) => `Changer le lien de «\u00a0${name}\u00a0»\u00a0?`,
      rotateBody:
        'L’ancien lien, et une carte imprimée avec lui, cesse de marcher tout de suite. La réponse du foyer reste.',
      rotateYes: 'Changer le lien',
      reminderTitle: 'Relance guidée',
      reminderClose: 'Fermer la relance',
      reminderProgress: (i: number, n: number) => `${i} sur ${n} sans réponse`,
      reminderMessageLabel: 'Message',
      reminderEditable: 'modifiable',
      reminderWhatsapp: 'WhatsApp',
      reminderSms: 'SMS',
      reminderEmail: 'E-mail',
      reminderCopy: 'Copier',
      reminderCopied: 'Message copié.',
      reminderPrevious: 'Précédent',
      reminderNext: 'Suivant',
      reminderNote:
        'WhatsApp, SMS et e-mail s’ouvrent avec le message prêt\u00a0: vous choisissez le contact dans votre appli. EventSlide ne connaît ni numéro ni adresse.',
      reminderArchived: 'L’évènement est archivé\u00a0: plus aucune relance n’est possible.',
      reminderLoading: 'Chargement de l’invitation…',
      reminderInviteFailed: 'L’invitation n’a pas pu être lue.',
      reminderNoteMarked:
        'Le marquage «\u00a0relancé\u00a0» est noté dès que vous cliquez sur un canal.',
      reminderAllDone: 'Tout le monde a répondu.',
      reminderNoLink: 'Enregistrez d’abord l’invitation\u00a0: sans lien, il n’y a rien à envoyer.',
      reminderNoteFailed: 'Le marquage «\u00a0relancé\u00a0» n’a pas pu être enregistré.',
      reminderSubject: (title: string) => `Petit rappel\u00a0: ${title}`,
      reminderMessage: (
        name: string,
        title: string,
        deadline: string | null,
        link: string | null,
      ) =>
        `Bonjour ${name}, petit rappel\u00a0: ${title}. Pouvez-vous nous dire si vous venez${deadline === null ? '' : ` avant le ${deadline}`}\u00a0? Deux clics suffisent\u00a0:${link === null ? '' : `\n${link}`}`,
    },
  },

  /** The evening’s one date (spec 54): the form of the settings and of the invitation. */
  eveningDate: {
    dayLabel: 'Date de la soirée',
    timeLabel: 'Heure',
    endLabel: 'Fin',
    zone: (zone: string) => `Fuseau\u00a0: ${zone}`,
    zoneChange: 'changer de fuseau',
    zoneLabel: 'Fuseau horaire',
    zoneHint:
      'Celui du lieu de la fête. Les heures saisies restent telles quelles quand vous en changez.',
    save: 'Enregistrer la date',
    saveAndTell: (n: number) =>
      n === 1 ? 'Enregistrer et prévenir 1 invité' : `Enregistrer et prévenir ${n} invités`,
    saved: 'La date a été enregistrée.',
    willMail: (n: number) =>
      n === 1
        ? 'L’invité qui a répondu en laissant son e-mail recevra « L’invitation a changé », environ deux heures après l’enregistrement.'
        : `Les ${n} invités qui ont répondu en laissant leur e-mail recevront «\u00a0L’invitation a changé\u00a0», environ deux heures après l’enregistrement.`,
    capReached:
      'Trois e-mails de changement sont déjà partis : vos invités ne seront pas prévenus. La page de l’invitation affichera la nouvelle date.',
    nobodyPage:
      'Personne ne sera prévenu par e-mail. La page de l’invitation affichera la nouvelle date.',
    nobody: 'Personne ne sera prévenu par e-mail.',
    pastDate: 'Cette date est déjà passée : personne ne sera prévenu par e-mail.',
    willMailLater: (n: number, when: string) =>
      n === 1
        ? `L’invité qui a répondu en laissant son e-mail recevra «\u00a0L’invitation a changé\u00a0» à partir du ${when}.`
        : `Les ${n} invités qui ont répondu en laissant leur e-mail recevront «\u00a0L’invitation a changé\u00a0» à partir du ${when}.`,
    tooClose:
      'La soirée est trop proche\u00a0: l’e-mail n’arriverait pas à temps, personne ne sera prévenu.',
    noticeUnknown: 'Impossible de savoir si vos invités seront prévenus par e-mail.',
    openStays: (when: string) =>
      `L’ouverture reste programmée le ${when}. Elle ne suit pas la date de la soirée.`,
    closeStays: (when: string) =>
      `La fin reste programmée le ${when}. Elle ne suit pas la date de la soirée.`,
    deadlineClosed: (day: string) =>
      `Les réponses sont closes depuis la date limite, le ${day}. Changer la date de la soirée ne les rouvre pas.`,
    deadlineAfter: (day: string) =>
      `La date limite de réponse, le ${day}, ne bouge pas. Elle ne précède plus la soirée\u00a0: les réponses fermeront au début de la soirée.`,
    deadlineStays: (day: string) => `La date limite de réponse reste le ${day}.`,
    seeReplies: 'Voir les réponses',
    removeWhileOn: 'L’invitation est activée : désactivez-la avant de retirer la date.',
    leaveWarning: 'La date de la soirée n’est pas enregistrée. Quitter la page ?',
    noDate: 'Pas de date',
  },

  /* The preparation checklist of a draft (spec 38). */
  preparation: {
    title: 'Préparer la soirée',
    eyebrowLate: 'C’est l’heure',
    next: 'Prochaine étape',
    continue: 'Continuer',
    seeAll: 'Voir toute la préparation',
    otherSteps: 'Autres étapes',
    why: {
      schedule:
        'La date règle le reste\u00a0: le moment des invitations, de l’ouverture et de la fin de soirée.',
      appearance:
        'Les couleurs, l’ambiance et le logo\u00a0: ce que verront vos invités et la salle.',
      moderation: 'Décidez si les photos passent par vous avant d’arriver sur l’écran.',
      invitations:
        'Lieu, mot d’accueil et réponses en ligne. Vos invités reçoivent l’invitation des semaines avant.',
      rsvps: 'Savoir qui vient, les régimes, les menus. S’ouvre avec l’invitation.',
      print: 'Le QR code à poser sur les tables, prêt à imprimer.',
      rehearsal: 'Une vraie photo par le vrai chemin, puis effacée.',
      moderator: 'Quelqu’un pour valider les photos pendant que vous dansez.',
    },
    from: (date: string) => `à partir du ${date}`,
    partial: 'mur ouvert · photo à envoyer',
    daysUntil: (days: number) =>
      days === 0 ? 'aujourd’hui' : days === 1 ? 'demain' : `dans ${days} jours`,
    firstEvent: {
      hint: 'Trois temps pour être prêt le jour J.',
      essentials: 'L’essentiel\u00a0: la date, l’apparence et qui voit les photos en premier.',
      invite: 'Inviter\u00a0: l’invitation, puis les réponses, quelques semaines avant.',
      dayOf:
        'Le jour J\u00a0: les cartes à imprimer, la répétition générale et les modérateurs, la semaine d’avant.',
    },
    count: (done: number, total: number) => `${done} sur ${total}`,
    lines: {
      schedule: 'Date de la soirée',
      appearance: 'Apparence',
      moderation: 'Qui voit les photos en premier',
      invitations: 'Invitations',
      rsvps: 'Réponses',
      print: 'Cartes et affiche',
      rehearsal: 'Tester mon évènement',
      moderator: 'Modérateurs',
    },
    pageIntro:
      'Tout ce qui se fait avant l’arrivée des invités. La liste se coche d’elle-même quand c’est fait\u00a0; elle n’envoie rien à personne.',
    groups: {
      essentials: 'L’essentiel',
      invite: 'Inviter',
      dayOf: 'Le jour J',
    },
    groupNow: 'conseillé dès maintenant',
    groupDone: 'fait',
    fold: 'Replier ce qui est fait',
    unfold: 'Déplier ce qui est fait',
    others: 'Autres pages',
    go: {
      schedule: 'Choisir la date',
      appearance: 'Choisir l’apparence',
      moderation: 'Choisir le réglage',
      invitations: 'Créer l’invitation',
      rsvps: 'Voir les réponses',
      print: 'Imprimer',
      rehearsal: 'Faire la répétition',
      moderator: 'Inviter',
    },
    edit: 'Modifier',
    resume: 'Reprendre',
    chosen: {
      appearance: (name: string) => `Ambiance ${name}`,
      moderationManual: 'Vous validez chaque photo avant l’écran',
      moderationAuto: 'Les photos arrivent sur l’écran sans validation',
      invitationOn: 'Invitation activée',
      invitationDeclined: 'Pas d’invitation pour cette soirée',
      rsvps: 'Des invités sont dans la liste ou ont répondu',
      doneOn: (when: string) => `Fait le ${when}`,
    },
    chips: {
      wallOpen: 'Mur ouvert',
      wallNotYet: 'Mur pas encore ouvert',
      photoSeen: 'Photo de test vue sur le mur',
      photoNotYet: 'Photo de test pas encore vue',
    },
    byTemplate: 'réglé par le modèle, à vérifier si besoin',
    byTemplateLead: 'Réglé par le modèle, à vérifier si besoin\u00a0:',
    undo: 'Annuler ce choix',
    liveNote: 'La soirée est ouverte : la liste reste à lire, elle ne se modifie plus ici.',
    barTodo: (count: string, line: string) => `${count} · ${line}\u00a0: à faire`,
    barDone: (count: string, line: string) => `${count} · ${line}\u00a0: fait`,
    barLabel: 'Cette étape de la liste',
    barNext: 'Ensuite :',
    optional: 'Facultatif',
    done: 'Fait',
    loading: 'Chargement de la préparation…',
    keepAppearance: 'Garder celle-ci',
    keepModeration: 'Garder ce réglage',
    noInvitation: 'Pas d’invitation',
    allReady: 'Tout est prêt pour votre soirée',
    review: 'Revoir la préparation',
    remaining: (count: number) =>
      count === 1 ? 'Il reste 1 chose à vérifier' : `Il reste ${count} choses à vérifier`,
    testLink: 'Tester mon évènement',
    wallBanner: 'Mode préparation\u00a0: les invités ne peuvent pas encore envoyer de photo',
    testPill: 'Test',
    test: {
      title: 'Tester mon évènement',
      intro:
        'Une répétition générale\u00a0: une vraie photo de test passe par le vrai chemin (QR code, modération, mur), puis elle est effacée sans laisser de trace.',
      unavailable: 'Le test n’est possible que pour un évènement en préparation ou ouvert.',
      back: 'Retour à l’évènement',
      moderatorOnly: 'Le test est réservé à l’organisateur de l’évènement.',
      starting: 'Préparation du test…',
      stepName: (n: number) => `Étape ${n}`,
      wallTitle: 'Ouvrez le mur sur un écran',
      wallSeen: 'Le mur est ouvert sur un écran.',
      wallOpen: 'Ouvrir le mur',
      wallCopy: 'Copier le lien du mur',
      wallCopied: 'Lien du mur copié',
      wallPhoneHint:
        'Un téléphone n’est pas l’écran\u00a0: envoyez ce lien à l’ordinateur qui servira d’écran.',
      wallNeedsTest:
        'Le mur d’un évènement en préparation ne s’ouvre que pendant un test\u00a0: démarrez-le d’abord.',
      liveAutoWarning:
        'Votre évènement est ouvert et la modération est automatique\u00a0: la photo de test apparaîtra sur le mur public, devant tout le monde, jusqu’à ce que vous ayez fini.',
      sendTitle: 'Envoyez une photo avec votre téléphone',
      start: 'Démarrer le test',
      restart: 'Recommencer',
      scan: 'Scannez ce code avec votre téléphone.',
      openOnPhone: 'Ouvrir le lien invité sur ce téléphone',
      copyInvite: 'Copier le lien invité',
      inviteCopied: 'Lien invité copié',
      privateWindow:
        'Sans téléphone sous la main, ouvrez ce lien dans une fenêtre privée ou dans un autre navigateur.',
      erasedNotice:
        'Cette photo est un test. Elle sera effacée dès que vous aurez fini, et n’apparaîtra jamais dans l’album, le livre ni les statistiques.',
      validUntil: (when: string) => `Ce lien est valable jusqu’à ${when}.`,
      qrLabel: 'QR code du lien de test',
      linkLost:
        'Un test est en cours, mais son lien n’est affiché qu’une fois. Recommencez pour en obtenir un nouveau.',
      startLimited: (minutes: number) =>
        t.count(minutes, {
          one: `Trop de tests démarrés. Réessayez dans ${t.number(minutes)} minute.`,
          other: `Trop de tests démarrés. Réessayez dans ${t.number(minutes)} minutes.`,
        }),
      moderationTitle: 'Voyez-la passer la modération',
      waitingPhoto: 'En attente de votre photo…',
      pendingPhoto: 'La photo attend votre décision. C’est ce que verront vos modérateurs.',
      validate: 'Valider la photo de test',
      publishedPhoto: 'Elle est publiée.',
      autoPublished: 'La modération est automatique\u00a0: la photo est publiée directement.',
      rejectedPhoto: 'Vous l’avez refusée. Le test s’arrête ici\u00a0: elle n’ira pas au mur.',
      lookTitle: 'Regardez le mur',
      needWall: 'Ouvrez le mur d’abord.',
      notYetOnWall: 'La photo n’est pas encore sur le mur.',
      onWall: 'Votre photo est sur le mur. La voyez-vous\u00a0?',
      yes: 'Oui, tout marche',
      no: 'Non, je ne la vois pas',
      causesTitle: 'Les causes les plus courantes',
      causeOtherEvent: 'Le mur est ouvert sur un autre évènement.',
      causeSleeping: 'L’onglet du mur est endormi\u00a0: affichez-le un instant.',
      causeBlocker: 'Un bloqueur de contenu empêche le mur de se mettre à jour.',
      abandon: 'Effacer et abandonner',
      eraseTest: 'Effacer le test',
      newLink: 'Nouveau lien',
      finished:
        'Test terminé. La photo de test est effacée\u00a0: il n’en reste aucune trace, ni dans l’album, ni dans le livre, ni dans les statistiques.',
      abandoned: 'Test abandonné. La photo de test est effacée.',
    },
    guest: {
      banner: 'Photo de test\u00a0: elle sera effacée',
      title: 'Envoyez votre photo de test',
      intro: 'Choisissez une photo. Elle ira jusqu’à l’écran de l’évènement, puis sera effacée.',
      pick: 'Choisir une photo',
      sending: 'Envoi en cours…',
      sent: 'Photo envoyée. Regardez l’écran de la personne qui organise le test\u00a0: vous pouvez fermer cette page.',
      joining: 'Ouverture du test…',
      noLink:
        'Pour faire le test, scannez avec ce téléphone le QR code affiché sur la page du test.',
      retry: 'Réessayer',
    },
  },

  eventMenu: {
    label: 'Menu de la soirée',
    tabBar: 'Navigation de la soirée',
    /** The workshops' button that opens the whole menu (spec 54). */
    open: 'Menu',
    home: 'Accueil',
    /** Beside the moment the event is in. */
    current: 'maintenant',
    moments: {
      before: 'Préparer',
      during: 'Pendant la soirée',
      after: 'Après la soirée',
    },
    /** The phone's tab bar, where four words share one line. */
    momentsShort: {
      before: 'Préparer',
      during: 'Soirée',
      after: 'Après',
    },
    momentIntros: {
      before: 'Ce qui se prépare avant l’arrivée des invités.',
      during: 'Ce qui se passe pendant la soirée.',
      after: 'Ce que vous gardez de la soirée.',
    },
    /** Beside an entry whose line of the preparation is done (read out, never alone). */
    prepared: 'fait',
    sections: {
      appearance: 'Apparence',
      access: 'QR code et lien',
      print: 'Cartes et affiche',
      rehearsal: 'Tester mon évènement',
      invitations: 'Invitations',
      rsvps: 'Réponses',
      missions: 'Missions photo',
      moderators: 'Modérateurs',
      moderation: 'Modération',
      wall: 'Écran de la salle',
      remote: 'Télécommande de l’écran',
      announcements: 'Annonces',
      challenge: 'Défi chronométré',
      guestbook: 'Livre d’or',
      reveal: 'Révélation',
      telegram: 'Telegram',
      guests: 'Invités',
      album: 'Album à télécharger',
      bestOf: 'Best-of',
      book: 'Livre photo',
      share: 'Partager l’album',
      stats: 'Statistiques',
      settings: 'Réglages',
    },
    /** One line under each entry, on the lists of the moments' pages. */
    hints: {
      appearance: 'L’ambiance, la couleur, le logo',
      access: 'Le code, le lien et le QR code pour entrer',
      print: 'Le QR code à poser sur les tables',
      rehearsal: 'Une vraie photo, de bout en bout',
      invitations: 'Le faire-part et son lien',
      rsvps: 'Qui vient, et combien',
      missions: 'Des idées de photos à relever',
      moderators: 'Modérer à plusieurs',
      moderation: 'Ce qui passe à l’écran',
      wall: 'À ouvrir sur le vidéoprojecteur',
      remote: 'Pause, photo à l’honneur, QR code',
      announcements: 'Un message pour toute la salle',
      challenge: 'Un défi photo chronométré',
      guestbook: 'Les mots laissés par vos invités',
      reveal: 'Quand les photos apparaissent',
      telegram: 'Le groupe relié à la soirée',
      guests: 'Qui a rejoint la soirée',
      album: 'Toutes les photos, en un fichier',
      bestOf: 'Vos photos favorites',
      book: 'Un livre photo à imprimer',
      share: 'Un lien pour ceux qui n’étaient pas là',
      stats: 'Qui a posté quoi, et quand',
      settings: 'Date et heure, qui voit les photos, écran',
    },
    newTab: 'ouvre un nouvel onglet',
    notHere: 'Cette page n’existe pas pour cette soirée.',
    /** A page only the organiser has, reached by a moderator at its address: a matter of right, not of existence. */
    ownerOnly: 'Cette page est réservée à l’organisateur de la soirée.',
    backHome: 'Retour à l’accueil de la soirée',
    albumTitle: 'L’album',
    albumIntro: 'Toutes les photos et vidéos publiées, en un fichier ZIP.',
    dangerTitle: 'Supprimer la soirée',
  },
  /* The photo book's own page (spec 26): the live preview beside the settings. */
  bookPage: {
    back: 'Retour à l’évènement',
    groupTexts: 'Textes',
    groupPrint: 'Impression',
    groupNoTitle: 'Sans titre',
    groupCoverBy: (name: string) => `photo ${deBefore(name)}`,
    groupStyleSummary: (name: string, hint: string) => `${name} · ${hint}`,
    groupContentWords: {
      shownAuthors: 'prénoms',
      shownCaptions: 'légendes',
      shownGuestbook: 'livre d’or',
      shownMissions: 'missions',
      shownTimeline: 'courbe de la soirée',
      shownHourFooter: 'heure en bas des pages',
    },
    groupTextsSummary: (chapters: number, captions: number, dedication: boolean) =>
      `${dedication ? 'Une dédicace' : 'Pas de dédicace'}, ${t.number(chapters)} ${chapters > 1 ? 'chapitres' : 'chapitre'}, ${t.number(captions)} ${captions > 1 ? 'légendes' : 'légende'}`,
    groupTextsHint: 'La dédicace, les noms des chapitres et les légendes s’écrivent page par page.',
    groupPrintScreen: 'PDF à regarder et à envoyer',
    groupPrintBoth: (preset: string) => `PDF à envoyer et version imprimeur (${preset})`,
    counts: (pages: number, photos: number) =>
      `${t.number(pages)} pages, ${t.number(photos)} ${photos > 1 ? 'photos' : 'photo'}`,
    stripStart: 'Début',
    stripEnd: 'Fin',
    coverLegend: 'Couverture',
    previewLabel: 'Aperçu du livre',
    openHint: 'Choisissez une photo ou un texte pour le modifier.',
    previewNote: 'Aperçu\u00a0: la mise en page finale est faite à la création.',
    summary: (pages: number, photos: number, style: string) =>
      `${t.count(pages, { one: `${t.number(pages)} page`, other: `${t.number(pages)} pages` })} · ${t.count(photos, { one: `${t.number(photos)} photo`, other: `${t.number(photos)} photos` })} · style ${style}`,
    refreshing: 'Mise à jour de l’aperçu…',
    failed: 'L’aperçu n’a pas pu être chargé.',
    retry: 'Réessayer',
    empty:
      'Aucune photo n’est publiée pour le moment. Le livre se fera avec les photos publiées : publiez-en depuis la modération.',
    unsupported: 'Le livre photo n’est pas disponible sur ce serveur.',
    prev: 'Pages précédentes',
    next: 'Pages suivantes',
    cover: 'Couverture',
    inside: 'Intérieur de la couverture',
    backCover: 'Quatrième de couverture',
    pageNumber: (n: number) => `Page ${n}`,
    pageNumbers: (a: number, b: number) => `Pages ${a} et ${b}`,
    pageList: 'Aller à une page',
    pageOf: (k: number, n: number) => `Page ${k} sur ${n}`,
    spreadPosition: (k: number, n: number) => `Double page ${k} sur ${n}`,
    backCoverPrintOnly: 'Quatrième de couverture : dans la version imprimeur seulement',
    stripLabel: 'Doubles pages',
    stripItem: (label: string) => `Aller à\u00a0: ${label}`,
    big: 'Feuilleter',
    queued: 'En attente de son tour…',
    running: 'Mise en page en cours sur le serveur…',
    workingNote: 'Votre livre se prépare. Vous pouvez quitter la page\u00a0: il vous attendra ici.',
  },

  bookEditor: {
    open: 'Modifier page par page',
    opening: 'Ouverture du brouillon…',
    gone: 'Le brouillon n’existe plus.',
    goneBack: 'Revenir au livre',
    noPhotoLeft: 'Il n’y a plus de photo dans ce livre.',
    saved: 'Modifications enregistrées',
    saving: 'Enregistrement…',
    textUnsaved: 'Texte non enregistré',
    validateUnsaved: 'Un texte n’est pas enregistré : réessayez avant de créer le livre.',
    undo: 'Annuler',
    redo: 'Rétablir',
    undone: 'Modification annulée.',
    redone: 'Modification rétablie.',
    browse: 'Feuilleter',
    validate: 'Créer le livre',
    editAgain: 'Modifier à nouveau',
    revert: 'Revenir au livre automatique',
    revertTitle: 'Revenir au livre automatique\u00a0?',
    revertHint:
      'Le brouillon et vos modifications sont supprimés. Un PDF déjà prêt reste téléchargeable.',
    changedElsewhere: 'Le livre a été modifié ailleurs. Nous avons rechargé la dernière version.',
    badgeDraft: 'Brouillon',
    badgeValidated: 'Validé\u00a0· ce que vous voyez sera imprimé',
    proofTitle: 'Relecture du livre',
    proofIntro:
      'Relisez le livre comme il sera imprimé. Les points rouges empêchent de le créer, les jaunes sont à vérifier.',
    proofCounts: 'Résultat des contrôles',
    tileRed: 'à corriger',
    tileYellow: 'à vérifier',
    tileGreen: 'contrôles bons',
    proofClear: 'Rien à corriger\u00a0: vous pouvez créer le livre.',
    groupRed: 'À corriger avant de créer le livre',
    groupYellow: 'À vérifier',
    groupAcked: 'Laissés ainsi',
    newPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo est arrivée depuis le brouillon\u00a0: elle attend dans le bac.`,
        other: `${t.number(count)} photos sont arrivées depuis le brouillon\u00a0: elles attendent dans le bac.`,
      }),
    seePage: (page: number) => `Voir page ${page}`,
    makeSmaller: 'Mettre en plus petit',
    changeLayout: 'Changer la mise en page',
    leaveAsIs: 'Laisser ainsi',
    checkAgain: 'Revoir',
    dpiBlockTitle: 'Photo trop petite pour cette place',
    dpiBlockBody: (author: string, width: number, height: number, dpi: number) =>
      `${author} l’a envoyée en ${t.number(width)} × ${t.number(height)} px\u00a0: ${t.number(Math.round(dpi))} dpi imprimés ici, 150 au moins.`,
    dpiWarnTitle: 'Photo un peu floue en grand',
    dpiWarnBody: (author: string, dpi: number) =>
      `La photo de ${author} est à ${t.number(Math.round(dpi))} dpi ici\u00a0: 200 donnent un tirage net.`,
    overflowTitle: 'Un texte ne tient pas',
    overflowBody: (name: string) => `${name} ne tient pas dans sa place\u00a0: raccourcissez-le.`,
    emptyPageTitle: 'Page de texte vide',
    emptyPageBody: 'Écrivez-y quelque chose ou supprimez-la.',
    captionNoBoxTitle: 'Légende non imprimée',
    captionNoBoxBody: (author: string) =>
      `Cette mise en page n’a pas de place pour la légende de ${author}.`,
    captionLongTitle: 'Légende trop longue',
    captionLongBody: (author: string) =>
      `La légende de ${author} sera imprimée plus petit que les autres.`,
    emojiDroppedTitle: 'Emoji non imprimés',
    emojiDroppedBody: (count: number) =>
      count === 1
        ? 'Un texte perdra ses emoji\u00a0: le livre ne les imprime pas.'
        : `${count} textes perdront leurs emoji\u00a0: le livre ne les imprime pas.`,
    lettersDroppedTitle: 'Caractères non imprimés',
    lettersDroppedBody: (count: number) =>
      count === 1
        ? 'Un prénom ou un texte contient des caractères que le livre ne sait pas imprimer (arabe, hébreu ou chinois, par exemple)\u00a0: ils seront retirés.'
        : `${count} prénoms ou textes contiennent des caractères que le livre ne sait pas imprimer (arabe, hébreu ou chinois, par exemple)\u00a0: ils seront retirés.`,
    hostLettersBody: (name: string) =>
      `${name} contient des caractères que le livre ne sait pas imprimer (arabe, hébreu ou chinois, par exemple)\u00a0: ils seront retirés.`,
    guestbookOutTitle: 'Mots du livre d’or non imprimés',
    guestbookOutBody: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} mot du livre d’or ne tient pas dans le livre.`,
        other: `${t.number(count)} mots du livre d’or ne tiennent pas dans le livre.`,
      }),
    printTooLongTitle: 'Trop de pages pour la version imprimeur',
    printTooLongBody: (pages: number) =>
      `Avec ${t.number(pages)} pages, le livre n’aura pas de version imprimeur.`,
    otherTitle: 'Un point à vérifier',
    texts: {
      title: 'Le titre',
      subtitle: 'Le sous-titre',
      back: 'Le texte de la quatrième de couverture',
      thanksTitle: 'Le titre des remerciements',
      endNote: 'Le mot de fin',
      dedication: 'La dédicace',
      chapterTitle: (chapter: number) => `Le titre du chapitre ${chapter}`,
      chapterSubtitle: (chapter: number) => `Le sous-titre du chapitre ${chapter}`,
      dedicationSignature: 'La signature de la dédicace',
      textPageTitle: 'Le titre d’une page de texte',
      textPage: 'Le texte d’une page ajoutée',
      mission: 'La consigne d’une mission',
      programmeLabel: 'Le nom d’un moment du programme de l’invitation',
      programmePlace: 'Le lieu d’un moment du programme de l’invitation',
      other: 'Un texte',
    },
    editHint:
      'Choisissez une photo dans le livre. Glissez une photo d’une case à l’autre pour les échanger.',
    checkChip: (count: number) => `${t.number(count)} à vérifier`,
    proofClose: 'Fermer la relecture',
    factCheckSee: 'Les voir',
    arrivalNotice:
      'Vous modifiez maintenant ce livre. Les photos publiées ensuite n’y entrent pas toutes seules.',
    arrivalDismiss: 'J’ai compris',
    openCover: 'Modifier la couverture',
    openText: 'Modifier ce texte',
    openPhoto: (name: string) => `Modifier la photo ${deBefore(name)}`,
    photoHeading: 'Photo',
    fsEnter: 'Plein écran',
    fsExit: 'Quitter le plein écran',
    fsModes: 'Mode',
    fsEdit: 'Éditer',
    fsBrowse: 'Feuilleter',
    fsPages: 'Pages',
    fsTools: 'Actions sur la photo',
    fsCaption: 'Légende',
    fsLayout: 'Mise en page',
    fsReplace: 'Remplacer',
    fsSwap: 'Échanger',
    fsCrop: 'Recadrer',
    fsEnlarge: 'En grand',
    fsShrink: 'En petit',
    fsCover: 'Couverture',
    fsUncover: 'Sans couverture',
    fsRemove: 'Retirer',
    fsRemoveMission: 'Retirer la mission',
    fsClose: 'Fermer',
    fsMissions: 'Missions retirées',
    fsSwapping: 'Touchez la photo avec laquelle l’échanger.',
    closeSheet: 'Fermer le panneau photo',
    photoOf: (name: string) => `Photo de ${name}`,
    photoPage: (page: number) => `page ${page}`,
    photoHearts: (hearts: number) =>
      `${t.count(hearts, { one: `${t.number(hearts)} cœur`, other: `${t.number(hearts)} cœurs` })}`,
    stripCover: 'Couv.',
    resolutionSharp: 'Nette à l’impression',
    resolutionWarn: 'Un peu floue en grand',
    resolutionBlock: 'Trop petite pour cette place',
    replaceHint: 'Remplacer\u00a0: choisissez une photo ci-dessous.',
    moveHint: 'Échanger\u00a0: touchez la photo avec laquelle l’échanger.',
    replaceBySwap:
      'Toutes vos photos sont déjà dans le livre\u00a0: touchez celle avec laquelle l’échanger.',
    replaceNothing:
      'Toutes vos photos sont déjà dans le livre\u00a0: aucune ne peut prendre cette place.',
    cancel: 'Annuler',
    actions: 'Actions',
    replace: 'Remplacer…',
    move: 'Échanger avec…',
    crop: 'Recadrer',
    cover: 'Mettre en couverture',
    uncover: 'Retirer de la couverture',
    remove: 'Retirer du livre',
    layoutHeading: (page: number) => `Mise en page de la page ${page}`,
    layouts: {
      full: 'Pleine page',
      single: 'Photo seule avec légende',
      bleedPage: 'Pleine page à fond perdu',
      bleedSpread: 'Double page',
      twoStack: 'Deux photos l’une sur l’autre',
      twoSide: 'Deux photos côte à côte',
      heroTwo: 'Une grande, deux petites',
      portraitHero: 'Une grande à gauche, deux à droite',
      threePortraits: 'Deux à gauche, une grande à droite',
      grid4: 'Quatre photos',
      grid4Portrait: 'Quatre portraits',
      strip6: 'Six photos',
      endpaper: 'Page de garde (option du livre)',
    },
    resetPage: 'Revenir à la mise en page automatique',
    optionPage: (label: string) => `Option du livre\u00a0: ${label}`,
    optionWithdraw: 'Retirer',
    removeMission: 'Retirer cette mission du livre',
    missionsOut: 'Missions retirées',
    restoreMission: 'Remettre',
    photoButton: (name: string, level: 'block' | 'check' | null) =>
      `Photo de ${name}${level === 'block' ? ', à corriger' : level === 'check' ? ', à vérifier' : ''}`,
    trayTitle: 'Photos hors du livre',
    trayClose: 'Fermer les photos hors du livre',
    trayCount: (total: number) =>
      t.count(total, {
        one: `${t.number(total)} photo · triée par cœurs`,
        other: `${t.number(total)} photos · triées par cœurs`,
      }),
    trayHint: 'Touchez une photo du livre, puis «\u00a0Remplacer…\u00a0», pour en choisir une ici.',
    trayChoose: 'Touchez la photo qui prend sa place.',
    trayEmpty: 'Toutes les photos publiées sont dans le livre.',
    trayMore: 'Voir les suivantes',
    trayPhotoChoose: (position: number, total: number) =>
      `Mettre la photo ${position} sur ${total} à la place`,
    trayPhotoAlt: 'Photo hors du livre',
    settingsHeading: 'Réglages du livre',
    coverTitles: 'Modifier le titre et le sous-titre',
    settingsHint:
      'Style, photos, prénoms, livre d’or, version imprimeur. Rien n’est changé avant que vous confirmiez.',
    settingsUnapplied: 'Réglages pas encore appliqués.',
    settingsUnappliedSee: 'Les voir',
    settingsUnappliedValidate:
      'Les réglages choisis ne sont pas appliqués\u00a0: le livre sera fait sans eux.',
    settingsApply: 'Appliquer les réglages',
    settingsPending: 'Calcul de ce qui change…',
    settingsConfirmTitle: 'Appliquer ces réglages\u00a0?',
    settingsConfirm: 'Appliquer',
    settingsKept: 'Vos textes, vos légendes et les photos que vous avez retirées sont gardés.',
    settingsPlanKept: 'La mise en page est gardée\u00a0: seul le dessin change.',
    settingsRearranged: (pages: number) =>
      t.count(pages, {
        one: 'La page que vous avez arrangée à la main est refaite.',
        other: `${t.number(pages)} pages que vous avez arrangées à la main sont refaites.`,
      }),
    settingsLostTitles: (chapters: string) =>
      `Les titres de chapitre que vous avez écrits sont perdus (chapitres ${chapters}).`,
    settingsNoUndo: 'Vos gestes précédents ne pourront plus être annulés.',
    settingsApplied: 'Réglages appliqués.',
    textsSaved: 'Modification enregistrée.',
    txIntro:
      'Tous les mots imprimés dans le livre, au même endroit. Ce qui est écrit en gris est le texte automatique\u00a0: écrivez par-dessus pour le remplacer.',
    txCover: 'Couverture et titre',
    txCount: (count: number) =>
      t.count(count, { one: 'un texte', other: `${t.number(count)} textes` }),
    txTitle: 'Titre du livre',
    txSubtitle: 'Sous-titre',
    txBack: 'Quatrième de couverture',
    txAuto: 'Texte automatique',
    txProgramme: 'Issu du programme',
    txMine: 'Mon texte',
    txRestore: 'Rétablir',
    txFitOk: 'Tient sur la page',
    txFitSmaller: 'Tient, en plus petit',
    txFitOver: 'Trop long',
    txChapters: 'Titres des chapitres',
    txChapterTitle: (chapter: number) => `Titre du chapitre ${t.number(chapter)}`,
    txChapterSubtitle: (chapter: number) => `Sous-titre du chapitre ${t.number(chapter)}`,
    txDedication: 'Dédicace',
    txDedicationMeta: 'page 2',
    txDedicationAdd: 'Ajouter une dédicace',
    txDedicationText: 'Dédicace',
    txDedicationSignature: 'Signature',
    txDedicationRemove: 'Retirer la dédicace',
    txThanks: 'Remerciements et fin',
    txThanksTitle: 'Titre des remerciements',
    txEndNote: 'Mot de fin',
    txPages: 'Pages de texte ajoutées',
    txPagesNone: 'aucune',
    txPageAdd: 'Ajouter une page de texte',
    txPageTitle: 'Titre de la page',
    txPageText: 'Texte de la page',
    txPageRemove: 'Retirer cette page',
    txCaptions: 'Légendes des photos',
    txCaptionsOf: (printed: number, total: number) => `${t.number(printed)} sur ${t.number(total)}`,
    txFilterAll: (count: number) => `Toutes (${t.number(count)})`,
    txFilterGuest: (count: number) => `Légende d’invité (${t.number(count)})`,
    txFilterOwn: (count: number) => `Ma légende (${t.number(count)})`,
    txFilterNone: (count: number) => `Sans légende (${t.number(count)})`,
    txCaptionPage: (page: number) => `page ${t.number(page)}`,
    txCaptionsEmpty: 'Aucune photo dans le livre.',
    txGuestbook: 'Livre d’or',
    txGuestbookOff: 'Le livre d’or est désactivé dans les réglages\u00a0: aucun mot n’est imprimé.',
    txGuestbookLoading: 'Chargement des mots…',
    txGuestbookEmpty: 'Aucun mot publié dans le livre d’or.',
    txGuestbookNote:
      'Les mots des invités sont imprimés tels qu’ils les ont écrits. Vous choisissez lesquels entrent et lequel devient une citation en grand, pas leur texte.',
    txGuestbookCount: (inBook: number, total: number) =>
      t.count(total, {
        one: `${t.number(inBook)} mot sur ${t.number(total)} dans le livre`,
        other: `${t.number(inBook)} mots sur ${t.number(total)} dans le livre`,
      }),
    txGuestbookQuote: 'En citation',
    txGuestbookAnonymous: 'Un invité',
    txGuestbookInclude: (name: string) => `Mettre le mot de ${name} dans le livre`,
    txGuestbookVoice: 'Les messages vocaux ne vont jamais dans le livre.',
    noticePageRefreshedTitle: 'Une page a été refaite',
    noticePageRefreshedBody:
      'Une photo de cette page a quitté l’album\u00a0: le livre a refait la page pour combler le vide.',
    noticePhotoRemovedTitle: 'Photo retirée de l’album',
    noticePhotoRemovedBody:
      'Une photo a quitté l’album : elle est sortie du livre. Le PDF déjà validé n’est plus à jour ; validez de nouveau pour le refaire.',
    noticeCoverResetTitle: 'Couverture remise',
    noticeCoverResetBody:
      'La photo de couverture n’est plus dans l’album\u00a0: le livre en a choisi une autre.',
    captionHeading: 'Légende dans le livre',
    captionGuest: (name: string) => `Celle de ${name}`,
    captionNone: 'Aucune',
    captionOwn: 'La mienne',
    captionYours: 'Votre légende',
    captionFitOk: 'Tient sur la page',
    captionFitSmaller: 'Tient, en plus petit',
    captionFitOver: 'Trop long',
    captionOverHint:
      'Raccourcissez-la\u00a0: le livre ne peut pas être validé avec une légende qui ne tient pas.',
    captionCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    captionChanged: 'Légende enregistrée.',
    captionBlocked: (count: number) =>
      t.count(count, {
        one: 'Une légende est trop longue\u00a0: raccourcissez-la pour créer le livre.',
        other: `${t.number(count)} légendes sont trop longues\u00a0: raccourcissez-les pour créer le livre.`,
      }),
    captionSee: 'Voir la légende',
    validateBlocked: (count: number) =>
      t.count(count, {
        one: 'Un point rouge empêche de créer le livre\u00a0: corrigez-le d’abord.',
        other: `${t.number(count)} points rouges empêchent de créer le livre\u00a0: corrigez-les d’abord.`,
      }),
    proofEditText: 'Modifier ce texte',
    captionNoBoxBodyOwn: 'Cette mise en page n’a pas de place pour votre légende.',
    captionLongBodyOwn: 'Votre légende sera imprimée plus petit que les autres.',
    removed: 'Photo retirée du livre.',
    replaced: 'Photo remplacée.',
    swapped: 'Photos échangées.',
    resized: 'Taille de la photo changée.',
    coverSet: 'Couverture changée.',
    layoutSet: 'Mise en page changée.',
    pageReset: 'Mise en page automatique rétablie.',
    missionRemoved: 'Mission retirée du livre.',
    missionRestored: 'Mission remise dans le livre.',
    cropped: 'Cadrage enregistré.',
    acked: 'Point laissé ainsi.',
    unacked: 'Point à vérifier de nouveau.',
    cropTitle: 'Recadrer la photo',
    cropHint: 'Faites glisser la photo et zoomez pour choisir ce qui apparaît dans la page.',
    cropPicture:
      'Cadre de la page sur la photo\u00a0: faites-le glisser, ou utilisez les flèches du clavier',
    cropZoom: 'Zoom',
    cropPreview: 'Aperçu dans la page',
    cropAuto: 'Cadrage automatique',
    cropSave: 'Enregistrer',
    validateTitle: 'Créer le livre\u00a0?',
    validateIntro:
      'Le PDF est fait à partir de ce que vous voyez, page pour page. Vous pourrez encore le modifier après\u00a0: une nouvelle version sera créée.',
    keepReading: 'Continuer à relire',
    validateConfirm: 'Créer le PDF',
    factPages: 'Pages',
    factPagesValue: (pages: number) => `${t.number(pages)}, plus la couverture`,
    factPhotos: 'Photos',
    factStyle: 'Style',
    factPrint: 'Version imprimeur',
    factPrintYes: 'oui (intérieur et couverture)',
    factPrintNo: 'non',
    factCheck: 'À vérifier',
    factCheckValue: (left: number, open: number) =>
      open > 0
        ? `${t.count(left, { one: `${t.number(left)} point laissé ainsi`, other: `${t.number(left)} points laissés ainsi` })}, ${t.number(open)} à relire`
        : t.count(left, {
            one: `${t.number(left)} point laissé ainsi`,
            other: `${t.number(left)} points laissés ainsi`,
          }),
    blockedFirst: (count: number, title: string, page: number | null) =>
      `${t.count(count, { one: `${t.number(count)} point à corriger d’abord`, other: `${t.number(count)} points à corriger d’abord` })}\u00a0: ${title}${page === null ? '' : ` (page ${page})`}.`,
    requestsLeft: (left: number) =>
      left < 1
        ? 'Vous avez atteint la limite de livres pour aujourd’hui.'
        : left === 1
          ? 'C’est le dernier livre que vous pouvez créer aujourd’hui.'
          : `Il vous reste ${t.number(left)} livres à créer aujourd’hui.`,
    readBox: 'J’ai relu les textes, les légendes et les prénoms.',
    validatedAt: (
      kind: 'today' | 'yesterday' | 'on',
      day: string,
      time: string,
      version: number,
    ) => {
      const when =
        kind === 'today'
          ? `aujourd’hui à ${time}`
          : kind === 'yesterday'
            ? `hier à ${time}`
            : `le ${day} à ${time}`
      return `Livre validé ${when}\u00a0· version ${t.number(version)}`
    },
    validatedBody: 'Ce que vous voyez est exactement ce qui est imprimé. Le PDF est prêt.',
  },

  titles: {
    welcome: 'Évènement créé',
    appearance: 'Apparence de l’évènement',
    print: 'Cartes et affiche',
    eventBook: 'Livre photo',
    eventTest: 'Tester mon évènement',
    eventRemote: 'Télécommande de l’écran',
    guestTest: 'Photo de test',
    join: 'Rejoindre la soirée',
    upload: 'Envoi de photos',
    feed: 'Les photos de la soirée',
    wall: 'Écran de la soirée',
    gallery: 'Album partagé',
    guestInvite: 'Invitation',
    guestMailStop: 'Ne plus recevoir d’e-mails',
    guestInviteHost: 'Invitations',
    rsvps: 'Réponses',
    rsvpGuests: 'Liste d’invités',
    about: 'À propos',
    notFound: 'Page introuvable',
    login: 'Connexion',
    forgotPassword: 'Mot de passe oublié',
    resetPassword: 'Nouveau mot de passe',
    signup: 'Créer un compte',
    signupSent: 'Inscription envoyée',
    signupConfirm: 'Confirmer votre adresse',
    invitation: 'Invitation',
    changePassword: 'Changer de mot de passe',
    security: 'Sécurité et e-mails',
    deleteAccount: 'Supprimer mon compte',
    dashboard: 'Vos évènements',
    newEvent: 'Nouvel évènement',
    event: 'Évènement',
    eventAccess: 'QR code et lien',
    eventMissions: 'Missions photo',
    eventModerators: 'Modérateurs',
    eventAnnouncements: 'Annonces',
    eventChallenge: 'Défi chronométré',
    eventGuestbook: 'Livre d’or',
    eventReveal: 'Révélation',
    eventTelegram: 'Telegram',
    eventGuests: 'Invités',
    eventAlbum: 'Album à télécharger',
    eventBestOf: 'Best-of',
    eventShare: 'Partager l’album',
    eventBefore: 'Préparer la soirée',
    eventDuring: 'Pendant la soirée',
    eventAfter: 'Après la soirée',
    moderation: 'Modération',
    stats: 'Statistiques de la soirée',
    settings: 'Réglages de l’évènement',
    customAmbiance: 'Ambiance Sur mesure',
    clientSpace: 'Espace client',
    site: 'Console de l’opérateur',
    siteClient: 'Client',
    siteAccounts: 'Comptes de l’instance',
    siteAudit: 'Journal de l’instance',
    siteStats: 'Statistiques de l’instance',
    siteTakedown: 'Retrait de contenu',
    siteSignups: 'Inscriptions',
    siteAnnouncements: 'Annonces aux hôtes',
    feedback: 'Votre avis',
    siteFeedback: 'Avis des hôtes',
  },
  /* ==== Spec 39: remove what has just appeared, in one gesture. Keep additions inside this block. ==== */
  /** The wall remote's page (spec 40): one column, a thumb, a room looking at the screen. */
  wallRemote: {
    title: 'Télécommande de l’écran',
    notLive: 'La télécommande sert pendant l’évènement.',
    loadFailed: 'La télécommande n’a pas pu être chargée.',
    status: {
      running: 'Le mur défile',
      pausedSince: (time: string) => `Le mur est en pause depuis ${time}`,
      paused: 'Le mur est en pause',
      /** `author` is a guest's name, said as written; `left` is the time left, already worded. */
      featured: (author: string, left: string) => `Photo de ${author} à l’écran · encore ${left}`,
      /** The part of the line that does not tick: what a screen reader is told, once. */
      featuredNow: (author: string) => `Photo de ${author} à l’écran`,
      featuredNowUnknown: 'Une photo est à l’écran',
      featuredUnknown: (left: string) => `Une photo est à l’écran · encore ${left}`,
      qrHidden: (time: string) => `Carte QR masquée · revient à ${time}`,
      qrHiddenUnknown: 'Carte QR masquée',
      /** How many walls are open now: zero is its own sentence (French counts it as singular). */
      screens: (count: number) =>
        count === 0
          ? 'Aucun écran ouvert : la télécommande ne commande rien pour l’instant.'
          : t.count(count, {
              one: '1 écran ouvert',
              other: `${t.number(count)} écrans ouverts`,
            }),
    },
    /** A time left, as the banner says it: under a minute in seconds, then minutes and seconds. */
    left: (seconds: number) => {
      if (seconds < 60) return `${seconds} s`
      const rest = seconds % 60
      const minutes = Math.floor(seconds / 60)
      return rest === 0 ? `${minutes} min` : `${minutes} min ${String(rest).padStart(2, '0')} s`
    },
    pause: 'Mettre tous les écrans en pause',
    resume: 'Reprendre tous les écrans',
    pauseHint:
      'Le mur reste en pause jusqu’à ce que vous le repreniez. Les annonces s’affichent quand même.',
    resumeHint:
      'Touchez le bouton pour relancer le défilement. Les annonces s’affichent quand même.',
    gridHint: 'Touchez une photo pour la retirer de l’écran ou la mettre en avant.',
    gridHintBeforeReveal:
      'Ces photos sont gardées pour le dévoilement. Touchez celle que vous ne voulez pas montrer.',
    photoGone: 'Cette photo n’est plus à l’écran.',
    photoGoneBeforeReveal: 'Cette photo a déjà été mise de côté.',
    openPhoto: (author: string, time: string) => `Photo de ${author}, envoyée à ${time}`,
    durationLegend: 'Pendant combien de temps',
    duration15: '15 s',
    duration30: '30 s',
    duration60: '1 min',
    durationUntilRemoved: 'jusqu’à ce que je la retire',
    putOnScreen: 'Mettre en avant',
    cancel: 'Annuler',
    clearFeatured: 'Retirer de l’avant',
    /** The host's moment (Guinguette, Riviera, Noces, Cabaret, Bivouac): a button only while the setting is on. */
    moment: {
      title: 'Moment spécial',
      /** `name` is the moment's own name (`wall.moments.names`). */
      launch: (name: string) => `Lancer «\u00a0${name}\u00a0»`,
      hint: (seconds: number) => `Dure environ ${seconds} secondes, sur tous les écrans.`,
      playing: (left: string) => `Déjà en cours · encore ${left}`,
    },
    qrTitle: 'Carte QR',
    hideQr: 'Masquer la carte QR',
    showQr: 'Montrer la carte QR',
    qrHint: 'La carte revient seule au bout de 10 minutes.',
    qrChallenge: 'Un défi est en cours : la carte reste visible.',
    qrSettingOff: 'La carte QR est masquée dans les réglages.',
    qrSettingLink: 'Ouvrir les réglages',
    announcementsTitle: 'Annonces',
    announcementsNone: 'Aucune annonce en cours.',
    announcementCounting: (left: string) => `Compte à rebours · encore ${left}`,
    announcementShowing: (left: string) => `À l’écran · encore ${left}`,
    cutAnnouncement: 'Couper l’annonce',
    nextTitle: 'À venir',
    launchNow: 'Lancer maintenant',
    launchBlocked: 'Une annonce de ce type est déjà à l’écran.',
    writeAnnouncement: 'Écrire une annonce',
  },
  removeFromScreen: {
    title: 'Retirer de l’écran',
    titleBeforeReveal: 'Retirer avant le dévoilement',
    hint: 'Les dernières photos montrées sur le mur. Toucher « Retirer » la fait disparaître de tous les écrans à l’instant.',
    hintBeforeReveal:
      'Ces photos sont gardées pour le dévoilement. Retirez celles que vous ne voulez pas montrer.',
    empty: 'Rien à l’écran pour l’instant.',
    emptyBeforeReveal: 'Aucune photo gardée pour l’instant.',
    remove: 'Retirer',
    removed: (author: string) => `Photo de ${author} retirée de l’écran.`,
    removedBeforeReveal: (author: string) => `Photo de ${author} retirée du dévoilement.`,
    undo: 'Annuler',
    removeFailed: 'La photo n’a pas pu être retirée. Réessayez.',
    restoreFailed: 'La photo n’a pas pu être remise à l’écran. Réessayez.',
    moreOptions: 'Plus d’options',
    removeAt: (author: string, time: string) => `Retirer la photo de ${author}, envoyée à ${time}`,
    moreOptionsOf: (author: string, time: string) =>
      `Plus d’options pour la photo de ${author}, envoyée à ${time}`,
    newPhotos: (count: number) =>
      t.count(count, {
        one: 'Une nouvelle photo',
        other: `${t.number(count)} nouvelles photos`,
      }),
    rejectTitle: 'Refuser cette photo ?',
    rejectBody:
      'La photo sort de l’album, du livre et de l’archive, et son auteur la voit « Non retenue ». Cela ne s’annule pas.',
    rejectConfirm: 'Refuser la photo',
    wallRemoved: 'Photo retirée · Z pour annuler',
    wallKeys: 'X retire la photo à l’écran, Z annule le retrait pendant 10 secondes.',
  },
  /*
   * The carton everywhere (spec 42, ADR 0024): the words of its eyebrows and the question of the
   * guestbook, declared together so that the screens that wear it only read them. The Appareil
   * jetable eyebrow is `reveal.title`, which the guest's surface reads as well.
   */
  carton: {
    eyebrowWelcome: 'Bienvenue',
    eyebrowTonight: 'Ce soir',
    eyebrowShare: 'Partagez vos photos',
    scanPrompt: 'Scannez, prenez, envoyez',
    guestbookPrompt: (eventName: string) => `Un petit mot pour ${eventName}\u00a0?`,
    sealReplied: 'Réponse enregistrée',
    eyebrowThanks: 'Merci',
    eyebrowAnnouncement: 'Annonce',
    sealClosed: 'Soirée terminée',
  },
  /* ==== Spec 43: the hosts' feedback. Keep additions inside these two blocks. ==== */
  /** The host's side: the card that asks, the page that is filled in like a card, their account's copy. */
  feedback: {
    cardEyebrow: 'Votre avis',
    cardTitle: 'Alors, cette soirée ?',
    cardBody: (eventName: string, photos: string) =>
      `«\u00a0${eventName}\u00a0» a reçu ${photos}. Deux minutes pour nous dire ce que vous en avez pensé\u00a0?`,
    cardGive: 'Donner mon avis',
    cardLater: 'Plus tard',
    cardNever: 'Non merci',
    cardLaterDone: 'D’accord, nous vous le redemanderons après une prochaine soirée.',
    cardNeverDone: 'C’est noté, nous ne vous le demanderons plus.',
    pageEyebrow: 'Après la fête',
    pageTitle: 'Racontez-nous votre soirée',
    ratingQuestion: 'Vous conseilleriez EventSlide à quelqu’un qui prépare une fête ?',
    ratingWords: ['Pas du tout', 'Bof', 'Pourquoi pas', 'Oui', 'Sans hésiter'],
    ratingOption: (rating: number) => `${rating} sur 5`,
    ratingRequired: 'Choisissez d’abord de un à cinq cœurs.',
    textLabel: 'Ce qui vous a plu, ce qui vous a manqué',
    textHint: 'Un moment, une anecdote, un défaut : tout nous aide.',
    textPlaceholder: 'Le mur a fait son effet quand…',
    textCount: (count: number, max: number) => `${count} / ${max}`,
    publishEyebrow: 'Sur le site',
    publishLabel: (site: string) =>
      `J’accepte que mon avis soit publié sur ${site}, éventuellement traduit dans d’autres langues.`,
    publishWhy: 'Un avis sincère aide d’autres personnes à se lancer pour leur fête.',
    publishRetract: 'Vous pourrez le retirer à tout moment depuis votre espace client.',
    publishNeedsText: 'Pour publier votre avis, écrivez-nous quelques mots.',
    nameLabel: 'Votre prénom',
    nameHint: 'Laissez vide pour rester anonyme.',
    occasionLabel: 'L’occasion',
    occasionNone: 'Ne pas préciser',
    occasions: {
      wedding: 'Mariage',
      birthday: 'Anniversaire',
      family: 'Fête de famille',
      friends: 'Soirée entre amis',
      company: 'Évènement d’entreprise',
      association: 'Association',
      other: 'Autre fête',
    },
    previewLabel: 'Aperçu',
    previewCaption: 'Votre avis tel qu’il apparaîtrait sur le site.',
    previewEmpty: 'Vos mots apparaîtront ici.',
    anonymous: 'Anonyme',
    signed: (who: string) => `— ${who}`,
    submit: 'Envoyer mon avis',
    thanksEyebrow: 'Merci',
    thanksTitle: 'C’est bien arrivé.',
    thanksNote: 'Chaque avis est lu, un par un.',
    thanksPublished: (site: string) =>
      `Si nous le publions sur ${site}, il apparaîtra signé comme dans l’aperçu.`,
    sealSent: 'Avis envoyé',
    backToEvent: 'Revenir à la soirée',
    backToEvents: 'Revenir à mes évènements',
    nothingTitle: 'Rien à faire ici pour le moment',
    nothingBody: 'Nous vous demanderons votre avis après votre prochaine soirée.',
    alreadyTitle: 'Merci pour votre avis',
    alreadyBody: 'Vous le retrouvez dans votre espace client, où vous pouvez aussi le retirer.',
    toAccount: 'Voir mon espace client',
    loadFailed: 'Cette page n’a pas pu être chargée.',
    accountTitle: 'Votre avis',
    accountGiven: (date: string) => `Envoyé le ${date}.`,
    accountPublished: (site: string | null) =>
      site === null ? 'Publication acceptée.' : `Publication acceptée sur ${site}.`,
    accountPrivate: 'Lu par l’équipe seulement, pas de publication.',
    accountUnpublish: 'Ne plus publier',
    accountUnpublished: 'Votre avis ne sera pas publié.',
    accountDelete: 'Supprimer mon avis',
    accountDeleteTitle: 'Supprimer votre avis ?',
    accountDeleteBody:
      'Il sera effacé. S’il était publié sur le site, il en sera retiré à la main dans les jours qui viennent.',
    accountDeleted: 'Votre avis est supprimé.',
  },
  /** The "send the album to your guests" card on the home page of a finished event. */
  albumCard: {
    title: 'Envoyez l’album à vos invités',
    body: 'La soirée est finie, les photos sont prêtes. Un lien suffit pour que vos invités les retrouvent et les téléchargent, sans compte et sans appli.',
    lifetimeHint: 'Le lien reste ouvert 30 jours. Toute personne qui le reçoit voit l’album.',
    create: 'Créer le lien',
    creating: 'Création du lien…',
    created:
      'Voici le lien, et un message prêt à envoyer. Copiez-le maintenant : le lien ne sera plus affiché.',
    messageLabel: 'Votre message',
    message: (eventName: string, url: string, until: string) =>
      `Merci d’avoir fait de «\u00a0${eventName}\u00a0» une si belle soirée\u00a0!\nToutes les photos sont ici\u00a0: ${url}\nLe lien reste ouvert jusqu’au ${until}.`,
    tabsLabel: 'Format du message',
    tabText: 'Texte',
    tabHtml: 'HTML pour un site',
    htmlLabel: 'HTML à coller',
    copyHtml: 'Copier le HTML',
    htmlCopied: 'HTML copié.',
    siteHint:
      'Pour un site de mariage ou un faire-part en ligne\u00a0: collez le HTML dans une page de votre site. Copiez-le maintenant\u00a0: le lien ne sera plus affiché.',
    copyMessage: 'Copier le message',
    copied: 'Message copié.',
    copyFailed:
      'Votre navigateur n’a pas voulu copier. Le message est sélectionné : copiez-le à la main.',
    share: 'Partager',
    later: 'Plus tard',
    never: 'Non merci',
    leaveWarning:
      'Le lien n’a pas été copié et ne sera plus affiché. Quitter cette page quand même ?',
    options: 'Choisir une durée ou un mot de passe',
    mailTick: (count: number) =>
      t.count(count, {
        one: 'Envoyer aussi le lien par e-mail à l’invité qui l’a demandé',
        other: `Envoyer aussi le lien par e-mail aux ${t.number(count)} invités qui l’ont demandé`,
      }),
    mailHint:
      'Seuls les invités qui ont donné leur adresse pour cette fête reçoivent le message. Vous ne voyez jamais ces adresses.',
    mailSending: (count: number) =>
      t.count(count, {
        one: 'Envoi du lien à 1 invité…',
        other: `Envoi du lien à ${t.number(count)} invités…`,
      }),
    mailDone: (count: number) =>
      t.count(count, { one: 'Envoyé à 1 invité', other: `Envoyé à ${t.number(count)} invités` }),
    mailPartial: (sent: number, unsent: number) =>
      `${t.count(sent, { one: '1 envoyé', other: `${t.number(sent)} envoyés` })}, ${t.count(unsent, { one: '1 n’a pas pu partir', other: `${t.number(unsent)} n’ont pas pu partir` })} (limite d’envois du jour ou refus de la messagerie). Un nouveau lien, avec la case cochée, sera envoyé à tous les invités.`,
    mailDegraded:
      'Le lien est créé. L’envoi aux invités n’a pas pu être préparé\u00a0: envoyez-leur le lien vous-même.',
  },
  /** The operator's page: every feedback, its agreement to publish, and what the operator did with it. */
  siteFeedback: {
    title: 'Avis des hôtes',
    intro:
      'Les avis laissés par les organisateurs après leur soirée. Seuls ceux dont la publication est acceptée peuvent aller sur le site.',
    onlyPublishable: 'Publication acceptée seulement',
    empty: 'Aucun avis pour le moment.',
    emptyFiltered: 'Aucun avis dont la publication est acceptée.',
    status: {
      new: 'À traiter',
      published: 'Publié',
      set_aside: 'Écarté',
      withdrawn: 'Retiré',
    },
    withdrawnNote: (id: string) => `Retiré par son auteur\u00a0: enlevez l’entrée ${id} du site.`,
    publishYes: 'Publication acceptée',
    publishNo: 'Pas de publication',
    rating: (rating: number) => `${rating} sur 5`,
    anonymous: 'Anonyme',
    erasedClient: 'Client effacé',
    copy: 'Copier pour le site',
    copied: 'Entrée copiée.',
    copyFailed: 'La copie n’a pas fonctionné : sélectionnez le texte à la main.',
    markPublished: 'Marquer publié',
    setAside: 'Écarter',
    reopen: 'Remettre à traiter',
    clear: 'Effacer la trace',
    changed: 'Avis mis à jour.',
    cleared: 'Trace effacée.',
    nav: 'Avis',
    disabled: 'Cette instance ne demande pas l’avis des hôtes.',
    disabledHint:
      'La demande s’active dans la configuration du serveur, comme l’explique la documentation.',
  },
} as const

/**
 * The shape every other table has to have.
 *
 * `messageForCode` used to live here and now lives in `translations.ts`, with the rest
 * of what knows about more than one language: resolving a server error code takes a
 * table, and a table takes a locale.
 */
export type Translations = typeof fr
