import { formattersFor } from './formatters'
import type { UiText } from './translations'

/**
 * Italian, for every surface: the guest’s phone, the host’s and the moderators’
 * consoles, and the projected wall.
 *
 * The type on this table is `UiText` — the whole of `fr.ts`, every literal widened to
 * `string` — so a key added to the French table fails the build here until this one
 * carries it. `translations.ts` has the argument, including the guest-only one it
 * reversed.
 *
 * Register: `Lei` in every sentence, the consoles and the printed cards included, sentence case,
 * no exclamation marks. The app is the host’s voice speaking to somebody else’s guest, or speaking
 * to the host, so `tu` addresses neither; `voi` only where several people are spoken to at once.
 * Control labels are the bare imperative — `Riprova`, `Invia`, `Chiudi` — which an Italian reader
 * takes as the name of an action rather than as a form of address; it is the same neutrality the
 * French table gets from its infinitives. A recording is a `video`, never the code’s word `clip`.
 *
 * Typography: accents are written out (`più`, `può`, `perché`), never an apostrophe
 * standing in for one; the apostrophe is U+2019 (’), never the ASCII one; quotation
 * marks are « … ».
 */

const t = formattersFor('it')

/**
 * "all’1:00" but "alle 13:00": the article agrees with the hour, and the time arrives already
 * formatted by the browser ("1:00", "01:00"), so the hour is read off its front.
 */
const atTime = (time: string): string =>
  /^0?1(?![0-9])/.test(time) ? `all’${time}` : `alle ${time}`

export const it: UiText = {
  app: {
    name: 'EventSlide',
    loading: 'Caricamento…',
    loadFailed: 'Caricamento non riuscito',
    retry: 'Riprova',
    cancel: 'Annulla',
    close: 'Chiudi',
    save: 'Salva',
    confirm: 'Conferma',
    language: 'Lingua',
  },

  join: {
    title: 'Entri nella serata',
    codeLabel: 'Codice della serata',
    codeHint: 'Il codice indicato sul cartoncino o sullo schermo.',
    nameLabel: 'Il suo nome',
    nameHint: (max: number) =>
      `Apparirà sotto le sue foto (al massimo ${t.number(max)} caratteri). Può lasciarlo vuoto.`,
    submit: 'Entra',
    submitting: 'Connessione…',
    welcome: (eventName: string) => `Benvenuti a ${eventName}`,
    logoAlt: (eventName: string) => `Logo di ${eventName}`,
    anonymous: 'Resta anonimo',
    /* Navigation pass, batch A: leaving a wrong event, a code that opens nothing, the way to the organiser area. */
    notYourEvening: 'Non è la sua festa?',
    notOpenHint:
      'Se ha scansionato un codice QR, la serata potrebbe non essere ancora aperta o essere già finita. Riprovi tra un momento o chieda agli organizzatori.',
    albumHint: 'La festa è passata? Chieda all’organizzatore il link dell’album.',
    /* UX pass H2: "not your evening" asks before it wipes the device. */
    leaveTitle: 'Uscire da questa serata su questo telefono?',
    leaveBody:
      'Le foto e i messaggi vocali ancora in attesa di invio da questo telefono saranno eliminati. Per gestire o cancellare le foto già inviate dovrà unirsi di nuovo alla serata. Restano sullo schermo.',
    leaveConfirm: 'Esci dalla serata',
    leaveCancel: 'Resta',
    /* Draft event (UX pass G8b): a right code on an event that has not opened. */
    notOpenYetTitle: 'Questa serata non è ancora aperta',
    notOpenYetOpensAt: (when: string) => `Apertura prevista: ${when}.`,
    notOpenYetLater: 'Il suo codice è corretto. Torni tra un po’ o chieda agli organizzatori.',
    tryAgain: 'Riprova',
    otherCode: 'Inserisci un altro codice',
    organiserLink: 'Area organizzatori',
  },

  upload: {
    intro: 'Aggiunga le sue foto. Appariranno sullo schermo dopo l’approvazione.',
    addPhotos: 'Scegli tra le foto',
    takePhoto: 'Scatta una foto',
    captionPlaceholder:
      'Due parole per accompagnare le sue foto? Appariranno con loro sullo schermo.',
    captionPlaceholderClip:
      'Due parole per accompagnare il suo video? Appariranno con lui sullo schermo.',
    takePhotoOrClip: 'Scatta una foto o un video',
    addPhotosOrClips: 'Scegli tra le foto e i video',
    clipLimitLine: (seconds: number) =>
      `Video: ${t.number(seconds)}\u00a0s al massimo, mostrato senza audio.`,
    sendWithClip: (count: number) =>
      t.count(count, {
        one: 'Invia la foto e il video',
        other: `Invia le ${t.number(count)} foto e il video`,
      }),
    pickOneClipOnly: 'Un video alla volta: è stato tenuto solo il primo.',
    pickRefused: (name: string, withClips: boolean) =>
      withClips
        ? `«${name}» non è una foto né un video ed è stato escluso.`
        : `«${name}» non è una foto ed è stato escluso.`,
    pickHeavy: (name: string) => `«${name}» è molto grande: prepararlo può richiedere un momento.`,
    pickClipStillSending: 'Un video è già in viaggio: scelga il prossimo quando sarà arrivato.',
    captionLabel: 'Didascalia',
    captionHint: (max: number) => `${t.number(max)} caratteri al massimo.`,
    send: 'Invia',
    sendCount: (count: number) =>
      t.count(count, { one: 'Invia la foto', other: `Invia le ${t.number(count)} foto` }),
    queueEmpty: 'Nessuna foto selezionata al momento.',
    foldPane: 'Riduci',
    /* The pane while a guestbook message is written (spec 55, 3.9): one line that leads back to it. */
    writingBack: 'Torna alle foto',
    writingPhotos: (count: number) =>
      t.count(count, { one: '1 foto scelta', other: `${t.number(count)} foto scelte` }),
    writingVideo: '1 video scelto',
    writingPhotosAndVideo: (count: number) =>
      t.count(count, {
        one: '1 foto e 1 video scelti',
        other: `${t.number(count)} foto e 1 video scelti`,
      }),
    openPane: 'Invia una foto',
    openPaneReady: (count: number) =>
      t.count(count, {
        one: 'Riapri il pannello: 1 foto pronta',
        other: `Riapri il pannello: ${t.number(count)} foto pronte`,
      }),
    itemPending: 'Pronta',
    itemUploading: 'Invio in corso',
    itemDone: 'Inviata',
    itemDuplicate: 'Già inviata',
    itemFailed: 'Non inviata',
    mine: 'I suoi invii',
    statusPending: 'In attesa di approvazione',
    statusPublished: 'Sullo schermo',
    statusRejected: 'Non selezionata',
    statusHidden: 'Rimossa dallo schermo',
    deleteOwn: 'Elimina',
    deleteOwnConfirm: 'Eliminare questa foto? L’operazione è definitiva.',
    eraseOpen: 'Elimina tutto quello che ho inviato',
    eraseTitle: 'Eliminare tutto?',
    eraseBody:
      'Le sue foto, i video, le didascalie, le reazioni e il suo nome saranno cancellati dalla serata: dallo schermo, dall’album e dall’elenco dell’organizzatore. L’operazione è definitiva.',
    eraseLimits:
      'Una copia già salvata dall’organizzatore o da un altro invitato, o catturata da qualcuno con uno screenshot, non si può riprendere.',
    eraseConfirm: 'Sì, elimina tutto',
    eraseCancel: 'No, le tengo',
    eraseFailed:
      'L’eliminazione non è andata a buon fine. Riprovi, oppure chieda all’organizzatore.',
    eraseDoneTitle: 'Fatto',
    eraseDone:
      'Tutto quello che aveva inviato è stato eliminato dalla serata. Questo telefono non è più collegato a questa serata.',
    revokedTitle: 'Il suo accesso è stato rimosso',
    revokedBody:
      'L’organizzatore ha rimosso il suo accesso: non può più inviare foto. Può ancora eliminare tutto quello che ha inviato.',

    itemPreparing: 'Preparazione…',
    queueLabel: 'Foto da inviare',
    queueSummary: (done: number, total: number) =>
      t.count(done, {
        one: `${t.number(done)} inviata su ${t.number(total)}`,
        other: `${t.number(done)} inviate su ${t.number(total)}`,
      }),
    queueFailed: (count: number) =>
      t.count(count, {
        one: 'Un invio non è riuscito.',
        other: `${t.number(count)} invii non sono riusciti.`,
      }),
    /**
     * What the pane says once every photo of the batch has arrived, in one line: how many, and
     * how many of them the event already held. The rows behind it keep each photo's own word.
     * Counted by `t.count`, so the agreement is the language's own, zero included.
     */
    queueDone: (arrived: number, already: number) => {
      if (already > 0 && already === arrived) {
        return t.count(arrived, {
          one: 'Questa foto era già stata inviata',
          other: `Queste ${t.number(arrived)} foto erano già state inviate`,
        })
      }
      const sent = t.count(arrived, {
        one: `${t.number(arrived)} foto inviata`,
        other: `${t.number(arrived)} foto inviate`,
      })
      if (already === 0) return sent
      const there = t.count(already, {
        one: `${t.number(already)} era già presente`,
        other: `${t.number(already)} erano già presenti`,
      })
      return `${sent} (${there})`
    },
    queueViewMine: 'Vedi i miei invii',
    queueDetails: 'Dettagli',
    queueDismiss: 'Nascondi il riepilogo',
    itemAlt: (position: number) => `Foto ${t.number(position)} da inviare`,
    itemProgress: (position: number) => `Invio della foto ${t.number(position)}`,
    removeItem: (position: number) => `Rimuovi la foto ${t.number(position)}`,
    retryItem: (position: number) => `Invia di nuovo la foto ${t.number(position)}`,
    captionRemaining: (remaining: number) =>
      t.count(remaining, {
        one: `${t.number(remaining)} carattere rimasto.`,
        other: `${t.number(remaining)} caratteri rimasti.`,
      }),
    signedAs: (name: string) => `Le sue foto appariranno con il nome ${name}.`,
    signedAnonymous: 'Le sue foto appariranno senza nome.',
    mineEmpty: 'Non ha ancora inviato nessuna foto.',
    mineFailed: 'Non è stato possibile aggiornare l’elenco dei suoi invii. Riprovi.',
    mineAlt: 'La sua foto',
    /* "Levez les yeux" (UX review 2026-10-30): a photo of the guest's goes from waiting to on the wall. */
    photoDeveloped: 'Approvata! Tra un istante sarà sullo schermo: alzi lo sguardo.',
    photoDevelopedAway: 'È già passata sullo schermo.',
    deleteOwnNumbered: (position: number) => `Elimina la foto ${t.number(position)}`,
    notJoinedTitle: 'Entri nella serata per inviare le sue foto',
    notJoinedHint: 'Scansioni di nuovo il codice QR, oppure inserisca il codice della serata.',
    notJoinedAction: 'Inserisci il codice',
    /* Navigation pass, batch A: a gallery the server no longer serves. */
    galleryUnavailable: 'Questa serata non è più disponibile. Non può più inviare foto.',
    rowUnavailable: 'Serata non disponibile.',
    galleryUnavailableAction: 'Inserisci di nuovo il codice',

    missionsTitle: 'Missioni',
    missionsHint: 'Tocchi una missione, poi invii la sua foto.',
    missionDone: 'Fatto',
    missionChosen: 'Scelta',
    missionDoneByRoom: 'Già fotografata',
    missionFor: (prompt: string) => `Queste foto conteranno per «${prompt}».`,

    itemQueued: 'Partirà appena la rete ritorna',
    itemExpiredHint:
      'Non è stato possibile inviare questa foto. La invii di nuovo se ce l’ha ancora.',
    offlineTitle: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto è in attesa della rete`,
        other: `${t.number(count)} foto sono in attesa della rete`,
      }),
    offlineHint:
      'Sono salvate sul suo telefono e partiranno appena la connessione ritorna. Può chiudere questa pagina.',
    offlineSending: 'Invio delle foto in attesa…',
    offlineRetry: 'Invia ora',

    /* Guest traps and end-of-evening pass (revue UX 30/10: INV-1, 4, 7, 8). */
    offlineHintNoSync:
      'Sono salvate sul suo telefono e partiranno appena la connessione ritorna. Tenga questa pagina aperta fino ad allora.',
    queueReady: (count: number) =>
      t.count(count, {
        one: 'Una foto pronta: tocchi Invia.',
        other: `${t.number(count)} foto pronte: tocchi Invia.`,
      }),
    leaveWaitCount: (done: number, total: number) =>
      `Attenda, invio in corso (${t.number(done)}/${t.number(total)})`,
    leaveWait: 'Attenda, invio in corso…',
    endedTitle: 'Per stasera è finita.',
    endedThanks: (count: number) =>
      t.count(count, {
        one: 'Grazie per la sua foto!',
        other: `Grazie per le sue ${t.number(count)} foto!`,
      }),
    endedThanksNone: 'Grazie di essere stati con noi!',
    endedAlbum: 'Gli organizzatori condivideranno l’album.',
    endedPending: (count: number) =>
      t.count(count, {
        one: 'Una foto attende ancora la convalida dell’organizzatore.',
        other: `${t.number(count)} foto attendono ancora la convalida dell’organizzatore.`,
      }),
    queueClosed: (count: number) =>
      t.count(count, {
        one: 'La serata è finita: questa foto non è stata inviata.',
        other: 'La serata è finita: queste foto non sono state inviate.',
      }),

    installTitle: 'Tenga la serata a portata di mano',
    installHint:
      'Aggiunga la serata alla schermata Home per ritrovarla più tardi, senza cercare il codice QR.',
    installIosHint: 'Apra il menu Condividi, poi scelga «Aggiungi a Home».',
    installAction: 'Aggiungi alla schermata Home',
    installDismiss: 'Nascondi questo suggerimento',

    clipSection: 'Video',
    clipHint: (seconds: number, megabytes: number) =>
      `${t.number(seconds)} secondi e ${t.number(megabytes)} MB al massimo. Il video viene riprodotto senza audio.`,
    clipSend: 'Invia il video',
    clipDiscard: 'Rimuovi questo video',
    clipCancel: 'Annulla l’invio',
    clipAlreadySent:
      'Questo video è già sul server. Verrà elaborato e poi proposto all’organizzatore.',
    clipChosen: 'Video pronto da inviare',
    clipSize: (megabytes: number) => `${t.number(megabytes)} MB`,
    clipTooLarge: (megabytes: number) =>
      `Questo video supera ${t.number(megabytes)} MB. Registri una sequenza più breve.`,
    clipTooLong: (seconds: number) =>
      `Questo video supera ${t.number(seconds)} secondi. Registri una sequenza più breve.`,
    clipNotAVideo: 'Questo file non è un video.',
    /**
     * The trim screen (spec 16), opened in place of a "too long" refusal. Nothing on it
     * can be wrong: the handles keep the range valid, so there is no error sentence here.
     */
    clipTrimTitle: (seconds: number) => `Scelga i ${t.number(seconds)} secondi da tenere`,
    clipTrimStart: 'Inizio dell’estratto',
    clipTrimEnd: 'Fine dell’estratto',
    clipTrimValue: (seconds: number) => `${t.number(seconds)} secondi`,
    clipTrimSummary: (seconds: number, maxSeconds: number) =>
      `Estratto: ${t.number(seconds)} s su ${t.number(maxSeconds)} s al massimo`,
    clipTrimPlay: 'Riproduci l’estratto',
    clipTrimPause: 'Metti in pausa l’estratto',
    clipTrimNoPreview:
      'Nessuna anteprima su questo dispositivo. L’estratto verrà comunque tagliato.',
    clipTrimWholeFileSent:
      'Viene conservato solo l’estratto scelto. Se questo telefono non riesce a tagliarlo, viene inviato l’intero video e poi tagliato.',
    clipSendTrimmed: 'Invia questo estratto',
    clipUploading: 'Invio del video…',
    clipQueued: 'In coda…',
    clipRunning: 'Elaborazione del video…',
    clipDone: 'Video inviato. Apparirà sullo schermo dopo l’approvazione.',
    clipProgress: 'Invio del video',
    clipQueueFullRetry: (seconds: number) =>
      seconds <= 1
        ? 'Molti video sono in elaborazione. Riprovi tra un istante.'
        : `Molti video sono in elaborazione. Riprovi tra ${t.number(seconds)} secondi.`,
    clipQueueFreed: 'La coda si è liberata. Può inviare di nuovo il video.',
    clipStillWorking:
      'L’elaborazione di questo video sta richiedendo più tempo del previsto. Ricarichi la pagina tra qualche minuto per sapere se è andata a buon fine.',
    clipNotQueued:
      'I video non restano in attesa sul suo telefono: sono troppo pesanti. Riprovi quando la connessione ritorna.',
    mineClipAlt: 'Il suo video',
    mineClipBadge: 'Video',
    mineClipLength: (seconds: number) => `Video · ${t.number(seconds)} s`,
    mineMission: (prompt: string) => `Missione: ${prompt}`,
    mineChallenge: 'Sfida',
    introImmediate: 'Aggiunga le sue foto. Appariranno subito sullo schermo.',
    noticeLink: 'Come vengono usate le sue foto',
    noticeTitle: 'Prima della sua prima foto',
    noticeEyebrow: 'Da sapere',
    noticeChangedTitle: 'Queste informazioni sono cambiate',
    noticeChangedHint:
      'Le regole sono cambiate da quando ha accettato, senza che possiamo dire quali. I dettagli le riportano tutte.',
    noticeAcknowledge: 'Ho capito',
    noticeGist: {
      seen: {
        afterReview:
          'Una volta approvate, le sue foto vanno sullo schermo, agli invitati e nell’album che l’organizzatore può condividere.',
        immediate:
          'Le sue foto vanno subito sullo schermo, agli invitati e nell’album che l’organizzatore può condividere.',
      },
      held: 'Fino alla rivelazione, le vedono solo l’organizzatore e i moderatori.',
      heldAt: (time: string) =>
        `Fino alla rivelazione alle ${time}, le vedono solo l’organizzatore e i moderatori.`,
      heldOn: (when: string) =>
        `Fino alla rivelazione, il ${when}, le vedono solo l’organizzatore e i moderatori.`,
      keptDays: (days: number) =>
        t.count(days, {
          one: `Vengono eliminate ${t.number(days)} giorno dopo che l’organizzatore ha chiuso la serata.`,
          other: `Vengono eliminate ${t.number(days)} giorni dopo che l’organizzatore ha chiuso la serata.`,
        }),
      keptUntilErased: 'Restano finché l’organizzatore non le elimina.',
      askHost: 'Per farne rimuovere una, chieda all’organizzatore.',
      selfRemovalSeconds: (seconds: number) =>
        t.count(seconds, {
          one: `${t.number(seconds)} secondo dopo l’invio per eliminare una foto non approvata; poi, chieda all’organizzatore.`,
          other: `${t.number(seconds)} secondi dopo l’invio per eliminare una foto non approvata; poi, chieda all’organizzatore.`,
        }),
      selfRemovalMinutes: (minutes: number) =>
        t.count(minutes, {
          one: `${t.number(minutes)} minuto dopo l’invio per eliminare una foto non approvata; poi, chieda all’organizzatore.`,
          other: `${t.number(minutes)} minuti dopo l’invio per eliminare una foto non approvata; poi, chieda all’organizzatore.`,
        }),
      selfRemovalHours: (hours: number) =>
        t.count(hours, {
          one: `${t.number(hours)} ora dopo l’invio per eliminare una foto non approvata; poi, chieda all’organizzatore.`,
          other: `${t.number(hours)} ore dopo l’invio per eliminare una foto non approvata; poi, chieda all’organizzatore.`,
        }),
    },
    noticeReadDetail: 'Leggi il dettaglio',
    noticeWhatHappens: 'Cosa succede alle sue foto',
    noticeWhoSees: 'Chi vede le sue foto',
    noticeHowLong: 'Per quanto tempo vengono conservate',
    noticeRemoval: 'Come farne rimuovere una',
    noticeMetadataStripped:
      'La posizione e i dati del dispositivo vengono rimossi da ogni foto al suo arrivo.',
    noticePublication: {
      afterReview: 'L’organizzatore approva ogni foto prima che appaia sullo schermo.',
      immediate:
        'Appaiono sullo schermo appena arrivano. L’organizzatore può rimuovere qualsiasi foto in ogni momento.',
    },
    noticeAudiences: {
      wall: 'Chiunque guardi lo schermo dell’evento, in sala o tramite il suo link, una volta che la foto vi compare.',
      guestFeed:
        'Gli altri invitati della serata, sul loro telefono, in «Foto della serata»: vedono la foto mostrata sullo schermo, con il suo nome se ne ha indicato uno, e la didascalia.',
      organisers:
        'L’organizzatore e il suo staff, che vedono tutto ciò che invia e possono scaricare le foto mostrate sullo schermo.',
      sharedGallery:
        'Le persone a cui l’organizzatore invia un link privato all’album, se ne crea uno, e quelle a cui il link viene inoltrato: possono vedere e scaricare in piena risoluzione le foto mostrate sullo schermo, finché il link non scade o viene ritirato.',
    },
    /** Said after the audiences, only on an evening where saving is on (spec 24). */
    noticeGuestSave:
      'Gli altri invitati possono salvare la sua foto sul proprio telefono, senza il luogo né la fotocamera con cui è stata scattata. Una copia salvata non si può riprendere.',
    noticeRetentionDays: (days: number) =>
      t.count(days, {
        one: `Vengono eliminate automaticamente ${t.number(days)} giorno dopo che l’organizzatore ha terminato la serata.`,
        other: `Vengono eliminate automaticamente ${t.number(days)} giorni dopo che l’organizzatore ha terminato la serata.`,
      }),
    noticeRetentionNone:
      'Non è prevista alcuna eliminazione automatica: restano finché l’organizzatore non le elimina.',
    noticeRemovalSeconds: (seconds: number) =>
      t.count(seconds, {
        one: `Può eliminarne una da sé entro ${t.number(seconds)} secondo dall’invio, finché non è stata approvata.`,
        other: `Può eliminarne una da sé entro ${t.number(seconds)} secondi dall’invio, finché non è stata approvata.`,
      }),
    noticeRemovalMinutes: (minutes: number) =>
      t.count(minutes, {
        one: `Può eliminarne una da sé entro ${t.number(minutes)} minuto dall’invio, finché non è stata approvata.`,
        other: `Può eliminarne una da sé entro ${t.number(minutes)} minuti dall’invio, finché non è stata approvata.`,
      }),
    noticeRemovalHours: (hours: number) =>
      t.count(hours, {
        one: `Può eliminarne una da sé entro ${t.number(hours)} ora dall’invio, finché non è stata approvata.`,
        other: `Può eliminarne una da sé entro ${t.number(hours)} ore dall’invio, finché non è stata approvata.`,
      }),
    noticeRemovalOtherwise:
      'Altrimenti, lo chieda all’organizzatore: può eliminare qualsiasi foto.',
    noticeRemovalAskHost: 'Lo chieda all’organizzatore: può eliminare qualsiasi foto.',
    noticeErasure: (action: string, section: string) =>
      `Può anche eliminare tutto dal suo telefono: «${action}», sotto «${section}».`,
    clipDoneImmediate: 'Video inviato. Sta per apparire sullo schermo.',

    /* ---- Added by guest reactions. ---- */

    reactionKinds: {
      love: 'Adoro',
      laugh: 'Ahah',
      wow: 'Wow',
      cheers: 'Cin cin',
      clap: 'Applausi',
    },
    reactionsGroup: (position: number) => `Reagisci alla foto ${t.number(position)}`,
    reactionsFailed: 'Non è stato possibile caricare le reazioni.',
  },

  ui: {
    dialogClose: 'Chiudi la finestra',
    tourStep: (step: number, total: number) => `Passo ${step} di ${total}`,
    tourNext: 'Avanti',
    tourPrevious: 'Indietro',
    tourSkip: 'Salta',
    tourFinish: 'Fine',
    tourLater: 'Più tardi',
    tourStart: 'Fai il giro',
    dismissNotification: 'Nascondi questa notifica',
    percent: (value: number) => t.percent(value),
    optional: 'Facoltativo',
  },

  shell: {
    skipToContent: 'Vai al contenuto principale',
    sessionChecking: 'Verifica della sua sessione…',
    sessionFailed:
      'Non è stato possibile verificare la sua sessione. Controlli la rete, poi riprovi.',
    crashTitle: 'Questa schermata si è interrotta',
    crashHint: 'Non si è perso nulla: le sue foto sono sul server. Riprovi per continuare.',
    notFoundTitle: 'Pagina non trovata',
    notFoundHint:
      'Questo indirizzo non esiste. Controlli il link, oppure torni alla pagina iniziale.',
    notFoundHome: 'Torna alla pagina iniziale',
    /* Navigation pass, batch B: the way home from a 404 or a crash, and the expired-session banner. */
    hostHome: 'Vai ai suoi eventi',
    sessionExpired: 'La sua sessione è scaduta.',
    sessionExpiredAction: 'Acceda di nuovo',
    sessionExpiredKeeps:
      'L’accesso si apre in una nuova scheda: poi torni qui, ciò che ha scritto è rimasto.',
    crashAutoRetry: 'Un nuovo tentativo partirà automaticamente tra un istante…',
  },

  consoleErrors: {
    'event.notFound': 'Non ha accesso a questa serata, o non esiste più.',
  },

  errors: {
    'feedback.alreadyGiven': 'Ha già dato la sua opinione. Grazie!',
    'feedback.notPublishable': 'L’autore non ha accettato la pubblicazione.',
    'feedback.notAsked': 'Questa festa non attende la sua opinione.',
    'feedback.notFound': 'Questa opinione non esiste più.',
    'feedback.withdrawn': 'Questa opinione è stata ritirata dal suo autore.',
    'feedback.notWithdrawn': 'Si può cancellare solo un’opinione ritirata.',
    'feedback.ratingInvalid': 'Scelga da uno a cinque cuori.',
    'feedback.textInvalid': 'Questo testo contiene un carattere non accettato.',
    'feedback.textTooLong': 'Questo testo è troppo lungo.',
    'feedback.textRequired': 'Per pubblicare la sua opinione, ci scriva qualche parola.',
    'feedback.publishInvalid': 'Questa scelta di pubblicazione non è accettata.',
    'feedback.localeInvalid': 'Questa lingua non è supportata.',
    'feedback.signatureInvalid': 'Questo nome contiene un carattere non accettato.',
    'feedback.signatureTooLong': 'Questo nome è troppo lungo.',
    'feedback.occasionInvalid': 'Questa occasione non è nell’elenco.',
    'clientName.empty': 'Dia un nome al cliente.',
    'clientName.tooLong': 'Questo nome è troppo lungo.',
    'clientName.invalid': 'Questo nome contiene un carattere non accettato.',
    'clientCeilings.maxEventsInvalid': 'Questo numero di eventi non è accettato.',
    'clientCeilings.maxEventsPerPeriodInvalid':
      'Questo numero di eventi per periodo non è accettato.',
    'clientCeilings.maxTotalBytesInvalid': 'Questo spazio totale non è accettato.',
    'clientCeilings.maxEventQuotaBytesInvalid': 'Questa quota di evento non è accettata.',
    'clientCeilings.maxRetentionDaysInvalid':
      'Questa durata di conservazione non è accettata: da 1 a 3.650 giorni.',
    'clientCeilings.maxLiveDaysInvalid':
      'Questa durata di evento in corso non è accettata: da 1 a 365 giorni.',
    'clientCeilings.periodStartedAtInvalid': 'Questo inizio di periodo non è accettato.',
    'clientCeilings.clipsAllowedInvalid': 'Questa impostazione dei video non è accettata.',
    'clientCeilings.channelsAllowedInvalid':
      'Questa impostazione di messaggistica non è accettata.',
    'clientCeilings.booksAllowedInvalid':
      'Questa impostazione del libro fotografico non è accettata.',
    'clientCeilings.liveAllowedInvalid': 'Questa impostazione di apertura non è accettata.',
    'siteLookup.queryInvalid':
      'Inserisca un identificativo, un codice, un indirizzo o il nome di un evento (300 caratteri al massimo).',
    'takedown.hostReasonInvalid':
      'Il motivo per l’organizzatore deve stare in al massimo 500 caratteri.',
    'hostAnnouncement.subjectInvalid':
      'L’oggetto deve stare su una riga di al massimo 150 caratteri.',
    'hostAnnouncement.textInvalid': 'Il messaggio deve avere da 1 a 5000 caratteri.',
    'hostAnnouncement.linkInvalid':
      'Il link deve essere un indirizzo https:// di al massimo 500 caratteri, senza spazi.',
    'hostAnnouncement.mailerRequired':
      'Questa istanza non invia posta: nessun annuncio può partire.',
    'hostAnnouncement.noRecipients': 'Non c’è nessun proprietario attivo a cui scrivere.',
    'hostAnnouncement.duplicate':
      'Questo annuncio è stato appena salvato: le stesse parole stanno ancora partendo o sono partite meno di dieci minuti fa.',
    'audit.reasonInvalid':
      'Il motivo deve stare su una riga di al massimo 200 caratteri, senza indirizzo e-mail.',
    'reset.mailerRequired':
      'Questa istanza non invia posta: non è possibile emettere alcun link di reimpostazione.',
    'reset.mailNotSent':
      'Il server di posta ha rifiutato il messaggio. Nessun link è stato emesso.',
    'reset.approverUnavailable':
      'Questo account non appartiene ad alcun cliente, o ne ha più di uno: nessun proprietario può approvare la richiesta.',
    'reset.requestNotFound': 'Questa richiesta non esiste o non è ancora stata approvata.',
    'reset.tooManyForAddress':
      'Questo indirizzo ha già ricevuto diverse reimpostazioni. Riprovi tra un’ora.',
    'account.disabled': 'Questo account è disattivato.',
    'account.operatorProtected':
      'L’account di un operatore non può essere né disattivato né eliminato.',
    'account.holdsEvents': 'Questo account possiede un evento: lo trasferisca o lo elimini prima.',
    'account.holdsMedia':
      'Questo account ha caricato foto o video, i cui file resterebbero sul disco.',
    'account.holdsReviews':
      'Questo account ha esaminato delle foto, le cui righe portano il suo nome.',
    'account.lastClientOwner':
      'Questo account è l’unico proprietario di un cliente che ha ancora membri o eventi: aggiunga un proprietario o concluda l’incarico del cliente.',
    'client.graceInvalid': 'Questo termine non è accettato. Indichi un numero intero di giorni.',
    'client.offboarding':
      'L’incarico di questo cliente sta per concludersi: la sua sospensione non si può revocare.',
    'client.purgeHeld':
      'Un evento di questo cliente ha l’eliminazione congelata per conservare una prova. Sblocchi il congelamento prima di eliminare il cliente.',
    'client.eraseIncomplete':
      'L’eliminazione non è andata a buon fine. Ciò che è stato eliminato resta eliminato, nessuna e-mail è partita e il cliente resta sospeso: riprovi, oppure la pulizia automatica la completerà.',
    unknown: 'Si è verificato un errore. Riprovi tra un istante.',
    network: 'La connessione si è interrotta. Controlli la rete, poi riprovi.',
    'request.invalid': 'Le informazioni inviate non sono valide.',

    'auth.invalidCredentials': 'Indirizzo e-mail o password non corretti.',
    'auth.required': 'Acceda per continuare.',
    'auth.forbidden': 'Non ha i permessi per questa azione.',
    'auth.passwordChangeRequired': 'Scelga una nuova password prima di continuare.',
    'auth.invalidToken': 'Questo link non è più valido. Ne richieda uno nuovo.',
    'auth.invalidSecondFactor':
      'Questo codice non è valido. Attenda il successivo nella sua app, oppure usi un codice di recupero.',
    'auth.secondFactorExpired': 'Questo accesso è scaduto. Ricominci con la password.',
    'auth.tooManySecondFactorAttempts': 'Troppi codici errati. Riprovi tra un quarto d’ora.',
    'auth.secondFactorRequired': 'Questo account deve prima superare la verifica in due passaggi.',
    'auth.stepUpRequired': 'Confermi la sua identità per continuare.',
    'signup.notPending': 'Questa richiesta è già stata gestita.',
    'signup.notFound': 'Questa richiesta non esiste più.',
    'auth.secondFactorAlreadyEnrolled':
      'La verifica in due passaggi è già attiva su questo account.',
    'auth.noEnrolmentInProgress': 'Nessuna attivazione in corso. Ricominci.',
    'auth.secondFactorUnavailable':
      'Questo server non può verificare adesso il codice dell’app. Usi un codice di recupero.',
    'auth.totpCodeInvalid': 'Inserisca le sei cifre mostrate dall’app.',
    'auth.secondFactorNotEnrolled': 'La verifica in due passaggi non è attiva su questo account.',
    'feature.unavailable': 'Questa funzione non è disponibile su questo server.',

    // The rehearsal (spec 38).
    'preparation.keyInvalid': 'Questo passo della preparazione non esiste.',
    'preparation.testNotAllowed':
      'La prova è possibile solo per un evento in preparazione o aperto.',
    'preparation.testTokenInvalid':
      'Questo link di prova è scaduto. Ricominci dalla pagina del suo evento.',
    'preparation.testAlreadySent':
      'È già stata inviata una foto di prova. Ricominci dalla pagina del suo evento per inviarne un’altra.',
    'preparation.testSingleFile': 'La prova accetta una sola foto alla volta.',

    'event.notFound': 'Questo codice non corrisponde a nessuna serata aperta.',
    'event.guestsFull':
      'Questa serata ha raggiunto il numero massimo di ospiti. Avvisi l’organizzatore.',
    'event.notAcceptingUploads': 'Questa serata non accetta più foto.',
    'event.quotaExceeded': 'La serata ha raggiunto la capacità massima. Avvisi l’organizzatore.',
    'event.slugUnavailable': 'Questo indirizzo è già in uso.',
    'event.customSlugNotAllowed': 'Questa istanza non consente di scegliere il proprio indirizzo.',
    'event.creationRateLimited': 'Ha creato troppi eventi di recente. Riprovi più tardi.',
    'event.quotaAboveCeiling': 'Questa quota supera il limite consentito da questo server.',
    'event.duplicateFailed':
      'La copia non ha potuto essere completata. Non è stato creato nulla, può riprovare.',
    'event.creationNotAllowed': 'Il suo account non può creare eventi su questo server.',
    'client.notFound': 'Questo account cliente non è stato trovato.',
    'client.suspended':
      'L’account a cui appartiene questa serata è sospeso: questa azione non è possibile.',
    'client.ownerRequired': 'Solo un proprietario dell’account può consultarlo.',
    'client.ceilingReached': 'Il suo account ha raggiunto il numero di eventi consentito.',
    'client.storageFull': 'La serata ha raggiunto la capacità massima. Avvisi l’organizzatore.',
    'client.liveNotAllowed': 'Il suo account non può aprire un evento per ora.',
    'client.liveWindowOver':
      'Il periodo di apertura di questo evento è terminato: non può più essere riaperto.',
    'client.retentionAboveCeiling':
      'Questo periodo di conservazione supera quello consentito dal suo account.',
    'client.clipsNotAllowed': 'I video non sono disponibili per questa serata.',
    'event.immutable': 'Questo evento è archiviato e non può più essere modificato.',
    'event.illegalTransition': 'Questo cambio di stato non è possibile.',

    'guest.revoked': 'Il suo accesso è stato revocato dall’organizzatore.',
    'guestToken.expired': 'Il suo accesso è scaduto. Scansioni di nuovo il codice QR.',
    'guestToken.malformed': 'Il suo accesso non è più valido. Scansioni di nuovo il codice QR.',
    'guestToken.badSignature': 'Il suo accesso non è più valido. Scansioni di nuovo il codice QR.',

    'photo.notFound': 'Questa foto non esiste più.',
    'photo.illegalTransition': 'Questa azione non è possibile su questa foto.',
    'moderation.statusChanged':
      'Questa foto è stata modificata nel frattempo: non viene rimessa sullo schermo.',
    'highlight.notPublished': 'Solo una foto pubblicata può essere tra i preferiti.',
    'highlight.empty': 'Nessun preferito per ora.',
    'book.alreadyRunning': 'Un libro è già in preparazione.',
    'book.empty': 'Nessuna foto pubblicata per ora: non c’è nessun libro da fare.',
    'book.draftExists': 'Esiste già una bozza: torni al libro automatico per farne uno nuovo.',
    'book.draftConflict': 'La bozza è cambiata nel frattempo: la ricarichi prima di continuare.',
    'book.proofBlocking': 'Restano punti rossi da correggere prima di convalidare il libro.',
    'book.editInvalid': 'Questa modifica non è possibile su questo libro.',
    'book.dailyLimitReached': 'Ha raggiunto il limite di libri per oggi. Riprovi domani.',
    'book.unavailable': 'I libri fotografici non sono disponibili al momento.',
    'book.notAllowed': 'Il suo spazio non include i libri fotografici.',
    'book.notFound': 'Questo libro non è più disponibile. Lo rifaccia.',
    'book.titleEmpty': 'Dia un titolo al libro.',
    'book.titleTooLong': 'Questo titolo è troppo lungo.',
    'book.subtitleTooLong': 'Questo sottotitolo è troppo lungo.',
    'export.alreadyRunning': 'Un archivio è già in preparazione.',
    'export.notClosed': 'L’archivio si può preparare dopo la chiusura dell’evento.',
    'export.noRoom':
      'Il server non ha abbastanza spazio per preparare l’archivio. Scarichi direttamente l’album o avvisi l’operatore.',
    'export.tooLarge':
      'L’archivio supererebbe la dimensione che il server accetta di preparare. Scarichi direttamente l’album.',
    'export.dailyLimitReached':
      'Il limite giornaliero di archivi per questo evento è stato raggiunto. Riprovi domani o scarichi direttamente l’album.',
    'export.unavailable':
      'La preparazione degli archivi è disattivata su questo server. Scarichi direttamente l’album.',
    'export.notFound': 'Questo archivio non è più disponibile. Lo prepari di nuovo.',

    'reel.notEnoughPhotos': 'Servono almeno tre preferiti pubblicati per fare un video.',
    'reel.tooManyPhotos': 'Troppi preferiti per un video: ne tolga alcuni.',
    'reel.alreadyRunning': 'Un video è già in preparazione.',
    'reel.queueFull': 'Molti video sono in attesa. Riprovi tra qualche minuto.',
    'reel.notAllowed': 'Il video non è incluso nel suo piano.',
    'reel.transcoderUnavailable': 'Il video non è disponibile su questo server.',
    'reel.notReady': 'Il video non è pronto.',
    'reel.eventUnavailable': 'Questo evento non è più disponibile.',
    'reel.renderFailed': 'Non è stato possibile creare il video. Riprovi.',
    'reel.storageFailed': 'Non è stato possibile salvare il video. Riprovi.',
    'reel.timedOut': 'Il video ha richiesto troppo tempo. Riprovi.',
    'reel.cancelled': 'Il video è stato interrotto. Riprovi.',

    'image.unsupportedFormat':
      'Questo file non è una foto. Formati accettati: JPEG, PNG, HEIC, WebP.',
    'image.corrupt': 'Questa foto sembra danneggiata. Ne provi un’altra.',
    'image.animated': 'Le immagini animate non sono accettate.',
    'image.renderFailed': 'Non è stato possibile elaborare questa foto. Ne provi un’altra.',
    'image.renderUnavailable':
      'Non è stato possibile elaborare questa foto in questo momento: il server è temporaneamente non disponibile. Riprovi tra un attimo.',
    'upload.tooLarge': 'Questa foto supera la dimensione massima.',
    'upload.tooManyFiles': 'Troppe foto in una volta sola. Le invii in più gruppi.',

    'caption.tooLong': 'Didascalia troppo lunga.',
    'caption.empty': 'La didascalia è vuota.',

    'password.tooShort': 'Password troppo corta.',
    'password.tooLong': 'Password troppo lunga.',
    'password.tooCommon': 'Questa password è troppo comune.',
    'password.sameAsEmail': 'La password non può essere il suo indirizzo e-mail.',
    'password.sameAsName': 'La password non può essere il suo nome.',
    'password.tooRepetitive': 'Questa password è troppo ripetitiva.',
    'password.unchanged': 'Scelga una password diversa da quella attuale.',
    'password.mismatch': 'Le due password non corrispondono.',

    'eventName.empty': 'Dia un nome al suo evento.',
    'eventName.tooShort': 'Questo nome è troppo corto.',
    'eventName.tooLong': 'Questo nome è troppo lungo.',
    'eventName.malformed': 'Il nome deve contenere almeno una lettera o una cifra.',
    'slug.tooShort': 'L’indirizzo deve avere almeno due caratteri.',
    'slug.tooLong': 'Questo indirizzo è troppo lungo.',
    'slug.malformed': 'L’indirizzo accetta solo lettere senza accento, cifre e trattini.',
    'slug.reserved': 'Questo indirizzo è riservato. Ne scelga un altro.',
    'logo.tooLarge': 'Questo logo è troppo pesante, anche ridotto. Ne provi un altro.',
    'logo.notFound': 'Questo logo non esiste più.',
    'logo.saveFailed': 'Non è stato possibile salvare il logo. Riprovi.',
    'eventSettings.welcomeInvalid': 'Questo messaggio non è valido.',
    'eventSettings.welcomeTooLong': 'Questo messaggio è troppo lungo.',
    'eventSettings.welcomeTooManyLines': 'Questo messaggio ha troppe righe.',
    'eventSettings.saveFailed': 'Non è stato possibile salvare le impostazioni. Riprovi.',
    'eventSettings.revealInPast': 'L’ora della rivelazione deve essere nel futuro.',
    'eventSettings.revealDone':
      'La serata è già stata rivelata: l’ora non può più essere spostata né cancellata.',
    'eventSettings.revealInstantInvalid': 'Quest’ora di rivelazione non è valida.',
    'eventSettings.graceSecondsInvalid': 'Questo tempo di eliminazione non è accettato.',
    'eventSettings.retentionDaysInvalid': 'Questo periodo di conservazione non è accettato.',
    'eventSettings.maxPhotosPerGuestInvalid': 'Questo numero di foto per invitato non è accettato.',
    'wallMixed.wallTooShort': 'Il tempo sul muro deve essere compreso tra 30 secondi e 60 minuti.',
    'wallMixed.wallTooLong': 'Il tempo sul muro deve essere compreso tra 30 secondi e 60 minuti.',
    'wallMixed.slideshowTooShort':
      'Il tempo della presentazione deve essere compreso tra 15 secondi e 30 minuti.',
    'wallMixed.slideshowTooLong':
      'Il tempo della presentazione deve essere compreso tra 15 secondi e 30 minuti.',
    'eventSettings.wallLanguageInvalid':
      'Questa lingua non è disponibile. Ne scelga una dall’elenco.',
    'email.malformed': 'Questo indirizzo e-mail non è valido.',
    'user.notFound': 'Nessun account corrisponde a questo indirizzo e-mail.',
    'membership.alreadyExists': 'Questa persona modera già questo evento.',
    'invitation.tooManyForAddress':
      'Questo indirizzo ha già ricevuto diversi inviti. Riprovi tra un’ora.',
    'invitation.notFound':
      'Questo invito non è più valido. Ne chieda uno nuovo alla persona che lo ha inviato.',
    'invitation.signInRequired':
      'Un account usa già l’indirizzo di questo invito. Acceda con quell’account: tornerà qui per accettare.',
    'terms.notAccepted': 'Per continuare, spunti la casella che accetta le condizioni d’uso.',
    'invitation.wrongAccount':
      'Questo invito è stato scritto per un indirizzo e-mail diverso da quello di questo account.',
    'invitation.credentialsRequired':
      'Acceda con l’account invitato, oppure scelga un nome e una password.',
    'accountName.empty': 'Inserisca il suo nome.',
    'accountName.tooLong': 'Questo nome è troppo lungo.',

    'displayName.tooLong': 'Nome troppo lungo.',
    'joinCode.wrongLength': 'Questo codice non ha il numero corretto di caratteri.',
    'joinCode.malformed': 'Questo codice contiene un carattere non previsto.',

    'reaction.rateLimited': 'Con calma — attenda un istante prima di reagire di nuovo.',
    'rate.limited': 'Troppi tentativi. Attenda un istante.',

    'event.captionsNotAllowed': 'Le didascalie non sono attive per questa serata.',
    'event.reactionsDisabled': 'Le reazioni non sono attive per questa serata.',
    'event.guestSelfDeleteDisabled':
      'L’organizzatore non permette agli invitati di eliminare le proprie foto.',
    'photo.captionEditForbidden': 'Questa didascalia non può più essere modificata.',
    'photo.deleteForbidden': 'Non può più eliminare personalmente questa foto.',
    'reaction.alreadyExists': 'Ha già reagito così a questa foto.',
    'reaction.notPublished': 'Questa foto non è ancora sullo schermo.',
    'reaction.notFound': 'Questa reazione non esiste più.',
    'reaction.ownPhoto': 'Non può reagire alla sua foto.',
    'upload.noFiles': 'Non è stata ricevuta nessuna foto. Ne selezioni una, poi riprovi.',
    'upload.unexpectedField': 'Non è stato possibile leggere questo invio. Riprovi.',
    'request.csrfMissing': 'Questa pagina è scaduta. La ricarichi, poi riprovi.',
    'request.csrfMismatch': 'Questa pagina è scaduta. La ricarichi, poi riprovi.',

    'event.photoLimitReached': 'Ha raggiunto il numero di foto consentito.',
    'photo.pixelBudgetExceeded': 'Questa foto è troppo grande. La riduca, poi riprovi.',
    'upload.rejected': 'Non è stato possibile leggere questo invio. Riprovi.',
    'event.notModeratable': 'Questo evento è archiviato: le decisioni non si applicano più.',
    'membership.lastOwner': 'Un evento deve mantenere almeno un proprietario.',
    'membership.notFound': 'Questa persona non modera questo evento.',
    'membership.notChangeable': 'Il ruolo di questa persona non può essere modificato qui.',
    'guest.notFound': 'Questo invitato non è più nell’elenco. Aggiorni la pagina.',

    'event.scheduleOutOfOrder': 'La fine deve venire dopo l’apertura.',
    'event.scheduleInPast':
      'Questo orario è già passato. Controlli la data: per la fine della serata, scelga il giorno successivo.',
    'event.scheduleInvalid': 'Queste date non sono leggibili. Le scelga di nuovo.',

    'event.clipsNotAllowed': 'I video non sono attivi per questa serata.',
    'clip.queueFull': 'Molti video sono in elaborazione. Riprovi tra un minuto.',
    'clip.transcoderUnavailable':
      'Questo server non può elaborare i video. Avvisi l’organizzatore.',
    'clip.unsupportedFormat': 'Questo file non è un video. Formati accettati: MP4, MOV, WebM.',
    'clip.corrupt': 'Questo video sembra danneggiato. Ne provi un altro.',
    'clip.noVideoStream': 'Questo file non contiene immagini. Ne provi un altro.',
    'clip.durationUnknown': 'La durata di questo video non è leggibile. Ne provi un altro.',
    'clip.tooShort': 'Questo video è troppo corto.',
    'clip.tooLong': 'Questo video è troppo lungo. Registri una sequenza più breve.',
    'clip.trimInvalid': 'Questo estratto non è valido. Ne scelga un altro.',
    'clip.trimOutOfRange': 'L’estratto scelto supera la fine del video. Ne scelga un altro.',
    'clip.transcodeFailed': 'Non è stato possibile elaborare questo video. Ne provi un altro.',
    'clip.transcodeTimedOut': 'Questo video è troppo pesante da elaborare. Ne provi un altro.',
    'clip.storageFailed': 'Non è stato possibile salvare questo video. Riprovi.',
    'clip.sourceMissing': 'Questo video non è più disponibile. Lo invii di nuovo.',
    'clip.stageFailed': 'Non è stato possibile ricevere questo video. Riprovi.',
    'clip.abandoned': 'L’elaborazione di questo video è stata interrotta. Lo invii di nuovo.',
    'clip.sourceByteSizeInvalid': 'Questo file è vuoto. Ne scelga un altro.',
    'clip.transcodeCancelled':
      'L’elaborazione di questo video è stata interrotta. Riprenderà automaticamente.',
    'clip.probeUnreadable': 'Non è stato possibile analizzare questo video. Riprovi.',
    'clip.pixelBudgetExceeded':
      'Questo video è troppo grande. Registri a una risoluzione più bassa.',
    'clipJob.notFound': 'Questo video non esiste più.',
    'clipJob.illegalTransition': 'Questa azione non è possibile su questo video.',
    'photo.rangeNotSatisfiable': 'Questa parte del file non esiste.',

    'mission.notFound': 'Questa missione non esiste più. Ricarichi la pagina.',
    'mission.duplicate': 'Questa missione esiste già.',
    'mission.limitReached': 'Ha raggiunto il numero massimo di missioni.',
    'mission.promptEmpty': 'Scriva che cosa chiede la missione.',
    'mission.promptTooLong': 'Questo testo è troppo lungo per lo schermo.',
    'mission.promptInvalid': 'Questo testo non è valido.',
    'challenge.alreadyRunning': 'Una sfida è già in corso. La fermi prima di lanciarne un’altra.',
    'challenge.limit': 'Questo evento ha raggiunto il numero di sfide consentito.',
    'challenge.eventNotOpen': 'Una sfida si può lanciare solo mentre l’evento è aperto.',
    'challenge.durationInvalid': 'Questa durata non è valida.',
    'announcement.textInvalid': 'Scriva il testo dell’annuncio (80 caratteri al massimo).',
    'announcement.atInvalid': 'Quest’ora è già passata. Usi «Lancia ora».',
    'announcement.kindInvalid': 'Questo tipo di annuncio non è valido.',
    'announcement.durationInvalid': 'Questa durata non è valida per questo tipo di annuncio.',
    'announcement.countdownInvalid':
      'Questo conto alla rovescia non è valido per questo tipo di annuncio.',
    'announcement.notFound': 'Questo annuncio non esiste più. Ricarichi la pagina.',
    'announcement.overlap': 'È già previsto un altro annuncio in quel momento.',
    'announcement.showing': 'C’è già un annuncio sullo schermo.',
    'announcement.locked': 'Questo annuncio è sullo schermo: lo tolga per correggerlo.',
    'announcement.limit': 'Ha raggiunto 50 annunci. Ne elimini qualcuno.',
    'announcement.eventNotOpen': 'La serata non è aperta: l’annuncio non sarà mostrato.',
    'wallRemote.eventNotOpen': 'Il telecomando funziona durante la serata.',
    'wallRemote.notOnWall':
      'Questa foto non è visibile sul muro e non può essere messa in evidenza.',
    'wallRemote.durationInvalid': 'Questa durata non è valida.',
    'wallRemote.momentDisabled': 'Il momento speciale è disattivato: lo imposti in Aspetto.',
    'wallRemote.noMoment': 'Questa ambientazione non ha nessun momento da avviare.',
    'announcement.notShowing': 'Questo annuncio non è più sullo schermo.',

    'eventTheme.accentHueInvalid': 'Questo colore non è riconosciuto. Ne scelga uno dall’elenco.',
    'eventTheme.accentUnreadable':
      'Questo colore non sarebbe leggibile sullo schermo in sala. Ne scelga uno dall’elenco.',
    'eventTheme.accentTooCloseToStatus':
      'Questo colore somiglia troppo ai colori di stato dell’applicazione. Scelga un’altra tinta.',
    'gallery.notAvailable': 'Questo link non è più disponibile.',
    'gallery.passwordRequired': 'Questo album è protetto da password.',
    'gallery.wrongPassword': 'Password errata.',
    'gallery.tooManyAttempts': 'Troppi tentativi. Riprovi tra un quarto d’ora.',
    'gallery.cursorInvalid': 'L’elenco delle foto è cambiato. Ricarichi la pagina.',
    'shareLink.lifetimeInvalid': 'Scelga una durata tra 1 e 90 giorni.',
    'shareLink.mailing':
      'Le e-mail del link precedente sono ancora in corso di invio. Riprovi tra un momento.',

    'upload.busy': 'Sono in corso molti invii. Riprovi tra un momento.',
    'upload.timedOut': 'L’invio ha richiesto troppo tempo. Riprovi.',
    'storage.boxFull': 'Non c’è più spazio per salvare questo file. Avvisi l’organizzatore.',
    /* ---- The host's venue photograph (ADR 0010, decision 8). ---- */
    'venuePhoto.tooLarge': 'Questa foto è troppo pesante, anche ridimensionata. Ne provi un’altra.',
    'venuePhoto.notFound': 'Questa foto non esiste più.',
    'venuePhoto.saveFailed': 'Non è stato possibile salvare la foto. Riprovi.',
    /* ---- Added by spec 29: the host's invitation form. ---- */
    'guestInvite.titleTooLong': 'Questo titolo è troppo lungo: al massimo 80 caratteri.',
    'guestInvite.titleInvalid': 'Questo titolo non è valido.',
    'guestInvite.venueTooLong': 'Questo nome di luogo è troppo lungo: al massimo 80 caratteri.',
    'guestInvite.venueInvalid': 'Questo nome di luogo non è valido.',
    'guestInvite.addressTooLong': 'Questo indirizzo è troppo lungo: al massimo 160 caratteri.',
    'guestInvite.addressTooManyLines': 'L’indirizzo sta su due righe al massimo.',
    'guestInvite.addressInvalid': 'Questo indirizzo non è valido.',
    'guestInvite.messageTooLong': 'Il suo messaggio è troppo lungo: al massimo 500 caratteri.',
    'guestInvite.messageTooManyLines': 'Il suo messaggio sta su otto righe al massimo.',
    'guestInvite.messageInvalid': 'Questo messaggio non è valido.',
    'guestInvite.startsAtInvalid': 'Questa data di inizio non è valida.',
    'guestInvite.endsAtInvalid': 'Questa data di fine non è valida.',
    'guestInvite.endBeforeStart': 'La fine deve essere dopo l’inizio.',
    'guestInvite.tooLong': 'La fine deve cadere entro 7 giorni dall’inizio.',
    'guestInvite.endNeedsStart': 'Aggiunga un inizio prima della fine.',
    'guestInvite.badTimeZone': 'Questo fuso orario non è riconosciuto.',
    'guestInvite.timeZoneRequired': 'Scelga il fuso orario della festa.',
    'guestInvite.languageInvalid': 'Questa lingua non è disponibile.',
    'guestInvite.needsDate': 'Aggiunga la data dell’evento prima di attivare l’invito.',
    'guestInvite.dateBelongsToEvent':
      'La data ora si cambia con il pulsante «Salva la data». Ricarichi la pagina.',
    'event.endNeedsTime': 'Un’ora di fine richiede un’ora di inizio.',
    'guestInvite.eventArchived': 'L’evento è archiviato: l’invito non può più cambiare.',
    'guestInvite.eventClosed': 'L’evento è terminato: la festa non può più essere annullata.',
    'rsvp.notFound': 'Questa risposta non esiste più.',
    'rsvp.closed': 'Le risposte sono chiuse.',
    'rsvp.off': 'Chi organizza per ora non chiede risposte.',
    'rsvp.tooMany': 'Questo invito ha raggiunto il numero massimo di risposte.',
    'rsvp.emailInvalid': 'Questo indirizzo e-mail non è valido.',
    'rsvp.emailOff': 'Questo invito per ora non invia e-mail.',
    'rsvp.emailTooManyChanges': 'Oggi ha cambiato indirizzo troppe volte. Riprovi domani.',
    'rsvp.inviteRequired': 'Salvi prima l’invito.',
    'rsvp.nameEmpty': 'Indichi il suo nome e cognome.',
    'rsvp.nameInvalid': 'Questo nome non è valido.',
    'rsvp.nameTooLong': 'Questo nome è troppo lungo: al massimo 60 caratteri.',
    'rsvp.answerInvalid': 'Scelga una risposta.',
    'rsvp.maybeNotOffered': '«Forse» non è previsto per questa festa.',
    'rsvp.adultsRequired': 'Serve almeno un adulto.',
    'rsvp.partyTooBig': 'Siete troppi per questo modulo.',
    'rsvp.countInvalid': 'Questo numero di persone non è valido.',
    'rsvp.dietInvalid': 'Questo testo non è valido.',
    'rsvp.dietTooLong': 'Questo testo è troppo lungo: al massimo 120 caratteri.',
    'rsvp.messageInvalid': 'Queste parole non sono valide.',
    'rsvp.messageTooLong': 'Questo testo è troppo lungo: al massimo 280 caratteri.',
    'rsvp.messageTooManyLines': 'Questo testo sta al massimo su quattro righe.',
    'rsvp.enabledInvalid': 'Questa impostazione non è valida.',
    'rsvp.deadlineInvalid': 'Questa scadenza non è valida.',
    'rsvp.deadlineNeedsDate': 'Aggiunga prima la data dell’evento.',
    'rsvp.deadlineAfterStart': 'La scadenza non può essere dopo il giorno della festa.',
    'rsvp.formInvalid': 'Questa impostazione del modulo non è valida.',
    'rsvp.partyMaxInvalid': 'Il numero di persone va da 1 a 10.',
    'rsvp.companionsInvalid': 'Questi nomi non sono validi.',
    'rsvp.companionTooLong': 'Un nome è troppo lungo: al massimo 40 caratteri.',
    'rsvp.companionsTooMany': 'Ci sono troppi nomi per il numero di persone.',
    'rsvp.mealsInvalid': 'Questi menu non sono validi: da 2 a 6 menu, tutti diversi.',
    'rsvp.mealsTooMany': 'Ci sono più menu che persone.',
    'rsvp.mealNotOffered':
      'I menu sono cambiati: la pagina è appena stata aggiornata. Scelga di nuovo.',
    'rsvp.answersInvalid': 'Queste risposte non sono valide.',
    'rsvp.answerTooLong': 'Una risposta è troppo lunga: al massimo 120 caratteri.',
    'rsvp.answerNotAnOption':
      'Le scelte sono cambiate: la pagina è appena stata aggiornata. Scelga di nuovo.',
    'eventMenu.invalid': 'Questo menù non è valido: al massimo 7 portate.',
    'eventMenu.courseLabelInvalid': 'Il nome di una portata è di 30 caratteri al massimo.',
    'eventMenu.dishInvalid': 'Un piatto è di 80 caratteri al massimo.',
    'eventMenu.tooManyDishes': 'Ci sono troppi piatti: 6 per portata e 16 al massimo.',
    'guestInvite.practicalInfoInvalid':
      'Queste informazioni pratiche non sono valide: al massimo sei blocchi, uno per tipo.',
    'guestInvite.practicalTextInvalid':
      'Il testo di un blocco va da 1 a 300 caratteri, su quattro righe al massimo.',
    'guestInvite.practicalTitleInvalid': 'Dia un titolo al blocco, al massimo 40 caratteri.',
    'guestInvite.practicalUrlInvalid':
      'Questo link non è valido: deve iniziare con https:// e indicare un sito.',
    'guestInvite.addressAfterReplyInvalid': 'Questa impostazione non è valida.',
    'guestInvite.addressForReplies': 'L’indirizzo è mostrato a chi viene.',
    'rsvp.momentScheduleInvalid':
      'Questo programma non è valido: un’ora come 16:30, un luogo di 80 caratteri al massimo.',
    'rsvp.questionsInvalid':
      'Queste domande non sono valide: al massimo tre, e da 2 a 6 scelte per una domanda a scelta.',
    'rsvp.momentsInvalid': 'Questi momenti non sono validi: al massimo quattro, tutti diversi.',
    'rsvp.momentsRequired': 'Scelga almeno un momento.',
    'household.momentsInvalid': 'Questi momenti non sono validi per questo nucleo.',
    'rsvp.capacityInvalid': 'Il numero di posti va da 1 a 2000.',
    'rsvp.full':
      'Non ci sono abbastanza posti per questo numero: lo riduca o avvisi chi organizza.',
    'household.nameEmpty': 'Indichi un nome per il nucleo.',
    'household.nameInvalid': 'Questo nome di nucleo non è valido.',
    'household.nameTooLong': 'Questo nome è troppo lungo: al massimo 80 caratteri.',
    'household.placesInvalid': 'Il numero di posti va da 1 a 10.',
    'household.placesExceeded': 'Questa risposta conta più persone dei posti del nucleo.',
    'household.tooMany': 'La lista è piena: al massimo 500 nuclei.',
    'household.notFound': 'Questo nucleo non esiste più.',
    'household.alreadyAnswered': 'Un’altra risposta è già associata a questo nucleo.',
    'household.importTooLong': 'La lista è troppo lunga: al massimo 300 righe.',
    'household.importInvalid': 'Questa lista non è valida.',
    'household.tokenInvalid': 'Questo link del nucleo non è valido.',
    'guestInvite.notFound': 'Questo invito non esiste ancora. Lo salvi prima.',
  },

  /** The guestbook, guest side (spec 01). What guests and hosts write is never translated. */
  guestbook: {
    title: 'Libro degli ospiti',
    helpManual: 'Qualche parola per la serata. L’organizzatore la legge prima di mostrarla.',
    helpAuto: 'Il suo messaggio compare nel libro degli ospiti.',
    open: 'Lasciare un messaggio',
    label: 'Il suo messaggio',
    placeholder: 'Il suo messaggio…',
    counter: (length: number, max: number) => `${t.number(length)} / ${t.number(max)}`,
    counterNear: (left: number) =>
      t.count(left, {
        one: 'Resta 1 carattere.',
        other: `Restano ${t.number(left)} caratteri.`,
      }),
    counterFull: 'Limite raggiunto.',
    send: 'Invia il mio messaggio',
    cancel: 'Annulla',
    thanksManual: 'Grazie! Il suo messaggio comparirà quando l’organizzatore l’avrà approvato.',
    thanksAuto: 'Grazie! Il suo messaggio è nel libro degli ospiti.',
    mine: 'I miei messaggi',
    statusPending: 'In attesa di approvazione',
    statusPublished: 'Sullo schermo',
    statusPublishedNotOnWall: 'Pubblicato, non mostrato sullo schermo',
    statusRejected: 'Non selezionato',
    statusHidden: 'Rimosso dallo schermo',
    remove: 'Rimuovi questo messaggio',
    removeTitle: 'Rimuovere questo messaggio in modo definitivo?',
    removeConfirm: 'Rimuovi',
    removeCancel: 'Tieni',
    removed: 'Messaggio rimosso.',
    tooLong: (max: number) => `Messaggio troppo lungo (al massimo ${t.number(max)} caratteri).`,
    errors: {
      'guestbook.empty': 'Scriva almeno una parola.',
      'guestbook.invalid': 'Questo messaggio non può essere inviato così com’è.',
      'guestbook.tooManyLines': 'Messaggio troppo alto: lo accorci.',
      'guestbook.limitReached':
        'Ha già lasciato 3 messaggi, scritti o vocali. Ne rimuova uno per lasciarne un altro.',
      'guestbook.voiceDisabled': 'I messaggi vocali sono disattivati per il momento.',
      'guestbook.voiceEventFull': 'Il libro degli ospiti è pieno.',
      'voice.queueFull': 'Riprovi tra un istante.',
      'voice.unsupportedFormat': 'Questo file non è un messaggio vocale leggibile.',
      'voice.notAudio': 'Questo file non è un messaggio vocale leggibile.',
      'voice.corrupt': 'Questo file non è un messaggio vocale leggibile.',
      'voice.tooLong': 'Questo messaggio vocale è troppo lungo.',
      'voice.tooShort': 'Questo messaggio vocale è troppo breve.',
      'guestbook.eventFull': 'Il libro degli ospiti è pieno.',
      'guestbook.disabled': 'Il libro degli ospiti non è aperto al momento.',
      'event.notAcceptingUploads': 'Il libro degli ospiti non è aperto al momento.',
      'guestbook.deleteForbidden':
        'Questo messaggio non può più essere rimosso. Lo chieda all’organizzatore: può eliminarlo.',
      'event.guestSelfDeleteDisabled':
        'L’organizzatore non ha attivato la rimozione. Glielo chieda: può eliminare un messaggio.',
      'guestbook.notFound': 'Questo messaggio non esiste più.',
      'guestbook.deleteFailed':
        'La rimozione non è andata a buon fine. Riprovi, o lo chieda all’organizzatore.',
      'rate.limited': 'Troppi messaggi in una volta, riprovi tra un minuto.',
    },
    eraseBody:
      'Le sue foto, i video, le didascalie, i messaggi del libro degli ospiti, compresi i suoi messaggi vocali, le reazioni e il suo nome saranno cancellati dalla serata: dallo schermo, dall’album e dall’elenco dell’organizzatore. L’operazione è definitiva.',
    noticeWhatHappens: 'Cosa succede alle sue foto e ai suoi messaggi',
    noticeWhoSees: 'Chi vede le sue foto e i suoi messaggi',
    noticeHowLong: 'Per quanto tempo vengono conservati',
    noticeRemoval: 'Come farne rimuovere uno',
    noticeMessagePublication: {
      afterReview:
        'Un messaggio del libro degli ospiti è letto dall’organizzatore prima di poter andare sullo schermo.',
      immediate:
        'Un messaggio del libro degli ospiti può andare sullo schermo appena inviato. L’organizzatore può rimuoverlo in qualsiasi momento.',
    },
    noticeMessageAudience:
      'I suoi messaggi sono letti dall’organizzatore e dal suo team e possono comparire sullo schermo della serata. Non sono in «Foto della serata».',
    noticeMessageBook:
      'L’organizzatore può inserire le sue parole, con il suo nome, nel libro fotografico della serata e può farlo stampare.',
    noticeMessageRetention: 'I suoi messaggi sono conservati quanto le foto e cancellati con esse.',
    noticeMessageRemoval:
      'Un messaggio si rimuove come una foto, da «I miei messaggi» e alle stesse condizioni.',
  },

  /**
   * The voice message of the guestbook, guest side (spec 25): recording it, listening before sending,
   * where it stands afterwards and what the privacy notice says about it. What a guest says is never
   * translated and never appears here, only the words around it. Never "IA", "intelligent" or
   * "transcription" in a sentence of this table: nothing listens to a voice but the organiser.
   */
  guestbookVoice: {
    open: 'Lascia un messaggio vocale',
    record: 'Registra',
    stop: 'Ferma',
    clock: (elapsed: string, max: string) => `${elapsed} / ${max}`,
    recordingAnnounce: 'Registrazione in corso',
    nearEnd: 'Mancano 10 secondi',
    recordedAnnounce: (duration: string) => `Registrazione terminata, ${duration}`,
    closeToTheMicrophone: 'Parli vicino al telefono: le persone intorno a Lei possono sentirsi',
    listen: 'Ascolta',
    listenPause: 'Pausa',
    restart: 'Ricomincia',
    send: 'Invia il mio messaggio vocale',
    cancel: 'Annulla',
    captionLabel: 'Due parole per accompagnarlo',
    micBlocked:
      'Il microfono è bloccato. Lo autorizzi nelle impostazioni del browser, poi torni qui.',
    micUnavailableHere:
      'Il microfono non è disponibile in questa pagina. Riapra il link dell’evento.',
    micMissing:
      'Non è stato possibile usare alcun microfono su questo dispositivo. Può scrivere un messaggio al suo posto.',
    tooShort: 'Troppo breve: parli per almeno un secondo.',
    writeInstead: 'Scrivere un messaggio al suo posto',
    openInBrowser: 'Per lasciare un messaggio vocale, apra questa pagina in Safari o Chrome.',
    previewFailed: 'L’anteprima non si riproduce qui, ma può comunque inviarlo',
    interrupted: (duration: string) =>
      `La registrazione si è interrotta perché la pagina è stata abbandonata. Dura ${duration}.`,
    notKept: 'Non è stato possibile conservare la registrazione sul suo telefono. La rifaccia.',
    helpManual: 'L’organizzatore decide se conservare il suo messaggio.',
    helpAuto:
      'Il suo messaggio è conservato nel libro degli ospiti. Solo l’organizzatore e il suo team possono ascoltarlo.',
    thanksManual: 'Grazie! L’organizzatore deciderà se conservare il suo messaggio.',
    thanksAuto: 'Grazie! Il suo messaggio vocale è stato ricevuto.',
    waitingNetwork: 'Il suo messaggio vocale attende una rete.',
    offlineHintKeepOpen:
      'Tenga aperta questa pagina: le sue foto e il suo messaggio vocale partiranno appena torna la rete.',
    keptOnPhone: 'La sua registrazione resta sul suo telefono.',
    messageLabel: (duration: string | null) =>
      duration === null ? 'Messaggio vocale' : `Messaggio vocale, ${duration}`,
    statusProcessing: 'In elaborazione',
    statusPublished: 'Nel libro degli ospiti',
    failed: 'Il suo messaggio vocale non è stato salvato. Lo registri di nuovo.',
    retry: 'Riprova',
    localWaiting: 'In attesa di una rete',
    localBlocked: 'Conservato sul suo telefono',
    saveToPhone: 'Salva sul mio telefono',
    deleteLocal: 'Elimina',
    noticeVoiceAudience:
      'Il suo messaggio vocale può essere ascoltato solo dall’organizzatore e dal suo team.',
    noticeVoiceNeverRoom:
      'Non viene mai trasmesso sullo schermo della sala né ascoltato dagli altri ospiti.',
    noticeVoicePublication: {
      afterReview: 'L’organizzatore decide se conservare il suo messaggio.',
      immediate: 'Il suo messaggio è conservato subito nell’album, senza ascolto preventivo.',
    },
    noticeVoiceRetention:
      'È conservato come le sue foto e finisce nell’album che l’organizzatore scarica.',
    noticeVoiceRetentionDays: (count: number) =>
      t.count(count, {
        one: 'È conservato come le sue foto (1 giorno dopo la chiusura) e finisce nell’album che l’organizzatore scarica.',
        other: `È conservato come le sue foto (${t.number(count)} giorni dopo la chiusura) e finisce nell’album che l’organizzatore scarica.`,
      }),
    noticeVoiceMicrophone:
      'Il microfono funziona solo durante la registrazione. La registrazione resta sul suo telefono finché non la invia.',
    noticeVoiceSealed:
      'I messaggi vocali restano segreti fino alla fine della serata, salvo decisione dell’organizzatore.',
    noticeVoiceRemovalSeconds: (count: number) =>
      t.count(count, {
        one: 'Può ritirare il suo messaggio vocale entro 1 secondo dall’invio.',
        other: `Può ritirare il suo messaggio vocale entro ${t.number(count)} secondi dall’invio.`,
      }),
    noticeVoiceRemovalMinutes: (count: number) =>
      t.count(count, {
        one: 'Può ritirare il suo messaggio vocale entro 1 minuto dall’invio.',
        other: `Può ritirare il suo messaggio vocale entro ${t.number(count)} minuti dall’invio.`,
      }),
    noticeVoiceRemovalHours: (count: number) =>
      t.count(count, {
        one: 'Può ritirare il suo messaggio vocale entro 1 ora dall’invio.',
        other: `Può ritirare il suo messaggio vocale entro ${t.number(count)} ore dall’invio.`,
      }),
    noticeVoiceRemovalAskHost: 'Per far ritirare un messaggio vocale, chieda all’organizzatore.',
  },

  moderation: {
    title: 'Moderazione',
    // Navigation pass, batch C: the way to the other console.
    openMobile: 'Versione per telefono, una foto alla volta',
    intro: 'Nulla appare sullo schermo senza la sua approvazione.',
    pending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto in attesa`,
        other: `${t.number(count)} foto in attesa`,
      }),
    empty: 'Nulla da approvare al momento.',
    emptyHint: 'Le nuove foto arrivano qui automaticamente.',
    introAuto: 'Le foto vanno direttamente sullo schermo.',
    introAutoHeld: 'Senza approvazione: sullo schermo alla rivelazione.',
    introAutoMessages: 'I messaggi vengono pubblicati senza attendere la sua approvazione.',
    modeSettingLink: 'Regola',
    modeSettingName: 'Regola la moderazione',
    emptyHintAuto:
      'Le nuove foto vengono pubblicate senza approvazione: le trova in «Sullo schermo».',
    publish: 'Pubblica',
    reject: 'Rifiuta',
    hide: 'Rimuovi dallo schermo',
    undo: 'Annulla',
    undone: 'Decisione annullata.',
    selectAll: 'Seleziona tutto',
    clearSelection: 'Deseleziona tutto',
    bulkPublish: (count: number) => `Pubblica (${t.number(count)})`,
    bulkReject: (count: number) => `Rifiuta (${t.number(count)})`,
    bulkSkipped: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto ignorata: azione impossibile.`,
        other: `${t.number(count)} foto ignorate: azione impossibile.`,
      }),
    filterAll: 'Tutte',
    filterPending: 'In attesa',
    filterPublished: 'Sullo schermo',
    filterPublishedMessages: 'Nel libro degli ospiti',
    filterRejected: 'Rifiutate',
    filterHidden: 'Rimosse',
    by: (name: string) => `di ${name}`,
    byAnonymous: 'Invitato anonimo',
    shortcuts: 'Scorciatoie',
    shortcutsLine:
      'J/K scorrere · P pubblica · R rifiuta · H rimuovi dallo schermo · Z annulla (non un rifiuto) · Spazio seleziona · Esc deseleziona · F preferita',
    queueLabel: 'Foto da moderare',
    filterLabel: 'Filtra per stato',
    emptyFiltered: 'Nessuna foto in questa categoria.',
    emptyFilteredHint: 'Cambi filtro per vedere le altre foto.',
    loadFailed: 'Non è stato possibile caricare la coda di moderazione.',
    live: 'Aggiornamenti in diretta',
    liveLost: 'Connessione persa — nuovo tentativo in corso.',
    statePending: 'In attesa',
    statePublished: 'Sullo schermo',
    stateRejected: 'Rifiutata',
    stateHidden: 'Rimossa dallo schermo',
    selected: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto selezionata`,
        other: `${t.number(count)} foto selezionate`,
      }),
    anonymousInName: 'un invitato anonimo',
    selectPhoto: (author: string) => `Seleziona la foto di ${author}`,
    publishPhoto: (author: string) => `Pubblica la foto di ${author}`,
    rejectPhoto: (author: string) => `Rifiuta la foto di ${author}`,
    hidePhoto: (author: string) => `Rimuovi dallo schermo la foto di ${author}`,
    enlargePhoto: (author: string) => `Ingrandisci la foto di ${author}`,
    photoOf: (author: string) => `Foto di ${author}`,
    photoAlt: (author: string) => `Foto inviata da ${author}`,
    photoAltWithCaption: (caption: string, author: string) =>
      `${caption} — foto inviata da ${author}`,
    previousPhoto: 'Foto precedente',
    nextPhoto: 'Foto successiva',
    bulkHide: (count: number) => `Rimuovi dallo schermo (${t.number(count)})`,
    published: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto pubblicata.`,
        other: `${t.number(count)} foto pubblicate.`,
      }),
    refused: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto rifiutata.`,
        other: `${t.number(count)} foto rifiutate.`,
      }),
    removed: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto rimossa dallo schermo. Resta nel suo album.`,
        other: `${t.number(count)} foto rimosse dallo schermo. Restano nel suo album.`,
      }),
    highlight: 'Preferita',
    highlightAddHint: 'Aggiungi ai preferiti',
    highlightRemoveHint: 'Rimuovi dai preferiti',
    decisionFailed: 'Non è stato possibile registrare la decisione. Riprovi.',
    undoFailed: 'Non è stato possibile registrare l’annullamento. Riprovi.',
    deletePhoto: 'Elimina',
    deletePhotoOf: (author: string) => `Elimina definitivamente la foto di ${author}`,
    confirmDeleteTitle: 'Eliminare questa foto?',
    confirmDeleteBody:
      'Scompare dallo schermo, dall’album e dal telefono di chi l’ha inviata, e il suo file viene cancellato dal server. Niente la farà tornare. Una copia già salvata da un invitato resta sul suo telefono.',
    confirmDeleteLabel: 'Elimina definitivamente',
    deleted: 'Foto eliminata.',
    deleteFailed: 'Non è stato possibile eliminare la foto. Riprovi.',
    dimensions: (width: number, height: number) => `${width} × ${height} pixel`,
    noCaption: 'Senza didascalia',

    /* ---- Moderation traps pass (MOD-1, MOD-4, MOD-9, MOD-13). Keep additions inside this block. ---- */
    nothingToUndo: 'Niente da annullare.',
    /** Z after refusing a photo that was waiting: nothing takes that back, so say where it went. */
    refusalNotUndoable:
      'Un rifiuto non si può annullare. La foto è tra le Rifiutate e da lì si può pubblicare.',
    undoPublish: 'Rimuovi',
    seeRejected: 'Vedi tra le Rifiutate',
    republish: 'Rimetti sullo schermo',
    republishPhoto: (author: string) => `Rimetti sullo schermo la foto di ${author}`,
    publishAnyway: 'Pubblica comunque',
    publishAnywayPhoto: (author: string) => `Pubblica comunque la foto di ${author}`,
    alreadyOnScreen: 'Questa foto è già sullo schermo.',
    alreadyRefused: 'Questa foto è già rifiutata.',
    messageAlreadyPublished: 'Questo messaggio è già pubblicato.',
    messageAlreadyRefused: 'Questo messaggio è già rifiutato.',
    messageNotPublished: 'Questo messaggio non è pubblicato.',
    notOnScreen: 'Questa foto non è sullo schermo.',
    decisionsExplained:
      'Rimuovi dallo schermo: la foto resta nel suo album. Rifiuta: esce dall’album e chi l’ha inviata la vede come «Non selezionata».',
    filterRejectedHint: 'Fuori dall’album. L’ospite le vede come «Non selezionata».',
    filterHiddenHint: 'Rimosse dallo schermo. Restano nel suo album.',
    confirmRejectTitle: (count: number) => `Rifiutare ${t.number(count)} foto?`,
    confirmRejectBody:
      'Chi le ha inviate le vedrà come «Non selezionata» e usciranno dall’album. Questa decisione non si può annullare.',
    confirmRejectLabel: (count: number) => `Rifiuta ${t.number(count)} foto`,
    videoBadge: 'Video',
    videoLength: (seconds: number) => `Video · ${seconds} s`,
    watchVideo: (author: string) => `Guarda il video di ${author}`,
    playVideo: (author: string) => `Riproduci il video di ${author}`,
    pauseVideo: (author: string) => `Metti in pausa il video di ${author}`,
    videoOf: (author: string) => `Video di ${author}`,
    videoAlt: (author: string) => `Video inviato da ${author}`,
    videoAltWithCaption: (caption: string, author: string) =>
      `${caption} — video inviato da ${author}`,
    videoMuted:
      'Non è stato possibile attivare l’audio: questo video viene riprodotto senza audio.',
    videoUnplayable:
      'Questo video non può essere riprodotto qui. Si vede solo l’immagine di anteprima.',
    /* Spec 15: the guestbook's tab in the console. Its own block, at the end. */
    tabPhotos: 'Foto',
    tabMessages: 'Messaggi',
    tabsLabel: 'Cosa sta moderando',
    tabCounted: (label: string, count: number) => `${label}, ${t.number(count)} da rivedere`,
    tabFresh: (label: string, count: number) => `${label}, ${t.number(count)} nuovi da leggere`,
    messagesPendingAnnounce: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} messaggio in attesa`,
        other: `${t.number(count)} messaggi in attesa`,
      }),
    messagesEmptyFiltered: 'Nessun messaggio in questa categoria.',
    messagesEmptyFilteredHint: 'Cambi filtro per vedere gli altri messaggi.',
    messagesEmpty: 'Nessun messaggio da rivedere per ora.',
    messagesEmptyHint: 'I biglietti lasciati dai suoi ospiti arrivano qui automaticamente.',
    messagesEmptyHintAuto:
      'I nuovi messaggi vengono pubblicati senza approvazione: li trova in «Sullo schermo».',
    messagesEmptyHintAutoOffWall:
      'I nuovi messaggi sono pubblicati senza approvazione: li trova sotto «Pubblicati».',
    messagePublished: (author: string) => `Messaggio di ${author} pubblicato.`,
    messageRejected: (author: string) => `Messaggio di ${author} rifiutato.`,
    messageHidden: (author: string) => `Messaggio di ${author} tolto dallo schermo.`,
    messageRemoved: (author: string) => `Messaggio di ${author} rimosso dal libro degli ospiti.`,
    messagesListLabel: 'Messaggi del libro degli ospiti',
    messagesLoadFailed: 'Impossibile caricare i messaggi.',
    /* Spec 15, phone console: messages. */
    messageOf: (author: string) => `Messaggio di ${author}`,
    onScreenMessagesTitle: 'Ultimi messaggi sullo schermo',
    onScreenMessagesEmpty: 'Nessun messaggio sullo schermo per ora.',
    publishedMessagesTitle: 'Ultimi messaggi pubblicati',
    publishedMessagesEmpty: 'Nessun messaggio pubblicato per ora.',
    publishMessageOf: (author: string) => `Pubblica il messaggio di ${author}`,
    rejectMessageOf: (author: string) => `Rifiuta il messaggio di ${author}`,
    readMessage: 'Leggi',
    readMessageOf: (author: string) => `Leggi il messaggio di ${author}`,
  },

  /* The guest's view of the evening: the published photographs, with the reactions. */
  feed: {
    title: 'Le foto della serata',
    link: 'Guarda le foto della serata',
    back: 'Invia le foto',
    refresh: 'Aggiorna',
    more: 'Mostra altre foto',
    empty: 'Nessuna foto è ancora sullo schermo.',
    emptyHint: 'Le foto approvate dagli organizzatori compariranno qui.',
    failed: 'Non è stato possibile caricare le foto. Riprovi.',
    own: 'La sua foto',
    /* Navigation pass, batch A: a gallery the server no longer serves. */
    unavailable: 'Questa serata non viene più mostrata.',
    unavailableHint:
      'La serata è finita, quindi qui non ci sono foto da vedere. Chieda agli organizzatori il link dell’album.',
    /* Spec 24: saving a photograph from the feed. */
    saving: 'Salvataggio…',
    saveReady: 'Tocchi per salvarla',
    /** The accessible name of a save button: its word, then the photograph it is under. */
    saveNamed: (action: string, description: string) => `${action}: ${description}`,
    /* UX pass H3: what the button under a photograph does is a download, so it says so. */
    download: 'Scarica',
    saveDownloaded: 'Foto scaricata.',
    saveNetworkFailed: 'Non è stato possibile recuperare la foto. Riprovi quando la rete torna.',
    saveBusy: 'Molti invitati stanno salvando contemporaneamente. Riprovi tra un momento.',
    saveGone: 'Questa foto non è più disponibile.',
    saveMediaMissing: 'Non è stato possibile recuperare la foto.',
    saveDisabled: 'L’organizzatore ha disattivato il salvataggio.',
    saveRevoked: 'L’organizzatore ha revocato il suo accesso.',
    /** A lapsed access reads by the state of the evening: open, the code reopens it; over, only the album's link is left. */
    saveExpiredOpen:
      'Il suo accesso alla serata è scaduto. Riapra la serata con il codice o il link ricevuto.',
    saveExpiredClosed:
      'Il suo accesso alla serata è scaduto. Chieda agli organizzatori il link dell’album.',
    saveHelpSheet: 'Nel foglio che si apre, scelga «Salva immagine» per metterla in Foto.',
    saveHelpFiles:
      'La foto è nell’app File, nella cartella Download. Perché finisca in Foto, apra la serata in Safari: nell’app di messaggistica, tocchi Condividi e poi «Apri in Safari».',
    /* The live feed (ADR 0026): the pill that counts what arrived while the guest was scrolled, and the placeholder of a removed photo. */
    newPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} nuova foto`,
        other: `${t.number(count)} nuove foto`,
      }),
    /** The accessible name of that pill. */
    newPhotosShow: (count: number) =>
      t.count(count, {
        one: 'Mostra la nuova foto',
        other: `Mostra le ${t.number(count)} nuove foto`,
      }),
    retired: 'Foto rimossa',
    retiredHint: 'Questa foto è stata rimossa dalla serata.',
  },

  wall: {
    empty: 'Le prime foto stanno per arrivare',
    offline: 'Nuove foto in attesa della rete',
    paused: 'Muro in pausa',

    /* ---- Spec 11: the souvenir counter and the new-photo signal. Keep additions inside this block. ---- */
    souvenirCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} ricordo condiviso`,
        other: `${t.number(count)} ricordi condivisi`,
      }),
    arrivalPhoto: 'Nuova foto aggiunta',
    arrivalClip: 'Nuovo video aggiunto',
    arrivalPhotos: (count: number) => `${t.number(count)} nuove foto`,
    arrivalClips: (count: number) => `${t.number(count)} nuovi video`,
    arrivalMixed: (count: number) => `${t.number(count)} nuovi ricordi`,

    /* ---- Spec 21: scheduled announcements on the wall. The text inside is the host's, never translated. ---- */
    announcementSay: (text: string) => `Annuncio: ${text}.`,
    /* The midnight moment (31/12 and 24/12): the greetings, the clock's caption and the line a screen reader gets. */
    momentNewYear: 'Felice anno nuovo',
    momentChristmas: 'Buon Natale',
    momentClock: 'Si avvicina la mezzanotte',
    momentNewYearSay: (year: number) => `Mezzanotte: felice anno nuovo ${year}.`,
    momentChristmasSay: 'Mezzanotte: buon Natale.',
    /* The other moments (Halloween, Saint-Valentin and the host's five): the words on the wall and the line a screen reader gets. */
    moments: {
      /** The host's moments by name: the remote's button and the settings' sentence say them as written here. */
      names: {
        tournee: 'Giro per tutti',
        sante: 'Salute!',
        maries: 'Evviva gli sposi',
        rideau: 'Si alza il sipario',
        feu: 'Il fuoco si ravviva',
      },
      title: {
        halloween: 'Buon Halloween',
        valentine: 'Buon San Valentino',
        tournee: 'Giro per tutti',
        sante: 'Salute!',
        maries: 'Evviva gli sposi!',
        rideau: 'Signore e signori',
        feu: 'Sotto le stelle',
      },
      sub: {
        halloween: 'È scoccata la mezzanotte · dolcetto o scherzetto!',
        valentine: 'Per voi due',
        tournee: 'Il ballo è aperto, brindiamo sotto le lanterne',
        sante: 'Il sole tramonta sulla baia',
        maries: 'Alla loro felicità',
        rideau: 'Lo spettacolo sta per iniziare',
        feu: 'Il fuoco si ravviva · buonanotte a tutti',
      },
      /** The small line above the clock (the date) and above the letter. */
      caption: { halloween: '31 ottobre', valentine: 'Per voi due' },
      say: {
        halloween: 'Mezzanotte: buon Halloween!',
        valentine: 'Mezzanotte: buon San Valentino!',
        tournee: 'Giro per tutti!',
        sante: 'Salute!',
        maries: 'Evviva gli sposi!',
        rideau: 'Si alza il sipario: signore e signori, lo spettacolo sta per iniziare.',
        feu: 'Il fuoco si ravviva.',
      },
    },
    announcementIn: (time: string) => `tra ${time}`,
    announcementImminent: (time: string) => `tra un attimo · ${time}`,
    /* A discreet announcement's pill (spec 21): rounded up to the minute, two minutes and over; the last minute has its own words. */
    announcementMinutesLeft: (minutes: number) => `ancora ${minutes} min`,
    announcementLastMinute: 'meno di 1 min',
    qrTitle: 'Codice QR per entrare nella serata',
    photoBy: (name: string) => `Foto inviata da ${name}`,
    photoByAnonymous: 'Foto inviata da un invitato',
    errorTitle: 'Non è stato possibile caricare le foto',
    errorHint: 'Nuovo tentativo in corso. Controlli la rete della sala se lo schermo resta vuoto.',
    notServedTitle: 'Questo schermo non è disponibile',
    notServedHint:
      'L’indirizzo potrebbe essere sbagliato, oppure la serata è archiviata. Se la serata apre solo più tardi, questo schermo si accenderà da solo.',
    dismissJoinCard: 'Nascondi il promemoria del codice',
    shortcuts: 'Scorciatoie da tastiera',
    shortcutsHint:
      'Spazio mette in pausa, le frecce cambiano foto, F passa a schermo intero, L cambia la disposizione, Q nasconde o mostra il codice QR.',
    /* Navigation pass, batch A: how to leave the wall. */
    leaveHint: 'Per uscire: Esc o F escono dallo schermo intero, poi chiuda la scheda.',
    mixedHint:
      'Il muro alterna una vista d’insieme e una foto grande: L (o ?layout=) fissa una disposizione su questo schermo e ferma l’alternanza fino al ricaricamento della pagina.',
    /* Spec 12: the muted-speaker icon, and the S key in the shortcuts. */
    soundActivate: 'Attiva il suono su questo schermo',
    soundShortcutHint: 'S attiva il suono su questo schermo, se è attivo nelle impostazioni.',
    /* "Levez les yeux" (UX review 2026-10-30): the line under a guest's first photo on the wall. */
    firstPhotoOf: (name: string) => `Prima foto di ${name}`,

    /* ---- Before and after the evening (UX review 30/10, MUR-2 to MUR-9). Keep additions inside this block. ---- */
    // The corner card's title: what to do, in a verb a guest reads from ten metres.
    sendPrompt: 'Invii le sue foto sullo schermo',
    // Under the code, for the phone that cannot read the QR. The host is interpolated as given; the code itself is the big line above (UX pass 07/12, H21).
    typeCodeAt: (host: string) => `oppure digiti il codice su ${host}`,
    invitePrompt: {
      tile: 'La sua foto qui',
      cell: 'La prossima è la sua',
      print: 'La sua foto qui',
      tag: 'Appenda la sua',
      seam: 'Invii le sue foto',
    },
    // An empty wall of an event the host has closed: nobody can send a photo any more.
    emptyClosed: 'Grazie di essere venuti!',
    // In the shortcuts panel, only when the browser could not keep the screen awake itself.
    keepAwakeHint: 'Disattivi la sospensione di questo computer.',
    layoutNames: {
      spotlight: 'Schermo intero',
      mosaic: 'Mosaico',
      polaroid: 'Polaroid',
      filmstrip: 'Pellicola',
      collage: 'Collage',
      split: 'Affiancate',
      clothesline: 'Filo del bucato',
    },
    layoutOrder: (names: readonly string[]) => `Disposizioni, in ordine: ${names.join(', ')}.`,

    /* ---- The settings panel on the wall (spec 13). Keep additions to it inside this block. ---- */
    panel: {
      open: 'Impostazioni',
      pause: 'Pausa',
      resume: 'Riprendi',
      fullscreen: 'Schermo intero',
      /* Spec 17: what the owner bar's icons say on hover and on focus, with their key. */
      openTip: 'Impostazioni (R)',
      pauseTip: 'Pausa (Spazio)',
      resumeTip: 'Riprendi (Spazio)',
      fullscreenTip: 'Schermo intero (F)',
      /* UX pass 07/12, G6: the few seconds' hint the owner sees when the wall opens. */
      ownerHintFullscreen: 'schermo intero',
      ownerHintSettings: 'impostazioni',
      ownerHintHelp: 'aiuto',
      /* A key and what it does, as the hint writes each pair (the key itself is never translated). */
      ownerHintKey: (key: string, label: string) => `${key} ${label}`,
      /* Spec 17: the drawer's section row and the current value under each section's title. */
      sectionJump: 'Vai alla sezione',
      summaryNone: 'Nessuno',
      summaryHidden: 'Nascosto',
      summaryOff: 'Disattivato',
      rhythmAuto: 'Auto',
      summaryRhythm: (n: number) => `${n} s`,
      barLabel: 'Comandi del muro',
      panelLabel: 'Impostazioni del muro',
      title: 'Impostazioni',
      close: 'Chiudi le impostazioni',
      sectionDisplay: 'Visualizzazione',
      sectionAmbiance: 'Ambiente',
      sectionQr: 'Codice QR',
      forAll: 'Per tutti gli schermi',
      thisScreen: 'Solo questo schermo',
      thisScreenHint:
        'Questi comandi cambiano solo questo schermo e si perdono al ricaricamento della pagina.',
      screenLayout: (name: string) => `Disposizione di questo schermo: ${name} (tasto L)`,
      screenShows: (name: string) => `Questo schermo mostra ${name} (tasto L)`,
      backToEvent: 'Torna all’impostazione dell’evento',
      hideQr: 'Nascondi la scheda QR',
      showQr: 'Mostra la scheda QR',
      saving: 'Salvataggio…',
      saved: 'Salvato',
      saveFailed: 'Impossibile salvare, riprovi',
      sessionExpired: 'La sessione è scaduta. Acceda di nuovo per impostare il muro.',
      signIn: 'Accedi',
      signInToSet: 'Accedi per impostare questo muro',
      openHint: 'R apre le impostazioni del muro.',
      remotePaused: 'In pausa dal telecomando',
      resumeAll: 'Riprendi su tutti gli schermi',
      remotePausedHint: 'Il muro è in pausa dal telecomando: la barra spaziatrice non lo riavvia.',
      /* Spec 12: the state of this screen's speakers, in the "Son" section. */
      soundScreenOn: 'Questo schermo: suono attivo.',
      soundScreenOff: 'Questo schermo: suono disattivato.',
    },
    videoBy: (name: string) => `Video inviato da ${name}`,
    videoByAnonymous: 'Video inviato da un invitato',

    /** The signature under a guestbook card (spec 01) when the guest gave no name. */
    guestbookAnonymous: 'Un invitato',
    missionsTitle: 'Missioni',
    /* UX pass 07/12, H18: under the panel's title, what to do to take part. */
    missionsHowTo: 'Invii la foto dal suo telefono',
    missionDone: 'Fatto',
    missionGuests: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} invitato`,
        other: `${t.number(count)} invitati`,
      }),
    missionTurn: (position: number, total: number) =>
      `Missione ${t.number(position)} di ${t.number(total)}`,
    missionYours: 'Tocca a voi!',
    missionCartonSend: (code: string, host: string | null) =>
      host === null
        ? `Invii la sua con il codice ${code}`
        : `Invii la sua: digiti il codice ${code} su ${host}`,
  },

  admin: {
    events: 'I suoi eventi',
    breadcrumbLabel: 'Percorso di navigazione',
    newEvent: 'Nuovo evento',
    eventName: 'Nome dell’evento',
    eventNameHint: 'Visibile ai suoi invitati, per esempio «Camille & Sacha».',
    slug: 'Fine del link',
    joinCode: 'Codice della serata',
    rotateJoinCode: 'Cambia il codice',
    rotateJoinCodeHint:
      'I codici QR già stampati e il link già inviato o messo su un sito smetteranno di funzionare: bisognerà ristamparli e inviare di nuovo il link. Gli invitati già collegati restano collegati.',
    openWall: 'Apri lo schermo',
    remoteTile: 'Telecomando',
    openModeration: 'Modera',
    download: 'Scarica l’album',
    statusDraft: 'Bozza',
    statusLive: 'In corso',
    statusClosed: 'Terminato',
    statusArchived: 'Archiviato',
    archivedEvents: (count: number) => `Archiviati (${t.number(count)})`,
    goLive: 'Apri agli invitati',
    closeEvent: 'Termina l’evento',
    reopenEvent: 'Riapri',
    archiveEvent: 'Archivia',
    photos: (count: number) =>
      t.count(count, { one: `${t.number(count)} foto`, other: `${t.number(count)} foto` }),
    guests: (count: number) =>
      t.count(count, { one: `${t.number(count)} invitato`, other: `${t.number(count)} invitati` }),
    /** Beside the total, while the evening is live: how many were seen in the last five minutes. */
    guestsHereNow: (count: number) => `di cui ${t.number(count)} qui adesso`,
    stats: {
      title: 'Statistiche della serata',
      tile: 'Statistiche',
      loading: 'Caricamento delle statistiche…',
      empty:
        'Ancora niente da contare. I numeri compaiono appena gli invitati si uniscono all’evento.',
      emptyAction: 'Mostra il codice QR',
      figureUploads: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} invio ricevuto`,
          other: `${t.number(count)} invii ricevuti`,
        }),
      figureGuests: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} invitato`,
          other: `${t.number(count)} invitati`,
        }),
      figureHere: (count: number) =>
        t.count(count, { one: `${t.number(count)} qui ora`, other: `${t.number(count)} qui ora` }),
      figurePending: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} in attesa`,
          other: `${t.number(count)} in attesa`,
        }),
      timelineTitle: 'Invii nel tempo',
      timelineCaption: 'Invii per ora',
      hourColumn: 'Ora',
      uploadsColumn: 'Invii',
      timelineEmpty: 'Ancora nessun invio.',
      peak: (hour: string, count: number) =>
        `Picco: ${hour}, ${t.count(count, { one: `${t.number(count)} invio`, other: `${t.number(count)} invii` })}`,
      statusTitle: 'Invii per stato',
      statusPublished: 'Pubblicati',
      statusPending: 'In attesa',
      statusRejected: 'Rifiutati',
      statusHidden: 'Nascosti',
      publishedShare: 'Quota di invii pubblicati',
      guestsTitle: 'Invitati',
      guestsJoined: 'Arrivati',
      guestsContributors: 'Hanno inviato almeno un file',
      guestsRevoked: 'Rimossi da lei',
      reactionsTitle: 'Reazioni',
      reactionsTotal: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} reazione`,
          other: `${t.number(count)} reazioni`,
        }),
      topTitle: 'Chi ha condiviso di più',
      topEmpty: 'Nessuno ha ancora pubblicato un invio.',
      topLine: (photos: number, reactions: number) =>
        `${t.count(photos, { one: `${t.number(photos)} invio pubblicato`, other: `${t.number(photos)} invii pubblicati` })} · ${t.count(reactions, { one: `${t.number(reactions)} reazione ricevuta`, other: `${t.number(reactions)} reazioni ricevute` })}`,
      anonymous: (guests: number, photos: number) =>
        `Gli invitati senza nome sono raggruppati: ${t.count(guests, { one: `${t.number(guests)} invitato`, other: `${t.number(guests)} invitati` })}, ${t.count(photos, { one: `${t.number(photos)} invio`, other: `${t.number(photos)} invii` })}.`,
      engagementTitle: 'Dopo la serata',
      engagementNone:
        'Non ancora misurato: nessun link dell’album aperto, nessuno ZIP avviato e nessuna foto salvata.',
      albumOpens: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} apertura del link dell’album`,
          other: `${t.number(count)} aperture del link dell’album`,
        }),
      zipLaunches: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} ZIP avviato`,
          other: `${t.number(count)} ZIP avviati`,
        }),
      guestSaves: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} foto salvata dagli ospiti`,
          other: `${t.number(count)} foto salvate dagli ospiti`,
        }),
      measuredSince: (date: string) => `Misurato dal ${date}. Prima non veniva contato nulla.`,
      engagementNote:
        'Un’apertura è il caricamento della pagina dell’album, non una persona. Uno ZIP avviato non è necessariamente completato. Un salvataggio è una richiesta accettata, non necessariamente una foto arrivata sul telefono. Questi numeri sono indicativi.',
      retention:
        'Questi numeri scompaiono con l’evento, alla sua eliminazione o alla scadenza del periodo di conservazione.',
    },
    storageUsed: (used: string, total: string) => `${used} su ${total}`,
    settings: 'Impostazioni',
    moderationMode: 'Moderazione',
    moderationManual: 'Approva ogni foto',
    moderationAuto: 'Pubblica automaticamente',
    moderationManualEffect:
      'Ogni invio (foto, video, messaggio) attende la sua approvazione prima di arrivare sullo schermo.',
    moderationAutoEffect: 'Gli invii arrivano sullo schermo senza approvazione.',
    moderationAutoWarning:
      'Le foto, i video e i messaggi del libro degli ospiti appariranno sullo schermo senza approvazione. Da riservare agli eventi tra amici e familiari.',
    allowCaptions: 'Consenti le didascalie',
    allowReactions: 'Consenti le reazioni',
    learnMore: 'Per saperne di più',
    allowClips: 'Consenti i video',
    allowClipsHint: 'Gli invitati possono inviare brevi video, oltre alle foto.',
    allowClipsMore:
      'Quando la casella non è selezionata, i video vengono rifiutati: perché l’ha deselezionata, perché il modello scelto alla creazione l’ha impostata così, oppure perché l’evento è anteriore a questa funzionalità. La selezioni per consentirli.',
    /** The host's switch over saving from the feed (spec 24). */
    allowGuestSave: 'Gli invitati possono salvare le foto della serata',
    allowGuestSaveHint:
      'Ogni invitato può tenere sul proprio telefono una foto mostrata sullo schermo, in alta qualità, senza il luogo né la fotocamera con cui è stata scattata. Cambiare questa impostazione durante la serata fa rileggere l’informativa agli invitati prima della loro prossima foto.',
    allowGuestSaveMore:
      'Lei mantiene il controllo dell’album: una foto che toglie non può più essere salvata, ma una foto già salvata resta sul telefono della persona, e non può impedire la copia di una sola foto senza toglierla. A serata finita, un invitato il cui accesso è scaduto non può più salvare: gli invii il link dell’album, che dà anche la piena risoluzione.',
    allowGuestbook: 'Apri il libro degli ospiti',
    allowGuestbookHint:
      'Gli invitati lasciano un breve messaggio. Se deselezionata: il libro è chiuso e i messaggi già scritti restano.',
    guestbookOnWall: 'Mostra i messaggi sullo schermo della sala',
    guestbookOnWallHint:
      'Se deselezionata: i messaggi pubblicati restano nel libro ma non compaiono sullo schermo.',
    /** The "Create your wall" line on the guest pages: shown only on a box that takes signups. */
    guestSignupInvite: 'Proponga ai suoi invitati di creare il proprio muro',
    guestSignupInviteHint:
      'Una riga discreta in fondo all’album condiviso, all’invito e alle foto della serata, con un link all’iscrizione di questo sito.',
    guestSignupInviteMore:
      'Mai sullo schermo della sala, mai durante l’invio di una foto. Il link non dice nulla del suo evento.',
    allowGuestSelfDelete: 'Consenti agli invitati di eliminare le proprie foto',
    wallLanguage: 'Lingua dello schermo in sala',
    wallLanguageHint:
      'Le parole dello schermo in sala: «Entri nella serata», «Missioni», i messaggi di attesa.',
    wallLanguageMore:
      'Quello che lei e i suoi invitati scrivono — il nome dell’evento, le didascalie, le consegne — appare così com’è e non viene mai tradotto. I suoi invitati scelgono la propria lingua sul telefono; questa impostazione non li riguarda.',

    /* ---- Wall display block of the settings page (spec 13). Keep additions to it inside this block. ---- */
    wallDisplay: {
      title: 'Schermo del muro',
      forAll: 'Per tutti gli schermi',
      hint: 'Queste scelte sono salvate per l’evento: tutti gli schermi della sala le seguono.',
      layout: 'Disposizione',
      layoutHint:
        'Il tasto L, o un indirizzo con ?layout=, ha ancora la precedenza su quello schermo.',
      layoutUnset: 'Ogni schermo decide',
      interval: 'Ritmo',
      intervalHint: 'Per quanto tempo ogni foto resta sullo schermo.',
      intervalDefault: 'Predefinito (una foto ogni 8 s)',
      intervalSeconds: (n: number) => `Una foto ogni ${n} s`,
      mixed: 'Alternare muro e presentazione',
      mixedHint: 'Il muro mostra una vista d’insieme, poi una foto grande, a turno.',
      mixedWall: 'Tempo sul muro',
      mixedSlideshow: 'Tempo nella presentazione',
      freshLane: 'Foto nuove per prime',
      freshLaneHint:
        'Una foto pubblicata prende la diapositiva successiva, al massimo tre di fila.',
      tilt: 'Foto leggermente inclinate',
      tiltHint: 'Polaroid e filo del bucato: un angolo fisso di pochi gradi.',
      showTime: 'Ora di invio sotto la foto',
      showTimeHint:
        'L’ora in cui la foto è stata inviata, secondo l’orologio dello schermo della sala.',
      // Spec 11.
      onScreen: 'Sullo schermo',
      souvenirCounter: 'Mostra il contatore dei ricordi',
      souvenirCounterHint:
        'Un contatore discreto, in alto al centro: «17 ricordi condivisi». Conta le foto e i video visibili sul muro.',
      newPhotoSignal: 'Segnala le nuove foto',
      newPhotoSignalHint:
        'Un breve messaggio, in alto al centro, quando una foto o un video è appena comparso sul muro. Mai il nome dell’ospite.',
      // Spec 14: the invitation card.
      qrTitle: 'Codice QR',
      qrVisible: 'Mostra il QR sul muro',
      qrVisibleHint:
        'Gli ospiti che arrivano tardi non avranno più il QR. Il muro vuoto conserva il suo invito.',
      qrOnly: 'A schermo intero, solo il QR senza il testo',
      qrOnlyHint:
        'Le altre disposizioni mantengono il codice e l’indirizzo accanto al QR, come il muro vuoto.',
      qrSize: 'Dimensione del QR',
      qrSizeValue: (n: number) => `× ${String(Math.round(n * 100) / 100).replace('.', ',')}`,
      qrSizeSmall: 'Piccolo',
      qrSizeMedium: 'Medio',
      qrSizeLarge: 'Grande',
      qrSizeHint:
        'Il QR non scende mai sotto una dimensione leggibile: un link lungo lo mantiene più grande.',
      qrPlacement: 'Posizione',
      qrCorners: {
        'top-start': 'In alto a sinistra',
        'top-end': 'In alto a destra',
        'bottom-start': 'In basso a sinistra',
        'bottom-end': 'In basso a destra',
      },
      qrPlacementHint:
        'L’angolo vale per il layout Schermo intero. Gli altri mettono il QR nella propria composizione: una casella del mosaico, una stampa, un’etichetta sulla corda…',
    },
    wallSound: {
      title: 'Suono',
      hint: 'Un suono breve quando una foto o un clip viene pubblicato sul muro. Disattivato di default.',
      enable: 'Un suono a ogni nuova foto',
      enableHint: 'Ogni schermo va attivato anche in sala: basta un clic sul muro (o il tasto S).',
      tone: 'Suono',
      toneNames: { chime: 'Carillon', bell: 'Campana', drop: 'Goccia', pop: 'Pop' },
      tonePlay: (name: string) => `Ascolta ${name}`,
      volume: 'Volume',
      volumeValue: (n: number) => `Volume ${n}%`,
      test: 'Prova',
      testHint: 'Riproduce il suono scelto su questo computer, a questo volume.',
    },
    theme: 'Aspetto',
    themeAccentNames: {
      violet: 'Colore dell’atmosfera (predefinito)',
      rose: 'Rosa',
      azure: 'Blu',
      teal: 'Turchese',
    },
    themeFontsNames: {
      sans: 'Editoriale',
      serif: 'Classica',
    },
    themeFrame: 'Cornice delle foto',
    themeFrameNames: {
      soft: 'Angoli arrotondati',
      square: 'Angoli vivi',
      round: 'Angoli molto arrotondati',
    },
    themeAmbiance: 'Atmosfera',
    themeAmbianceNames: {
      eventslide: 'EventSlide',
      guinguette: 'Guinguette',
      riviera: 'Riviera',
      champs: 'Campi d’oro',
      bivouac: 'Bivacco',
      cabaret: 'Cabaret',
      noces: 'Nozze',
      veillee: 'Vigilia',
      flocons: 'Fiocchi di neve',
      minuit: 'Mezzanotte',
      champagne: 'Champagne',
      billetdoux: 'Lettera d’amore',
      sortilege: 'Incantesimo',
      custom: 'Su misura',
    },

    /* ---- The screen that follows the creation of an event: the logo is asked for early. ---- */
    welcome: {
      title: (name: string) => `«${name}» è stato creato`,
      lead: 'Niente è obbligatorio: può completare tutto dalla pagina dell’evento.',
      dateTitle: 'Data dell’evento',
      dateHint: 'La stessa data vale per lo schermo, l’invito e le pagine dei suoi invitati.',
      dateLink: 'Scegliere la data',
      later: 'Più tardi',
      continue: 'Continua',
    },
    /* ---- The Apparence page (/appearance): what guests and the room see, with a preview. ---- */
    appearance: {
      title: 'Aspetto',
      lead: 'Ciò che vedono i suoi invitati sul telefono e sullo schermo in sala.',
      imagesTitle: 'Le sue immagini',
      imagesHelp:
        'Vestono tutto ciò che vedono i suoi invitati. L’anteprima le mostra nell’atmosfera scelta.',
      ambianceTitle: 'Atmosfera',
      ambianceHelp:
        'Lo scenario della serata: foto di sfondo, carattere del nome, colori. Con un clic l’anteprima cambia subito.',
      /**
       * « Moment spécial » (right under the ambiances, only for an ambiance that has one): one switch and one
       * sentence that says what happens, when and for how long. `seconds` is the greeting's length.
       */
      moment: {
        title: 'Momento speciale',
        tryLink: 'Vedi una prova',
        sentences: {
          newYear: (seconds: number) =>
            `A mezzanotte del 31 dicembre, un conto alla rovescia e poi «Felice anno nuovo» riempiono tutto lo schermo per ${seconds} secondi.`,
          christmas: (seconds: number) =>
            `A mezzanotte del 24 dicembre, qualche secondo di orologio e poi «Buon Natale» riempiono tutto lo schermo per ${seconds} secondi.`,
          halloween: (seconds: number) =>
            `A mezzanotte del 31 ottobre, l’orologio rintocca e «Buon Halloween» riempie tutto lo schermo per ${seconds} secondi, con i pipistrelli.`,
          valentine: (seconds: number) =>
            `A mezzanotte del 14 febbraio, una busta si apre su «Buon San Valentino» per ${seconds} secondi.`,
          tournee: (seconds: number) =>
            `Un pulsante «Giro per tutti» sul telecomando dello schermo lancia festoni, coriandoli e il messaggio per ${seconds} secondi.`,
          sante: (seconds: number) =>
            `Un pulsante «Salute!» sul telecomando dello schermo lancia il tramonto sul mare e il messaggio per ${seconds} secondi.`,
          maries: (seconds: number) =>
            `Un pulsante «Evviva gli sposi» sul telecomando dello schermo lancia una pioggia di petali e il messaggio per ${seconds} secondi.`,
          rideau: (seconds: number) =>
            `Un pulsante «Si alza il sipario» sul telecomando dello schermo chiude il sipario, poi lo apre su una pioggia d’oro, per ${seconds} secondi.`,
          feu: (seconds: number) =>
            `Un pulsante «Il fuoco si ravviva» sul telecomando dello schermo ravviva la brace, fa passare stelle cadenti e mostra il messaggio per ${seconds} secondi.`,
        },
      },
      /** One sentence per ambiance, under its picture: what it looks like. */
      sentences: {
        eventslide: 'Viola profondo e luce soffusa, lo stile della casa.',
        guinguette: 'Legno, crema e ghirlande di lampadine: una festa in giardino.',
        riviera: 'Blu navy e vele bianche, una sera in riva al mare.',
        champs: 'Erba alta e miele nella luce dorata.',
        bivouac: 'Notte blu e braci, un falò sotto le stelle.',
        cabaret: 'Ebano e oro champagne, un sipario di velluto.',
        noces: 'Bianco e avorio, con rose rosse.',
        veillee: 'Verde abete e oro caldo, un albero illuminato la vigilia di Natale.',
        flocons: 'Neve, abeti e maglia rossa, un Natale bianco.',
        minuit: 'Blu notte e oro, fuochi d’artificio sui tetti.',
        champagne: 'Crema e oro pallido, bollicine di champagne.',
        billetdoux: 'Bordeaux e crema, una busta sigillata di rosso, petali e luci morbide.',
        sortilege: 'Notte indaco e arancio zucca, una grande luna, rami spogli e zucche accese.',
        custom: 'Il suo sfondo, chiaro o scuro, sfumato a suo gusto.',
      },
      /** Who it is for, after the label: `Pour : …`. « Sur mesure » has none. */
      audiences: {
        eventslide: 'Va con tutto',
        guinguette: 'Compleanno, festa di paese',
        riviera: 'Festa d’estate, terrazza',
        champs: 'Matrimonio in campagna',
        bivouac: 'Serata tra amici',
        cabaret: 'Gala, serata elegante',
        noces: 'Matrimonio',
        veillee: 'Natale in famiglia',
        flocons: 'Natale, festa d’inverno',
        minuit: 'Capodanno',
        champagne: 'Capodanno, serata elegante',
        billetdoux: 'San Valentino',
        sortilege: 'Halloween',
      },
      audience: (audience: string) => `Per: ${audience}`,
      customCardAction: 'Apri l’editor',
      outOfSeasonSummary: (count: number) => `Fuori stagione (${count})`,
      outOfSeasonHint: 'Per una festa in un altro periodo dell’anno.',
      seasonalTitle: 'Di stagione',
      yearRoundTitle: 'Tutto l’anno',
      currentAmbiance: '(ambiente attuale)',
      colourTitle: 'Colore',
      colourHelp:
        'Quello dei pulsanti e della carta QR. Tutti e quattro restano leggibili a dieci metri.',
      /** The first swatch: no hue of the host's, the ambiance's own accent. */
      colourFromAmbiance: 'Dell’atmosfera',
      messageTitle: 'Messaggio di benvenuto',
      detailsTitle: 'Dettagli dello schermo in sala',
      fontsLegend: 'Carattere del nome sullo schermo',
      fontsAmbiance: 'Quello dell’atmosfera',
      fontsClassic: 'Classico',
      fontsAmbianceSummary: 'carattere dell’atmosfera',
      fontsClassicSummary: 'carattere classico',
      previewTitle: 'Anteprima',
      previewWallPhotos: 'Con foto',
      previewWallWaiting: 'Prima delle prime foto',
      previewNote:
        'Foto di esempio. Ciò che cambia qui viene salvato ed è subito visibile ai suoi invitati.',
      previewBig: 'Ingrandisci',
      previewClose: 'Chiudi',
      /** The summary row the settings page keeps in place of the controls. */
      rowEdit: 'Modifica',
      rowEditLabel: 'Modifica l’aspetto',
      rowWithLogo: 'con logo',
      rowWithoutLogo: 'senza logo',
    },
    /** The optional row under the templates: the in-season ambiances, offered first at creation. */
    seasonalAmbianceTitle: 'Un’atmosfera di stagione?',
    seasonalAmbianceHint:
      'Facoltativa. Sostituisce solo l’atmosfera del modello, il resto del modello non cambia. Si può cambiare in qualsiasi momento.',
    seasonalAmbianceNone: 'Tenere l’atmosfera abituale',
    template: 'Tipo di evento',
    templateHint:
      'Un punto di partenza, adatto al tipo di serata. Tutte queste impostazioni restano modificabili in qualsiasi momento, prima e durante l’evento.',
    templateNone: 'Senza modello',
    templateNoneSummary:
      'Impostazioni predefinite: ogni foto approvata prima dello schermo, conservazione illimitata.',
    templateNoneSummaryCapped: (retention: string) =>
      `Impostazioni predefinite: ogni foto approvata prima dello schermo, eliminazione automatica ${retention}, il massimo del suo spazio.`,
    templateRetentionCapNote: 'il massimo del suo spazio',
    templateChanges: 'Questo modello imposta:',
    moreOptions: 'Altre opzioni',
    templatePreviewSample: 'Il suo evento',
    templateClipsOn: 'Video consentiti',
    templateClipsOff: 'Video disattivati',
    templateSelfDeleteOn: 'Cancellazione foto per foto consentita',
    templateSelfDeleteOff: 'Cancellazione foto per foto disattivata',
    templateGuestSaveOn: 'Gli ospiti possono salvare le foto',
    templateGuestSaveOff: 'Salvataggio delle foto disattivato per gli ospiti',
    templateVoiceOn: 'Messaggi vocali nel libro degli ospiti attivati',
    templateVoiceOff: 'Messaggi vocali disattivati',
    templateVoiceSealed: 'Messaggi vocali tenuti segreti fino alla rivelazione',
    templateNames: {
      wedding: 'Matrimonio',
      birthday: 'Compleanno',
      conference: 'Conferenza',
      party: 'Festa',
      disposable: 'Fotocamera usa e getta',
    },

    retention: 'Eliminazione automatica',
    retentionNever: 'Mai',
    retentionDays: (days: number) =>
      t.count(days, {
        one: `${t.number(days)} giorno dopo la fine dell’evento`,
        other: `${t.number(days)} giorni dopo la fine dell’evento`,
      }),
    retentionUnlimited: 'Conservazione illimitata',
    moderators: 'Moderatori',

    loading: 'Caricamento dei suoi eventi…',
    eventLoading: 'Caricamento dell’evento…',
    eventsEmpty: 'Nessun evento al momento.',
    create: 'Crea l’evento',
    duplicate: {
      link: 'Duplica',
      fromLabel: 'Partire da uno dei suoi eventi',
      fromScratch: 'Partire da zero',
      heading: (eventName: string) => `Partire dall’evento «${eventName}»`,
      copyName: (eventName: string) => `${eventName} (copia)`,
      intro: 'Riprende le impostazioni dell’evento, non ciò che gli invitati vi hanno caricato.',
      carried:
        'Cosa viene ripreso: l’aspetto, la moderazione, le missioni, il libro degli ospiti e i messaggi vocali, la fotocamera usa e getta (senza l’ora della rivelazione), il messaggio di benvenuto, il logo, la foto del luogo, le informazioni pratiche dell’invito e le domande della risposta.',
      notCarried:
        'Cosa non viene ripreso: le foto, gli invitati, le loro risposte, i link di condivisione, i moderatori e i collegamenti Telegram. Le date vanno scelte di nuovo, e l’indirizzo e il codice della serata sono nuovi.',
      submit: 'Crea a partire da questo evento',
      none: 'Non ha ancora un evento da cui ripartire.',
      unknownSource: 'Questo evento non esiste o non è suo.',
    },
    slugHint: 'Facoltativo. Lo lasci vuoto per ricavarlo dal nome.',
    slugPreviewLabel: 'Link dell’evento',
    slugPreviewEmpty: 'Inserisca un nome per vedere il link.',
    startsAtLabel: 'Data dell’evento',
    startsAtHint:
      'Facoltativo. La stessa data vale per lo schermo, l’invito e le pagine dei suoi invitati. Senza ora, non ne viene mostrata nessuna.',
    templateModerationManual: 'Foto approvate prima di andare sullo schermo',
    templateModerationAuto: 'Foto direttamente sullo schermo',
    slugRandomSuffixNote:
      'Sei caratteri casuali chiudono il link, perché nessuno possa indovinarlo.',
    joinLink: 'Link per i suoi invitati',
    printCards: 'Stampa segnaposto o locandina',
    qrScanPrompt: 'Scansioni per inviare le sue foto.',
    qrAlt: (eventName: string) => `Codice QR per entrare in ${eventName}`,
    printKitTitle: 'Segnaposto e locandina',
    printNavLabel: 'Stampa',
    printNavTable: 'Tavolo',
    printNavNew: 'Novità',
    /* Spec 52: the Table screen of the printing page. Content (a challenge, a dish, a name) is never translated. */
    tableKitIntro:
      'Le sfide fotografiche, il menù e i segnaposto da mettere sui tavoli, con il QR code della serata.',
    tablePanelLabel: 'Laboratorio del tavolo',
    tablePanelObject: 'Oggetto',
    tablePanelCollection: 'Collezione',
    tablePanelContent: 'Contenuto',
    tablePanelColour: 'Colore',
    tablePanelPrint: 'Stampa',
    tableObjectNames: {
      service: 'Il servizio completo',
      defis: 'Sfide fotografiche',
      cartes: 'Carte sfida',
      menu: 'Menù',
      places: 'Segnaposto',
    },
    tableObjectHints: {
      service: 'Tutto insieme: schede, carte, menù e segnaposto.',
      defis: 'Una scheda per ogni tavolo, con l’elenco delle sfide.',
      cartes: 'Una carta per sfida, da pescare o da posare.',
      menu: 'Il menù della serata, tre per foglio.',
      places: 'Un segnaposto a tenda per persona, con nome e piatto.',
    },
    tableCollectionLead: 'Uno stesso stile disegna i quattro oggetti.',
    tableCollectionNames: {
      essentiel: 'Essenziale',
      bistrot: 'Bistrot',
      ligne: 'Linea',
      marche: 'Mercato',
      hotel: 'Hotel',
      jeux: 'Giochi',
    },
    tableCollectionHints: {
      essentiel: 'Sobrio, leggibile da lontano, poco inchiostro.',
      bistrot: 'Bancone di zinco, lavagna e tessera fedeltà.',
      ligne: 'Mappa di linea, cartelli e targa stradale.',
      marche: 'Lavagna del fruttivendolo, lista della spesa, strofinaccio ricamato.',
      hotel: 'Portachiavi della camera, appendiporta, carta del servizio al tavolo.',
      jeux: 'Carta da gioco, lama dei tarocchi, gioco dell’oca, sette famiglie.',
    },
    tableCollectionColour: 'Colore del disegno',
    tableCollectionPreview: (collection: string) => `Scegli la collezione ${collection}`,
    tableTableLabel: 'Tavolo (facoltativo)',
    tableTableHint: 'Al massimo 18 caratteri. Stampato su ogni oggetto.',
    tableMissionsLead: 'Le sfide della serata, come le vedranno gli invitati.',
    tableMissionsCount: (count: number) => (count === 1 ? '1 sfida' : `${count} sfide`),
    tableMissionsEdit: 'Modifica le sfide',
    tableMissionsNone: 'Nessuna sfida per ora. Ne aggiunga per stamparle.',
    tableMissionsExample: 'esempio',
    tableMissionsExampleNote: 'La sfida di esempio non viene stampata.',
    tableModeratorNote:
      'Può stampare le sfide e le loro carte. Il menù e i segnaposto sono riservati all’organizzatore.',
    tableMenuLead: 'Il menù della serata, stampato per i tavoli e mostrato nell’invito.',
    tableMenuCourse: (number: number) => `Portata ${number}`,
    tableMenuCourseLabel: 'Nome della portata (facoltativo)',
    tableMenuCourseLabelHint: 'Antipasto, primo, dolce…',
    tableMenuDish: (number: number) => `Piatto ${number}`,
    tableMenuAddCourse: 'Aggiungi una portata',
    tableMenuAddDish: 'Aggiungi un piatto',
    tableMenuRemoveCourse: (number: number) => `Rimuovi la portata ${number}`,
    tableMenuRemoveDish: (course: number, dish: number) =>
      `Rimuovi il piatto ${dish} della portata ${course}`,
    tableMenuFromForm: 'Riprendi i piatti del modulo',
    tableMenuFromFormLabel: 'Piatto',
    tableMenuLimits: '7 portate, 6 piatti per portata e 16 piatti al massimo.',
    tableMenuSave: 'Salva il menù',
    tableMenuSaving: 'Salvataggio…',
    tableMenuSaved: 'Menù salvato.',
    tableMenuUnsaved: 'Modifiche non salvate.',
    tableMenuShowOnInvite: 'Mostra il menù nell’invito',
    tableMenuInviteOn: 'L’invito è attivo: gli invitati vedono il menù.',
    tableMenuInviteOff: 'Visibile quando l’invito sarà attivato.',
    tableMenuInviteLink: 'Vai agli inviti',
    tableMenuSaveFirst: 'Salvi il menù prima di stampare.',
    tableMenuEmpty:
      'Aggiunga una portata per scrivere il menù. Senza menù, il foglio resta da compilare a mano.',
    tableMenuLoadFailed: 'Impossibile leggere il menù.',
    tableMenuLine: (courses: number) =>
      courses === 0 ? 'Nessun menù' : `Menù: ${courses} portat${courses === 1 ? 'a' : 'e'}`,
    tableMenuLineEdit: 'Modifica',
    tablePlacesHostOnly: 'Riservato all’organizzatore della serata.',
    tablePlacesNone: 'Nessuno ha ancora risposto di sì.',
    tablePlacesNoneErased: 'Le risposte sono state cancellate.',
    tablePlacesNoneAdded: 'Verranno stampati solo i nomi aggiunti.',
    tablePlacesExampleNote:
      'Questo segnaposto è un esempio e non viene stampato: nessuno ha ancora risposto sì. Aggiunga dei nomi o aspetti le risposte.',
    tablePlacesLead: 'Un segnaposto per ogni persona che viene, accompagnatori compresi.',
    tablePlacesCount: (count: number) => (count === 1 ? '1 segnaposto' : `${count} segnaposto`),
    tablePlacesFailed: 'Impossibile leggere le risposte.',
    tablePlacesNameForm: 'Forma del nome',
    tablePlacesNameFirst: 'Solo il nome',
    tablePlacesNameFull: 'Nome e cognome',
    tablePlacesMealOnBack: 'Stampa il piatto scelto sul retro',
    tablePlacesSkip: (name: string) => `Stampa il segnaposto per ${name}`,
    tablePlacesTableOf: (name: string) => `Tavolo di ${name}`,
    tablePlacesCompanionOf: (first: string) => `Accompagnatore di ${first}`,
    tablePlacesAdd: 'Aggiungi nomi',
    tablePlacesAddHint:
      'Un nome per riga: catering, bambini, invitati senza risposta. Conservati in questo browser per 90 giorni.',
    tablePlacesAddButton: 'Aggiungi questi nomi',
    tablePlacesMore: (count: number) => `Mostra i ${count} successivi`,
    tablePlacesClear: 'Svuota l’elenco',
    tablePlacesClearHint:
      'Cancella da questo browser i nomi aggiunti, le caselle deselezionate e i tavoli scritti.',
    tablePrintLead: 'Scelga il formato e stampi. Il QR code viene riletto prima di ogni stampa.',
    tableDefisFormat: 'Formato delle sfide',
    tableDefisA6: 'A6, quattro per foglio',
    tableDefisA5: 'A5, due per foglio',
    tableDefisSuggestA5: 'Le sue sfide staranno meglio in A5.',
    tableDefisFixedDoor:
      'Questa collezione disegna le sfide su un appendiporta di 95\u00a0×\u00a0200\u00a0mm, tre per foglio A4 orizzontale: la scelta A6 o A5 non vale.',
    tableDefisFixedBoard:
      'Questa collezione disegna le sfide su un tabellone del gioco dell’oca di 287\u00a0×\u00a0200\u00a0mm, su un foglio A4 orizzontale: la scelta A6 o A5 non vale.',
    tableBoardReminder: 'Per il tabellone: stampi senza margini, o al 97\u00a0%.',
    tablePlacesBatch: 'Lotto di segnaposto',
    tablePlacesBatchHint: 'Al massimo 300 segnaposto per stampa.',
    tablePlacesBatchRange: (from: number, to: number) => `Posti da ${from} a ${to}`,
    tableSummaryObject: 'Oggetto',
    tableSummaryCollection: 'Collezione',
    tableSummaryLanguage: 'Lingua',
    tableSummarySheets: 'Fogli',
    tableSheetsCount: (count: number) => (count === 1 ? '1 foglio' : `${count} fogli`),
    tableTooMuchText: 'Troppo testo per questo disegno: lo accorci, oppure scelga l’A5.',
    /* The collections whose challenges have no A5: the same notice without the way out. */
    tableTooMuchTextFixed: 'Troppo testo per questo disegno: lo accorci.',
    tableSplitNotice:
      'Questo browser non mescola pagine verticali e orizzontali: il servizio completo si stampa in due volte.',
    tableSplitPortrait: 'Stampa le pagine verticali',
    tableSplitLandscape: 'Stampa le pagine orizzontali',
    tableObjectPreview: 'Anteprima dell’oggetto',
    printKitCrumb: 'Segnaposto e locandina',
    printKitIntro:
      'Stampi qualcosa da mettere sui tavoli: il codice QR, il codice di riserva e tre righe di istruzioni.',
    printKitFormat: 'Formato',
    printKitInk: 'Colore del codice QR',
    printInkBlack: 'Nero (il più sicuro)',
    printInkEvent: 'Colore dell’evento',
    printKitLogo: 'Logo dell’evento al centro del QR',
    printKitLogoHint:
      'Il codice QR passa alla massima correzione degli errori: resta leggibile, ma è un po’ più denso.',
    printFormatA4: 'Locandina A4 (1 per foglio)',
    printFormatA5: 'Locandina A5 (2 per foglio)',
    printFormatCard: 'Segnaposto A6 (4 per foglio)',
    printKitLanguage: 'Lingua del supporto',
    printKitLanguageHint: 'È la lingua della serata, non quella del suo schermo.',
    printKitPrint: 'Stampa',
    printKitPrinting: 'Aggiornamento del codice…',
    printKitHelp:
      'Nella finestra di stampa scelga A4, scala 100 %, senza intestazioni né piè di pagina. Il browser offre lì anche «Salva come PDF». Usi il pulsante Stampa: Ctrl+P non verifica il codice.',
    printKitCodeChanged:
      'Il codice della serata è cambiato: il foglio qui sotto è aggiornato. Getti via i vecchi.',
    printKitClosed:
      'Questa serata è chiusa: gli ospiti che scansionano non possono più entrare. Se la riapre, lo stesso codice torna valido.',
    printKitDraft: 'Non ancora aperta agli ospiti.',
    printKitArchived:
      'Questo evento è archiviato: il suo codice QR non porta più da nessuna parte.',
    printKitBack: 'Torna all’evento',
    printKitLongLink: 'Il link è lungo e il codice QR sarà piccolo. Preferisca la locandina.',
    printKitPreview: 'Anteprima del foglio',
    /* Spec 28: the designs of the printed card and what the host writes on it. */
    printDesignNames: {
      essentiel: 'Essenziale',
      classique: 'Classico',
      ticket: 'Scontrino',
      bd: 'Fumetto',
      magazine: 'Rivista',
      souvenir: 'Ricordo',
      postale: 'Cartolina',
      billet: 'Biglietto',
      embarquement: 'Carta d’imbarco',
      jetable: 'Macchina usa e getta',
      affiche: 'Manifesto',
      confettis: 'Coriandoli',
      seventies: 'Anni 70',
      nuit: 'Notte',
      guirlande: 'Ghirlanda',
      quine: 'Tombola',
      carreau: 'Piastrella',
      conserve: 'Scatoletta',
      fanzine: 'Fanzine',
      grille: 'Griglia',
      seyes: 'Quaderno a quadretti',
      roneo: 'Ciclostile',
      carnet: 'Carnet da ballo',
      bocal: 'Barattolo',
      cuvee: 'Etichetta di vendemmia',
    },
    printSwatchNames: {
      coral: 'Corallo',
      raspberry: 'Lampone',
      plum: 'Prugna',
      lavender: 'Lavanda',
      navy: 'Blu notte',
      ocean: 'Oceano',
      fir: 'Abete',
      olive: 'Oliva',
      mustard: 'Senape',
      terracotta: 'Terracotta',
      charcoal: 'Antracite',
    },
    printKitDesign: 'Modello',
    printKitTexts: 'Testi del biglietto',
    printKitTitleField: 'Titolo',
    printKitTitleHint: 'Se lo lascia vuoto, è il nome dell’evento.',
    printKitTagline: 'Slogan',
    printKitNote: 'Messaggio breve',
    printKitDate: 'Data e luogo',
    printKitTable: 'Tavolo',
    printKitDateExample: '14 giugno 2026 · Tenuta dei Tigli',
    printKitTableHint: 'Numero o nome, facoltativo.',
    printKitOptional: 'Facoltativo.',
    printKitSteps: 'I tre passaggi, sui modelli che hanno spazio',
    printKitPhoto: 'Foto',
    printKitPhotoChoose: 'Scegli una foto',
    printKitPhotoRemove: 'Togli la foto',
    printKitPhotoHint:
      'La foto resta in questo browser: non viene inviata e un altro dispositivo non la vedrà.',
    printKitPhotoFailed: 'Questa immagine non si può leggere. Provi con una foto JPEG o PNG.',
    printKitFocusX: 'Inquadratura orizzontale',
    printKitFocusY: 'Inquadratura verticale',
    printKitColour: 'Colore del biglietto',
    printKitColourEvent: 'Colore dell’evento',
    printKitColourCustom: 'Altro colore',
    printKitInkHeavy: 'Sfondo pieno: questo modello usa molto inchiostro.',
    printKitDisc: 'Disco della griglia',
    printDiscFill: 'Disco pieno',
    printDiscOutline: 'Solo contorno',
    printKitMotif: 'Motivo della piastrella',
    printMotifDaisy: 'Margherita',
    printMotifLozenge: 'Rombo',
    printMotifCross: 'Croce',
    printKitBorder: 'Bordo della piastrella',
    printBorderFull: 'Bordo pieno',
    printBorderThin: 'Bordo sottile',
    printKitTin: 'Stile della scatoletta',
    printTinSolid: 'Piena',
    printTinLines: 'Solo linee',
    printWorkshopLabel: 'Impostazioni del biglietto',
    printPanelTexts: 'Testi',
    printPanelColours: 'Colori',
    printPanelPrint: 'Stampa',
    printKitColoursHint: 'Biglietto e codice QR insieme: il contrasto si giudica a colpo d’occhio.',
    printFormatShortCard: 'Biglietti A6 ×4',
    printFormatShortA5: 'A5 ×2',
    printFormatShortA4: 'Poster A4',
    printToolbarLabel: 'Formato e stampa',
    printViewLabel: 'Anteprima',
    printViewCard: 'Un biglietto',
    printViewSheet: 'Il foglio',
    printSeeBig: 'Vedi in grande',
    printCloseBig: 'Chiudi l’anteprima',
    printPhotoDragHint: 'Trascini la foto sul biglietto per inquadrarla, o usi i cursori.',
    printPanelPrintLead: 'Controlli il foglio, poi stampi dalla barra sopra l’anteprima.',
    storageLabel: 'Spazio foto utilizzato',
    storage: (used: string) => `${used} utilizzati`,
    rotateJoinCodeTitle: 'Cambiare il codice della serata?',
    codeRotated: 'Nuovo codice attivo. Il precedente non funziona più.',
    settingsReadOnly:
      'Questo evento è archiviato: le sue impostazioni non possono più essere modificate.',
    settingsOwnerOnly: 'Solo il proprietario dell’evento può modificarne le impostazioni.',
    /* The settings page in sections, saved as the host changes it. */
    settingsPage: {
      guests: 'Ospiti',
      guestbook: 'Libro degli ospiti',
      wall: 'Schermo della sala',
      schedule: 'Orari e conservazione',
      autosave: 'Ogni modifica viene salvata subito.',
      autosaveExceptDate:
        'Ogni modifica viene salvata subito, tranne la data della festa, che ha il suo pulsante.',
      saving: 'Salvataggio…',
      saved: 'Modifiche salvate',
      saveFailed: 'L’ultima modifica non è stata salvata.',
      manual: 'Ogni foto approvata',
      auto: 'Pubblicazione automatica',
      clipsOn: 'video consentiti',
      clipsOff: 'niente video',
      guestSaveOn: 'foto salvabili',
      guestSaveOff: 'foto non salvabili',
      /** Said only when the host turned the "Create your wall" line off, on a box that takes signups. */
      signupInviteOff: 'senza invito a creare un muro',
      open: 'Aperto',
      closed: 'Chiuso',
      onWall: 'messaggi sullo schermo',
      voice: 'messaggi vocali',
      on: 'Attivato',
      off: 'Disattivato',
      timed: 'rivelazione a un’ora fissa',
      byHand: 'rivelazione a mano',
      qrOn: 'QR visibile',
      qrOff: 'senza QR',
      sound: 'suono a ogni foto',
      opensAt: 'Apertura programmata',
      opensByHand: 'Apertura a mano',
      closesAt: 'chiusura programmata',
      closesByHand: 'chiusura a mano',
      keptForever: 'foto conservate senza limiti',
      deletedAfter: (days: number) =>
        t.count(days, {
          one: `foto eliminate ${t.number(days)} giorno dopo la fine`,
          other: `foto eliminate ${t.number(days)} giorni dopo la fine`,
        }),
      confirmAutoTitle: 'Pubblicare automaticamente?',
      confirmRevealTitle: 'Attivare ora la fotocamera usa e getta?',
    },
    retentionHint: 'Le foto vengono eliminate dopo questo intervallo dalla fine dell’evento.',
    selfDeleteGrace: 'Tempo per eliminare',
    selfDeleteGraceHint: 'Durante questo tempo un invitato può eliminare da sé la propria foto.',
    graceNone: 'Nessuno',
    graceSeconds: (seconds: number) =>
      t.count(seconds, {
        one: `${t.number(seconds)} secondo`,
        other: `${t.number(seconds)} secondi`,
      }),
    graceMinutes: (minutes: number) =>
      t.count(minutes, {
        one: `${t.number(minutes)} minuto`,
        other: `${t.number(minutes)} minuti`,
      }),
    graceHours: (hours: number) =>
      t.count(hours, { one: `${t.number(hours)} ora`, other: `${t.number(hours)} ore` }),
    maxPhotosPerGuest: 'Foto per invitato',
    maxPhotosUnlimited: 'Senza limite',
    guestList: 'Invitati',
    guestsEmpty: 'Nessuno è ancora entrato nella serata.',
    guestsEmptyHint: 'Gli invitati appaiono qui appena scansionano il codice QR.',
    lastSeen: (when: string) => `Ultima attività: ${when}`,
    dateUnknown: 'Data sconosciuta',
    guestRevokedBadge: 'Accesso revocato',
    revokeGuest: 'Revoca l’accesso',
    searchGuest: 'Cerca un invitato',
    noGuestMatch: 'Nessun invitato corrisponde.',
    guestsWithoutPhotos: (count: number) => `Senza foto (${t.number(count)})`,
    guestActions: (name: string) => `Azioni per ${name}`,
    revokeGuestTitle: 'Revocare l’accesso a questo invitato?',
    revokeGuestHint:
      'Le sue foto già pubblicate restano sullo schermo, ma non potrà più inviarne altre.',
    guestRevoked: 'L’accesso è stato revocato.',
    moderatorsEmpty: 'È l’unica persona a moderare questo evento.',
    moderatorEmail: 'Indirizzo e-mail del moderatore',
    moderatorEmailHint: 'Riceverà un invito, valido sette giorni, solo per questo evento.',
    moderatorsArchived:
      'Questo evento è archiviato: non può più invitare nessuno. Può ancora rimuovere un accesso.',
    moderatorEmailCohost: 'Indirizzo e-mail del co-organizzatore',
    moderatorEmailCohostHint:
      'Riceverà un invito, valido sette giorni, per gestire questo evento con lei.',
    inviteSubmit: 'Invita',
    /** An invitation went out by e-mail: nothing to copy. */
    moderatorInviteSent: (email: string) => `Un invito è stato inviato a ${email}.`,
    /** No mail relay, or it refused: the link is for the host to pass on, once. */
    inviteLinkCreated: (email: string) =>
      `Questo link non è stato inviato per e-mail. Lo inoltri lei stesso a ${email}: funziona una volta sola ed è valido per sette giorni.`,
    inviteLinkUrl: 'Link da inoltrare',
    inviteLinkCopy: 'Copia il link',
    inviteLinkCopied: 'Link copiato.',
    /** No clipboard (an address that is not secure) or a refusal: the field is selectable. */
    inviteLinkCopyFailed: 'Copia non possibile qui: selezioni il link e lo copi lei stesso.',
    revokeModerator: 'Rimuovi',
    revokeModeratorTitle: 'Rimuovere questo moderatore?',
    revokeModeratorHint: 'Perderà l’accesso a questo evento. Le decisioni già prese restano.',
    moderatorRevoked: 'Il moderatore è stato rimosso.',
    pendingInvitations: 'Inviti in sospeso',
    pendingInvitationsHint:
      'Il link di un invito viene mostrato una sola volta. Per passarlo di nuovo, chieda un nuovo link: sostituisce il precedente.',
    invitationMailedUntil: (until: string) => `Inviato per e-mail, valido fino al ${until}`,
    invitationLinkUntil: (until: string) => `Link da trasmettere, valido fino al ${until}`,
    invitationResend: 'Invia di nuovo',
    invitationNewLink: 'Nuovo link',
    invitationCancel: 'Annulla l’invito',
    invitationCancelled: 'L’invito è stato annullato.',
    roleOwner: 'Organizzatore',
    roleModerator: 'Moderatore',
    roleCohost: 'Co-organizzatore',
    moderatorsPanelTitle: 'Organizzatori e moderatori',
    inviteRole: 'Ruolo della persona invitata',
    inviteRoleModerator: 'Moderatore',
    inviteRoleCohost: 'Co-organizzatore',
    inviteRoleModeratorHint: 'Moderatore: approva le foto e gestisce lo schermo durante la serata.',
    inviteRoleCohostHint:
      'Co-organizzatore: gestisce l’evento con lei (impostazioni, inviti, risposte, album). Non può eliminarlo, cambiare la durata di conservazione né invitare altri co-organizzatori.',
    makeCohost: 'Rendi co-organizzatore',
    makeModerator: 'Rendi moderatore',
    makeCohostTitle: (name: string) => `Rendere ${name} co-organizzatore?`,
    makeCohostHint:
      'Potrà modificare le impostazioni, gli inviti e le risposte, e invitare dei moderatori. Non potrà eliminare l’evento.',
    makeModeratorTitle: (name: string) => `Rendere ${name} moderatore?`,
    makeModeratorHint:
      'Non potrà più modificare le impostazioni né gli inviti. I link all’album che ha creato smetteranno di funzionare.',
    memberRoleChanged: 'Il ruolo è stato modificato.',
    retentionOwnerOnly: 'La durata di conservazione è decisa dall’organizzatore.',
    lastOwnerHint: 'L’ultimo organizzatore non può essere rimosso.',
    purge: 'Elimina l’evento',
    purgeGuestsNotice: (count: number) =>
      count === 1
        ? '1 invitato ha lasciato un indirizzo. Per avvisarlo, annulli prima la festa: eliminare l’evento cancella subito il suo indirizzo, senza e-mail.'
        : `${count} invitati hanno lasciato un indirizzo. Per avvisarli, annulli prima la festa: eliminare l’evento cancella subito i loro indirizzi, senza e-mail.`,
    purgeGuestsAction: 'Prima annulla la festa',
    purgeTitle: 'Eliminare definitivamente questo evento?',
    purgeWarning:
      'Tutte le foto, gli invitati e l’album saranno eliminati. L’operazione è definitiva.',
    purgeConfirmLabel: 'Indirizzo dell’evento',
    purgeConfirmHint: (slug: string) => `Inserisca «${slug}» per confermare l’eliminazione.`,
    purged: (name: string) => `${name} è stato eliminato.`,

    scheduleHint:
      'Lasci vuoto per aprire e terminare di persona. Gli orari sono quelli del suo computer.',
    scheduleOpenAt: 'Apri agli invitati il',
    scheduleCloseAt: 'Termina l’evento il',
    scheduleCloseAtHint: 'Le foto e l’album restano: terminare non cancella nulla.',
    scheduleSaved: 'La programmazione è stata salvata.',
    scheduleNone: 'Nessuna programmazione: apre e termina di persona.',
    scheduleArmed: (opensAt: string, closesAt: string) =>
      `Apertura il ${opensAt}, fine il ${closesAt}.`,
    scheduleOpensOnly: (opensAt: string) => `Apertura il ${opensAt}. Terminerà di persona.`,
    scheduleClosesOnly: (closesAt: string) => `Fine il ${closesAt}. Aprirà di persona.`,
    /* ---- Added by the host lifecycle pass (revue UX 30/10). ---- */
    noticeOpened: 'Evento aperto agli invitati.',
    noticeClosed: 'Evento terminato. Gli invitati non possono più inviare foto.',
    endHint: 'Gli invitati non potranno più inviare foto. Potrà riaprire l’evento in seguito.',
    endHintPending: (count: number) =>
      t.count(count, {
        one: 'C’è ancora 1 foto in attesa della sua approvazione.',
        other: `Ci sono ancora ${t.number(count)} foto in attesa della sua approvazione.`,
      }),
    noticeReopened: 'Evento riaperto: gli invitati possono di nuovo inviare foto.',
    noticeArchived: 'Evento archiviato. L’album resta scaricabile.',
    noticeArchivedDraft: 'Evento archiviato.',
    archiveTitle: (eventName: string) => `Archiviare ${eventName}?`,
    archiveHint:
      'Lo schermo si ferma, le impostazioni si bloccano ed è definitivo. L’album resta scaricabile.',
    archiveDraftHint:
      'Le impostazioni si bloccano e l’evento non potrà più essere aperto: è definitivo.',
    openTitle: (eventName: string) => `Aprire ${eventName} agli invitati?`,
    openHint:
      'Chiunque abbia il codice QR potrà inviare foto. Non sarà più possibile tornare alla bozza.',
    wallDraftHint: 'Si accenderà da solo non appena l’evento si apre agli invitati',
    wallDraftHintOwner: 'Per vedere lo schermo prima dell’apertura, avvii «Prova il mio evento»',
    codeRotatedAction: 'Stampa nuovi segnaposto',
    nowDraftEyebrow: 'Prima della serata',
    nowDraftTitle: 'Tutto pronto?',
    nowDraftSettings: 'Scegliere l’atmosfera e gli orari',
    nowDraftPrint: 'Stampare i segnaposto',
    nowDraftWall: 'Provare lo schermo sul proiettore',
    nowDraftModerators: 'Invitare qualcuno a moderare con lei',
    nowDraftLogo: 'Aggiungere il suo logo',
    nowLiveEyebrow: 'In diretta',
    nowLiveTitle: 'La serata è in corso',
    nowClosedEyebrow: 'Serata conclusa',
    nowClosedTitle: 'È il momento dei ricordi',
    accessEndedHint:
      'La serata è finita: il link e il codice QR non permettono più di inviare foto.',
    accessEndedLink: 'Vedi il codice QR e il link',
    afterPendingNotice:
      'Alcune foto aspettano la sua approvazione. Finché non le approva, non saranno nell’album.',
    afterPendingAction: 'Modera le foto',
    nowArchivedEyebrow: 'Evento archiviato',
    nowArchivedTitle: 'L’album resta suo',
    moderationWaiting: (count: number) =>
      count === 1
        ? '1 foto attende la sua approvazione'
        : `${count} foto attendono la sua approvazione`,
    moderationNothingWaiting: 'Nulla attende la sua approvazione',
    wallTileHint: 'In una nuova scheda, per il proiettore',
    downloadHint: 'L’album completo, in un file ZIP',
    accessTitle: 'Per unirsi alla serata',
    qrDraftNotice:
      'Questo link e questo codice QR funzioneranno solo quando la serata sarà aperta agli ospiti.',
    qrDraftNoticeOn: (dateTime: string) =>
      `Questo link e questo codice QR funzioneranno solo all’apertura agli ospiti, prevista il ${dateTime}.`,
    copyJoinLink: 'Copia il link',
    joinLinkCopied: 'Link copiato.',
    joinLinkCopyFailed: 'Non è stato possibile copiare il link: lo selezioni a mano.',
    siteSnippet: {
      button: 'Per un sito o un invito',
      title: 'Mettere il link sul sito del matrimonio o sull’invito online',
      help: 'Lo incolli in una pagina del suo sito (Zola, Wix, Matrimonio.com…). Gli invitati che lo aprono prima della festa vedono che non è ancora iniziata. Dopo la festa, questo link non porta più da nessuna parte: lo sostituisca con quello dell’album.',
      tabsLabel: 'Formato da copiare',
      textTab: 'Testo',
      htmlTab: 'HTML',
      textLabel: 'Testo da incollare',
      htmlLabel: 'HTML da incollare',
      copy: 'Copia',
      downloadQr: 'Scarica il QR (PNG)',
      qrFailed: 'Non è stato possibile creare l’immagine del QR. Riprovi, o usi un altro browser.',
      rotateReminder:
        'Se cambia il codice della festa, questo link smetterà di funzionare: lo sostituisca sul suo sito.',
      albumFold: 'Per il suo sito o invito',
      albumHint:
        'Incolli il testo o l’HTML in una pagina del suo sito. Lo copi adesso: una volta lasciata questa pagina, il link non viene più mostrato.',
      albumPasswordHint:
        'Questo link ha una password, che qui non è scritta da nessuna parte: una password incollata su un sito pubblico non è più una password. La dia ai suoi invitati in un altro modo.',
    },
    qrEnlarge: 'Mostra il codice QR in grande',
    qrEnlargedHint: 'I suoi ospiti scansionano questo schermo o digitano il codice.',
    /* The first visit's guided tour of this page (features/admin/eventTour.ts). */
    tourButton: 'Visita guidata',
    tourWelcomeTitle: 'Benvenuti nella sua serata',
    tourWelcomeBody: (name: string) =>
      `Qui prepara «${name}», la guida il giorno della festa e recupera l’album dopo. Facciamo un giro della pagina?`,
    tourWelcomeModeratorTitle: 'Benvenuti nella squadra',
    tourWelcomeModeratorBody: (name: string) =>
      `Lei modera «${name}». Facciamo un giro di quello che troverà qui?`,
    tourNowTitle: 'Ciò che conta adesso',
    tourNowBody:
      'Questa scheda segue la serata: prima, ciò che resta da preparare; durante, la moderazione e lo schermo; dopo, l’album. Cominci sempre da qui.',
    tourAccessTitle: 'Far entrare i suoi invitati',
    tourAccessBody:
      'Scansionano questo codice QR o digitano il codice: niente app, niente account. Stampi i segnaposto, oppure mostri il QR a schermo intero il giorno della festa.',
    tourOpenTitle: 'Nulla parte prima dell’apertura',
    tourOpenBody:
      'Finché l’evento è una bozza, nessuno può inviare foto. Lo apra qui quando è il momento, oppure programmi l’apertura nelle impostazioni.',
    tourCloseTitle: 'Terminare la serata al momento giusto',
    tourCloseBody:
      'Gli invitati inviano foto finché lei non termina l’evento qui, o fino all’ora prevista nelle impostazioni.',
    tourAfterTitle: 'Riaprire o archiviare',
    tourAfterBody:
      'La serata è finita: non si può più inviare nulla. La riapra se serve, oppure la archivi una volta salvato l’album.',
    tourEveningTitle: 'I due gesti del giorno della festa',
    tourEveningBodyManual:
      'Modera: ogni foto attende la sua approvazione prima di apparire, dal computer o dal telefono. Apri lo schermo: la pagina da mostrare a schermo intero sul proiettore.',
    tourEveningBodyAuto:
      'Modera: le foto appaiono appena arrivano, e lei toglie con un gesto quelle che non devono stare sullo schermo. Apri lo schermo: la pagina da mostrare a schermo intero sul proiettore.',
    tourOverviewTitle: 'Tutto il resto è qui',
    tourOverviewBody:
      'Libro degli ospiti, sfida fotografica, invitati, album… Il menu ordina tutto l’evento in tre momenti: preparare, la festa, dopo. Ogni argomento ha la sua pagina.',
    /* The phone's variants: the tab bar takes the side menu's place (features/admin/eventTour.ts). */
    tourEveningPhoneTitle: 'Il giorno della festa, tutto è in «Festa»',
    tourEveningPhoneBodyManual:
      'La moderazione (ogni foto aspetta la sua approvazione) e lo schermo da mostrare a schermo intero sul proiettore.',
    tourEveningPhoneBodyAuto:
      'La moderazione (le foto appaiono appena arrivano, e lei toglie quelle che non devono stare sullo schermo) e lo schermo da mostrare a schermo intero sul proiettore.',
    tourOverviewPhoneBody:
      'Queste tre schede ordinano tutto l’evento: preparare, la festa, dopo. Libro degli ospiti, sfida fotografica, invitati, album… ogni argomento ha la sua pagina.',
    tourEndTitle: 'Tocca a lei',
    tourEndBody: 'Questo pulsante fa ripartire la visita quando vuole. Buona serata!',
    overviewHints: {
      remote: 'Mettere in pausa, mettere in evidenza una foto',
      guestbook: 'Le parole dei suoi ospiti',
      challenge: 'Una sfida fotografica a tempo',
      missions: 'Idee di foto da realizzare',
      moderators: 'Moderare in più persone',
      bestOf: 'Le sue foto preferite',
      book: 'Un libro fotografico da stampare',
      stats: 'Chi ha pubblicato cosa, e quando',
      settings: 'Data e ora, chi vede le foto, schermo',
    },
    autoOpenAt: (time: string) => `Apertura automatica ${atTime(time)}`,
    autoOpenOn: (dateTime: string) => `Apertura automatica il ${dateTime}`,
    autoCloseAt: (time: string) => `Fine automatica ${atTime(time)}`,
    autoCloseOn: (dateTime: string) => `Fine automatica il ${dateTime}`,
    autoEdit: 'Modifica l’orario',
    scheduleDiscardedAction: 'Imposta un nuovo orario',

    scheduleDiscarded: (when: string) =>
      `La programmazione automatica non è stata applicata il ${when}: in quel momento l’evento non poteva cambiare stato. È stata cancellata. Ne salvi una nuova se le serve.`,

    missionsTitle: 'Missioni fotografiche',
    missionsHint:
      'Un breve elenco di consegne che i suoi invitati vedono come una lista di cose da fare e che lo schermo mostra in un angolo.',
    missionsEmpty: 'Nessuna missione al momento.',
    missionPrompt: 'Consegna',
    missionPromptHint: (max: number) =>
      `${t.number(max)} caratteri al massimo. Scritta nella lingua della serata: non viene tradotta.`,
    missionScope: 'Da completare',
    missionScopeGuest: 'Per invitato',
    missionScopeEvent: 'Una volta per la serata',
    missionScopeHint:
      'Per invitato: ognuno può completarla. Una volta: la prima foto approvata la spunta per tutti.',
    missionAdd: 'Aggiungi la missione',
    missionSave: 'Salva',
    missionCancel: 'Annulla',
    missionEditShort: 'Modifica',
    missionDeleteShort: 'Elimina',
    missionEdit: (prompt: string) => `Modifica «${prompt}»`,
    missionDelete: (prompt: string) => `Elimina «${prompt}»`,
    missionDeleteTitle: 'Eliminare questa missione?',
    missionDeleteAction: 'Elimina la missione',
    missionDeleteConfirm:
      'Le foto già inviate restano nell’album: semplicemente non conteranno più per questa missione.',
    missionAdded: 'La missione è stata aggiunta.',
    missionSaved: 'La missione è stata salvata.',
    missionDeleted: 'La missione è stata eliminata.',
    missionAnswered: (photos: number, guests: number) =>
      `${t.count(photos, {
        one: `${t.number(photos)} foto`,
        other: `${t.number(photos)} foto`,
      })}, ${t.count(guests, {
        one: `${t.number(guests)} invitato`,
        other: `${t.number(guests)} invitati`,
      })}`,
    missionUnanswered: 'Non ancora completata',
    missionsFull: (max: number) =>
      `${t.number(max)} missioni al massimo: è quello che mantiene l’elenco leggibile a dieci metri.`,
    missionIdeas: {
      title: 'Serve qualche idea?',
      occasionLegend: 'Occasione',
      occasions: {
        any: 'Qualsiasi occasione',
        wedding: 'Matrimonio',
        birthday: 'Compleanno',
        family: 'Festa di famiglia',
        season: 'Feste di fine anno',
        friends: 'Serata tra amici',
        company: 'Evento aziendale',
      },
      language: (language: string) => `Lingua delle idee: ${language}, quella della serata.`,
      add: 'Aggiungi',
      addIdea: (idea: string) => `Aggiungi «${idea}»`,
      added: 'Aggiunta',
      evening: 'Tutta la serata',
      addSix: 'Aggiungi queste 6',
      ideasAdded: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} idea aggiunta`,
          other: `${t.number(count)} idee aggiunte`,
        }),
      ideasAddedOf: (added: number, total: number) =>
        t.count(added, {
          one: `${t.number(added)} idea aggiunta su ${t.number(total)}`,
          other: `${t.number(added)} idee aggiunte su ${t.number(total)}`,
        }),
    },
    shareLink: 'Condividi l’album',
    shareLinkHint:
      'Un link da inviare dopo la festa: le foto pubblicate, da scaricare a piena risoluzione.',
    shareLinkNone: 'Nessun link è attivo.',
    shareLinkActive: (date: string) => `Aperto fino al ${date}`,
    shareLinkUnavailable:
      'Questo link non si apre più: è scaduto, oppure la persona che lo ha creato non organizza più l’evento.',
    shareLinkProtected: 'Protetto da password',
    shareLinkUnprotected: 'Senza password',
    shareLinkLifetime: 'Aperto per',
    shareLinkDays: (days: number) =>
      t.count(days, { one: `${t.number(days)} giorno`, other: `${t.number(days)} giorni` }),
    shareLinkPassword: 'Password',
    shareLinkPasswordHint: (min: number) =>
      `Almeno ${t.number(min)} caratteri. La comunichi separatamente dal link.`,
    shareLinkCreate: 'Crea il link',
    shareLinkReplace: 'Sostituisci con un nuovo link',
    shareLinkReplaceHint: 'Il link attuale smetterà subito di funzionare.',
    shareLinkStillWorks:
      'Il link già inviato funziona ancora. Per sicurezza non può essere mostrato di nuovo.',
    shareLinkNewFold: 'Crea un nuovo link (quello vecchio smetterà di funzionare)',
    shareLinkCreated: 'Ecco il link. Lo copi adesso: non verrà più mostrato.',
    bestOf: 'Best-of',
    bestOfHint: 'Le sue foto preferite, da portare a casa dopo la serata.',
    bestOfCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} preferita`,
        other: `${t.number(count)} preferite`,
      }),
    bestOfNone:
      'Nessun preferito per ora. Contrassegni con una stella le foto preferite nella moderazione.',
    bestOfPreselect: 'Preseleziona le più amate',
    bestOfPreselected: (added: number) =>
      t.count(added, {
        one: `${t.number(added)} foto aggiunta ai preferiti, tra le più amate. Può toglierne o aggiungerne.`,
        other: `${t.number(added)} foto aggiunte ai preferiti, tra le più amate. Può toglierne o aggiungerne.`,
      }),
    bestOfPhoto: (n: number) => `Foto preferita ${n}`,
    bestOfRemove: (name: string) => `Togli dai preferiti: ${name}`,
    bestOfRemoved: 'Tolta dai preferiti.',
    bestOfShown: (shown: number, total: number) =>
      `${t.number(shown)} preferite mostrate su ${t.number(total)}; lo ZIP le contiene tutte.`,
    bestOfPreselectNothing:
      'Niente da aggiungere: le più amate sono già tra i preferiti, oppure nessuno ha ancora reagito.',
    bestOfDownload: 'Scarica i preferiti (ZIP)',
    exportBusy: (seconds: number | null) =>
      seconds === null
        ? 'Un’esportazione è già in corso per il suo account.'
        : `Un’esportazione è già in corso per il suo account. ${t.count(seconds, {
            one: `Riprovi tra ${t.number(seconds)} secondo.`,
            other: `Riprovi tra ${t.number(seconds)} secondi.`,
          })}`,
    exportNotReady: (seconds: number | null) =>
      seconds === null
        ? 'Il server sta già preparando altre esportazioni.'
        : `Il server sta già preparando altre esportazioni. ${t.count(seconds, {
            one: `Riprovi tra ${t.number(seconds)} secondo.`,
            other: `Riprovi tra ${t.number(seconds)} secondi.`,
          })}`,
    exportFailed: 'Non è stato possibile avviare il download. Riprovi tra un momento.',
    // Spec 04: the photo book (a PDF of the published album) on the event page.
    book: 'Libro fotografico',
    bookHint: 'Un libro in PDF con l’album, pronto da inviare o da stampare.',
    bookStyleLegend: 'Stile',
    bookStyleNames: {
      classique: 'Classico',
      magazine: 'Rivista',
      souvenir: 'Ricordo',
      noir: 'Album nero',
      planche: 'Provino',
      collection: 'Collezione',
      gazette: 'La Gazzetta',
      riso: 'Riso',
    },
    bookStyleHints: {
      classique: 'Sobrio, carta avorio',
      magazine: 'Foto grandi, titoli grandi',
      souvenir: 'Polaroid e parole scritte a mano',
      noir: 'Pagine nere, foto con angolini',
      planche: 'Provini cerchiati a matita',
      collection: 'Figurine numerate da incollare',
      gazette: 'Un giornale della serata, in colonne',
      riso: 'Due inchiostri, foto in un solo tono',
    },
    bookStyleFromWall: 'Scelto in base all’atmosfera del suo schermo.',
    bookNoirInkNote:
      'Inchiostro abbondante: pagine nere piene, chieda alla tipografia il nero intenso. La copertina è in tela nera.',
    bookPlancheInkNote:
      'Inchiostro medio-abbondante: carta baritata chiara, strisce di pellicola nere piene. La copertina è un rullino.',
    bookCollectionInkNote:
      'Inchiostro medio: fondo azzurro chiaro, copertina nel colore pieno della serata.',
    bookGazetteInkNote:
      'Inchiostro medio: carta da giornale chiara, fasce del colore della serata. La copertina è una prima pagina.',
    bookRisoInkNote:
      'Inchiostro medio-forte (campiture): solo due inchiostri, il blu e il colore della serata. Se quel colore è chiaro, il disco non viene più stampato in sovrastampa sul blu. Per la tipografia si prepara una versione senza trasparenze.',
    bookTitle: 'Titolo',
    bookSubtitle: 'Sottotitolo',
    bookSubtitleHint: 'Vuoto: la data della serata.',
    bookPhotosLegend: 'Foto',
    bookSelectionAll: (count: number) => `Tutte le foto (${t.number(count)})`,
    bookSelectionAllTooMany: (max: number) => `Più di ${t.number(max)} foto: scelga una selezione.`,
    bookSelectionBest: 'Una selezione',
    bookSelectionBestHint:
      'Le foto con la stella, almeno una per fotografo, poi le più apprezzate, distribuite su tutta la serata.',
    bookLengthLegend: 'Lunghezza della selezione',
    bookLengthNames: {
      short: 'Breve',
      medium: 'Media',
      long: 'Lunga',
    },
    bookLengthChip: (name: string, photos: number) => `${name} · ${t.number(photos)} foto`,
    bookCoverKindLegend: 'Modello di copertina',
    bookCoverKinds: {
      auto: 'Quella dello stile',
      plain: 'Sobria',
      photoFull: 'Foto a tutta pagina',
      cloth: 'Tela ed etichetta',
      masthead: 'Prima pagina di giornale',
      typeBig: 'Titolo gigante',
      cahier: 'Copertina di quaderno',
      roll: 'Testa di rullino',
    },
    bookOpenerKindLegend: 'Apertura dei capitoli',
    bookOpenerKinds: {
      auto: 'Quella dello stile',
      hour: 'Ora gigante',
      contact: 'Striscia di miniature',
      bandeau: 'Testata di giornale',
      glassine: 'Carta da lucido',
      tab: 'Linguetta colorata',
      flat: 'Fondo a tinta unita',
    },
    bookOptionsLegend: 'Contenuto',
    bookShowAuthors: 'Nomi',
    bookShowAuthorsHint:
      'Sotto le foto, sotto le parole del libro degli ospiti e nella pagina dei ringraziamenti.',
    bookShowCaptions: 'Didascalie',
    bookGuestbook: 'Parole del libro degli ospiti',
    bookGuestbookHint: (count: number, max: number) =>
      `${t.count(count, { one: '1 messaggio scritto', other: `${t.number(count)} messaggi scritti` })}.${count > max ? ` I primi ${t.number(max)} andranno nel libro.` : ''} I messaggi vocali non vanno nel libro.`,
    bookTimeline: 'La curva della serata',
    bookTimelineHint:
      'Una pagina in più: le foto ricevute ogni quarto d’ora, con il picco della serata.',
    bookHourFooter: 'L’ora a piè di pagina',
    bookHourFooterHint:
      'L’ora della prima foto di ogni pagina di foto, in piccolo, a piè di pagina.',
    bookMissions: 'Un capitolo per missione',
    bookMissionsHint:
      'Per ogni missione risolta almeno 3 volte: una doppia pagina, con la risposta più amata in apertura e le risposte in un provino. Nessun effetto se non ce ne sono.',
    bookEndpapersLegend: 'Risguardi',
    bookEndpapers: {
      none: 'Senza',
      colour: 'Tinta unita',
      pattern: 'Carta marmorizzata',
      mosaic: 'Mosaico della serata',
    },
    bookEndpapersHint:
      'Due pagine all’inizio e due alla fine del libro, come il foglio incollato all’interno della copertina. La carta marmorizzata è generata per la sua serata; il mosaico riunisce le foto del libro.',
    bookGuestbookObjectLegend: 'Aspetto delle parole',
    bookGuestbookObjects: {
      auto: 'Secondo lo stile',
      postcards: 'Cartoline',
      letters: 'Carta da lettere',
      columns: 'Colonne',
      cards: 'Schede',
      pencil: 'Matita',
      back: 'Retro di una foto',
    },
    bookPrintVersion: 'Versione per la tipografia',
    bookPrintVersionHint: 'Due file in più, con abbondanza, da inviare a una tipografia online.',
    bookPrintPresetLegend: 'Preimpostazione di stampa',
    bookPrintPresets: {
      standard: 'Standard EventSlide',
      glued: 'Rilegatura incollata',
      layflat: 'Layflat (apertura piatta)',
      noBleed: 'Abbondanza aggiunta dalla tipografia',
    },
    bookPrintPresetHints: {
      standard: 'Il file di sempre: 3 mm di abbondanza, copertina in due pagine, senza dorso.',
      glued:
        'Copertina in un unico foglio con un dorso calcolato sul numero di pagine, 3 mm di abbondanza.',
      layflat:
        'Un libro che si apre piatto: copertina in un foglio con dorso, doppie pagine in un solo pezzo.',
      noBleed: 'Senza abbondanza: la aggiunge la tipografia. Copertina in due pagine.',
    },
    bookRetouch: 'Ritocco automatico',
    bookRetouchHint:
      'Schiarisce un po’ le foto scure nei PDF e rende leggermente più nitida la versione per la tipografia. L’anteprima accanto al modulo non è ritoccata.',
    bookFormNote: 'Sono incluse solo le foto pubblicate.',
    bookCreate: 'Crea il libro',
    bookRebuild: 'Rifai il libro',
    bookRecreate: 'Rifai il libro',
    bookWorking: 'Il libro è in preparazione…',
    bookWorkingDetail: (style: string, target: number | null) =>
      `Stile ${style}, ${target === null ? 'tutte le foto' : `circa ${t.number(target)} foto`}. Può lasciare questa pagina.`,
    bookDone: (photos: number, ofAlbum: number | null, pages: number, until: string | null) =>
      `Libro pronto: ${t.count(pages, { one: `${t.number(pages)} pagina`, other: `${t.number(pages)} pagine` })}, ${t.count(photos, { one: `${t.number(photos)} foto`, other: `${t.number(photos)} foto` })}${ofAlbum === null ? '' : ` (l’album ne contiene ora ${t.number(ofAlbum)})`}.${until === null ? '' : ` Disponibile fino al ${until}.`}`,
    bookDownload: 'Scarica il libro',
    bookDownloadMeta: (size: string) => `PDF · ${size}`,
    bookDownloadPrintInterior: 'Le pagine, per la tipografia',
    bookDownloadPrintCover: 'La copertina, per la tipografia',
    bookPrintSkippedTooManyPages: (pages: number, max: number) =>
      `Versione tipografia non prodotta: il libro ha ${t.number(pages)} pagine e le tipografie ne accettano ${t.number(max)} al massimo. Scelga una selezione più breve e rifaccia il libro.`,
    bookPrintSkippedTooLarge:
      'Versione tipografia non prodotta: i suoi file sono troppo pesanti. Scelga una selezione più breve e rifaccia il libro.',
    bookHelpLink: 'Come farlo stampare?',
    bookHelpIntro: 'La versione tipografia sono due file ricavati dallo stesso libro.',
    bookHelpStep1:
      'Scelga una tipografia online che accetti un PDF per un libro quadrato di 21 × 21 cm con copertina rigida.',
    bookHelpStep2:
      'Invii l’interno e la copertina. Il file della copertina ha due pagine (il retro, poi il fronte) oppure, con le preimpostazioni « Rilegatura incollata » e « Layflat », un solo foglio con il dorso.',
    bookHelpStep3:
      'Con le preimpostazioni « Standard EventSlide » e « Abbondanza aggiunta dalla tipografia », componga il dorso con lo strumento della tipografia. In ogni caso, ordini prima una copia di prova.',
    bookDelete: 'Elimina il libro',
    bookDeleteTitle: 'Eliminare il libro?',
    bookDeleteHint:
      'Il file viene cancellato dal server. Potrà farne un altro, fino a tre al giorno.',
    bookStale:
      'Il libro è stato ritirato perché un contenuto è stato rimosso o una didascalia è cambiata. Lo ricrei: le sue scelte sono conservate.',
    bookReadyTitle: (style: string) => `Libro pronto, in stile ${style}`,
    bookReadyMade: (
      version: number,
      kind: 'today' | 'yesterday' | 'on',
      day: string,
      time: string,
    ) => {
      const when =
        kind === 'today'
          ? `oggi alle ${time}`
          : kind === 'yesterday'
            ? `ieri alle ${time}`
            : `il ${day} alle ${time}`
      return version > 0 ? `Versione ${t.number(version)}, creata ${when}.` : `Creato ${when}.`
    },
    bookReadyContents: (pages: number, photos: number, ofAlbum: number | null) =>
      `${t.count(pages, { one: `${t.number(pages)} pagina`, other: `${t.number(pages)} pagine` })}, ${t.count(photos, { one: `${t.number(photos)} foto`, other: `${t.number(photos)} foto` })}${ofAlbum === null ? '' : ` (l’album ora ne conta ${t.number(ofAlbum)})`}.`,
    bookReadyUntil: (until: string) => `Da scaricare entro il ${until}.`,
    bookOutdated: 'Questo PDF non è più aggiornato.',
    bookOutdatedStyle: (style: string) => `Da allora è passato allo stile ${style}.`,
    bookOutdatedSettings: 'Da allora ha cambiato le impostazioni.',
    bookOutdatedPages: 'Da allora ha modificato delle pagine.',
    bookOutdatedPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto è stata pubblicata da allora.`,
        other: `${t.number(count)} foto sono state pubblicate da allora.`,
      }),
    bookOutdatedHandPages: 'Contiene le pagine che aveva modificato a mano.',
    bookOutdatedMessages: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} messaggio del libro degli ospiti è arrivato da allora.`,
        other: `${t.number(count)} messaggi del libro degli ospiti sono arrivati da allora.`,
      }),
    bookValidatedStyle: (style: string) => `In stile ${style}.`,
    bookFileScreen: 'Il libro da guardare',
    bookFilesOpen: 'File e stampa',
    bookVersionDownload: (version: number) => `Scarica la versione ${t.number(version)}`,
    bookMore: 'Altre azioni',
    bookFailed: 'Non è stato possibile fare il libro. Riprovi fra un momento.',
    bookFailedTooLarge: 'L’album è troppo voluminoso per un solo libro.',
    // Spec 08, step 2: the highlight video.
    reelTitle: 'Video dei momenti migliori',
    reelHint: 'Un video a presentazione dei suoi preferiti, dal più vecchio al più recente.',
    reelCreate: 'Crea il video',
    reelRedo: 'Crealo di nuovo',
    reelQueued: 'Il video attende il suo turno…',
    reelRunning: 'Il video è in preparazione, può richiedere qualche minuto…',
    reelFailed: 'Non è stato possibile creare il video.',
    reelStale: 'I suoi preferiti sono cambiati: questo video non è aggiornato. Lo crei di nuovo.',
    reelDownload: 'Scarica il video (MP4)',
    reelPlayer: 'Anteprima del video',
    reelAsked: 'Il video è stato avviato.',
    reelReady: (count: number) => `Video pronto, ${t.number(count)} foto.`,
    shareLinkUrl: 'Indirizzo del link',
    shareLinkCopy: 'Copia il link',
    shareLinkCopied: 'Link copiato.',
    // Navigation pass, batch C: a copy that failed, and the link that is never shown again.
    shareLinkCopyFailed:
      'Copia non riuscita. L’indirizzo è selezionato: lo copi con Ctrl+C (o con una pressione lunga su un telefono).',
    shareLinkLeaveWarning:
      'Questo indirizzo non verrà più mostrato e non l’ha copiato. Uscire comunque dalla pagina?',
    shareLinkRevoke: 'Disattiva il link',
    shareLinkRevokeTitle: 'Disattivare questo link?',
    shareLinkRevokeHint:
      'Nessuno potrà più aprire l’album con questo link, nemmeno con la password. Potrà crearne uno nuovo.',
    shareLinkRevoked: 'Il link è stato disattivato.',

    /* ---- The host's own photograph of their venue (ADR 0010, decision 8). ---- */
    venuePhoto: 'Foto del suo locale',
    venuePhotoHint:
      'Sostituisce la foto dell’atmosfera dietro lo schermo dei suoi ospiti e quello della sala. Viene ridimensionata e privata dei metadati, posizione GPS compresa, poi velata perché il testo resti leggibile.',
    venuePhotoPreviewAlt: 'Anteprima della foto del suo locale',
    venuePhotoDefault:
      'Nessuna foto del suo locale: l’ambientazione mostra la sua foto predefinita.',
    venuePhotoChoose: 'Scegli una foto',
    venuePhotoReplace: 'Sostituisci la foto',
    venuePhotoRemove: 'Torna alla foto predefinita',
    venuePhotoBusy: 'Invio della foto…',
    venuePhotoSaved: 'La foto del suo locale è salvata.',
    venuePhotoRemoved: 'La foto predefinita è stata ripristinata.',
    welcomeMessage: 'Messaggio di benvenuto',
    welcomeMessageHint:
      'Poche parole mostrate ai suoi invitati quando si uniscono alla festa. Scriva nella lingua dei suoi invitati: questo testo non viene tradotto. Chiunque abbia il codice QR può leggerlo, quindi non ci metta nulla di privato.',
    welcomeMessagePlaceholder: 'Benvenuti! Fate delle foto, le vedremo sullo schermo in sala.',
    welcomeMessageClear: 'Cancella il messaggio',
    welcomeMessageCount: (count, max) => `${count} / ${max}`,
    logo: 'Logo dell’evento',
    logoHint:
      'Meglio un PNG con sfondo trasparente (PNG, JPEG o WebP). Compare sulla pagina dei suoi invitati, sullo schermo in sala, sull’invito e al centro del codice QR stampato, mai sulle foto.',
    logoPreviewAlt: 'Anteprima del logo dell’evento',
    logoNone: 'Ancora nessun logo.',
    logoChoose: 'Scegli un logo',
    logoReplace: 'Sostituisci il logo',
    logoRemove: 'Rimuovi il logo',
    logoBusy: 'Invio del logo…',
    logoSaved: 'Il logo è salvato.',
    logoRemoved: 'Il logo è stato rimosso.',
    customAmbianceCreate: 'Crea la mia atmosfera (Su misura)',
    customAmbianceEdit: 'Modifica la mia atmosfera',
    customAmbianceTitle: 'La sua atmosfera su misura',
    customAmbianceCrumb: 'Su misura',
    customAmbianceIntro:
      'Scelga uno sfondo chiaro o scuro, la sua tinta, il colore d’accento e un carattere. Le anteprime mostrano gli schermi reali con le sue scelte e nulla viene salvato finché non preme «Salva».',
    customGround: 'Sfondo',
    customGroundNames: { light: 'Chiaro', dark: 'Scuro' },
    customGroundHue: 'Tinta dello sfondo',
    customGroundHueHint:
      'Da 0° a 359°: si sceglie solo la tinta, la luminosità è fissa perché tutto resti leggibile.',
    customAccentHue: 'Colore d’accento',
    customAccentHueHint:
      'Ogni tinta è permessa, comprese quelle vicine al verde, al giallo o al rosso dell’applicazione: il testo del pulsante resta leggibile su ciascuna, e un avviso porta sempre un’icona e una parola.',
    customFaces: 'Carattere',
    customFacesHint:
      'I font e gli angoli dei pulsanti di una delle atmosfere, ciascuna mostrata nel proprio font.',
    customPreview: 'Anteprima',
    customPreviewHint:
      'Un’illustrazione di ciò che vedranno i suoi ospiti e la sala, con foto di esempio.',
    customPreviewPhone: 'Schermo dei suoi ospiti',
    customPreviewWall: 'Schermo della sala',
    customPreviewCaption: 'Che bella serata!',
    customPreviewAuthor: 'Lea',
    customKept: 'La sua scelta resta com’era: la modifichi e salvi di nuovo.',
    customSaved: 'La sua atmosfera è salvata.',
    customLeaveWarning: 'La sua atmosfera non è salvata. Lasciare la pagina?',
  },

  /** The guestbook, host side (spec 01). What guests write is never translated. */
  guestbookHost: {
    title: 'Libro degli ospiti',
    anonymous: 'Invitato senza nome',
    statusPending: 'In attesa',
    statusPublished: 'Sullo schermo',
    statusRejected: 'Non accettato',
    statusHidden: 'Tolto dallo schermo',
    statusRemoved: 'Rimosso',
    removeFromBook: 'Rimuovi dal libro degli ospiti',
    removeFromBookOf: (author: string) =>
      `Rimuovi dal libro degli ospiti il messaggio di ${author}`,
    copyId: 'Copia l’identificativo',
    idCopied: 'Identificativo copiato.',
    copyFailed: (id: string) => `Copia impossibile. Identificativo: ${id}`,
  },

  /**
   * The voice messages in the host's console and settings (spec 25): the card, the secret, the
   * action that keeps what waits, and the settings section. What a guest says is never here.
   * The interface says "gardé secret" / "kept secret", never the code's word for it. Never "IA",
   * "intelligent" or "transcription" in a sentence of this table.
   */
  guestbookVoiceHost: {
    cardLabel: (author: string, duration: string) => `Messaggio vocale di ${author}, ${duration}`,
    duration: (duration: string) => `Durata: ${duration}`,
    voiceBadge: 'Messaggio vocale',
    processing: 'In elaborazione',
    processingCount: (count: number) =>
      t.count(count, {
        one: '1 messaggio vocale in elaborazione',
        other: `${t.number(count)} messaggi vocali in elaborazione`,
      }),
    sealedCard: 'Tenuto segreto fino alla fine della serata',
    sealedCardReveal: 'Tenuto segreto fino alla rivelazione della serata',
    sealedUntil: (time: string) => `Tenuto segreto fino alle ${time}`,
    sealedUntilOrReveal: (time: string) =>
      `Tenuto segreto fino alle ${time}, o fino alla rivelazione della serata se arriva prima`,
    notListened: 'Non ha ascoltato questo messaggio',
    cannotHide: 'Un messaggio vocale non si nasconde: non è mai sullo schermo.',
    keepPending: (count: number) =>
      t.count(count, {
        one: 'Tenere il messaggio vocale in attesa',
        other: `Tenere i ${t.number(count)} messaggi vocali in attesa`,
      }),
    keepConfirm: 'Non ha ascoltato tutti questi messaggi vocali. Tenerli nell’album?',
    keepConfirmLabel: 'Tienili',
    kept: (count: number) =>
      t.count(count, {
        one: '1 messaggio vocale tenuto.',
        other: `${t.number(count)} messaggi vocali tenuti.`,
      }),
    settingsEnabled: 'Messaggi vocali',
    settingsEnabledHint:
      'Attivare i messaggi vocali durante la serata fa rileggere l’informativa a ogni ospite prima del suo prossimo invio: meglio attivarli prima.',
    settingsSealed: 'Tenere segreti i messaggi vocali fino alla fine della serata',
    settingsSealedReveal: 'Tenere segreti i messaggi vocali fino alla rivelazione',
    settingsSealedHint:
      'Non potrà ascoltarli prima. Può comunque decidere di tenerli o rifiutarli.',
    settingsSealedRevealHint:
      'In una serata da sviluppare dopo, si aprono quando rivela la serata, o alla sua fine. Non potrà ascoltarli prima.',
    settingsSealedRevealMore: 'Può comunque decidere di tenerli o rifiutarli.',
    openNow: 'Apri ora',
    openConfirmTitle: 'Aprire i messaggi vocali?',
    openConfirmBody: 'Potrà ascoltarli subito. Questa azione è definitiva.',
    opened: 'I messaggi vocali sono aperti.',
    insecure: 'Questo indirizzo non è sicuro: i suoi ospiti non potranno registrare',
  },

  /* ---- Added by spec 31: signing up for an account by oneself. ---- */
  signup: {
    title: 'Creare un account',
    intro: 'Un indirizzo, il suo nome, e un link di conferma la aspetta nella posta.',
    clientName: 'Il suo nome o quello della sua associazione',
    clientNameHint:
      'Per esempio «Léa e Hugo» o «Associazione Piedi Agili». Al massimo 80 caratteri.',
    clientNameMissing: 'Indichi il suo nome o quello della sua associazione.',
    note: 'Per quale occasione?',
    noteHint:
      'Due parole sul suo evento. Al massimo 300 caratteri. Non indichi nulla di sensibile (salute, religione…): questo testo serve solo ad aprire il suo account.',
    eventDate: 'Data dell’evento',
    eventDateOutOfRange: 'Indichi una data tra ieri e tra due anni.',
    submit: 'Creare il mio account',
    notice:
      'Il suo indirizzo serve solo a scriverle per questo account. La richiesta viene cancellata al più tardi 60 giorni dopo l’invio.',
    unavailable: 'La registrazione non è aperta su questo server.',
    haveAccount: 'Ha già un account?',
    loginPrompt: 'Non ha ancora un account?',
    loginLink: 'Creare un account',
    sentTitle: 'Controlli la posta',
    sent: 'Un link per confermare il suo indirizzo la aspetta (valido 24 ore). Non è arrivato niente? Controlli la posta indesiderata.',
    busyTitle: 'Molte richieste oggi',
    busy: 'Molte richieste oggi, torni domani.',
    confirmTitle: 'Confermare il suo indirizzo',
    confirmIntro: (email: string) =>
      `Si registra con ${email}. Prema il pulsante per confermare questo indirizzo.`,
    confirmSubmit: 'Confermare il mio indirizzo',
    confirmPasswordIntro: (email: string) =>
      `Si registra con ${email}. Scelga il suo nome e una password: all’invio, il suo indirizzo è confermato e il suo account si apre subito.`,
    confirmPasswordSubmit: 'Confermare e aprire il mio account',
    confirmByMail: 'Preferisco ricevere un link via e-mail',
    heldBeforeConfirm:
      'Per ora convalido gli account a mano: dopo la sua conferma, le scrivo non appena il suo spazio sarà aperto.',
    welcomeToast: 'Il suo account è aperto. Buon lavoro!',
    signInTitle: 'Il suo account è aperto',
    signInDone: 'Il suo account è aperto: acceda con la password appena scelta.',
    reviewTitle: 'Indirizzo confermato',
    reviewDone:
      'Grazie, il suo indirizzo è confermato. Convalido ogni account a mano, di solito entro la giornata. Riceverà un’e-mail con il link per scegliere la password.',
    mailTitle: 'Il suo spazio è aperto',
    mailDone:
      'Il suo spazio è aperto: un’e-mail con il link per accedere sta arrivando nella sua casella. Niente? Controlli lo spam.',
    pendingTitle: 'Indirizzo confermato',
    pendingDone:
      'Il suo indirizzo è confermato. Apro il suo account appena possibile; riceverà allora un’e-mail con il link per scegliere la password. Se ne aveva inserita una, non è stata conservata.',
    spentTitle: 'Questo link è già stato usato',
    spent:
      'Questo link è già stato usato. Se il suo account è aperto, acceda; altrimenti riceverà un’e-mail non appena sarà pronto.',
    invalidTitle: 'Questo link non è valido',
    invalid:
      'Forse è incompleto: lo apra di nuovo dall’e-mail. Altrimenti, ricominci la registrazione per riceverne uno nuovo.',
    expiredTitle: 'Questo link è scaduto',
    expired: 'Un link di conferma vale 24 ore. Ricominci la registrazione per riceverne uno nuovo.',
    restart: 'Ricominciare la registrazione',
  },
  auth: {
    title: 'Accesso',
    email: 'Indirizzo e-mail',
    password: 'Password',
    submit: 'Accedi',
    // The sign-in form refuses an empty box itself, before asking the server.
    credentialsMissing: 'Inserisca il suo indirizzo e-mail e la sua password.',
    logout: 'Esci',
    changePassword: 'Cambia password',
    currentPassword: 'Password attuale',
    newPassword: 'Nuova password',
    newPasswordHint: (min: number) =>
      `Almeno ${min} caratteri. Una frase è più sicura di una parola.`,
    confirmPassword: 'Conferma la nuova password',
    changePasswordIntro: 'Scelga una password che non usa altrove.',
    passwordSaved: 'Password salvata.',
    passwordIncorrect: 'La password non è corretta.',
    deleteAccount: 'Elimina il mio account',
    deleteAccountIntro:
      'Eliminando l’account si cancellano il suo indirizzo, la sua password e i suoi accessi. Gli eventi che le appartengono ancora vanno prima eliminati o affidati a qualcun altro. Per qualche giorno al massimo restano le sessioni già aperte, e il registro di controllo conserva righe anonime: un identificativo che non rimanda più a nessuno, senza il suo nome né il suo indirizzo. L’operazione non si può annullare.',
    deleteAccountConfirm: 'Inserisca la sua password per confermare.',
    deleteAccountSubmit: 'Elimina definitivamente il mio account',
    deleteAccountDone: 'Il suo account è stato eliminato.',
    deleteAccountCode: 'Codice della sua app di autenticazione',
    deleteAccountCodeHint: 'Solo se ha attivato un secondo fattore; altrimenti lasci vuoto.',
    deleteAccountHoldsEvents:
      'Possiede ancora almeno un evento. Lo elimini o lo affidi a qualcun altro, poi riprovi. Serve aiuto? Contatti l’operatore del sito.',
    deleteAccountHoldsMedia:
      'Ha caricato foto o video in un evento, quindi il suo account non può essere eliminato in autonomia. Contatti l’operatore del sito.',
    deleteAccountHoldsReviews:
      'Ha moderato delle foto, quindi il suo account non può essere eliminato in autonomia. Contatti l’operatore del sito.',
    deleteAccountLastOwner:
      'È l’unico proprietario del suo spazio, che ha ancora membri o eventi. Aggiunga un altro proprietario oppure contatti l’operatore del sito.',

    /* ---- Added by G2-13: the second factor. ---- */
    secondFactorTitle: 'Verifica in due passaggi',
    secondFactorIntro: 'Inserisca il codice di sei cifre mostrato dalla sua app di autenticazione.',
    secondFactorCode: 'Codice di sei cifre',
    secondFactorSubmit: 'Verifica',
    secondFactorRecoveryToggle: 'Usa un codice di recupero',
    secondFactorAppToggle: 'Usa il codice dell’app',
    secondFactorRecoveryIntro:
      'Inserisca uno dei codici di recupero ricevuti all’attivazione. Ognuno vale una sola volta.',
    recoveryCode: 'Codice di recupero',
    secondFactorRestart: 'Ricomincia con la password',
    securityTitle: 'Sicurezza dell’account',
    /** The account menu's entry and the page's title: the page also holds the e-mail switches (spec 32). */
    securityMenu: 'Sicurezza ed e-mail',
    mailPreferences: {
      title: 'E-mail',
      legend: 'Avvisarmi via e-mail di',
      intro:
        'Le e-mail che questo server le scrive sui suoi eventi. Contengono solo cifre e le sue parole, mai il nome, la dieta o il messaggio di un ospite.',
      rsvpLabel: 'Risposte degli ospiti',
      rsvpHint:
        'Il promemoria prima della scadenza, il riepilogo quando le risposte sono chiuse e l’avviso «completo» quando tutti i posti sono occupati. Il riepilogo giornaliero si spunta evento per evento, nella pagina delle risposte.',
      eventLabel: 'Vita dei suoi eventi',
      eventHint:
        'Un archivio, un libro fotografico o un film pronto, la fine di un evento con le sue cifre, il muro che sta per chiudersi entro un giorno, un invito accettato.',
      always:
        'Qualunque cosa spunti qui, riceve sempre le e-mail di sicurezza del suo account (password, verifica in due passaggi, account disattivato o eliminato) e l’avviso prima della cancellazione delle risposte.',
      saving: 'Salvataggio…',
      failed: 'Non è stato possibile salvare la scelta. Riprovi tra un momento.',
      loadFailed: 'Non è stato possibile leggere le sue scelte e-mail.',
      retry: 'Riprova',
    },
    securityNothingToSet: 'Per il suo account non c’è nulla da impostare in questa pagina.',
    securityUnavailable:
      'Questo server non ha una chiave di cifratura per la verifica in due passaggi. Chieda al suo amministratore di configurarla.',
    setupIntro:
      'Un’app di autenticazione (Aegis, 1Password, Google Authenticator…) genera un codice di sei cifre che si aggiunge alla sua password.',
    setupStart: 'Attiva la verifica',
    setupScan:
      'Inquadri questo codice QR con la sua app. Senza fotocamera, digiti la chiave a mano.',
    setupQrLabel: 'Codice QR di configurazione',
    setupKeyLabel: 'Chiave di configurazione',
    setupConfirm: 'Conferma',
    recoveryCodesTitle: 'Codici di recupero',
    recoveryCodesIntro:
      'Se perde il telefono, ciascuno di questi dieci codici le apre la porta una volta. Li annoti adesso: non verranno mostrati di nuovo.',
    recoveryCodesCopy: 'Copia i codici',
    recoveryCodesCopied: 'Codici copiati.',
    recoveryCodesCopyFailed: 'Copia non possibile qui: selezioni i codici e li copi lei stesso.',
    recoveryCodesSaved: 'Li ho annotati',
    securityEnabled: 'La verifica in due passaggi è attiva su questo account.',
    securityManageIntro:
      'Per rinnovare i codici di recupero o disattivare la verifica, confermi prima la sua identità.',
    stepUpSubmit: 'Conferma la mia identità',
    stepUpDone: 'Identità confermata per cinque minuti.',
    recoveryCodesRegenerate: 'Genera nuovi codici di recupero',
    secondFactorDisable: 'Disattiva la verifica',
    secondFactorDisabled: 'Verifica in due passaggi disattivata.',

    /* ---- Added by G2-10: the invitation page, the reset by e-mail and the account menu. ---- */
    invitationTitle: 'Invito',
    invitationToCohost: (name: string) =>
      `È stato invitato(a) come co-organizzatore dell’evento «${name}».`,
    invitationToModerate: (name: string) => `Ha ricevuto un invito a moderare l’evento «${name}».`,
    invitationToOwn: (name: string) =>
      `Ha ricevuto un invito a creare e gestire gli eventi di «${name}».`,
    invitationToJoin: (name: string) => `Ha ricevuto un invito a unirsi al team di «${name}».`,
    invitationExpires: (when: string) => `Valido fino al ${when}.`,
    invitationChoose:
      'Scelga il suo nome e una password: l’account viene creato quando invia questo modulo.',
    invitationName: 'Il suo nome',
    invitationNameHint: 'Compare nell’elenco delle persone con accesso.',
    invitationConfirmPassword: 'Conferma la password',
    invitationSubmit: 'Crea il mio account e accetta',
    invitationAccepted: 'Invito accettato.',
    invitationHaveAccount: 'Ha già un account?',
    invitationSignedInAs: (email: string) => `Ha effettuato l’accesso come ${email}.`,
    invitationAcceptAs: 'Accetta con questo account',
    invitationUseAnother: 'Usa un altro account',
    /* ---- Added by G2-20: the terms of use an invitation's acceptance agrees to. ---- */
    invitationAcceptTerms: (version: string) =>
      `Accetto le condizioni d’uso (versione ${version}), incluse le clausole sul trattamento dei dati per conto del titolare.`,
    invitationReadTerms: 'Leggi le condizioni d’uso',
    deadLinkTitle: 'Questo link non è valido',
    forgotLink: 'Password dimenticata?',
    forgotTitle: 'Password dimenticata',
    forgotIntro:
      'Inserisca l’indirizzo e-mail del suo account. Se un account lo usa, riceverà un link per scegliere una nuova password.',
    forgotSubmit: 'Invia il link',
    forgotSentTitle: 'Controlli la posta',
    forgotSent:
      'Se un account usa questo indirizzo, è appena stato inviato un messaggio con un link. Il link vale un’ora e si usa una sola volta.',
    forgotUnavailable:
      'Questo server non può inviare e-mail, quindi qui la password non si può reimpostare in questo modo. Chieda a chi lo gestisce.',
    backToLogin: 'Torna all’accesso',
    resetTitle: 'Nuova password',
    resetIntro:
      'Scelga una password che non usa altrove. Verrà disconnesso da tutti i suoi dispositivi.',
    resetSubmit: 'Cambia la password',
    resetDoneTitle: 'Password cambiata',
    resetDone: 'Tutte le sue sessioni sono state chiuse. Acceda con la nuova password.',
    resetAskAgain: 'Richiedi un nuovo link',
    accountMenu: 'Account',
    accountSignedInAs: (email: string) => `Connesso come ${email}`,
    logoutEverywhere: 'Disconnetti ovunque',
    logoutEverywhereTitle: 'Disconnettersi ovunque?',
    logoutEverywhereHint:
      'La sua sessione verrà chiusa su tutti i dispositivi, questo compreso, e dovrà accedere di nuovo. Utile se ha perso un dispositivo o usato un computer condiviso.',

    /* ---- Navigation pass, batch D: accounts and sign-in. ---- */
    alreadySignedIn: 'Ha già effettuato l’accesso. Reindirizzamento…',
    forgotNoMail:
      'Ha dimenticato la password? Questo server non invia e-mail: chieda a chi lo gestisce di reimpostarla.',
    changePasswordForced:
      'La sua password è stata scelta per lei: la sostituisca prima di proseguire. Tornerà poi dove stava andando.',
    menuMustChange: 'Cambi prima la password: il resto del suo spazio resta chiuso fino ad allora.',
    securityBack: 'Indietro',
    secondFactorEnabled: 'Verifica in due passaggi attivata.',
    recoveryCodesLeaveTitle: 'Uscire senza aver annotato i codici?',
    recoveryCodesLeaveHint:
      'Questi codici vengono mostrati una sola volta: uscendo da questa pagina non potrà più leggerli. Per ottenerne di nuovi dovrà confermare di nuovo la sua identità.',
    recoveryCodesLeaveStay: 'Restare e annotare i codici',
    recoveryCodesLeaveGo: 'Uscire comunque',
    deadInvitationSignIn: 'Se l’ha già accettato, il suo account esiste: acceda.',
    deadInvitationSignedIn:
      'Ha già effettuato l’accesso: se l’ha accettato con questo account, i suoi eventi sono lì.',
  },

  mobileModeration: {
    title: 'Moderazione da telefono',
    // Navigation pass, batch C: the way to the other console.
    openConsole: 'Versione completa, per computer',
    intro: 'Trascini la foto verso destra per pubblicare, verso sinistra per rifiutare.',
    releaseToPublish: 'Rilasci per pubblicare',
    releaseToReject: 'Rilasci per rifiutare',
    nowDeciding: (photo: string) => `Foto da moderare. ${photo}`,
    undoLast: 'Annulla l’ultima decisione',
    undoUnavailable: 'Si può annullare solo una pubblicazione.',

    /* ---- Moderation traps pass (MOD-2). Keep additions inside this block. ---- */
    onScreenTitle: 'Ultime foto sullo schermo',
    onScreenHint: 'Tocchi «Rimuovi» sotto una foto per rimuoverla dallo schermo.',
    onScreenEmpty: 'Niente sullo schermo per ora.',
  },
  gallery: {
    title: 'Album condiviso',
    opening: 'Apertura dell’album…',
    unavailableTitle: 'Questo link non è più disponibile',
    unavailableHint:
      'Potrebbe essere scaduto o essere stato disattivato. Chieda un nuovo link alla persona che glielo ha inviato.',
    lockedTitle: 'Album protetto',
    lockedHint: 'Inserisca la password che ha ricevuto insieme al link.',
    passwordLabel: 'Password',
    unlock: 'Apri l’album',
    photoCount: (count: number) =>
      t.count(count, { one: `${t.number(count)} foto`, other: `${t.number(count)} foto` }),
    availableUntil: (date: string) => `Disponibile fino al ${date}`,
    privacyNote: 'Le foto si scaricano a piena risoluzione, senza i loro dati di posizione.',
    downloadAll: 'Scarica tutto (.zip)',
    downloadBusy: (seconds: number | null) =>
      seconds === null
        ? 'Ci sono già troppi download di questo album in corso. Riprovi tra poco.'
        : `Ci sono già troppi download di questo album in corso. ${t.count(seconds, {
            one: `Riprovi tra ${t.number(seconds)} secondo.`,
            other: `Riprovi tra ${t.number(seconds)} secondi.`,
          })}`,
    downloadNotReady: (seconds: number | null) =>
      seconds === null
        ? 'Il server è molto impegnato in questo momento. Riprovi tra poco.'
        : `Il server è molto impegnato in questo momento. ${t.count(seconds, {
            one: `Riprovi tra ${t.number(seconds)} secondo.`,
            other: `Riprovi tra ${t.number(seconds)} secondi.`,
          })}`,
    downloadFailed: 'Non è stato possibile avviare il download. Ricarichi la pagina e riprovi.',
    download: 'Scarica l’originale',
    downloadClip: 'Scarica il video',
    openPhoto: (position: number) => `Ingrandisci la foto ${t.number(position)}`,
    photoAlt: (position: number) => `Foto ${t.number(position)} dell’album`,
    clipBadge: 'Video',
    empty: 'In questo album non è ancora stata pubblicata nessuna foto.',
    loadMore: 'Mostra altre foto',
    previousPhoto: 'Foto precedente',
    nextPhoto: 'Foto successiva',
    viewerTitle: (position: number, total: number) =>
      `Foto ${t.number(position)} di ${t.number(total)}`,
  },
  about: {
    sourceCode: 'Codice sorgente (AGPL-3.0)',
    opensInNewTab: 'si apre in una nuova scheda',
    aboutLink: 'Informazioni',
    /* Navigation pass, batch A: a way back from the page. */
    back: 'Indietro',
    home: 'Home',

    title: 'Informazioni su EventSlide',
    intro:
      'EventSlide è software libero: può leggerne, modificarne e ridistribuirne il codice sorgente secondo i termini della sua licenza.',
    versionLabel: 'Versione',
    licenseLabel: 'Licenza',
    sourceLabel: 'Codice sorgente',
    sourceNote: 'Questo link porta al codice sorgente della versione indicata sopra.',
    noticesLabel: 'Licenze di terze parti',
    noticesLink: 'Avvisi delle librerie incluse',
    noticesNote: 'I testi delle licenze delle librerie libere contenute in questa applicazione.',

    supportLink: 'Sostieni il progetto',
    supportTitle: 'Il progetto vive di donazioni',
    supportIntro: 'EventSlide è software libero, gratuito e senza pubblicità.',
    supportNoCounterpart: 'Una donazione non sblocca nulla: lo stesso servizio per tutti.',
    budgetLink: 'Consulta il bilancio pubblico',
    supportDismiss: 'Nascondi questo messaggio',

    termsLink: 'Condizioni d’uso',
    privacyLink: 'Informativa sulla privacy',
    legalNoticeLink: 'Note legali',
    helpLink: 'Aiuto',
    reportLink: 'Segnala un contenuto',
    operatorTitle: 'Chi gestisce questa istanza',
    operatorNameLabel: 'Operatore',
    operatorContactLabel: 'Contatto',
    operatorHostedBy: 'Ospitato da',
  },
  clientSpace: {
    bannerLabel: 'Limiti del suo account',
    warningTitle: 'Si sta avvicinando a un limite del suo account',
    reachedTitle: 'È stato raggiunto un limite del suo account',
    eventsMeter: (used: number, max: number) => `Eventi: ${used} su ${max}`,
    eventsPerPeriodMeter: (used: number, max: number) =>
      `Eventi creati nel periodo: ${used} su ${max}`,
    storageMeter: (used: string, max: string) => `Spazio: ${used} su ${max}`,
    liveNotAllowed: 'L’apertura di nuovi eventi è sospesa sul suo account.',
    contactHint: 'Per togliere un limite, contatti il suo operatore.',
    contactAction: 'Contatta l’operatore',
    suspendedTitle: 'Il suo account è sospeso',
    suspendedBody:
      'Finché la sospensione dura, non può creare, aprire né modificare un evento, le foto non sono più consultabili e il pubblico non vede più i suoi schermi. Se viene annunciata una fine del servizio, la pagina di ogni evento permette di scaricare il suo album.',
    spaceLink: 'Area cliente',
    spaceTitle: 'Area cliente',
    limitsTitle: 'Limiti e utilizzo',
    noLimits: 'Il suo operatore non ha fissato alcun limite sul suo account.',
    // Navigation pass, batch C: an account that belongs to no client.
    noClient: 'Il suo account non appartiene ad alcun cliente.',
    noClientHint:
      'Qui non ci sono quindi né limiti né utilizzo da consultare. I suoi eventi sono nella pagina «I suoi eventi».',
    roleOwner: 'Proprietario',
    roleMember: 'Membro',
    pendingTitle: 'In attesa della sua approvazione',
    pendingHint:
      'Il suo operatore ha invitato queste persone nel suo account. Vi entrano solo con l’approvazione di un proprietario.',
    pendingEmpty: 'Nulla attende la sua approvazione.',
    pendingValidUntil: (date: string) => `Valido fino al ${date}`,
    approve: 'Approva',
    approved: 'Invito approvato.',
    auditTitle: 'Registro delle azioni',
    auditHint:
      'Tutto ciò che il suo operatore, il sistema o il suo team ha fatto sul suo account, dal più recente al più vecchio.',
    auditEmpty: 'Nessuna azione registrata per ora.',
    auditMore: 'Mostra le azioni più vecchie',
    actorOperator: 'Operatore',
    actorMember: 'Il suo team',
    actorSystem: 'Sistema',
    actorIntegration: 'Integrazione',
    actionCeilingsChanged: 'I suoi limiti sono stati modificati.',
    actionPeriodReset: 'Il suo periodo è stato rinnovato.',
    actionInvitationIssued: 'È stato emesso un invito.',
    actionInvitationIssuedPending: 'È stato emesso un invito; attende la sua approvazione.',
    actionInvitationApproved: 'Un invito è stato approvato.',
    actionResetRequested: 'È stato richiesto il ripristino della password di un membro.',
    actionResetApproved: 'Un ripristino della password è stato approvato.',
    actionResetMailed: 'Un link di ripristino è stato inviato al membro.',
    actionResetShown: 'Un link di ripristino è stato consegnato all’operatore.',
    actionTermsAccepted: 'Una persona ha accettato le condizioni d’uso.',
    actions: {
      'client.created': 'Il suo spazio è stato aperto.',
      'client.renamed': 'Il suo spazio è stato rinominato.',
      'client.suspended': 'Il suo spazio è stato sospeso.',
      'client.resumed': 'La sospensione del suo spazio è stata revocata.',
      'client.offboarded': 'È stata avviata la fine del rapporto: gli album saranno cancellati.',
      'client.finalized': 'Lo spazio è stato eliminato alla fine del rapporto.',
      'client.erased': 'Lo spazio è stato eliminato dall’operatore.',
      'account.disabled': 'L’account di un membro è stato disattivato.',
      'account.enabled': 'L’account di un membro è stato riattivato.',
      'account.deleted': 'L’account di un membro è stato eliminato.',
      'event.memberRoleChanged': 'È stato cambiato il ruolo di un membro di un evento.',
      'event.memberRemoved': 'Un membro ha lasciato un evento o ne è stato rimosso.',
      'event.revealed': 'Le foto di una serata sono state rivelate.',
      'event.voiceOpened': 'È stato aperto l’ascolto dei messaggi vocali di un evento.',
      'event.voicesKept': 'Sono stati conservati dei messaggi vocali in attesa.',
      'event.shareLinkRevoked': 'È stato ritirato il link dell’album di un evento.',
      'event.albumMailed': 'È stato richiesto l’invio del link dell’album agli invitati.',
      'event.guestInviteSaved': 'L’invito di un evento è stato salvato.',
      'event.guestInviteEnabled': 'È stato attivato il link di invito di un evento.',
      'event.guestInviteDisabled': 'È stato disattivato il link di invito di un evento.',
      'event.guestInviteRotated': 'È stato sostituito il link di invito di un evento.',
      'event.guestMailsSwitched': 'È stata cambiata l’impostazione delle e-mail agli invitati.',
      'event.guestInviteCancelled': 'Una festa è stata annullata.',
      'event.guestInviteRestored': 'Una festa annullata è stata ripristinata.',
      'event.menuSaved': 'Il menù di un evento è stato salvato.',
      'event.dateSaved': 'La data di un evento è stata salvata.',
      'event.rsvpFormSaved': 'Sono state salvate le impostazioni delle risposte di un evento.',
      'event.rsvpsClosed': 'Le risposte a un invito sono state chiuse.',
      'event.rsvpsReopened': 'Le risposte a un invito sono state riaperte.',
      'event.rsvpHostAdded': 'Una risposta è stata inserita a mano.',
      'event.rsvpHostEdited': 'Una risposta è stata modificata a mano.',
      'event.rsvpHostDeleted': 'Una risposta è stata eliminata.',
      'event.rsvpsExported': 'L’elenco delle risposte è stato scaricato.',
      'event.householdsImported': 'È stato importato un elenco di nuclei familiari.',
      'event.householdDeleted': 'Un nucleo familiare è stato eliminato.',
      'event.householdTokenRotated': 'È stato sostituito il link di un nucleo familiare.',
    },
    actionOther: 'È stata registrata un’azione.',
    liveWindowEnd: (date: string) => `L’evento termina il ${date}.`,
  },

  /* ---- Spec 32, A8: the operator’s page of announcements to the hosts (`/admin/site/announcements`). ---- */
  siteAnnouncements: {
    nav: 'Annunci',
    title: 'Annunci agli ospitanti',
    hint: 'Un cambio di condizioni, di subfornitore, la fine del servizio: lo scriva qui e parte verso ogni proprietario di uno spazio, una volta per indirizzo. Scrive nella lingua che sceglie: nulla viene tradotto.',
    subject: 'Oggetto',
    subjectHint: 'Una riga, al massimo 150 caratteri.',
    text: 'Messaggio',
    textHint: 'Al massimo 5000 caratteri. Gli a capo vengono mantenuti.',
    link: 'Link (facoltativo)',
    linkHint: 'Un indirizzo https://, l’unico link del messaggio.',
    preview: 'Anteprima',
    previewEmpty: 'Scriva un oggetto e un messaggio per vedere la e-mail.',
    audience: (n: number) =>
      t.count(n, {
        one: `Questo annuncio partirà verso ${t.number(n)} account (proprietari attivi di almeno uno spazio).`,
        other: `Questo annuncio partirà verso ${t.number(n)} account (proprietari attivi di almeno uno spazio).`,
      }),
    send: 'Invia l’annuncio',
    confirmTitle: 'Inviare questo annuncio?',
    confirmBody: (n: number) =>
      t.count(n, {
        one: `Parte verso ${t.number(n)} account, a gruppi e nel limite di e-mail del giorno, e non può essere richiamato.`,
        other: `Parte verso ${t.number(n)} account, a gruppi e nel limite di e-mail del giorno, e non può essere richiamato.`,
      }),
    sent: (n: number) =>
      t.count(n, {
        one: `Annuncio salvato: parte verso ${t.number(n)} account.`,
        other: `Annuncio salvato: parte verso ${t.number(n)} account.`,
      }),
    past: 'Annunci inviati',
    pastCaption: 'Annunci agli ospitanti e loro avanzamento',
    refresh: 'Aggiorna',
    loading: 'Caricamento degli annunci',
    none: 'Nessun annuncio per ora.',
    colSubject: 'Oggetto',
    colWritten: 'Scritto il',
    colProgress: 'Avanzamento',
    going: (sent: number, owed: number) =>
      t.count(owed, {
        one: `In corso: ${t.number(sent)} su ${t.number(owed)} inviato`,
        other: `In corso: ${t.number(sent)} su ${t.number(owed)} inviati`,
      }),
    done: (n: number, date: string) =>
      t.count(n, {
        one: `Terminato il ${date}: ${t.number(n)} inviato`,
        other: `Terminato il ${date}: ${t.number(n)} inviati`,
      }),
  },

  /**
   * The "Create your wall" line at the foot of the shared album, the invitation and the feed of the evening's photos:
   * a guest who liked the evening may open a wall of their own. Never on the wall, the upload page or the join screen.
   */
  signupInvite: {
    /** The shared album and the feed: a wall like this one exists. */
    line: 'Un muro fotografico come questo per la sua festa?',
    /** The invitation: no wall exists yet. */
    lineInvitation: 'Una festa in vista? Crei il suo muro fotografico.',
    action: 'Crei il mio',
  },

  siteSignups: {
    nav: 'Iscrizioni',
    navPending: (count: number) => `Iscrizioni (${count})`,
    title: 'Iscrizioni',
    hintOpen:
      'Gli account si aprono da soli appena la persona conferma il proprio indirizzo. Questi sono quelli degli ultimi 30 giorni.',
    hintReview:
      'Ogni persona ha confermato il proprio indirizzo. Nulla si apre prima della sua approvazione, e una richiesta senza risposta sparisce dopo 30 giorni.',
    tabsLabel: 'Richieste di iscrizione',
    tabOpened: 'Account aperti',
    tabPending: 'Da approvare',
    tabProcessed: 'Gestite',
    openedHeading: 'Account aperti negli ultimi 30 giorni',
    heldHeading: 'Richieste trattenute',
    heldHint:
      'Lo spazio su disco non bastava per aprire questi account da soli: spetta a lei approvarli o rifiutarli.',
    processedHint: 'Richieste rifiutate, conservate per 30 giorni.',
    emptyOpened: 'Nessun account aperto negli ultimi 30 giorni.',
    emptyPending: 'Nessuna richiesta da approvare.',
    emptyProcessed: 'Nessuna richiesta rifiutata.',
    /** The operator's card: where the requests come from (anonymous counters). */
    originsTitle: 'Da dove arrivano le richieste',
    originsHint:
      'Contatori anonimi, senza indirizzo né evento, conservati oltre i 60 giorni delle richieste.',
    originColumn: 'Origine',
    requestsColumn: 'Richieste',
    openedAccountsColumn: 'Account aperti',
    last30Column: 'Ultimi 30 giorni',
    allTimeColumn: 'Dall’inizio',
    originGallery: 'Album condiviso',
    originInvitation: 'Invito',
    originFeed: 'Foto della serata',
    originDirect: 'Accesso diretto',
    originsError: 'Impossibile leggere i contatori.',
    originsRetry: 'Riprova',
    /** The operator's list: the pages of the showcase site the requests start from. */
    pagesTitle: 'Pagine del sito da cui arrivano le richieste',
    pagesHint:
      'Le venti pagine più attive del sito, ordinate per richieste degli ultimi 30 giorni. Contatori anonimi, senza indirizzo né evento.',
    pageColumn: 'Pagina del sito',
    pagesEmpty: 'Nessuna richiesta è ancora arrivata da una pagina del sito.',
    pagesError: 'Impossibile leggere le pagine.',
    pagesRetry: 'Riprova',
    tableLabel: 'Richieste di iscrizione',
    emailColumn: 'Indirizzo',
    spaceColumn: 'Spazio',
    occasionColumn: 'Occasione',
    eventDateColumn: 'Data dell’evento',
    languageColumn: 'Lingua',
    confirmedColumn: 'Confermata il',
    openedColumn: 'Aperto il',
    decidedColumn: 'Rifiutata il',
    actionsColumn: 'Azioni',
    none: '—',
    existingAccount: 'Account esistente',
    clientLink: 'Scheda del cliente',
    approve: 'Approva',
    refuse: 'Rifiuta',
    approveTitle: (name: string) => `Approvare l’iscrizione di «${name}»`,
    approveIntro:
      'Il cliente si apre con i limiti qui sotto, precompilati con quelli dell’istanza, e l’invito parte verso l’indirizzo della persona.',
    existingAccountNotice: 'Account esistente: la persona dovrà accedere per accettare',
    approveConfirm: 'Approva e invia l’invito',
    approvedDone: (name: string) => `Account «${name}» aperto, invito inviato.`,
    refuseTitle: (name: string) => `Rifiutare l’iscrizione di «${name}»`,
    refuseBody: 'La richiesta viene rifiutata. Nessun motivo viene conservato.',
    notify: 'Avvisa la persona',
    notifyHint: 'Una mail neutra, senza motivo.',
    refuseConfirm: 'Rifiuta la richiesta',
    refusedDone: 'Richiesta rifiutata.',
    actions: {
      'signup.approved': 'Iscrizione approvata, account aperto.',
      'signup.opened': 'Iscrizione aperta automaticamente.',
      'signup.refused': 'Iscrizione rifiutata.',
      'signup.expired': 'Richiesta di iscrizione scaduta senza decisione.',
      'signup.dailyCeilingReached': 'Limite giornaliero di iscrizioni raggiunto.',
    },
  },

  siteStats: {
    nav: 'Statistiche',
    title: 'Statistiche',
    subnavLabel: 'Parti della pagina',
    firstMeasures: 'Prime misure, la curva si disegnerà tra qualche minuto.',
    chartSummary: (label: string, min: string, max: string, last: string) =>
      `${label}: minimo ${min}, massimo ${max}, ultimo valore ${last}`,
    sections: {
      server: 'Server',
      activity: 'Attività',
      languages: 'Lingue',
      evenings: 'Eventi',
      albums: 'Album',
      accounts: 'Clienti e account',
      journey: 'Percorso',
    },
    server: {
      title: 'Il server',
      intro:
        'Quello che la macchina vede di sé, in diretta. Nessun percorso, nessun indirizzo: solo dimensioni e durate.',
      health: { ok: 'Tutto bene', watch: 'Da tenere d’occhio', alert: 'Allarme' },
      refreshed: (seconds: number) => `Server letto ${seconds}\u00a0s fa · ogni 10\u00a0s`,
      pause: 'Pausa',
      resume: 'Riprendi',
      paused: 'In pausa: le cifre non si aggiornano più.',
      refreshFailed: 'L’aggiornamento è fallito: le cifre mostrate non sono aggiornate.',
      version: 'Versione',
      node: 'Node',
      started: 'App avviata',
      startedAgo: (since: string) => `${since} fa`,
      machineUp: 'Macchina accesa',
      machineUpSince: (since: string) => `da ${since}`,
      cores: 'Core',
      daysHours: (days: number, hours: number) => `${days}\u00a0g ${hours}\u00a0h`,
      hoursMinutes: (hours: number, minutes: number) => `${hours}\u00a0h ${minutes}\u00a0min`,
      minutes: (minutes: number) => `${minutes}\u00a0min`,
      unreadable: 'Illeggibile',
      disk: {
        title: 'Disco delle foto',
        free: 'liberi',
        used: (used: string, total: string) => `${used} usati su ${total}`,
        growth: (perDay: string) => `+${perDay}/giorno`,
        full: (days: number) => `pieno tra circa ${days}\u00a0giorni`,
        noTrend: 'La tendenza compare dopo 7 giorni di rilevazioni.',
        trendLabel: 'Spazio usato in 30 giorni',
      },
      memory: {
        title: 'Memoria dell’app',
        container: 'nel container',
        process: 'processo',
        of: (limit: string) => `su ${limit}`,
        noLimit: 'senza tetto',
        detail: (heap: string) => `heap JS ${heap}`,
        curveLabel: 'Memoria dell’app, ultime 24 ore',
      },
      cpu: {
        title: 'Processore',
        unit: (cores: number) => `carico su ${cores}\u00a0core`,
        averages: (five: string, fifteen: string) => `5\u00a0min ${five} · 15\u00a0min ${fifteen}`,
        curveLabel: 'Carico del processore, ultime 24 ore',
      },
      machine: {
        title: 'Memoria della macchina',
        free: (total: string) => `liberi su ${total}`,
        hint: 'l’app, il server web, il sistema e la cache del disco',
      },
      loop: {
        title: 'Reattività',
        hint: (max: string) => `ritardo del ciclo di Node (p99) · picco 24\u00a0h ${max}`,
        curveLabel: 'Ritardo del ciclo di Node, ultime 24 ore',
      },
      database: {
        title: 'Database SQLite',
        hint: (wal: string) => `giornale WAL ${wal}`,
        sameDisk: 'stesso disco delle foto',
        otherDisk: 'disco separato',
      },
      temp: {
        title: 'File temporanei',
        hint: (total: string) => `su ${total} (contati nella memoria del container)`,
        shared: 'Stesso disco',
        sharedHint: 'delle foto, nessuna cifra a parte',
      },
      errors: {
        title: 'Errori del server',
        hint: (last: string | null) =>
          last === null
            ? 'risposte 5xx in 24 h · nessuna'
            : `risposte 5xx in 24\u00a0h · ultima ${last}`,
      },
      response: {
        title: 'Tempo di risposta',
        hint: (p95: string) => `mediana · p95 ${p95} (invii esclusi)`,
      },
      reserve: {
        title: 'Riserva per le iscrizioni',
        allows: (required: string, free: string) => `${required} richiesti, ${free} liberi`,
        blocks: (required: string, free: string) =>
          `${required} richiesti, ${free} liberi: le iscrizioni sono trattenute`,
      },
      nowTitle: 'In questo momento',
      uploads: {
        title: 'Invii in corso',
        places: (max: number) => `/ ${max} posti`,
        hint: (clips: number, clipPlaces: number) => `clip: ${clips} / ${clipPlaces}`,
      },
      processing: {
        title: 'Foto in elaborazione',
        hint: (waiting: number) => `ridimensionamento e miniature · in attesa: ${waiting}`,
      },
      clips: {
        title: 'Clip in conversione',
        idle: 'coda vuota',
        hint: (queued: number, average: string | null, failed: number) =>
          `in attesa: ${queued}${average === null ? '' : ` · ${average} in media`} · errori 24\u00a0h: ${failed}`,
      },
      walls: {
        title: 'Muri aperti',
        hint: 'schermi collegati in diretta',
        byEvent: 'Muri aperti per evento',
        screensColumn: 'Schermi',
        noClient: 'Nessun cliente',
      },
      phones: { title: 'Telefoni collegati', hint: 'pagine degli ospiti aperte' },
      live: { title: 'Eventi in diretta', hint: 'aperti agli invii' },
      servicesTitle: 'Servizi',
      mails: {
        title: 'Mail oggi',
        cap: (cap: number) => `/ ${cap}`,
        hint: 'tetto giornaliero dell’istanza',
      },
      push: { title: 'Notifiche push', hint: 'telefoni iscritti' },
      telegram: {
        title: 'Telegram',
        hint: (late: number) => `gruppi collegati · invii in ritardo: ${late}`,
      },
      backups: {
        title: 'Backup',
        value: 'sorvegliati dall’host',
        hint: 'non leggibili dall’app: se ne occupa l’allarme Telegram dell’host',
      },
      memoryChart: {
        title: 'Memoria dell’app, 24 h',
        hint: 'Una misura ogni quarto d’ora, il tetto del container in alto.',
      },
      loadChart: {
        title: 'Carico del processore, 24 h',
        hint: 'Carico su 1 minuto; 4 = quattro core pieni.',
      },
      resetNote:
        'Le curve tengono 24 h in memoria, una misura al minuto: ripartono da zero quando l’app si riavvia.',
    },
    instance: {
      periodNamed: (label: string) => `Periodo: ${label}.`,
      barTip: (label: string, value: string, share: string | null) =>
        `${label}: ${value}${share === null ? '' : ` (${share})`}`,
      periodLegend: 'Periodo',
      period: { '7d': '7 giorni', '30d': '30 giorni', '90d': '90 giorni', all: 'Dall’inizio' },
      scope: 'Cifre di tutta l’istanza: i suoi eventi e le foto di prova sono esclusi.',
      range: (from: string, to: string) => `Dal ${from} al ${to}.`,
      rangeAll: (to: string) => `Dall’inizio, fino al ${to}.`,
      loadFailed: 'Non è stato possibile caricare le statistiche.',
      notCounted: 'Non ancora conteggiato',
      noData: 'Niente da mostrare in questo periodo.',
      changeUp: (percent: string) => `+${percent} rispetto al periodo precedente`,
      changeDown: (percent: string) => `-${percent} rispetto al periodo precedente`,
      changeSame: 'stabile rispetto al periodo precedente',
      changeNew: 'niente nel periodo precedente',
      activity: {
        title: 'Attività',
        intro: 'Quello che l’istanza ha ricevuto.',
        photos: 'Foto ricevute',
        clips: 'Clip',
        clipsHint: (hours: number, minutes: number) => `${hours} h ${minutes} min di video`,
        guests: 'Ospiti arrivati',
        guestsHint: (channel: string) => `${channel} tramite Telegram`,
        senders: 'Ospiti che inviano',
        sendersHint: (arrived: number, perSender: string | null) =>
          `${t.count(arrived, { one: `${t.number(arrived)} ospite arrivato`, other: `${t.number(arrived)} ospiti arrivati` })} nel periodo${perSender === null ? '' : ` · ${perSender} foto ciascuno`}`,
        reactions: 'Reazioni',
        reactionsHint: (perPhoto: string) => `${perPhoto} per foto`,
        events: 'Serate tenute',
        eventsHint: (minPhotos: number, median: string | null) =>
          median === null
            ? `almeno ${minPhotos} foto degli ospiti`
            : `almeno ${minPhotos} foto · mediana ${median}`,
        data: 'Dati ricevuti',
        dataHint: (photo: string | null, clip: string | null) =>
          [photo === null ? null : `${photo} per foto`, clip === null ? null : `${clip} per clip`]
            .filter((part) => part !== null)
            .join(' · '),
        highlighted: 'Foto messe in evidenza',
        highlightedHint: 'dagli organizzatori, sul maxischermo',
      },
      daily: {
        title: 'Quello che arriva, giorno per giorno',
        intro: 'Foto e clip ricevute ogni giorno. Passi sopra una barra per il dettaglio.',
        photos: 'Foto',
        clips: 'Clip',
        label: (days: number, photos: string, clips: string, busiest: string | null) =>
          `Foto e clip ricevute al giorno, su ${days} giorni: ${photos} foto e ${clips} clip${busiest === null ? '' : `. Giorno più carico: ${busiest}`}.`,
      },
      heat: {
        title: 'Quando arrivano le foto',
        intro: 'Media per ora e per giorno della settimana, nel fuso orario dell’istanza.',
        label: 'Foto e clip ricevute, per giorno della settimana e ora',
        summary: (weekday: string, hour: number, average: string, perWeek: string) =>
          `Picco: ${weekday}, ore ${hour}, ${average} all’ora in media; ${perWeek} a settimana in media.`,
        summaryNone: 'Nessun invio nel periodo.',
        less: 'meno',
        more: 'più',
        tip: (weekday: string, hour: number, average: string) =>
          `${weekday}, ore ${hour}: ${average} all’ora in media`,
      },
      load: {
        title: 'Carico degli invii',
        intro: 'Per sapere se i limiti di invio reggono.',
        peak: 'Picco di invii',
        peakUnit: '/min',
        peakNone: 'nessun invio',
        busy: 'Rifiuti «occupato»',
        busyHint: 'l’istanza era al massimo degli invii',
        tooLarge: 'Invii troppo grandi',
        tooLargeHint: 'rifiutati oltre la dimensione consentita',
        quota: 'Quote raggiunte',
        quotaHint: 'file rifiutati per mancanza di spazio',
      },
      origin: {
        title: 'Da dove vengono le foto',
        intro: 'Il canale da cui è arrivato ogni invio.',
        app: 'App (browser)',
        channel: 'Telegram',
        host: 'Organizzatore, dal suo spazio',
      },
      fate: {
        title: 'Che fine fanno le foto',
        published: 'Pubblicate',
        pending: 'In attesa',
        rejected: 'Rifiutate dall’organizzatore',
        hidden: 'Nascoste dall’organizzatore',
        takenDown: 'Rimosse dall’operatore',
        moderation: (manual: string, auto: string) =>
          `Moderazione delle serate create nel periodo: ${manual} approvano ogni foto, ${auto} pubblicano subito.`,
      },
      sizes: {
        title: 'Dimensione delle serate',
        intro: 'Serate che hanno ricevuto foto degli ospiti, per numero di foto ricevute.',
        byGuests: 'E per numero di ospiti',
        range: (from: string, to: string) => `da ${from} a ${to}`,
        atLeast: (from: string) => `${from} e più`,
        small: (share: string) => `${share} delle serate restano sotto i 10 GB.`,
      },
      languages: {
        title: 'Le lingue',
        intro:
          'Tre modi di contare: chi organizza, quello che si invia agli ospiti, quello che gli ospiti leggono.',
        hosts: {
          title: 'Organizzatori',
          hint: 'Lingua delle e-mail, per cliente creato nel periodo.',
        },
        invitations: {
          title: 'Inviti',
          hint: 'Lingua dell’invito, per evento che ne ha uno.',
        },
        guests: {
          title: 'Ospiti',
          hint: 'Lingua della pagina all’arrivo, per ospite arrivato.',
          notCounted:
            'Tratteggiato: non ancora conteggiato. Il contatore parte con questa versione; le prime cifre arrivano con le prossime serate.',
        },
        callout: (guestShare: string, language: string, hosts: number, total: number) =>
          `Da leggere insieme: il ${guestShare} degli ospiti legge ${language}, mentre ${hosts} clienti su ${total} lo scrivono.`,
      },
      evenings: {
        title: 'Quello che fanno gli ospiti',
        intro: 'Nel periodo, tutte le serate insieme.',
        reactions: 'Reazioni',
        missions: 'Missioni',
        withMissions: 'Serate con missioni',
        withoutMissions: 'Serate senza',
        missionsHint: (photos: number) =>
          t.count(photos, {
            one: `${t.number(photos)} foto di missione.`,
            other: `${t.number(photos)} foto di missione.`,
          }),
        guestbook: 'Libro degli ospiti',
        words: 'Messaggi scritti',
        voices: 'Messaggi vocali',
        guestbookHint: (events: number) =>
          t.count(events, {
            one: `${t.number(events)} serata ha ricevuto almeno un messaggio.`,
            other: `${t.number(events)} serate hanno ricevuto almeno un messaggio.`,
          }),
        invitations: 'Inviti aperti',
        invitationsHint: 'eventi creati con una pagina d’invito',
        replies: 'Risposte',
        repliesHint: (yes: string, no: string, households: number) =>
          `${yes} sì · ${no} no · ${t.count(households, { one: `${t.number(households)} nucleo`, other: `${t.number(households)} nuclei` })}`,
        announcements: 'Annunci sul maxischermo',
        announcementsHint: 'inviati dagli organizzatori',
        remote: 'Telecomando',
        remoteHint: 'serate guidate da un telefono',
      },
      albums: {
        title: 'Dopo la serata',
        intro: 'Che fine fanno gli album.',
        shared: 'Album condivisi',
        sharedHint: (opens: string) =>
          `link di condivisione attivo a fine periodo · ${opens} aperture`,
        archives: 'Archivi scaricati',
        archivesHint: 'download nel periodo',
        books: 'Libri fotografici',
        booksHint: (ready: string) => `richiesti · ${ready} pronti`,
        reels: 'Film ricordo',
        reelsHint: 'generati',
        purgeHeld: 'Eliminazioni trattenute',
        purgeHeldHint: 'eventi conservati dall’operatore, in questo momento',
      },
      accounts: {
        title: 'Clienti e account',
        intro: 'Chi usa l’istanza.',
        clients: 'Clienti',
        clientsHint: (created: string, suspended: string) =>
          `${created} creati nel periodo · ${suspended} sospesi`,
        accounts: 'Account',
        accountsHint: (seen: string) => `${seen} connessi nel periodo`,
        events: 'Eventi',
        eventsHint: (created: string, live: string) =>
          `${created} creati nel periodo · ${live} in diretta`,
        rating: 'Valutazioni degli organizzatori',
        ratingOutOf: '/ 5',
        ratingNone: 'nessuna valutazione',
        ratingHint: (count: number, fresh: string) =>
          `${t.count(count, { one: `${t.number(count)} valutazione`, other: `${t.number(count)} valutazioni` })} · ${fresh} da leggere`,
        secondFactor: 'Verifica in 2 passaggi',
        secondFactorHint: 'account che l’hanno attivata',
        storage: 'Spazio assegnato',
        storageHint: (used: string) => `promesso ai clienti · ${used} usati`,
        signups: 'Richieste di iscrizione',
        signupStatus: {
          approved: 'Approvate',
          pending: 'In attesa',
          refused: 'Rifiutate',
          expired: 'Scadute',
          unconfirmed: 'Mai confermate',
          approving: 'In approvazione',
        },
        signupLanguages: 'Per lingua della richiesta',
      },
    },
  },
  site: {
    /** The operator's activation card: where the signups stop (counts only, GET /api/site/activation). */
    activation: {
      title: 'Attivazione',
      intro:
        'Dove si fermano le persone che si iscrivono. Numeri calcolati dal database, senza strumenti di analisi né cookie.',
      periodLegend: 'Periodo',
      period7d: 'Ultimi 7 giorni',
      period30d: 'Ultimi 30 giorni',
      period90d: 'Ultimi 90 giorni',
      periodAll: 'Da sempre',
      accountsHeading: 'Account creati nel periodo',
      eventsHeading: 'Eventi creati nel periodo',
      stepColumn: 'Fase',
      countColumn: 'Numero',
      shareColumn: 'Quota della prima riga',
      accountsCreated: 'Account cliente creati',
      accountsWithEvent: 'Hanno creato un evento',
      eventsCreated: 'Eventi creati',
      eventsWithGuestPhoto: 'Hanno ricevuto una prima foto da un ospite',
      eventsFinished: (n: number) => `Hanno raggiunto ${n} foto di ospiti`,
      eventsShared: 'Di questi, album condiviso o esportato',
      note: 'Il suo account, i suoi eventi, le foto di prova e le foto rimosse non contano. Le due tabelle contano cose diverse: non vanno confrontate le loro righe tra loro.',
    },
    /** The operator's diagnostic: which optional capability works (states only, GET /api/site/diagnostic). */
    diagnostic: {
      title: 'Diagnostica',
      intro:
        'Cosa funziona su questa installazione e cosa manca. Nulla viene inviato all’esterno e nessun valore segreto viene mostrato.',
      stateOk: 'In ordine',
      stateMissing: 'Manca',
      stateOff: 'Disattivato',
      checks: {
        ffmpeg: {
          label: 'ffmpeg',
          problem:
            'Senza ffmpeg non ci sono video, messaggi vocali né filmato dei momenti migliori. Installi ffmpeg o imposti FFMPEG_PATH (INSTALL.md).',
        },
        voice: {
          label: 'Messaggi vocali',
          problem:
            'Gli ospiti non vedono il pulsante del microfono: serve ffmpeg (OPERATING.md, «Voice messages»).',
        },
        https: {
          label: 'HTTPS',
          problem:
            'Questa richiesta non è arrivata in https così come la vede l’applicazione: sessione e microfono possono non funzionare. Serva il sito in https e imposti TRUST_PROXY_HOPS (INSTALL.md).',
        },
        publicUrl: {
          label: 'Indirizzo pubblico',
          problem:
            'PUBLIC_URL non è un indirizzo https, quindi i link e i codici QR d’invito saranno errati. Imposti PUBLIC_URL (INSTALL.md).',
        },
        microphone: {
          label: 'Microfono nelle pagine degli ospiti',
          problem:
            'Il browser rifiuterà il microfono: l’applicazione non concede microphone=(self) in Permissions-Policy nelle pagine degli ospiti (OPERATING.md, «Diagnostic»).',
        },
        push: {
          label: 'Notifiche push',
          problem:
            'Nessuna notifica nel browser degli organizzatori. Generi le chiavi con npm run push:keys e imposti le tre variabili VAPID_* (OPERATING.md).',
        },
        mail: {
          label: 'E-mail',
          problem:
            'Nessun invito, reimpostazione o promemoria via e-mail: il link va copiato a mano. Imposti SMTP_URL e MAIL_FROM (OPERATING.md).',
        },
        telegram: {
          label: 'Bot Telegram',
          problem:
            'Nessun canale Telegram per gli ospiti. Imposti TELEGRAM_BOT_TOKEN (TELEGRAM.md).',
        },
      },
    },
    menuLink: 'Console dell’operatore',
    consoleTitle: 'Console dell’operatore',
    consoleIntro:
      'Qui vede forme e dimensioni, mai ciò che i suoi clienti hanno creato: nessuna foto, nessun nome di evento.',
    navLabel: 'Sezioni della console',
    navClients: 'Clienti',
    navAccounts: 'Account',
    navAudit: 'Registro',
    factorTitle: 'Verifica in due passaggi obbligatoria',
    factorEnrol:
      'Questa istanza la richiede all’operatore e il suo account non l’ha ancora attivata. La attivi, poi torni qui.',
    factorEnrolLink: 'Attiva la verifica in due passaggi',
    factorSignIn:
      'Questo accesso non ha superato la verifica in due passaggi. Acceda di nuovo e inserisca il codice della sua app.',
    factorSignOut: 'Accedi di nuovo',
    stepUpTitle: 'Confermi la sua identità',
    stepUpIntro:
      'Questa azione modifica un’istanza condivisa. Inserisca la sua password, e il codice della sua app se ne ha una: la conferma vale cinque minuti.',
    more: 'Mostra altro',

    clientsTitle: 'Clienti',
    clientsHint:
      'Un cliente è un account, i suoi eventi e i suoi limiti. Lei legge le sue dimensioni, mai i suoi contenuti.',
    newClient: 'Nuovo cliente',
    clientsEmpty: 'Nessun cliente per ora.',
    clientsEmptyHint:
      'Apra un cliente: il suo proprietario riceve un invito e sceglie da sé la propria password.',
    clientsTableLabel: 'I clienti dell’istanza',
    clientColumn: 'Cliente',
    occasionColumn: 'Occasione',
    statusColumn: 'Stato',
    eventsColumn: 'Eventi',
    membersColumn: 'Membri',
    storageColumn: 'Spazio',
    lastPhotoColumn: 'Ultima foto',
    noPhotoYet: 'Nessuna',
    createdColumn: 'Aperto il',
    statusActive: 'Attivo',
    statusSuspended: 'Sospeso',
    statusOffboarding: 'In chiusura',
    eventsCell: (total: number, live: number) => `${t.number(total)} (${t.number(live)} in corso)`,
    storageOf: (used: string, max: string) => `${used} su ${max}`,
    noCeiling: 'Nessun limite',

    newClientTitle: 'Aprire un cliente',
    newClientIntro:
      'Il cliente viene aperto senza membri né eventi e il suo proprietario viene invitato via e-mail, oppure con un link che lei gli trasmette se l’istanza non può inviare posta. Lei non sceglie mai la sua password.',
    clientName: 'Nome del cliente',
    ownerEmail: 'Indirizzo e-mail del proprietario',
    inviteLanguage: 'Lingua dell’invito',
    defaultsHint:
      'I limiti sono quelli che questa istanza assegna per impostazione predefinita a un nuovo cliente. Svuoti un campo per non fissare alcun limite.',
    createClient: 'Apri il cliente',
    clientCreated: 'Cliente aperto.',

    invitationMailed: (email: string) => `Un invito è stato inviato a ${email}.`,
    invitationPending:
      'L’invito è scritto, ma si apre solo con il consenso di un proprietario del cliente.',
    invitationLinkTitle: 'Nessuna e-mail è partita',
    invitationLinkBody:
      'Questa istanza non può inviare posta, oppure il server di posta ha rifiutato questo messaggio. Questo link è l’unica copia: lo trasmetta al destinatario, poi chiuda questo riquadro.',
    invitationLinkLabel: 'Link d’invito',
    copyLink: 'Copia il link',
    linkCopied: 'Link copiato.',
    linkCopyFailed: 'Copia non possibile qui: selezioni il link e lo copi lei stesso.',
    invitationValidUntil: (date: string) => `Valido fino al ${date}.`,

    ceilingsLegend: 'Limiti',
    maxEvents: 'Eventi, al massimo',
    maxEventsPerPeriod: 'Eventi creati per periodo, al massimo',
    maxTotalGigabytes: 'Spazio totale, in GB',
    maxEventQuotaGigabytes: 'Quota di un evento, in GB',
    maxRetentionDays: 'Conservazione dopo la fine dell’evento, in giorni, al massimo',
    maxLiveDays: 'Durata di un evento in corso, in giorni, al massimo',
    clipsAllowed: 'Video consentiti',
    booksAllowed: 'Libri fotografici (PDF) consentiti',
    channelsAllowed: 'Gruppi di messaggistica (Telegram) consentiti',
    liveAllowed: 'Apertura di eventi consentita',
    renewPeriod: 'Rinnova il periodo adesso',
    renewPeriodHint: 'Azzera il contatore degli eventi creati nel periodo.',
    emptyMeansNone: 'Vuoto: nessun limite.',
    notANumber: 'Inserisca un numero positivo.',

    allClients: 'Tutti i clienti',
    memberCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} membro`,
        other: `${t.number(count)} membri`,
      }),
    periodEvents: (count: number) => `Creati nel periodo: ${t.number(count)}`,
    suspendedSince: (date: string) => `Sospeso dal ${date}.`,
    purgeOn: (date: string) => `Gli album saranno eliminati al più tardi il ${date}.`,
    suspend: 'Sospendi',
    suspendTitle: 'Sospendere questo cliente?',
    suspendBody:
      'Gli ospiti non possono più unirsi ai suoi eventi né inviare foto, il pubblico non vede più i suoi schermi né i suoi album e i suoi membri non possono più modificare nulla. Non viene eliminato nulla e nessun account viene disattivato.',
    suspended: 'Cliente sospeso.',
    resume: 'Revoca la sospensione',
    resumeTitle: 'Revocare la sospensione?',
    resumeBody:
      'Gli schermi e gli album del cliente tornano subito visibili e i suoi ospiti possono di nuovo unirsi e inviare foto.',
    resumed: 'Sospensione revocata.',
    rename: 'Rinomina',
    renameTitle: 'Nome del cliente',
    renamed: 'Cliente rinominato.',
    ceilingsTitle: 'Limiti',
    ceilingsReason: 'Motivo della modifica',
    ceilingsReasonHint:
      'Una frase su una riga, al massimo 200 caratteri, senza indirizzo e-mail. Viene scritta nel registro dell’operatore e il cliente non la legge. Solo motivi non finanziari: dimensione di un evento, capacità, abuso.',
    ceilingsSave: 'Salva i limiti',
    ceilingsSaved: 'Limiti salvati.',
    ceilingsUnchanged: 'Nessun limite è cambiato.',
    inviteTitle: 'Invitare in questo cliente',
    inviteIntro:
      'Una persona entra nell’account del cliente, mai in un evento. Se il cliente ha già eventi o membri, un proprietario deve approvare l’invito.',
    inviteEmail: 'Indirizzo e-mail',
    inviteRole: 'Ruolo',
    inviteSend: 'Invita',
    roleOwner: 'Proprietario',
    roleMember: 'Membro',
    eventsTitle: 'Eventi',
    eventsHint: 'Solo forme e dimensioni: né nome, né indirizzo, né foto.',
    eventsEmpty: 'Questo cliente non ha alcun evento.',
    eventsTableLabel: 'Gli eventi del cliente',
    eventColumn: 'Evento',
    eventStatusColumn: 'Stato',
    photosColumn: 'Foto',
    usedColumn: 'Spazio usato',
    startsColumn: 'Inizio previsto',
    eventLabel: (short: string) => `Evento ${short}`,
    /** The client page's figures (spec 44, track C): the card of totals and the events table's added columns. */
    clientStats: {
      title: 'I numeri di questo cliente',
      intro: 'Tutti i suoi eventi, dall’apertura. Conteggi, mai contenuti.',
      photos: 'Foto ricevute',
      photosOfHost: (n: number) => `${t.number(n)} dell’organizzatore`,
      clips: 'Clip',
      clipMinutes: (n: number) => `${t.number(n)} min di video`,
      clipSeconds: (n: number) => `${t.number(n)} s di video`,
      guests: 'Ospiti arrivati',
      guestsOfTelegram: (n: number) => `${t.number(n)} da Telegram`,
      senders: 'Ospiti che inviano',
      sendsEach: (a: string) => `${a} invii a testa`,
      reactions: 'Reazioni',
      reactionsPerPhoto: (a: string) => `${a} per foto`,
      languages: 'Lingue degli ospiti',
      notCounted: 'non ancora contato',
      none: '–',
      clipsColumn: 'Clip',
      guestsColumn: 'Ospiti',
      sendersColumn: 'Mittenti',
      reactionsColumn: 'Reazioni',
      peakColumn: 'Picco',
      peakValue: (n: number) => `${t.number(n)}/min`,
      invitationColumn: 'Invito',
      invitationNone: 'nessuno',
      rhythmColumn: 'Ritmo',
      rhythmPeak: (count: number) =>
        t.count(count, {
          one: `Picco di ${t.number(count)} foto in un quarto d’ora`,
          other: `Picco di ${t.number(count)} foto in un quarto d’ora`,
        }),
    },
    eventStatuses: {
      draft: 'Bozza',
      live: 'In corso',
      closed: 'Terminato',
      archived: 'Archiviato',
    },
    photoCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto`,
        other: `${t.number(count)} foto`,
      }),
    auditLink: 'Vedi il registro di questo cliente',

    accountsTitle: 'Account',
    accountsHint:
      'Gli indirizzi delle persone che hanno un account su questa istanza, e nient’altro: né nome visualizzato, né password.',
    accountsEmpty: 'Nessun account per ora.',
    accountsTableLabel: 'Gli account dell’istanza',
    addressColumn: 'Indirizzo',
    roleColumn: 'Ruolo sull’istanza',
    accountStateColumn: 'Stato',
    lastLoginColumn: 'Ultimo accesso',
    termsColumn: 'Condizioni accettate',
    termsNone: 'Nessuna traccia',
    termsAccepted: (version: string, at: string) => `Versione ${version}, il ${at}`,
    ownedColumn: 'Eventi posseduti',
    clientsColumn: 'Clienti',
    siteRoleOperator: 'Operatore',
    accountActive: 'Attivo',
    accountDisabled: 'Disattivato',
    neverSignedIn: 'Mai',
    mustChange: 'Deve cambiare la password',
    resetPassword: 'Reimposta la password',
    resetTitle: 'Reimpostare questa password?',
    resetBody:
      'Un link valido per un’ora parte verso l’indirizzo dell’account e da nessun’altra parte: lei lo vede solo su un’istanza che non invia posta.',
    resetSent: 'Il link è stato inviato all’indirizzo dell’account.',
    resetPending: 'In attesa di un proprietario',
    resetPendingBody:
      'Questa istanza non invia posta. Un altro proprietario del cliente deve approvare la richiesta prima che il link le venga consegnato.',
    resetRequestId: 'Identificativo della richiesta',
    resetHowToApprove:
      'Comunichi questo identificativo a un altro proprietario del cliente che non gestisca l’istanza. Approva la richiesta tramite l’API, collegato al suo account e con l’intestazione X-CSRF-Token (vedi docs/API.md), perché nessuna schermata lo propone:',
    resetFetch: 'Recupera il link approvato',
    resetLinkTitle: 'Link di reimpostazione',
    resetLinkBody:
      'Funziona una sola volta. Lo trasmetta al titolare dell’account, poi chiuda questo riquadro.',

    auditTitle: 'Registro',
    auditHint:
      'Tutto ciò che è stato fatto sull’istanza, dal più recente al più vecchio. Il motivo di una modifica dei limiti è la frase dell’operatore stesso.',
    auditEmpty: 'Nessuna azione registrata per ora.',
    auditMore: 'Mostra le azioni più vecchie',
    auditShowAll: 'Mostra tutto il registro',

    /* ---- Navigation pass, batch D: the console's links and the invitation link. ---- */
    exitsLabel: 'Esci dalla console',
    accountsLink: 'Vedi tutti gli account',
    noClient: 'Nessuno',
    auditFilteredFor: (name: string) => `Registro del cliente «${name}».`,
    auditToClient: 'Vedi questo cliente',
    linkLeaveTitle: 'Uscire senza aver copiato il link?',
    linkLeaveHint:
      'Non è partita nessuna e-mail: questo link è mostrato solo qui, una volta. Uscendo da questa pagina non potrà più copiarlo; dovrà emetterne uno nuovo.',
    linkLeaveStay: 'Restare e copiare il link',
    linkLeaveGo: 'Uscire comunque',
    auditReason: (reason: string) => `Motivo: ${reason}`,
    auditAccount: (short: string) => `account ${short}`,
    actors: {
      operator: 'Operatore',
      member: 'Membro',
      system: 'Sistema',
      integration: 'Integrazione',
    },
    actions: {
      'client.created': 'Cliente aperto.',
      'client.renamed': 'Cliente rinominato.',
      'client.ceilingsChanged': 'Limiti modificati.',
      'client.periodReset': 'Periodo rinnovato.',
      'client.suspended': 'Cliente sospeso.',
      'client.resumed': 'Sospensione revocata.',
      'account.hostAnnouncementSent': 'Annuncio inviato agli ospitanti.',
      'account.feedbackStatusSet': 'Stato di un’opinione di un organizzatore modificato.',
      'invitation.issued': 'Invito emesso.',
      'invitation.approved': 'Invito approvato da un proprietario.',
      'account.resetRequested': 'Reimpostazione della password richiesta.',
      'account.resetApproved': 'Reimpostazione approvata da un proprietario.',
      'account.resetIssued': 'Reimpostazione emessa.',
      'account.disabled': 'Account disattivato.',
      'client.offboarded': 'Fine dell’incarico avviata.',
      'client.finalized': 'Cliente eliminato alla fine del suo incarico.',
      'client.erased': 'Cliente eliminato definitivamente dall’operatore, senza preavviso.',
      'account.enabled': 'Account riattivato.',
      'account.deleted': 'Account eliminato.',
      'account.termsAccepted': 'Condizioni d’uso accettate.',
      'account.secondFactorEnrolled': 'Verifica in due passaggi attivata.',
      'account.secondFactorDisabled': 'Verifica in due passaggi disattivata.',
      'account.recoveryCodesRegenerated': 'Codici di recupero rinnovati.',
      'account.recoveryCodeUsed': 'È stato usato un codice di recupero.',
      'account.mailPreferencesChanged': 'Scelta delle e-mail modificata.',
      'photo.takenDown': 'Foto rimossa.',
      'photo.restored': 'Foto rimessa online.',
      'guestbook.takenDown': 'Messaggio del libro degli ospiti rimosso.',
      'guestbook.restored': 'Messaggio del libro degli ospiti rimesso online.',
      'event.takenDown': 'Evento rimosso.',
      'event.restored': 'Evento rimesso online.',
      'event.purgeHeld': 'Cancellazione di un evento bloccata.',
      'event.purgeReleased': 'Cancellazione di un evento ripresa.',
    },
    actionInvitationIssuedPending: 'Invito emesso; attende il consenso di un proprietario.',
    actionOther: 'È stata registrata un’azione.',
    accountActionsColumn: 'Azioni sull’account',
    disableAccount: 'Disattiva',
    enableAccount: 'Riattiva',
    deleteAccount: 'Elimina',
    disableTitle: (address: string) => `Disattivare l’account di ${address}?`,
    disableBody:
      'Tutte le sue sessioni terminano subito e la persona non può più accedere. Non viene eliminato nulla: riattivarlo restituisce l’accesso, ma dovrà accedere di nuovo.',
    accountDisabledDone: 'Account disattivato.',
    accountEnabledDone: 'Account riattivato.',
    deleteTitle: (address: string) => `Eliminare l’account di ${address}?`,
    deleteBody:
      'Risponde a una richiesta di cancellazione. L’account, le sue appartenenze, gli inviti indirizzati a lui, il suo secondo fattore e i link di condivisione che ha creato scompaiono. Le righe del registro che ha scritto restano, senza il suo nome, e così gli inviti che ha emesso. Il suo indirizzo resta nelle sue sessioni aperte (al massimo sette giorni) e nei link già emessi fino alla loro scadenza. Questa azione è definitiva.',
    accountDeletedDone: 'Account eliminato.',
    offboardTitle: 'Fine dell’incarico',
    offboardIntro:
      'Gli eventi in corso vengono terminati, le bozze archiviate, il cliente sospeso e i suoi album eliminati al più tardi allo scadere del termine che lei indica: è il tempo di cui il cliente dispone per esportare ciò che vuole conservare (la conservazione propria di un evento o i limiti del cliente possono eliminarli prima). Poi vengono eliminati gli account che appartenevano solo a lui e non hanno nient’altro, e con essi il cliente.',
    graceDays: 'Termine prima dell’eliminazione, in giorni',
    graceDaysHint: 'Un numero intero di giorni: i limiti sono quelli del server.',
    offboardAction: 'Concludi l’incarico',
    offboardConfirmTitle: 'Concludere l’incarico di questo cliente?',
    offboardConfirmBody: (days: number) =>
      t.count(days, {
        one: `Tra ${t.number(days)} giorno al più tardi gli album di questo cliente verranno eliminati, poi il cliente stesso con gli account che appartenevano solo a lui e non hanno nient’altro. Senza possibilità di recupero: né la data né la sospensione potranno essere modificate. Fino ad allora i suoi eventi in corso sono terminati, le sue bozze archiviate e il cliente sospeso.`,
        other: `Tra ${t.number(days)} giorni al più tardi gli album di questo cliente verranno eliminati, poi il cliente stesso con gli account che appartenevano solo a lui e non hanno nient’altro. Senza possibilità di recupero: né la data né la sospensione potranno essere modificate. Fino ad allora i suoi eventi in corso sono terminati, le sue bozze archiviate e il cliente sospeso.`,
      }),
    offboardedDone: 'Fine dell’incarico avviata.',
    offboardingRunning:
      'Questo incarico sta per concludersi: gli album verranno eliminati al più tardi alla data indicata sopra.',
    daysNotWhole: 'Indichi un numero intero di giorni.',
    eraseTitle: 'Elimina definitivamente',
    eraseIntro:
      'Elimina subito questo cliente e tutto ciò che contiene: i suoi eventi, le loro foto, i video e i messaggi, la sua richiesta di registrazione, gli account che appartenevano solo a lui e poi il cliente stesso. Nessun termine per esportare, e non si può recuperare nulla. Un evento con l’eliminazione congelata lo impedisce.',
    eraseAction: 'Elimina definitivamente',
    eraseConfirmTitle: 'Eliminare questo cliente e tutto ciò che contiene?',
    eraseConfirmBody:
      'I suoi eventi, le loro foto, i video e i messaggi, la sua richiesta di registrazione e gli account che appartenevano solo a lui vengono eliminati ora. Un account che appartiene anche a un altro cliente viene solo rimosso da questo. L’azione è definitiva.',
    eraseTypeName: 'Per confermare, scriva il nome del cliente',
    erasedDone: 'Cliente eliminato.',
    takedownNav: 'Rimozione',
    takedownTitle: 'Rimuovere senza guardare',
    takedownIntro:
      'Rimuova una foto o un evento segnalato a partire dal suo identificativo, senza mai aprirlo: questa console non mostra miniature, didascalie, nomi di ospiti né indirizzi di media. Ogni atto richiede un motivo, che viene scritto nel registro dell’istanza e che il cliente non legge. Rimuovere non ferma la cancellazione: per conservare il contenuto come prova, lo rimuova e poi blocchi la sua cancellazione.',
    takedownEventTitle: 'Un evento',
    takedownEventIntro:
      'Cerchi l’evento segnalato tramite il suo indirizzo, il codice della serata o il suo nome esatto. Di esso vede solo l’identificativo e lo stato.',
    takedownEventLabel: 'Indirizzo, codice o nome esatto',
    takedownEventAction: 'Cerchi l’evento',
    takedownEventNone:
      'Nessun evento corrisponde. Il nome deve essere esatto: una parte del nome non basta.',
    takedownEventHeading: (id: string) => `Evento ${id}`,
    takedownClient: 'Apri il cliente',
    takedownNoClient: 'Senza cliente',
    takedownStateDown: 'Rimosso',
    takedownStateUp: 'Online',
    takedownStateHeld: 'Cancellazione bloccata',
    takedownStateFree: 'Cancellazione normale',
    takedownEventDown: 'Rimuova l’evento',
    takedownEventUp: 'Rimetta online',
    takedownHold: 'Blocchi la cancellazione',
    takedownRelease: 'Riprenda la cancellazione',
    takedownPhotoTitle: 'Una foto',
    takedownPhotoIntro:
      'Incolli l’identificativo della foto come lo riporta la segnalazione (l’ultima parte del suo indirizzo, prima del nome della variante). Vede solo l’evento a cui appartiene e il suo stato.',
    takedownPhotoLabel: 'Identificativo della foto',
    takedownPhotoAction: 'Cerchi la foto',
    takedownPhotoNone: 'Nessuna foto ha questo identificativo.',
    takedownPhotoHeading: (id: string) => `Foto ${id}`,
    takedownPhotoOf: (id: string) => `Nell’evento ${id}`,
    takedownPhotoDown: 'Rimuova la foto',
    takedownPhotoUp: 'Ripristini la foto',
    takedownGuestbookTitle: 'Un messaggio del libro degli ospiti',
    takedownGuestbookIntro:
      'Incolli l’identificativo del messaggio come lo dà la segnalazione. Vede solo l’evento a cui appartiene e il suo stato, mai il testo.',
    takedownGuestbookLabel: 'Identificativo del messaggio',
    takedownGuestbookAction: 'Cerca il messaggio',
    takedownGuestbookNone: 'Nessun messaggio ha questo identificativo.',
    takedownGuestbookHeading: (id: string) => `Messaggio ${id}`,
    takedownGuestbookOf: (id: string) => `Nell’evento ${id}`,
    takedownGuestbookDown: 'Rimuovi il messaggio',
    takedownGuestbookUp: 'Ripristina il messaggio',
    hostNotice: {
      notify: 'Avvisare l’organizzatore',
      notifyHint:
        'Una e-mail parte verso i proprietari, con il motivo qui sotto. Deselezioni solo se l’organizzatore non deve essere avvisato (veda la procedura dell’istanza).',
      dialogHint:
        'Selezionata, i proprietari ricevono una e-mail subito, prima di poter reagire; ogni rimozione invia la sua e-mail. Deselezioni se l’organizzatore può essere la persona interessata.',
      reason: 'Motivo per l’organizzatore',
      reasonHint:
        'Ciò che leggerà l’organizzatore, al massimo 500 caratteri. Distinto dal motivo del registro, che l’organizzatore non legge mai.',
    },
    takedownReason: 'Motivo',
    takedownReasonHint:
      'Una frase su una sola riga, di 200 caratteri al massimo, senza indirizzo e-mail. Viene scritta nel registro dell’istanza.',
    takedownUnknown:
      'Stato sconosciuto: l’azione potrebbe essere stata eseguita o no, ripeta la ricerca per saperlo.',
    takedownDone: 'Fatto.',
    takedownOps: {
      eventDown: {
        title: 'Rimuovere questo evento?',
        body: 'Il muro, il flusso degli ospiti, il link dell’album e lo spazio dell’organizzatore rispondono come se l’evento non esistesse, e gli schermi aperti si chiudono. Non viene cancellato nulla. La conservazione prosegue: per tenere il contenuto come prova, blocchi anche la sua cancellazione.',
        confirm: 'Rimuova l’evento',
      },
      eventUp: {
        title: 'Rimettere online questo evento?',
        body: 'Il muro, gli ospiti, l’album e l’organizzatore lo ritrovano com’era.',
        confirm: 'Rimetta online',
      },
      purgeHold: {
        title: 'Bloccare la cancellazione di questo evento?',
        body: 'Il passaggio di conservazione lo ignora, e né l’organizzatore né un ospite possono più cancellare l’evento o una foto. Non viene nascosto nulla: il blocco non si vede in sala. I backup non vengono bloccati.',
        confirm: 'Blocchi la cancellazione',
      },
      purgeRelease: {
        title: 'Riprendere la cancellazione di questo evento?',
        body: 'L’evento torna cancellabile alla propria scadenza, che può essere già passata: il prossimo passaggio lo cancellerà allora.',
        confirm: 'Riprenda la cancellazione',
      },
      photoDown: {
        title: 'Rimuovere questa foto?',
        body: 'Sparisce subito dal muro, dal flusso degli ospiti, dal link dell’album e dagli schermi dell’organizzatore, e gli schermi aperti la dimenticano. Il file viene conservato. L’organizzatore non può rimetterla.',
        confirm: 'Rimuova la foto',
      },
      photoUp: {
        title: 'Ripristinare questa foto?',
        body: 'Riappare con lo stato che l’organizzatore le aveva dato.',
        confirm: 'Ripristini la foto',
      },
      guestbookDown: {
        title: 'Rimuovere questo messaggio?',
        body: 'Scompare subito dallo schermo, dalla coda dell’organizzatore e dall’elenco del suo autore, e gli schermi aperti lo dimenticano. Il testo viene conservato. L’organizzatore non può ripristinarlo e il suo autore non riottiene il posto che occupava.',
        confirm: 'Rimuovi il messaggio',
      },
      guestbookUp: {
        title: 'Ripristinare questo messaggio?',
        body: 'Riappare con lo stato che l’organizzatore gli aveva dato.',
        confirm: 'Ripristina il messaggio',
      },
    },
  },

  /** The text on the printed sheet, in the language of the evening (spec 02). */
  printKit: {
    title: 'Condivida le sue foto della serata',
    step1: 'Inquadri il codice QR con la fotocamera del telefono.',
    step2: 'Invii le sue foto.',
    step3: 'Compaiono sullo schermo della serata.',
    fallback: (code: string, address: string) =>
      `Niente codice QR? Digiti il codice ${code} su ${address}.`,
    /* Spec 28: the words the designs print around the host's own. */
    table: (name: string) => `Tavolo ${name}`,
    ourEvening: 'la nostra festa',
    scanMe: 'Mi inquadri!',
    greetings: 'Saluti da',
    seeYou: 'A tra poco sullo schermo!',
    toScreen: 'A: lo schermo della sala',
    ticketGuest: 'Biglietto ospite',
    freeEntry: 'Ingresso libero',
    dateLabel: 'Data',
    tableLabel: 'Tavolo',
    seatLabel: 'Posto',
    everywhere: 'Ovunque',
    freeSeat: 'Libero',
    tonight: 'Stasera',
    scan: 'Scansioni',
    stubLine: 'Le sue foto passano sullo schermo della festa.',
    boarding: 'Carta d’imbarco',
    partyClass: 'Classe festa',
    fromCode: 'TEL',
    toCode: 'SCH',
    fromName: 'Il suo telefono',
    toName: 'Lo schermo della sala',
    flight: 'Volo speciale',
    gate: 'Uscita',
    allGates: 'Tutte',
    boardingTime: 'Imbarco',
    now: 'Adesso',
    shortSteps: '1. Scansioni · 2. Invii · 3. Guardi lo schermo',
    shots: 'Rullino infinito',
    partyIso: 'ISO festa',
    issue: 'Numero speciale',
    headline: 'In copertina',
    freeIssue: 'Gratis',
    forAll: 'per tutti',
    coverCta: 'Scansioni, pubblichi: lei va in copertina',
    receipt1: 'Foto della festa',
    receipt2: 'Risate a crepapelle',
    receipt3: 'Selfie venuti male',
    receipt4: 'Passi di danza',
    price: '0,00',
    total: 'Totale',
    unlimited: 'Illimitato',
    receiptFoot: 'Scontrino n. 000142 · Grazie!',
    boom: 'Scansioni!',
    meanwhileTable: (table: string) => `Intanto, al tavolo ${table}…`,
    meanwhile: 'Intanto, sullo schermo…',
    /* Spec 46: the fixed words of the designs, one block per design. */
    designs: {
      quine: { sticker: 'BINGO\n!', free: 'Libero' },
      conserve: {
        vintage: 'Annata',
        limited: 'Serie\nlimitata',
        contest: 'Fuori\nconcorso',
        grandPrize: 'Premio',
        tableNo: (n: string) => `tavolo ${n}`,
        evening: 'di serata',
        ingredients: 'Ingredienti:',
        net: 'Peso netto: 1 serata',
      },
    },
    /* Spec 52: the words the table objects print around the host's own (the Essentiel collection). */
    tableKit: {
      defisHeading: 'Le sfide fotografiche della serata',
      defisHow: 'Una foto per sfida: inquadri, scelga la sfida, invii.',
      cardNumber: (number: number) => `Sfida n. ${number}`,
      cardOf: (total: number) => `su ${total}`,
      cardCta: 'La sua foto di questa sfida va qui.',
      menuTitle: 'Menù',
      menuQr: 'Le foto di stasera sono da questa parte: inquadri.',
      menuOr: 'o',
      placeHello: (first: string) => `Buonasera ${first},`,
      placeHelloNameless: 'Buonasera,',
      placeSay: 'Le sue foto della serata vanno sullo schermo: inquadri il codice.',
      placeMeal: (meal: string) => `Il suo piatto: ${meal}`,
      companionOf: (first: string) => `Accompagnatore di ${first}`,
      exampleMission: 'La sua foto più bella della serata',
      examplePerson: { first: 'Giulia', last: 'Rossi' },
      bistrot: {
        loyaltyTitle: 'Tessera fedeltà',
        stampWords: 'Buono per una foto',
        stampHere: 'Timbri qui',
        loyaltyHow: 'Una foto pubblicata, una casella timbrata: inquadri e scelga la sfida.',
        bill: 'Il conto',
        billTotal: 'Totale da pagare',
        billOne: '1 foto',
        billQty: '1 ×',
        billCta: 'Si paga qui, con una foto.',
        slate: 'La lavagna del giorno: le sue foto, sullo schermo!',
        slateHow: 'Inquadri con la fotocamera del telefono.',
        lid: 'Chiuda il coperchio prima di strofinare',
        strike: 'Una foto? Accenda il fiammifero: inquadri e va sullo schermo.',
        tonight: (m: string) => `Stasera: ${m}`,
      },
      ligne: {
        defisTitle: 'Linea delle sfide',
        terminus: 'Capolinea: lo schermo',
        defisHow: 'Una foto per fermata: inquadri e scelga la sfida.',
        station: (i: number, n: number) => `Fermata ${i} di ${n}`,
        transfer: 'Coincidenza',
        cardCta: 'Inquadri: la foto va sullo schermo.',
        menuLine: (n: number) => `Linea ${n}`,
        menuLineNameless: 'Linea del pranzo',
        toDessert: 'Direzione dolce',
        transferPhotos: 'Coincidenza foto',
        menuCta: 'Inquadri: le sue foto arrivano sullo schermo.',
        plate: 'Piazza',
        hello: (f: string) => `Buonasera ${f}.`,
        helloNameless: 'Buonasera.',
        say: 'Le sue foto della serata arrivano sullo schermo: inquadri.',
      },
      /* Spec 52, PR 6: the Marché collection's own words. */
      marche: {
        stitchedMenu: 'MENÙ',
        menuPatchTitle: 'La tavolata in foto',
        menuPatchText: 'Inquadri: le sue foto vanno sullo schermo.',
        listTitle: 'Da portare a casa stasera',
        listPostTitle: 'Senza dimenticare:',
        listPostText: 'pubblicare ogni foto qui.',
        recipeNumber: (number: number) => `Ricetta n. ${number}`,
        recipeIngredients: 'Ingredienti:',
        recipeIngredientsText: 'un telefono, almeno due amici, un pizzico di audacia.',
        recipeCta: 'Mandi la ricetta riuscita: inquadri.',
        placeCategory: 'Categoria extra',
        placePrice: 'Prezzo: inestimabile',
        placeHello: (first: string) => `Buonasera ${first},`,
        placeHelloNameless: 'Buonasera,',
        placeSay: 'Inquadri l’etichetta: le sue foto vanno sullo schermo della serata.',
        placeMeal: (meal: string) => `Il suo piatto: ${meal}`,
      },
      /* The Hôtel collection (spec 52 PR 5): fixed words, humour included. */
      hotel: {
        serviceTitle: 'Servizio al tavolo',
        conciergeTitle: 'Il concierge',
        conciergeText: 'custodisce le sue foto: inquadri e andranno sul muro.',
        defisTitle: 'Le sfide della serata',
        defisAsk: 'Spunti ogni sfida fotografata.',
        deskTitle: 'La reception',
        deskText: 'Inquadri: le sue foto vengono lasciate sul muro.',
        absence: 'Durante la sua assenza',
        forLabel: 'Per:',
        called: 'ha telefonato',
        willReturn: 'ripasserà',
        wantsPhoto: 'chiede una foto',
        urgentTick: 'urgente',
        reply: 'Risponda alla reception: inquadri.',
        dnd: 'Non disturbare',
        butPhoto: (first: string) => `…tranne per una foto, ${first}.`,
        butPhotoNameless: '…tranne per una foto.',
        say: 'Inquadri: le sue foto raggiungono il muro della serata.',
      },
      /* The Jeux collection (spec 52 PR 5). */
      jeux: {
        menuName: 'Il Menu',
        menuText: 'Asso di foto: inquadri, le sue foto vanno sul muro.',
        boardTitle: 'Il gioco dell’oca delle sfide',
        boardRules:
          'Ogni casella riuscita si gioca in foto: inquadri, scelga la sfida, invii. Spunti la casella. Il primo all’arrivo: l’intero tavolo guadagna il diritto di alzarsi a ballare.',
        start: 'Partenza',
        finish: 'Arrivo',
        finishText: 'Tutte le foto sul muro',
        goose: 'L’oca: rifaccia una foto',
        bridge: 'Il ponte: avanzi di due caselle',
        well: 'Il pozzo: aspetti che la fotografino',
        familyIn: 'Nella famiglia',
        iAsk: 'chiedo…',
        won: 'Carta vinta quando la foto è sul muro: inquadri.',
        play: (first: string) => `Tocca a lei, ${first}!`,
        playNameless: 'Tocca a lei!',
        say: 'Inquadri: le sue foto raggiungono il muro della serata.',
      },
    },
  },
  /** The timed photo challenge (spec 10): the console's panel. The prompt inside it is content, never translated. */
  challenge: {
    title: 'Sfida fotografica',
    /** The console's name for it, beside the missions: the guest and the wall keep `title`. */
    hostTitle: 'Sfida a tempo',
    hint: 'Scriva ciò che chiede alla sala. Il testo compare solo al lancio.',
    prompt: 'Testo della sfida',
    /** The text box's counter: how much of the sixty characters is used. */
    promptCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    recent: 'Ultime sfide',
    ideasTitle: 'Idee',
    /** Ready-made challenges the host may take as they are or correct; each is at most 60 characters. */
    ideas: [
      'Un selfie con il vicino di tavolo',
      'Tutto il tavolo nella foto',
      'Il sorriso più bello della serata',
      'Una foto dei vostri piedi in pista',
      'Un brindisi all’obiettivo',
      'Una smorfia, tutti insieme',
    ],
    moreIdeas: 'Altre idee',
    fewerIdeas: 'Meno idee',
    fromMission: 'Una delle mie missioni',
    duration: 'Durata',
    minutes: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} minuto`,
        other: `${t.number(count)} minuti`,
      }),
    launch: 'Lancia come sfida',
    stop: 'Ferma',
    remaining: (time: string) => `Sfida in corso · ${time}`,
    notOpen: 'Una sfida si può lanciare quando l’evento è aperto.',
    ended: 'Sfida conclusa',
    answers: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto`,
        other: `${t.number(count)} foto`,
      }),
    /** Said once to a screen reader when a challenge begins; the prompt in it is content. */
    announceStart: (prompt: string) => `Inizia la sfida fotografica: ${prompt}`,
    /** The box above "Envoyer" while a challenge runs (spec 18): checked, the photo answers it. */
    participate: 'Partecipo alla sfida',
    announceEnd: 'Fine della sfida fotografica',
  },
  /** The disposable camera (spec 23): the host's section, band and confirmation. The guest's and the wall's sentences come with their own surfaces. */
  reveal: {
    title: 'Fotocamera usa e getta',
    hint: 'Le foto restano nascoste agli ospiti e alla sala fino alla rivelazione. Lei le vede appena arrivano.',
    enabled: 'Attiva la fotocamera usa e getta',
    timed: 'Rivela a un’ora precisa',
    timedHint:
      'Senza orario, la rivelazione la fa lei, con il pulsante «Rivela ora» della pagina dell’evento.',
    at: 'Ora della rivelazione',
    atLocked: 'La serata è già rivelata: l’ora non si può più spostare.',
    shots: 'Pose per ospite',
    shotsHint:
      'Una posa è una foto inviata. Senza limite, ogni ospite invia tutte le foto che vuole.',
    shotsMore: 'Questo limite vale anche senza rivelazione.',
    film: 'Aspetto da rullino',
    filmHint:
      'Sugli schermi le foto prendono l’aspetto di un rullino. Gli originali e i download restano intatti.',
    liveWarning:
      'Sono già arrivate delle foto: quelle sullo schermo scompariranno fino alla rivelazione.',
    countdown: (hours: number, minutes: number) =>
      hours > 0
        ? `Rivelazione tra ${t.number(hours)} h ${String(minutes).padStart(2, '0')} min`
        : `Rivelazione tra ${t.number(minutes)} min`,
    soon: 'Rivelazione tra meno di un minuto',
    manual: 'Le foto restano nascoste finché non le rivela.',
    scheduledFor: (when: string) => `Rivelazione prevista il ${when}`,
    waiting: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto pubblicata attende la rivelazione`,
        other: `${t.number(count)} foto pubblicate attendono la rivelazione`,
      }),
    revealNow: 'Rivela ora',
    editTime: 'Cambia l’ora',
    revealedAt: (time: string) => `Rivelato alle ${time}`,
    revealedOn: (when: string) => `Rivelato il ${when}`,
    confirmTitle: 'Rivelare ora?',
    confirmPublished: (count: number) =>
      count === 0
        ? 'Nessuna foto è ancora pubblicata.'
        : t.count(count, {
            one: 'La foto pubblicata apparirà sul muro e sui telefoni.',
            other: `Le ${t.number(count)} foto pubblicate appariranno sul muro e sui telefoni.`,
          }),
    confirmPending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto attende ancora una decisione: resterà nascosta.`,
        other: `${t.number(count)} foto attendono ancora una decisione: resteranno nascoste.`,
      }),
    definitive: 'Questa azione è definitiva.',
    closeTitle: (name: string) => `Terminare «${name}»?`,
    closeHeld:
      'Le foto non sono ancora state rivelate. Quando l’evento è finito restano nascoste finché non le rivela, e la conservazione delle foto parte dalla chiusura.',
    closedNotRevealed:
      'Le foto non sono state rivelate. L’evento è chiuso: restano nascoste finché non le rivela.',
    closesBefore:
      'La chiusura programmata arriva prima della rivelazione. Senza rivelazione, le foto resteranno nascoste.',
    templateOn: 'Foto nascoste fino alla rivelazione',
    templateOff: 'Nessuna rivelazione differita',
    templateFilmOn: 'Aspetto da rullino sullo schermo',
    templateFilmOff: 'Senza aspetto da rullino',
    wallAt: (time: string) => `Rivelazione alle ${time}`,
    wallOn: (when: string) => `Rivelazione il ${when}`,
    wallSoon: 'Rivelazione a breve',
    developing: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto in sviluppo`,
        other: `${t.number(count)} foto in sviluppo`,
      }),
    /* The guest's phone (spec 23): the roll, the veiled photographs, the hour and the moment of the reveal. */
    poses: (count: number) =>
      t.count(count, {
        one: `Le resta ${t.number(count)} scatto`,
        other: `Le restano ${t.number(count)} scatti`,
      }),
    freshRoll: (count: number) =>
      t.count(count, {
        one: `Rullino nuovo: ${t.number(count)} scatto`,
        other: `Rullino nuovo: ${t.number(count)} scatti`,
      }),
    rollEmpty: 'Rullino finito: la sua macchina è vuota',
    rollKept: (kept: number) =>
      t.count(kept, {
        one: 'Le restava 1 scatto, quindi si tiene la prima foto.',
        other: `Le restavano ${t.number(kept)} scatti, quindi si tengono le prime ${t.number(kept)} foto.`,
      }),
    undeveloped: 'Verrà sviluppata alla rivelazione',
    guestAt: (time: string) => `Rivelazione alle ${time}`,
    guestOn: (when: string) => `Rivelazione il ${when}`,
    /* A day written out and its hour, for the line that says when the photos are developed (once, in the reader's language). */
    guestDayAt: (day: string, hour: string) => `${day} alle ${hour}`,
    guestLeft: (hours: number, minutes: number) =>
      hours > 0
        ? `tra ${t.number(hours)} h ${String(minutes).padStart(2, '0')}`
        : `tra ${t.number(minutes)} min`,
    guestSoon: 'tra meno di un minuto',
    guestManual: 'Gli organizzatori riveleranno le foto durante la serata.',
    bannerManual: 'Rivelazione con il pulsante',
    bannerWaiting: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto attende`,
        other: `${t.number(count)} foto attendono`,
      }),
    guestIntro: 'Scatti le sue foto: verranno sviluppate alla rivelazione.',
    guestIntroAt: (time: string) =>
      `Scatti le sue foto: verranno sviluppate alla rivelazione, alle ${time}.`,
    guestIntroOn: (when: string) =>
      `Scatti le sue foto: verranno sviluppate alla rivelazione, il ${when}.`,
    noticeHeld: {
      afterReview:
        'L’organizzatore approva ogni foto, e le foto approvate arrivano sullo schermo solo alla rivelazione. Lui e i suoi moderatori le vedono appena arrivano.',
      immediate:
        'Arrivano sullo schermo alla rivelazione, non prima. L’organizzatore e i suoi moderatori le vedono appena arrivano e possono rimuovere qualsiasi foto in ogni momento.',
    },
    noticeShots: (count: number) =>
      t.count(count, {
        one: `Ha ${t.number(count)} scatto: uno scatto è una foto inviata.`,
        other: `Ha ${t.number(count)} scatti: uno scatto è una foto inviata.`,
      }),
    noticeFilm:
      'L’effetto pellicola esiste solo sullo schermo: la sua foto originale viene conservata così com’è.',
    wallDeveloping: 'Le foto verranno sviluppate alla rivelazione',
    developedNow: (count: number) =>
      t.count(count, {
        one: 'La sua foto è appena stata sviluppata.',
        other: `Le sue ${t.number(count)} foto sono appena state sviluppate.`,
      }),
    feedAt: (time: string) => `Le foto saranno rivelate alle ${time}`,
    feedOn: (when: string) => `Le foto saranno rivelate il ${when}`,
    feedSoon: 'Le foto saranno rivelate a breve',
    feedHint: 'Appariranno qui alla rivelazione. Le sue foto restano nella sua lista.',
    /* The shared gallery (spec 23): a link that opens before the reveal, and what a download is. */
    galleryHeld: (when: string) => `Le foto saranno rivelate il ${when}.`,
    galleryHeldSoon: 'Le foto saranno rivelate a breve.',
    galleryOriginal:
      'Le foto si scaricano a piena risoluzione, senza l’aspetto da rullino né dati di posizione.',
  },
  /** Messaging channels (spec 27): the settings switch, the "Telegram group" panel and the badge of the moderation console. The group's title is content, never translated. */
  channels: {
    settingsSection: 'Messaggistica',
    allowTelegram: 'Ricevere le foto di un gruppo Telegram',
    allowTelegramHint:
      'Le foto e i video inviati nel gruppo passano da Telegram prima di arrivare qui; si conservano solo il nome e un’impronta dell’account Telegram. Seguono la stessa modalità di approvazione delle foto degli invitati.',
    on: 'Attivo',
    off: 'Disattivato',
    notAllowed: 'Non incluso nel suo piano',
    noBot: 'Questa installazione non ha un bot Telegram: chi la gestisce deve configurarne uno.',
    notLive: 'Un gruppo può essere collegato solo mentre l’evento è aperto.',
    title: 'Gruppo Telegram',
    hint: 'Le foto pubblicate in un gruppo Telegram arrivano qui, come quelle degli invitati.',
    step1: (bot: string) => `Aggiunga @${bot} al suo gruppo Telegram.`,
    step2: 'Nel gruppo, invii:',
    /** The word that connects a group, as the bot's profile lists it in this language (the bot accepts them all). */
    bindCommand: 'evento',
    copyCommand: 'Copia il comando',
    copied: 'Comando copiato',
    copyFailed: 'Non è stato possibile copiare il comando: lo selezioni e lo copi a mano.',
    visibility:
      'Il bot deve vedere le foto: lo nomini amministratore del gruppo, oppure usi un bot con la modalità privacy disattivata (questa impostazione vale solo per i gruppi a cui il bot si unisce dopo: lo rimuova e lo aggiunga di nuovo).',
    listTitle: 'Gruppi collegati',
    none: 'Nessun gruppo è ancora collegato.',
    boundOn: (date: string) => `collegato il ${date}`,
    photos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto ricevuta`,
        other: `${t.number(count)} foto ricevute`,
      }),
    unlink: 'Scollega',
    ownerOnlyUnlink: 'Solo il proprietario dell’evento può scollegare un gruppo.',
    unlinkConfirmTitle: 'Scollegare questo gruppo?',
    unlinkConfirmBody: (title: string) =>
      `Il bot smetterà di prendere le foto di «${title}». Lo dirà nel gruppo e vi resterà: può rimuoverlo lei stesso.`,
    unlinked: 'Gruppo scollegato',
    viaTelegram: 'tramite Telegram',
  },
  /** Scheduled announcements (spec 21): the host's panel and the wall drawer's section. The text inside is content, never translated. */
  announcement: {
    title: 'Annunci',
    hint: 'Una frase per tutta la sala, all’ora scelta. Compare solo al momento giusto.',
    text: 'Testo dell’annuncio',
    /** The text box's counter: how much of the eighty characters is used. */
    textCount: (used, max) => `${t.number(used)} / ${t.number(max)}`,
    ideasTitle: 'Idee',
    /** Ready-made texts for a full-screen card; each is at most 80 characters. */
    ideas: [
      { label: 'Torta', text: 'È il momento della torta!' },
      { label: 'Discorsi', text: 'È il momento dei discorsi!' },
      { label: 'Primo ballo', text: 'È il momento del primo ballo!' },
      { label: 'Apre il buffet', text: 'Il buffet apre, servitevi!' },
      { label: 'Ultima canzone', text: 'Ecco l’ultima canzone della serata!' },
    ],
    /** The same for a discreet one, which says something that stays true for a while; each at most 80 characters. */
    ideasDiscreet: [
      { label: 'Buffet', text: 'Il buffet è aperto' },
      { label: 'Photo booth', text: 'La photo booth vi aspetta' },
      { label: 'Bar', text: 'Ultimo giro al bar' },
    ],
    time: 'Ora',
    timeHint: 'Lasci vuoto per usare «Lancia ora».',
    /** The line that says which moment the typed time is: the day, the time, and how far away it is. */
    resolvedToday: (time, lead) => `Oggi ${time}, tra ${lead}`,
    resolvedTomorrow: (time, lead) => `Domani ${time}, tra ${lead}`,
    resolvedOn: (date, time, lead) => `${date} ${time}, tra ${lead}`,
    /** How far away, from whole minutes: "1 h 12", "45 min". */
    lead: (minutes) => {
      if (minutes <= 0) return 'un istante'
      if (minutes < 60) return `${minutes} min`
      const rest = minutes % 60
      const hours = Math.floor(minutes / 60)
      return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`
    },
    far: 'Mancano più di 12 ore: controlli l’ora e il giorno.',
    kind: 'Tipo di annuncio',
    kindFullscreen: 'Schermo intero',
    kindFullscreenHelp: 'Una scheda al centro dello schermo, per qualche secondo.',
    kindDiscreet: 'Discreto',
    kindDiscreetHelp: 'Un testo discreto sulle foto, da 5 a 30 minuti.',
    countdown: 'Conto alla rovescia',
    countdownNone: 'Nessuno',
    duration: 'Durata sullo schermo',
    /** A span of seconds as the chips say it: under a minute in seconds, from a minute in minutes. */
    span: (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`),
    schedule: 'Programma',
    launchNow: 'Lancia ora',
    save: 'Salva',
    cancel: 'Annulla',
    edit: 'Modifica',
    relaunch: 'Rilancia',
    remove: 'Elimina',
    withdraw: 'Togli dallo schermo',
    editing: 'Modifica di un annuncio',
    textOnly: 'Questo annuncio è sullo schermo: può cambiare solo il suo testo.',
    listLabel: 'Annunci della serata',
    empty: 'Ancora nessun annuncio.',
    loadFailed: 'Impossibile caricare gli annunci.',
    eventOver:
      'La serata è finita: gli annunci non si possono più modificare. Riapra l’evento per lanciarne uno.',
    notLive:
      'La serata non è ancora aperta: l’annuncio sarà mostrato solo quando lo schermo sarà aperto.',
    /** The state the row is in, in words: never by colour alone. */
    states: {
      upcoming: 'In arrivo',
      counting: 'Conto alla rovescia',
      showing: 'Sullo schermo',
      over: 'Passato',
    },
  },
  exportPurge: {
    advanced: 'Verifica avanzata',
    deletesOn: (date: string, days: number) =>
      `Questo album verrà eliminato il ${date} (${t.count(days, { one: 'tra 1 giorno', other: `tra ${t.number(days)} giorni` })}).`,
    deletesToday: (date: string) => `Questo album verrà eliminato oggi, ${date}.`,
    passed: 'La data di eliminazione prevista è passata.',
    downloadFirst: 'Lo scarichi prima: dopo quella data non esisterà più da nessuna parte.',
    downloadAlbum: 'Scarica l’album',
    directNote:
      'Il server non può verificare questo download diretto: il file MANIFEST.sha256 incluso le permette di verificarlo da sé.',
    prepare: 'Prepara un archivio verificato',
    downloadArchive: 'Scarica l’archivio',
    rebuild: 'Prepara di nuovo l’archivio',
    working: 'Archivio in preparazione. Può lasciare questa pagina: si aggiorna da sola.',
    digest: 'Impronta SHA-256',
    ready: (entries: number, size: string, sealedOn: string, until: string | null) =>
      `Archivio pronto: ${t.count(entries, { one: `${t.number(entries)} file`, other: `${t.number(entries)} file` })}, ${size}, verificato il ${sealedOn}.${until === null ? '' : ` Disponibile fino al ${until}.`}`,
    sent: (date: string) =>
      `Archivio inviato per intero il ${date}. Controlli il suo file prima di eliminare qualsiasi cosa.`,
    incomplete: (missing: number) =>
      `Archivio pronto, ma ${t.count(missing, { one: `mancava ${t.number(missing)} file`, other: `mancavano ${t.number(missing)} file` })} sul disco del server: ${t.count(missing, { one: 'non è incluso.', other: 'non sono inclusi.' })}`,
    voiceSecret: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} messaggio vocale è ancora tenuto segreto: verrebbe eliminato senza essere stato ascoltato.`,
        other: `${t.number(count)} messaggi vocali sono ancora tenuti segreti: verrebbero eliminati senza essere stati ascoltati.`,
      }),
    voicePending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} messaggio vocale attende la sua decisione: non sarà nell’album.`,
        other: `${t.number(count)} messaggi vocali attendono la sua decisione: non saranno nell’album.`,
      }),
    retired: 'L’archivio è stato ritirato perché una foto è stata eliminata. Lo prepari di nuovo.',
    changed:
      'L’album è cambiato dopo la preparazione dell’archivio, che quindi non viene più offerto. Lo prepari di nuovo.',
    noRoom:
      'Il server non ha abbastanza spazio per preparare l’archivio. Scarichi direttamente l’album o avvisi l’operatore.',
    tooLarge:
      'L’archivio supererebbe la dimensione che il server accetta di preparare. Scarichi direttamente l’album.',
    failed:
      'Non è stato possibile preparare l’archivio. Riprovi; se si ripete, contatti l’operatore.',
    deleteNow: 'Elimina ora',
    deleteWithout: 'Elimina senza archivio…',
    needsArchive:
      'Per eliminare ora l’album, prepari prima l’archivio verificato e lo scarichi per intero.',
    needsDownload: 'Per eliminare ora l’album, scarichi prima l’archivio per intero.',
    needsComplete:
      'L’archivio è incompleto: mancavano dei file sul disco del server. Può comunque eliminare l’album, dopo averlo confermato.',
    wordPrompt: (word: string) =>
      `Questo album non è stato archiviato completamente. Per eliminarlo comunque, digiti ${word}.`,
    confirmWord: 'ELIMINA',
    wordLabel: 'Parola di conferma',
  },
  /* Added by spec 29 (guest invitations): the page a guest opens from an invitation. */
  /** The page a mail's "stop" link opens (spec 45). */
  guestMailStop: {
    title: 'Non ricevere più e-mail',
    sub: 'Non verrà più inviata nessuna e-mail al suo indirizzo per questa festa. La sua risposta resta salvata.',
    button: 'Non ricevere più e-mail',
    done: 'Fatto. Non riceverà più e-mail per questa festa.',
    failed: 'Non è stato possibile. Riprovi tra un momento.',
    missing: 'Questo link è incompleto. Lo apra dall’e-mail che ha ricevuto.',
  },

  guestInvite: {
    page: {
      eyebrow: 'Invito',
      when: 'Quando',
      where: 'Dove',
      itinerary: 'Indicazioni',
      agenda: 'Aggiungi al mio calendario',
      join: 'Entra nel muro fotografico',
      answer: 'Rispondi all’invito',
      live: 'La festa è iniziata',
      tonight:
        'La sera della festa, torni su questa pagina per condividere le sue foto sul muro della festa.',
      notOpen: 'Il muro fotografico non è ancora aperto.',
      over: 'Questa festa è finita. Grazie di essere venuto.',
      cancelled: 'La festa è annullata. Le risposte sono chiuse.',
      gone: 'Questo invito non è più disponibile',
      goneSub: 'L’organizzatore potrebbe aver cambiato il link. Gliene chieda uno nuovo.',
      report: 'Segnala questo invito',
      madeWith: 'Invito creato con EventSlide',
      otherTz: (when: string, place: string) => `Cioè ${when} a ${place}`,
      loading: 'Caricamento dell’invito',
      failed: 'Non è stato possibile caricare l’invito. Controlli la connessione.',
      busy: 'In questo momento molte persone stanno aprendo questo invito. Riprovi tra un attimo.',
      retry: 'Riprova',
      logoAlt: (title: string) => `Logo di ${title}`,
      programme: 'Programma',
      practical: 'Informazioni pratiche',
      practicalKinds: {
        dress: 'Abbigliamento',
        stay: 'Dove dormire',
        travel: 'Come arrivare, parcheggio',
        kids: 'Bambini',
        gifts: 'Lista nozze, colletta',
      },
      menu: 'Nel menu',
      openLink: 'Apri il link',
      addressAfterReply: (maybe: boolean) =>
        maybe
          ? 'L’indirizzo compare quando risponde «Ci sarò» o «Forse».'
          : 'L’indirizzo compare quando risponde «Ci sarò».',
    },
    host: {
      crumb: 'Inviti',
      title: 'Inviti',
      formTitle: 'Il testo',
      titleLabel: 'Titolo',
      titleHint: (name: string) => `predefinito: ${name}`,
      venueLabel: 'Luogo',
      addressLabel: 'Indirizzo',
      addressHint: '2 righe',
      addressWarning:
        'Chiunque abbia il link dell’invito vede questo indirizzo fino alla fine della festa.',
      messageLabel: 'Il suo messaggio',
      messageCount: (count: number, max: number) => `${count} / ${max}`,
      lineCount: (count: number, max: number) => `${count} / ${max} righe`,
      languageLabel: 'Lingua dell’invito',
      languageHint: 'solo le etichette fisse',
      linkIntro: 'Una volta attivato, l’invito ha un link e un codice QR.',
      activate: 'Attiva l’invito',
      activateNeedsDate: 'Aggiunga la data dell’evento per poter attivare l’invito.',
      linkLabel: 'Indirizzo del link',
      copy: 'Copia',
      copied: 'Link copiato.',
      copyFailed: 'Il browser ha rifiutato la copia. Selezioni il link e lo copi a mano.',
      rotate: 'Cambia il link',
      rotateTitle: 'Cambiare il link dell’invito?',
      rotateBody:
        'Il vecchio link e i codici QR già stampati smetteranno di funzionare. Si ricordi di ristampare e di inviare il nuovo link. Il codice della festa non cambia.',
      rotateConfirm: 'Cambia il link',
      rotated: 'Nuovo link. Il vecchio non funziona più.',
      /** The bar's menu of rarer acts (spec 54, 5.9). */
      more: 'Altro',
      cancelParty: 'Annulla la festa',
      cancelTitle: 'Annullare la festa?',
      cancelBody:
        'Gli invitati che aprono il link vedono «La festa è annullata». La pagina resta online, le risposte si chiudono e ognuno può ancora leggere o cancellare la propria risposta.',
      cancelMailNone: 'Nessuno sarà avvisato per e-mail: nessun invitato ha lasciato un indirizzo.',
      cancelMailOne: '1 invitato sarà avvisato per e-mail.',
      cancelMail: (count: number) => `${count} invitati saranno avvisati per e-mail.`,
      cancelConfirm: 'Annulla la festa',
      cancelDone: 'Festa annullata. Le risposte sono chiuse.',
      cancelledStatus: 'La festa è annullata. Le risposte sono chiuse.',
      restoreParty: 'Ripristina',
      restoreTitle: 'Ripristinare la festa?',
      restoreBody:
        'La pagina dell’invito torna a essere quella di una festa che si fa. Le risposte restano chiuse: se vuole, le riapra dalla pagina Risposte.',
      restoreMailNone: 'Nessuno sarà avvisato per e-mail.',
      restoreMailOne: '1 invitato avvisato dell’annullamento riceverà un’e-mail.',
      restoreMail: (count: number) =>
        `${count} invitati avvisati dell’annullamento riceveranno un’e-mail.`,
      cancelMailInviteOff:
        'L’invito è disattivato: la sua pagina risponde «non disponibile» e nessuno sarà avvisato per e-mail. L’annullamento comparirà quando lo riattiverà.',
      restoreMailInviteOff: 'L’invito è disattivato: nessuno sarà avvisato per e-mail.',
      mailsOff:
        'Le e-mail agli invitati sono disattivate per questo evento: nessuno sarà avvisato per e-mail.',
      mailNoRelay: 'Questa installazione non può inviare e-mail: nessuno sarà avvisato per e-mail.',
      mailNoStart: 'L’invito non ha una data: nessuno sarà avvisato per e-mail.',
      restoreMailBegun: 'La festa è già iniziata: nessuno sarà avvisato che si fa.',
      mailUnknown: 'Non è stato possibile verificare quanti invitati saranno avvisati per e-mail.',
      restoreConfirm: 'Ripristina la festa',
      restoreDone: 'Festa ripristinata.',
      disable: 'Disattiva',
      disabled:
        'Invito disattivato. La pagina risponde «non disponibile»; riattivandolo torna lo stesso link.',
      enabled: 'Invito attivato. Il link e il codice QR esistono.',
      openNote:
        'Appena apre la festa, anche solo per una prova, la pagina dell’invito mostra il pulsante per entrare nel muro.',
      formatsLabel: 'Formati dell’invito',
      tabPrint: 'Biglietto stampato',
      tabImage: 'Immagine da condividere',
      tabEmail: 'E-mail',
      locked: 'Aggiunga la data e attivi l’invito per condividerlo.',
      nonexistentHour:
        'Quell’ora non esiste in quel giorno in questo fuso (passaggio all’ora legale). Ne scelga un’altra.',
      loadFailed: 'Non è stato possibile caricare gli inviti.',
      ownerOnly: 'Solo il proprietario dell’evento scrive l’invito.',
      printFormatLegend: 'Formato',
      printFormatCard: 'Cartolina A6 · 4 per A4',
      printFormatA5: 'A5 · 2 per A4',
      shortLabel: 'Messaggio sulla cartolina',
      shortCount: (count: number, max: number) => `${count} / ${max}`,
      shortAuto: 'auto',
      /* Spec 46: the circled word of the Cahier Seyès card, and what a card gives up to keep every text at 7 pt. */
      circledLegend: 'Parola cerchiata',
      circledHint:
        'La parola che la penna cerchia sul biglietto a quaderno: una parola del messaggio breve.',
      circledAuto: 'Automatica',
      /* Spec 46 (Ronéo): the stamp's choice. */
      stampLegend: 'Timbro',
      stampHint:
        'Il timbro della carta Ciclostile. «Gratis» è un’affermazione: lo scelga solo se l’ingresso lo è.',
      /* Spec 46 (Bocal and Cuvée): the eco mode and the collar. */
      ecoLegend: 'Modalità eco',
      ecoLabel: 'Stampare il vichy a retino al 25\u00a0%',
      ecoHint:
        'Il coperchio vichy resta leggibile e il consumo di inchiostro scende di un gradino.',
      collarLegend: 'Collarino',
      collarLine: 'Filetto',
      collarFull: 'Pieno',
      collarHint:
        'Il collarino della carta Etichetta di vendemmia: un semplice filetto, o una campitura piena di colore (inchiostro alto).',
      degradedDress:
        'Perché tutto stia a 7 pt almeno in questo disegno, la riga dell’abbigliamento viene tolta.',
      degradedProgramme:
        'Perché tutto stia a 7 pt almeno in questo disegno, il programma viene tolto.',
      degradedWord:
        'Perché tutto stia a 7 pt almeno in questo disegno, il messaggio viene accorciato.',
      degradedTooLong:
        'Questo disegno non ha spazio: accorciate il titolo, il luogo o l’indirizzo.',
      degradedHousehold: (name: string) =>
        `Il nome del nucleo «${name}» è troppo lungo per questo disegno: lo accorci o scelga un altro disegno.`,
      shortHint: 'Il messaggio completo è nella pagina dell’invito.',
      shortReset: 'Torna al testo automatico',
      printA5Help: 'Per l’A5, stampi da Chrome, Edge o Firefox: Safari non sa ruotare il foglio.',
      photoHint:
        'La foto resta in questo browser: EventSlide non la invia da nessuna parte e un altro dispositivo non la vedrà.',
      photoNotKept:
        'La foto non è stata salvata su questo dispositivo: sparirà quando lascia la pagina.',
      printButton: 'Stampa',
      previewLabel: 'Anteprima della cartolina',
      printPerHouseholdLegend: 'Cartoline per i nuclei',
      printPerHouseholdFailed: 'Non è stato possibile leggere la lista dei nuclei.',
      printPerHouseholdStale:
        'Non è stato possibile rileggere la lista dei nuclei: non è stato stampato nulla. Controlli la connessione e riprovi.',
      printHouseholdQrAlt: (name: string) => `Codice QR del link personale di ${name}`,
      printPerHousehold: 'Una cartolina per nucleo',
      printPerHouseholdHint: (households: number, sheets: number) =>
        `${households} ${households === 1 ? 'cartolina' : 'cartoline'} da stampare, su ${sheets} ${sheets === 1 ? 'foglio' : 'fogli'}. Il nome del nucleo è sulla cartolina.`,
      printPerHouseholdPrivacy:
        'Il QR di ogni cartolina apre il link personale del suo nucleo: la consegni solo a quel nucleo. Il link segreto non è scritto in chiaro da nessuna parte.',
      printPerHouseholdPreview: 'L’anteprima mostra il primo foglio; la stampa li comprende tutti.',
      printHelp:
        'Nella finestra di stampa, scelga una scala del 100 % e nessun margine. L’indirizzo è stampato sulla cartolina: la consegni solo agli invitati che ha scelto.',
      lookTitle: 'L’aspetto',
      moreTitle: 'Indirizzo, messaggio e lingua',
      moreAddress: 'indirizzo',
      moreMessage: 'messaggio',
      photoNone: 'nessuna',
      photoChosen: 'foto scelta',
      colourMore: 'Altri colori',
      colourAll: 'Tutti i colori',
      sharePanelTitle: 'Condividi e stampa',
      entryShareSummary: 'Biglietto, immagine, e-mail, pagina dell’invitato',
      shareLocked: 'Aggiunga la data e attivi l’invito per poter condividere e stampare.',
      repliesSummary: (until: string | null, options: number) =>
        `${until === null ? 'Richieste' : `Richieste fino al ${until}`}\u00a0·\u00a0${options} ${options === 1 ? 'opzione' : 'opzioni'}`,
      fieldProblem: (field: string, message: string) => `${field}: ${message}`,
      practicalTitle: 'Informazioni pratiche',
      practicalNone: 'nessuna',
      practicalHint:
        'Quello che gli invitati chiedono spesso: come vestirsi, dove dormire, come arrivare. Al massimo sei blocchi, nell’ordine che preferisce.',
      practicalAdd: 'Aggiungi un blocco',
      practicalKinds: {
        dress: 'Abbigliamento',
        stay: 'Dove dormire',
        travel: 'Come arrivare, parcheggio',
        kids: 'Bambini',
        gifts: 'Lista nozze, colletta',
        other: 'Altro',
      },
      practicalTitleLabel: 'Titolo del blocco',
      practicalTextLabel: 'Testo',
      practicalUrlLabel: 'Link',
      practicalUrlHint: 'Facoltativo. Un indirizzo che inizia con https://',
      practicalUp: (name: string) => `Sposta su «${name}»`,
      practicalDown: (name: string) => `Sposta giù «${name}»`,
      practicalRemove: (name: string) => `Togli «${name}»`,
      practicalFull: 'Al massimo sei blocchi.',
      practicalWarning:
        'Questi blocchi li vede chiunque abbia il link, anche quando l’indirizzo è riservato a chi viene.',
      addressAfterReplyLabel: 'Mostra l’indirizzo solo a chi risponde «Ci sarò»',
      addressAfterReplyHint:
        'Il nome del luogo resta visibile. Quando le risposte sono chiuse, l’indirizzo è mostrato a tutti. L’e-mail e il biglietto stampato lo mantengono.',
      addressAfterReplyNeedsReplies: 'Attivi prima le risposte degli invitati.',
      repliesUnavailable: 'Impostazioni non caricate',
      statusOn: 'Invito attivo',
      statusOff: 'Invito disattivato',
      statusBarLabel: 'Link dell’invito',
      saving: 'Salvataggio…',
      savedAuto: 'Salvato',
      saveFailed: 'L’ultima modifica non è stata salvata.',
      saveRetry: 'Riprova',
      leaveWarning: 'Le modifiche all’invito non sono ancora salvate. Lasciare la pagina?',
      lockedTitle: 'Il suo invito non è ancora pronto',
      lockedStepDate: 'Aggiungere la data dell’evento',
      lockedStepActivate: 'Attivare l’invito',
      lockedDateFocus: 'Inserire la data',
      tabGuest: 'Pagina dell’invitato',
      guestStateLegend: 'Momento',
      guestStateUpcoming: 'Prima della festa',
      guestStateJoinable: 'Durante',
      guestStateOver: 'Dopo',
      guestHelp:
        'Ciò che vede un invitato che scansiona il codice QR o apre il link. La sera stessa, la pagina porta al muro delle foto.',
      guestOpen: 'Apri la pagina',
      guestCopy: 'Copia il link',
      guestPreviewLabel: 'Anteprima della pagina dell’invitato',
      previewEnlarge: 'Vedi l’anteprima a schermo intero',
      previewClose: 'Chiudi l’anteprima',
      lookLocked: 'Design, colore e foto si impostano qui non appena l’invito è pronto.',
    },
    image: {
      sameLook: 'Design, colore e foto si impostano nella schermata del biglietto, in «L’aspetto».',
      formatLegend: 'Formato',
      formatSquare: 'Quadrato',
      formatStory: 'Story',
      addressLegend: 'Indirizzo sull’immagine',
      addressLabel: 'Mostra l’indirizzo',
      addressHint:
        'Una story la vedono tutti i suoi follower: senza indirizzo, la vedrà solo chi ha il link.',
      textLabel: 'Testo che accompagna l’immagine',
      textNote: 'solo questa volta',
      share: 'Condividi',
      download: 'Scarica l’immagine',
      copy: 'Copia il testo',
      rendering: 'Preparazione dell’immagine…',
      copied: 'Testo copiato.',
      copiedBeforeShare: 'Testo copiato: lo incolli sotto l’immagine se l’app non lo ha preso.',
      copyFailed: 'Non è stato possibile copiare il testo: lo selezioni nel campo.',
      renderFailed: 'Non è stato possibile creare l’immagine su questo dispositivo.',
      retry: 'Riprova',
      revertText: 'Torna al testo automatico',
      downloaded: 'Immagine scaricata.',
      shareFailed: 'La condivisione non è riuscita: scarichi l’immagine e la invii dal telefono.',
      previewLabel: 'Anteprima dell’immagine',
      help: 'Sul telefono, «Condividi» apre WhatsApp, Instagram, Messaggi… con l’immagine e il testo. Il testo viene copiato anche, nel caso l’app lo dimentichi.',
      fileName: 'invito',
    },
    email: {
      subjectLabel: 'Oggetto',
      bodyLabel: 'Messaggio',
      bodyNote: 'solo questa volta',
      counter: (length: number, max: number) =>
        `Link mailto: ${length} / ${max} caratteri codificati`,
      counterCut: 'testo tagliato, la fine rimanda alla pagina',
      open: 'Apri nella mia posta',
      copy: 'Copia il testo',
      copied: 'Testo copiato.',
      copyFailed: 'Non è stato possibile copiare il testo: lo selezioni nel campo.',
      download: 'Scarica l’immagine',
      rendering: 'Preparazione dell’immagine…',
      renderFailed: 'Non è stato possibile creare l’immagine su questo dispositivo.',
      retry: 'Riprova',
      revertText: 'Torna al testo automatico',
      size: (kilobytes: number) => `${kilobytes} KB`,
      bccAdvice:
        'Metta gli invitati in copia nascosta (Ccn) perché non condividano i loro indirizzi tra loro. EventSlide non invia nulla e non conserva alcun indirizzo.',
      previewLabel: 'Anteprima del messaggio',
      previewHeader: 'Nuovo messaggio',
      previewTo: 'A',
      previewToValue: 'lei',
      previewBcc: 'Ccn',
      previewBccValue: 'i suoi invitati',
      attachmentNote: '(se la allegate)',
      fileName: 'invito',
    },
    card: {
      eyebrow: 'Invito',
      more: 'Tutti i dettagli nella pagina dell’invito.',
      link: (link: string) => `Info e muro fotografico: ${link}`,
      entry: 'Ingresso: Lei',
      hourLabel: 'Ora',
      placeLabel: 'Luogo',
      stubLine: 'Tutti i dettagli e, la sera stessa, il muro foto.',
      startLabel: 'Inizio',
      endLabel: 'Fine',
      storyTop: 'Lei è invitato/a',
      /* Spec 46 (Cahier Seyès): the words of the invitation cards. */
      subject: 'Oggetto:',
      replyBefore: 'Rispondere entro il',
      noted: 'Da segnare',
      stampVenez: 'Venite numerosi',
      stampFree: 'Gratis',
      programme: 'Programma:',
      forHousehold: 'Per: ',
      /* Spec 46 (Carnet de bal): the programme's title and the last line of the dance card. */
      eveningProgramme: 'Il programma della serata',
      dance: 'Il vostro ballo:',
      /* Spec 46 (Bocal and Cuvée): the jar's and the bottle's mentions. */
      jarOccasions:
        'Inaugurazione, Compleanno, Festa, Serata, Riunione, Pranzo, Cena, Brunch, Barbecue',
      jarDefault: 'Festa in casa',
      jarMadeOn: 'Messo in festa il',
      jarEatAt: 'Da consumare senza moderazione da',
      jarEatSoon: 'Da consumare senza moderazione presto',
      jarAddressSoon: 'l’indirizzo segue',
      jarContains: 'Contiene: amici',
      jarContainsMore: 'Contiene: amici e buonumore',
      jarComposition: 'Composizione:',
      jarDress: 'Abbigliamento consigliato:',
      jarAdvice: 'Consiglio del barattolo:',
      jarOpen: 'Da aprire senza aspettare:',
      cuveeCollar: 'Festeggiato in tenuta',
      cuveeVintage: 'Annata',
      cuveeAppellation: 'Denominazione Serata Controllata',
      cuveeContent: 'Tenore di bei momenti: 100\u00a0%',
      cuveeClean: 'Senza conservanti. Contiene risate.',
      cuveeTasting: 'Note di degustazione:',
      cuveeLater: 'Luogo e ora seguono.',
      dress: 'Abbigliamento: ',
      replyLink: 'Rispondere: ',
      detailsLink: 'Dettagli: ',
      infos: 'Info e muro foto',
      shareIntro: (title: string) => `${title}: Lei è invitato/a.`,
      mailHello: 'Buongiorno,',
      mailIntro: (title: string) => `${title}, e Lei è invitato/a.`,
      whenLabel: 'Quando',
      whereLabel: 'Dove',
      mailDetails: 'Tutti i dettagli e, la sera stessa, il muro foto della festa:',
      mailSubject: (title: string, day: string) => `Invito: ${title}, ${day}`,
      mailMore: '(il resto nella pagina dell’invito)',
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
      title: 'Ci sarà?',
      deadline: (day: string) => `Risponda entro il ${day}, grazie.`,
      yes: 'Vengo',
      maybe: 'Forse',
      no: 'Non posso',
      nameLabel: 'Il suo nome e cognome',
      namePlaceholder: 'Così chi organizza la riconosce',
      howManyLabel: 'In quanti sarete?',
      howManyHint: (max: number) => `lei compreso, al massimo ${max}`,
      adults: 'Adulti',
      people: 'Persone',
      kids: 'Bambini',
      kidsHint: 'sotto i 12 anni',
      less: 'Meno',
      more: 'Più',
      dietLabel: 'Allergie o dieta',
      dietHint: 'facoltativo, lo vede solo chi organizza',
      dietPlaceholder: 'Es. senza glutine',
      messageLabel: 'Due parole per chi organizza',
      optional: 'facoltativo',
      send: 'Invia la mia risposta',
      save: 'Salva le modifiche',
      cancel: 'Annulla',
      notice:
        'La sua risposta la vede solo chi organizza. Viene cancellata al più tardi due mesi dopo la festa (o dopo l’ultima modifica della sua data, se successiva). Può modificarla o eliminarla con il suo link.',
      showNameLabel: 'Mostra il mio nome agli altri invitati',
      mailLabel: 'Ricevere il mio link e le novità della festa per e-mail',
      mailAddressLabel: 'Il suo indirizzo e-mail',
      mailHint:
        'Le mandiamo subito un’e-mail con il suo link. Chi organizza non vede mai il suo indirizzo, e ogni e-mail permette di non riceverne più con un clic.',
      mailHeld: (masked: string) => `Le e-mail di questa festa vanno a ${masked}.`,
      mailChangeLabel: 'Un altro indirizzo',
      mailStopLabel: 'Non ricevere più e-mail per questa festa',
      recoverAsk: 'Ha già risposto? Riceva il suo link',
      recoverLabel: 'L’indirizzo e-mail che ha dato con la sua risposta',
      recoverSend: 'Inviami il link',
      recoverDone: 'Se questo indirizzo è stato dato con una risposta, parte un’e-mail.',
      recoverBusy: 'Troppe richieste al momento. Riprovi più tardi.',
      recoverFailed: 'Non è stato possibile inviare la richiesta. Riprovi.',
      recoverExpired: 'Questo link non è più valido. Ne chieda uno nuovo.',
      recoverOpenFailed: 'Non è stato possibile aprire il link: connessione non riuscita. Riprovi.',
      recoverRetry: 'Riprova',
      recoverEmpty: 'Inserisca l’indirizzo dato con la sua risposta.',
      mailSent: (masked: string) => `Un’e-mail con il suo link sta arrivando a ${masked}.`,
      noticeNames:
        'La sua risposta la vede chi organizza. Solo il suo nome (la prima parola del suo nome) può essere mostrato a chiunque abbia il link dell’invito, se spunta la casella. Viene cancellata al più tardi due mesi dopo la festa (o dopo l’ultima modifica della sua data, se successiva). Può modificarla o eliminarla con il suo link.',
      noticeCount:
        'La sua risposta la vede chi organizza. Il numero di persone che vengono è mostrato a chiunque abbia il link dell’invito. Viene cancellata al più tardi due mesi dopo la festa (o dopo l’ultima modifica della sua data, se successiva). Può modificarla o eliminarla con il suo link.',
      showNameShown: (first: string) => `Verrà mostrato: «${first}» (la prima parola del suo nome)`,
      recapShowName: 'Il suo nome è mostrato agli altri invitati',
      doneYes: (first: string) => `Segnato, ${first}`,
      doneMaybe: 'Segnato: forse',
      doneNo: (first: string) => `Peccato, ${first}`,
      maybeSub: 'Chi organizza conta su una risposta definitiva prima della festa.',
      noSub:
        'Chi organizza ha ricevuto la sua risposta. Può cambiare idea finché le risposte sono aperte.',
      recapYes: 'Viene',
      recapMaybe: 'Forse',
      person: { one: 'persona', other: 'persone' },
      child: { one: 'bambino', other: 'bambini' },
      recapKids: (count: number, label: string) => `di cui ${count} ${label}`,
      proofCountOne: '1 persona ha detto di sì',
      proofCount: (count: number) => `${count} persone hanno detto di sì`,
      proofNameOne: (name: string) => `${name} viene`,
      proofNames: (names: string) => `${names} vengono`,
      proofNamesAndOne: (names: string) => `${names} e 1 altro vengono`,
      proofNamesAndMany: (names: string, others: number) => `${names} e altri ${others} vengono`,
      recapNo: 'Non viene',
      recapDiet: (diet: string) => `Dieta: ${diet}`,
      recapMessage: (message: string) => `Le sue parole: ${message}`,
      edit: 'Modifica la mia risposta',
      delete: 'Elimina la mia risposta',
      deleteAsk: 'Eliminare la mia risposta?',
      deleteSub:
        'Chi organizza non la vedrà più. Potrà rispondere di nuovo finché le risposte sono aperte.',
      deleteYes: 'Sì, elimina',
      deleted: 'La sua risposta è stata eliminata.',
      linkTitle: 'Per modificare da un altro dispositivo',
      copy: 'Copia',
      copied: 'Link copiato',
      closedTitle: 'Le risposte sono chiuse',
      closedSub: 'Un cambiamento? Avvisi direttamente chi organizza.',
      earlier: (summary: string) => `Aveva risposto: ${summary}`,
      failed: 'Non è stato possibile inviare la risposta. Controlli la connessione e riprovi.',
      busy: 'In questo momento stanno rispondendo in tanti. Riprovi tra un attimo.',
      householdGreeting: (name: string) => `Buongiorno ${name}`,
      householdPlaces: (n: number) =>
        n === 1 ? 'Un posto riservato per lei' : `${n} posti riservati per lei`,
      householdFailed:
        'Non è stato possibile leggere il link del suo nucleo. Controlli la connessione e riprovi.',
      householdRetry: 'Riprova',
      householdIncomplete:
        'Questo link del nucleo è incompleto: probabilmente è stato tagliato lungo la strada. Lo copi per intero, oppure lo chieda all’organizzatore.',
      householdNotYours: 'Non è il suo nucleo?',
      replyNotYours: 'Non è la sua risposta?',
      olderReply: (name: string) =>
        `Questo dispositivo conserva anche una risposta salvata con il nome «${name}».`,
      olderReplyDelete: 'Elimina questa risposta',
      householdGone:
        'Questo link del nucleo non funziona più. Ne chieda uno nuovo all’organizzatore, oppure risponda qui sotto.',
      forgotten:
        'Questo dispositivo non trova più la sua risposta: è stata eliminata o il link è cambiato.',
      companionsLabel: 'Nomi di chi viene con lei',
      companionLabel: (n: number) => `Accompagnatore ${n}`,
      companionPlaceholder: 'Nome',
      you: 'Lei',
      personLabel: (n: number) => `Persona ${n}`,
      peopleLabel: 'Nomi e menu',
      firstNameLabel: 'Il suo nome',
      householdNameHint: (name: string) => `Senza nome, la risposta va a nome di ${name}.`,
      mealPick: 'Scegli un menu',
      myMeal: 'Il suo menu',
      mealsLabel: 'Menu',
      mealFor: (who: string) => `Menu di ${who}`,
      personFallback: (n: number) => `Persona ${n}`,
      answerPick: 'Scegli',
      recapCompanions: (names: string) => `Con lei: ${names}`,
      recapMeals: (meals: string) => `Menu: ${meals}`,
      recapAnswer: (label: string, value: string) => `${label}: ${value}`,
      recapAsked: (question: string, value: string) => `${question} ${value}`,
      momentsLabel: 'A quali momenti ci sarà?',
      momentsHint: 'almeno uno',
      recapMoments: (moments: string) => `Momenti: ${moments}`,
      momentsGone: 'Il momento che aveva scelto non esiste più: ne scelga uno.',
      fullTitle: 'È al completo',
      fullSub:
        'Non ci sono più posti. Può iscriversi alla lista d’attesa: chi organizza la avvisa se si libera un posto.',
      waitlistJoin: 'Iscrivimi alla lista d’attesa',
      doneWaitlist: 'È nella lista d’attesa',
      waitlistSub:
        'Chi organizza la avvisa se si libera un posto. Può cambiare idea finché le risposte sono aperte.',
      recapWaitlist: 'Nella lista d’attesa',
      limitedPlaces: 'I posti sono limitati.',
      stayWaitlist: 'Resta nella lista d’attesa finché chi organizza non la fa passare.',
      stayWaitlistChoice: 'Resta nella lista d’attesa',
      trap: 'Lasci vuoto questo campo',
      tooLarge: 'La sua risposta è troppo lunga per essere inviata. Accorci i testi.',
    },
    host: {
      absentNote: 'Lascia che chi non può venire scriva un messaggio nel libro degli ospiti',
      absentNoteHint:
        'Un invitato che risponde di no può lasciare un messaggio, che passa dalla moderazione del libro degli ospiti. Il libro degli ospiti deve essere aperto.',
      title: 'Risposte degli invitati',
      stateOff: 'Non richieste',
      stateOpen: 'Richieste',
      stateClosed: 'Chiuse',
      needsInvite:
        'Salvi prima l’invito (titolo e data): le risposte si chiedono sulla sua pagina.',
      askLabel: 'Chiedere una risposta',
      askHint: 'Il blocco «Ci sarà?» compare sulla pagina dell’invito.',
      deadlineLabel: 'Scadenza',
      deadlineHint:
        'Mostrata agli invitati. Le risposte restano aperte fino alla fine di quel giorno, poi si chiudono: cambi la data per riaprirle.',
      deadlineClear: 'Togliere la scadenza',
      closeAction: 'Chiudere le risposte',
      reopenAction: 'Riaprire le risposte',
      closedNote: 'Chiuse: la pagina dell’invito dice «Le risposte sono chiuse».',
      closesOn: (date: string) =>
        `Senza scadenza, le risposte si chiudono all’inizio della festa, il ${date}.`,
      erasedOn: (date: string) => `Le risposte verranno cancellate il ${date}.`,
      offNote: 'Gli invitati vedono il biglietto senza modulo di risposta.',
      presetPartyNote: 'forse, numero di persone',
      presetWeddingNote: 'menu, nomi',
      presetCustomNote: 'le sue scelte',
      essentialsTitle: 'L’essenziale',
      moreOptionsTitle: 'Altre opzioni',
      groupMeals: 'Pasti e accompagnatori',
      groupPlaces: 'Posti e visibilità',
      groupAbsent: 'Messaggio degli assenti',
      groupData: 'I suoi dati e quelli degli invitati',
      summaryCompanions: 'nomi',
      summaryMeals: (count: number) => `${count} menu`,
      summaryNone: 'no',
      summaryOneMoment: 'uno solo',
      summaryNoLimit: 'senza limite',
      summaryPlaces: (count: number) => `${count} ${count === 1 ? 'posto' : 'posti'}`,
      summaryNothingShown: 'niente di visibile',
      summaryCountShown: 'numero visibile',
      summaryNamesShown: 'nomi visibili',
      summaryYes: 'sì',
      summaryNo: 'no',
      summaryMore: 'per saperne di più',
      presetLabel: 'Tipo di festa',
      presetParty: 'Festa',
      presetWedding: 'Matrimonio',
      presetCustom: 'Su misura',
      presetHint:
        'Un matrimonio non propone «Forse», accetta 6 persone per risposta e chiede il nome degli accompagnatori; una festa, il contrario.',
      maybeLabel: 'Proporre «Forse»',
      maybeHint: 'Comodo per un compleanno, spesso tolto per un matrimonio.',
      sizeLabel: 'Numero di persone',
      sizeHint: 'L’invitato dice quanti vengono, lui compreso.',
      sizeMax: 'Al massimo',
      sizeUnit: 'per risposta',
      sizeRange: (min: number, max: number) => `Tra ${min} e ${max}`,
      kidsLabel: 'Contare i bambini a parte',
      kidsHint: 'Utile per il catering e i menu per bambini.',
      dietLabel: 'Allergie e diete',
      dietHint:
        'Testo libero facoltativo. Dato sulla salute: lo vede solo lei, cancellato con le risposte.',
      saving: 'Salvataggio…',
      saved: 'Salvato',
      retry: 'Riprova',
      loadFailed: 'Non è stato possibile caricare le impostazioni delle risposte.',
      fewTitle: 'Perché si chiede così poco',
      few: 'Nome e risposta bastano. Ogni campo in più fa perdere risposte: le domande vengono dopo il «sì», sulla stessa schermata.',
      noContactTitle: 'Nessun indirizzo, nessun numero',
      noContact:
        'EventSlide non invia e-mail né SMS. L’invitato tiene il suo link privato; il sollecito lo fa lei dalle sue app.',
      erasedTitle: 'Cancellate dopo la festa',
      erased:
        'Le risposte spariscono 30 giorni dopo la chiusura della serata, o 60 giorni dopo il suo inizio (o dopo l’ultima modifica della sua data, se successiva). Le esporti prima.',
      previewName: 'Camille',
      archived: 'L’evento è archiviato: le impostazioni non possono più cambiare.',
      openUntil: (day: string) => `Risposte aperte fino al ${day} incluso.`,
      closedByDate: 'Chiuse dalla scadenza: la cambi per riaprire le risposte.',
      reopenNeedsDate: 'La scadenza è passata: la cambi per poter riaprire.',
      stateFull: 'Al completo',
      companionsLabel: 'Nomi degli accompagnatori',
      companionsHint: 'L’invitato scrive il nome di ogni persona che viene con lui.',
      companionsNeedSize:
        'I nomi si chiedono per ogni persona oltre all’invitato: attivi anche il numero di persone.',
      visibilityLabel: 'Chi viene',
      visibilityHint:
        'Ciò che la pagina dell’invito dice delle risposte, a chiunque abbia il link. Mai i «no», i «forse», i messaggi né le diete. In una festa piccola, il numero può rivelare la risposta di una sola persona. Uscire da «nomi» toglie le caselle spuntate: gli invitati dovranno spuntare di nuovo.',
      visibilityOff: 'Niente',
      visibilityCount: 'Il numero di persone che vengono',
      visibilityNames: 'Il numero e i nomi di chi accetta',
      mealsLabel: 'Menu a scelta',
      mealsHint: 'Un menu a persona, chiesto solo a chi viene.',
      mealsOptionsLabel: 'I menu',
      mealsOptionsHint: 'Uno per riga, da 2 a 6.',
      questionsTitle: 'Le sue domande',
      questionsHint:
        'Al massimo tre, poste a chi risponde «sì» o «forse». Togliere una domanda non cancella le risposte già date.',
      questionAdd: 'Aggiungi una domanda',
      questionLabelLabel: 'La domanda',
      questionKindLabel: 'Tipo di risposta',
      questionKindText: 'Testo libero',
      questionKindChoice: 'Scelta',
      questionOptionsLabel: 'Le scelte',
      questionOptionsHint: 'Una per riga, da 2 a 6.',
      questionRemove: (label: string) => `Togli la domanda «${label}»`,
      questionConfirm: 'Aggiungi la domanda',
      questionsFull: 'Al massimo tre domande.',
      momentsTitle: 'Più momenti',
      momentsHint:
        'Per esempio un brunch e una serata. Al massimo quattro. Ogni invitato spunta i momenti a cui ci sarà; un nucleo può essere invitato solo ad alcuni. Togliere un momento cancella le scelte degli invitati per quel momento.',
      momentAdd: 'Aggiungi un momento',
      momentLabelLabel: (n: number) => `Momento ${n}`,
      momentPlaceholder: 'Es. Brunch della domenica',
      momentRemove: (label: string) => `Togli il momento «${label}»`,
      momentsFull: 'Al massimo quattro momenti.',
      momentRemoveTitle: (label: string) => `Togliere il momento «${label}»?`,
      momentRemoveBody: (count: number) =>
        count === 0
          ? 'Nessuna risposta ha scelto questo momento. Per correggere un nome, rinomini il momento invece di toglierlo.'
          : `${count} ${count === 1 ? 'risposta ha scelto' : 'risposte hanno scelto'} questo momento e perderanno quella scelta. Per correggere un nome, rinomini il momento invece di toglierlo.`,
      momentRemoveUnknown:
        'Le risposte già date perderanno la scelta di questo momento. Per correggere un nome, rinomini il momento invece di toglierlo.',
      momentRemoveYes: 'Togli il momento',
      momentDayLabel: 'Giorno',
      momentDaySame: 'Il giorno della festa',
      momentDayAfter: (n: number) => (n === 1 ? 'Il giorno dopo' : `${n} giorni dopo`),
      momentTimeLabel: 'Ora',
      momentPlaceLabel: 'Luogo',
      momentPlaceHint: 'Il nome del luogo, visibile a tutti gli invitati.',
      capacityLabel: 'Posti limitati',
      capacityHint:
        'Oltre il numero di persone fissato, un «sì» va nella lista d’attesa e lo promuove lei a mano. Ciò che aggiunge lei non è limitato.',
      capacityField: 'Persone al massimo',
      capacityFieldHint: 'da 1 a 2000, bambini compresi',
      presetConfirmTitle: 'Sostituire le impostazioni?',
      presetConfirm: (kind: string) =>
        `Le sue scelte su «Forse», numero di persone, bambini e nomi degli accompagnatori saranno sostituite da quelle di ${kind}.`,
      presetConfirmYes: 'Sostituisci',
      presetKindParty: 'una festa',
      presetKindWedding: 'un matrimonio',
    },
    /** The host's replies page (spec 30, lot 1). */
    absent: {
      offer: 'Lasciare un messaggio nel libro degli ospiti',
      title: 'Un messaggio nel libro degli ospiti',
      hint: 'Il Suo messaggio è firmato con il Suo nome e passa dalla moderazione dell’evento prima di essere letto.',
      label: 'Il Suo messaggio',
      signatureLabel: 'Firma',
      signatureHint:
        'Il Suo nome, che può cambiare. Svuoti il campo per firmare «Un ospite che non ha potuto venire».',
      anonymous: 'Un ospite che non ha potuto venire',
      send: 'Invia il mio messaggio',
      sent: 'Grazie, il Suo messaggio è stato inviato.',
      sentSub: 'L’organizzatore lo leggerà.',
      unavailable: 'Il libro degli ospiti non accetta messaggi al momento.',
      already: 'Ha già lasciato un messaggio.',
    },
    digest: {
      label: 'Ricevere un riepilogo via e-mail (al massimo uno al giorno)',
      hint: 'Solo cifre, mai il nome di un ospite.',
      offByAccount: 'Ha disattivato le e-mail delle risposte in Sicurezza ed e-mail.',
      failed: 'Non è stato possibile salvare la scelta. Riprovi tra un momento.',
    },
    push: {
      // What the service worker shows (it has no locale table of its own: `lib/push/pushNotice.ts` holds the
      // same words, and a test holds the two together).
      noticeOne: 'Una nuova risposta',
      noticeMany: (count: number) => `${count} nuove risposte`,
      noticeSome: 'Nuove risposte',
      label: 'Notifica del browser',
      hint: 'Questo browser La avvisa quando arrivano risposte, senza dire chi ha risposto né cosa.',
      unsupported: 'Questo browser non può mostrare notifiche.',
      addToHomeScreen:
        'Su iPhone, aggiunga prima EventSlide alla schermata Home e lo apra dalla sua icona: le notifiche esistono solo nell’app installata.',
      denied:
        'Le notifiche sono bloccate per questo sito: le consenta nelle impostazioni del browser, poi torni qui.',
      failed: 'Non è stato possibile attivare la notifica. Riprovi tra un momento.',
      offFailed: 'Non è stato possibile disattivare la notifica. Riprovi tra un momento.',
    },
    list: {
      crumb: 'Risposte',
      title: 'Risposte',
      loadFailed: 'Impossibile caricare le risposte.',
      retry: 'Riprova',
      settings: 'Impostazioni',
      reply: { one: 'risposta', other: 'risposte', zero: 'risposte' },
      person: { one: 'persona', other: 'persone', zero: 'persone' },
      adult: { one: 'adulto', other: 'adulti', zero: 'adulti' },
      child: { one: 'bambino', other: 'bambini', zero: 'bambini' },
      expected: { one: 'persona attesa', other: 'persone attese', zero: 'persone attese' },
      line: { one: 'riga', other: 'righe', zero: 'righe' },
      menuNew: { one: 'nuova risposta', other: 'nuove risposte', zero: 'nuove risposte' },
      deadlineSub: (d: string) => `scadenza il ${d}`,
      closedSub: 'risposte chiuse',
      tilesLabel: 'I numeri',
      tileYes: 'Vengono',
      tileMaybe: 'Forse',
      tileNo: 'Non vengono',
      tileMaybeDetail: (replies: string, people: string) => `${replies} · ${people}`,
      adultsKids: (a: string, k: string) => `${a}, ${k}`,
      barSummary: (parts: string) => `Ripartizione delle risposte: ${parts}`,
      legendItem: (label: string, count: number, unit: string) => `${label}: ${count} ${unit}`,
      barUpTo: (n: number) => `, fino a ${n} con i «forse»`,
      tabsLabel: 'Filtra le risposte',
      tabAll: 'Tutte',
      tabYes: 'Vengono',
      tabMaybe: 'Forse',
      tabNo: 'Non vengono',
      searchLabel: 'Cerca un nome',
      add: 'Aggiungi una risposta',
      export: 'Esporta (foglio di calcolo)',
      colName: 'Nome',
      colAnswer: 'Risposta',
      colPeople: 'Pers.',
      colDiet: 'Dieta',
      colCompanions: 'Con',
      colMeals: 'Menu',
      colMessage: 'Nota',
      colReceived: 'Ricevuta',
      answerYes: 'Viene',
      answerMaybe: 'Forse',
      answerNo: 'Non viene',
      answerWaitlist: 'Lista d’attesa',
      none: '—',
      peopleKids: (a: number, k: number) => `${a} + ${k} bambini`,
      mealCount: (meal: string, count: number) => `${meal} × ${count}`,
      showMore: (n: number) => `Mostra le altre ${n}`,
      rowsOf: (s: number, t: number) => `${s} su ${t}.`,
      rowsAll: (n: number, w: string) =>
        `${n} ${w}. Una risposta ricevuta per telefono o di persona? «Aggiungi una risposta» sopra la tabella.`,
      noneHere: 'Nessuna risposta qui.',
      emptyTitle: 'Ancora nessuna risposta',
      emptyBody:
        'Le risposte compaiono qui non appena i suoi invitati rispondono, senza ricaricare la pagina.',
      emptyOff: 'Non chiede ancora risposte. Le attivi nelle impostazioni dell’invito.',
      detailPeople: 'Persone',
      detailDiet: 'Dieta',
      detailCompanions: 'Accompagnatori',
      detailMeals: 'Menu',
      detailShowName: 'Nome mostrato agli invitati',
      detailYes: 'Sì',
      detailMessage: 'Nota',
      detailReceived: 'Ricevuta',
      sourceOpen: 'link comune',
      sourceHost: 'inserita da lei',
      sourceHousehold: 'link del nucleo',
      receivedVia: (d: string, s: string) => `${d} · ${s}`,
      edit: 'Modifica',
      remove: 'Elimina',
      deleteNote:
        'Eliminare serve per i doppioni e le risposte per scherzo: il link comune non identifica nessuno. Il link privato dell’invitato smette allora di funzionare.',
      closeDetail: 'Chiudi',
      formAddTitle: 'Aggiungi una risposta',
      formEditTitle: 'Modifica la risposta',
      formHint:
        'Lo stesso modulo dell’invitato, compilato da lei: per una risposta ricevuta per telefono o di persona. I limiti di posti non la fermano.',
      formName: 'Nome',
      formAnswer: 'Risposta',
      formAdults: 'Adulti',
      formKids: 'Bambini',
      formDiet: 'Dieta o allergia',
      formCompanion: (n: number) => `Accompagnatore ${n}`,
      formMeal: (who: string) => `Menu di ${who}`,
      formQuestionNone: '—',
      formMessage: 'Nota',
      formSave: 'Salva',
      formSaving: 'Salvataggio…',
      deleteTitle: (n: string) => `Eliminare la risposta di ${n}?`,
      deleteBody: 'Scompare dall’elenco e dai numeri. Questa azione è definitiva.',
      deleteYes: 'Elimina',
      latestTitle: 'Ultime risposte',
      latestYes: (n: string) => `${n} viene`,
      latestYesMany: (n: string, p: number) => `${n} viene con ${p} persone`,
      latestMaybe: (n: string) => `${n} forse viene`,
      latestNo: (n: string) => `${n} non viene`,
      notifyTitle: 'Essere avvisati',
      notifyApp: 'Indicatore nell’app',
      notifyAppHint: 'Il numero di nuove risposte, sulla voce «Risposte» del menu dell’evento.',
      notifyLive: 'Tabella in diretta',
      notifyLiveHint: 'Finché è aperta, si aggiorna da sola a ogni risposta.',
      notifyNoEmail: 'L’istanza non invia e-mail agli invitati.',
      mailToggleLabel: 'Proponi agli invitati di ricevere e-mail',
      mailToggleHint:
        'Nel modulo di risposta compare una casella. Non vede mai gli indirizzi, solo quanti invitati ne hanno indicato uno.',
      mailCountNone: 'Nessun invitato ha chiesto di ricevere le novità per e-mail.',
      mailCountOne: '1 invitato riceverà le novità per e-mail.',
      mailCount: (count: number) => `${count} invitati riceveranno le novità per e-mail.`,
      mailUnsentOne: '1 e-mail a un invitato non è potuta partire in tempo.',
      mailUnsent: (count: number) => `${count} e-mail a invitati non sono potute partire in tempo.`,
      mailIcon: 'Riceverà e-mail',
      mailFailed: 'La scelta non è stata salvata. Riprovi tra un momento.',
      catererTitle: 'Catering',
      catererHint: 'Cosa dirgli: chi viene, senza i «forse».',
      catererAdults: 'Adulti',
      catererKids: 'Bambini',
      catererMaybe: 'Forse (non contati)',
      catererMeals: 'Menu',
      catererNoMeals: 'Nessun menu scelto per ora.',
      catererDiets: 'Diete e allergie',
      catererPrivate: 'Dati sulla salute: li vede solo lei, mai sulla pagina degli invitati.',
      catererExport: 'Esporta per il catering (CSV)',
      catererPrint: 'Stampa l’elenco',
      printTitle: (event: string) => `Invitati che vengono · ${event}`,
      printConfidential: 'Documento riservato: contiene diete.',
      printTotals: (adults: number, kids: number) => `Adulti: ${adults} · Bambini: ${kids}`,
      printPeople: (n: number) => `Persone: ${n}`,
      colMoments: 'Momenti',
      detailMoments: 'Momenti',
      formMoments: 'Momenti',
      momentsTitle: 'Per momento',
      momentLine: (label: string, yes: string, maybe: string | null) =>
        `${label}: ${yes}${maybe === null ? '' : ` (+ ${maybe} con «forse»)`}`,
      catererMoments: 'Per momento',
      printMoments: 'Momenti',
      momentNoneLine: (people: string) => `Senza momento: ${people}`,
      formMomentsHint: 'almeno uno, per chi viene',
      tabWaitlist: 'Lista d’attesa',
      tileWaitlist: 'Lista d’attesa',
      promote: 'Promuovi',
      detailWaitlistHint: 'Nella lista d’attesa: questa risposta non conta nei posti.',
      promoteOver: (capacity: number) => `Questa promozione supera la capacità di ${capacity}.`,
      promoteAnyway: 'Promuovi comunque',
      promoteMail: 'Conferma e avvisa per e-mail',
      promoteMailAnyway: 'Conferma comunque e avvisa per e-mail',
      promoteMailHeld:
        'L’e-mail all’invitato partirà appena il limite di invii del giorno lo permetterà.',
      promoteMailUnsent:
        'Non è stato possibile inviare l’e-mail all’invitato. La risposta è comunque confermata.',
      overCapacity: (capacity: number) => `oltre la capacità di ${capacity}`,
      waitlistOrderHint: 'Dalla più vecchia alla più recente: promuova in quest’ordine.',
      tileNoReply: 'Senza risposta',
      tileNoReplyDetail: (households: string, places: number) => `${households} · ${places} posti`,
      household: { one: 'nucleo', other: 'nuclei', zero: 'nuclei' },
      guests: 'Lista degli invitati',
      detailHousehold: 'Nucleo',
      detailHouseholdNone: 'Nessun nucleo',
      detailHouseholdHint: 'Archivia questa risposta sotto un nucleo della sua lista.',
      detailHouseholdFile: 'Associa',
      detailHouseholdUnfile: 'Stacca',
    },
    households: {
      title: 'Lista degli invitati',
      backToReplies: 'Risposte',
      intro:
        'Facoltativo. Inserisca i suoi nuclei (un nome e un numero di posti, mai un indirizzo e-mail né un numero di telefono). Ogni nucleo riceve il suo link personale. EventSlide non invia nulla: solleciti dalle sue app.',
      loadFailed: 'Non è stato possibile caricare la lista.',
      retry: 'Riprova',
      summary: (households: number, places: number) =>
        `${households} ${households === 1 ? 'nucleo' : 'nuclei'} · ${places} ${places === 1 ? 'posto' : 'posti'}`,
      filtersLabel: 'Filtra la lista',
      filterAll: 'Tutti',
      filterPending: 'Senza risposta',
      filterAnswered: 'Hanno risposto',
      searchLabel: 'Cerca un nucleo',
      add: 'Aggiungi un nucleo',
      importList: 'Incolla una lista',
      remindAll: (n: number) => `Sollecita i ${n} senza risposta`,
      colMoments: 'Momenti',
      momentsAll: 'Tutti',
      formMoments: 'Momenti a cui è invitato',
      formMomentsHint: 'Per impostazione predefinita un nucleo è invitato a tutti i momenti.',
      colHousehold: 'Nucleo',
      colPlaces: 'Posti',
      colStatus: 'Risposta',
      colLink: 'Link personale',
      statusPending: 'Senza risposta',
      statusReminded: (date: string) => `Sollecitato il ${date}`,
      statusYes: (people: number) => `Viene · ${people}`,
      statusMaybe: (people: number) => `Forse · ${people}`,
      statusNo: 'Non viene',
      statusWaitlist: 'Lista d’attesa',
      copyLink: 'Copia il link',
      linkCopied: 'Link copiato.',
      copyFailed: (link: string) => `La copia non è riuscita. Copi il link a mano: ${link}`,
      edit: 'Modifica',
      remove: 'Elimina',
      rotate: 'Cambia il link',
      moreFor: (name: string) => `Altre azioni per ${name}`,
      viewReply: 'Vedi la risposta',
      noneHere: 'Nessun nucleo qui.',
      emptyTitle: 'Ancora nessun nucleo',
      emptyBody:
        'Aggiunga un nucleo, oppure incolli la sua lista in una volta: una riga per nucleo, «Famiglia Martin ; 4».',
      noInvite: 'Salvi prima l’invito: il link di ogni nucleo ne dipende.',
      noInviteLink: 'Apri l’invito',
      formAddTitle: 'Aggiungi un nucleo',
      formEditTitle: 'Modifica il nucleo',
      formHint: 'Un nome e il numero di posti che tiene per lui. Nient’altro.',
      formName: 'Nome del nucleo',
      formNamePlaceholder: 'Es. Famiglia Martin',
      formPlaces: 'Posti',
      formPlacesHint: 'da 1 a 10',
      formSave: 'Salva',
      formSaving: 'Salvataggio…',
      importTitle: 'Incolla una lista',
      importHint:
        'Una riga per nucleo: «Famiglia Martin ; 4». Va bene anche una lista copiata da un foglio di calcolo (il nome, una tabulazione, i posti). Senza numero, un nucleo ha un posto. Al massimo 300 righe.',
      importLabel: 'La sua lista',
      importPlaceholder: 'Famiglia Martin ; 4\nLea Durand ; 2',
      importSubmit: 'Aggiungi questi nuclei',
      importSending: 'Aggiunta…',
      importDone: (n: number) => (n === 1 ? '1 nucleo aggiunto.' : `${n} nuclei aggiunti.`),
      importNothing: 'Nessun nucleo da aggiungere.',
      importSkippedTitle: 'Righe tralasciate',
      importSkippedLine: (line: number, reason: string) => `Riga ${line}: ${reason}`,
      importReasons: {
        name: 'nome vuoto o di più di 80 caratteri',
        places: 'i posti vanno scritti con un numero da 1 a 10',
        duplicate: 'nome già presente nella lista',
      },
      importClose: 'Chiudi',
      deleteTitle: (name: string) => `Eliminare «${name}»?`,
      deleteBody:
        'Il nucleo esce dalla lista e il suo link smette di funzionare. La sua risposta, se ne ha data una, resta tra le risposte.',
      deleteYes: 'Elimina il nucleo',
      rotateTitle: (name: string) => `Cambiare il link di «${name}»?`,
      rotateBody:
        'Il vecchio link, e un biglietto stampato con esso, smette subito di funzionare. La risposta del nucleo resta.',
      rotateYes: 'Cambia il link',
      reminderTitle: 'Sollecito guidato',
      reminderClose: 'Chiudi il sollecito',
      reminderProgress: (i: number, n: number) => `${i} su ${n} senza risposta`,
      reminderMessageLabel: 'Messaggio',
      reminderEditable: 'modificabile',
      reminderWhatsapp: 'WhatsApp',
      reminderSms: 'SMS',
      reminderEmail: 'E-mail',
      reminderCopy: 'Copia',
      reminderCopied: 'Messaggio copiato.',
      reminderPrevious: 'Precedente',
      reminderNext: 'Successivo',
      reminderNote:
        'WhatsApp, SMS ed e-mail si aprono con il messaggio pronto: sceglie il contatto nella sua app. EventSlide non conosce né numeri né indirizzi.',
      reminderArchived: 'L’evento è archiviato: non è più possibile sollecitare.',
      reminderLoading: 'Caricamento dell’invito…',
      reminderInviteFailed: 'Non è stato possibile leggere l’invito.',
      reminderNoteMarked: 'La nota «sollecitato» viene salvata appena clicca su un canale.',
      reminderAllDone: 'Tutti hanno risposto.',
      reminderNoLink: 'Salvi prima l’invito: senza link non c’è nulla da inviare.',
      reminderNoteFailed: 'La nota «sollecitato» non è stata salvata.',
      reminderSubject: (title: string) => `Un piccolo promemoria: ${title}`,
      reminderMessage: (
        name: string,
        title: string,
        deadline: string | null,
        link: string | null,
      ) =>
        `Buongiorno ${name}, un piccolo promemoria: ${title}. Potete dirci se venite${deadline === null ? '' : ` entro il ${deadline}`}? Bastano due tocchi:${link === null ? '' : `\n${link}`}`,
    },
  },

  /** The evening’s one date (spec 54): the form of the settings and of the invitation. */
  eveningDate: {
    dayLabel: 'Data dell’evento',
    timeLabel: 'Ora',
    endLabel: 'Fine',
    zone: (zone: string) => `Fuso orario: ${zone}`,
    zoneChange: 'cambiare fuso orario',
    zoneLabel: 'Fuso orario',
    zoneHint:
      'Quello del luogo della festa. Gli orari inseriti restano invariati quando lo cambia.',
    save: 'Salva la data',
    saveAndTell: (n: number) =>
      n === 1 ? 'Salva e avvisa 1 invitato' : `Salva e avvisa ${n} invitati`,
    saved: 'La data è stata salvata.',
    willMail: (n: number) =>
      n === 1
        ? 'L’invitato che ha risposto lasciando l’e-mail riceverà «L’invito è cambiato», circa due ore dopo il salvataggio.'
        : `I ${n} invitati che hanno risposto lasciando l’e-mail riceveranno «L’invito è cambiato», circa due ore dopo il salvataggio.`,
    capReached:
      'Sono già partite tre e-mail di modifica: i suoi invitati non saranno avvisati. La pagina dell’invito mostrerà la nuova data.',
    nobodyPage: 'Nessuno sarà avvisato per e-mail. La pagina dell’invito mostrerà la nuova data.',
    nobody: 'Nessuno sarà avvisato per e-mail.',
    pastDate: 'Questa data è già passata: nessuno sarà avvisato per e-mail.',
    willMailLater: (n: number, when: string) =>
      n === 1
        ? `L’invitato che ha risposto lasciando la sua e-mail riceverà «L’invito è cambiato» a partire dal ${when}.`
        : `I ${n} invitati che hanno risposto lasciando la loro e-mail riceveranno «L’invito è cambiato» a partire dal ${when}.`,
    tooClose:
      'La festa è troppo vicina: l’e-mail non arriverebbe in tempo, quindi nessuno sarà avvisato.',
    noticeUnknown: 'Non è possibile sapere se i suoi invitati saranno avvisati per e-mail.',
    openStays: (when: string) =>
      `L’apertura resta programmata il ${when}. Non segue la data dell’evento.`,
    closeStays: (when: string) =>
      `La fine resta programmata il ${when}. Non segue la data dell’evento.`,
    deadlineClosed: (day: string) =>
      `Le risposte sono chiuse dalla scadenza, il ${day}. Cambiare la data non le riapre.`,
    deadlineAfter: (day: string) =>
      `La scadenza per rispondere, il ${day}, non si sposta. Non precede più la festa: le risposte si chiuderanno all’inizio della festa.`,
    deadlineStays: (day: string) => `La scadenza per rispondere resta il ${day}.`,
    seeReplies: 'Vedi le risposte',
    removeWhileOn: 'L’invito è attivo: lo disattivi prima di togliere la data.',
    leaveWarning: 'La data dell’evento non è salvata. Lasciare la pagina?',
    noDate: 'Nessuna data',
  },

  /* The preparation checklist of a draft (spec 38). */
  preparation: {
    title: 'Preparare la serata',
    eyebrowLate: 'È l’ora',
    next: 'Prossimo passo',
    continue: 'Continua',
    seeAll: 'Vedi tutta la preparazione',
    otherSteps: 'Altri passi',
    why: {
      schedule: 'La data regola il resto: inviti, apertura e chiusura automatiche.',
      appearance: 'Colori, atmosfera e logo: ciò che vedranno gli ospiti e la sala.',
      moderation: 'Decida se le foto passano da lei prima di arrivare sullo schermo.',
      invitations:
        'Luogo, messaggio di benvenuto e risposte online. I suoi ospiti ricevono l’invito settimane prima.',
      rsvps: 'Sapere chi viene, le diete, i menù. Si apre con l’invito.',
      print: 'Il codice QR da mettere sui tavoli, pronto da stampare.',
      rehearsal: 'Una vera foto sul vero percorso, poi cancellata.',
      moderator: 'Qualcuno che approvi le foto mentre lei balla.',
    },
    from: (date: string) => `dal ${date}`,
    partial: 'muro aperto · foto da inviare',
    daysUntil: (days: number) =>
      days === 0 ? 'oggi' : days === 1 ? 'domani' : `tra ${days} giorni`,
    firstEvent: {
      hint: 'Tre tempi per essere pronti il giorno dell’evento.',
      essentials: 'L’essenziale: la data, l’aspetto e chi vede le foto per primo.',
      invite: 'Invitare: l’invito, poi le risposte, qualche settimana prima.',
      dayOf:
        'Il giorno dell’evento: i biglietti da stampare, la prova generale e i moderatori, la settimana prima.',
    },
    count: (done: number, total: number) => `${done} su ${total}`,
    lines: {
      schedule: 'Data dell’evento',
      appearance: 'Aspetto',
      moderation: 'Chi vede le foto per primo',
      invitations: 'Inviti',
      rsvps: 'Risposte',
      print: 'Segnaposto e locandina',
      rehearsal: 'Prova il mio evento',
      moderator: 'Moderatori',
    },
    pageIntro:
      'Tutto ciò che si fa prima dell’arrivo degli ospiti. L’elenco si spunta da solo quando è fatto; non invia nulla a nessuno.',
    groups: {
      essentials: 'L’essenziale',
      invite: 'Invitare',
      dayOf: 'Il giorno dell’evento',
    },
    groupNow: 'consigliato adesso',
    groupDone: 'fatto',
    fold: 'Richiudere ciò che è fatto',
    unfold: 'Aprire ciò che è fatto',
    others: 'Altre pagine',
    go: {
      schedule: 'Scegliere la data',
      appearance: 'Scegliere l’aspetto',
      moderation: 'Scegliere l’impostazione',
      invitations: 'Creare l’invito',
      rsvps: 'Vedere le risposte',
      print: 'Stampare',
      rehearsal: 'Fare la prova',
      moderator: 'Invitare',
    },
    edit: 'Modificare',
    resume: 'Riprendere',
    chosen: {
      appearance: (name: string) => `Atmosfera ${name}`,
      moderationManual: 'Lei approva ogni foto prima dello schermo',
      moderationAuto: 'Le foto arrivano sullo schermo senza approvazione',
      invitationOn: 'Invito attivato',
      invitationDeclined: 'Nessun invito per questo evento',
      rsvps: 'Ci sono ospiti nell’elenco o hanno risposto',
      doneOn: (when: string) => `Fatto il ${when}`,
    },
    chips: {
      wallOpen: 'Muro aperto',
      wallNotYet: 'Muro non ancora aperto',
      photoSeen: 'Foto di prova vista sul muro',
      photoNotYet: 'Foto di prova non ancora vista',
    },
    byTemplate: 'impostato dal modello, da controllare se serve',
    byTemplateLead: 'Impostato dal modello, da controllare se serve:',
    undo: 'Annullare questa scelta',
    liveNote: 'L’evento è aperto: l’elenco è da leggere e non si modifica più qui.',
    barTodo: (count: string, line: string) => `${count} · ${line}: da fare`,
    barDone: (count: string, line: string) => `${count} · ${line}: fatto`,
    barLabel: 'Questo passo dell’elenco',
    barNext: 'Poi:',
    optional: 'Facoltativo',
    done: 'Fatto',
    loading: 'Caricamento della preparazione…',
    keepAppearance: 'Tenere questo',
    keepModeration: 'Tenere questa impostazione',
    noInvitation: 'Nessun invito',
    allReady: 'Tutto è pronto per la sua serata',
    review: 'Rivedere la preparazione',
    remaining: (count: number) =>
      count === 1 ? 'Resta 1 cosa da verificare' : `Restano ${count} cose da verificare`,
    testLink: 'Prova il mio evento',
    wallBanner: 'Modalità preparazione: gli ospiti non possono ancora inviare foto',
    testPill: 'Prova',
    test: {
      title: 'Prova il mio evento',
      intro:
        'Una prova generale: una vera foto di prova percorre il vero percorso (codice QR, moderazione, schermo) e poi viene cancellata senza lasciare traccia.',
      unavailable: 'La prova è possibile solo per un evento in preparazione o aperto.',
      back: 'Torna all’evento',
      moderatorOnly: 'La prova è riservata a chi organizza l’evento.',
      starting: 'Preparazione della prova…',
      stepName: (n: number) => `Passo ${n}`,
      wallTitle: 'Apra lo schermo su un monitor',
      wallSeen: 'Lo schermo è aperto su un monitor.',
      wallOpen: 'Apri lo schermo',
      wallCopy: 'Copia il link dello schermo',
      wallCopied: 'Link dello schermo copiato',
      wallPhoneHint:
        'Un telefono non è lo schermo: invii questo link al computer che farà da schermo.',
      wallNeedsTest:
        'Lo schermo di un evento in preparazione si apre solo durante una prova: la avvii prima.',
      liveAutoWarning:
        'Il suo evento è aperto e la moderazione è automatica: la foto di prova comparirà sullo schermo pubblico, davanti a tutti, finché non ha finito.',
      sendTitle: 'Invii una foto con il suo telefono',
      start: 'Avvia la prova',
      restart: 'Ricomincia',
      scan: 'Inquadri questo codice con il suo telefono.',
      openOnPhone: 'Apri il link per gli ospiti su questo telefono',
      copyInvite: 'Copia il link per gli ospiti',
      inviteCopied: 'Link per gli ospiti copiato',
      privateWindow:
        'Nessun telefono a portata di mano? Apra questo link in una finestra privata o in un altro browser.',
      erasedNotice:
        'Questa foto è una prova. Verrà cancellata appena ha finito e non comparirà mai nell’album, nel libro né nelle statistiche.',
      validUntil: (when: string) => `Questo link è valido fino alle ${when}.`,
      qrLabel: 'Codice QR del link di prova',
      linkLost:
        'Una prova è in corso, ma il suo link viene mostrato una sola volta. Ricominci per ottenerne uno nuovo.',
      startLimited: (minutes: number) =>
        t.count(minutes, {
          one: `Troppe prove avviate. Riprovi tra ${t.number(minutes)} minuto.`,
          other: `Troppe prove avviate. Riprovi tra ${t.number(minutes)} minuti.`,
        }),
      moderationTitle: 'La guardi passare dalla moderazione',
      waitingPhoto: 'In attesa della sua foto…',
      pendingPhoto: 'La foto attende la sua decisione. È ciò che vedranno i suoi moderatori.',
      validate: 'Approva la foto di prova',
      publishedPhoto: 'È pubblicata.',
      autoPublished: 'La moderazione è automatica: la foto viene pubblicata subito.',
      rejectedPhoto: 'L’ha rifiutata. La prova si ferma qui: non arriverà sullo schermo.',
      lookTitle: 'Guardi lo schermo',
      needWall: 'Apra prima lo schermo.',
      notYetOnWall: 'La foto non è ancora sullo schermo.',
      onWall: 'La sua foto è sullo schermo. La vede?',
      yes: 'Sì, tutto funziona',
      no: 'No, non la vedo',
      causesTitle: 'Le cause più comuni',
      causeOtherEvent: 'Lo schermo è aperto su un altro evento.',
      causeSleeping: 'La scheda dello schermo è in pausa: la porti in primo piano un attimo.',
      causeBlocker: 'Un blocco dei contenuti impedisce allo schermo di aggiornarsi.',
      abandon: 'Cancella e rinuncia',
      eraseTest: 'Cancella la prova',
      newLink: 'Nuovo link',
      finished:
        'Prova terminata. La foto di prova è cancellata: non ne resta traccia nell’album, nel libro né nelle statistiche.',
      abandoned: 'Prova abbandonata. La foto di prova è cancellata.',
    },
    guest: {
      banner: 'Foto di prova: sarà cancellata',
      title: 'Invii la sua foto di prova',
      intro: 'Scelga una foto. Arriverà sullo schermo dell’evento e poi verrà cancellata.',
      pick: 'Scegli una foto',
      sending: 'Invio in corso…',
      sent: 'Foto inviata. Guardi lo schermo di chi organizza la prova: può chiudere questa pagina.',
      joining: 'Apertura della prova…',
      noLink: 'Per fare la prova, inquadri con questo telefono il codice QR della pagina di prova.',
      retry: 'Riprova',
    },
  },

  eventMenu: {
    label: 'Menu della festa',
    tabBar: 'Navigazione della festa',
    /** The workshops' button that opens the whole menu (spec 54). */
    open: 'Menu',
    home: 'Home',
    /** Beside the moment the event is in. */
    current: 'adesso',
    moments: {
      before: 'Preparare',
      during: 'Durante la festa',
      after: 'Dopo la festa',
    },
    /** The phone's tab bar, where four words share one line. */
    momentsShort: {
      before: 'Preparare',
      during: 'Festa',
      after: 'Dopo',
    },
    momentIntros: {
      before: 'Ciò che si prepara prima dell’arrivo degli invitati.',
      during: 'Ciò che succede durante la festa.',
      after: 'Ciò che resta della festa.',
    },
    /** Beside an entry whose line of the preparation is done (read out, never alone). */
    prepared: 'fatto',
    sections: {
      appearance: 'Aspetto',
      access: 'QR code e link',
      print: 'Segnaposto e locandina',
      rehearsal: 'Prova il mio evento',
      invitations: 'Inviti',
      rsvps: 'Risposte',
      missions: 'Missioni fotografiche',
      moderators: 'Moderatori',
      moderation: 'Moderazione',
      wall: 'Schermo della sala',
      remote: 'Telecomando dello schermo',
      announcements: 'Annunci',
      challenge: 'Sfida a tempo',
      guestbook: 'Libro degli ospiti',
      reveal: 'Rivelazione',
      telegram: 'Telegram',
      guests: 'Invitati',
      album: 'Album da scaricare',
      bestOf: 'Best-of',
      book: 'Fotolibro',
      share: 'Condividi l’album',
      stats: 'Statistiche',
      settings: 'Impostazioni',
    },
    /** One line under each entry, on the lists of the moments' pages. */
    hints: {
      appearance: 'Atmosfera, colore e logo',
      access: 'Il codice, il link e il QR per entrare',
      print: 'Il QR code per i tavoli',
      rehearsal: 'Una vera foto, dall’inizio alla fine',
      invitations: 'L’invito e il suo link',
      rsvps: 'Chi viene, e quanti',
      missions: 'Idee di foto da realizzare',
      moderators: 'Moderare in più persone',
      moderation: 'Cosa arriva sullo schermo',
      wall: 'Da aprire sul proiettore',
      remote: 'Pausa, foto in evidenza, codice QR',
      announcements: 'Un messaggio per tutta la sala',
      challenge: 'Una sfida fotografica a tempo',
      guestbook: 'Le parole dei suoi invitati',
      reveal: 'Quando appaiono le foto',
      telegram: 'Il gruppo collegato alla festa',
      guests: 'Chi si è unito alla festa',
      album: 'Tutte le foto, in un file',
      bestOf: 'Le sue foto preferite',
      book: 'Un fotolibro da stampare',
      share: 'Un link per chi non c’era',
      stats: 'Chi ha pubblicato cosa, e quando',
      settings: 'Data e ora, chi vede le foto, schermo',
    },
    newTab: 'apre una nuova scheda',
    notHere: 'Questa pagina non esiste per questa festa.',
    /** A page only the organiser has, reached by a moderator at its address: a matter of right, not of existence. */
    ownerOnly: 'Questa pagina è riservata a chi organizza la festa.',
    backHome: 'Torna alla home della festa',
    albumTitle: 'L’album',
    albumIntro: 'Tutte le foto e i video pubblicati, in un file ZIP.',
    dangerTitle: 'Elimina la festa',
  },
  /* The photo book's own page (spec 26): the live preview beside the settings. */
  bookPage: {
    back: 'Torna all’evento',
    groupTexts: 'Testi',
    groupPrint: 'Stampa',
    groupNoTitle: 'Senza titolo',
    groupCoverBy: (name: string) => `foto di ${name}`,
    groupStyleSummary: (name: string, hint: string) => `${name} · ${hint}`,
    groupContentWords: {
      shownAuthors: 'nomi',
      shownCaptions: 'didascalie',
      shownGuestbook: 'libro degli ospiti',
      shownMissions: 'missioni',
      shownTimeline: 'curva della serata',
      shownHourFooter: 'ora in fondo alle pagine',
    },
    groupTextsSummary: (chapters: number, captions: number, dedication: boolean) =>
      `${dedication ? 'Una dedica' : 'Nessuna dedica'}, ${t.number(chapters)} ${chapters === 1 ? 'capitolo' : 'capitoli'}, ${t.number(captions)} ${captions === 1 ? 'didascalia' : 'didascalie'}`,
    groupTextsHint: 'La dedica, i nomi dei capitoli e le didascalie si scrivono pagina per pagina.',
    groupPrintScreen: 'PDF da guardare e inviare',
    groupPrintBoth: (preset: string) => `PDF da inviare e versione per la stampa (${preset})`,
    counts: (pages: number, photos: number) =>
      `${t.number(pages)} pagine, ${t.number(photos)} ${photos === 1 ? 'foto' : 'foto'}`,
    stripStart: 'Inizio',
    stripEnd: 'Fine',
    coverLegend: 'Copertina',
    previewLabel: 'Anteprima del libro',
    openHint: 'Scelga una foto o un testo per modificarlo.',
    previewNote: 'Anteprima: l’impaginazione finale si fa alla creazione.',
    summary: (pages: number, photos: number, style: string) =>
      `${t.count(pages, { one: `${t.number(pages)} pagina`, other: `${t.number(pages)} pagine` })} · ${t.count(photos, { one: `${t.number(photos)} foto`, other: `${t.number(photos)} foto` })} · stile ${style}`,
    refreshing: 'Aggiornamento dell’anteprima…',
    failed: 'Impossibile caricare l’anteprima.',
    retry: 'Riprova',
    empty:
      'Nessuna foto è ancora pubblicata. Il libro si fa con le foto pubblicate: ne pubblichi alcune dalla moderazione.',
    unsupported: 'Il fotolibro non è disponibile su questo server.',
    prev: 'Pagine precedenti',
    next: 'Pagine successive',
    cover: 'Copertina',
    inside: 'Interno della copertina',
    backCover: 'Quarta di copertina',
    pageNumber: (n: number) => `Pagina ${n}`,
    pageNumbers: (a: number, b: number) => `Pagine ${a} e ${b}`,
    pageList: 'Vai a una pagina',
    pageOf: (k: number, n: number) => `Pagina ${k} di ${n}`,
    spreadPosition: (k: number, n: number) => `Doppia pagina ${k} di ${n}`,
    backCoverPrintOnly: 'Quarta di copertina: solo nella versione per la stampa',
    stripLabel: 'Doppie pagine',
    stripItem: (label: string) => `Vai a: ${label}`,
    big: 'Sfoglia',
    queued: 'In attesa del suo turno…',
    running: 'Impaginazione del libro sul server…',
    workingNote: 'Il suo libro è in preparazione. Può lasciare la pagina: la aspetterà qui.',
  },

  bookEditor: {
    open: 'Modifica pagina per pagina',
    opening: 'Apertura della bozza…',
    gone: 'La bozza non esiste più.',
    goneBack: 'Torna al libro',
    noPhotoLeft: 'In questo libro non c’è più nessuna foto.',
    saved: 'Modifiche salvate',
    saving: 'Salvataggio…',
    textUnsaved: 'Testo non salvato',
    validateUnsaved: 'Un testo non è salvato: riprovi prima di creare il libro.',
    undo: 'Annulla',
    redo: 'Ripeti',
    undone: 'Modifica annullata.',
    redone: 'Modifica ripetuta.',
    browse: 'Sfoglia',
    validate: 'Crea il libro',
    editAgain: 'Modifica di nuovo',
    revert: 'Torna al libro automatico',
    revertTitle: 'Tornare al libro automatico?',
    revertHint:
      'La bozza e le sue modifiche vengono eliminate. Un PDF già pronto resta scaricabile.',
    changedElsewhere: 'Il libro è stato modificato altrove. Abbiamo ricaricato l’ultima versione.',
    badgeDraft: 'Bozza',
    badgeValidated: 'Convalidato · si stampa ciò che vede',
    proofTitle: 'Revisione del libro',
    proofIntro:
      'Rilegga il libro come sarà stampato. I punti rossi impediscono di crearlo, quelli gialli sono da controllare.',
    proofCounts: 'Esito dei controlli',
    tileRed: 'da correggere',
    tileYellow: 'da controllare',
    tileGreen: 'controlli riusciti',
    proofClear: 'Niente da correggere: può creare il libro.',
    groupRed: 'Da correggere prima di creare il libro',
    groupYellow: 'Da controllare',
    groupAcked: 'Lasciati così',
    newPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto è arrivata dopo la bozza: attende nel vassoio.`,
        other: `${t.number(count)} foto sono arrivate dopo la bozza: attendono nel vassoio.`,
      }),
    seePage: (page: number) => `Vai a pagina ${page}`,
    makeSmaller: 'Rimpicciolisci',
    changeLayout: 'Cambia impaginazione',
    leaveAsIs: 'Lascia così',
    checkAgain: 'Ricontrolla',
    dpiBlockTitle: 'Foto troppo piccola per questo posto',
    dpiBlockBody: (author: string, width: number, height: number, dpi: number) =>
      `${author} l’ha inviata a ${t.number(width)} × ${t.number(height)} px: ${t.number(Math.round(dpi))} dpi stampati qui, almeno 150.`,
    dpiWarnTitle: 'Foto un po’ sfocata in grande',
    dpiWarnBody: (author: string, dpi: number) =>
      `La foto di ${author} è a ${t.number(Math.round(dpi))} dpi qui: con 200 la stampa è nitida.`,
    overflowTitle: 'Un testo non ci sta',
    overflowBody: (name: string) => `${name} non sta nel suo spazio: lo accorci.`,
    emptyPageTitle: 'Pagina di testo vuota',
    emptyPageBody: 'Scriva qualcosa o la elimini.',
    captionNoBoxTitle: 'Didascalia non stampata',
    captionNoBoxBody: (author: string) =>
      `Questa impaginazione non ha spazio per la didascalia di ${author}.`,
    captionLongTitle: 'Didascalia troppo lunga',
    captionLongBody: (author: string) =>
      `La didascalia di ${author} sarà stampata più piccola delle altre.`,
    emojiDroppedTitle: 'Emoji non stampate',
    emojiDroppedBody: (count: number) =>
      count === 1
        ? 'Un testo perderà le sue emoji: il libro non le stampa.'
        : `${count} testi perderanno le loro emoji: il libro non le stampa.`,
    lettersDroppedTitle: 'Caratteri non stampati',
    lettersDroppedBody: (count: number) =>
      count === 1
        ? 'Un nome o un testo contiene caratteri che il libro non può stampare (arabo, ebraico o cinese, per esempio): verranno omessi.'
        : `${count} nomi o testi contengono caratteri che il libro non può stampare (arabo, ebraico o cinese, per esempio): verranno omessi.`,
    hostLettersBody: (name: string) =>
      `${name} contiene caratteri che il libro non può stampare (arabo, ebraico o cinese, per esempio): verranno rimossi.`,
    guestbookOutTitle: 'Messaggi del libro degli ospiti non stampati',
    guestbookOutBody: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} messaggio del libro degli ospiti non sta nel libro.`,
        other: `${t.number(count)} messaggi del libro degli ospiti non stanno nel libro.`,
      }),
    printTooLongTitle: 'Troppe pagine per la versione tipografia',
    printTooLongBody: (pages: number) =>
      `Con ${t.number(pages)} pagine, il libro non avrà la versione tipografia.`,
    otherTitle: 'Un punto da controllare',
    texts: {
      title: 'Il titolo',
      subtitle: 'Il sottotitolo',
      back: 'Il testo della quarta di copertina',
      thanksTitle: 'Il titolo dei ringraziamenti',
      endNote: 'La nota finale',
      dedication: 'La dedica',
      chapterTitle: (chapter: number) => `Il titolo del capitolo ${chapter}`,
      chapterSubtitle: (chapter: number) => `Il sottotitolo del capitolo ${chapter}`,
      dedicationSignature: 'La firma della dedica',
      textPageTitle: 'Il titolo di una pagina di testo',
      textPage: 'Il testo di una pagina aggiunta',
      mission: 'La consegna di una missione',
      programmeLabel: 'Il nome di un momento del programma dell’invito',
      programmePlace: 'Il luogo di un momento del programma dell’invito',
      other: 'Un testo',
    },
    editHint: 'Scelga una foto nel libro. Trascini una foto su un altro posto per scambiarle.',
    checkChip: (count: number) => `${t.number(count)} da controllare`,
    proofClose: 'Chiudi la rilettura',
    factCheckSee: 'Vedili',
    arrivalNotice:
      'Ora sta modificando questo libro. Le foto pubblicate in seguito non vi entrano da sole.',
    arrivalDismiss: 'Ho capito',
    openCover: 'Modifica la copertina',
    openText: 'Modifica questo testo',
    openPhoto: (name: string) => `Modifica la foto di ${name}`,
    photoHeading: 'Foto',
    fsEnter: 'Schermo intero',
    fsExit: 'Esci dallo schermo intero',
    fsModes: 'Modalità',
    fsEdit: 'Modifica',
    fsBrowse: 'Sfoglia',
    fsPages: 'Pagine',
    fsTools: 'Azioni sulla foto',
    fsCaption: 'Didascalia',
    fsLayout: 'Impaginazione',
    fsReplace: 'Sostituisci',
    fsSwap: 'Scambia',
    fsCrop: 'Ritaglia',
    fsEnlarge: 'Ingrandisci',
    fsShrink: 'Riduci',
    fsCover: 'Copertina',
    fsUncover: 'Non in copertina',
    fsRemove: 'Rimuovi',
    fsRemoveMission: 'Rimuovi missione',
    fsClose: 'Chiudi',
    fsMissions: 'Missioni rimosse',
    fsSwapping: 'Tocchi la foto con cui scambiarla.',
    closeSheet: 'Chiudi il pannello della foto',
    photoOf: (name: string) => `Foto di ${name}`,
    photoPage: (page: number) => `pagina ${page}`,
    photoHearts: (hearts: number) =>
      `${t.count(hearts, { one: `${t.number(hearts)} cuore`, other: `${t.number(hearts)} cuori` })}`,
    stripCover: 'Cop.',
    resolutionSharp: 'Nitida in stampa',
    resolutionWarn: 'Un po’ sfocata in grande',
    resolutionBlock: 'Troppo piccola per questo posto',
    replaceHint: 'Sostituisci: scelga una foto qui sotto.',
    moveHint: 'Scambia: tocchi la foto con cui scambiarla.',
    replaceBySwap: 'Tutte le sue foto sono già nel libro: tocchi quella con cui scambiarla.',
    replaceNothing: 'Tutte le sue foto sono già nel libro: nessuna può prendere questo posto.',
    cancel: 'Annulla',
    actions: 'Azioni',
    replace: 'Sostituisci…',
    move: 'Scambia con…',
    crop: 'Ritaglia',
    cover: 'Metti in copertina',
    uncover: 'Togli dalla copertina',
    remove: 'Togli dal libro',
    layoutHeading: (page: number) => `Impaginazione della pagina ${page}`,
    layouts: {
      full: 'Pagina intera',
      single: 'Foto singola con didascalia',
      bleedPage: 'Pagina al vivo',
      bleedSpread: 'Doppia pagina',
      twoStack: 'Due foto, una sopra l’altra',
      twoSide: 'Due foto affiancate',
      heroTwo: 'Una grande, due piccole',
      portraitHero: 'Una grande a sinistra, due a destra',
      threePortraits: 'Due a sinistra, una grande a destra',
      grid4: 'Quattro foto',
      grid4Portrait: 'Quattro ritratti',
      strip6: 'Sei foto',
      endpaper: 'Risguardo (opzione del libro)',
    },
    resetPage: 'Torna all’impaginazione automatica',
    optionPage: (label: string) => `Opzione del libro: ${label}`,
    optionWithdraw: 'Rimuovi',
    removeMission: 'Togli questa missione dal libro',
    missionsOut: 'Missioni tolte',
    restoreMission: 'Rimetti',
    photoButton: (name: string, level: 'block' | 'check' | null) =>
      `Foto di ${name}${level === 'block' ? ', da correggere' : level === 'check' ? ', da controllare' : ''}`,
    trayTitle: 'Foto fuori dal libro',
    trayClose: 'Chiudi le foto fuori dal libro',
    trayCount: (total: number) =>
      t.count(total, {
        one: `${t.number(total)} foto · ordinata per cuori`,
        other: `${t.number(total)} foto · ordinate per cuori`,
      }),
    trayHint: 'Tocchi una foto del libro, poi «Sostituisci…», per sceglierne una qui.',
    trayChoose: 'Tocchi la foto che prende il suo posto.',
    trayEmpty: 'Tutte le foto pubblicate sono nel libro.',
    trayMore: 'Mostra le successive',
    trayPhotoChoose: (position: number, total: number) =>
      `Metti la foto ${position} di ${total} al suo posto`,
    trayPhotoAlt: 'Foto fuori dal libro',
    settingsHeading: 'Impostazioni del libro',
    coverTitles: 'Modifica titolo e sottotitolo',
    settingsHint:
      'Stile, foto, nomi, libro degli ospiti, versione per la stampa. Nulla cambia finché non conferma.',
    settingsUnapplied: 'Impostazioni non ancora applicate.',
    settingsUnappliedSee: 'Vedile',
    settingsUnappliedValidate:
      'Le impostazioni scelte non sono applicate: il libro sarà creato senza.',
    settingsApply: 'Applica le impostazioni',
    settingsPending: 'Calcolo di ciò che cambia…',
    settingsConfirmTitle: 'Applicare queste impostazioni?',
    settingsConfirm: 'Applica',
    settingsKept: 'I suoi testi, le sue didascalie e le foto che ha tolto restano.',
    settingsPlanKept: 'L’impaginazione resta: cambia solo il disegno.',
    settingsRearranged: (pages: number) =>
      t.count(pages, {
        one: 'La pagina che ha sistemato a mano viene rifatta.',
        other: `${t.number(pages)} pagine che ha sistemato a mano vengono rifatte.`,
      }),
    settingsLostTitles: (chapters: string) =>
      `I titoli di capitolo che ha scritto vanno persi (capitoli ${chapters}).`,
    settingsNoUndo: 'I suoi gesti precedenti non potranno più essere annullati.',
    settingsApplied: 'Impostazioni applicate.',
    textsSaved: 'Modifica salvata.',
    txIntro:
      'Tutte le parole stampate nel libro, in un unico posto. Quello che è scritto in grigio è il testo automatico: scriva sopra per sostituirlo.',
    txCover: 'Copertina e titolo',
    txCount: (count: number) =>
      t.count(count, { one: 'un testo', other: `${t.number(count)} testi` }),
    txTitle: 'Titolo del libro',
    txSubtitle: 'Sottotitolo',
    txBack: 'Quarta di copertina',
    txAuto: 'Testo automatico',
    txProgramme: 'Dal programma',
    txMine: 'Il mio testo',
    txRestore: 'Ripristina',
    txFitOk: 'Sta nella pagina',
    txFitSmaller: 'Sta, più piccolo',
    txFitOver: 'Troppo lungo',
    txChapters: 'Titoli dei capitoli',
    txChapterTitle: (chapter: number) => `Titolo del capitolo ${t.number(chapter)}`,
    txChapterSubtitle: (chapter: number) => `Sottotitolo del capitolo ${t.number(chapter)}`,
    txDedication: 'Dedica',
    txDedicationMeta: 'pagina 2',
    txDedicationAdd: 'Aggiungi una dedica',
    txDedicationText: 'Dedica',
    txDedicationSignature: 'Firma',
    txDedicationRemove: 'Togli la dedica',
    txThanks: 'Ringraziamenti e fine',
    txThanksTitle: 'Titolo dei ringraziamenti',
    txEndNote: 'Parole finali',
    txPages: 'Pagine di testo aggiunte',
    txPagesNone: 'nessuna',
    txPageAdd: 'Aggiungi una pagina di testo',
    txPageTitle: 'Titolo della pagina',
    txPageText: 'Testo della pagina',
    txPageRemove: 'Togli questa pagina',
    txCaptions: 'Didascalie delle foto',
    txCaptionsOf: (printed: number, total: number) => `${t.number(printed)} su ${t.number(total)}`,
    txFilterAll: (count: number) => `Tutte (${t.number(count)})`,
    txFilterGuest: (count: number) => `Didascalia dell’ospite (${t.number(count)})`,
    txFilterOwn: (count: number) => `La mia didascalia (${t.number(count)})`,
    txFilterNone: (count: number) => `Senza didascalia (${t.number(count)})`,
    txCaptionPage: (page: number) => `pagina ${t.number(page)}`,
    txCaptionsEmpty: 'Nessuna foto nel libro.',
    txGuestbook: 'Libro degli ospiti',
    txGuestbookOff:
      'Il libro degli ospiti è disattivato nelle impostazioni: nessuna parola viene stampata.',
    txGuestbookLoading: 'Caricamento delle parole…',
    txGuestbookEmpty: 'Nessuna parola pubblicata nel libro degli ospiti.',
    txGuestbookNote:
      'Le parole degli ospiti sono stampate come le hanno scritte. Scelga quali entrano e quale diventa la citazione grande, non il loro testo.',
    txGuestbookCount: (inBook: number, total: number) =>
      `${t.number(inBook)} parole su ${t.number(total)} nel libro`,
    txGuestbookQuote: 'Come citazione',
    txGuestbookAnonymous: 'Un ospite',
    txGuestbookInclude: (name: string) => `Metti le parole di ${name} nel libro`,
    txGuestbookVoice: 'I messaggi vocali non vanno mai nel libro.',
    noticePageRefreshedTitle: 'Una pagina è stata rifatta',
    noticePageRefreshedBody:
      'Una foto di questa pagina non è più nell’album: il libro ha rifatto la pagina per colmare il vuoto.',
    noticePhotoRemovedTitle: 'Foto rimossa dall’album',
    noticePhotoRemovedBody:
      'Una foto ha lasciato l’album e quindi il libro. Il PDF già convalidato non è più aggiornato: lo convalidi di nuovo per rifarlo.',
    noticeCoverResetTitle: 'Copertina sostituita',
    noticeCoverResetBody:
      'La foto di copertina non è più nell’album: il libro ne ha scelta un’altra.',
    captionHeading: 'Didascalia nel libro',
    captionGuest: (name: string) => `Quella di ${name}`,
    captionNone: 'Nessuna',
    captionOwn: 'La mia',
    captionYours: 'La sua didascalia',
    captionFitOk: 'Sta nella pagina',
    captionFitSmaller: 'Sta, in corpo più piccolo',
    captionFitOver: 'Troppo lunga',
    captionOverHint: 'La accorci: il libro non si può creare con una didascalia che non sta.',
    captionCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    captionChanged: 'Didascalia salvata.',
    captionBlocked: (count: number) =>
      t.count(count, {
        one: 'Una didascalia è troppo lunga: la accorci per creare il libro.',
        other: `${t.number(count)} didascalie sono troppo lunghe: le accorci per creare il libro.`,
      }),
    captionSee: 'Vedi la didascalia',
    validateBlocked: (count: number) =>
      t.count(count, {
        one: 'Un punto rosso impedisce di creare il libro: lo corregga prima.',
        other: `${t.number(count)} punti rossi impediscono di creare il libro: li corregga prima.`,
      }),
    proofEditText: 'Modifica questo testo',
    captionNoBoxBodyOwn: 'Questa impaginazione non ha spazio per la sua didascalia.',
    captionLongBodyOwn: 'La sua didascalia sarà stampata più piccola delle altre.',
    removed: 'Foto tolta dal libro.',
    replaced: 'Foto sostituita.',
    swapped: 'Foto scambiate.',
    resized: 'Dimensione della foto cambiata.',
    coverSet: 'Copertina cambiata.',
    layoutSet: 'Impaginazione cambiata.',
    pageReset: 'Impaginazione automatica ripristinata.',
    missionRemoved: 'Missione tolta dal libro.',
    missionRestored: 'Missione rimessa nel libro.',
    cropped: 'Inquadratura salvata.',
    acked: 'Punto lasciato così.',
    unacked: 'Punto da controllare di nuovo.',
    cropTitle: 'Ritaglia la foto',
    cropHint: 'Trascini la foto e usi lo zoom per scegliere cosa appare nella pagina.',
    cropPicture:
      'Riquadro della pagina sulla foto: lo trascini oppure usi le frecce della tastiera',
    cropZoom: 'Zoom',
    cropPreview: 'Anteprima nella pagina',
    cropAuto: 'Inquadratura automatica',
    cropSave: 'Salva',
    validateTitle: 'Creare il libro?',
    validateIntro:
      'Il PDF è fatto con ciò che vede, pagina per pagina. Potrà ancora modificarlo dopo: verrà creata una nuova versione.',
    keepReading: 'Continua a rileggere',
    validateConfirm: 'Crea il PDF',
    factPages: 'Pagine',
    factPagesValue: (pages: number) => `${t.number(pages)}, più la copertina`,
    factPhotos: 'Foto',
    factStyle: 'Stile',
    factPrint: 'Versione tipografia',
    factPrintYes: 'sì (interno e copertina)',
    factPrintNo: 'no',
    factCheck: 'Da controllare',
    factCheckValue: (left: number, open: number) =>
      open > 0
        ? `${t.count(left, { one: `${t.number(left)} punto lasciato così`, other: `${t.number(left)} punti lasciati così` })}, ${t.number(open)} da rileggere`
        : t.count(left, {
            one: `${t.number(left)} punto lasciato così`,
            other: `${t.number(left)} punti lasciati così`,
          }),
    blockedFirst: (count: number, title: string, page: number | null) =>
      `${t.count(count, { one: `${t.number(count)} punto da correggere prima`, other: `${t.number(count)} punti da correggere prima` })}: ${title}${page === null ? '' : ` (pagina ${page})`}.`,
    requestsLeft: (left: number) =>
      left < 1
        ? 'Ha raggiunto il limite di libri per oggi.'
        : left === 1
          ? 'È l’ultimo libro che può creare oggi.'
          : `Oggi può ancora creare ${t.number(left)} libri.`,
    readBox: 'Ho riletto i testi, le didascalie e i nomi.',
    validatedAt: (
      kind: 'today' | 'yesterday' | 'on',
      day: string,
      time: string,
      version: number,
    ) => {
      const when =
        kind === 'today'
          ? `oggi alle ore ${time}`
          : kind === 'yesterday'
            ? `ieri alle ore ${time}`
            : `il ${day} alle ore ${time}`
      return `Libro convalidato ${when}\u00a0· versione ${t.number(version)}`
    },
    validatedBody: 'Ciò che vede è esattamente ciò che viene stampato. Il PDF è pronto.',
  },

  titles: {
    welcome: 'Evento creato',
    appearance: 'Aspetto dell’evento',
    print: 'Segnaposto e locandina',
    eventBook: 'Fotolibro',
    eventTest: 'Prova il mio evento',
    eventRemote: 'Telecomando dello schermo',
    guestTest: 'Foto di prova',
    join: 'Entri nella serata',
    upload: 'Invio di foto',
    feed: 'Foto della serata',
    wall: 'Schermo dell’evento',
    gallery: 'Album condiviso',
    guestInvite: 'Invito',
    guestMailStop: 'Non ricevere più e-mail',
    guestInviteHost: 'Inviti',
    rsvps: 'Risposte',
    rsvpGuests: 'Lista degli invitati',
    about: 'Informazioni',
    notFound: 'Pagina non trovata',
    login: 'Accesso',
    forgotPassword: 'Password dimenticata',
    resetPassword: 'Nuova password',
    signup: 'Creare un account',
    signupSent: 'Registrazione inviata',
    signupConfirm: 'Confermare il suo indirizzo',
    invitation: 'Invito',
    changePassword: 'Cambio della password',
    security: 'Sicurezza ed e-mail',
    deleteAccount: 'Elimina il mio account',
    dashboard: 'I suoi eventi',
    newEvent: 'Nuovo evento',
    event: 'Evento',
    eventAccess: 'QR code e link',
    eventMissions: 'Missioni fotografiche',
    eventModerators: 'Moderatori',
    eventAnnouncements: 'Annunci',
    eventChallenge: 'Sfida a tempo',
    eventGuestbook: 'Libro degli ospiti',
    eventReveal: 'Rivelazione',
    eventTelegram: 'Telegram',
    eventGuests: 'Invitati',
    eventAlbum: 'Album da scaricare',
    eventBestOf: 'Best-of',
    eventShare: 'Condividi l’album',
    eventBefore: 'Preparare la festa',
    eventDuring: 'Durante la festa',
    eventAfter: 'Dopo la festa',
    moderation: 'Moderazione',
    stats: 'Statistiche della serata',
    settings: 'Impostazioni dell’evento',
    customAmbiance: 'Atmosfera su misura',
    clientSpace: 'Area cliente',
    site: 'Console dell’operatore',
    siteClient: 'Cliente',
    siteAccounts: 'Account dell’istanza',
    siteAudit: 'Registro dell’istanza',
    siteStats: 'Statistiche dell’istanza',
    siteTakedown: 'Rimozione di contenuti',
    siteSignups: 'Iscrizioni',
    siteAnnouncements: 'Annunci agli ospitanti',
    feedback: 'La sua opinione',
    siteFeedback: 'Opinioni degli organizzatori',
  },
  /* ==== Spec 39: remove what has just appeared, in one gesture. Keep additions inside this block. ==== */
  /** The wall remote's page (spec 40): one column, a thumb, a room looking at the screen. */
  wallRemote: {
    title: 'Telecomando dello schermo',
    notLive: 'Il telecomando serve durante l’evento.',
    loadFailed: 'Non è stato possibile caricare il telecomando.',
    status: {
      running: 'Il muro scorre',
      pausedSince: (time: string) => `Il muro è in pausa dalle ${time}`,
      paused: 'Il muro è in pausa',
      featured: (author: string, left: string) =>
        `Foto di ${author} sullo schermo · ancora ${left}`,
      /** The part of the line that does not tick: what a screen reader is told, once. */
      featuredNow: (author: string) => `Foto di ${author} sullo schermo`,
      featuredNowUnknown: 'Una foto è sullo schermo',
      featuredUnknown: (left: string) => `Una foto è sullo schermo · ancora ${left}`,
      qrHidden: (time: string) => `Carta QR nascosta · torna alle ${time}`,
      qrHiddenUnknown: 'Carta QR nascosta',
      /** How many walls are open now: zero is its own sentence (French counts it as singular). */
      screens: (count: number) =>
        count === 0
          ? 'Nessuno schermo aperto: il telecomando per ora non comanda nulla.'
          : t.count(count, {
              one: '1 schermo aperto',
              other: `${t.number(count)} schermi aperti`,
            }),
    },
    left: (seconds: number) => {
      if (seconds < 60) return `${seconds} s`
      const rest = seconds % 60
      const minutes = Math.floor(seconds / 60)
      return rest === 0 ? `${minutes} min` : `${minutes} min ${String(rest).padStart(2, '0')} s`
    },
    pause: 'Metti in pausa tutti gli schermi',
    resume: 'Riprendi tutti gli schermi',
    pauseHint: 'Il muro resta in pausa finché non lo riprende. Gli annunci compaiono comunque.',
    resumeHint: 'Tocchi il pulsante per far ripartire il muro. Gli annunci compaiono comunque.',
    gridHint: 'Tocchi una foto per toglierla dallo schermo o metterla in evidenza.',
    gridHintBeforeReveal:
      'Queste foto sono tenute per la rivelazione. Tocchi quella che non vuole mostrare.',
    photoGone: 'Questa foto non è più sullo schermo.',
    photoGoneBeforeReveal: 'Questa foto è già stata messa da parte.',
    openPhoto: (author: string, time: string) => `Foto di ${author}, inviata alle ${time}`,
    durationLegend: 'Per quanto tempo',
    duration15: '15 s',
    duration30: '30 s',
    duration60: '1 min',
    durationUntilRemoved: 'finché non la tolgo',
    putOnScreen: 'Metti in evidenza',
    cancel: 'Annulla',
    clearFeatured: 'Togli dall’evidenza',
    /** The host's moment (Guinguette, Riviera, Noces, Cabaret, Bivouac): a button only while the setting is on. */
    moment: {
      title: 'Momento speciale',
      /** `name` is the moment's own name (`wall.moments.names`). */
      launch: (name: string) => `Avvia «${name}»`,
      hint: (seconds: number) => `Dura circa ${seconds} secondi, su tutti gli schermi.`,
      playing: (left: string) => `Già in corso · ancora ${left}`,
    },
    qrTitle: 'Carta QR',
    hideQr: 'Nascondi la carta QR',
    showQr: 'Mostra la carta QR',
    qrHint: 'La carta torna da sola dopo 10 minuti.',
    qrChallenge: 'È in corso una sfida: la carta resta visibile.',
    qrSettingOff: 'La carta QR è nascosta nelle impostazioni.',
    qrSettingLink: 'Apri le impostazioni',
    announcementsTitle: 'Annunci',
    announcementsNone: 'Nessun annuncio in corso.',
    announcementCounting: (left: string) => `Conto alla rovescia · ancora ${left}`,
    announcementShowing: (left: string) => `Sullo schermo · ancora ${left}`,
    cutAnnouncement: 'Interrompi l’annuncio',
    nextTitle: 'In arrivo',
    launchNow: 'Lancia ora',
    launchBlocked: 'Un annuncio di questo tipo è già sullo schermo.',
    writeAnnouncement: 'Scrivi un annuncio',
  },
  removeFromScreen: {
    title: 'Rimuovi dallo schermo',
    titleBeforeReveal: 'Rimuovi prima della rivelazione',
    hint: 'Le ultime foto mostrate sul muro. Toccando «Rimuovi», la foto scompare da tutti gli schermi all’istante.',
    hintBeforeReveal:
      'Queste foto sono conservate per la rivelazione. Rimuova quelle che non vuole mostrare.',
    empty: 'Ancora niente sullo schermo.',
    emptyBeforeReveal: 'Ancora nessuna foto conservata.',
    remove: 'Rimuovi',
    removed: (author: string) => `Foto di ${author} rimossa dallo schermo.`,
    removedBeforeReveal: (author: string) => `Foto di ${author} rimossa dalla rivelazione.`,
    undo: 'Annulla',
    removeFailed: 'Non è stato possibile rimuovere la foto. Riprovi.',
    restoreFailed: 'Non è stato possibile rimettere la foto sullo schermo. Riprovi.',
    moreOptions: 'Altre opzioni',
    removeAt: (author: string, time: string) =>
      `Rimuovi la foto di ${author}, inviata alle ${time}`,
    moreOptionsOf: (author: string, time: string) =>
      `Altre opzioni per la foto di ${author}, inviata alle ${time}`,
    newPhotos: (count: number) =>
      t.count(count, {
        one: 'Una nuova foto',
        other: `${t.number(count)} nuove foto`,
      }),
    rejectTitle: 'Rifiutare questa foto?',
    rejectBody:
      'La foto esce dall’album, dal libro e dall’archivio, e l’autore la vede come «Non selezionata». Non si può annullare.',
    rejectConfirm: 'Rifiuta la foto',
    wallRemoved: 'Foto rimossa · Z per annullare',
    wallKeys: 'X rimuove la foto sullo schermo, Z annulla la rimozione per 10 secondi.',
  },
  /*
   * The carton everywhere (spec 42, ADR 0024): the words of its eyebrows and the question of the
   * guestbook, declared together so that the screens that wear it only read them. The Appareil
   * jetable eyebrow is `reveal.title`, which the guest's surface reads as well.
   */
  carton: {
    eyebrowWelcome: 'Benvenuti',
    eyebrowTonight: 'Stasera',
    eyebrowShare: 'Condivida le sue foto',
    scanPrompt: 'Inquadri, scatti, invii',
    guestbookPrompt: (eventName: string) => `Qualche parola per ${eventName}?`,
    sealReplied: 'Risposta registrata',
    eyebrowThanks: 'Grazie',
    eyebrowAnnouncement: 'Annuncio',
    sealClosed: 'Serata conclusa',
  },
  feedback: {
    cardEyebrow: 'La sua opinione',
    cardTitle: 'Allora, com’è andata la festa?',
    cardBody: (eventName: string, photos: string) =>
      `«${eventName}» ha ricevuto ${photos}. Due minuti per dirci cosa ne pensa?`,
    cardGive: 'Dare la mia opinione',
    cardLater: 'Più tardi',
    cardNever: 'No, grazie',
    cardLaterDone: 'D’accordo, glielo richiederemo dopo una prossima festa.',
    cardNeverDone: 'Preso nota, non glielo chiederemo più.',
    pageEyebrow: 'Dopo la festa',
    pageTitle: 'Ci racconti la sua festa',
    ratingQuestion: 'Consiglierebbe EventSlide a chi sta preparando una festa?',
    ratingWords: ['Per niente', 'Così così', 'Perché no', 'Sì', 'Senza esitare'],
    ratingOption: (rating: number) => `${rating} su 5`,
    ratingRequired: 'Scelga prima da uno a cinque cuori.',
    textLabel: 'Cosa le è piaciuto, cosa le è mancato',
    textHint: 'Un momento, un aneddoto, un difetto: tutto ci aiuta.',
    textPlaceholder: 'Il muro ha fatto effetto quando…',
    textCount: (count: number, max: number) => `${count} / ${max}`,
    publishEyebrow: 'Sul sito',
    publishLabel: (site: string) =>
      `Accetto che la mia opinione sia pubblicata su ${site}, eventualmente tradotta in altre lingue.`,
    publishWhy: 'Un’opinione sincera aiuta altre persone a lanciarsi per la loro festa.',
    publishRetract: 'Potrà ritirarla in qualsiasi momento dal suo spazio cliente.',
    publishNeedsText: 'Per pubblicare la sua opinione, ci scriva qualche parola.',
    nameLabel: 'Il suo nome',
    nameHint: 'Lasci vuoto per restare anonimo.',
    occasionLabel: 'L’occasione',
    occasionNone: 'Non specificare',
    occasions: {
      wedding: 'Matrimonio',
      birthday: 'Compleanno',
      family: 'Festa di famiglia',
      friends: 'Festa tra amici',
      company: 'Evento aziendale',
      association: 'Associazione',
      other: 'Altra festa',
    },
    previewLabel: 'Anteprima',
    previewCaption: 'La sua opinione come apparirebbe sul sito.',
    previewEmpty: 'Le sue parole appariranno qui.',
    anonymous: 'Anonimo',
    signed: (who: string) => `— ${who}`,
    submit: 'Inviare la mia opinione',
    thanksEyebrow: 'Grazie',
    thanksTitle: 'È arrivata.',
    thanksNote: 'Ogni opinione viene letta, una per una.',
    thanksPublished: (site: string) =>
      `Se la pubblichiamo su ${site}, apparirà firmata come nell’anteprima.`,
    sealSent: 'Opinione inviata',
    backToEvent: 'Torna alla festa',
    backToEvents: 'Torna ai miei eventi',
    nothingTitle: 'Niente da fare qui per ora',
    nothingBody: 'Le chiederemo la sua opinione dopo la sua prossima festa.',
    alreadyTitle: 'Grazie per la sua opinione',
    alreadyBody: 'La trova nel suo spazio cliente, dove può anche ritirarla.',
    toAccount: 'Vai al mio spazio cliente',
    loadFailed: 'Non è stato possibile caricare questa pagina.',
    accountTitle: 'La sua opinione',
    accountGiven: (date: string) => `Inviata il ${date}.`,
    accountPublished: (site: string | null) =>
      site === null ? 'Pubblicazione accettata.' : `Pubblicazione su ${site} accettata.`,
    accountPrivate: 'Letta solo dal team, nessuna pubblicazione.',
    accountUnpublish: 'Non pubblicare più',
    accountUnpublished: 'La sua opinione non sarà pubblicata.',
    accountDelete: 'Elimina la mia opinione',
    accountDeleteTitle: 'Eliminare la sua opinione?',
    accountDeleteBody:
      'Sarà cancellata. Se era pubblicata sul sito, verrà tolta a mano nei prossimi giorni.',
    accountDeleted: 'La sua opinione è stata eliminata.',
  },
  /** The "send the album to your guests" card on the home page of a finished event. */
  albumCard: {
    title: 'Invii l’album ai suoi ospiti',
    body: 'La serata è finita e le foto sono pronte. Basta un link perché i suoi ospiti le ritrovino e le scarichino, senza account e senza app.',
    lifetimeHint: 'Il link resta aperto 30 giorni. Chiunque lo riceva può vedere l’album.',
    create: 'Crea il link',
    creating: 'Creazione del link…',
    created:
      'Ecco il link, con un messaggio pronto da inviare. Lo copi adesso: il link non verrà più mostrato.',
    messageLabel: 'Il suo messaggio',
    message: (eventName: string, url: string, until: string) =>
      `Grazie per aver reso «${eventName}» una serata così bella.\nTutte le foto sono qui: ${url}\nIl link resta aperto fino al ${until}.`,
    tabsLabel: 'Formato del messaggio',
    tabText: 'Testo',
    tabHtml: 'HTML per un sito',
    htmlLabel: 'HTML da incollare',
    copyHtml: 'Copia l’HTML',
    htmlCopied: 'HTML copiato.',
    siteHint:
      'Per un sito di matrimonio o un invito online: incolli l’HTML in una pagina del suo sito. Lo copi adesso: il link non verrà più mostrato.',
    copyMessage: 'Copia il messaggio',
    copied: 'Messaggio copiato.',
    copyFailed: 'Il suo browser non ha voluto copiare. Il messaggio è selezionato: lo copi a mano.',
    share: 'Condividi',
    later: 'Più tardi',
    never: 'No, grazie',
    leaveWarning:
      'Il link non è stato copiato e non verrà più mostrato. Lasciare comunque questa pagina?',
    options: 'Scegliere una durata o una password',
    mailTick: (count: number) =>
      t.count(count, {
        one: 'Invia anche il link per e-mail all’invitato che lo ha richiesto',
        other: `Invia anche il link per e-mail ai ${t.number(count)} invitati che lo hanno richiesto`,
      }),
    mailHint:
      'Solo gli invitati che hanno lasciato il loro indirizzo per questa festa ricevono il messaggio. Non vedrà mai questi indirizzi.',
    mailSending: (count: number) =>
      t.count(count, {
        one: 'Invio del link a 1 invitato…',
        other: `Invio del link a ${t.number(count)} invitati…`,
      }),
    mailDone: (count: number) =>
      t.count(count, {
        one: 'Inviato a 1 invitato',
        other: `Inviato a ${t.number(count)} invitati`,
      }),
    mailPartial: (sent: number, unsent: number) =>
      `${t.count(sent, { one: '1 inviato', other: `${t.number(sent)} inviati` })}, ${t.count(unsent, { one: '1 non ha potuto partire', other: `${t.number(unsent)} non hanno potuto partire` })} (limite giornaliero di invii o rifiuto del server di posta). Un nuovo link, con la casella spuntata, sarà inviato a tutti gli invitati.`,
    mailDegraded:
      'Il link è stato creato. Non è stato possibile preparare l’invio agli invitati: invii loro il link lei stesso.',
  },
  siteFeedback: {
    title: 'Opinioni degli organizzatori',
    intro:
      'Le opinioni lasciate dagli organizzatori dopo la loro festa. Solo quelle con pubblicazione accettata possono andare sul sito.',
    onlyPublishable: 'Solo con pubblicazione accettata',
    empty: 'Ancora nessuna opinione.',
    emptyFiltered: 'Nessuna opinione con pubblicazione accettata.',
    status: {
      new: 'Da esaminare',
      published: 'Pubblicata',
      set_aside: 'Messa da parte',
      withdrawn: 'Ritirata',
    },
    withdrawnNote: (id: string) => `Ritirata dall’autore: togliere la voce ${id} dal sito.`,
    publishYes: 'Pubblicazione accettata',
    publishNo: 'Nessuna pubblicazione',
    rating: (rating: number) => `${rating} su 5`,
    anonymous: 'Anonimo',
    erasedClient: 'Cliente cancellato',
    copy: 'Copia per il sito',
    copied: 'Voce copiata.',
    copyFailed: 'La copia non ha funzionato: selezioni il testo a mano.',
    markPublished: 'Segna come pubblicata',
    setAside: 'Metti da parte',
    reopen: 'Rimetti da esaminare',
    clear: 'Cancella la traccia',
    changed: 'Opinione aggiornata.',
    cleared: 'Traccia cancellata.',
    nav: 'Opinioni',
    disabled: 'Questa istanza non chiede l’opinione degli organizzatori.',
    disabledHint: 'Si attiva nella configurazione del server, come spiega la documentazione.',
  },
}
