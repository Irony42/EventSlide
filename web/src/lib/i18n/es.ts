import { formattersFor } from './formatters'
import type { UiText } from './translations'

/**
 * Spanish, for every surface: the guest’s phone, the host’s and the moderators’
 * consoles, and the projected wall.
 *
 * The type on this table is `UiText` — the whole of `fr.ts`, every literal widened to
 * `string` — so a key added to the French table fails the build here until this one
 * carries it. `translations.ts` has the argument, including the guest-only one it
 * reversed.
 *
 * Register: usted throughout, peninsular Spanish, sentence case. The app is the host's
 * voice speaking to somebody else's guest, so the familiar form would be the wrong
 * distance even where a phone app would normally take it.
 *
 * Typography: a question carries its inverted opening mark and so does an exclamation,
 * accents and ñ are written out, quotation marks are the angular pair, and the
 * apostrophe — which Spanish barely needs — is U+2019 (’) and never the ASCII one.
 */

const t = formattersFor('es')

/**
 * "a la 1:00" but "a las 13:00": the article agrees with the hour, and the time arrives already
 * formatted by the browser ("1:00", "01:00"), so the hour is read off its front.
 */
const atTime = (time: string): string =>
  /^0?1(?![0-9])/.test(time) ? `a la ${time}` : `a las ${time}`

export const es: UiText = {
  app: {
    name: 'EventSlide',
    loadFailed: 'No se ha podido cargar',
    loading: 'Cargando…',
    retry: 'Reintentar',
    cancel: 'Cancelar',
    close: 'Cerrar',
    save: 'Guardar',
    confirm: 'Confirmar',
    language: 'Idioma',
  },

  join: {
    title: 'Únase a la fiesta',
    codeLabel: 'Código de la fiesta',
    codeHint: 'El código indicado en la tarjeta o en la pantalla.',
    nameLabel: 'Su nombre',
    nameHint: (max: number) =>
      `Aparecerá debajo de sus fotos (${t.number(max)} caracteres como máximo). Puede dejarlo en blanco.`,
    submit: 'Unirse',
    submitting: 'Conectando…',
    welcome: (eventName: string) => `Le damos la bienvenida a ${eventName}`,
    logoAlt: (eventName: string) => `Logo de ${eventName}`,
    anonymous: 'Mantener el anonimato',
    /* Navigation pass, batch A: leaving a wrong event, a code that opens nothing, the way to the organiser area. */
    notYourEvening: '¿No es su fiesta?',
    notOpenHint:
      'Si ha escaneado un código QR, puede que la fiesta aún no esté abierta o que ya haya terminado. Inténtelo de nuevo en un momento o pregunte a la organización.',
    albumHint: '¿La fiesta ya pasó? Pida al organizador el enlace del álbum.',
    /* UX pass H2: "not your evening" asks before it wipes the device. */
    leaveTitle: '¿Salir de esta fiesta en este teléfono?',
    leaveBody:
      'Las fotos y los mensajes de voz que aún esperan para enviarse desde este teléfono se eliminarán. Para gestionar o borrar las fotos ya enviadas, tendrá que volver a unirse a la fiesta. Siguen en la pantalla.',
    leaveConfirm: 'Salir de la fiesta',
    leaveCancel: 'Quedarme',
    /* Draft event (UX pass G8b): a right code on an event that has not opened. */
    notOpenYetTitle: 'Esta fiesta aún no está abierta',
    notOpenYetOpensAt: (when: string) => `Apertura prevista: ${when}.`,
    notOpenYetLater:
      'Su código es correcto. Vuelva un poco más tarde o pregunte a la organización.',
    tryAgain: 'Reintentar',
    otherCode: 'Introducir otro código',
    organiserLink: 'Espacio de organizadores',
  },

  upload: {
    intro: 'Añada sus fotos. Aparecerán en la pantalla una vez aprobadas.',
    addPhotos: 'Elegir entre sus fotos',
    takePhoto: 'Hacer una foto',
    captionPlaceholder:
      '¿Unas palabras para acompañar sus fotos? Se mostrarán con ellas en la pantalla.',
    captionPlaceholderClip:
      '¿Unas palabras para acompañar su vídeo? Se mostrarán con él en la pantalla.',
    takePhotoOrClip: 'Hacer una foto o un vídeo',
    addPhotosOrClips: 'Elegir entre sus fotos y vídeos',
    clipLimitLine: (seconds: number) =>
      `Vídeo: ${t.number(seconds)}\u00a0s como máximo, se muestra sin sonido.`,
    sendWithClip: (count: number) =>
      t.count(count, {
        one: 'Enviar la foto y el vídeo',
        other: `Enviar las ${t.number(count)} fotos y el vídeo`,
      }),
    pickOneClipOnly: 'Un vídeo cada vez: solo se ha guardado el primero.',
    pickRefused: (name: string, withClips: boolean) =>
      withClips
        ? `«${name}» no es una foto ni un vídeo y se ha omitido.`
        : `«${name}» no es una foto y se ha omitido.`,
    pickHeavy: (name: string) => `«${name}» es muy grande: prepararlo puede llevar un momento.`,
    pickClipStillSending: 'Ya hay un vídeo en camino: elija el siguiente cuando haya llegado.',
    captionLabel: 'Pie de foto',
    captionHint: (max: number) => `${t.number(max)} caracteres como máximo.`,
    send: 'Enviar',
    sendCount: (count: number) =>
      t.count(count, { one: 'Enviar la foto', other: `Enviar las ${t.number(count)} fotos` }),
    queueEmpty: 'Todavía no ha seleccionado ninguna foto.',
    foldPane: 'Plegar',
    /* The pane while a guestbook message is written (spec 55, 3.9): one line that leads back to it. */
    writingBack: 'Volver a las fotos',
    writingPhotos: (count: number) =>
      t.count(count, { one: '1 foto elegida', other: `${t.number(count)} fotos elegidas` }),
    writingVideo: '1 vídeo elegido',
    writingPhotosAndVideo: (count: number) =>
      t.count(count, {
        one: '1 foto y 1 vídeo elegidos',
        other: `${t.number(count)} fotos y 1 vídeo elegidos`,
      }),
    openPane: 'Enviar una foto',
    openPaneReady: (count: number) =>
      t.count(count, {
        one: 'Reabrir el panel: 1 foto lista',
        other: `Reabrir el panel: ${t.number(count)} fotos listas`,
      }),
    itemPending: 'Lista',
    itemUploading: 'Enviando',
    itemDone: 'Enviada',
    itemDuplicate: 'Ya enviada',
    itemFailed: 'Error',
    mine: 'Sus envíos',
    statusPending: 'Pendiente de aprobación',
    statusPublished: 'En la pantalla',
    statusRejected: 'No seleccionada',
    statusHidden: 'Retirada de la pantalla',
    deleteOwn: 'Eliminar',
    deleteOwnConfirm: '¿Eliminar esta foto? Esta acción es definitiva.',
    eraseOpen: 'Eliminar todo lo que envié',
    eraseTitle: '¿Eliminar todo?',
    eraseBody:
      'Sus fotos, vídeos, leyendas, reacciones y su nombre se borrarán de la fiesta: de la pantalla, del álbum y de la lista del organizador. Es definitivo.',
    eraseLimits:
      'Una copia que el organizador u otro invitado ya hayan guardado, o que alguien haya capturado de la pantalla, no se puede recuperar.',
    eraseConfirm: 'Sí, eliminar todo',
    eraseCancel: 'No, conservar',
    eraseFailed: 'No se pudo eliminar. Inténtelo de nuevo o pídaselo al organizador.',
    eraseDoneTitle: 'Hecho',
    eraseDone:
      'Todo lo que había enviado se ha eliminado de la fiesta. Este teléfono ya no está vinculado a ella.',
    revokedTitle: 'Se retiró su acceso',
    revokedBody:
      'El organizador retiró su acceso: ya no puede enviar fotos. Todavía puede eliminar todo lo que envió.',

    itemPreparing: 'Preparando…',
    queueLabel: 'Fotos por enviar',
    queueSummary: (done: number, total: number) =>
      t.count(done, {
        one: `${t.number(done)} enviada de ${t.number(total)}`,
        other: `${t.number(done)} enviadas de ${t.number(total)}`,
      }),
    queueFailed: (count: number) =>
      t.count(count, {
        one: 'Un envío ha fallado.',
        other: `${t.number(count)} envíos han fallado.`,
      }),
    /**
     * What the pane says once every photo of the batch has arrived, in one line: how many, and
     * how many of them the event already held. The rows behind it keep each photo's own word.
     * Counted by `t.count`, so the agreement is the language's own, zero included.
     */
    queueDone: (arrived: number, already: number) => {
      if (already > 0 && already === arrived) {
        return t.count(arrived, {
          one: 'Esta foto ya estaba enviada',
          other: `Estas ${t.number(arrived)} fotos ya estaban enviadas`,
        })
      }
      const sent = t.count(arrived, {
        one: `${t.number(arrived)} foto enviada`,
        other: `${t.number(arrived)} fotos enviadas`,
      })
      if (already === 0) return sent
      const there = t.count(already, {
        one: `${t.number(already)} ya estaba`,
        other: `${t.number(already)} ya estaban`,
      })
      return `${sent} (${there})`
    },
    queueViewMine: 'Ver mis envíos',
    queueDetails: 'Detalles',
    queueDismiss: 'Ocultar el resumen',
    itemAlt: (position: number) => `Foto ${t.number(position)} por enviar`,
    itemProgress: (position: number) => `Enviando la foto ${t.number(position)}`,
    removeItem: (position: number) => `Quitar la foto ${t.number(position)}`,
    retryItem: (position: number) => `Volver a enviar la foto ${t.number(position)}`,
    captionRemaining: (remaining: number) =>
      t.count(remaining, {
        one: `Queda ${t.number(remaining)} carácter.`,
        other: `Quedan ${t.number(remaining)} caracteres.`,
      }),
    signedAs: (name: string) => `Sus fotos aparecerán con el nombre ${name}.`,
    signedAnonymous: 'Sus fotos aparecerán sin nombre.',
    mineEmpty: 'Todavía no ha enviado ninguna foto.',
    mineFailed: 'No se ha podido actualizar la lista de sus envíos. Inténtelo de nuevo.',
    mineAlt: 'Su foto',
    /* "Levez les yeux" (UX review 2026-10-30): a photo of the guest's goes from waiting to on the wall. */
    photoDeveloped: '¡Aprobada! Saldrá en la pantalla en un momento: levante la vista.',
    photoDevelopedAway: 'Ya ha salido en la pantalla.',
    deleteOwnNumbered: (position: number) => `Eliminar la foto ${t.number(position)}`,
    notJoinedTitle: 'Únase a la fiesta para enviar sus fotos',
    notJoinedHint: 'Vuelva a escanear el código QR o introduzca el código de la fiesta.',
    notJoinedAction: 'Introducir el código',
    /* Navigation pass, batch A: a gallery the server no longer serves. */
    galleryUnavailable: 'Esta fiesta ya no está disponible. Ya no puede enviar fotos.',
    rowUnavailable: 'Fiesta no disponible.',
    galleryUnavailableAction: 'Introducir de nuevo el código',

    missionsTitle: 'Misiones',
    missionsHint: 'Toque una misión y luego envíe su foto.',
    missionDone: 'Hecho',
    missionChosen: 'Elegida',
    missionDoneByRoom: 'Ya fotografiada',
    missionFor: (prompt: string) => `Estas fotos contarán para «${prompt}».`,

    itemQueued: 'Saldrá en cuanto vuelva la conexión',
    itemExpiredHint: 'Esta foto no se ha podido enviar. Vuelva a enviarla si todavía la tiene.',
    offlineTitle: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto espera la conexión`,
        other: `${t.number(count)} fotos esperan la conexión`,
      }),
    offlineHint:
      'Están guardadas en su teléfono y saldrán en cuanto vuelva la conexión. Puede cerrar esta página.',
    offlineSending: 'Enviando las fotos en espera…',
    offlineRetry: 'Enviar ahora',

    /* Guest traps and end-of-evening pass (revue UX 30/10: INV-1, 4, 7, 8). */
    offlineHintNoSync:
      'Están guardadas en su teléfono y saldrán en cuanto vuelva la conexión. Mantenga esta página abierta hasta entonces.',
    queueReady: (count: number) =>
      t.count(count, {
        one: 'Una foto lista: pulse Enviar.',
        other: `${t.number(count)} fotos listas: pulse Enviar.`,
      }),
    leaveWaitCount: (done: number, total: number) =>
      `Espere, envío en curso (${t.number(done)}/${t.number(total)})`,
    leaveWait: 'Espere, envío en curso…',
    endedTitle: 'Por esta noche, se acabó.',
    endedThanks: (count: number) =>
      t.count(count, {
        one: '¡Gracias por su foto!',
        other: `¡Gracias por sus ${t.number(count)} fotos!`,
      }),
    endedThanksNone: '¡Gracias por haber estado con nosotros!',
    endedAlbum: 'Los organizadores compartirán el álbum.',
    endedPending: (count: number) =>
      t.count(count, {
        one: 'Una foto espera todavía la validación del organizador.',
        other: `${t.number(count)} fotos esperan todavía la validación del organizador.`,
      }),
    queueClosed: (count: number) =>
      t.count(count, {
        one: 'La fiesta ha terminado: esta foto no se ha enviado.',
        other: 'La fiesta ha terminado: estas fotos no se han enviado.',
      }),

    installTitle: 'Tenga la fiesta siempre a mano',
    installHint:
      'Añádala a su pantalla de inicio para volver a la fiesta más tarde, sin buscar el código QR.',
    installIosHint: 'Abra el menú Compartir y elija «Añadir a pantalla de inicio».',
    installAction: 'Añadir a la pantalla de inicio',
    installDismiss: 'Ocultar esta sugerencia',

    clipSection: 'Vídeo',
    clipHint: (seconds: number, megabytes: number) =>
      `${t.number(seconds)} segundos y ${t.number(megabytes)} MB como máximo. El vídeo se reproduce sin sonido.`,
    clipSend: 'Enviar el vídeo',
    clipDiscard: 'Quitar este vídeo',
    clipCancel: 'Cancelar el envío',
    clipAlreadySent:
      'Este vídeo ya está en el servidor. Se procesará y después pasará al organizador.',
    clipChosen: 'Vídeo listo para enviar',
    clipSize: (megabytes: number) => `${t.number(megabytes)} MB`,
    clipTooLarge: (megabytes: number) =>
      `Este vídeo supera los ${t.number(megabytes)} MB. Grabe una secuencia más corta.`,
    clipTooLong: (seconds: number) =>
      `Este vídeo supera los ${t.number(seconds)} segundos. Grabe una secuencia más corta.`,
    clipNotAVideo: 'Este archivo no es un vídeo.',
    /**
     * The trim screen (spec 16), opened in place of a "too long" refusal. Nothing on it
     * can be wrong: the handles keep the range valid, so there is no error sentence here.
     */
    clipTrimTitle: (seconds: number) =>
      `Elija los ${t.number(seconds)} segundos que quiere conservar`,
    clipTrimStart: 'Inicio del fragmento',
    clipTrimEnd: 'Final del fragmento',
    clipTrimValue: (seconds: number) => `${t.number(seconds)} segundos`,
    clipTrimSummary: (seconds: number, maxSeconds: number) =>
      `Fragmento: ${t.number(seconds)} s de ${t.number(maxSeconds)} s como máximo`,
    clipTrimPlay: 'Reproducir el fragmento',
    clipTrimPause: 'Pausar el fragmento',
    clipTrimNoPreview:
      'No hay vista previa en este dispositivo. El fragmento se recortará igualmente.',
    clipTrimWholeFileSent:
      'Solo se conserva el fragmento elegido. Si este teléfono no puede recortarlo, se envía el vídeo entero y luego se recorta.',
    clipSendTrimmed: 'Enviar este fragmento',
    clipUploading: 'Enviando el vídeo…',
    clipQueued: 'En la cola…',
    clipRunning: 'Procesando el vídeo…',
    clipDone: 'Vídeo enviado. Aparecerá en la pantalla una vez aprobado.',
    clipProgress: 'Enviando el vídeo',
    clipQueueFullRetry: (seconds: number) =>
      seconds <= 1
        ? 'Se están procesando muchos vídeos. Inténtelo de nuevo en un momento.'
        : `Se están procesando muchos vídeos. Inténtelo de nuevo dentro de ${t.number(seconds)} segundos.`,
    clipQueueFreed: 'La cola se ha liberado. Puede volver a enviar el vídeo.',
    clipStillWorking:
      'El procesamiento de este vídeo está tardando más de lo previsto. Vuelva a cargar la página dentro de unos minutos para saber si ha terminado bien.',
    clipNotQueued:
      'Los vídeos no quedan en espera en su teléfono: son demasiado pesados. Inténtelo de nuevo cuando vuelva la conexión.',
    mineClipAlt: 'Su vídeo',
    mineClipBadge: 'Vídeo',
    mineClipLength: (seconds: number) => `Vídeo · ${t.number(seconds)} s`,
    mineMission: (prompt: string) => `Misión: ${prompt}`,
    mineChallenge: 'Reto',
    introImmediate: 'Añada sus fotos. Aparecerán en la pantalla enseguida.',
    noticeLink: 'Cómo se usan sus fotos',
    noticeTitle: 'Antes de su primera foto',
    noticeEyebrow: 'Conviene saber',
    noticeChangedTitle: 'Esta información ha cambiado',
    noticeChangedHint:
      'Las reglas han cambiado desde que aceptó, sin que podamos decir cuáles. El detalle las recoge todas.',
    noticeAcknowledge: 'Entendido',
    noticeGist: {
      seen: {
        afterReview:
          'Una vez aprobadas, sus fotos van a la pantalla, los invitados y el álbum que el organizador puede compartir.',
        immediate:
          'Sus fotos van enseguida a la pantalla, los invitados y el álbum que el organizador puede compartir.',
      },
      held: 'Hasta la revelación, solo el organizador y los moderadores las ven.',
      heldAt: (time: string) =>
        `Hasta la revelación a las ${time}, solo el organizador y los moderadores las ven.`,
      heldOn: (when: string) =>
        `Hasta la revelación, el ${when}, solo el organizador y los moderadores las ven.`,
      keptDays: (days: number) =>
        t.count(days, {
          one: `Se borran ${t.number(days)} día después de que el organizador dé por terminada la fiesta.`,
          other: `Se borran ${t.number(days)} días después de que el organizador dé por terminada la fiesta.`,
        }),
      keptUntilErased: 'Se quedan hasta que el organizador las borre.',
      askHost: 'Para que se retire una, pídalo al organizador.',
      selfRemovalSeconds: (seconds: number) =>
        t.count(seconds, {
          one: `${t.number(seconds)} segundo tras el envío para eliminar una foto sin aprobar; después, pídalo al organizador.`,
          other: `${t.number(seconds)} segundos tras el envío para eliminar una foto sin aprobar; después, pídalo al organizador.`,
        }),
      selfRemovalMinutes: (minutes: number) =>
        t.count(minutes, {
          one: `${t.number(minutes)} minuto tras el envío para eliminar una foto sin aprobar; después, pídalo al organizador.`,
          other: `${t.number(minutes)} minutos tras el envío para eliminar una foto sin aprobar; después, pídalo al organizador.`,
        }),
      selfRemovalHours: (hours: number) =>
        t.count(hours, {
          one: `${t.number(hours)} hora tras el envío para eliminar una foto sin aprobar; después, pídalo al organizador.`,
          other: `${t.number(hours)} horas tras el envío para eliminar una foto sin aprobar; después, pídalo al organizador.`,
        }),
    },
    noticeReadDetail: 'Leer el detalle',
    noticeWhatHappens: 'Qué pasa con sus fotos',
    noticeWhoSees: 'Quién ve sus fotos',
    noticeHowLong: 'Cuánto tiempo se guardan',
    noticeRemoval: 'Cómo retirar una',
    noticeMetadataStripped:
      'La ubicación y los datos del dispositivo se eliminan de cada foto al llegar.',
    noticePublication: {
      afterReview: 'El organizador aprueba cada foto antes de que aparezca en la pantalla.',
      immediate:
        'Aparecen en la pantalla en cuanto llegan. El organizador puede retirar cualquiera en todo momento.',
    },
    noticeAudiences: {
      wall: 'Cualquiera que mire la pantalla del evento, en la sala o a través de su enlace, una vez que la foto aparece en ella.',
      guestFeed:
        'Los demás invitados de la fiesta, en su teléfono, en «Fotos de la velada»: ven la foto mostrada en la pantalla, con su nombre de pila si lo ha indicado, y su pie de foto.',
      organisers:
        'El organizador y su equipo, que ven todo lo que usted envía y pueden descargar las fotos mostradas en la pantalla.',
      sharedGallery:
        'Las personas a las que el organizador envíe un enlace privado al álbum, si lo crea, y aquellas a las que se reenvíe ese enlace: pueden ver y descargar en resolución completa las fotos mostradas en la pantalla, hasta que el enlace caduque o sea retirado.',
    },
    /** Said after the audiences, only on an evening where saving is on (spec 24). */
    noticeGuestSave:
      'Los demás invitados pueden guardar su foto en su teléfono, sin el lugar ni la cámara con la que se tomó. Una copia guardada no se puede recuperar.',
    noticeRetentionDays: (days: number) =>
      t.count(days, {
        one: `Se borran automáticamente ${t.number(days)} día después de que el organizador finalice la fiesta.`,
        other: `Se borran automáticamente ${t.number(days)} días después de que el organizador finalice la fiesta.`,
      }),
    noticeRetentionNone:
      'No hay ningún borrado automático previsto: se conservan hasta que el organizador las borre.',
    noticeRemovalSeconds: (seconds: number) =>
      t.count(seconds, {
        one: `Puede eliminar una usted mismo durante ${t.number(seconds)} segundo después de enviarla, mientras no haya sido aprobada.`,
        other: `Puede eliminar una usted mismo durante ${t.number(seconds)} segundos después de enviarla, mientras no haya sido aprobada.`,
      }),
    noticeRemovalMinutes: (minutes: number) =>
      t.count(minutes, {
        one: `Puede eliminar una usted mismo durante ${t.number(minutes)} minuto después de enviarla, mientras no haya sido aprobada.`,
        other: `Puede eliminar una usted mismo durante ${t.number(minutes)} minutos después de enviarla, mientras no haya sido aprobada.`,
      }),
    noticeRemovalHours: (hours: number) =>
      t.count(hours, {
        one: `Puede eliminar una usted mismo durante ${t.number(hours)} hora después de enviarla, mientras no haya sido aprobada.`,
        other: `Puede eliminar una usted mismo durante ${t.number(hours)} horas después de enviarla, mientras no haya sido aprobada.`,
      }),
    noticeRemovalOtherwise: 'Si no, pídaselo al organizador: puede eliminar cualquier foto.',
    noticeRemovalAskHost: 'Pídaselo al organizador: puede eliminar cualquier foto.',
    noticeErasure: (action: string, section: string) =>
      `También puede eliminarlo todo desde su teléfono: «${action}», en «${section}».`,
    clipDoneImmediate: 'Vídeo enviado. Ya pasa a la pantalla.',

    /* ---- Added by guest reactions. ---- */

    reactionKinds: {
      love: 'Me encanta',
      laugh: 'Jaja',
      wow: 'Guau',
      cheers: 'Salud',
      clap: 'Aplausos',
    },
    reactionsGroup: (position: number) => `Reaccionar a la foto ${t.number(position)}`,
    reactionsFailed: 'No se han podido cargar las reacciones.',
  },

  ui: {
    dialogClose: 'Cerrar la ventana',
    tourStep: (step: number, total: number) => `Paso ${step} de ${total}`,
    tourNext: 'Siguiente',
    tourPrevious: 'Anterior',
    tourSkip: 'Saltar',
    tourFinish: 'Terminar',
    tourLater: 'Más tarde',
    tourStart: 'Hacer el recorrido',
    dismissNotification: 'Ocultar esta notificación',
    percent: (value: number) => t.percent(value),
    optional: 'Opcional',
  },

  shell: {
    skipToContent: 'Ir al contenido principal',
    sessionChecking: 'Comprobando su sesión…',
    sessionFailed: 'No se ha podido comprobar su sesión. Revise su conexión e inténtelo de nuevo.',
    crashTitle: 'Esta pantalla se ha detenido',
    crashHint:
      'No se ha perdido nada: sus fotos están en el servidor. Inténtelo de nuevo para continuar.',
    notFoundTitle: 'Página no encontrada',
    notFoundHint: 'Esta dirección no existe. Compruebe el enlace o vuelva al inicio.',
    notFoundHome: 'Volver al inicio',
    /* Navigation pass, batch B: the way home from a 404 or a crash, and the expired-session banner. */
    hostHome: 'Ir a sus eventos',
    sessionExpired: 'Su sesión ha caducado.',
    sessionExpiredAction: 'Vuelva a iniciar sesión',
    sessionExpiredKeeps:
      'El inicio de sesión se abre en una pestaña nueva: vuelva aquí después, lo que ha escrito sigue ahí.',
    crashAutoRetry: 'Se volverá a intentar automáticamente en un momento…',
  },

  consoleErrors: {
    'event.notFound': 'No tiene acceso a esta fiesta, o ya no existe.',
  },

  errors: {
    'feedback.alreadyGiven': 'Ya ha dado su opinión. ¡Gracias!',
    'feedback.notPublishable': 'Su autor no aceptó la publicación.',
    'feedback.notAsked': 'Esta fiesta no espera su opinión.',
    'feedback.notFound': 'Esta opinión ya no existe.',
    'feedback.withdrawn': 'Su autor retiró esta opinión.',
    'feedback.notWithdrawn': 'Solo se puede borrar una opinión retirada.',
    'feedback.ratingInvalid': 'Elija de uno a cinco corazones.',
    'feedback.textInvalid': 'Este texto contiene un carácter que no se acepta.',
    'feedback.textTooLong': 'Este texto es demasiado largo.',
    'feedback.textRequired': 'Para publicar su opinión, escríbanos unas palabras.',
    'feedback.publishInvalid': 'Esta elección de publicación no se acepta.',
    'feedback.localeInvalid': 'Este idioma no está disponible.',
    'feedback.signatureInvalid': 'Este nombre contiene un carácter que no se acepta.',
    'feedback.signatureTooLong': 'Este nombre es demasiado largo.',
    'feedback.occasionInvalid': 'Esta ocasión no está en la lista.',
    'clientName.empty': 'Dé un nombre al cliente.',
    'clientName.tooLong': 'Este nombre es demasiado largo.',
    'clientName.invalid': 'Este nombre contiene un carácter que no se acepta.',
    'clientCeilings.maxEventsInvalid': 'Este número de eventos no se acepta.',
    'clientCeilings.maxEventsPerPeriodInvalid': 'Este número de eventos por periodo no se acepta.',
    'clientCeilings.maxTotalBytesInvalid': 'Este almacenamiento total no se acepta.',
    'clientCeilings.maxEventQuotaBytesInvalid': 'Esta cuota de evento no se acepta.',
    'clientCeilings.maxRetentionDaysInvalid':
      'Esta duración de conservación no se acepta: de 1 a 3.650 días.',
    'clientCeilings.maxLiveDaysInvalid':
      'Esta duración de evento en curso no se acepta: de 1 a 365 días.',
    'clientCeilings.periodStartedAtInvalid': 'Este inicio de periodo no se acepta.',
    'clientCeilings.clipsAllowedInvalid': 'Este ajuste de vídeos no se acepta.',
    'clientCeilings.channelsAllowedInvalid': 'Este ajuste de mensajería no se acepta.',
    'clientCeilings.booksAllowedInvalid': 'Este ajuste del libro de fotos no se acepta.',
    'clientCeilings.liveAllowedInvalid': 'Este ajuste de apertura no se acepta.',
    'siteLookup.queryInvalid':
      'Introduzca un identificador, un código, una dirección o el nombre de un evento (300 caracteres como máximo).',
    'takedown.hostReasonInvalid':
      'El motivo para el organizador debe tener 500 caracteres como máximo.',
    'hostAnnouncement.subjectInvalid':
      'El asunto debe caber en una línea de 150 caracteres como máximo.',
    'hostAnnouncement.textInvalid': 'El mensaje debe tener de 1 a 5000 caracteres.',
    'hostAnnouncement.linkInvalid':
      'El enlace debe ser una dirección https:// de 500 caracteres como máximo, sin espacios.',
    'hostAnnouncement.mailerRequired':
      'Esta instancia no envía correo: ningún anuncio puede salir.',
    'hostAnnouncement.noRecipients': 'No hay ningún propietario activo al que escribir.',
    'hostAnnouncement.duplicate':
      'Este anuncio acaba de guardarse: las mismas palabras siguen saliendo o salieron hace menos de diez minutos.',
    'audit.reasonInvalid':
      'El motivo debe caber en una línea de 200 caracteres como máximo, sin dirección de correo.',
    'reset.mailerRequired':
      'Esta instancia no envía correo: no se puede emitir ningún enlace de restablecimiento.',
    'reset.mailNotSent':
      'El servidor de correo ha rechazado el mensaje. No se ha emitido ningún enlace.',
    'reset.approverUnavailable':
      'Esta cuenta no pertenece a ningún cliente, o pertenece a varios: ningún propietario puede aprobar la solicitud.',
    'reset.requestNotFound': 'Esta solicitud no existe o todavía no se ha aprobado.',
    'reset.tooManyForAddress':
      'Esta dirección ya ha recibido varios restablecimientos. Inténtelo de nuevo dentro de una hora.',
    'account.disabled': 'Esta cuenta está desactivada.',
    'account.operatorProtected': 'La cuenta de un operador no se puede desactivar ni eliminar.',
    'account.holdsEvents': 'Esta cuenta posee un evento: transfiéralo o elimínelo antes.',
    'account.holdsMedia': 'Esta cuenta subió fotos o vídeos, cuyos archivos quedarían en el disco.',
    'account.holdsReviews': 'Esta cuenta revisó fotos, cuyas filas llevan su nombre.',
    'account.lastClientOwner':
      'Esta cuenta es la única propietaria de un cliente que aún tiene miembros o eventos: añada un propietario o ponga fin al compromiso del cliente.',
    'client.graceInvalid': 'Este plazo no se acepta. Indique un número entero de días.',
    'client.offboarding':
      'La colaboración con este cliente está terminando: su suspensión no se puede levantar.',
    'client.purgeHeld':
      'Un evento de este cliente tiene la purga congelada para conservar una prueba. Levante la congelación antes de eliminar el cliente.',
    'client.eraseIncomplete':
      'La eliminación no pudo terminar. Lo eliminado sigue eliminado, no se ha enviado ningún correo y el cliente sigue suspendido: vuelva a intentarlo, o la purga automática lo terminará.',
    unknown: 'Se ha producido un error. Inténtelo de nuevo en un momento.',
    network: 'Se ha interrumpido la conexión. Revise su red e inténtelo de nuevo.',
    'request.invalid': 'Los datos enviados no son válidos.',

    'auth.invalidCredentials': 'La dirección de correo o la contraseña no son correctas.',
    'auth.required': 'Inicie sesión para continuar.',
    'auth.forbidden': 'No tiene permisos para esta acción.',
    'auth.passwordChangeRequired': 'Elija una nueva contraseña antes de continuar.',
    'auth.invalidToken': 'Este enlace ya no es válido. Solicite uno nuevo.',
    'auth.invalidSecondFactor':
      'Ese código no es válido. Espere al siguiente en su aplicación, o use un código de recuperación.',
    'auth.secondFactorExpired': 'Esta conexión ha caducado. Empiece de nuevo con la contraseña.',
    'auth.tooManySecondFactorAttempts':
      'Demasiados códigos erróneos. Vuelva a intentarlo dentro de un cuarto de hora.',
    'auth.secondFactorRequired': 'Esta cuenta debe pasar primero la verificación en dos pasos.',
    'auth.stepUpRequired': 'Confirme su identidad para continuar.',
    'signup.notPending': 'Esta solicitud ya se ha tramitado.',
    'signup.notFound': 'Esta solicitud ya no existe.',
    'auth.secondFactorAlreadyEnrolled':
      'La verificación en dos pasos ya está activa en esta cuenta.',
    'auth.noEnrolmentInProgress': 'No hay ninguna activación en curso. Empiece de nuevo.',
    'auth.secondFactorUnavailable':
      'Este servidor no puede comprobar ahora el código de la aplicación. Use un código de recuperación.',
    'auth.totpCodeInvalid': 'Introduzca las seis cifras que muestra la aplicación.',
    'auth.secondFactorNotEnrolled': 'La verificación en dos pasos no está activa en esta cuenta.',
    'feature.unavailable': 'Esta función no está disponible en este servidor.',

    // The rehearsal (spec 38).
    'preparation.keyInvalid': 'Ese paso de la preparación no existe.',
    'preparation.testNotAllowed':
      'La prueba solo es posible en un evento en preparación o abierto.',
    'preparation.testTokenInvalid':
      'Este enlace de prueba ha caducado. Empiece de nuevo desde la página de su evento.',
    'preparation.testAlreadySent':
      'Ya se envió una foto de prueba. Empiece de nuevo desde la página de su evento para enviar otra.',
    'preparation.testSingleFile': 'La prueba admite una sola foto a la vez.',

    'event.notFound': 'Este código no corresponde a ninguna fiesta abierta.',
    'event.guestsFull':
      'Esta fiesta ha alcanzado el número máximo de invitados. Avise al organizador.',
    'event.notAcceptingUploads': 'Esta fiesta ya no acepta fotos.',
    'event.quotaExceeded': 'La fiesta ha alcanzado su capacidad. Avise al organizador.',
    'event.slugUnavailable': 'Esta dirección ya está en uso.',
    'event.customSlugNotAllowed': 'Esta instancia no permite elegir su propia dirección.',
    'event.creationRateLimited':
      'Ha creado demasiados eventos recientemente. Inténtelo de nuevo más tarde.',
    'event.quotaAboveCeiling': 'Esta cuota supera el límite que permite este servidor.',
    'event.duplicateFailed':
      'No se pudo terminar la copia. No se ha creado nada, puede volver a intentarlo.',
    'event.creationNotAllowed': 'Su cuenta no puede crear eventos en este servidor.',
    'client.notFound': 'No se encuentra esta cuenta de cliente.',
    'client.suspended':
      'La cuenta de la que depende esta fiesta está suspendida: esta acción no es posible.',
    'client.ownerRequired': 'Solo un propietario de la cuenta puede consultar esto.',
    'client.ceilingReached': 'Su cuenta ha alcanzado el número de eventos permitido.',
    'client.storageFull': 'La fiesta ha alcanzado su capacidad. Avise al organizador.',
    'client.liveNotAllowed': 'Su cuenta no puede abrir un evento por ahora.',
    'client.liveWindowOver':
      'El periodo de apertura de este evento ha terminado: ya no se puede reabrir.',
    'client.retentionAboveCeiling': 'Este periodo de conservación supera el que permite su cuenta.',
    'client.clipsNotAllowed': 'Los vídeos no están disponibles en esta fiesta.',
    'event.immutable': 'Este evento está archivado y ya no se puede modificar.',
    'event.illegalTransition': 'Este cambio de estado no es posible.',

    'guest.revoked': 'El organizador ha retirado su acceso.',
    'guestToken.expired': 'Su acceso ha caducado. Vuelva a escanear el código QR.',
    'guestToken.malformed': 'Su acceso ya no es válido. Vuelva a escanear el código QR.',
    'guestToken.badSignature': 'Su acceso ya no es válido. Vuelva a escanear el código QR.',

    'photo.notFound': 'Esta foto ya no existe.',
    'photo.illegalTransition': 'Esta acción no es posible en esta foto.',
    'moderation.statusChanged':
      'Esta foto se modificó mientras tanto: no se vuelve a poner en pantalla.',
    'highlight.notPublished': 'Solo una foto publicada puede ser favorita.',
    'highlight.empty': 'Todavía no hay favoritas.',
    'book.alreadyRunning': 'Ya se está preparando un libro.',
    'book.empty': 'Todavía no hay fotos publicadas: no hay libro que hacer.',
    'book.draftExists': 'Ya existe un borrador: vuelva al libro automático para hacer uno nuevo.',
    'book.draftConflict': 'El borrador ha cambiado mientras tanto: recárguelo antes de continuar.',
    'book.proofBlocking': 'Quedan puntos rojos por corregir antes de validar el libro.',
    'book.editInvalid': 'Este cambio no es posible en este libro.',
    'book.dailyLimitReached': 'Ha alcanzado el límite de libros de hoy. Inténtelo mañana.',
    'book.unavailable': 'Los libros de fotos no están disponibles por ahora.',
    'book.notAllowed': 'Su espacio no incluye libros de fotos.',
    'book.notFound': 'Este libro ya no está disponible. Vuelva a hacerlo.',
    'book.titleEmpty': 'Póngale un título al libro.',
    'book.titleTooLong': 'Este título es demasiado largo.',
    'book.subtitleTooLong': 'Este subtítulo es demasiado largo.',
    'export.alreadyRunning': 'Ya se está preparando un archivo.',
    'export.notClosed': 'El archivo se puede preparar cuando el evento esté cerrado.',
    'export.noRoom':
      'El servidor no tiene espacio suficiente para preparar el archivo. Descargue el álbum directamente o avise al operador.',
    'export.tooLarge':
      'El archivo superaría el tamaño que el servidor acepta preparar. Descargue el álbum directamente.',
    'export.dailyLimitReached':
      'Se ha alcanzado el límite diario de archivos para este evento. Inténtelo mañana o descargue el álbum directamente.',
    'export.unavailable':
      'La preparación de archivos está desactivada en este servidor. Descargue el álbum directamente.',
    'export.notFound': 'Este archivo ya no está disponible. Vuelva a prepararlo.',
    'reel.notEnoughPhotos': 'Hacen falta al menos tres favoritas publicadas para hacer un vídeo.',
    'reel.tooManyPhotos': 'Demasiadas favoritas para un vídeo: quite algunas.',
    'reel.alreadyRunning': 'Ya se está haciendo un vídeo.',
    'reel.queueFull': 'Hay muchos vídeos en espera. Inténtelo de nuevo en unos minutos.',
    'reel.notAllowed': 'El vídeo no está incluido en su plan.',
    'reel.transcoderUnavailable': 'El vídeo no está disponible en este servidor.',
    'reel.notReady': 'El vídeo no está listo.',
    'reel.eventUnavailable': 'Este evento ya no está disponible.',
    'reel.renderFailed': 'No se ha podido hacer el vídeo. Inténtelo de nuevo.',
    'reel.storageFailed': 'No se ha podido guardar el vídeo. Inténtelo de nuevo.',
    'reel.timedOut': 'El vídeo ha tardado demasiado. Inténtelo de nuevo.',
    'reel.cancelled': 'El vídeo se ha interrumpido. Inténtelo de nuevo.',

    'image.unsupportedFormat':
      'Este archivo no es una foto. Formatos aceptados: JPEG, PNG, HEIC, WebP.',
    'image.corrupt': 'Esta foto parece dañada. Pruebe con otra.',
    'image.animated': 'No se aceptan imágenes animadas.',
    'image.renderFailed': 'Esta foto no se ha podido procesar. Pruebe con otra.',
    'image.renderUnavailable':
      'Esta foto no se ha podido procesar ahora: el servidor no está disponible momentáneamente. Inténtelo de nuevo en un momento.',
    'upload.tooLarge': 'Esta foto supera el tamaño máximo.',
    'upload.tooManyFiles': 'Demasiadas fotos a la vez. Envíelas en varias tandas.',

    'caption.tooLong': 'El pie de foto es demasiado largo.',
    'caption.empty': 'El pie de foto está vacío.',

    'password.tooShort': 'La contraseña es demasiado corta.',
    'password.tooLong': 'La contraseña es demasiado larga.',
    'password.tooCommon': 'Esta contraseña es demasiado común.',
    'password.sameAsEmail': 'La contraseña no puede ser su dirección de correo.',
    'password.sameAsName': 'La contraseña no puede ser su nombre.',
    'password.tooRepetitive': 'Esta contraseña es demasiado repetitiva.',
    'password.unchanged': 'Elija una contraseña distinta de la actual.',
    'password.mismatch': 'Las dos contraseñas no coinciden.',

    'eventName.empty': 'Póngale un nombre a su evento.',
    'eventName.tooShort': 'Este nombre es demasiado corto.',
    'eventName.tooLong': 'Este nombre es demasiado largo.',
    'eventName.malformed': 'El nombre necesita al menos una letra o una cifra.',
    'slug.tooShort': 'La dirección debe tener al menos dos caracteres.',
    'slug.tooLong': 'Esta dirección es demasiado larga.',
    'slug.malformed': 'La dirección solo admite letras sin acento, números y guiones.',
    'slug.reserved': 'Esta dirección está reservada. Elija otra.',
    'logo.tooLarge': 'Este logotipo pesa demasiado, incluso reducido. Pruebe con otro.',
    'logo.notFound': 'Este logotipo ya no existe.',
    'logo.saveFailed': 'No se ha podido guardar el logotipo. Inténtelo de nuevo.',
    'eventSettings.welcomeInvalid': 'Este mensaje no es válido.',
    'eventSettings.welcomeTooLong': 'Este mensaje es demasiado largo.',
    'eventSettings.welcomeTooManyLines': 'Este mensaje tiene demasiadas líneas.',
    'eventSettings.saveFailed': 'No se han podido guardar los ajustes. Inténtelo de nuevo.',
    'eventSettings.revealInPast': 'La hora de la revelación debe estar en el futuro.',
    'eventSettings.revealDone':
      'La velada ya se ha revelado: la hora ya no se puede mover ni borrar.',
    'eventSettings.revealInstantInvalid': 'Esta hora de revelación no es válida.',
    'eventSettings.graceSecondsInvalid': 'Este plazo de eliminación no se admite.',
    'eventSettings.retentionDaysInvalid': 'Este plazo de conservación no se admite.',
    'eventSettings.maxPhotosPerGuestInvalid': 'Este número de fotos por invitado no se admite.',
    'wallMixed.wallTooShort': 'El tiempo en el muro debe estar entre 30 segundos y 60 minutos.',
    'wallMixed.wallTooLong': 'El tiempo en el muro debe estar entre 30 segundos y 60 minutos.',
    'wallMixed.slideshowTooShort':
      'El tiempo del pase de fotos debe estar entre 15 segundos y 30 minutos.',
    'wallMixed.slideshowTooLong':
      'El tiempo del pase de fotos debe estar entre 15 segundos y 30 minutos.',
    'eventSettings.wallLanguageInvalid': 'Este idioma no está disponible. Elija uno de la lista.',
    'email.malformed': 'Esta dirección de correo no es válida.',
    'user.notFound': 'Ninguna cuenta corresponde a esta dirección de correo.',
    'membership.alreadyExists': 'Esta persona ya modera este evento.',
    'invitation.tooManyForAddress':
      'Esta dirección ya ha recibido varias invitaciones. Inténtelo de nuevo dentro de una hora.',
    'invitation.notFound':
      'Esta invitación ya no es válida. Pida una nueva a la persona que se la envió.',
    'invitation.signInRequired':
      'Ya existe una cuenta con la dirección de esta invitación. Inicie sesión con esa cuenta: volverá aquí para aceptarla.',
    'terms.notAccepted': 'Para continuar, marque la casilla que acepta las condiciones de uso.',
    'invitation.wrongAccount':
      'Esta invitación estaba destinada a una dirección de correo distinta de la de esta cuenta.',
    'invitation.credentialsRequired':
      'Inicie sesión con la cuenta invitada, o elija un nombre y una contraseña.',
    'accountName.empty': 'Indique su nombre.',
    'accountName.tooLong': 'Este nombre es demasiado largo.',

    'displayName.tooLong': 'El nombre es demasiado largo.',
    'joinCode.wrongLength': 'Este código no tiene el número correcto de caracteres.',
    'joinCode.malformed': 'Este código contiene un carácter inesperado.',

    'reaction.rateLimited': 'Con calma: espere un momento antes de volver a reaccionar.',
    'rate.limited': 'Demasiados intentos. Espere un momento.',

    'event.captionsNotAllowed': 'Los pies de foto no están activados en esta fiesta.',
    'event.reactionsDisabled': 'Las reacciones no están activadas en esta fiesta.',
    'event.guestSelfDeleteDisabled':
      'El organizador no permite que los invitados eliminen sus fotos.',
    'photo.captionEditForbidden': 'Este pie de foto ya no se puede modificar.',
    'photo.deleteForbidden': 'Ya no puede eliminar esta foto por su cuenta.',
    'reaction.alreadyExists': 'Ya ha reaccionado así a esta foto.',
    'reaction.notPublished': 'Esta foto todavía no está en la pantalla.',
    'reaction.notFound': 'Esta reacción ya no existe.',
    'reaction.ownPhoto': 'No puede reaccionar a su propia foto.',
    'upload.noFiles': 'No se ha recibido ninguna foto. Seleccione una e inténtelo de nuevo.',
    'upload.unexpectedField': 'Este envío no se ha podido leer. Inténtelo de nuevo.',
    'request.csrfMissing': 'Esta página ha caducado. Vuelva a cargarla e inténtelo de nuevo.',
    'request.csrfMismatch': 'Esta página ha caducado. Vuelva a cargarla e inténtelo de nuevo.',

    'event.photoLimitReached': 'Ha alcanzado el número de fotos permitido.',
    'photo.pixelBudgetExceeded': 'Esta foto es demasiado grande. Redúzcala e inténtelo de nuevo.',
    'upload.rejected': 'Este envío no se ha podido leer. Inténtelo de nuevo.',
    'event.notModeratable': 'Este evento está archivado: las decisiones ya no se aplican.',
    'membership.lastOwner': 'Un evento debe conservar al menos un propietario.',
    'membership.notFound': 'Esta persona no modera este evento.',
    'membership.notChangeable': 'La función de esta persona no se puede cambiar aquí.',
    'guest.notFound': 'Este invitado ya no aparece en la lista. Actualice la página.',

    'event.scheduleOutOfOrder': 'El final debe ser posterior a la apertura.',
    'event.scheduleInPast':
      'Esta hora ya ha pasado. Compruebe la fecha: para el final de la fiesta, elija el día siguiente.',
    'event.scheduleInvalid': 'Estas fechas no se pueden leer. Elíjalas de nuevo.',

    'event.clipsNotAllowed': 'Los vídeos no están activados en esta fiesta.',
    'clip.queueFull': 'Se están procesando muchos vídeos. Inténtelo de nuevo dentro de un minuto.',
    'clip.transcoderUnavailable': 'Este servidor no puede procesar vídeos. Avise al organizador.',
    'clip.unsupportedFormat': 'Este archivo no es un vídeo. Formatos aceptados: MP4, MOV, WebM.',
    'clip.corrupt': 'Este vídeo parece dañado. Pruebe con otro.',
    'clip.noVideoStream': 'Este archivo no contiene imagen. Pruebe con otro.',
    'clip.durationUnknown': 'No se puede leer la duración de este vídeo. Pruebe con otro.',
    'clip.tooShort': 'Este vídeo es demasiado corto.',
    'clip.tooLong': 'Este vídeo es demasiado largo. Grabe una secuencia más corta.',
    'clip.trimInvalid': 'Este fragmento no es válido. Elija otro.',
    'clip.trimOutOfRange': 'El fragmento elegido sobrepasa el final del vídeo. Elija otro.',
    'clip.transcodeFailed': 'Este vídeo no se ha podido procesar. Pruebe con otro.',
    'clip.transcodeTimedOut': 'Este vídeo es demasiado pesado para procesarlo. Pruebe con otro.',
    'clip.storageFailed': 'Este vídeo no se ha podido guardar. Inténtelo de nuevo.',
    'clip.sourceMissing': 'Este vídeo ya no está disponible. Envíelo de nuevo.',
    'clip.stageFailed': 'Este vídeo no se ha podido recibir. Inténtelo de nuevo.',
    'clip.abandoned': 'El procesamiento de este vídeo se ha interrumpido. Envíelo de nuevo.',
    'clip.sourceByteSizeInvalid': 'Este archivo está vacío. Elija otro.',
    'clip.transcodeCancelled':
      'El procesamiento de este vídeo se ha interrumpido. Se reanudará automáticamente.',
    'clip.probeUnreadable': 'Este vídeo no se ha podido analizar. Inténtelo de nuevo.',
    'clip.pixelBudgetExceeded':
      'Este vídeo es demasiado grande. Grabe con una resolución más baja.',
    'clipJob.notFound': 'Este vídeo ya no existe.',
    'clipJob.illegalTransition': 'Esta acción no es posible en este vídeo.',
    'photo.rangeNotSatisfiable': 'Esta parte del archivo no existe.',

    'mission.notFound': 'Esta misión ya no existe. Recargue la página.',
    'mission.duplicate': 'Esta misión ya existe.',
    'mission.limitReached': 'Ha alcanzado el número máximo de misiones.',
    'mission.promptEmpty': 'Escriba lo que pide la misión.',
    'mission.promptTooLong': 'Este texto es demasiado largo para la pantalla.',
    'mission.promptInvalid': 'Este texto no es válido.',
    'challenge.alreadyRunning': 'Ya hay un reto en curso. Deténgalo antes de lanzar otro.',
    'challenge.limit': 'Este evento ha alcanzado el número de retos permitido.',
    'challenge.eventNotOpen': 'Un reto solo se puede lanzar mientras el evento está abierto.',
    'challenge.durationInvalid': 'Esta duración no es válida.',
    'announcement.textInvalid': 'Escriba el texto del anuncio (80 caracteres como máximo).',
    'announcement.atInvalid': 'Esa hora ya ha pasado. Use «Lanzar ahora».',
    'announcement.kindInvalid': 'Ese tipo de anuncio no es válido.',
    'announcement.durationInvalid': 'Esa duración no es válida para este tipo de anuncio.',
    'announcement.countdownInvalid': 'Esa cuenta atrás no es válida para este tipo de anuncio.',
    'announcement.notFound': 'Este anuncio ya no existe. Recargue la página.',
    'announcement.overlap': 'Hay otro anuncio previsto para ese momento.',
    'announcement.showing': 'Ya hay un anuncio en pantalla.',
    'announcement.locked': 'Este anuncio está en pantalla: quítelo para corregirlo.',
    'announcement.limit': 'Ha alcanzado los 50 anuncios. Elimine algunos.',
    'announcement.eventNotOpen': 'La fiesta no está abierta: el anuncio no se mostrará.',
    'wallRemote.eventNotOpen': 'El mando funciona durante la fiesta.',
    'wallRemote.notOnWall': 'Esta foto no se ve en el muro y no se puede destacar.',
    'wallRemote.durationInvalid': 'Esta duración no es válida.',
    'wallRemote.momentDisabled': 'El momento especial está desactivado: ajústelo en Apariencia.',
    'wallRemote.noMoment': 'Este ambiente no tiene ningún momento que lanzar.',
    'announcement.notShowing': 'Este anuncio ya no está en pantalla.',

    'eventTheme.accentHueInvalid': 'Ese color no se reconoce. Elija uno de la lista.',
    'eventTheme.accentUnreadable':
      'Ese color no sería legible en la pantalla de la sala. Elija uno de la lista.',
    'eventTheme.accentTooCloseToStatus':
      'Ese color se parece demasiado a los colores de estado de la aplicación. Elija otro matiz.',
    'gallery.notAvailable': 'Este enlace ya no está disponible.',
    'gallery.passwordRequired': 'Este álbum está protegido con contraseña.',
    'gallery.wrongPassword': 'Contraseña incorrecta.',
    'gallery.tooManyAttempts':
      'Demasiados intentos. Vuelva a intentarlo dentro de un cuarto de hora.',
    'gallery.cursorInvalid': 'La lista de fotos ha cambiado. Vuelva a cargar la página.',
    'shareLink.lifetimeInvalid': 'Elija una duración de entre 1 y 90 días.',
    'shareLink.mailing':
      'Los correos del enlace anterior aún se están enviando. Inténtelo de nuevo en un momento.',

    'upload.busy': 'Se están realizando muchos envíos. Inténtelo de nuevo en un momento.',
    'upload.timedOut': 'El envío ha tardado demasiado. Inténtelo de nuevo.',
    'storage.boxFull': 'No queda espacio para guardar este archivo. Avise al organizador.',
    /* ---- The host's venue photograph (ADR 0010, decision 8). ---- */
    'venuePhoto.tooLarge': 'Esta foto pesa demasiado, incluso reducida. Pruebe con otra.',
    'venuePhoto.notFound': 'Esta foto ya no existe.',
    'venuePhoto.saveFailed': 'No se ha podido guardar la foto. Inténtelo de nuevo.',
    /* ---- Added by spec 29: the host's invitation form. ---- */
    'guestInvite.titleTooLong': 'Este título es demasiado largo: 80 caracteres como máximo.',
    'guestInvite.titleInvalid': 'Este título no es válido.',
    'guestInvite.venueTooLong':
      'Este nombre de lugar es demasiado largo: 80 caracteres como máximo.',
    'guestInvite.venueInvalid': 'Este nombre de lugar no es válido.',
    'guestInvite.addressTooLong': 'Esta dirección es demasiado larga: 160 caracteres como máximo.',
    'guestInvite.addressTooManyLines': 'La dirección ocupa dos líneas como máximo.',
    'guestInvite.addressInvalid': 'Esta dirección no es válida.',
    'guestInvite.messageTooLong': 'Su mensaje es demasiado largo: 500 caracteres como máximo.',
    'guestInvite.messageTooManyLines': 'Su mensaje ocupa ocho líneas como máximo.',
    'guestInvite.messageInvalid': 'Este mensaje no es válido.',
    'guestInvite.startsAtInvalid': 'Esta fecha de inicio no es válida.',
    'guestInvite.endsAtInvalid': 'Esta fecha de fin no es válida.',
    'guestInvite.endBeforeStart': 'El fin debe ser posterior al inicio.',
    'guestInvite.tooLong': 'El fin debe caer dentro de los 7 días siguientes al inicio.',
    'guestInvite.endNeedsStart': 'Añada un inicio antes del fin.',
    'guestInvite.badTimeZone': 'Esta zona horaria no se reconoce.',
    'guestInvite.timeZoneRequired': 'Elija la zona horaria de la fiesta.',
    'guestInvite.languageInvalid': 'Este idioma no está disponible.',
    'guestInvite.needsDate': 'Añada la fecha del evento antes de activar la invitación.',
    'guestInvite.dateBelongsToEvent':
      'La fecha se cambia ahora con el botón «Guardar la fecha». Recargue la página.',
    'event.endNeedsTime': 'Una hora de fin necesita una hora de inicio.',
    'guestInvite.eventArchived': 'El evento está archivado: la invitación ya no puede cambiar.',
    'guestInvite.eventClosed': 'El evento ha terminado: la fiesta ya no se puede cancelar.',
    'rsvp.notFound': 'Esta respuesta ya no existe.',
    'rsvp.closed': 'Las respuestas están cerradas.',
    'rsvp.off': 'El anfitrión no pide respuestas por ahora.',
    'rsvp.tooMany': 'Esta invitación ha alcanzado su número máximo de respuestas.',
    'rsvp.emailInvalid': 'Esta dirección de correo no es válida.',
    'rsvp.emailOff': 'Esta invitación no envía correos por ahora.',
    'rsvp.emailTooManyChanges':
      'Ha cambiado de dirección demasiadas veces hoy. Inténtelo de nuevo mañana.',
    'rsvp.inviteRequired': 'Guarde primero la invitación.',
    'rsvp.nameEmpty': 'Indique su nombre y apellido.',
    'rsvp.nameInvalid': 'Este nombre no es válido.',
    'rsvp.nameTooLong': 'Este nombre es demasiado largo: 60 caracteres como máximo.',
    'rsvp.answerInvalid': 'Elija una respuesta.',
    'rsvp.maybeNotOffered': '«Quizás» no se ofrece para esta fiesta.',
    'rsvp.adultsRequired': 'Hace falta al menos un adulto.',
    'rsvp.partyTooBig': 'Son demasiados para este formulario.',
    'rsvp.countInvalid': 'Este número de personas no es válido.',
    'rsvp.dietInvalid': 'Este texto no es válido.',
    'rsvp.dietTooLong': 'Este texto es demasiado largo: 120 caracteres como máximo.',
    'rsvp.messageInvalid': 'Estas palabras no son válidas.',
    'rsvp.messageTooLong': 'Este texto es demasiado largo: 280 caracteres como máximo.',
    'rsvp.messageTooManyLines': 'Este texto cabe en cuatro líneas como máximo.',
    'rsvp.enabledInvalid': 'Este ajuste no es válido.',
    'rsvp.deadlineInvalid': 'Esta fecha límite no es válida.',
    'rsvp.deadlineNeedsDate': 'Añada primero la fecha del evento.',
    'rsvp.deadlineAfterStart': 'La fecha límite no puede ser posterior al día de la fiesta.',
    'rsvp.formInvalid': 'Este ajuste del formulario no es válido.',
    'rsvp.partyMaxInvalid': 'El número de personas va de 1 a 10.',
    'rsvp.companionsInvalid': 'Estos nombres no son válidos.',
    'rsvp.companionTooLong': 'Un nombre es demasiado largo: 40 caracteres como máximo.',
    'rsvp.companionsTooMany': 'Hay demasiados nombres para el número de personas.',
    'rsvp.mealsInvalid': 'Estos menús no son válidos: de 2 a 6 menús, todos distintos.',
    'rsvp.mealsTooMany': 'Hay más menús que personas.',
    'rsvp.mealNotOffered':
      'Los menús han cambiado: la página se acaba de actualizar. Elija de nuevo.',
    'rsvp.answersInvalid': 'Estas respuestas no son válidas.',
    'rsvp.answerTooLong': 'Una respuesta es demasiado larga: 120 caracteres como máximo.',
    'rsvp.answerNotAnOption':
      'Las opciones han cambiado: la página se acaba de actualizar. Elija de nuevo.',
    'eventMenu.invalid': 'Este menú no es válido: 7 momentos como máximo.',
    'eventMenu.courseLabelInvalid': 'El nombre de un momento tiene 30 caracteres como máximo.',
    'eventMenu.dishInvalid': 'Un plato tiene 80 caracteres como máximo.',
    'eventMenu.tooManyDishes': 'Hay demasiados platos: 6 por momento y 16 como máximo.',
    'guestInvite.practicalInfoInvalid':
      'Esta información práctica no es válida: seis bloques como máximo, uno de cada tipo.',
    'guestInvite.practicalTextInvalid':
      'El texto de un bloque tiene de 1 a 300 caracteres, en cuatro líneas como máximo.',
    'guestInvite.practicalTitleInvalid': 'Ponga un título al bloque, 40 caracteres como máximo.',
    'guestInvite.practicalUrlInvalid':
      'Este enlace no es válido: debe empezar por https:// y nombrar un sitio web.',
    'guestInvite.addressAfterReplyInvalid': 'Este ajuste no es válido.',
    'guestInvite.addressForReplies': 'La dirección se muestra a quienes vienen.',
    'rsvp.momentScheduleInvalid':
      'Este programa no es válido: una hora como 16:30, un lugar de 80 caracteres como máximo.',
    'rsvp.questionsInvalid':
      'Estas preguntas no son válidas: tres como máximo, y de 2 a 6 opciones en una pregunta de opciones.',
    'rsvp.momentsInvalid': 'Estos momentos no son válidos: cuatro como máximo, todos distintos.',
    'rsvp.momentsRequired': 'Elija al menos un momento.',
    'household.momentsInvalid': 'Estos momentos no son válidos para este hogar.',
    'rsvp.capacityInvalid': 'El número de plazas va de 1 a 2000.',
    'rsvp.full': 'No quedan plazas suficientes para ese número: redúzcalo o avise al anfitrión.',
    'household.nameEmpty': 'Indique un nombre de hogar.',
    'household.nameInvalid': 'Este nombre de hogar no es válido.',
    'household.nameTooLong': 'Este nombre es demasiado largo: 80 caracteres como máximo.',
    'household.placesInvalid': 'El número de plazas va de 1 a 10.',
    'household.placesExceeded': 'Esta respuesta cuenta más personas de las plazas del hogar.',
    'household.tooMany': 'La lista está llena: 500 hogares como máximo.',
    'household.notFound': 'Este hogar ya no existe.',
    'household.alreadyAnswered': 'Ya hay otra respuesta asociada a este hogar.',
    'household.importTooLong': 'La lista es demasiado larga: 300 líneas como máximo.',
    'household.importInvalid': 'Esta lista no es válida.',
    'household.tokenInvalid': 'Este enlace de hogar no es válido.',
    'guestInvite.notFound': 'Esta invitación aún no existe. Guárdela primero.',
  },

  /** The guestbook, guest side (spec 01). What guests and hosts write is never translated. */
  guestbook: {
    title: 'Libro de honor',
    helpManual: 'Unas palabras para la fiesta. El organizador las lee antes de mostrarlas.',
    helpAuto: 'Su mensaje aparece en el libro de honor.',
    open: 'Dejar un mensaje',
    label: 'Su mensaje',
    placeholder: 'Su mensaje…',
    counter: (length: number, max: number) => `${t.number(length)} / ${t.number(max)}`,
    counterNear: (left: number) =>
      t.count(left, {
        one: 'Queda 1 carácter.',
        other: `Quedan ${t.number(left)} caracteres.`,
      }),
    counterFull: 'Límite alcanzado.',
    send: 'Enviar mi mensaje',
    cancel: 'Cancelar',
    thanksManual: '¡Gracias! Su mensaje se mostrará cuando el organizador lo apruebe.',
    thanksAuto: '¡Gracias! Su mensaje está en el libro de honor.',
    mine: 'Mis mensajes',
    statusPending: 'Pendiente de aprobación',
    statusPublished: 'En la pantalla',
    statusPublishedNotOnWall: 'Publicado, no se muestra en la pantalla',
    statusRejected: 'No seleccionado',
    statusHidden: 'Retirado de la pantalla',
    remove: 'Retirar este mensaje',
    removeTitle: '¿Retirar este mensaje definitivamente?',
    removeConfirm: 'Retirar',
    removeCancel: 'Conservar',
    removed: 'Mensaje retirado.',
    tooLong: (max: number) => `Mensaje demasiado largo (${t.number(max)} caracteres como máximo).`,
    errors: {
      'guestbook.empty': 'Escriba al menos una palabra.',
      'guestbook.invalid': 'Este mensaje no se puede enviar tal cual.',
      'guestbook.tooManyLines': 'Mensaje demasiado alto: hágalo más corto.',
      'guestbook.limitReached':
        'Ya ha dejado 3 mensajes, de texto o de voz. Retire uno para dejar otro.',
      'guestbook.voiceDisabled': 'Los mensajes de voz están desactivados por ahora.',
      'guestbook.voiceEventFull': 'El libro de honor está lleno.',
      'voice.queueFull': 'Inténtelo de nuevo dentro de un momento.',
      'voice.unsupportedFormat': 'Este archivo no es un mensaje de voz legible.',
      'voice.notAudio': 'Este archivo no es un mensaje de voz legible.',
      'voice.corrupt': 'Este archivo no es un mensaje de voz legible.',
      'voice.tooLong': 'Este mensaje de voz es demasiado largo.',
      'voice.tooShort': 'Este mensaje de voz es demasiado corto.',
      'guestbook.eventFull': 'El libro de honor está completo.',
      'guestbook.disabled': 'El libro de honor no está abierto por el momento.',
      'event.notAcceptingUploads': 'El libro de honor no está abierto por el momento.',
      'guestbook.deleteForbidden':
        'Este mensaje ya no se puede retirar. Pídaselo al organizador: puede eliminarlo.',
      'event.guestSelfDeleteDisabled':
        'El organizador no ha activado la retirada. Pídaselo: puede eliminar un mensaje.',
      'guestbook.notFound': 'Este mensaje ya no existe.',
      'guestbook.deleteFailed': 'No se pudo retirar. Inténtelo de nuevo o pídaselo al organizador.',
      'rate.limited': 'Demasiados mensajes a la vez, inténtelo de nuevo en un minuto.',
    },
    eraseBody:
      'Sus fotos, vídeos, leyendas, mensajes del libro de honor, incluidos sus mensajes de voz, reacciones y su nombre se borrarán de la fiesta: de la pantalla, del álbum y de la lista del organizador. Es definitivo.',
    noticeWhatHappens: 'Qué pasa con sus fotos y sus mensajes',
    noticeWhoSees: 'Quién ve sus fotos y sus mensajes',
    noticeHowLong: 'Cuánto tiempo se guardan',
    noticeRemoval: 'Cómo retirar uno',
    noticeMessagePublication: {
      afterReview:
        'Un mensaje del libro de honor lo lee el organizador antes de que pueda pasar a la pantalla.',
      immediate:
        'Un mensaje del libro de honor puede pasar a la pantalla en cuanto se envía. El organizador puede retirarlo en cualquier momento.',
    },
    noticeMessageAudience:
      'Sus mensajes los leen el organizador y su equipo, y pueden mostrarse en la pantalla de la fiesta. No aparecen en «Fotos de la velada».',
    noticeMessageBook:
      'El organizador puede incluir sus palabras, con su nombre, en el libro de fotos de la fiesta, y puede mandarlo imprimir.',
    noticeMessageRetention:
      'Sus mensajes se guardan tanto tiempo como las fotos y se borran con ellas.',
    noticeMessageRemoval:
      'Un mensaje se retira como una foto, desde «Mis mensajes» y en las mismas condiciones.',
  },

  /**
   * The voice message of the guestbook, guest side (spec 25): recording it, listening before sending,
   * where it stands afterwards and what the privacy notice says about it. What a guest says is never
   * translated and never appears here, only the words around it. Never "IA", "intelligent" or
   * "transcription" in a sentence of this table: nothing listens to a voice but the organiser.
   */
  guestbookVoice: {
    open: 'Dejar un mensaje de voz',
    record: 'Grabar',
    stop: 'Detener',
    clock: (elapsed: string, max: string) => `${elapsed} / ${max}`,
    recordingAnnounce: 'Grabación en curso',
    nearEnd: 'Quedan 10 segundos',
    recordedAnnounce: (duration: string) => `Grabación terminada, ${duration}`,
    closeToTheMicrophone: 'Hable cerca del teléfono: las personas a su alrededor pueden oírse',
    listen: 'Escuchar',
    listenPause: 'Pausar',
    restart: 'Volver a empezar',
    send: 'Enviar mi mensaje de voz',
    cancel: 'Cancelar',
    captionLabel: 'Unas palabras para acompañarlo',
    micBlocked:
      'El micrófono está bloqueado. Autorícelo en los ajustes del navegador y vuelva aquí.',
    micUnavailableHere:
      'El micrófono no está disponible en esta página. Vuelva a abrir el enlace del evento.',
    micMissing:
      'No se ha podido usar ningún micrófono en este dispositivo. Puede escribir una nota en su lugar.',
    tooShort: 'Demasiado corto: hable al menos un segundo.',
    writeInstead: 'Escribir una nota en su lugar',
    openInBrowser: 'Para dejar un mensaje de voz, abra esta página en Safari o Chrome.',
    previewFailed: 'La vista previa no se reproduce aquí, pero puede enviarlo igualmente',
    interrupted: (duration: string) =>
      `La grabación se detuvo porque se salió de la página. Dura ${duration}.`,
    notKept: 'No se pudo guardar la grabación en su teléfono. Vuelva a grabarla.',
    helpManual: 'El organizador decide si conserva su mensaje.',
    helpAuto:
      'Su mensaje se guarda en el libro de honor. Solo el organizador y su equipo pueden escucharlo.',
    thanksManual: '¡Gracias! El organizador decidirá si conserva su mensaje.',
    thanksAuto: '¡Gracias! Su mensaje de voz se ha recibido.',
    waitingNetwork: 'Su mensaje de voz espera una red.',
    offlineHintKeepOpen:
      'Mantenga esta página abierta: sus fotos y su mensaje de voz saldrán en cuanto vuelva la red.',
    keptOnPhone: 'Su grabación se queda en su teléfono.',
    messageLabel: (duration: string | null) =>
      duration === null ? 'Mensaje de voz' : `Mensaje de voz, ${duration}`,
    statusProcessing: 'En proceso',
    statusPublished: 'En el libro de honor',
    failed: 'No se pudo guardar su mensaje de voz. Vuelva a grabarlo.',
    retry: 'Reintentar',
    localWaiting: 'Esperando una red',
    localBlocked: 'Guardado en su teléfono',
    saveToPhone: 'Guardar en mi teléfono',
    deleteLocal: 'Eliminar',
    noticeVoiceAudience: 'Su mensaje de voz solo lo oyen el organizador y su equipo.',
    noticeVoiceNeverRoom:
      'Nunca se reproduce en la pantalla de la sala ni lo oyen los demás invitados.',
    noticeVoicePublication: {
      afterReview: 'El organizador decide si conserva su mensaje.',
      immediate: 'Su mensaje se guarda enseguida en el álbum, sin escucha previa.',
    },
    noticeVoiceRetention: 'Se conserva como sus fotos y va al álbum que descarga el organizador.',
    noticeVoiceRetentionDays: (count: number) =>
      t.count(count, {
        one: 'Se conserva como sus fotos (1 día después del cierre) y va al álbum que descarga el organizador.',
        other: `Se conserva como sus fotos (${t.number(count)} días después del cierre) y va al álbum que descarga el organizador.`,
      }),
    noticeVoiceMicrophone:
      'El micrófono solo funciona durante la grabación. La grabación se queda en su teléfono hasta que la envíe.',
    noticeVoiceSealed:
      'Los mensajes de voz se mantienen en secreto hasta el final de la velada, salvo decisión del organizador.',
    noticeVoiceRemovalSeconds: (count: number) =>
      t.count(count, {
        one: 'Puede retirar su mensaje de voz durante 1 segundo después de enviarlo.',
        other: `Puede retirar su mensaje de voz durante ${t.number(count)} segundos después de enviarlo.`,
      }),
    noticeVoiceRemovalMinutes: (count: number) =>
      t.count(count, {
        one: 'Puede retirar su mensaje de voz durante 1 minuto después de enviarlo.',
        other: `Puede retirar su mensaje de voz durante ${t.number(count)} minutos después de enviarlo.`,
      }),
    noticeVoiceRemovalHours: (count: number) =>
      t.count(count, {
        one: 'Puede retirar su mensaje de voz durante 1 hora después de enviarlo.',
        other: `Puede retirar su mensaje de voz durante ${t.number(count)} horas después de enviarlo.`,
      }),
    noticeVoiceRemovalAskHost: 'Para retirar un mensaje de voz, pídaselo al organizador.',
  },

  moderation: {
    title: 'Moderación',
    // Navigation pass, batch C: the way to the other console.
    openMobile: 'Versión para teléfono, foto a foto',
    intro: 'Nada aparece en la pantalla sin su aprobación.',
    pending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto pendiente`,
        other: `${t.number(count)} fotos pendientes`,
      }),
    empty: 'Nada que aprobar por ahora.',
    emptyHint: 'Las fotos nuevas llegan aquí automáticamente.',
    introAuto: 'Las fotos van directamente a la pantalla.',
    introAutoHeld: 'Sin aprobación: en pantalla en la revelación.',
    introAutoMessages: 'Los mensajes se publican sin esperar su aprobación.',
    modeSettingLink: 'Ajustar',
    modeSettingName: 'Ajustar la moderación',
    emptyHintAuto: 'Las fotos nuevas se publican sin aprobación: las encontrará en «En pantalla».',
    publish: 'Publicar',
    reject: 'Rechazar',
    hide: 'Retirar de la pantalla',
    undo: 'Deshacer',
    undone: 'Decisión deshecha.',
    selectAll: 'Seleccionar todo',
    clearSelection: 'Deseleccionar todo',
    bulkPublish: (count: number) => `Publicar (${t.number(count)})`,
    bulkReject: (count: number) => `Rechazar (${t.number(count)})`,
    bulkSkipped: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto omitida: acción imposible.`,
        other: `${t.number(count)} fotos omitidas: acción imposible.`,
      }),
    filterAll: 'Todas',
    filterPending: 'Pendientes',
    filterPublished: 'En pantalla',
    filterPublishedMessages: 'En el libro de honor',
    filterRejected: 'Rechazadas',
    filterHidden: 'Retiradas',
    by: (name: string) => `por ${name}`,
    byAnonymous: 'Invitado anónimo',
    shortcuts: 'Atajos',
    shortcutsLine:
      'J/K navegar · P publicar · R rechazar · H retirar de la pantalla · Z deshacer (salvo rechazo) · Espacio seleccionar · Esc deseleccionar · F favorita',
    queueLabel: 'Fotos por moderar',
    filterLabel: 'Filtrar por estado',
    emptyFiltered: 'Ninguna foto en esta categoría.',
    emptyFilteredHint: 'Cambie de filtro para ver las demás fotos.',
    loadFailed: 'No se ha podido cargar la cola de moderación.',
    live: 'Actualizaciones en directo',
    liveLost: 'Conexión perdida — se está reintentando.',
    // The word beside the border colour and the icon, so the status survives stage
    // lighting and a red-green colourblind host.
    statePending: 'Pendiente',
    statePublished: 'En pantalla',
    stateRejected: 'Rechazada',
    stateHidden: 'Retirada de la pantalla',
    selected: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto seleccionada`,
        other: `${t.number(count)} fotos seleccionadas`,
      }),
    /**
     * Goes inside «la foto de …». Indefinite rather than definite, because Spanish
     * contracts «de el» to «del» and the phrase is built by interpolation, so a
     * definite article here would render «la foto de el invitado anónimo».
     */
    anonymousInName: 'un invitado anónimo',
    selectPhoto: (author: string) => `Seleccionar la foto de ${author}`,
    publishPhoto: (author: string) => `Publicar la foto de ${author}`,
    rejectPhoto: (author: string) => `Rechazar la foto de ${author}`,
    hidePhoto: (author: string) => `Retirar de la pantalla la foto de ${author}`,
    enlargePhoto: (author: string) => `Ampliar la foto de ${author}`,
    photoOf: (author: string) => `Foto de ${author}`,
    photoAlt: (author: string) => `Foto enviada por ${author}`,
    photoAltWithCaption: (caption: string, author: string) =>
      `${caption} — foto enviada por ${author}`,
    previousPhoto: 'Foto anterior',
    nextPhoto: 'Foto siguiente',
    bulkHide: (count: number) => `Retirar de la pantalla (${t.number(count)})`,
    published: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto publicada.`,
        other: `${t.number(count)} fotos publicadas.`,
      }),
    refused: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto rechazada.`,
        other: `${t.number(count)} fotos rechazadas.`,
      }),
    removed: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto retirada de la pantalla. Sigue en su álbum.`,
        other: `${t.number(count)} fotos retiradas de la pantalla. Siguen en su álbum.`,
      }),
    highlight: 'Favorita',
    highlightAddHint: 'Marcar como favorita',
    highlightRemoveHint: 'Quitar de favoritas',
    decisionFailed: 'No se ha podido guardar la decisión. Inténtelo de nuevo.',
    undoFailed: 'No se ha podido deshacer la decisión. Inténtelo de nuevo.',
    deletePhoto: 'Eliminar',
    deletePhotoOf: (author: string) => `Eliminar definitivamente la foto de ${author}`,
    confirmDeleteTitle: '¿Eliminar esta foto?',
    confirmDeleteBody:
      'Desaparece de la pantalla, del álbum y del móvil de su autor, y su archivo se borra del servidor. Nada la hará volver. Una copia que un invitado ya haya guardado se queda en su móvil.',
    confirmDeleteLabel: 'Eliminar definitivamente',
    deleted: 'Foto eliminada.',
    deleteFailed: 'No se ha podido eliminar la foto. Inténtelo de nuevo.',
    dimensions: (width: number, height: number) => `${width} × ${height} píxeles`,
    noCaption: 'Sin pie de foto',

    /* ---- Moderation traps pass (MOD-1, MOD-4, MOD-9, MOD-13). Keep additions inside this block. ---- */
    nothingToUndo: 'Nada que deshacer.',
    /** Z after refusing a photo that was waiting: nothing takes that back, so say where it went. */
    refusalNotUndoable:
      'Un rechazo no se puede deshacer. La foto está en Rechazadas y se puede publicar desde ahí.',
    undoPublish: 'Retirar',
    seeRejected: 'Ver en Rechazadas',
    republish: 'Volver a poner en pantalla',
    republishPhoto: (author: string) => `Volver a poner en pantalla la foto de ${author}`,
    publishAnyway: 'Publicar de todos modos',
    publishAnywayPhoto: (author: string) => `Publicar de todos modos la foto de ${author}`,
    alreadyOnScreen: 'Esta foto ya está en pantalla.',
    alreadyRefused: 'Esta foto ya está rechazada.',
    messageAlreadyPublished: 'Este mensaje ya está publicado.',
    messageAlreadyRefused: 'Este mensaje ya está rechazado.',
    messageNotPublished: 'Este mensaje no está publicado.',
    notOnScreen: 'Esta foto no está en pantalla.',
    decisionsExplained:
      'Retirar de la pantalla: la foto sigue en su álbum. Rechazar: sale del álbum y su autor la ve como «No seleccionada».',
    filterRejectedHint: 'Fuera del álbum. El invitado las ve como «No seleccionada».',
    filterHiddenHint: 'Retiradas de la pantalla. Siguen en su álbum.',
    confirmRejectTitle: (count: number) => `¿Rechazar ${t.number(count)} fotos?`,
    confirmRejectBody:
      'Sus autores las verán como «No seleccionada» y saldrán del álbum. Esta decisión no se puede deshacer.',
    confirmRejectLabel: (count: number) => `Rechazar ${t.number(count)} fotos`,

    videoBadge: 'Vídeo',
    videoLength: (seconds: number) => `Vídeo · ${seconds} s`,
    watchVideo: (author: string) => `Ver el vídeo de ${author}`,
    playVideo: (author: string) => `Reproducir el vídeo de ${author}`,
    pauseVideo: (author: string) => `Pausar el vídeo de ${author}`,
    videoOf: (author: string) => `Vídeo de ${author}`,
    videoAlt: (author: string) => `Vídeo enviado por ${author}`,
    videoAltWithCaption: (caption: string, author: string) =>
      `${caption} — vídeo enviado por ${author}`,
    videoMuted: 'No se ha podido activar el sonido: este vídeo se reproduce sin sonido.',
    videoUnplayable:
      'Este vídeo no se puede reproducir aquí. Solo se muestra la imagen de vista previa.',
    /* Spec 15: the guestbook's tab in the console. Its own block, at the end. */
    tabPhotos: 'Fotos',
    tabMessages: 'Mensajes',
    tabsLabel: 'Lo que modera',
    tabCounted: (label: string, count: number) => `${label}, ${t.number(count)} por revisar`,
    tabFresh: (label: string, count: number) => `${label}, ${t.number(count)} nuevos por leer`,
    messagesPendingAnnounce: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} mensaje en espera`,
        other: `${t.number(count)} mensajes en espera`,
      }),
    messagesEmptyFiltered: 'Ningún mensaje en esta categoría.',
    messagesEmptyFilteredHint: 'Cambie de filtro para ver los demás mensajes.',
    messagesEmpty: 'Nada que revisar por ahora.',
    messagesEmptyHint: 'Las notas de sus invitados llegan aquí automáticamente.',
    messagesEmptyHintAuto:
      'Los mensajes nuevos se publican sin aprobación: los encontrará en «En pantalla».',
    messagesEmptyHintAutoOffWall:
      'Los mensajes nuevos se publican sin validación: los encontrará en «Publicados».',
    messagePublished: (author: string) => `Mensaje de ${author} publicado.`,
    messageRejected: (author: string) => `Mensaje de ${author} rechazado.`,
    messageHidden: (author: string) => `Mensaje de ${author} retirado de la pantalla.`,
    messageRemoved: (author: string) => `Mensaje de ${author} retirado del libro de firmas.`,
    messagesListLabel: 'Mensajes del libro de oro',
    messagesLoadFailed: 'No se pudieron cargar los mensajes.',
    /* Spec 15, phone console: messages. */
    messageOf: (author: string) => `Mensaje de ${author}`,
    onScreenMessagesTitle: 'Últimos mensajes en pantalla',
    onScreenMessagesEmpty: 'Todavía no hay mensajes en pantalla.',
    publishedMessagesTitle: 'Últimos mensajes publicados',
    publishedMessagesEmpty: 'Todavía no hay mensajes publicados.',
    publishMessageOf: (author: string) => `Publicar el mensaje de ${author}`,
    rejectMessageOf: (author: string) => `Rechazar el mensaje de ${author}`,
    readMessage: 'Leer',
    readMessageOf: (author: string) => `Leer el mensaje de ${author}`,
  },

  /* The guest's view of the evening: the published photographs, with the reactions. */
  feed: {
    title: 'Las fotos de la velada',
    link: 'Ver las fotos de la velada',
    back: 'Enviar fotos',
    refresh: 'Actualizar',
    more: 'Ver más fotos',
    empty: 'Todavía no hay ninguna foto en la pantalla.',
    emptyHint: 'Las fotos que aprueben los organizadores aparecerán aquí.',
    failed: 'No se han podido cargar las fotos. Inténtelo de nuevo.',
    own: 'Su foto',
    /* Navigation pass, batch A: a gallery the server no longer serves. */
    unavailable: 'Esta fiesta ya no se muestra.',
    unavailableHint:
      'La fiesta ha terminado, así que aquí no hay fotos que ver. Pida a los organizadores el enlace del álbum.',
    /* Spec 24: saving a photograph from the feed. */
    saving: 'Guardando…',
    saveReady: 'Toque para guardarla',
    /** The accessible name of a save button: its word, then the photograph it is under. */
    saveNamed: (action: string, description: string) => `${action}: ${description}`,
    /* UX pass H3: what the button under a photograph does is a download, so it says so. */
    download: 'Descargar',
    saveDownloaded: 'Foto descargada.',
    saveNetworkFailed:
      'No se ha podido recuperar la foto. Vuelva a intentarlo cuando regrese la red.',
    saveBusy:
      'Muchos invitados están guardando a la vez. Vuelva a intentarlo dentro de un momento.',
    saveGone: 'Esta foto ya no está disponible.',
    saveMediaMissing: 'No se ha podido recuperar la foto.',
    saveDisabled: 'El organizador ha desactivado el guardado.',
    saveRevoked: 'El organizador ha retirado su acceso.',
    /** A lapsed access reads by the state of the evening: open, the code reopens it; over, only the album's link is left. */
    saveExpiredOpen:
      'Su acceso a la fiesta ha caducado. Vuelva a abrir la fiesta con el código o el enlace que recibió.',
    saveExpiredClosed:
      'Su acceso a la fiesta ha caducado. Pida a los organizadores el enlace del álbum.',
    saveHelpSheet: 'En la hoja que se abre, elija «Guardar imagen» para ponerla en Fotos.',
    saveHelpFiles:
      'La foto está en la app Archivos, en la carpeta Descargas. Para que vaya a Fotos, abra la fiesta en Safari: en la aplicación de mensajería, toque Compartir y luego «Abrir en Safari».',
    /* The live feed (ADR 0026): the pill that counts what arrived while the guest was scrolled, and the placeholder of a removed photo. */
    newPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto nueva`,
        other: `${t.number(count)} fotos nuevas`,
      }),
    /** The accessible name of that pill. */
    newPhotosShow: (count: number) =>
      t.count(count, {
        one: 'Mostrar la foto nueva',
        other: `Mostrar las ${t.number(count)} fotos nuevas`,
      }),
    retired: 'Foto retirada',
    retiredHint: 'Esta foto se ha retirado de la fiesta.',
  },

  wall: {
    empty: 'Las primeras fotos llegarán enseguida',
    offline: 'Nuevas fotos a la espera de la red',
    paused: 'Muro en pausa',

    /* ---- Spec 11: the souvenir counter and the new-photo signal. Keep additions inside this block. ---- */
    souvenirCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} recuerdo compartido`,
        other: `${t.number(count)} recuerdos compartidos`,
      }),
    arrivalPhoto: 'Nueva foto añadida',
    arrivalClip: 'Nuevo vídeo añadido',
    arrivalPhotos: (count: number) => `${t.number(count)} fotos nuevas`,
    arrivalClips: (count: number) => `${t.number(count)} vídeos nuevos`,
    arrivalMixed: (count: number) => `${t.number(count)} recuerdos nuevos`,

    /* ---- Spec 21: scheduled announcements on the wall. The text inside is the host's, never translated. ---- */
    announcementSay: (text: string) => `Anuncio: ${text}.`,
    /* The midnight moment (31/12 and 24/12): the greetings, the clock's caption and the line a screen reader gets. */
    momentNewYear: 'Feliz año nuevo',
    momentChristmas: 'Feliz Navidad',
    momentClock: 'Se acerca la medianoche',
    momentNewYearSay: (year: number) => `Medianoche: feliz año nuevo ${year}.`,
    momentChristmasSay: 'Medianoche: feliz Navidad.',
    /* The other moments (Halloween, Saint-Valentin and the host's five): the words on the wall and the line a screen reader gets. */
    moments: {
      /** The host's moments by name: the remote's button and the settings' sentence say them as written here. */
      names: {
        tournee: 'Ronda para todos',
        sante: '¡Salud!',
        maries: 'Vivan los novios',
        rideau: 'Se levanta el telón',
        feu: 'El fuego se aviva',
      },
      title: {
        halloween: 'Feliz Halloween',
        valentine: 'Feliz San Valentín',
        tournee: 'Ronda para todos',
        sante: '¡Salud!',
        maries: '¡Vivan los novios!',
        rideau: 'Señoras y señores',
        feu: 'Bajo las estrellas',
      },
      sub: {
        halloween: 'Ha sonado la medianoche · ¡truco o trato!',
        valentine: 'Para ustedes dos',
        tournee: 'Se abre el baile, brindemos bajo los farolillos',
        sante: 'El sol se pone sobre la bahía',
        maries: 'Por su felicidad',
        rideau: 'El espectáculo va a comenzar',
        feu: 'El fuego se aviva · buenas noches a todos',
      },
      /** The small line above the clock (the date) and above the letter. */
      caption: { halloween: '31 de octubre', valentine: 'Para ustedes dos' },
      say: {
        halloween: 'Medianoche: ¡feliz Halloween!',
        valentine: 'Medianoche: ¡feliz San Valentín!',
        tournee: '¡Ronda para todos!',
        sante: '¡Salud!',
        maries: '¡Vivan los novios!',
        rideau: 'Se levanta el telón: señoras y señores, el espectáculo va a comenzar.',
        feu: 'El fuego se aviva.',
      },
    },
    announcementIn: (time: string) => `en ${time}`,
    announcementImminent: (time: string) => `en un instante · ${time}`,
    /* A discreet announcement's pill (spec 21): rounded up to the minute, two minutes and over; the last minute has its own words. */
    announcementMinutesLeft: (minutes: number) => `quedan ${minutes} min`,
    announcementLastMinute: 'menos de 1 min',

    // Read by nothing in the room: the wall is also opened on a laptop while a host
    // sets the projector up.
    qrTitle: 'Código QR para unirse a la fiesta',
    photoBy: (name: string) => `Foto enviada por ${name}`,
    photoByAnonymous: 'Foto enviada por un invitado',
    errorTitle: 'No se han podido cargar las fotos',
    errorHint: 'Se está reintentando. Revise la red del local si la pantalla sigue vacía.',
    notServedTitle: 'Esta pantalla no está disponible',
    notServedHint:
      'Puede que la dirección sea incorrecta o que la fiesta esté archivada. Si la fiesta solo abre más tarde, esta pantalla se encenderá sola.',
    dismissJoinCard: 'Ocultar el aviso del código',
    shortcuts: 'Atajos de teclado',
    shortcutsHint:
      'Espacio pausa, las flechas cambian de foto, F pasa a pantalla completa, L cambia la disposición, Q oculta o muestra el código QR.',
    /* Navigation pass, batch A: how to leave the wall. */
    leaveHint: 'Para salir: Esc o F salen de la pantalla completa; después cierre la pestaña.',
    mixedHint:
      'El muro alterna una vista general y una foto grande: la tecla L (o la dirección de la pantalla con layout) fija un diseño en esta pantalla y detiene la alternancia hasta recargar la página.',
    /* Spec 12: the muted-speaker icon, and the S key in the shortcuts. */
    soundActivate: 'Activar el sonido en esta pantalla',
    soundShortcutHint: 'S activa el sonido en esta pantalla, si está activado en los ajustes.',
    /* "Levez les yeux" (UX review 2026-10-30): the line under a guest's first photo on the wall. */
    firstPhotoOf: (name: string) => `Primera foto de ${name}`,

    /* ---- Before and after the evening (UX review 30/10, MUR-2 to MUR-9). Keep additions inside this block. ---- */
    // The corner card's title: what to do, in a verb a guest reads from ten metres.
    sendPrompt: 'Envíe sus fotos a la pantalla',
    // Under the code, for the phone that cannot read the QR. The host is interpolated as given; the code itself is the big line above (UX pass 07/12, H21).
    typeCodeAt: (host: string) => `o escriba el código en ${host}`,
    invitePrompt: {
      tile: 'Su foto aquí',
      cell: 'La próxima es la suya',
      print: 'Su foto aquí',
      tag: 'Cuelgue la suya',
      seam: 'Envíe las suyas',
    },
    // An empty wall of an event the host has closed: nobody can send a photo any more.
    emptyClosed: '¡Gracias por venir!',
    // In the shortcuts panel, only when the browser could not keep the screen awake itself.
    keepAwakeHint: 'Desactive la suspensión de este ordenador.',

    /**
     * The working words a Spanish host at the projector would use for each grid, not
     * translations of the code names. Nothing here is projected.
     */
    layoutNames: {
      spotlight: 'Pantalla completa',
      mosaic: 'Mosaico',
      polaroid: 'Polaroid',
      filmstrip: 'Tira de fotos',
      collage: 'Collage',
      split: 'Lado a lado',
      clothesline: 'Tendedero',
    },
    layoutOrder: (names: readonly string[]) => `Disposiciones, en orden: ${names.join(', ')}.`,

    /* ---- The settings panel on the wall (spec 13). Keep additions to it inside this block. ---- */
    panel: {
      open: 'Ajustes',
      pause: 'Pausa',
      resume: 'Reanudar',
      fullscreen: 'Pantalla completa',
      /* Spec 17: what the owner bar's icons say on hover and on focus, with their key. */
      openTip: 'Ajustes (R)',
      pauseTip: 'Pausa (Espacio)',
      resumeTip: 'Reanudar (Espacio)',
      fullscreenTip: 'Pantalla completa (F)',
      /* UX pass 07/12, G6: the few seconds' hint the owner sees when the wall opens. */
      ownerHintFullscreen: 'pantalla completa',
      ownerHintSettings: 'ajustes',
      ownerHintHelp: 'ayuda',
      /* A key and what it does, as the hint writes each pair (the key itself is never translated). */
      ownerHintKey: (key: string, label: string) => `${key} ${label}`,
      /* Spec 17: the drawer's section row and the current value under each section's title. */
      sectionJump: 'Ir a la sección',
      summaryNone: 'Ninguno',
      summaryHidden: 'Oculto',
      summaryOff: 'Desactivado',
      rhythmAuto: 'Auto',
      summaryRhythm: (n: number) => `${n} s`,
      barLabel: 'Controles del muro',
      panelLabel: 'Ajustes del muro',
      title: 'Ajustes',
      close: 'Cerrar los ajustes',
      sectionDisplay: 'Visualización',
      sectionAmbiance: 'Ambiente',
      sectionQr: 'Código QR',
      forAll: 'Para todas las pantallas',
      thisScreen: 'Solo esta pantalla',
      thisScreenHint:
        'Estos controles solo cambian esta pantalla y se pierden al recargar la página.',
      screenLayout: (name: string) => `Disposición de esta pantalla: ${name} (tecla L)`,
      screenShows: (name: string) => `Esta pantalla muestra ${name} (tecla L)`,
      backToEvent: 'Volver al ajuste del evento',
      hideQr: 'Ocultar la tarjeta QR',
      showQr: 'Mostrar la tarjeta QR',
      saving: 'Guardando…',
      saved: 'Guardado',
      saveFailed: 'No se pudo guardar, inténtelo de nuevo',
      sessionExpired: 'Su sesión ha caducado. Vuelva a iniciar sesión para ajustar el muro.',
      signIn: 'Iniciar sesión',
      signInToSet: 'Iniciar sesión para ajustar este muro',
      openHint: 'R abre los ajustes del muro.',
      remotePaused: 'En pausa desde el mando',
      resumeAll: 'Reanudar en todas las pantallas',
      remotePausedHint: 'El muro está en pausa desde el mando: la barra espaciadora no lo reanuda.',
      /* Spec 12: the state of this screen's speakers, in the "Son" section. */
      soundScreenOn: 'Esta pantalla: sonido activado.',
      soundScreenOff: 'Esta pantalla: sonido desactivado.',
    },

    videoBy: (name: string) => `Vídeo enviado por ${name}`,
    videoByAnonymous: 'Vídeo enviado por un invitado',

    /** The signature under a guestbook card (spec 01) when the guest gave no name. */
    guestbookAnonymous: 'Un invitado',

    missionsTitle: 'Misiones',
    /* UX pass 07/12, H18: under the panel's title, what to do to take part. */
    missionsHowTo: 'Envíe la foto desde su teléfono',
    missionDone: 'Hecho',
    missionGuests: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} invitado`,
        other: `${t.number(count)} invitados`,
      }),
    missionTurn: (position: number, total: number) =>
      `Misión ${t.number(position)} de ${t.number(total)}`,
    missionYours: '¡Les toca!',
    missionCartonSend: (code: string, host: string | null) =>
      host === null
        ? `Envíe la suya con el código ${code}`
        : `Envíe la suya: escriba el código ${code} en ${host}`,
  },

  admin: {
    events: 'Sus eventos',
    breadcrumbLabel: 'Ruta de navegación',
    newEvent: 'Nuevo evento',
    eventName: 'Nombre del evento',
    eventNameHint: 'Visible para sus invitados, por ejemplo «Camille & Sacha».',
    slug: 'Final del enlace',
    joinCode: 'Código de la fiesta',
    rotateJoinCode: 'Cambiar el código',
    rotateJoinCodeHint:
      'Los códigos QR ya impresos y el enlace ya enviado o puesto en una web dejarán de funcionar: habrá que reimprimirlos y volver a enviar el enlace. Los invitados ya conectados siguen conectados.',
    openWall: 'Abrir la pantalla',
    remoteTile: 'Mando a distancia',
    openModeration: 'Moderar',
    download: 'Descargar el álbum',
    statusDraft: 'Borrador',
    statusLive: 'En curso',
    statusClosed: 'Finalizado',
    statusArchived: 'Archivado',
    archivedEvents: (count: number) => `Archivados (${t.number(count)})`,
    goLive: 'Abrir a los invitados',
    closeEvent: 'Finalizar el evento',
    reopenEvent: 'Reabrir',
    archiveEvent: 'Archivar',
    photos: (count: number) =>
      t.count(count, { one: `${t.number(count)} foto`, other: `${t.number(count)} fotos` }),
    guests: (count: number) =>
      t.count(count, { one: `${t.number(count)} invitado`, other: `${t.number(count)} invitados` }),
    /** Beside the total, while the evening is live: how many were seen in the last five minutes. */
    guestsHereNow: (count: number) => `${t.number(count)} aquí ahora mismo`,
    stats: {
      title: 'Estadísticas de la fiesta',
      tile: 'Estadísticas',
      loading: 'Cargando las estadísticas…',
      empty:
        'Todavía no hay nada que contar. Las cifras aparecen en cuanto los invitados se unen al evento.',
      emptyAction: 'Ver el código QR',
      figureUploads: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} envío recibido`,
          other: `${t.number(count)} envíos recibidos`,
        }),
      figureGuests: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} invitado`,
          other: `${t.number(count)} invitados`,
        }),
      figureHere: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} aquí ahora`,
          other: `${t.number(count)} aquí ahora`,
        }),
      figurePending: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} en espera`,
          other: `${t.number(count)} en espera`,
        }),
      timelineTitle: 'Envíos a lo largo del tiempo',
      timelineCaption: 'Envíos por hora',
      hourColumn: 'Hora',
      uploadsColumn: 'Envíos',
      timelineEmpty: 'Todavía no hay envíos.',
      peak: (hour: string, count: number) =>
        `Pico: ${hour}, ${t.count(count, { one: `${t.number(count)} envío`, other: `${t.number(count)} envíos` })}`,
      statusTitle: 'Envíos por estado',
      statusPublished: 'Publicados',
      statusPending: 'En espera',
      statusRejected: 'Rechazados',
      statusHidden: 'Ocultos',
      publishedShare: 'Proporción de envíos publicados',
      guestsTitle: 'Invitados',
      guestsJoined: 'Llegados',
      guestsContributors: 'Han enviado al menos un archivo',
      guestsRevoked: 'Retirados por usted',
      reactionsTitle: 'Reacciones',
      reactionsTotal: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} reacción`,
          other: `${t.number(count)} reacciones`,
        }),
      topTitle: 'Quienes más han compartido',
      topEmpty: 'Nadie ha publicado todavía un envío.',
      topLine: (photos: number, reactions: number) =>
        `${t.count(photos, { one: `${t.number(photos)} envío publicado`, other: `${t.number(photos)} envíos publicados` })} · ${t.count(reactions, { one: `${t.number(reactions)} reacción recibida`, other: `${t.number(reactions)} reacciones recibidas` })}`,
      anonymous: (guests: number, photos: number) =>
        `Los invitados sin nombre se agrupan: ${t.count(guests, { one: `${t.number(guests)} invitado`, other: `${t.number(guests)} invitados` })}, ${t.count(photos, { one: `${t.number(photos)} envío`, other: `${t.number(photos)} envíos` })}.`,
      engagementTitle: 'Después de la fiesta',
      engagementNone:
        'Todavía sin medir: ningún enlace del álbum abierto, ningún ZIP iniciado ni ninguna foto guardada.',
      albumOpens: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} apertura del enlace del álbum`,
          other: `${t.number(count)} aperturas del enlace del álbum`,
        }),
      zipLaunches: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} ZIP iniciado`,
          other: `${t.number(count)} ZIP iniciados`,
        }),
      guestSaves: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} foto guardada por los invitados`,
          other: `${t.number(count)} fotos guardadas por los invitados`,
        }),
      measuredSince: (date: string) => `Medido desde el ${date}. Antes no se contaba nada.`,
      engagementNote:
        'Una apertura es la carga de la página del álbum, no una persona. Un ZIP iniciado no está necesariamente terminado. Un guardado es una solicitud aceptada, no necesariamente una foto que haya llegado al teléfono. Estas cifras son orientativas.',
      retention:
        'Estas cifras desaparecen con el evento, al borrarlo o al terminar el plazo de conservación.',
    },
    storageUsed: (used: string, total: string) => `${used} de ${total}`,
    settings: 'Ajustes',
    moderationMode: 'Moderación',
    moderationManual: 'Aprobar cada foto',
    moderationAuto: 'Publicar automáticamente',
    moderationManualEffect:
      'Cada envío (foto, vídeo, mensaje) espera su aprobación antes de llegar a la pantalla.',
    moderationAutoEffect: 'Los envíos llegan a la pantalla sin aprobación.',
    /**
     * «Las fotos y los vídeos», because both are true: a finished clip is published
     * under `auto` exactly as a photo is, so a guest video reaches the projector with
     * nobody having watched it. A warning, not a description.
     */
    moderationAutoWarning:
      'Las fotos, los vídeos y los mensajes del libro de visitas aparecerán en la pantalla sin aprobación. Resérvelo para eventos entre personas de confianza.',
    allowCaptions: 'Permitir los pies de foto',
    allowReactions: 'Permitir las reacciones',
    learnMore: 'Más información',
    allowClips: 'Permitir los vídeos',
    allowClipsHint: 'Los invitados pueden enviar vídeos cortos, además de fotos.',
    allowClipsMore:
      'Cuando la casilla está desmarcada, los vídeos se rechazan: porque usted la ha desmarcado, porque la plantilla elegida al crear el evento lo dejó así, o porque el evento es anterior a esta función. Márquela para permitirlos.',
    /** The host's switch over saving from the feed (spec 24). */
    allowGuestSave: 'Los invitados pueden guardar las fotos de la fiesta',
    allowGuestSaveHint:
      'Cada invitado puede conservar en su teléfono una foto mostrada en la pantalla, en alta calidad, sin el lugar ni la cámara con la que se tomó. Cambiar este ajuste durante la fiesta hace que los invitados vuelvan a leer el aviso antes de su próxima foto.',
    allowGuestSaveMore:
      'Usted mantiene el control del álbum: una foto que retire ya no se puede guardar, pero una foto ya guardada se queda en el teléfono de la persona, y no puede impedir que se copie una sola foto sin retirarla. Cuando la fiesta ha terminado, un invitado cuyo acceso ha caducado ya no puede guardar: envíele el enlace del álbum, que además da la resolución completa.',
    allowGuestbook: 'Abrir el libro de visitas',
    allowGuestbookHint:
      'Los invitados dejan un mensaje corto. Desmarcado: el libro está cerrado y se conservan los mensajes ya escritos.',
    guestbookOnWall: 'Mostrar los mensajes en la pantalla de la sala',
    guestbookOnWallHint:
      'Desmarcado: los mensajes publicados siguen en el libro pero no aparecen en la pantalla.',
    /** The "Create your wall" line on the guest pages: shown only on a box that takes signups. */
    guestSignupInvite: 'Proponer a sus invitados que creen su propio muro',
    guestSignupInviteHint:
      'Una línea discreta al pie del álbum compartido, de la invitación y de las fotos de la velada, con un enlace al registro de este sitio.',
    guestSignupInviteMore:
      'Nunca en la pantalla de la sala, nunca mientras se envía una foto. El enlace no dice nada de su evento.',
    allowGuestSelfDelete: 'Permitir que los invitados eliminen sus fotos',

    /**
     * Named for the screen it changes, and for nothing else. The hint says what the
     * setting deliberately does not do: it never translates what a host or a guest
     * wrote, and it has no effect on the language a guest picks on their own phone.
     */
    wallLanguage: 'Idioma de la pantalla de la sala',
    wallLanguageHint:
      'Las palabras de la pantalla de la sala: «Únase a la fiesta», «Misiones», los mensajes de espera.',
    wallLanguageMore:
      'Lo que usted y sus invitados escriben — el nombre del evento, los pies de foto, los textos de las misiones — se muestra tal cual y nunca se traduce. Sus invitados eligen su propio idioma en su teléfono; este ajuste no les afecta.',

    /* ---- Wall display block of the settings page (spec 13). Keep additions to it inside this block. ---- */
    wallDisplay: {
      title: 'Pantalla del muro',
      forAll: 'Para todas las pantallas',
      hint: 'Estos ajustes se guardan para el evento: todas las pantallas de la sala los siguen.',
      layout: 'Disposición',
      layoutHint:
        'La tecla L, o una dirección con el parámetro layout, sigue teniendo prioridad en esa pantalla.',
      layoutUnset: 'Cada pantalla decide',
      interval: 'Ritmo',
      intervalHint: 'Cuánto tiempo permanece cada foto en pantalla.',
      intervalDefault: 'Por defecto (una foto cada 8 s)',
      intervalSeconds: (n: number) => `Una foto cada ${n} s`,
      mixed: 'Alternar muro y pase de fotos',
      mixedHint: 'El muro muestra una vista general y después una foto grande, por turnos.',
      mixedWall: 'Tiempo en el muro',
      mixedSlideshow: 'Tiempo en el pase de fotos',
      freshLane: 'Fotos nuevas primero',
      freshLaneHint:
        'Una foto publicada ocupa la diapositiva siguiente, tres seguidas como máximo.',
      tilt: 'Fotos ligeramente inclinadas',
      tiltHint: 'Polaroids y cuerda de ropa: un ángulo fijo de unos grados.',
      showTime: 'Hora de envío bajo la foto',
      showTimeHint: 'La hora a la que se envió la foto, según el reloj de la pantalla de la sala.',
      // Spec 11.
      onScreen: 'En pantalla',
      souvenirCounter: 'Mostrar el contador de recuerdos',
      souvenirCounterHint:
        'Un contador discreto, arriba en el centro: «17 recuerdos compartidos». Cuenta las fotos y los vídeos visibles en el muro.',
      newPhotoSignal: 'Avisar de las fotos nuevas',
      newPhotoSignalHint:
        'Un mensaje breve, arriba en el centro, cuando una foto o un vídeo acaba de aparecer en el muro. Nunca el nombre del invitado.',
      // Spec 14: the invitation card.
      qrTitle: 'Código QR',
      qrVisible: 'Mostrar el QR en el muro',
      qrVisibleHint:
        'Los invitados que lleguen tarde ya no tendrán el QR. El muro vacío conserva su invitación.',
      qrOnly: 'En pantalla completa, solo el QR sin el texto',
      qrOnlyHint:
        'Las demás disposiciones mantienen el código y la dirección junto al QR, como el muro vacío.',
      qrSize: 'Tamaño del QR',
      qrSizeValue: (n: number) => `× ${String(Math.round(n * 100) / 100).replace('.', ',')}`,
      qrSizeSmall: 'Pequeño',
      qrSizeMedium: 'Mediano',
      qrSizeLarge: 'Grande',
      qrSizeHint: 'El QR nunca baja de un tamaño legible: un enlace largo lo mantiene más grande.',
      qrPlacement: 'Posición',
      qrCorners: {
        'top-start': 'Arriba a la izquierda',
        'top-end': 'Arriba a la derecha',
        'bottom-start': 'Abajo a la izquierda',
        'bottom-end': 'Abajo a la derecha',
      },
      qrPlacementHint:
        'La esquina vale para el diseño Pantalla completa. Los demás colocan el QR dentro de su propia composición: una casilla del mosaico, una copia, una etiqueta en la cuerda…',
    },
    wallSound: {
      title: 'Sonido',
      hint: 'Un sonido breve cuando se publica una foto o un clip en el muro. Desactivado por defecto.',
      enable: 'Un sonido con cada foto nueva',
      enableHint:
        'Cada pantalla debe activarse también en la sala: basta un clic en el muro (o la tecla S).',
      tone: 'Sonido',
      toneNames: { chime: 'Carillón', bell: 'Campana', drop: 'Gota', pop: 'Pop' },
      tonePlay: (name: string) => `Escuchar ${name}`,
      volume: 'Volumen',
      volumeValue: (n: number) => `Volumen ${n} %`,
      test: 'Probar',
      testHint: 'Reproduce el sonido elegido en este ordenador, a este volumen.',
    },

    theme: 'Apariencia',
    themeAccentNames: {
      violet: 'Color del ambiente (predeterminado)',
      rose: 'Rosa',
      azure: 'Azul',
      teal: 'Turquesa',
    },
    themeFontsNames: {
      sans: 'Editorial',
      serif: 'Clásica',
    },
    themeFrame: 'Marco de las fotos',
    themeFrameNames: {
      soft: 'Esquinas redondeadas',
      square: 'Esquinas rectas',
      round: 'Esquinas muy redondeadas',
    },
    themeAmbiance: 'Ambiente',
    themeAmbianceNames: {
      eventslide: 'EventSlide',
      guinguette: 'Guinguette',
      riviera: 'Riviera',
      champs: 'Campos de oro',
      bivouac: 'Vivac',
      cabaret: 'Cabaret',
      noces: 'Boda',
      veillee: 'Nochebuena',
      flocons: 'Copos de nieve',
      minuit: 'Medianoche',
      champagne: 'Champán',
      billetdoux: 'Carta de amor',
      sortilege: 'Hechizo',
      custom: 'A medida',
    },

    /* ---- The screen that follows the creation of an event: the logo is asked for early. ---- */
    welcome: {
      title: (name: string) => `«${name}» está creado`,
      lead: 'Nada es obligatorio: puede completarlo todo desde la página del evento.',
      dateTitle: 'Fecha del evento',
      dateHint:
        'La misma fecha se usa en la pantalla, la invitación y las páginas de sus invitados.',
      dateLink: 'Elegir la fecha',
      later: 'Más tarde',
      continue: 'Continuar',
    },
    /* ---- The Apparence page (/appearance): what guests and the room see, with a preview. ---- */
    appearance: {
      title: 'Apariencia',
      lead: 'Lo que ven sus invitados en el móvil y en la pantalla de la sala.',
      imagesTitle: 'Sus imágenes',
      imagesHelp:
        'Visten todo lo que ven sus invitados. La vista previa las muestra en el ambiente elegido.',
      ambianceTitle: 'Ambiente',
      ambianceHelp:
        'El decorado de la velada: foto de fondo, tipografía del nombre, colores. Haga clic: la vista previa cambia al instante.',
      /**
       * « Moment spécial » (right under the ambiances, only for an ambiance that has one): one switch and one
       * sentence that says what happens, when and for how long. `seconds` is the greeting's length.
       */
      moment: {
        title: 'Momento especial',
        tryLink: 'Ver una prueba',
        sentences: {
          newYear: (seconds: number) =>
            `A medianoche del 31 de diciembre, una cuenta atrás y luego «Feliz año nuevo» ocupan toda la pantalla durante ${seconds} segundos.`,
          christmas: (seconds: number) =>
            `A medianoche del 24 de diciembre, unos segundos de reloj y luego «Feliz Navidad» ocupan toda la pantalla durante ${seconds} segundos.`,
          halloween: (seconds: number) =>
            `A medianoche del 31 de octubre, suena el reloj y «Feliz Halloween» ocupa toda la pantalla durante ${seconds} segundos, con murciélagos.`,
          valentine: (seconds: number) =>
            `A medianoche del 14 de febrero, un sobre se abre sobre «Feliz San Valentín» durante ${seconds} segundos.`,
          tournee: (seconds: number) =>
            `Un botón «Ronda para todos» en el mando de la pantalla lanza banderines, confeti y el mensaje durante ${seconds} segundos.`,
          sante: (seconds: number) =>
            `Un botón «¡Salud!» en el mando de la pantalla lanza la puesta de sol sobre el mar y el mensaje durante ${seconds} segundos.`,
          maries: (seconds: number) =>
            `Un botón «Vivan los novios» en el mando de la pantalla lanza una lluvia de pétalos y el mensaje durante ${seconds} segundos.`,
          rideau: (seconds: number) =>
            `Un botón «Se levanta el telón» en el mando de la pantalla cierra el telón y luego lo abre sobre una lluvia de oro, durante ${seconds} segundos.`,
          feu: (seconds: number) =>
            `Un botón «El fuego se aviva» en el mando de la pantalla aviva las brasas, hace pasar estrellas fugaces y muestra el mensaje durante ${seconds} segundos.`,
        },
      },
      /** One sentence per ambiance, under its picture: what it looks like. */
      sentences: {
        eventslide: 'Violeta profundo y luz suave, el estilo de la casa.',
        guinguette: 'Madera, crema y guirnaldas de bombillas: una fiesta en el jardín.',
        riviera: 'Azul marino y velas blancas, una noche junto al mar.',
        champs: 'Hierba alta y miel bajo una luz dorada.',
        bivouac: 'Noche azul y brasas, una hoguera bajo las estrellas.',
        cabaret: 'Ébano y oro champán, un telón de terciopelo.',
        noces: 'Blanco y marfil, con rosas rojas.',
        veillee: 'Verde abeto y oro cálido, un árbol iluminado en Nochebuena.',
        flocons: 'Nieve, abetos y punto rojo, una Navidad blanca.',
        minuit: 'Azul medianoche y oro, fuegos artificiales sobre los tejados.',
        champagne: 'Crema y oro pálido, burbujas de champán.',
        billetdoux: 'Burdeos y crema, un sobre sellado en rojo, pétalos y luces suaves.',
        sortilege:
          'Noche índigo y naranja calabaza, una gran luna, ramas desnudas y calabazas encendidas.',
        custom: 'Su fondo, claro u oscuro, matizado a su gusto.',
      },
      /** Who it is for, after the label: `Pour : …`. « Sur mesure » has none. */
      audiences: {
        eventslide: 'Va con todo',
        guinguette: 'Cumpleaños, fiesta de pueblo',
        riviera: 'Fiesta de verano, terraza',
        champs: 'Boda campestre',
        bivouac: 'Velada entre amigos',
        cabaret: 'Gala, velada de etiqueta',
        noces: 'Boda',
        veillee: 'Navidad en familia',
        flocons: 'Navidad, fiesta de invierno',
        minuit: 'Nochevieja',
        champagne: 'Nochevieja, velada de etiqueta',
        billetdoux: 'San Valentín',
        sortilege: 'Halloween',
      },
      audience: (audience: string) => `Para: ${audience}`,
      customCardAction: 'Abrir el editor',
      outOfSeasonSummary: (count: number) => `Fuera de temporada (${count})`,
      outOfSeasonHint: 'Para una fiesta en otra época del año.',
      seasonalTitle: 'De temporada',
      yearRoundTitle: 'Todo el año',
      currentAmbiance: '(ambiente actual)',
      colourTitle: 'Color',
      colourHelp:
        'El de los botones y de la tarjeta QR. Los cuatro siguen siendo legibles a diez metros.',
      /** The first swatch: no hue of the host's, the ambiance's own accent. */
      colourFromAmbiance: 'Del ambiente',
      messageTitle: 'Mensaje de bienvenida',
      detailsTitle: 'Detalles de la pantalla de la sala',
      fontsLegend: 'Tipografía del nombre en pantalla',
      fontsAmbiance: 'La del ambiente',
      fontsClassic: 'Clásica',
      fontsAmbianceSummary: 'tipografía del ambiente',
      fontsClassicSummary: 'tipografía clásica',
      previewTitle: 'Vista previa',
      previewWallPhotos: 'Con fotos',
      previewWallWaiting: 'Antes de las primeras fotos',
      previewNote:
        'Fotos de ejemplo. Lo que cambie aquí se guarda y sus invitados lo ven al instante.',
      previewBig: 'Ver en grande',
      previewClose: 'Cerrar',
      /** The summary row the settings page keeps in place of the controls. */
      rowEdit: 'Modificar',
      rowEditLabel: 'Modificar la apariencia',
      rowWithLogo: 'con logotipo',
      rowWithoutLogo: 'sin logotipo',
    },

    /** The optional row under the templates: the in-season ambiances, offered first at creation. */
    seasonalAmbianceTitle: '¿Un ambiente de temporada?',
    seasonalAmbianceHint:
      'Opcional. Sustituye solo el ambiente de la plantilla; el resto de la plantilla no cambia. Se puede cambiar en cualquier momento.',
    seasonalAmbianceNone: 'Mantener el ambiente habitual',
    template: 'Tipo de evento',
    templateHint:
      'Un punto de partida, adaptado al tipo de fiesta. Todos estos ajustes se pueden modificar en cualquier momento, antes y durante el evento.',
    templateNone: 'Sin plantilla',
    templateNoneSummary:
      'Ajustes por defecto: cada foto se aprueba antes de llegar a la pantalla, conservación ilimitada.',
    templateNoneSummaryCapped: (retention: string) =>
      `Ajustes por defecto: cada foto se aprueba antes de llegar a la pantalla, eliminación automática ${retention}, el máximo de su espacio.`,
    templateRetentionCapNote: 'el máximo de su espacio',
    templateChanges: 'Esta plantilla ajusta:',
    moreOptions: 'Más opciones',
    templatePreviewSample: 'Su evento',
    templateClipsOn: 'Vídeos permitidos',
    templateClipsOff: 'Vídeos desactivados',
    templateSelfDeleteOn: 'Borrado foto a foto permitido',
    templateSelfDeleteOff: 'Borrado foto a foto desactivado',
    templateGuestSaveOn: 'Los invitados pueden guardar las fotos',
    templateGuestSaveOff: 'Guardado de fotos desactivado para los invitados',
    templateVoiceOn: 'Mensajes de voz en el libro de visitas activados',
    templateVoiceOff: 'Mensajes de voz desactivados',
    templateVoiceSealed: 'Mensajes de voz guardados en secreto hasta la revelación',
    templateNames: {
      wedding: 'Boda',
      birthday: 'Cumpleaños',
      conference: 'Conferencia',
      party: 'Fiesta',
      disposable: 'Cámara desechable',
    },

    retention: 'Eliminación automática',
    retentionNever: 'Nunca',
    /** «Desde el final del evento», because the retention clock starts when the host ends it. */
    retentionDays: (days: number) =>
      t.count(days, {
        one: `${t.number(days)} día después del final del evento`,
        other: `${t.number(days)} días después del final del evento`,
      }),
    retentionUnlimited: 'Conservación ilimitada',
    moderators: 'Moderadores',

    loading: 'Cargando sus eventos…',
    eventLoading: 'Cargando el evento…',
    eventsEmpty: 'Todavía no hay ningún evento.',
    create: 'Crear el evento',
    duplicate: {
      link: 'Duplicar',
      fromLabel: 'Partir de uno de sus eventos',
      fromScratch: 'Empezar de cero',
      heading: (eventName: string) => `Partir del evento «${eventName}»`,
      copyName: (eventName: string) => `${eventName} (copia)`,
      intro: 'Retoma los ajustes del evento, no lo que los invitados han subido.',
      carried:
        'Lo que se retoma: el aspecto, la moderación, las misiones, el libro de visitas y los mensajes de voz, la cámara desechable (sin la hora de revelación), el mensaje de bienvenida, el logotipo, la foto del lugar, la información práctica de la invitación y las preguntas de respuesta.',
      notCarried:
        'Lo que no se retoma: las fotos, los invitados, sus respuestas, los enlaces para compartir, los moderadores y las conexiones de Telegram. Las fechas se eligen de nuevo, y la dirección y el código de la fiesta son nuevos.',
      submit: 'Crear a partir de este evento',
      none: 'Todavía no tiene ningún evento del que partir.',
      unknownSource: 'Este evento no existe o no es suyo.',
    },
    slugHint: 'Opcional. Déjelo en blanco para deducirlo del nombre.',
    slugPreviewLabel: 'Enlace del evento',
    slugPreviewEmpty: 'Escriba un nombre para ver el enlace.',
    startsAtLabel: 'Fecha del evento',
    startsAtHint:
      'Opcional. La misma fecha se usa en la pantalla, la invitación y las páginas de sus invitados. Sin hora, no se muestra ninguna.',
    templateModerationManual: 'Fotos aprobadas antes de salir en pantalla',
    templateModerationAuto: 'Fotos directamente en la pantalla',
    slugRandomSuffixNote:
      'Seis caracteres al azar cierran el enlace, para que nadie pueda adivinarlo.',
    joinLink: 'Enlace para sus invitados',
    printCards: 'Imprimir tarjetas o un cartel',
    qrScanPrompt: 'Escanee para enviar sus fotos.',
    qrAlt: (eventName: string) => `Código QR para unirse a ${eventName}`,
    printKitTitle: 'Tarjetas y cartel',
    printNavLabel: 'Impresión',
    printNavTable: 'Mesa',
    printNavNew: 'Nuevo',
    /* Spec 52: the Table screen of the printing page. Content (a challenge, a dish, a name) is never translated. */
    tableKitIntro:
      'Los retos fotográficos, el menú y los marcasitios para poner en las mesas, con el código QR de la fiesta.',
    tablePanelLabel: 'Taller de mesa',
    tablePanelObject: 'Objeto',
    tablePanelCollection: 'Colección',
    tablePanelContent: 'Contenido',
    tablePanelColour: 'Color',
    tablePanelPrint: 'Impresión',
    tableObjectNames: {
      service: 'El servicio completo',
      defis: 'Retos fotográficos',
      cartes: 'Tarjetas de reto',
      menu: 'Menú',
      places: 'Marcasitios',
    },
    tableObjectHints: {
      service: 'Todo de una vez: fichas, tarjetas, menús y marcasitios.',
      defis: 'Una ficha para cada mesa, con la lista de retos.',
      cartes: 'Una tarjeta por reto, para sacar o dejar en la mesa.',
      menu: 'El menú de la fiesta, tres por hoja.',
      places: 'Un caballete por persona, con su nombre y su plato.',
    },
    tableCollectionLead: 'Un mismo estilo dibuja los cuatro objetos.',
    tableCollectionNames: {
      essentiel: 'Esencial',
      bistrot: 'Bistró',
      ligne: 'Línea',
      marche: 'Mercado',
      hotel: 'Hotel',
      jeux: 'Juegos',
    },
    tableCollectionHints: {
      essentiel: 'Sobrio, legible de lejos, poca tinta.',
      bistrot: 'Barra de zinc, pizarra y tarjeta de fidelidad.',
      ligne: 'Plano de línea, carteles y placa de calle.',
      marche: 'Pizarra de frutería, lista de la compra, paño bordado.',
      hotel: 'Llavero de habitación, colgador de puerta, carta del servicio a la mesa.',
      jeux: 'Carta de juego, lámina de tarot, juego de la oca, siete familias.',
    },
    tableCollectionColour: 'Color del diseño',
    tableCollectionPreview: (collection: string) => `Elegir la colección ${collection}`,
    tableTableLabel: 'Mesa (opcional)',
    tableTableHint: 'Máximo 18 caracteres. Se imprime en cada objeto.',
    tableMissionsLead: 'Los retos de la fiesta, tal como los verán los invitados.',
    tableMissionsCount: (count: number) => (count === 1 ? '1 reto' : `${count} retos`),
    tableMissionsEdit: 'Modificar los retos',
    tableMissionsNone: 'Todavía no hay retos. Añada alguno para imprimirlos.',
    tableMissionsExample: 'ejemplo',
    tableMissionsExampleNote: 'El reto de ejemplo no se imprime.',
    tableModeratorNote:
      'Puede imprimir los retos y sus tarjetas. El menú y los marcasitios son del anfitrión.',
    tableMenuLead: 'El menú de la fiesta, impreso para las mesas y mostrado en la invitación.',
    tableMenuCourse: (number: number) => `Momento ${number}`,
    tableMenuCourseLabel: 'Nombre del momento (opcional)',
    tableMenuCourseLabelHint: 'Entrante, principal, postre…',
    tableMenuDish: (number: number) => `Plato ${number}`,
    tableMenuAddCourse: 'Añadir un momento',
    tableMenuAddDish: 'Añadir un plato',
    tableMenuRemoveCourse: (number: number) => `Quitar el momento ${number}`,
    tableMenuRemoveDish: (course: number, dish: number) =>
      `Quitar el plato ${dish} del momento ${course}`,
    tableMenuFromForm: 'Usar los platos del formulario',
    tableMenuFromFormLabel: 'Principal',
    tableMenuLimits: '7 momentos, 6 platos por momento y 16 platos como máximo.',
    tableMenuSave: 'Guardar el menú',
    tableMenuSaving: 'Guardando…',
    tableMenuSaved: 'Menú guardado.',
    tableMenuUnsaved: 'Cambios sin guardar.',
    tableMenuShowOnInvite: 'Mostrar el menú en la invitación',
    tableMenuInviteOn: 'La invitación está activada: los invitados ven el menú.',
    tableMenuInviteOff: 'Visible cuando la invitación esté activada.',
    tableMenuInviteLink: 'Ir a las invitaciones',
    tableMenuSaveFirst: 'Guarde el menú antes de imprimir.',
    tableMenuEmpty:
      'Añada un momento para escribir el menú. Sin menú, la hoja queda para rellenar a mano.',
    tableMenuLoadFailed: 'No se pudo leer el menú.',
    tableMenuLine: (courses: number) =>
      courses === 0 ? 'Sin menú' : `Menú: ${courses} momento${courses === 1 ? '' : 's'}`,
    tableMenuLineEdit: 'Modificar',
    tablePlacesHostOnly: 'Reservado al anfitrión de la fiesta.',
    tablePlacesNone: 'Todavía nadie ha respondido que sí.',
    tablePlacesNoneErased: 'Las respuestas se han borrado.',
    tablePlacesNoneAdded: 'Solo se imprimirán los nombres añadidos.',
    tablePlacesExampleNote:
      'Esta tarjeta de mesa es un ejemplo y no se imprime: nadie ha dicho que sí todavía. Añada nombres o espere las respuestas.',
    tablePlacesLead: 'Un marcasitios para cada persona que viene, acompañantes incluidos.',
    tablePlacesCount: (count: number) => (count === 1 ? '1 marcasitios' : `${count} marcasitios`),
    tablePlacesFailed: 'No se pudieron leer las respuestas.',
    tablePlacesNameForm: 'Forma del nombre',
    tablePlacesNameFirst: 'Solo el nombre',
    tablePlacesNameFull: 'Nombre y apellido',
    tablePlacesMealOnBack: 'Imprimir el plato elegido por detrás',
    tablePlacesSkip: (name: string) => `Imprimir tarjeta de mesa para ${name}`,
    tablePlacesTableOf: (name: string) => `Mesa de ${name}`,
    tablePlacesCompanionOf: (first: string) => `Acompañante de ${first}`,
    tablePlacesAdd: 'Añadir nombres',
    tablePlacesAddHint:
      'Un nombre por línea: catering, niños, invitados que no han respondido. Se guardan en este navegador 90 días.',
    tablePlacesAddButton: 'Añadir estos nombres',
    tablePlacesMore: (count: number) => `Ver los ${count} siguientes`,
    tablePlacesClear: 'Vaciar la lista',
    tablePlacesClearHint:
      'Borra de este navegador los nombres añadidos, las casillas desmarcadas y las mesas escritas.',
    tablePrintLead:
      'Elija el formato e imprima. El código QR se vuelve a leer antes de cada impresión.',
    tableDefisFormat: 'Formato de los retos',
    tableDefisA6: 'A6, cuatro por hoja',
    tableDefisA5: 'A5, dos por hoja',
    tableDefisSuggestA5: 'Sus retos cabrán mejor en A5.',
    tableDefisFixedDoor:
      'Esta colección dibuja los retos en un colgador de puerta de 95\u00a0×\u00a0200\u00a0mm, tres por hoja A4 apaisada: la elección A6 o A5 no se aplica.',
    tableDefisFixedBoard:
      'Esta colección dibuja los retos en un tablero del juego de la oca de 287\u00a0×\u00a0200\u00a0mm, en una hoja A4 apaisada: la elección A6 o A5 no se aplica.',
    tableBoardReminder: 'Para el tablero: imprima sin márgenes, o al 97\u00a0%.',
    tablePlacesBatch: 'Lote de marcasitios',
    tablePlacesBatchHint: 'Como máximo 300 marcasitios por impresión.',
    tablePlacesBatchRange: (from: number, to: number) => `Sitios ${from} a ${to}`,
    tableSummaryObject: 'Objeto',
    tableSummaryCollection: 'Colección',
    tableSummaryLanguage: 'Idioma',
    tableSummarySheets: 'Hojas',
    tableSheetsCount: (count: number) => (count === 1 ? '1 hoja' : `${count} hojas`),
    tableTooMuchText: 'Demasiado texto para este diseño: acórtelo, o elija A5.',
    /* The collections whose challenges have no A5: the same notice without the way out. */
    tableTooMuchTextFixed: 'Demasiado texto para este diseño: acórtelo.',
    tableSplitNotice:
      'Este navegador no mezcla páginas verticales y horizontales: el servicio completo se imprime en dos veces.',
    tableSplitPortrait: 'Imprimir las páginas verticales',
    tableSplitLandscape: 'Imprimir las páginas horizontales',
    tableObjectPreview: 'Vista previa del objeto',
    printKitCrumb: 'Tarjetas y cartel',
    printKitIntro:
      'Imprima algo para poner en las mesas: el código QR, el código de respaldo y tres líneas de instrucciones.',
    printKitFormat: 'Formato',
    printKitInk: 'Color del código QR',
    printInkBlack: 'Negro (el más seguro)',
    printInkEvent: 'Color del evento',
    printKitLogo: 'Logotipo del evento en el centro del QR',
    printKitLogoHint:
      'El código QR pasa a la corrección de errores máxima: sigue siendo legible, pero algo más denso.',
    printFormatA4: 'Cartel A4 (1 por hoja)',
    printFormatA5: 'Cartel A5 (2 por hoja)',
    printFormatCard: 'Tarjetas de mesa A6 (4 por hoja)',
    printKitLanguage: 'Idioma del soporte',
    printKitLanguageHint: 'Es el idioma de la velada, no el de su pantalla.',
    printKitPrint: 'Imprimir',
    printKitPrinting: 'Actualizando el código…',
    printKitHelp:
      'En la ventana de impresión, elija A4, escala 100 %, sin encabezados ni pies de página. Su navegador también ofrece allí «Guardar como PDF». Use el botón Imprimir: Ctrl+P no comprueba el código.',
    printKitCodeChanged:
      'El código de la velada ha cambiado: la hoja de abajo está al día. Tire las anteriores.',
    printKitClosed:
      'Esta velada está cerrada: los invitados que escaneen ya no pueden unirse. Si la reabre, el mismo código vuelve a valer.',
    printKitDraft: 'Aún cerrada a los invitados.',
    printKitArchived: 'Este evento está archivado: su código QR ya no lleva a ninguna parte.',
    printKitBack: 'Volver al evento',
    printKitLongLink: 'El enlace es largo y el código QR será pequeño. Prefiera el cartel.',
    printKitPreview: 'Vista previa de la hoja',
    /* Spec 28: the designs of the printed card and what the host writes on it. */
    printDesignNames: {
      essentiel: 'Esencial',
      classique: 'Clásico',
      ticket: 'Tique de caja',
      bd: 'Cómic',
      magazine: 'Revista',
      souvenir: 'Recuerdo',
      postale: 'Postal',
      billet: 'Entrada',
      embarquement: 'Tarjeta de embarque',
      jetable: 'Cámara desechable',
      affiche: 'Cartel',
      confettis: 'Confeti',
      seventies: 'Años 70',
      nuit: 'Noche',
      guirlande: 'Guirnalda',
      quine: 'Bingo',
      carreau: 'Azulejo',
      conserve: 'Conserva',
      fanzine: 'Fanzine',
      grille: 'Cuadrícula',
      seyes: 'Cuaderno cuadriculado',
      roneo: 'Ciclostil',
      carnet: 'Carné de baile',
      bocal: 'Tarro',
      cuvee: 'Etiqueta de añada',
    },
    printSwatchNames: {
      coral: 'Coral',
      raspberry: 'Frambuesa',
      plum: 'Ciruela',
      lavender: 'Lavanda',
      navy: 'Azul noche',
      ocean: 'Océano',
      fir: 'Abeto',
      olive: 'Oliva',
      mustard: 'Mostaza',
      terracotta: 'Terracota',
      charcoal: 'Antracita',
    },
    printKitDesign: 'Modelo',
    printKitTexts: 'Textos de la tarjeta',
    printKitTitleField: 'Título',
    printKitTitleHint: 'Si lo deja vacío, es el nombre del evento.',
    printKitTagline: 'Titular',
    printKitNote: 'Mensaje breve',
    printKitDate: 'Fecha y lugar',
    printKitTable: 'Mesa',
    printKitDateExample: '14 de junio de 2026 · Finca Los Tilos',
    printKitTableHint: 'Número o nombre, opcional.',
    printKitOptional: 'Opcional.',
    printKitSteps: 'Los tres pasos, en los modelos que tienen sitio',
    printKitPhoto: 'Foto',
    printKitPhotoChoose: 'Elegir una foto',
    printKitPhotoRemove: 'Quitar la foto',
    printKitPhotoHint:
      'La foto se queda en este navegador: no se envía y otro dispositivo no la verá.',
    printKitPhotoFailed: 'Esta imagen no se puede leer. Pruebe con una foto JPEG o PNG.',
    printKitFocusX: 'Encuadre horizontal',
    printKitFocusY: 'Encuadre vertical',
    printKitColour: 'Color de la tarjeta',
    printKitColourEvent: 'Color del evento',
    printKitColourCustom: 'Otro color',
    printKitInkHeavy: 'Fondo lleno: este modelo gasta mucha tinta.',
    printKitDisc: 'Disco de la cuadrícula',
    printDiscFill: 'Disco lleno',
    printDiscOutline: 'Solo el contorno',
    printKitMotif: 'Motivo del azulejo',
    printMotifDaisy: 'Margarita',
    printMotifLozenge: 'Rombo',
    printMotifCross: 'Cruz',
    printKitBorder: 'Borde del azulejo',
    printBorderFull: 'Borde ancho',
    printBorderThin: 'Borde fino',
    printKitTin: 'Estilo de la lata',
    printTinSolid: 'Rellena',
    printTinLines: 'Solo líneas',
    printWorkshopLabel: 'Ajustes de la tarjeta',
    printPanelTexts: 'Textos',
    printPanelColours: 'Colores',
    printPanelPrint: 'Impresión',
    printKitColoursHint: 'Tarjeta y código QR juntos: se juzga el contraste de un vistazo.',
    printFormatShortCard: 'Tarjetas A6 ×4',
    printFormatShortA5: 'A5 ×2',
    printFormatShortA4: 'Cartel A4',
    printToolbarLabel: 'Formato e impresión',
    printViewLabel: 'Vista previa',
    printViewCard: 'Una tarjeta',
    printViewSheet: 'La hoja',
    printSeeBig: 'Ver en grande',
    printCloseBig: 'Cerrar la vista previa',
    printPhotoDragHint:
      'Arrastre la foto sobre la tarjeta para encuadrarla, o use los deslizadores.',
    printPanelPrintLead:
      'Compruebe la hoja y luego imprima desde la barra situada sobre la vista previa.',
    storageLabel: 'Espacio de fotos utilizado',
    storage: (used: string) => `${used} utilizados`,
    rotateJoinCodeTitle: '¿Cambiar el código de la fiesta?',
    codeRotated: 'Nuevo código activo. El anterior ya no funciona.',
    settingsReadOnly: 'Este evento está archivado: sus ajustes ya no se pueden modificar.',
    settingsOwnerOnly: 'Solo el propietario del evento puede modificar sus ajustes.',
    /* The settings page in sections, saved as the host changes it. */
    settingsPage: {
      guests: 'Invitados',
      guestbook: 'Libro de visitas',
      wall: 'Pantalla de la sala',
      schedule: 'Horarios y conservación',
      autosave: 'Cada cambio se guarda al instante.',
      autosaveExceptDate:
        'Cada cambio se guarda al instante, salvo la fecha de la fiesta, que tiene su propio botón.',
      saving: 'Guardando…',
      saved: 'Cambios guardados',
      saveFailed: 'El último cambio no se ha guardado.',
      manual: 'Cada foto validada',
      auto: 'Publicación automática',
      clipsOn: 'vídeos permitidos',
      clipsOff: 'sin vídeos',
      guestSaveOn: 'fotos descargables',
      guestSaveOff: 'fotos no descargables',
      /** Said only when the host turned the "Create your wall" line off, on a box that takes signups. */
      signupInviteOff: 'sin invitación a crear un muro',
      open: 'Abierto',
      closed: 'Cerrado',
      onWall: 'mensajes en pantalla',
      voice: 'mensajes de voz',
      on: 'Activado',
      off: 'Desactivado',
      timed: 'revelado a una hora fija',
      byHand: 'revelado a mano',
      qrOn: 'QR visible',
      qrOff: 'sin QR',
      sound: 'sonido con cada foto',
      opensAt: 'Apertura programada',
      opensByHand: 'Apertura a mano',
      closesAt: 'cierre programado',
      closesByHand: 'cierre a mano',
      keptForever: 'fotos conservadas sin límite',
      deletedAfter: (days: number) =>
        t.count(days, {
          one: `fotos eliminadas ${t.number(days)} día después del final`,
          other: `fotos eliminadas ${t.number(days)} días después del final`,
        }),
      confirmAutoTitle: '¿Publicar automáticamente?',
      confirmRevealTitle: '¿Activar la cámara desechable ahora?',
    },
    retentionHint: 'Las fotos se eliminan pasado ese plazo desde el final del evento.',
    selfDeleteGrace: 'Plazo de eliminación',
    selfDeleteGraceHint: 'Durante ese plazo, un invitado puede retirar su propia foto.',
    graceNone: 'Sin plazo',
    graceSeconds: (seconds: number) =>
      t.count(seconds, {
        one: `${t.number(seconds)} segundo`,
        other: `${t.number(seconds)} segundos`,
      }),
    graceMinutes: (minutes: number) =>
      t.count(minutes, {
        one: `${t.number(minutes)} minuto`,
        other: `${t.number(minutes)} minutos`,
      }),
    graceHours: (hours: number) =>
      t.count(hours, { one: `${t.number(hours)} hora`, other: `${t.number(hours)} horas` }),
    maxPhotosPerGuest: 'Fotos por invitado',
    maxPhotosUnlimited: 'Sin límite',
    guestList: 'Invitados',
    guestsEmpty: 'Todavía nadie se ha unido a la fiesta.',
    guestsEmptyHint: 'Los invitados aparecen aquí en cuanto escanean el código QR.',
    lastSeen: (when: string) => `Última actividad: ${when}`,
    dateUnknown: 'Fecha desconocida',
    guestRevokedBadge: 'Acceso retirado',
    revokeGuest: 'Retirar el acceso',
    searchGuest: 'Buscar un invitado',
    noGuestMatch: 'Ningún invitado coincide.',
    guestsWithoutPhotos: (count: number) => `Sin foto (${t.number(count)})`,
    guestActions: (name: string) => `Acciones para ${name}`,
    revokeGuestTitle: '¿Retirar el acceso a este invitado?',
    revokeGuestHint:
      'Sus fotos ya publicadas siguen en la pantalla, pero no podrá enviar ninguna más.',
    guestRevoked: 'El acceso se ha retirado.',
    moderatorsEmpty: 'Usted es la única persona que modera este evento.',
    moderatorEmail: 'Correo del moderador',
    moderatorEmailHint:
      'Recibirá una invitación, válida durante siete días, solo para este evento.',
    moderatorsArchived:
      'Este evento está archivado: ya no puede invitar a nadie. Todavía puede retirar un acceso.',
    moderatorEmailCohost: 'Correo del coorganizador',
    moderatorEmailCohostHint:
      'Recibirá una invitación, válida durante siete días, para gestionar este evento con usted.',
    inviteSubmit: 'Invitar',
    /** An invitation went out by e-mail: nothing to copy. */
    moderatorInviteSent: (email: string) => `Se ha enviado una invitación a ${email}.`,
    /** No mail relay, or it refused: the link is for the host to pass on, once. */
    inviteLinkCreated: (email: string) =>
      `Este enlace no se ha enviado por correo. Transmítalo usted mismo a ${email}: solo sirve una vez y es válido durante siete días.`,
    inviteLinkUrl: 'Enlace para transmitir',
    inviteLinkCopy: 'Copiar el enlace',
    inviteLinkCopied: 'Enlace copiado.',
    /** No clipboard (an address that is not secure) or a refusal: the field is selectable. */
    inviteLinkCopyFailed: 'No se puede copiar aquí: seleccione el enlace y cópielo usted mismo.',
    revokeModerator: 'Retirar',
    revokeModeratorTitle: '¿Retirar a este moderador?',
    revokeModeratorHint: 'Perderá el acceso a este evento. Sus decisiones anteriores se conservan.',
    moderatorRevoked: 'El moderador se ha retirado.',
    pendingInvitations: 'Invitaciones pendientes',
    pendingInvitationsHint:
      'El enlace de una invitación solo se muestra una vez. Para volver a compartirlo, pida un enlace nuevo: sustituye al anterior.',
    invitationMailedUntil: (until: string) => `Enviada por correo, válida hasta el ${until}`,
    invitationLinkUntil: (until: string) => `Enlace para compartir, válido hasta el ${until}`,
    invitationResend: 'Reenviar',
    invitationNewLink: 'Enlace nuevo',
    invitationCancel: 'Cancelar la invitación',
    invitationCancelled: 'La invitación se ha cancelado.',
    roleOwner: 'Organizador',
    roleModerator: 'Moderador',
    roleCohost: 'Coorganizador',
    moderatorsPanelTitle: 'Organizadores y moderadores',
    inviteRole: 'Función de la persona invitada',
    inviteRoleModerator: 'Moderador',
    inviteRoleCohost: 'Coorganizador',
    inviteRoleModeratorHint: 'Moderador: aprueba las fotos y maneja la pantalla durante la velada.',
    inviteRoleCohostHint:
      'Coorganizador: gestiona el evento con usted (ajustes, invitaciones, respuestas, álbum). No puede eliminarlo, cambiar el plazo de conservación ni invitar a otros coorganizadores.',
    makeCohost: 'Hacer coorganizador',
    makeModerator: 'Hacer moderador',
    makeCohostTitle: (name: string) => `¿Hacer a ${name} coorganizador?`,
    makeCohostHint:
      'Podrá modificar los ajustes, las invitaciones y las respuestas, e invitar a moderadores. No podrá eliminar el evento.',
    makeModeratorTitle: (name: string) => `¿Hacer a ${name} moderador?`,
    makeModeratorHint:
      'Ya no podrá modificar los ajustes ni las invitaciones. Los enlaces de álbum que creó dejarán de funcionar.',
    memberRoleChanged: 'Se ha cambiado la función.',
    retentionOwnerOnly: 'El plazo de conservación lo decide el organizador.',
    lastOwnerHint: 'No se puede retirar al último organizador.',
    purge: 'Eliminar el evento',
    purgeGuestsNotice: (count: number) =>
      count === 1
        ? '1 invitado dejó su dirección. Para avisarle, cancele primero la fiesta: eliminar el evento borra su dirección al instante, sin correo.'
        : `${count} invitados dejaron su dirección. Para avisarles, cancele primero la fiesta: eliminar el evento borra sus direcciones al instante, sin correo.`,
    purgeGuestsAction: 'Cancelar primero la fiesta',
    purgeTitle: '¿Eliminar definitivamente este evento?',
    purgeWarning:
      'Se eliminarán todas las fotos, los invitados y el álbum. Esta acción es definitiva.',
    purgeConfirmLabel: 'Dirección del evento',
    purgeConfirmHint: (slug: string) => `Escriba «${slug}» para confirmar la eliminación.`,
    purged: (name: string) => `${name} se ha eliminado.`,

    scheduleHint:
      'Déjelo en blanco para abrir y finalizar usted mismo. Las horas son las de su ordenador.',
    scheduleOpenAt: 'Abrir a los invitados el',
    scheduleCloseAt: 'Finalizar el evento el',
    scheduleCloseAtHint: 'Las fotos y el álbum se conservan: finalizar no borra nada.',
    scheduleSaved: 'El horario se ha guardado.',
    scheduleNone: 'Sin horario: usted abre y finaliza el evento.',
    scheduleArmed: (opensAt: string, closesAt: string) =>
      `Apertura el ${opensAt}, final el ${closesAt}.`,
    scheduleOpensOnly: (opensAt: string) => `Apertura el ${opensAt}. Usted finalizará el evento.`,
    scheduleClosesOnly: (closesAt: string) => `Final el ${closesAt}. Usted abrirá el evento.`,
    /* ---- Added by the host lifecycle pass (revue UX 30/10). ---- */
    noticeOpened: 'Evento abierto a los invitados.',
    noticeClosed: 'Evento finalizado. Los invitados ya no pueden enviar fotos.',
    endHint: 'Los invitados ya no podrán enviar fotos. Podrá reabrir el evento después.',
    endHintPending: (count: number) =>
      t.count(count, {
        one: 'Aún queda 1 foto pendiente de su aprobación.',
        other: `Aún quedan ${t.number(count)} fotos pendientes de su aprobación.`,
      }),
    noticeReopened: 'Evento reabierto: los invitados pueden volver a enviar fotos.',
    noticeArchived: 'Evento archivado. El álbum sigue disponible para descargar.',
    noticeArchivedDraft: 'Evento archivado.',
    archiveTitle: (eventName: string) => `¿Archivar ${eventName}?`,
    archiveHint:
      'La pantalla se detiene, los ajustes se congelan y es definitivo. El álbum sigue disponible para descargar.',
    archiveDraftHint: 'Los ajustes se congelan y el evento ya no podrá abrirse: es definitivo.',
    openTitle: (eventName: string) => `¿Abrir ${eventName} a los invitados?`,
    openHint:
      'Todos los que tengan el código QR podrán enviar fotos. Ya no se podrá volver al borrador.',
    wallDraftHint: 'Se encenderá sola en cuanto el evento se abra a los invitados',
    wallDraftHintOwner: 'Para ver la pantalla antes de la apertura, inicie «Probar mi evento»',
    codeRotatedAction: 'Imprimir tarjetas nuevas',
    nowDraftEyebrow: 'Antes de la fiesta',
    nowDraftTitle: '¿Todo listo?',
    nowDraftSettings: 'Elegir el ambiente y los horarios',
    nowDraftPrint: 'Imprimir las tarjetas de mesa',
    nowDraftWall: 'Probar la pantalla en el proyector',
    nowDraftModerators: 'Invitar a alguien a moderar con usted',
    nowDraftLogo: 'Añadir su logotipo',
    nowLiveEyebrow: 'En directo',
    nowLiveTitle: 'La fiesta está en marcha',
    nowClosedEyebrow: 'Fiesta terminada',
    nowClosedTitle: 'Hora de los recuerdos',
    accessEndedHint:
      'La fiesta ha terminado: el enlace y el código QR ya no permiten enviar fotos.',
    accessEndedLink: 'Ver el código QR y el enlace',
    afterPendingNotice:
      'Hay fotos esperando su aprobación. Mientras no las apruebe, no estarán en el álbum.',
    afterPendingAction: 'Moderar las fotos',
    nowArchivedEyebrow: 'Evento archivado',
    nowArchivedTitle: 'El álbum sigue siendo suyo',
    moderationWaiting: (count: number) =>
      count === 1 ? '1 foto espera su aprobación' : `${count} fotos esperan su aprobación`,
    moderationNothingWaiting: 'Nada espera su aprobación',
    wallTileHint: 'En una pestaña nueva, para el proyector',
    downloadHint: 'El álbum completo, en un archivo ZIP',
    accessTitle: 'Para unirse a la fiesta',
    qrDraftNotice:
      'Este enlace y este código QR solo funcionarán cuando la fiesta esté abierta a los invitados.',
    qrDraftNoticeOn: (dateTime: string) =>
      `Este enlace y este código QR solo funcionarán cuando la fiesta se abra a los invitados, prevista el ${dateTime}.`,
    copyJoinLink: 'Copiar el enlace',
    joinLinkCopied: 'Enlace copiado.',
    joinLinkCopyFailed: 'No se pudo copiar el enlace: selecciónelo a mano.',
    siteSnippet: {
      button: 'Para una web o invitación',
      title: 'Poner el enlace en su web de boda o invitación en línea',
      help: 'Péguelo en una página de su web (Zola, Wix, Bodas.net…). Los invitados que lo abran antes de la fiesta verán que aún no ha empezado. Después de la fiesta, este enlace no lleva a ninguna parte: sustitúyalo por el del álbum.',
      tabsLabel: 'Formato para copiar',
      textTab: 'Texto',
      htmlTab: 'HTML',
      textLabel: 'Texto para pegar',
      htmlLabel: 'HTML para pegar',
      copy: 'Copiar',
      downloadQr: 'Descargar el QR (PNG)',
      qrFailed: 'No se pudo crear la imagen del QR. Inténtelo de nuevo o use otro navegador.',
      rotateReminder:
        'Si cambia el código de la fiesta, este enlace dejará de funcionar: sustitúyalo en su web.',
      albumFold: 'Para su web o invitación',
      albumHint:
        'Pegue el texto o el HTML en una página de su web. Cópielo ahora: al salir de esta página, el enlace ya no se muestra.',
      albumPasswordHint:
        'Este enlace tiene contraseña, que no aparece escrita aquí: una contraseña pegada en una web pública deja de serlo. Désela a sus invitados por otro medio.',
    },
    qrEnlarge: 'Mostrar el código QR en grande',
    qrEnlargedHint: 'Sus invitados escanean esta pantalla o escriben el código.',
    /* The first visit's guided tour of this page (features/admin/eventTour.ts). */
    tourButton: 'Visita guiada',
    tourWelcomeTitle: 'Le damos la bienvenida a su fiesta',
    tourWelcomeBody: (name: string) =>
      `Aquí prepara «${name}», la dirige el gran día y recupera el álbum después. ¿Damos una vuelta por la pantalla?`,
    tourWelcomeModeratorTitle: 'Le damos la bienvenida al equipo',
    tourWelcomeModeratorBody: (name: string) =>
      `Usted modera «${name}». ¿Damos una vuelta por lo que encontrará aquí?`,
    tourNowTitle: 'Lo que importa ahora',
    tourNowBody:
      'Esta tarjeta sigue la fiesta: antes, lo que queda por preparar; durante, la moderación y la pantalla; después, el álbum. Empiece siempre por ella.',
    tourAccessTitle: 'Hacer entrar a sus invitados',
    tourAccessBody:
      'Escanean este código QR o escriben el código: sin aplicación ni cuenta. Imprima las tarjetas de mesa o muestre el QR en grande el gran día.',
    tourOpenTitle: 'Nada sale antes de abrir',
    tourOpenBody:
      'Mientras el evento sea un borrador, nadie puede enviar fotos. Ábralo aquí cuando llegue el momento, o programe la apertura en los ajustes.',
    tourCloseTitle: 'Finalizar la fiesta en el momento justo',
    tourCloseBody:
      'Los invitados envían fotos hasta que usted finalice el evento aquí, o hasta la hora prevista en los ajustes.',
    tourAfterTitle: 'Reabrir o archivar',
    tourAfterBody:
      'La fiesta ha terminado: ya no se puede enviar nada. Reábrala si hace falta, o archívela una vez guardado el álbum.',
    tourEveningTitle: 'Los dos gestos del gran día',
    tourEveningBodyManual:
      'Moderar: cada foto espera su aprobación antes de aparecer, desde el ordenador o el teléfono. Abrir la pantalla: la página que se muestra a pantalla completa en el proyector.',
    tourEveningBodyAuto:
      'Moderar: las fotos aparecen en cuanto llegan, y usted retira de un gesto las que no deben estar en pantalla. Abrir la pantalla: la página que se muestra a pantalla completa en el proyector.',
    tourOverviewTitle: 'Todo lo demás está aquí',
    tourOverviewBody:
      'Libro de visitas, reto fotográfico, invitados, álbum… El menú ordena todo el evento en tres momentos: preparar, la fiesta, después. Cada tema tiene su propia página.',
    /* The phone's variants: the tab bar takes the side menu's place (features/admin/eventTour.ts). */
    tourEveningPhoneTitle: 'El gran día, todo está en «Fiesta»',
    tourEveningPhoneBodyManual:
      'La moderación (cada foto espera su aprobación) y la pantalla que se muestra a pantalla completa en el proyector.',
    tourEveningPhoneBodyAuto:
      'La moderación (las fotos aparecen en cuanto llegan, y usted retira las que no deben estar en pantalla) y la pantalla que se muestra a pantalla completa en el proyector.',
    tourOverviewPhoneBody:
      'Estas tres pestañas ordenan todo el evento: preparar, la fiesta, después. Libro de visitas, reto fotográfico, invitados, álbum… cada tema tiene su propia página.',
    tourEndTitle: 'Ahora le toca a usted',
    tourEndBody: 'Este botón vuelve a iniciar la visita cuando quiera. ¡Buena fiesta!',
    overviewHints: {
      remote: 'Pausar, destacar una foto',
      guestbook: 'Las palabras de sus invitados',
      challenge: 'Un reto fotográfico cronometrado',
      missions: 'Ideas de fotos para hacer',
      moderators: 'Moderar entre varios',
      bestOf: 'Sus fotos favoritas',
      book: 'Un libro de fotos para imprimir',
      stats: 'Quién publicó qué, y cuándo',
      settings: 'Fecha y hora, quién ve las fotos, pantalla',
    },
    autoOpenAt: (time: string) => `Apertura automática ${atTime(time)}`,
    autoOpenOn: (dateTime: string) => `Apertura automática el ${dateTime}`,
    autoCloseAt: (time: string) => `Final automático ${atTime(time)}`,
    autoCloseOn: (dateTime: string) => `Final automático el ${dateTime}`,
    autoEdit: 'Modificar el horario',
    scheduleDiscardedAction: 'Definir un nuevo horario',

    scheduleDiscarded: (when: string) =>
      `El horario automático no se pudo aplicar el ${when}: el evento no podía cambiar de estado en ese momento. Se ha borrado. Guarde uno nuevo si todavía lo quiere.`,

    missionsTitle: 'Misiones fotográficas',
    missionsHint:
      'Una lista breve de propuestas que sus invitados ven como una lista de tareas y que la pantalla muestra en una esquina.',
    missionsEmpty: 'Todavía no hay ninguna misión.',
    missionPrompt: 'Texto de la misión',
    missionPromptHint: (max: number) =>
      `${t.number(max)} caracteres como máximo. Escríbalo en el idioma de la fiesta: no se traduce.`,
    missionScope: 'Cómo se cumple',
    missionScopeGuest: 'Por invitado',
    missionScopeEvent: 'Una vez para la fiesta',
    missionScopeHint:
      'Por invitado: cada persona puede cumplirla. Una vez: la primera foto aprobada la marca para todos.',
    missionAdd: 'Añadir la misión',
    missionSave: 'Guardar',
    missionCancel: 'Cancelar',
    /** One word on the button; the sentence a screen reader hears is `missionEdit`. */
    missionEditShort: 'Editar',
    missionDeleteShort: 'Eliminar',
    missionEdit: (prompt: string) => `Editar «${prompt}»`,
    missionDelete: (prompt: string) => `Eliminar «${prompt}»`,
    missionDeleteTitle: '¿Eliminar esta misión?',
    missionDeleteAction: 'Eliminar la misión',
    /** Deleting is safe, and the sentence promises exactly that: the photos are kept. */
    missionDeleteConfirm:
      'Las fotos ya enviadas siguen en el álbum: simplemente dejarán de contar para esta misión.',
    missionAdded: 'La misión se ha añadido.',
    missionSaved: 'La misión se ha guardado.',
    missionDeleted: 'La misión se ha eliminado.',
    missionAnswered: (photos: number, guests: number) =>
      `${t.count(photos, {
        one: `${t.number(photos)} foto`,
        other: `${t.number(photos)} fotos`,
      })}, ${t.count(guests, {
        one: `${t.number(guests)} invitado`,
        other: `${t.number(guests)} invitados`,
      })}`,
    missionUnanswered: 'Todavía sin cumplir',
    missionsFull: (max: number) =>
      `${t.number(max)} misiones como máximo: es lo que mantiene la lista legible a diez metros.`,
    missionIdeas: {
      title: '¿Faltan ideas?',
      occasionLegend: 'Ocasión',
      occasions: {
        any: 'Cualquier ocasión',
        wedding: 'Boda',
        birthday: 'Cumpleaños',
        family: 'Fiesta familiar',
        season: 'Fiestas de fin de año',
        friends: 'Noche con amigos',
        company: 'Evento de empresa',
      },
      language: (language: string) => `Idioma de las ideas: ${language}, el de la fiesta.`,
      add: 'Añadir',
      addIdea: (idea: string) => `Añadir «${idea}»`,
      added: 'Añadida',
      evening: 'Toda la fiesta',
      addSix: 'Añadir estas 6',
      ideasAdded: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} idea añadida`,
          other: `${t.number(count)} ideas añadidas`,
        }),
      ideasAddedOf: (added: number, total: number) =>
        t.count(added, {
          one: `${t.number(added)} idea añadida de ${t.number(total)}`,
          other: `${t.number(added)} ideas añadidas de ${t.number(total)}`,
        }),
    },
    shareLink: 'Compartir el álbum',
    shareLinkHint:
      'Un enlace para enviar después de la fiesta: las fotos publicadas, para descargar en resolución completa.',
    shareLinkNone: 'No hay ningún enlace activo.',
    shareLinkActive: (date: string) => `Abierto hasta el ${date}`,
    shareLinkUnavailable:
      'Este enlace ya no se abre: ha caducado, o la persona que lo creó ya no organiza el evento.',
    shareLinkProtected: 'Protegido con contraseña',
    shareLinkUnprotected: 'Sin contraseña',
    shareLinkLifetime: 'Abierto durante',
    shareLinkDays: (days: number) =>
      t.count(days, { one: `${t.number(days)} día`, other: `${t.number(days)} días` }),
    shareLinkPassword: 'Contraseña',
    shareLinkPasswordHint: (min: number) =>
      `Al menos ${t.number(min)} caracteres. Envíela por separado del enlace.`,
    shareLinkCreate: 'Crear el enlace',
    shareLinkReplace: 'Sustituir por un enlace nuevo',
    shareLinkReplaceHint: 'El enlace actual dejará de funcionar de inmediato.',
    shareLinkStillWorks:
      'El enlace que ya envió sigue funcionando. Por seguridad, no se puede volver a mostrar.',
    shareLinkNewFold: 'Crear un enlace nuevo (el anterior dejará de funcionar)',
    shareLinkCreated: 'Aquí tiene el enlace. Cópielo ahora: no se volverá a mostrar.',
    bestOf: 'Best-of',
    bestOfHint: 'Sus fotos favoritas, para llevárselas después de la fiesta.',
    bestOfCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} favorita`,
        other: `${t.number(count)} favoritas`,
      }),
    bestOfNone:
      'Todavía no hay favoritas. Marque con una estrella sus fotos preferidas en la moderación.',
    bestOfPreselect: 'Preseleccionar las más queridas',
    bestOfPreselected: (added: number) =>
      t.count(added, {
        one: `Se ha añadido ${t.number(added)} foto a las favoritas, de las más queridas. Puede quitar o añadir otras.`,
        other: `Se han añadido ${t.number(added)} fotos a las favoritas, de las más queridas. Puede quitar o añadir otras.`,
      }),
    bestOfPhoto: (n: number) => `Foto favorita ${n}`,
    bestOfRemove: (name: string) => `Quitar de favoritas: ${name}`,
    bestOfRemoved: 'Quitada de favoritas.',
    bestOfShown: (shown: number, total: number) =>
      `Se muestran ${t.number(shown)} de ${t.number(total)} favoritas; el ZIP las incluye todas.`,
    bestOfPreselectNothing:
      'Nada que añadir: las más queridas ya son favoritas, o todavía nadie ha reaccionado.',
    bestOfDownload: 'Descargar las favoritas (ZIP)',
    exportBusy: (seconds: number | null) =>
      seconds === null
        ? 'Ya hay una exportación en curso en su cuenta.'
        : `Ya hay una exportación en curso en su cuenta. ${t.count(seconds, {
            one: `Inténtelo de nuevo en ${t.number(seconds)} segundo.`,
            other: `Inténtelo de nuevo en ${t.number(seconds)} segundos.`,
          })}`,
    exportNotReady: (seconds: number | null) =>
      seconds === null
        ? 'El servidor ya está preparando otras exportaciones.'
        : `El servidor ya está preparando otras exportaciones. ${t.count(seconds, {
            one: `Inténtelo de nuevo en ${t.number(seconds)} segundo.`,
            other: `Inténtelo de nuevo en ${t.number(seconds)} segundos.`,
          })}`,
    exportFailed: 'No se pudo iniciar la descarga. Inténtelo de nuevo en un momento.',
    // Spec 04: the photo book (a PDF of the published album) on the event page.
    book: 'Libro de fotos',
    bookHint: 'Un libro en PDF con el álbum, listo para enviar o para imprimir.',
    bookStyleLegend: 'Estilo',
    bookStyleNames: {
      classique: 'Clásico',
      magazine: 'Revista',
      souvenir: 'Recuerdo',
      noir: 'Álbum negro',
      planche: 'Hoja de contactos',
      collection: 'Colección',
      gazette: 'La Gaceta',
      riso: 'Riso',
    },
    bookStyleHints: {
      classique: 'Sobrio, papel marfil',
      magazine: 'Fotos grandes, titulares grandes',
      souvenir: 'Polaroids y palabras manuscritas',
      noir: 'Páginas negras, fotos con esquineros',
      planche: 'Hojas de contactos, rodeadas a lápiz',
      collection: 'Cromos numerados para pegar',
      gazette: 'Un periódico de la fiesta, en columnas',
      riso: 'Dos tintas, fotos en un solo tono',
    },
    bookStyleFromWall: 'Elegido según el ambiente de su pantalla.',
    bookNoirInkNote:
      'Mucha tinta: páginas negras completas, pida a la imprenta negro intenso. La cubierta es de tela negra.',
    bookPlancheInkNote:
      'Tinta media a fuerte: papel baritado claro, tiras de película negras llenas. La cubierta es un rollo de película.',
    bookCollectionInkNote:
      'Tinta media: fondo azul pálido, cubierta en el color liso de la fiesta.',
    bookGazetteInkNote:
      'Tinta media: papel de periódico claro, bandas del color de la fiesta. La cubierta es una portada.',
    bookRisoInkNote:
      'Tinta media a fuerte (planos): solo dos tintas, el azul y el color de la fiesta. Si ese color es claro, el disco ya no se imprime superpuesto al azul. Se prepara una versión sin transparencia para la imprenta.',
    bookTitle: 'Título',
    bookSubtitle: 'Subtítulo',
    bookSubtitleHint: 'Vacío: la fecha de la fiesta.',
    bookPhotosLegend: 'Fotos',
    bookSelectionAll: (count: number) => `Todas las fotos (${t.number(count)})`,
    bookSelectionAllTooMany: (max: number) => `Más de ${t.number(max)} fotos: elija una selección.`,
    bookSelectionBest: 'Una selección',
    bookSelectionBestHint:
      'Las fotos con estrella, al menos una por fotógrafo, y después las que más gustaron, repartidas a lo largo de la fiesta.',
    bookLengthLegend: 'Extensión de la selección',
    bookLengthNames: {
      short: 'Corta',
      medium: 'Media',
      long: 'Larga',
    },
    bookLengthChip: (name: string, photos: number) => `${name} · ${t.number(photos)} fotos`,
    bookCoverKindLegend: 'Modelo de portada',
    bookCoverKinds: {
      auto: 'La del estilo',
      plain: 'Sobria',
      photoFull: 'Foto a toda página',
      cloth: 'Tela y etiqueta',
      masthead: 'Portada de periódico',
      typeBig: 'Título gigante',
      cahier: 'Forro de cuaderno',
      roll: 'Cabecera de rollo',
    },
    bookOpenerKindLegend: 'Apertura de los capítulos',
    bookOpenerKinds: {
      auto: 'La del estilo',
      hour: 'Hora gigante',
      contact: 'Tira de miniaturas',
      bandeau: 'Cabecera de periódico',
      glassine: 'Papel cebolla',
      tab: 'Pestaña de color',
      flat: 'Fondo de color',
    },
    bookOptionsLegend: 'Contenido',
    bookShowAuthors: 'Nombres',
    bookShowAuthorsHint:
      'Bajo las fotos, bajo las palabras del libro de visitas y en la página de agradecimientos.',
    bookShowCaptions: 'Pies de foto',
    bookGuestbook: 'Palabras del libro de visitas',
    bookGuestbookHint: (count: number, max: number) =>
      `${t.count(count, { one: '1 mensaje escrito', other: `${t.number(count)} mensajes escritos` })}.${count > max ? ` Los primeros ${t.number(max)} irán en el libro.` : ''} Los mensajes de voz no van en el libro.`,
    bookTimeline: 'La curva de la velada',
    bookTimelineHint:
      'Una página más: las fotos recibidas cada cuarto de hora, con el pico de la noche.',
    bookHourFooter: 'La hora al pie de las páginas',
    bookHourFooterHint:
      'La hora de la primera foto de cada página de fotos, en pequeño, al pie de la página.',
    bookMissions: 'Un capítulo por misión',
    bookMissionsHint:
      'Para cada misión respondida al menos 3 veces: una doble página, con la respuesta más querida como apertura y las respuestas en hoja de contactos. Sin efecto si no hay ninguna.',
    bookEndpapersLegend: 'Guardas',
    bookEndpapers: {
      none: 'Sin guardas',
      colour: 'Color liso',
      pattern: 'Papel jaspeado',
      mosaic: 'Mosaico de la velada',
    },
    bookEndpapersHint:
      'Dos páginas al principio y dos al final del libro, como la hoja pegada dentro de la cubierta. El papel jaspeado se genera para su velada; el mosaico reúne las fotos del libro.',
    bookGuestbookObjectLegend: 'Presentación de las palabras',
    bookGuestbookObjects: {
      auto: 'Según el estilo',
      postcards: 'Postales',
      letters: 'Papel de cartas',
      columns: 'Columnas',
      cards: 'Fichas',
      pencil: 'Lápiz',
      back: 'Reverso de una foto',
    },
    bookPrintVersion: 'Versión para la imprenta',
    bookPrintVersionHint: 'Dos archivos más, con sangrado, para enviar a una imprenta en línea.',
    bookPrintPresetLegend: 'Ajuste de imprenta',
    bookPrintPresets: {
      standard: 'Estándar EventSlide',
      glued: 'Encuadernación encolada',
      layflat: 'Layflat (abre plano)',
      noBleed: 'Sangrado añadido por la imprenta',
    },
    bookPrintPresetHints: {
      standard: 'El archivo de siempre: 3 mm de sangrado, cubierta en dos páginas, sin lomo.',
      glued:
        'Cubierta en una sola hoja con un lomo calculado según el número de páginas, 3 mm de sangrado.',
      layflat:
        'Un libro que se abre plano: cubierta en una hoja con lomo, dobles páginas sin cortar.',
      noBleed: 'Sin sangrado: lo añade la imprenta. Cubierta en dos páginas.',
    },
    bookRetouch: 'Retoque automático',
    bookRetouchHint:
      'Aclara un poco las fotos oscuras en los PDF y da algo de nitidez a la versión para la imprenta. La vista previa junto al formulario no está retocada.',
    bookFormNote: 'Solo se incluyen las fotos publicadas.',
    bookCreate: 'Crear el libro',
    bookRebuild: 'Volver a hacer el libro',
    bookRecreate: 'Rehacer el libro',
    bookWorking: 'El libro se está preparando…',
    bookWorkingDetail: (style: string, target: number | null) =>
      `Estilo ${style}, ${target === null ? 'todas las fotos' : `unas ${t.number(target)} fotos`}. Puede salir de esta página.`,
    bookDone: (photos: number, ofAlbum: number | null, pages: number, until: string | null) =>
      `Libro listo: ${t.count(pages, { one: `${t.number(pages)} página`, other: `${t.number(pages)} páginas` })}, ${t.count(photos, { one: `${t.number(photos)} foto`, other: `${t.number(photos)} fotos` })}${ofAlbum === null ? '' : ` (el álbum tiene ahora ${t.number(ofAlbum)})`}.${until === null ? '' : ` Disponible hasta el ${until}.`}`,
    bookDownload: 'Descargar el libro',
    bookDownloadMeta: (size: string) => `PDF · ${size}`,
    bookDownloadPrintInterior: 'Las páginas, para la imprenta',
    bookDownloadPrintCover: 'La cubierta, para la imprenta',
    bookPrintSkippedTooManyPages: (pages: number, max: number) =>
      `Versión de imprenta no generada: el libro tiene ${t.number(pages)} páginas y las imprentas aceptan ${t.number(max)} como máximo. Elija una selección más corta y vuelva a hacer el libro.`,
    bookPrintSkippedTooLarge:
      'Versión de imprenta no generada: sus archivos son demasiado grandes. Elija una selección más corta y vuelva a hacer el libro.',
    bookHelpLink: '¿Cómo imprimirlo?',
    bookHelpIntro: 'La versión de imprenta son dos archivos hechos a partir del mismo libro.',
    bookHelpStep1:
      'Elija una imprenta en línea que acepte un PDF para un libro cuadrado de 21 × 21 cm con tapa dura.',
    bookHelpStep2:
      'Envíe el interior y la cubierta. El archivo de cubierta tiene dos páginas (la contracubierta y la portada) o, con los ajustes « Encuadernación encolada » y « Layflat », una sola hoja con el lomo.',
    bookHelpStep3:
      'Con los ajustes « Estándar EventSlide » y « Sangrado añadido por la imprenta », componga el lomo con la herramienta de la imprenta. En cualquier caso, pida primero un ejemplar de prueba.',
    bookDelete: 'Eliminar el libro',
    bookDeleteTitle: '¿Eliminar el libro?',
    bookDeleteHint: 'El archivo se borra del servidor. Podrá hacer otro, hasta tres al día.',
    bookStale:
      'El libro se retiró porque se eliminó un contenido o cambió un pie de foto. Vuelva a crearlo: sus elecciones se conservan.',
    bookReadyTitle: (style: string) => `Libro listo, en estilo ${style}`,
    bookReadyMade: (
      version: number,
      kind: 'today' | 'yesterday' | 'on',
      day: string,
      time: string,
    ) => {
      const when =
        kind === 'today'
          ? `hoy a las ${time}`
          : kind === 'yesterday'
            ? `ayer a las ${time}`
            : `el ${day} a las ${time}`
      return version > 0 ? `Versión ${t.number(version)}, creada ${when}.` : `Creado ${when}.`
    },
    bookReadyContents: (pages: number, photos: number, ofAlbum: number | null) =>
      `${t.count(pages, { one: `${t.number(pages)} página`, other: `${t.number(pages)} páginas` })}, ${t.count(photos, { one: `${t.number(photos)} foto`, other: `${t.number(photos)} fotos` })}${ofAlbum === null ? '' : ` (el álbum tiene ahora ${t.number(ofAlbum)})`}.`,
    bookReadyUntil: (until: string) => `Descárguelo antes del ${until}.`,
    bookOutdated: 'Este PDF ya no está al día.',
    bookOutdatedStyle: (style: string) => `Desde entonces ha pasado al estilo ${style}.`,
    bookOutdatedSettings: 'Desde entonces ha cambiado los ajustes.',
    bookOutdatedPages: 'Desde entonces ha modificado páginas.',
    bookOutdatedPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto se ha publicado desde entonces.`,
        other: `${t.number(count)} fotos se han publicado desde entonces.`,
      }),
    bookOutdatedHandPages: 'Contiene las páginas que usted había modificado a mano.',
    bookOutdatedMessages: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} mensaje del libro de visitas ha llegado desde entonces.`,
        other: `${t.number(count)} mensajes del libro de visitas han llegado desde entonces.`,
      }),
    bookValidatedStyle: (style: string) => `En estilo ${style}.`,
    bookFileScreen: 'El libro para mirar',
    bookFilesOpen: 'Archivos e impresión',
    bookVersionDownload: (version: number) => `Descargar la versión ${t.number(version)}`,
    bookMore: 'Más acciones',
    bookFailed: 'No se pudo hacer el libro. Vuelva a intentarlo dentro de un momento.',
    bookFailedTooLarge: 'El álbum es demasiado voluminoso para un solo libro.',
    // Spec 08, step 2: the highlight video.
    reelTitle: 'Vídeo de lo mejor',
    reelHint:
      'Un vídeo con las favoritas en pase de diapositivas, de la más antigua a la más reciente.',
    reelCreate: 'Crear el vídeo',
    reelRedo: 'Crearlo de nuevo',
    reelQueued: 'El vídeo espera su turno…',
    reelRunning: 'El vídeo se está haciendo, puede tardar unos minutos…',
    reelFailed: 'No se ha podido hacer el vídeo.',
    reelStale: 'Sus favoritas han cambiado: este vídeo está desfasado. Créelo de nuevo.',
    reelDownload: 'Descargar el vídeo (MP4)',
    reelPlayer: 'Vista previa del vídeo',
    reelAsked: 'El vídeo se ha puesto en marcha.',
    reelReady: (count: number) => `Vídeo listo, ${t.number(count)} fotos.`,
    shareLinkUrl: 'Dirección del enlace',
    shareLinkCopy: 'Copiar el enlace',
    shareLinkCopied: 'Enlace copiado.',
    // Navigation pass, batch C: a copy that failed, and the link that is never shown again.
    shareLinkCopyFailed:
      'No se pudo copiar. La dirección está seleccionada: cópiela con Ctrl+C (o con una pulsación larga en un teléfono).',
    shareLinkLeaveWarning:
      'Esta dirección no se volverá a mostrar y no la ha copiado. ¿Salir de la página de todos modos?',
    shareLinkRevoke: 'Desactivar el enlace',
    shareLinkRevokeTitle: '¿Desactivar este enlace?',
    shareLinkRevokeHint:
      'Nadie podrá volver a abrir el álbum con este enlace, ni siquiera con la contraseña. Podrá crear uno nuevo.',
    shareLinkRevoked: 'El enlace se ha desactivado.',

    /* ---- The host's own photograph of their venue (ADR 0010, decision 8). ---- */
    venuePhoto: 'Foto de su local',
    venuePhotoHint:
      'Sustituye la foto del ambiente detrás de la pantalla de sus invitados y la de la sala. Se reduce y se le quitan los metadatos, la posición GPS incluida, y luego se atenúa para que el texto siga siendo legible.',
    venuePhotoPreviewAlt: 'Vista previa de la foto de su local',
    venuePhotoDefault: 'Sin foto de su local: el ambiente muestra su foto por defecto.',
    venuePhotoChoose: 'Elegir una foto',
    venuePhotoReplace: 'Sustituir la foto',
    venuePhotoRemove: 'Volver a la foto por defecto',
    venuePhotoBusy: 'Enviando la foto…',
    venuePhotoSaved: 'La foto de su local está guardada.',
    venuePhotoRemoved: 'Se ha restablecido la foto por defecto.',
    welcomeMessage: 'Mensaje de bienvenida',
    welcomeMessageHint:
      'Unas palabras que verán sus invitados al unirse a la fiesta. Escriba en el idioma de sus invitados: este texto no se traduce. Cualquiera que tenga el código QR puede leerlo, así que no ponga nada privado.',
    welcomeMessagePlaceholder: '¡Bienvenidos! Hagan fotos, las veremos en la pantalla de la sala.',
    welcomeMessageClear: 'Borrar el mensaje',
    welcomeMessageCount: (count, max) => `${count} / ${max}`,
    logo: 'Logotipo del evento',
    logoHint:
      'Mejor un PNG con fondo transparente (PNG, JPEG o WebP). Aparece en la página de sus invitados, en la pantalla de la sala, en la invitación y en el centro del código QR impreso, nunca en las fotos.',
    logoPreviewAlt: 'Vista previa del logotipo del evento',
    logoNone: 'Todavía no hay logotipo.',
    logoChoose: 'Elegir un logotipo',
    logoReplace: 'Sustituir el logotipo',
    logoRemove: 'Quitar el logotipo',
    logoBusy: 'Enviando el logotipo…',
    logoSaved: 'El logotipo está guardado.',
    logoRemoved: 'Se ha quitado el logotipo.',
    customAmbianceCreate: 'Crear mi ambiente (A medida)',
    customAmbianceEdit: 'Modificar mi ambiente',
    customAmbianceTitle: 'Su ambiente a medida',
    customAmbianceCrumb: 'A medida',
    customAmbianceIntro:
      'Elija un fondo claro u oscuro, su matiz, su color de acento y una tipografía. Las vistas previas muestran las pantallas reales con su elección, y no se guarda nada hasta pulsar «Guardar».',
    customGround: 'Fondo',
    customGroundNames: { light: 'Claro', dark: 'Oscuro' },
    customGroundHue: 'Matiz del fondo',
    customGroundHueHint:
      'De 0° a 359°: usted solo elige el matiz; la luminosidad es fija para que todo siga siendo legible.',
    customAccentHue: 'Color de acento',
    customAccentHueHint:
      'Se permite cualquier matiz, incluso los que recuerdan al verde, el amarillo o el rojo de la aplicación: el texto del botón sigue siendo legible en todos, y una alerta siempre lleva un icono y una palabra.',
    customFaces: 'Tipografía',
    customFacesHint:
      'Las fuentes y las esquinas de los botones de uno de los ambientes, cada uno mostrado con su propia fuente.',
    customPreview: 'Vista previa',
    customPreviewHint:
      'Una ilustración de lo que verán sus invitados y la sala, con fotos de ejemplo.',
    customPreviewPhone: 'Pantalla de sus invitados',
    customPreviewWall: 'Pantalla de la sala',
    customPreviewCaption: '¡Qué noche tan bonita!',
    customPreviewAuthor: 'Lea',
    customKept: 'Su elección se conserva tal como la dejó: modifíquela y guarde de nuevo.',
    customSaved: 'Su ambiente está guardado.',
    customLeaveWarning: 'Su ambiente no está guardado. ¿Salir de la página?',
  },

  /** The guestbook, host side (spec 01). What guests write is never translated. */
  guestbookHost: {
    title: 'Libro de visitas',
    anonymous: 'Invitado sin nombre',
    statusPending: 'En espera',
    statusPublished: 'En pantalla',
    statusRejected: 'No aceptado',
    statusHidden: 'Retirado de la pantalla',
    statusRemoved: 'Retirado',
    removeFromBook: 'Retirar del libro de firmas',
    removeFromBookOf: (author: string) => `Retirar del libro de firmas el mensaje de ${author}`,
    copyId: 'Copiar el identificador',
    idCopied: 'Identificador copiado.',
    copyFailed: (id: string) => `No se pudo copiar. Identificador: ${id}`,
  },

  /**
   * The voice messages in the host's console and settings (spec 25): the card, the secret, the
   * action that keeps what waits, and the settings section. What a guest says is never here.
   * The interface says "gardé secret" / "kept secret", never the code's word for it. Never "IA",
   * "intelligent" or "transcription" in a sentence of this table.
   */
  guestbookVoiceHost: {
    cardLabel: (author: string, duration: string) => `Mensaje de voz de ${author}, ${duration}`,
    duration: (duration: string) => `Duración: ${duration}`,
    voiceBadge: 'Mensaje de voz',
    processing: 'En proceso',
    processingCount: (count: number) =>
      t.count(count, {
        one: '1 mensaje de voz en proceso',
        other: `${t.number(count)} mensajes de voz en proceso`,
      }),
    sealedCard: 'Guardado en secreto hasta el final de la velada',
    sealedCardReveal: 'Guardado en secreto hasta la revelación de la velada',
    sealedUntil: (time: string) => `Guardado en secreto hasta las ${time}`,
    sealedUntilOrReveal: (time: string) =>
      `Guardado en secreto hasta las ${time}, o hasta la revelación de la velada si llega antes`,
    notListened: 'No ha escuchado este mensaje',
    cannotHide: 'Un mensaje de voz no se oculta: nunca está en la pantalla.',
    keepPending: (count: number) =>
      t.count(count, {
        one: 'Conservar el mensaje de voz en espera',
        other: `Conservar los ${t.number(count)} mensajes de voz en espera`,
      }),
    keepConfirm: 'No ha escuchado todos estos mensajes de voz. ¿Conservarlos en el álbum?',
    keepConfirmLabel: 'Conservarlos',
    kept: (count: number) =>
      t.count(count, {
        one: '1 mensaje de voz conservado.',
        other: `${t.number(count)} mensajes de voz conservados.`,
      }),
    settingsEnabled: 'Mensajes de voz',
    settingsEnabledHint:
      'Activar los mensajes de voz durante la velada obliga a cada invitado a volver a leer el aviso antes de su próximo envío: mejor activarlos antes.',
    settingsSealed: 'Guardar los mensajes de voz en secreto hasta el final de la velada',
    settingsSealedReveal: 'Guardar los mensajes de voz en secreto hasta la revelación',
    settingsSealedHint:
      'No podrá escucharlos antes. Aun así puede decidir conservarlos o rechazarlos.',
    settingsSealedRevealHint:
      'En una velada que se revela más tarde, se abren cuando usted revele la velada, o al terminar. No podrá escucharlos antes.',
    settingsSealedRevealMore: 'Aun así puede decidir conservarlos o rechazarlos.',
    openNow: 'Abrir ahora',
    openConfirmTitle: '¿Abrir los mensajes de voz?',
    openConfirmBody: 'Podrá escucharlos ahora mismo. Esta acción es definitiva.',
    opened: 'Los mensajes de voz están abiertos.',
    insecure: 'Esta dirección no es segura: sus invitados no podrán grabar',
  },

  /* ---- Added by spec 31: signing up for an account by oneself. ---- */
  signup: {
    title: 'Crear una cuenta',
    intro: 'Una dirección, su nombre, y un enlace de confirmación le espera en su correo.',
    clientName: 'Su nombre o el de su asociación',
    clientNameHint:
      'Por ejemplo «Léa y Hugo» o «Asociación Pies Ágiles». 80 caracteres como máximo.',
    clientNameMissing: 'Indique su nombre o el de su asociación.',
    note: '¿Para qué ocasión?',
    noteHint:
      'Unas palabras sobre su evento. 300 caracteres como máximo. No indique nada sensible (salud, religión…): este texto solo sirve para abrir su cuenta.',
    eventDate: 'Fecha del evento',
    eventDateOutOfRange: 'Indique una fecha entre ayer y dentro de dos años.',
    submit: 'Crear mi cuenta',
    notice:
      'Su dirección solo sirve para escribirle sobre esta cuenta. La solicitud se borra 60 días después del envío como máximo.',
    unavailable: 'El registro no está abierto en este servidor.',
    haveAccount: '¿Ya tiene una cuenta?',
    loginPrompt: '¿Aún no tiene cuenta?',
    loginLink: 'Crear una cuenta',
    sentTitle: 'Revise su correo',
    sent: 'Le espera un enlace para confirmar su dirección (válido 24 h). ¿No ha recibido nada? Mire en el correo no deseado.',
    busyTitle: 'Muchas solicitudes hoy',
    busy: 'Muchas solicitudes hoy, vuelva mañana.',
    confirmTitle: 'Confirmar su dirección',
    confirmIntro: (email: string) =>
      `Se registra con ${email}. Pulse el botón para confirmar esta dirección.`,
    confirmSubmit: 'Confirmar mi dirección',
    confirmPasswordIntro: (email: string) =>
      `Se registra con ${email}. Elija su nombre y una contraseña: al enviar, su dirección queda confirmada y su cuenta se abre de inmediato.`,
    confirmPasswordSubmit: 'Confirmar y abrir mi cuenta',
    confirmByMail: 'Prefiero recibir un enlace por correo',
    heldBeforeConfirm:
      'Por ahora valido las cuentas a mano: tras su confirmación, le escribiré en cuanto su espacio esté abierto.',
    welcomeToast: 'Su cuenta está abierta. ¡Le damos la bienvenida!',
    signInTitle: 'Su cuenta está abierta',
    signInDone: 'Su cuenta está abierta: inicie sesión con la contraseña que acaba de elegir.',
    reviewTitle: 'Dirección confirmada',
    reviewDone:
      'Gracias, su dirección está confirmada. Reviso cada cuenta a mano, normalmente en el día. Recibirá un correo con el enlace para elegir su contraseña.',
    mailTitle: 'Su espacio está abierto',
    mailDone:
      'Su espacio está abierto: un correo con el enlace para acceder llega a su bandeja. ¿Nada? Revise el correo no deseado.',
    pendingTitle: 'Dirección confirmada',
    pendingDone:
      'Su dirección está confirmada. Abriré su cuenta lo antes posible; recibirá entonces un correo con el enlace para elegir su contraseña. Si había escrito una, no se ha conservado.',
    spentTitle: 'Este enlace ya se ha usado',
    spent:
      'Este enlace ya se ha usado. Si su cuenta está abierta, inicie sesión; si no, recibirá un correo en cuanto esté lista.',
    invalidTitle: 'Este enlace no es válido',
    invalid:
      'Puede que esté incompleto: ábralo de nuevo desde el correo. Si no, empiece de nuevo el registro para recibir otro.',
    expiredTitle: 'Este enlace ha caducado',
    expired: 'Un enlace de confirmación vale 24 h. Empiece de nuevo el registro para recibir otro.',
    restart: 'Empezar de nuevo el registro',
  },
  auth: {
    title: 'Inicio de sesión',
    email: 'Dirección de correo',
    password: 'Contraseña',
    submit: 'Iniciar sesión',
    // The sign-in form refuses an empty box itself, before asking the server.
    credentialsMissing: 'Introduzca su dirección de correo y su contraseña.',
    logout: 'Cerrar sesión',
    changePassword: 'Cambiar la contraseña',
    currentPassword: 'Contraseña actual',
    newPassword: 'Contraseña nueva',
    newPasswordHint: (min: number) =>
      `Al menos ${min} caracteres. Una frase es más segura que una palabra.`,
    confirmPassword: 'Confirmar la contraseña nueva',

    changePasswordIntro: 'Elija una contraseña que no use en ningún otro sitio.',
    passwordSaved: 'Contraseña guardada.',
    passwordIncorrect: 'La contraseña no es correcta.',
    deleteAccount: 'Eliminar mi cuenta',
    deleteAccountIntro:
      'Al eliminar la cuenta se borran su dirección, su contraseña y sus accesos. Los eventos que aún le pertenezcan deben eliminarse antes o cederse a otra persona. Durante unos días como máximo seguirán activas las conexiones ya abiertas, y el registro de auditoría conserva líneas anónimas: un identificador que ya no remite a nadie, sin su nombre ni su dirección. No se puede deshacer.',
    deleteAccountConfirm: 'Introduzca su contraseña para confirmar.',
    deleteAccountSubmit: 'Eliminar mi cuenta definitivamente',
    deleteAccountDone: 'Su cuenta ha sido eliminada.',
    deleteAccountCode: 'Código de su aplicación de autenticación',
    deleteAccountCodeHint: 'Solo si activó un segundo factor; si no, déjelo vacío.',
    deleteAccountHoldsEvents:
      'Todavía es propietario de al menos un evento. Elimínelo o cédaselo a otra persona y vuelva a intentarlo. ¿Necesita ayuda? Contacte con el operador del sitio.',
    deleteAccountHoldsMedia:
      'Subió fotos o vídeos a un evento, por lo que su cuenta no se puede eliminar por su cuenta. Contacte con el operador del sitio.',
    deleteAccountHoldsReviews:
      'Moderó fotos, por lo que su cuenta no se puede eliminar por su cuenta. Contacte con el operador del sitio.',
    deleteAccountLastOwner:
      'Es el único propietario de su espacio, que aún tiene miembros o eventos. Añada otro propietario o contacte con el operador del sitio.',

    /* ---- Added by G2-13: the second factor. ---- */
    secondFactorTitle: 'Verificación en dos pasos',
    secondFactorIntro:
      'Introduzca el código de seis cifras que muestra su aplicación de autenticación.',
    secondFactorCode: 'Código de seis cifras',
    secondFactorSubmit: 'Verificar',
    secondFactorRecoveryToggle: 'Usar un código de recuperación',
    secondFactorAppToggle: 'Usar el código de la aplicación',
    secondFactorRecoveryIntro:
      'Introduzca uno de los códigos de recuperación que recibió al activarla. Cada uno sirve una sola vez.',
    recoveryCode: 'Código de recuperación',
    secondFactorRestart: 'Empezar de nuevo con la contraseña',
    securityTitle: 'Seguridad de la cuenta',
    /** The account menu's entry and the page's title: the page also holds the e-mail switches (spec 32). */
    securityMenu: 'Seguridad y correos',
    mailPreferences: {
      title: 'Correos',
      legend: 'Avisarme por correo de',
      intro:
        'Los correos que este servidor le escribe sobre sus eventos. Solo llevan cifras y sus propias palabras, nunca el nombre, la dieta ni el mensaje de un invitado.',
      rsvpLabel: 'Respuestas de los invitados',
      rsvpHint:
        'El recordatorio antes de la fecha límite, el resumen cuando se cierran las respuestas y el aviso «al completo» cuando se ocupan todas las plazas. El resumen diario se marca evento por evento, en la página de respuestas.',
      eventLabel: 'Vida de sus eventos',
      eventHint:
        'Un archivo, un libro de fotos o una película listos, el final de un evento con sus cifras, el muro que se cierra en menos de un día, una invitación aceptada.',
      always:
        'Marque lo que marque aquí, siempre recibirá los correos de seguridad de su cuenta (contraseña, verificación en dos pasos, cuenta desactivada o eliminada) y el aviso antes de borrar las respuestas.',
      saving: 'Guardando…',
      failed: 'No se pudo guardar la elección. Inténtelo de nuevo en un momento.',
      loadFailed: 'No se pudieron leer sus opciones de correo.',
      retry: 'Reintentar',
    },
    securityNothingToSet: 'Su cuenta no tiene nada que configurar en esta página.',
    securityUnavailable:
      'Este servidor no tiene una clave de cifrado para la verificación en dos pasos. Pida a su administrador que la configure.',
    setupIntro:
      'Una aplicación de autenticación (Aegis, 1Password, Google Authenticator…) genera un código de seis cifras que se suma a su contraseña.',
    setupStart: 'Activar la verificación',
    setupScan: 'Escanee este código QR con su aplicación. Sin cámara, escriba la clave a mano.',
    setupQrLabel: 'Código QR de configuración',
    setupKeyLabel: 'Clave de configuración',
    setupConfirm: 'Confirmar',
    recoveryCodesTitle: 'Códigos de recuperación',
    recoveryCodesIntro:
      'Si pierde el teléfono, cada uno de estos diez códigos le abre la puerta una vez. Anótelos ahora: no volverán a mostrarse.',
    recoveryCodesCopy: 'Copiar los códigos',
    recoveryCodesCopied: 'Códigos copiados.',
    recoveryCodesCopyFailed:
      'No se puede copiar aquí: seleccione los códigos y cópielos usted mismo.',
    recoveryCodesSaved: 'Ya los he anotado',
    securityEnabled: 'La verificación en dos pasos está activa en esta cuenta.',
    securityManageIntro:
      'Para renovar sus códigos de recuperación o desactivar la verificación, confirme primero su identidad.',
    stepUpSubmit: 'Confirmar mi identidad',
    stepUpDone: 'Identidad confirmada durante cinco minutos.',
    recoveryCodesRegenerate: 'Generar nuevos códigos de recuperación',
    secondFactorDisable: 'Desactivar la verificación',
    secondFactorDisabled: 'Verificación en dos pasos desactivada.',

    /* ---- Added by G2-10: the invitation page, the reset by e-mail and the account menu. ---- */
    invitationTitle: 'Invitación',
    invitationToCohost: (name: string) =>
      `Ha sido invitado(a) como coorganizador del evento «${name}».`,
    invitationToModerate: (name: string) =>
      `Ha recibido una invitación para moderar el evento «${name}».`,
    invitationToOwn: (name: string) =>
      `Ha recibido una invitación para crear y gestionar los eventos de «${name}».`,
    invitationToJoin: (name: string) =>
      `Ha recibido una invitación para unirse al equipo de «${name}».`,
    invitationExpires: (when: string) => `Válida hasta el ${when}.`,
    invitationChoose:
      'Elija su nombre y una contraseña: su cuenta se crea al enviar este formulario.',
    invitationName: 'Su nombre',
    invitationNameHint: 'Aparece en la lista de personas con acceso.',
    invitationConfirmPassword: 'Confirmar la contraseña',
    invitationSubmit: 'Crear mi cuenta y aceptar',
    invitationAccepted: 'Invitación aceptada.',
    invitationHaveAccount: '¿Ya tiene una cuenta?',
    invitationSignedInAs: (email: string) => `Ha iniciado sesión como ${email}.`,
    invitationAcceptAs: 'Aceptar con esta cuenta',
    invitationUseAnother: 'Usar otra cuenta',
    /* ---- Added by G2-20: the terms of use an invitation's acceptance agrees to. ---- */
    invitationAcceptTerms: (version: string) =>
      `Acepto las condiciones de uso (versión ${version}), incluidas las cláusulas de encargo del tratamiento.`,
    invitationReadTerms: 'Leer las condiciones de uso',
    deadLinkTitle: 'Este enlace no es válido',
    forgotLink: '¿Ha olvidado su contraseña?',
    forgotTitle: 'Contraseña olvidada',
    forgotIntro:
      'Introduzca la dirección de correo de su cuenta. Si una cuenta la utiliza, recibirá un enlace para elegir una nueva contraseña.',
    forgotSubmit: 'Enviar el enlace',
    forgotSentTitle: 'Revise su correo',
    forgotSent:
      'Si una cuenta utiliza esta dirección, se acaba de enviar un mensaje con un enlace. El enlace es válido durante una hora y solo funciona una vez.',
    forgotUnavailable:
      'Este servidor no puede enviar correos, así que aquí no se puede restablecer la contraseña de este modo. Pregunte a la persona que lo administra.',
    backToLogin: 'Volver al inicio de sesión',
    resetTitle: 'Nueva contraseña',
    resetIntro:
      'Elija una contraseña que no use en ningún otro sitio. Se cerrará su sesión en todos sus dispositivos.',
    resetSubmit: 'Cambiar la contraseña',
    resetDoneTitle: 'Contraseña cambiada',
    resetDone:
      'Se ha cerrado la sesión en todos sus dispositivos. Inicie sesión con su nueva contraseña.',
    resetAskAgain: 'Solicitar un nuevo enlace',
    accountMenu: 'Cuenta',
    accountSignedInAs: (email: string) => `Sesión iniciada como ${email}`,
    logoutEverywhere: 'Cerrar sesión en todas partes',
    logoutEverywhereTitle: '¿Cerrar sesión en todas partes?',
    logoutEverywhereHint:
      'Se cerrará su sesión en todos los dispositivos, también en este, y tendrá que volver a iniciarla. Útil si ha perdido un dispositivo o ha usado un ordenador compartido.',

    /* ---- Navigation pass, batch D: accounts and sign-in. ---- */
    alreadySignedIn: 'Ya ha iniciado sesión. Redirigiendo…',
    forgotNoMail:
      '¿Ha olvidado la contraseña? Este servidor no envía correos: pida a la persona que lo administra que la restablezca.',
    changePasswordForced:
      'Su contraseña se eligió por usted: cámbiela antes de continuar. Después volverá a donde iba.',
    menuMustChange:
      'Cambie primero su contraseña: el resto de su espacio permanece cerrado hasta entonces.',
    securityBack: 'Volver',
    secondFactorEnabled: 'Verificación en dos pasos activada.',
    recoveryCodesLeaveTitle: '¿Salir sin haber anotado sus códigos?',
    recoveryCodesLeaveHint:
      'Estos códigos solo se muestran una vez: si sale de esta página, ya no podrá leerlos. Para obtener otros nuevos tendrá que confirmar de nuevo su identidad.',
    recoveryCodesLeaveStay: 'Quedarme y anotar mis códigos',
    recoveryCodesLeaveGo: 'Salir de todos modos',
    deadInvitationSignIn: 'Si ya la aceptó, su cuenta existe: inicie sesión.',
    deadInvitationSignedIn:
      'Ya ha iniciado sesión: si la aceptó con esta cuenta, sus eventos están ahí.',
  },

  mobileModeration: {
    title: 'Moderación en el teléfono',
    // Navigation pass, batch C: the way to the other console.
    openConsole: 'Versión completa, para ordenador',
    intro: 'Deslice la foto hacia la derecha para publicar y hacia la izquierda para rechazar.',
    releaseToPublish: 'Suelte para publicar',
    releaseToReject: 'Suelte para rechazar',
    nowDeciding: (photo: string) => `Foto por moderar. ${photo}`,
    /** Named more fully than `moderation.undo`; both are on screen at once here. */
    undoLast: 'Deshacer la última decisión',
    /** A refusal cannot be taken back, so the console says what it can do instead. */
    undoUnavailable: 'Solo se puede deshacer una publicación.',

    /* ---- Moderation traps pass (MOD-2). Keep additions inside this block. ---- */
    onScreenTitle: 'Últimas fotos en pantalla',
    onScreenHint: 'Toque «Quitar» bajo una foto para retirarla de la pantalla.',
    onScreenEmpty: 'No hay nada en pantalla por ahora.',
  },
  gallery: {
    title: 'Álbum compartido',
    opening: 'Abriendo el álbum…',
    unavailableTitle: 'Este enlace ya no está disponible',
    unavailableHint:
      'Puede que haya caducado o que se haya desactivado. Pida un enlace nuevo a la persona que se lo envió.',
    lockedTitle: 'Álbum protegido',
    lockedHint: 'Introduzca la contraseña que recibió junto con el enlace.',
    passwordLabel: 'Contraseña',
    unlock: 'Abrir el álbum',
    photoCount: (count: number) =>
      t.count(count, { one: `${t.number(count)} foto`, other: `${t.number(count)} fotos` }),
    availableUntil: (date: string) => `Disponible hasta el ${date}`,
    privacyNote: 'Las fotos se descargan en resolución completa, sin sus datos de ubicación.',
    downloadAll: 'Descargarlo todo (.zip)',
    downloadBusy: (seconds: number | null) =>
      seconds === null
        ? 'Ya hay demasiadas descargas de este álbum en curso. Vuelva a intentarlo en un momento.'
        : `Ya hay demasiadas descargas de este álbum en curso. ${t.count(seconds, {
            one: `Vuelva a intentarlo en ${t.number(seconds)} segundo.`,
            other: `Vuelva a intentarlo en ${t.number(seconds)} segundos.`,
          })}`,
    downloadNotReady: (seconds: number | null) =>
      seconds === null
        ? 'El servidor está muy ocupado en este momento. Vuelva a intentarlo en un momento.'
        : `El servidor está muy ocupado en este momento. ${t.count(seconds, {
            one: `Vuelva a intentarlo en ${t.number(seconds)} segundo.`,
            other: `Vuelva a intentarlo en ${t.number(seconds)} segundos.`,
          })}`,
    downloadFailed:
      'No se ha podido iniciar la descarga. Recargue la página y vuelva a intentarlo.',
    download: 'Descargar el original',
    downloadClip: 'Descargar el vídeo',
    openPhoto: (position: number) => `Ampliar la foto ${t.number(position)}`,
    photoAlt: (position: number) => `Foto ${t.number(position)} del álbum`,
    clipBadge: 'Vídeo',
    empty: 'Todavía no se ha publicado ninguna foto en este álbum.',
    loadMore: 'Mostrar más fotos',
    previousPhoto: 'Foto anterior',
    nextPhoto: 'Foto siguiente',
    viewerTitle: (position: number, total: number) =>
      `Foto ${t.number(position)} de ${t.number(total)}`,
  },
  about: {
    sourceCode: 'Código fuente (AGPL-3.0)',
    opensInNewTab: 'se abre en una pestaña nueva',
    aboutLink: 'Acerca de',
    /* Navigation pass, batch A: a way back from the page. */
    back: 'Volver',
    home: 'Inicio',

    title: 'Acerca de EventSlide',
    intro:
      'EventSlide es software libre: puede leer, modificar y redistribuir su código fuente según los términos de su licencia.',
    versionLabel: 'Versión',
    licenseLabel: 'Licencia',
    sourceLabel: 'Código fuente',
    sourceNote: 'Este enlace lleva al código fuente de la versión indicada arriba.',
    noticesLabel: 'Licencias de terceros',
    noticesLink: 'Avisos de las bibliotecas incluidas',
    noticesNote: 'Los textos de licencia de las bibliotecas libres que contiene esta aplicación.',

    supportLink: 'Apoyar el proyecto',
    supportTitle: 'El proyecto vive de donaciones',
    supportIntro: 'EventSlide es software libre, gratuito y sin publicidad.',
    supportNoCounterpart: 'Una donación no desbloquea nada: el mismo servicio para todos.',
    budgetLink: 'Ver el presupuesto público',
    supportDismiss: 'Ocultar este mensaje',

    termsLink: 'Condiciones de uso',
    privacyLink: 'Política de privacidad',
    legalNoticeLink: 'Aviso legal',
    helpLink: 'Ayuda',
    reportLink: 'Denunciar un contenido',
    operatorTitle: 'Quién gestiona esta instancia',
    operatorNameLabel: 'Operador',
    operatorContactLabel: 'Contacto',
    operatorHostedBy: 'Alojado por',
  },
  clientSpace: {
    bannerLabel: 'Límites de su cuenta',
    warningTitle: 'Se acerca a un límite de su cuenta',
    reachedTitle: 'Se ha alcanzado un límite de su cuenta',
    eventsMeter: (used: number, max: number) => `Eventos: ${used} de ${max}`,
    eventsPerPeriodMeter: (used: number, max: number) =>
      `Eventos creados en el periodo: ${used} de ${max}`,
    storageMeter: (used: string, max: string) => `Almacenamiento: ${used} de ${max}`,
    liveNotAllowed: 'La apertura de nuevos eventos está suspendida en su cuenta.',
    contactHint: 'Para levantar un límite, póngase en contacto con su operador.',
    contactAction: 'Contactar con el operador',
    suspendedTitle: 'Su cuenta está suspendida',
    suspendedBody:
      'Mientras dure la suspensión, no puede crear, abrir ni modificar un evento, las fotos ya no se pueden consultar y el público ya no ve sus pantallas. Si se anuncia un fin de servicio, la página de cada evento permite descargar su álbum.',
    spaceLink: 'Espacio de cliente',
    spaceTitle: 'Espacio de cliente',
    limitsTitle: 'Límites y uso',
    noLimits: 'Su operador no ha fijado ningún límite en su cuenta.',
    // Navigation pass, batch C: an account that belongs to no client.
    noClient: 'Su cuenta no pertenece a ningún cliente.',
    noClientHint:
      'Por lo tanto, aquí no hay límites ni uso que consultar. Sus eventos están en la página «Sus eventos».',
    roleOwner: 'Propietario',
    roleMember: 'Miembro',
    pendingTitle: 'Pendiente de su aprobación',
    pendingHint:
      'Su operador ha invitado a estas personas a su cuenta. Solo entran con la aprobación de un propietario.',
    pendingEmpty: 'Nada espera su aprobación.',
    pendingValidUntil: (date: string) => `Válida hasta el ${date}`,
    approve: 'Aprobar',
    approved: 'Invitación aprobada.',
    auditTitle: 'Registro de acciones',
    auditHint:
      'Todo lo que su operador, el sistema o su equipo ha hecho en su cuenta, de la más reciente a la más antigua.',
    auditEmpty: 'Todavía no se ha registrado ninguna acción.',
    auditMore: 'Ver acciones más antiguas',
    actorOperator: 'Operador',
    actorMember: 'Su equipo',
    actorSystem: 'Sistema',
    actorIntegration: 'Integración',
    actionCeilingsChanged: 'Sus límites se han modificado.',
    actionPeriodReset: 'Su periodo se ha renovado.',
    actionInvitationIssued: 'Se ha emitido una invitación.',
    actionInvitationIssuedPending: 'Se ha emitido una invitación; espera su aprobación.',
    actionInvitationApproved: 'Se ha aprobado una invitación.',
    actionResetRequested: 'Se ha solicitado restablecer la contraseña de un miembro.',
    actionResetApproved: 'Se ha aprobado un restablecimiento de contraseña.',
    actionResetMailed: 'Se ha enviado un enlace de restablecimiento al miembro.',
    actionResetShown: 'Se ha entregado un enlace de restablecimiento al operador.',
    actionTermsAccepted: 'Una persona aceptó las condiciones de uso.',
    actions: {
      'client.created': 'Se ha abierto su espacio.',
      'client.renamed': 'Se ha cambiado el nombre de su espacio.',
      'client.suspended': 'Se ha suspendido su espacio.',
      'client.resumed': 'Se ha levantado la suspensión de su espacio.',
      'client.offboarded': 'Se ha iniciado el fin del compromiso: los álbumes se purgarán.',
      'client.finalized': 'El espacio se ha eliminado al finalizar el compromiso.',
      'client.erased': 'El operador ha eliminado el espacio.',
      'account.disabled': 'Se ha desactivado la cuenta de un miembro.',
      'account.enabled': 'Se ha reactivado la cuenta de un miembro.',
      'account.deleted': 'Se ha eliminado la cuenta de un miembro.',
      'event.memberRoleChanged': 'Se ha cambiado el papel de un miembro de un evento.',
      'event.memberRemoved': 'Un miembro ha salido de un evento o ha sido retirado de él.',
      'event.revealed': 'Se han revelado las fotos de una velada.',
      'event.voiceOpened': 'Se ha abierto la escucha de los mensajes de voz de un evento.',
      'event.voicesKept': 'Se han conservado mensajes de voz pendientes.',
      'event.shareLinkRevoked': 'Se ha retirado el enlace al álbum de un evento.',
      'event.albumMailed': 'Se ha pedido enviar a los invitados el enlace del álbum.',
      'event.guestInviteSaved': 'Se ha guardado la invitación de un evento.',
      'event.guestInviteEnabled': 'Se ha activado el enlace de invitación de un evento.',
      'event.guestInviteDisabled': 'Se ha desactivado el enlace de invitación de un evento.',
      'event.guestInviteRotated': 'Se ha sustituido el enlace de invitación de un evento.',
      'event.guestMailsSwitched': 'Se ha cambiado el ajuste de los correos a los invitados.',
      'event.guestInviteCancelled': 'Se ha cancelado una fiesta.',
      'event.guestInviteRestored': 'Se ha restablecido una fiesta cancelada.',
      'event.menuSaved': 'Se ha guardado el menú de un evento.',
      'event.dateSaved': 'Se ha guardado la fecha de un evento.',
      'event.rsvpFormSaved': 'Se han guardado los ajustes de las respuestas de un evento.',
      'event.rsvpsClosed': 'Se han cerrado las respuestas a una invitación.',
      'event.rsvpsReopened': 'Se han reabierto las respuestas a una invitación.',
      'event.rsvpHostAdded': 'Se ha anotado una respuesta a mano.',
      'event.rsvpHostEdited': 'Se ha modificado una respuesta a mano.',
      'event.rsvpHostDeleted': 'Se ha eliminado una respuesta.',
      'event.rsvpsExported': 'Se ha descargado la lista de respuestas.',
      'event.householdsImported': 'Se ha importado una lista de hogares.',
      'event.householdDeleted': 'Se ha eliminado un hogar.',
      'event.householdTokenRotated': 'Se ha sustituido el enlace de un hogar.',
    },
    actionOther: 'Se ha registrado una acción.',
    liveWindowEnd: (date: string) => `El evento termina el ${date}.`,
  },

  /* ---- Spec 32, A8: the operator’s page of announcements to the hosts (`/admin/site/announcements`). ---- */
  siteAnnouncements: {
    nav: 'Anuncios',
    title: 'Anuncios a los anfitriones',
    hint: 'Un cambio de condiciones, de subencargado, el fin del servicio: escríbalo aquí y llegará a cada propietario de un espacio, una vez por dirección. Escriba en el idioma que prefiera: nada se traduce.',
    subject: 'Asunto',
    subjectHint: 'Una línea, 150 caracteres como máximo.',
    text: 'Mensaje',
    textHint: '5000 caracteres como máximo. Se conservan los saltos de línea.',
    link: 'Enlace (opcional)',
    linkHint: 'Una dirección https://, el único enlace del mensaje.',
    preview: 'Vista previa',
    previewEmpty: 'Escriba un asunto y un mensaje para ver el correo.',
    audience: (n: number) =>
      t.count(n, {
        one: `Este anuncio llegará a ${t.number(n)} cuenta (propietarios activos de al menos un espacio).`,
        other: `Este anuncio llegará a ${t.number(n)} cuentas (propietarios activos de al menos un espacio).`,
      }),
    send: 'Enviar el anuncio',
    confirmTitle: '¿Enviar este anuncio?',
    confirmBody: (n: number) =>
      t.count(n, {
        one: `Llega a ${t.number(n)} cuenta, por tandas y dentro del límite de correos del día, y no se puede retirar.`,
        other: `Llega a ${t.number(n)} cuentas, por tandas y dentro del límite de correos del día, y no se puede retirar.`,
      }),
    sent: (n: number) =>
      t.count(n, {
        one: `Anuncio guardado: llegará a ${t.number(n)} cuenta.`,
        other: `Anuncio guardado: llegará a ${t.number(n)} cuentas.`,
      }),
    past: 'Anuncios enviados',
    pastCaption: 'Anuncios a los anfitriones y su avance',
    refresh: 'Actualizar',
    loading: 'Cargando los anuncios',
    none: 'Aún no hay ningún anuncio.',
    colSubject: 'Asunto',
    colWritten: 'Escrito el',
    colProgress: 'Avance',
    going: (sent: number, owed: number) =>
      t.count(owed, {
        one: `En curso: ${t.number(sent)} de ${t.number(owed)} enviado`,
        other: `En curso: ${t.number(sent)} de ${t.number(owed)} enviados`,
      }),
    done: (n: number, date: string) =>
      t.count(n, {
        one: `Terminado el ${date}: ${t.number(n)} enviado`,
        other: `Terminado el ${date}: ${t.number(n)} enviados`,
      }),
  },

  /**
   * The "Create your wall" line at the foot of the shared album, the invitation and the feed of the evening's photos:
   * a guest who liked the evening may open a wall of their own. Never on the wall, the upload page or the join screen.
   */
  signupInvite: {
    /** The shared album and the feed: a wall like this one exists. */
    line: '¿Un muro de fotos como este para su fiesta?',
    /** The invitation: no wall exists yet. */
    lineInvitation: '¿Una fiesta en perspectiva? Cree su propio muro de fotos.',
    action: 'Crear el mío',
  },

  siteSignups: {
    nav: 'Inscripciones',
    navPending: (count: number) => `Inscripciones (${count})`,
    title: 'Inscripciones',
    hintOpen:
      'Las cuentas se abren solas en cuanto la persona confirma su dirección. Estas son las de los últimos 30 días.',
    hintReview:
      'Cada persona ha confirmado su dirección. Nada se abre antes de que usted lo valide, y una solicitud sin respuesta desaparece a los 30 días.',
    tabsLabel: 'Solicitudes de inscripción',
    tabOpened: 'Cuentas abiertas',
    tabPending: 'Por validar',
    tabProcessed: 'Tramitadas',
    openedHeading: 'Cuentas abiertas en los últimos 30 días',
    heldHeading: 'Solicitudes retenidas',
    heldHint:
      'No había espacio en disco para abrir estas cuentas automáticamente: le toca validarlas o rechazarlas.',
    processedHint: 'Solicitudes rechazadas, conservadas 30 días.',
    emptyOpened: 'Ninguna cuenta abierta en los últimos 30 días.',
    emptyPending: 'Ninguna solicitud por validar.',
    emptyProcessed: 'Ninguna solicitud rechazada.',
    /** The operator's card: where the requests come from (anonymous counters). */
    originsTitle: 'De dónde vienen las solicitudes',
    originsHint:
      'Contadores anónimos, sin dirección ni evento, conservados más allá de los 60 días de las solicitudes.',
    originColumn: 'Origen',
    requestsColumn: 'Solicitudes',
    openedAccountsColumn: 'Cuentas abiertas',
    last30Column: 'Últimos 30 días',
    allTimeColumn: 'Desde el inicio',
    originGallery: 'Álbum compartido',
    originInvitation: 'Invitación',
    originFeed: 'Fotos de la velada',
    originDirect: 'Acceso directo',
    originsError: 'No se pudieron leer los contadores.',
    originsRetry: 'Reintentar',
    /** The operator's list: the pages of the showcase site the requests start from. */
    pagesTitle: 'Páginas del sitio de las que vienen las solicitudes',
    pagesHint:
      'Las veinte páginas más activas del sitio, ordenadas por solicitudes de los últimos 30 días. Contadores anónimos, sin dirección ni evento.',
    pageColumn: 'Página del sitio',
    pagesEmpty: 'Aún no ha llegado ninguna solicitud desde una página del sitio.',
    pagesError: 'No se pudieron leer las páginas.',
    pagesRetry: 'Reintentar',
    tableLabel: 'Solicitudes de inscripción',
    emailColumn: 'Dirección',
    spaceColumn: 'Espacio',
    occasionColumn: 'Ocasión',
    eventDateColumn: 'Fecha del evento',
    languageColumn: 'Idioma',
    confirmedColumn: 'Confirmada el',
    openedColumn: 'Abierta el',
    decidedColumn: 'Rechazada el',
    actionsColumn: 'Acciones',
    none: '—',
    existingAccount: 'Cuenta existente',
    clientLink: 'Ficha del cliente',
    approve: 'Validar',
    refuse: 'Rechazar',
    approveTitle: (name: string) => `Validar la inscripción de «${name}»`,
    approveIntro:
      'El cliente se abre con los límites siguientes, rellenados con los de la instancia, y la invitación se envía a la dirección de la persona.',
    existingAccountNotice: 'Cuenta existente: la persona tendrá que iniciar sesión para aceptar',
    approveConfirm: 'Validar y enviar la invitación',
    approvedDone: (name: string) => `Cuenta «${name}» abierta, invitación enviada.`,
    refuseTitle: (name: string) => `Rechazar la inscripción de «${name}»`,
    refuseBody: 'La solicitud se rechaza. No se conserva ningún motivo.',
    notify: 'Avisar a la persona',
    notifyHint: 'Un correo neutro, sin motivo.',
    refuseConfirm: 'Rechazar la solicitud',
    refusedDone: 'Solicitud rechazada.',
    actions: {
      'signup.approved': 'Inscripción validada, cuenta abierta.',
      'signup.opened': 'Inscripción abierta automáticamente.',
      'signup.refused': 'Inscripción rechazada.',
      'signup.expired': 'Solicitud de inscripción caducada sin decisión.',
      'signup.dailyCeilingReached': 'Límite diario de inscripciones alcanzado.',
    },
  },

  siteStats: {
    nav: 'Estadísticas',
    title: 'Estadísticas',
    subnavLabel: 'Partes de la página',
    firstMeasures: 'Primeras mediciones, la curva se dibujará en unos minutos.',
    chartSummary: (label: string, min: string, max: string, last: string) =>
      `${label}: mínimo ${min}, máximo ${max}, último valor ${last}`,
    sections: {
      server: 'Servidor',
      activity: 'Actividad',
      languages: 'Idiomas',
      evenings: 'Eventos',
      albums: 'Álbumes',
      accounts: 'Clientes y cuentas',
      journey: 'Recorrido',
    },
    server: {
      title: 'El servidor',
      intro:
        'Lo que la caja ve de sí misma, en directo. Sin rutas ni direcciones: solo tamaños y duraciones.',
      health: { ok: 'Todo va bien', watch: 'A vigilar', alert: 'Alerta' },
      refreshed: (seconds: number) => `Servidor leído hace ${seconds}\u00a0s · cada 10\u00a0s`,
      pause: 'Pausa',
      resume: 'Reanudar',
      paused: 'En pausa: las cifras ya no se actualizan.',
      refreshFailed: 'La actualización ha fallado: las cifras mostradas no están al día.',
      version: 'Versión',
      node: 'Node',
      started: 'App iniciada',
      startedAgo: (since: string) => `hace ${since}`,
      machineUp: 'Máquina encendida',
      machineUpSince: (since: string) => `desde hace ${since}`,
      cores: 'Núcleos',
      daysHours: (days: number, hours: number) => `${days}\u00a0d ${hours}\u00a0h`,
      hoursMinutes: (hours: number, minutes: number) => `${hours}\u00a0h ${minutes}\u00a0min`,
      minutes: (minutes: number) => `${minutes}\u00a0min`,
      unreadable: 'Ilegible',
      disk: {
        title: 'Disco de las fotos',
        free: 'libres',
        used: (used: string, total: string) => `${used} usados de ${total}`,
        growth: (perDay: string) => `+${perDay}/día`,
        full: (days: number) => `lleno en unos ${days}\u00a0días`,
        noTrend: 'La tendencia aparece tras 7 días de lecturas.',
        trendLabel: 'Espacio usado en 30 días',
      },
      memory: {
        title: 'Memoria de la app',
        container: 'contenedor',
        process: 'proceso',
        of: (limit: string) => `de ${limit}`,
        noLimit: 'sin tope',
        detail: (heap: string) => `heap JS ${heap}`,
        curveLabel: 'Memoria de la app, últimas 24 horas',
      },
      cpu: {
        title: 'Procesador',
        unit: (cores: number) => `carga en ${cores}\u00a0núcleos`,
        averages: (five: string, fifteen: string) => `5\u00a0min ${five} · 15\u00a0min ${fifteen}`,
        curveLabel: 'Carga del procesador, últimas 24 horas',
      },
      machine: {
        title: 'Memoria de la máquina',
        free: (total: string) => `libres de ${total}`,
        hint: 'la app, el servidor web, el sistema y la caché de disco',
      },
      loop: {
        title: 'Reactividad',
        hint: (max: string) => `retraso del bucle de Node (p99) · pico 24\u00a0h ${max}`,
        curveLabel: 'Retraso del bucle de Node, últimas 24 horas',
      },
      database: {
        title: 'Base SQLite',
        hint: (wal: string) => `diario WAL ${wal}`,
        sameDisk: 'mismo disco que las fotos',
        otherDisk: 'disco aparte',
      },
      temp: {
        title: 'Archivos temporales',
        hint: (total: string) => `de ${total} (contados en la memoria del contenedor)`,
        shared: 'Mismo disco',
        sharedHint: 'que las fotos, sin cifra propia',
      },
      errors: {
        title: 'Errores del servidor',
        hint: (last: string | null) =>
          last === null
            ? 'respuestas 5xx en 24 h · ninguna'
            : `respuestas 5xx en 24\u00a0h · última ${last}`,
      },
      response: {
        title: 'Tiempo de respuesta',
        hint: (p95: string) => `mediana · p95 ${p95} (sin envíos)`,
      },
      reserve: {
        title: 'Reserva de altas',
        allows: (required: string, free: string) => `${required} requeridos, ${free} libres`,
        blocks: (required: string, free: string) =>
          `${required} requeridos, ${free} libres: las altas están retenidas`,
      },
      nowTitle: 'Ahora mismo',
      uploads: {
        title: 'Envíos en curso',
        places: (max: number) => `/ ${max} plazas`,
        hint: (clips: number, clipPlaces: number) => `clips: ${clips} / ${clipPlaces}`,
      },
      processing: {
        title: 'Fotos en proceso',
        hint: (waiting: number) => `redimensionado y miniaturas · en espera: ${waiting}`,
      },
      clips: {
        title: 'Clips en conversión',
        idle: 'cola vacía',
        hint: (queued: number, average: string | null, failed: number) =>
          `en espera: ${queued}${average === null ? '' : ` · ${average} de media`} · fallos 24\u00a0h: ${failed}`,
      },
      walls: {
        title: 'Muros abiertos',
        hint: 'pantallas conectadas en directo',
        byEvent: 'Muros abiertos por evento',
        screensColumn: 'Pantallas',
        noClient: 'Sin cliente',
      },
      phones: { title: 'Teléfonos conectados', hint: 'páginas de invitados abiertas' },
      live: { title: 'Eventos en directo', hint: 'abiertos a los envíos' },
      servicesTitle: 'Servicios',
      mails: {
        title: 'Correos hoy',
        cap: (cap: number) => `/ ${cap}`,
        hint: 'tope diario de la instancia',
      },
      push: { title: 'Notificaciones push', hint: 'teléfonos suscritos' },
      telegram: {
        title: 'Telegram',
        hint: (late: number) => `grupos vinculados · envíos retrasados: ${late}`,
      },
      backups: {
        title: 'Copias de seguridad',
        value: 'vigiladas por el anfitrión',
        hint: 'no se leen desde la app: la alerta de Telegram del anfitrión se ocupa de ellas',
      },
      memoryChart: {
        title: 'Memoria de la app, 24 h',
        hint: 'Una lectura cada cuarto de hora, el tope del contenedor arriba.',
      },
      loadChart: {
        title: 'Carga del procesador, 24 h',
        hint: 'Carga en 1 minuto; 4 = cuatro núcleos llenos.',
      },
      resetNote:
        'Las curvas guardan 24 h en memoria, una lectura por minuto: vuelven a cero cuando la app se reinicia.',
    },
    instance: {
      periodNamed: (label: string) => `Periodo: ${label}.`,
      barTip: (label: string, value: string, share: string | null) =>
        `${label}: ${value}${share === null ? '' : ` (${share})`}`,
      periodLegend: 'Periodo',
      period: { '7d': '7 días', '30d': '30 días', '90d': '90 días', all: 'Desde el principio' },
      scope:
        'Cifras de toda la instancia: sus propios eventos y las fotos de prueba quedan excluidos.',
      range: (from: string, to: string) => `Del ${from} al ${to}.`,
      rangeAll: (to: string) => `Desde el principio, hasta el ${to}.`,
      loadFailed: 'No se pudieron cargar las estadísticas.',
      notCounted: 'Aún sin contar',
      noData: 'Nada que mostrar en este periodo.',
      changeUp: (percent: string) => `+${percent} respecto al periodo anterior`,
      changeDown: (percent: string) => `-${percent} respecto al periodo anterior`,
      changeSame: 'estable respecto al periodo anterior',
      changeNew: 'nada en el periodo anterior',
      activity: {
        title: 'Actividad',
        intro: 'Lo que ha recibido la instancia.',
        photos: 'Fotos recibidas',
        clips: 'Clips',
        clipsHint: (hours: number, minutes: number) => `${hours} h ${minutes} min de vídeo`,
        guests: 'Invitados que vinieron',
        guestsHint: (channel: string) => `${channel} por Telegram`,
        senders: 'Invitados que envían',
        sendersHint: (arrived: number, perSender: string | null) =>
          `${t.count(arrived, { one: `${t.number(arrived)} invitado llegado`, other: `${t.number(arrived)} invitados llegados` })} en el periodo${perSender === null ? '' : ` · ${perSender} fotos cada uno`}`,
        reactions: 'Reacciones',
        reactionsHint: (perPhoto: string) => `${perPhoto} por foto`,
        events: 'Veladas celebradas',
        eventsHint: (minPhotos: number, median: string | null) =>
          median === null
            ? `al menos ${minPhotos} fotos de invitados`
            : `al menos ${minPhotos} fotos · mediana ${median}`,
        data: 'Datos recibidos',
        dataHint: (photo: string | null, clip: string | null) =>
          [photo === null ? null : `${photo} por foto`, clip === null ? null : `${clip} por clip`]
            .filter((part) => part !== null)
            .join(' · '),
        highlighted: 'Fotos destacadas',
        highlightedHint: 'por los anfitriones, en el muro',
      },
      daily: {
        title: 'Lo que llega, día a día',
        intro:
          'Fotos y clips recibidos cada día. Pase el cursor por una barra para ver el detalle.',
        photos: 'Fotos',
        clips: 'Clips',
        label: (days: number, photos: string, clips: string, busiest: string | null) =>
          `Fotos y clips recibidos por día, en ${days} días: ${photos} fotos y ${clips} clips${busiest === null ? '' : `. Día más cargado: ${busiest}`}.`,
      },
      heat: {
        title: 'Cuándo llegan las fotos',
        intro: 'Media por hora y por día de la semana, en la zona horaria de la instancia.',
        label: 'Fotos y clips recibidos, según el día de la semana y la hora',
        summary: (weekday: string, hour: number, average: string, perWeek: string) =>
          `Pico: ${weekday}, ${hour} h, ${average} por hora de media; ${perWeek} por semana de media.`,
        summaryNone: 'Ningún envío en el periodo.',
        less: 'menos',
        more: 'más',
        tip: (weekday: string, hour: number, average: string) =>
          `${weekday}, ${hour} h: ${average} por hora de media`,
      },
      load: {
        title: 'Carga de los envíos',
        intro: 'Para saber si aguantan los límites de envío.',
        peak: 'Pico de envíos',
        peakUnit: '/min',
        peakNone: 'ningún envío',
        busy: 'Rechazos «ocupado»',
        busyHint: 'la instancia estaba al máximo de envíos',
        tooLarge: 'Envíos demasiado grandes',
        tooLargeHint: 'rechazados por encima del tamaño permitido',
        quota: 'Cuotas alcanzadas',
        quotaHint: 'archivos rechazados por falta de espacio',
      },
      origin: {
        title: 'De dónde vienen las fotos',
        intro: 'El canal por el que llegó cada envío.',
        app: 'App (navegador)',
        channel: 'Telegram',
        host: 'Anfitrión, desde su espacio',
      },
      fate: {
        title: 'En qué quedan las fotos',
        published: 'Publicadas',
        pending: 'En espera',
        rejected: 'Rechazadas por el anfitrión',
        hidden: 'Ocultadas por el anfitrión',
        takenDown: 'Retiradas por el operador',
        moderation: (manual: string, auto: string) =>
          `Moderación de las veladas creadas en el periodo: ${manual} validan cada foto, ${auto} publican de inmediato.`,
      },
      sizes: {
        title: 'Tamaño de las veladas',
        intro: 'Veladas que recibieron fotos de invitados, según el número de fotos recibidas.',
        byGuests: 'Y según el número de invitados',
        range: (from: string, to: string) => `${from} a ${to}`,
        atLeast: (from: string) => `${from} o más`,
        small: (share: string) => `${share} de las veladas se quedan por debajo de 10 GB.`,
      },
      languages: {
        title: 'Los idiomas',
        intro:
          'Tres formas de contar: quién organiza, lo que se envía a los invitados, lo que leen los invitados.',
        hosts: {
          title: 'Anfitriones',
          hint: 'Idioma de los correos, por cliente creado en el periodo.',
        },
        invitations: {
          title: 'Invitaciones',
          hint: 'Idioma de la invitación, por evento que tiene una.',
        },
        guests: {
          title: 'Invitados',
          hint: 'Idioma de la página al llegar, por invitado que vino.',
          notCounted:
            'Rayado: aún sin contar. El contador empieza con esta versión; las primeras cifras llegarán con las próximas veladas.',
        },
        callout: (guestShare: string, language: string, hosts: number, total: number) =>
          `Para leer juntos: el ${guestShare} de los invitados lee ${language}, mientras que ${hosts} de ${total} clientes lo escriben.`,
      },
      evenings: {
        title: 'Lo que hacen los invitados',
        intro: 'En el periodo, todas las veladas juntas.',
        reactions: 'Reacciones',
        missions: 'Misiones',
        withMissions: 'Veladas con misiones',
        withoutMissions: 'Veladas sin misiones',
        missionsHint: (photos: number) =>
          t.count(photos, {
            one: `${t.number(photos)} foto de misión.`,
            other: `${t.number(photos)} fotos de misión.`,
          }),
        guestbook: 'Libro de oro',
        words: 'Mensajes escritos',
        voices: 'Mensajes de voz',
        guestbookHint: (events: number) =>
          t.count(events, {
            one: `${t.number(events)} velada recibió al menos un mensaje.`,
            other: `${t.number(events)} veladas recibieron al menos un mensaje.`,
          }),
        invitations: 'Invitaciones abiertas',
        invitationsHint: 'eventos creados con página de invitación',
        replies: 'Respuestas',
        repliesHint: (yes: string, no: string, households: number) =>
          `${yes} sí · ${no} no · ${t.count(households, { one: `${t.number(households)} hogar`, other: `${t.number(households)} hogares` })}`,
        announcements: 'Anuncios en el muro',
        announcementsHint: 'enviados por los anfitriones',
        remote: 'Mando a distancia',
        remoteHint: 'veladas dirigidas desde un teléfono',
      },
      albums: {
        title: 'Después de la velada',
        intro: 'En qué quedan los álbumes.',
        shared: 'Álbumes compartidos',
        sharedHint: (opens: string) =>
          `enlace de uso compartido activo al final del periodo · ${opens} aperturas`,
        archives: 'Archivos descargados',
        archivesHint: 'descargas en el periodo',
        books: 'Libros de fotos',
        booksHint: (ready: string) => `solicitados · ${ready} listos`,
        reels: 'Películas de recuerdo',
        reelsHint: 'generadas',
        purgeHeld: 'Purgas retenidas',
        purgeHeldHint: 'eventos conservados por el operador, ahora mismo',
      },
      accounts: {
        title: 'Clientes y cuentas',
        intro: 'Quién usa la instancia.',
        clients: 'Clientes',
        clientsHint: (created: string, suspended: string) =>
          `${created} creados en el periodo · ${suspended} suspendidos`,
        accounts: 'Cuentas',
        accountsHint: (seen: string) => `${seen} conectadas en el periodo`,
        events: 'Eventos',
        eventsHint: (created: string, live: string) =>
          `${created} creados en el periodo · ${live} en directo`,
        rating: 'Valoraciones de los anfitriones',
        ratingOutOf: '/ 5',
        ratingNone: 'sin valoraciones',
        ratingHint: (count: number, fresh: string) =>
          `${t.count(count, { one: `${t.number(count)} valoración`, other: `${t.number(count)} valoraciones` })} · ${fresh} por leer`,
        secondFactor: 'Verificación en 2 pasos',
        secondFactorHint: 'cuentas que la activaron',
        storage: 'Almacenamiento asignado',
        storageHint: (used: string) => `prometido a los clientes · ${used} usados`,
        signups: 'Solicitudes de registro',
        signupStatus: {
          approved: 'Aprobadas',
          pending: 'En espera',
          refused: 'Rechazadas',
          expired: 'Caducadas',
          unconfirmed: 'Nunca confirmadas',
          approving: 'En aprobación',
        },
        signupLanguages: 'Por idioma de la solicitud',
      },
    },
  },
  site: {
    /** The operator's activation card: where the signups stop (counts only, GET /api/site/activation). */
    activation: {
      title: 'Activación',
      intro:
        'Dónde se detienen quienes se registran. Cifras calculadas desde la base de datos, sin herramienta de análisis ni cookies.',
      periodLegend: 'Periodo',
      period7d: 'Últimos 7 días',
      period30d: 'Últimos 30 días',
      period90d: 'Últimos 90 días',
      periodAll: 'Desde siempre',
      accountsHeading: 'Cuentas creadas en el periodo',
      eventsHeading: 'Eventos creados en el periodo',
      stepColumn: 'Etapa',
      countColumn: 'Número',
      shareColumn: 'Parte de la primera línea',
      accountsCreated: 'Cuentas de cliente creadas',
      accountsWithEvent: 'Han creado un evento',
      eventsCreated: 'Eventos creados',
      eventsWithGuestPhoto: 'Han recibido una primera foto de un invitado',
      eventsFinished: (n: number) => `Han llegado a ${n} fotos de invitados`,
      eventsShared: 'De ellos, álbum compartido o exportado',
      note: 'Su propia cuenta, sus eventos, las fotos de ensayo y las fotos retiradas no cuentan. Las dos tablas cuentan cosas distintas: no compare sus líneas entre sí.',
    },
    /** The operator's diagnostic: which optional capability works (states only, GET /api/site/diagnostic). */
    diagnostic: {
      title: 'Diagnóstico',
      intro:
        'Lo que funciona en esta instalación y lo que falta. No se envía nada al exterior y no se muestra ningún valor secreto.',
      stateOk: 'Correcto',
      stateMissing: 'Falta',
      stateOff: 'Desactivado',
      checks: {
        ffmpeg: {
          label: 'ffmpeg',
          problem:
            'Sin ffmpeg no hay vídeos, ni mensajes de voz, ni película de los mejores momentos. Instale ffmpeg o defina FFMPEG_PATH (INSTALL.md).',
        },
        voice: {
          label: 'Mensajes de voz',
          problem:
            'Los invitados no ven el botón del micrófono: hace falta ffmpeg (OPERATING.md, «Voice messages»).',
        },
        https: {
          label: 'HTTPS',
          problem:
            'Esta petición no llegó por https tal como la ve la aplicación: la sesión y el micrófono pueden fallar. Sirva el sitio por https y defina TRUST_PROXY_HOPS (INSTALL.md).',
        },
        publicUrl: {
          label: 'Dirección pública',
          problem:
            'PUBLIC_URL no es una dirección https, así que los enlaces y los códigos QR de invitación serán incorrectos. Defina PUBLIC_URL (INSTALL.md).',
        },
        microphone: {
          label: 'Micrófono en las páginas de invitados',
          problem:
            'El navegador rechazará el micrófono: la aplicación no concede microphone=(self) en Permissions-Policy en las páginas de invitados (OPERATING.md, «Diagnostic»).',
        },
        push: {
          label: 'Notificaciones push',
          problem:
            'Ninguna notificación en el navegador de los anfitriones. Genere las claves con npm run push:keys y defina las tres variables VAPID_* (OPERATING.md).',
        },
        mail: {
          label: 'Correo electrónico',
          problem:
            'Ninguna invitación, restablecimiento ni recordatorio por correo: el enlace hay que copiarlo a mano. Defina SMTP_URL y MAIL_FROM (OPERATING.md).',
        },
        telegram: {
          label: 'Bot de Telegram',
          problem:
            'No hay canal de Telegram para los invitados. Defina TELEGRAM_BOT_TOKEN (TELEGRAM.md).',
        },
      },
    },
    menuLink: 'Consola del operador',
    consoleTitle: 'Consola del operador',
    consoleIntro:
      'Aquí ve formas y tamaños, nunca lo que sus clientes han creado: ninguna foto, ningún nombre de evento.',
    navLabel: 'Secciones de la consola',
    navClients: 'Clientes',
    navAccounts: 'Cuentas',
    navAudit: 'Registro',
    factorTitle: 'Verificación en dos pasos obligatoria',
    factorEnrol:
      'Esta instancia se la exige al operador y su cuenta aún no la ha activado. Actívela y vuelva aquí.',
    factorEnrolLink: 'Activar la verificación en dos pasos',
    factorSignIn:
      'Esta sesión no ha pasado la verificación en dos pasos. Vuelva a iniciar sesión e introduzca el código de su aplicación.',
    factorSignOut: 'Iniciar sesión de nuevo',
    stepUpTitle: 'Confirme su identidad',
    stepUpIntro:
      'Esta acción cambia una instancia compartida. Introduzca su contraseña, y el código de su aplicación si tiene una: la confirmación vale cinco minutos.',
    more: 'Ver más',

    clientsTitle: 'Clientes',
    clientsHint:
      'Un cliente es una cuenta, sus eventos y sus límites. Usted lee sus tamaños, nunca sus contenidos.',
    newClient: 'Nuevo cliente',
    clientsEmpty: 'Todavía no hay ningún cliente.',
    clientsEmptyHint:
      'Abra un cliente: su propietario recibe una invitación y elige él mismo su contraseña.',
    clientsTableLabel: 'Los clientes de la instancia',
    clientColumn: 'Cliente',
    occasionColumn: 'Ocasión',
    statusColumn: 'Estado',
    eventsColumn: 'Eventos',
    membersColumn: 'Miembros',
    storageColumn: 'Almacenamiento',
    lastPhotoColumn: 'Última foto',
    noPhotoYet: 'Ninguna',
    createdColumn: 'Abierto el',
    statusActive: 'Activo',
    statusSuspended: 'Suspendido',
    statusOffboarding: 'En proceso de cierre',
    eventsCell: (total: number, live: number) => `${t.number(total)} (${t.number(live)} en curso)`,
    storageOf: (used: string, max: string) => `${used} de ${max}`,
    noCeiling: 'Sin límite',

    newClientTitle: 'Abrir un cliente',
    newClientIntro:
      'El cliente se abre sin miembros ni eventos, y su propietario recibe una invitación por correo, o mediante un enlace que usted le transmite si la instancia no puede enviar correo. Usted nunca elige su contraseña.',
    clientName: 'Nombre del cliente',
    ownerEmail: 'Correo electrónico del propietario',
    inviteLanguage: 'Idioma de la invitación',
    defaultsHint:
      'Los límites son los que esta instancia da por defecto a un cliente nuevo. Vacíe un campo para no fijar ningún límite.',
    createClient: 'Abrir el cliente',
    clientCreated: 'Cliente abierto.',

    invitationMailed: (email: string) => `Se ha enviado una invitación a ${email}.`,
    invitationPending:
      'La invitación está escrita, pero solo se abre con la aprobación de un propietario del cliente.',
    invitationLinkTitle: 'No ha salido ningún correo',
    invitationLinkBody:
      'Esta instancia no puede enviar correo, o el servidor de correo ha rechazado este mensaje. Este enlace es la única copia: transmítaselo al destinatario y cierre después este recuadro.',
    invitationLinkLabel: 'Enlace de invitación',
    copyLink: 'Copiar el enlace',
    linkCopied: 'Enlace copiado.',
    linkCopyFailed: 'No se puede copiar aquí: seleccione el enlace y cópielo usted mismo.',
    invitationValidUntil: (date: string) => `Válida hasta el ${date}.`,

    ceilingsLegend: 'Límites',
    maxEvents: 'Eventos, como máximo',
    maxEventsPerPeriod: 'Eventos creados por periodo, como máximo',
    maxTotalGigabytes: 'Almacenamiento total, en GB',
    maxEventQuotaGigabytes: 'Cuota de un evento, en GB',
    maxRetentionDays: 'Conservación tras el final del evento, en días, como máximo',
    maxLiveDays: 'Duración de un evento en curso, en días, como máximo',
    clipsAllowed: 'Vídeos permitidos',
    booksAllowed: 'Libros de fotos (PDF) permitidos',
    channelsAllowed: 'Grupos de mensajería (Telegram) permitidos',
    liveAllowed: 'Apertura de eventos permitida',
    renewPeriod: 'Renovar el periodo ahora',
    renewPeriodHint: 'Pone a cero el contador de eventos creados en el periodo.',
    emptyMeansNone: 'Vacío: sin límite.',
    notANumber: 'Introduzca un número positivo.',

    allClients: 'Todos los clientes',
    memberCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} miembro`,
        other: `${t.number(count)} miembros`,
      }),
    periodEvents: (count: number) => `Creados en el periodo: ${t.number(count)}`,
    suspendedSince: (date: string) => `Suspendido desde el ${date}.`,
    purgeOn: (date: string) => `Los álbumes se eliminarán como muy tarde el ${date}.`,
    suspend: 'Suspender',
    suspendTitle: '¿Suspender este cliente?',
    suspendBody:
      'Los invitados ya no pueden unirse a sus eventos ni enviar fotos, el público deja de ver sus pantallas y sus álbumes, y sus miembros ya no pueden modificar nada. No se elimina nada y no se desactiva ninguna cuenta.',
    suspended: 'Cliente suspendido.',
    resume: 'Levantar la suspensión',
    resumeTitle: '¿Levantar la suspensión?',
    resumeBody:
      'Las pantallas y los álbumes del cliente vuelven a ser visibles de inmediato, y sus invitados pueden volver a unirse y enviar fotos.',
    resumed: 'Suspensión levantada.',
    rename: 'Cambiar el nombre',
    renameTitle: 'Nombre del cliente',
    renamed: 'Cliente renombrado.',
    ceilingsTitle: 'Límites',
    ceilingsReason: 'Motivo del cambio',
    ceilingsReasonHint:
      'Una frase en una línea, 200 caracteres como máximo, sin dirección de correo. Se anota en el registro del operador y el cliente no la lee. Solo motivos no financieros: tamaño de un evento, capacidad, abuso.',
    ceilingsSave: 'Guardar los límites',
    ceilingsSaved: 'Límites guardados.',
    ceilingsUnchanged: 'Ningún límite ha cambiado.',
    inviteTitle: 'Invitar a este cliente',
    inviteIntro:
      'Una persona entra en la cuenta del cliente, nunca en un evento. Si el cliente ya tiene eventos o miembros, un propietario debe aprobar la invitación.',
    inviteEmail: 'Correo electrónico',
    inviteRole: 'Función',
    inviteSend: 'Invitar',
    roleOwner: 'Propietario',
    roleMember: 'Miembro',
    eventsTitle: 'Eventos',
    eventsHint: 'Solo formas y tamaños: ni nombre, ni dirección, ni foto.',
    eventsEmpty: 'Este cliente no tiene ningún evento.',
    eventsTableLabel: 'Los eventos del cliente',
    eventColumn: 'Evento',
    eventStatusColumn: 'Estado',
    photosColumn: 'Fotos',
    usedColumn: 'Espacio usado',
    startsColumn: 'Inicio previsto',
    eventLabel: (short: string) => `Evento ${short}`,
    /** The client page's figures (spec 44, track C): the card of totals and the events table's added columns. */
    clientStats: {
      title: 'Las cifras de este cliente',
      intro: 'Todos sus eventos, desde la apertura. Recuentos, nunca contenido.',
      photos: 'Fotos recibidas',
      photosOfHost: (n: number) => `${t.number(n)} del anfitrión`,
      clips: 'Clips',
      clipMinutes: (n: number) => `${t.number(n)} min de vídeo`,
      clipSeconds: (n: number) => `${t.number(n)} s de vídeo`,
      guests: 'Invitados que han venido',
      guestsOfTelegram: (n: number) => `${t.number(n)} por Telegram`,
      senders: 'Invitados que envían',
      sendsEach: (a: string) => `${a} envíos cada uno`,
      reactions: 'Reacciones',
      reactionsPerPhoto: (a: string) => `${a} por foto`,
      languages: 'Idiomas de los invitados',
      notCounted: 'aún sin contar',
      none: '–',
      clipsColumn: 'Clips',
      guestsColumn: 'Invitados',
      sendersColumn: 'Remitentes',
      reactionsColumn: 'Reacciones',
      peakColumn: 'Pico',
      peakValue: (n: number) => `${t.number(n)}/min`,
      invitationColumn: 'Invitación',
      invitationNone: 'ninguna',
      rhythmColumn: 'Ritmo',
      rhythmPeak: (count: number) =>
        t.count(count, {
          one: `Pico de ${t.number(count)} foto en un cuarto de hora`,
          other: `Pico de ${t.number(count)} fotos en un cuarto de hora`,
        }),
    },
    eventStatuses: {
      draft: 'Borrador',
      live: 'En curso',
      closed: 'Finalizado',
      archived: 'Archivado',
    },
    photoCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto`,
        other: `${t.number(count)} fotos`,
      }),
    auditLink: 'Ver el registro de este cliente',

    accountsTitle: 'Cuentas',
    accountsHint:
      'Las direcciones de las personas que tienen una cuenta en esta instancia, y nada más: ni nombre visible, ni contraseña.',
    accountsEmpty: 'Todavía no hay ninguna cuenta.',
    accountsTableLabel: 'Las cuentas de la instancia',
    addressColumn: 'Dirección',
    roleColumn: 'Función en la instancia',
    accountStateColumn: 'Estado',
    lastLoginColumn: 'Último acceso',
    termsColumn: 'Condiciones aceptadas',
    termsNone: 'Sin registro',
    termsAccepted: (version: string, at: string) => `Versión ${version}, el ${at}`,
    ownedColumn: 'Eventos propios',
    clientsColumn: 'Clientes',
    siteRoleOperator: 'Operador',
    accountActive: 'Activa',
    accountDisabled: 'Desactivada',
    neverSignedIn: 'Nunca',
    mustChange: 'Debe cambiar su contraseña',
    resetPassword: 'Restablecer la contraseña',
    resetTitle: '¿Restablecer esta contraseña?',
    resetBody:
      'Un enlace válido durante una hora sale hacia la dirección de la cuenta y a ningún otro sitio: usted solo lo ve en una instancia que no envía correo.',
    resetSent: 'El enlace se ha enviado a la dirección de la cuenta.',
    resetPending: 'A la espera de un propietario',
    resetPendingBody:
      'Esta instancia no envía correo. Otro propietario del cliente debe aprobar la solicitud antes de que se le entregue el enlace.',
    resetRequestId: 'Identificador de la solicitud',
    resetHowToApprove:
      'Comunique este identificador a otro propietario del cliente que no administre la instancia. Aprueba la solicitud a través de la API, con su cuenta iniciada y con la cabecera X-CSRF-Token (véase docs/API.md), ya que ninguna pantalla lo ofrece:',
    resetFetch: 'Obtener el enlace aprobado',
    resetLinkTitle: 'Enlace de restablecimiento',
    resetLinkBody:
      'Solo sirve una vez. Transmítaselo al titular de la cuenta y cierre después este recuadro.',

    auditTitle: 'Registro',
    auditHint:
      'Todo lo que se ha hecho en la instancia, de lo más reciente a lo más antiguo. El motivo de un cambio de límites es la frase del propio operador.',
    auditEmpty: 'Todavía no hay ninguna acción registrada.',
    auditMore: 'Ver acciones más antiguas',
    auditShowAll: 'Ver todo el registro',

    /* ---- Navigation pass, batch D: the console's links and the invitation link. ---- */
    exitsLabel: 'Salir de la consola',
    accountsLink: 'Ver todas las cuentas',
    noClient: 'Ninguno',
    auditFilteredFor: (name: string) => `Registro del cliente «${name}».`,
    auditToClient: 'Ver este cliente',
    linkLeaveTitle: '¿Salir sin haber copiado el enlace?',
    linkLeaveHint:
      'No ha salido ningún correo: este enlace solo se muestra aquí, una vez. Si sale de esta página, ya no podrá copiarlo; tendrá que emitir uno nuevo.',
    linkLeaveStay: 'Quedarme y copiar el enlace',
    linkLeaveGo: 'Salir de todos modos',
    auditReason: (reason: string) => `Motivo: ${reason}`,
    auditAccount: (short: string) => `cuenta ${short}`,
    actors: {
      operator: 'Operador',
      member: 'Miembro',
      system: 'Sistema',
      integration: 'Integración',
    },
    actions: {
      'client.created': 'Cliente abierto.',
      'client.renamed': 'Cliente renombrado.',
      'client.ceilingsChanged': 'Límites modificados.',
      'client.periodReset': 'Periodo renovado.',
      'client.suspended': 'Cliente suspendido.',
      'client.resumed': 'Suspensión levantada.',
      'account.hostAnnouncementSent': 'Anuncio enviado a los anfitriones.',
      'account.feedbackStatusSet': 'Estado de una opinión de anfitrión modificado.',
      'invitation.issued': 'Invitación emitida.',
      'invitation.approved': 'Invitación aprobada por un propietario.',
      'account.resetRequested': 'Restablecimiento de contraseña solicitado.',
      'account.resetApproved': 'Restablecimiento aprobado por un propietario.',
      'account.resetIssued': 'Restablecimiento emitido.',
      'account.disabled': 'Cuenta desactivada.',
      'client.offboarded': 'Fin de la colaboración iniciado.',
      'client.finalized': 'Cliente eliminado al terminar la colaboración.',
      'client.erased': 'Cliente eliminado definitivamente por el operador, sin plazo.',
      'account.enabled': 'Cuenta reactivada.',
      'account.deleted': 'Cuenta eliminada.',
      'account.termsAccepted': 'Condiciones de uso aceptadas.',
      'account.secondFactorEnrolled': 'Verificación en dos pasos activada.',
      'account.secondFactorDisabled': 'Verificación en dos pasos desactivada.',
      'account.recoveryCodesRegenerated': 'Códigos de recuperación renovados.',
      'account.recoveryCodeUsed': 'Se ha usado un código de recuperación.',
      'account.mailPreferencesChanged': 'Elección de correos modificada.',
      'photo.takenDown': 'Foto retirada.',
      'photo.restored': 'Foto puesta de nuevo en línea.',
      'guestbook.takenDown': 'Mensaje del libro de visitas retirado.',
      'guestbook.restored': 'Mensaje del libro de visitas puesto de nuevo en línea.',
      'event.takenDown': 'Evento retirado.',
      'event.restored': 'Evento puesto de nuevo en línea.',
      'event.purgeHeld': 'Purga de un evento congelada.',
      'event.purgeReleased': 'Purga de un evento reanudada.',
    },
    actionInvitationIssuedPending: 'Invitación emitida; espera la aprobación de un propietario.',
    actionOther: 'Se ha registrado una acción.',
    accountActionsColumn: 'Acciones sobre la cuenta',
    disableAccount: 'Desactivar',
    enableAccount: 'Reactivar',
    deleteAccount: 'Eliminar',
    disableTitle: (address: string) => `¿Desactivar la cuenta de ${address}?`,
    disableBody:
      'Todas sus conexiones abiertas terminan al instante y la persona ya no puede iniciar sesión. No se elimina nada: al reactivarla recupera el acceso, pero tendrá que volver a iniciar sesión.',
    accountDisabledDone: 'Cuenta desactivada.',
    accountEnabledDone: 'Cuenta reactivada.',
    deleteTitle: (address: string) => `¿Eliminar la cuenta de ${address}?`,
    deleteBody:
      'Responde a una solicitud de supresión. La cuenta, sus pertenencias, las invitaciones dirigidas a ella, su segundo factor y los enlaces para compartir que creó desaparecen. Las líneas del registro que escribió permanecen, sin su nombre, y también las invitaciones que emitió. Su dirección permanece en sus conexiones abiertas (siete días como máximo) y en los enlaces ya emitidos hasta que caduquen. Esta acción es definitiva.',
    accountDeletedDone: 'Cuenta eliminada.',
    offboardTitle: 'Fin de la colaboración',
    offboardIntro:
      'Los eventos en curso se finalizan, los borradores se archivan, el cliente se suspende y sus álbumes se eliminan como muy tarde al terminar el plazo que usted fija: es el tiempo que tiene el cliente para exportar lo que quiere conservar (la retención propia de un evento o los límites del cliente pueden eliminarlos antes). Después se eliminan las cuentas que solo le pertenecían y no tienen nada más, y el cliente con ellas.',
    graceDays: 'Plazo antes de la eliminación, en días',
    graceDaysHint: 'Un número entero de días: los límites son los del servidor.',
    offboardAction: 'Poner fin a la colaboración',
    offboardConfirmTitle: '¿Poner fin a la colaboración con este cliente?',
    offboardConfirmBody: (days: number) =>
      t.count(days, {
        one: `Dentro de ${t.number(days)} día como muy tarde, los álbumes de este cliente se eliminarán y después el propio cliente, con las cuentas que solo le pertenecían y no tienen nada más. No hay vuelta atrás: ni la fecha ni la suspensión podrán cambiarse. Hasta entonces sus eventos en curso se cierran, sus borradores se archivan y el cliente se suspende.`,
        other: `Dentro de ${t.number(days)} días como muy tarde, los álbumes de este cliente se eliminarán y después el propio cliente, con las cuentas que solo le pertenecían y no tienen nada más. No hay vuelta atrás: ni la fecha ni la suspensión podrán cambiarse. Hasta entonces sus eventos en curso se cierran, sus borradores se archivan y el cliente se suspende.`,
      }),
    offboardedDone: 'Fin de la colaboración en marcha.',
    offboardingRunning:
      'Esta colaboración termina: los álbumes se eliminarán como muy tarde en la fecha indicada arriba.',
    daysNotWhole: 'Indique un número entero de días.',
    eraseTitle: 'Eliminar definitivamente',
    eraseIntro:
      'Elimina ahora este cliente y todo lo que contiene: sus eventos, sus fotos, vídeos y mensajes, su solicitud de registro, las cuentas que solo le pertenecían y luego el propio cliente. Sin plazo para exportar, y no se puede recuperar nada. Un evento con la purga congelada lo impide.',
    eraseAction: 'Eliminar definitivamente',
    eraseConfirmTitle: '¿Eliminar este cliente y todo lo que contiene?',
    eraseConfirmBody:
      'Sus eventos, sus fotos, vídeos y mensajes, su solicitud de registro y las cuentas que solo le pertenecían se eliminan ahora. Una cuenta que también pertenece a otro cliente solo se retira de este. Esta acción es definitiva.',
    eraseTypeName: 'Para confirmar, escriba el nombre del cliente',
    erasedDone: 'Cliente eliminado.',
    takedownNav: 'Retirada',
    takedownTitle: 'Retirar sin mirar',
    takedownIntro:
      'Retire una foto o un evento denunciado a partir de su identificador, sin abrirlo nunca: esta consola no muestra miniatura, ni pie de foto, ni nombre de invitado, ni dirección de medio. Cada acto pide un motivo, que se escribe en el registro de la instancia y que el cliente no lee. Retirar no detiene la purga: para conservar el contenido como prueba, retírelo y congele después su purga.',
    takedownEventTitle: 'Un evento',
    takedownEventIntro:
      'Busque el evento denunciado por su dirección, el código de la fiesta o su nombre exacto. De él solo ve su identificador y su estado.',
    takedownEventLabel: 'Dirección, código o nombre exacto',
    takedownEventAction: 'Buscar el evento',
    takedownEventNone:
      'Ningún evento coincide. El nombre debe ser exacto: una parte del nombre no basta.',
    takedownEventHeading: (id: string) => `Evento ${id}`,
    takedownClient: 'Abrir el cliente',
    takedownNoClient: 'Sin cliente',
    takedownStateDown: 'Retirado',
    takedownStateUp: 'En línea',
    takedownStateHeld: 'Purga congelada',
    takedownStateFree: 'Purga normal',
    takedownEventDown: 'Retirar el evento',
    takedownEventUp: 'Volver a ponerlo en línea',
    takedownHold: 'Congelar la purga',
    takedownRelease: 'Reanudar la purga',
    takedownPhotoTitle: 'Una foto',
    takedownPhotoIntro:
      'Pegue el identificador de la foto tal como lo da la denuncia (la última parte de su dirección, antes del nombre de la variante). Solo ve el evento al que pertenece y su estado.',
    takedownPhotoLabel: 'Identificador de la foto',
    takedownPhotoAction: 'Buscar la foto',
    takedownPhotoNone: 'Ninguna foto tiene este identificador.',
    takedownPhotoHeading: (id: string) => `Foto ${id}`,
    takedownPhotoOf: (id: string) => `En el evento ${id}`,
    takedownPhotoDown: 'Retirar la foto',
    takedownPhotoUp: 'Restituir la foto',
    takedownGuestbookTitle: 'Un mensaje del libro de visitas',
    takedownGuestbookIntro:
      'Pegue el identificador del mensaje tal como lo da el aviso. Solo ve el evento al que pertenece y su estado, nunca su texto.',
    takedownGuestbookLabel: 'Identificador del mensaje',
    takedownGuestbookAction: 'Buscar el mensaje',
    takedownGuestbookNone: 'Ningún mensaje tiene este identificador.',
    takedownGuestbookHeading: (id: string) => `Mensaje ${id}`,
    takedownGuestbookOf: (id: string) => `En el evento ${id}`,
    takedownGuestbookDown: 'Retirar el mensaje',
    takedownGuestbookUp: 'Restablecer el mensaje',
    hostNotice: {
      notify: 'Avisar al organizador',
      notifyHint:
        'Se envía un correo a los propietarios, con el motivo de abajo. Desmarque solo si no se debe avisar al organizador (vea el procedimiento de la instancia).',
      dialogHint:
        'Marcada, los propietarios reciben un correo en cuanto se hace, antes de poder reaccionar; cada retirada envía su propio correo. Desmarque si el organizador puede ser la persona afectada.',
      reason: 'Motivo para el organizador',
      reasonHint:
        'Lo que leerá el organizador, 500 caracteres como máximo. Distinto del motivo del registro, que el organizador nunca lee.',
    },
    takedownReason: 'Motivo',
    takedownReasonHint:
      'Una frase en una sola línea, de 200 caracteres como máximo, sin dirección de correo. Se escribe en el registro de la instancia.',
    takedownUnknown:
      'Estado desconocido: el acto puede haberse realizado o no, repita la búsqueda para saberlo.',
    takedownDone: 'Hecho.',
    takedownOps: {
      eventDown: {
        title: '¿Retirar este evento?',
        body: 'El muro, el flujo de los invitados, el enlace del álbum y el espacio del organizador responden como si el evento no existiera, y las pantallas abiertas se cierran. No se borra nada. La conservación sigue: para guardar el contenido como prueba, congele también su purga.',
        confirm: 'Retirar el evento',
      },
      eventUp: {
        title: '¿Volver a poner este evento en línea?',
        body: 'El muro, los invitados, el álbum y el organizador lo recuperan tal como estaba.',
        confirm: 'Volver a ponerlo en línea',
      },
      purgeHold: {
        title: '¿Congelar la purga de este evento?',
        body: 'El barrido de retención lo ignora, y ni el organizador ni un invitado pueden ya borrar el evento ni una foto. No se oculta nada: el bloqueo no se ve en la sala. Las copias de seguridad no se congelan.',
        confirm: 'Congelar la purga',
      },
      purgeRelease: {
        title: '¿Reanudar la purga de este evento?',
        body: 'El evento vuelve a ser purgable en su propio plazo, que puede haber pasado: el próximo barrido lo purgará entonces.',
        confirm: 'Reanudar la purga',
      },
      photoDown: {
        title: '¿Retirar esta foto?',
        body: 'Desaparece al instante del muro, del flujo de los invitados, del enlace del álbum y de las pantallas del organizador, y las pantallas abiertas la olvidan. El archivo se conserva. El organizador no puede devolverla.',
        confirm: 'Retirar la foto',
      },
      photoUp: {
        title: '¿Restituir esta foto?',
        body: 'Reaparece con el estado que le había dado el organizador.',
        confirm: 'Restituir la foto',
      },
      guestbookDown: {
        title: '¿Retirar este mensaje?',
        body: 'Desaparece al instante de la pantalla, de la cola del organizador y de la lista de su autor, y las pantallas abiertas lo olvidan. El texto se conserva. El organizador no puede restablecerlo, y su autor no recupera el sitio que ocupaba.',
        confirm: 'Retirar el mensaje',
      },
      guestbookUp: {
        title: '¿Restablecer este mensaje?',
        body: 'Reaparece con el estado que el organizador le había dado.',
        confirm: 'Restablecer el mensaje',
      },
    },
  },

  /** The text on the printed sheet, in the language of the evening (spec 02). */
  printKit: {
    title: 'Comparta sus fotos de la velada',
    step1: 'Escanee el código QR con la cámara de su teléfono.',
    step2: 'Envíe sus fotos.',
    step3: 'Se unen a la pantalla de la velada.',
    fallback: (code: string, address: string) =>
      `¿Sin código QR? Escriba el código ${code} en ${address}.`,
    /* Spec 28: the words the designs print around the host's own. */
    table: (name: string) => `Mesa ${name}`,
    ourEvening: 'nuestra fiesta',
    scanMe: '¡Escanéeme!',
    greetings: 'Recuerdos de',
    seeYou: '¡Hasta ahora en la pantalla!',
    toScreen: 'Para: la pantalla de la sala',
    ticketGuest: 'Entrada de invitado',
    freeEntry: 'Entrada libre',
    dateLabel: 'Fecha',
    tableLabel: 'Mesa',
    seatLabel: 'Asiento',
    everywhere: 'Donde sea',
    freeSeat: 'Libre',
    tonight: 'Esta noche',
    scan: 'Escanee',
    stubLine: 'Sus fotos salen en la pantalla de la fiesta.',
    boarding: 'Tarjeta de embarque',
    partyClass: 'Clase fiesta',
    fromCode: 'TEL',
    toCode: 'PNT',
    fromName: 'Su teléfono',
    toName: 'La pantalla de la sala',
    flight: 'Vuelo especial',
    gate: 'Puerta',
    allGates: 'Todas',
    boardingTime: 'Embarque',
    now: 'Ahora',
    shortSteps: '1. Escanee · 2. Envíe · 3. Mire la pantalla',
    shots: 'Carrete sin fin',
    partyIso: 'ISO fiesta',
    issue: 'Número especial',
    headline: 'En portada',
    freeIssue: 'Gratis',
    forAll: 'para todos',
    coverCta: 'Escanee, publique: usted sale en portada',
    receipt1: 'Fotos de la fiesta',
    receipt2: 'Ataques de risa',
    receipt3: 'Selfis fallidos',
    receipt4: 'Pasos de baile',
    price: '0,00',
    total: 'Total',
    unlimited: 'Ilimitado',
    receiptFoot: 'Tique 000142 · ¡Gracias!',
    boom: '¡Escanee!',
    meanwhileTable: (table: string) => `Mientras tanto, en la mesa ${table}…`,
    meanwhile: 'Mientras tanto, en la pantalla…',
    /* Spec 46: the fixed words of the designs, one block per design. */
    designs: {
      quine: { sticker: '¡BINGO\n!', free: 'Libre' },
      conserve: {
        vintage: 'Añada',
        limited: 'Edición\nlimitada',
        contest: 'Fuera\nde concurso',
        grandPrize: 'Gran premio',
        tableNo: (n: string) => `mesa ${n}`,
        evening: 'de la noche',
        ingredients: 'Ingredientes:',
        net: 'Peso neto: 1 fiesta',
      },
    },
    /* Spec 52: the words the table objects print around the host's own (the Essentiel collection). */
    tableKit: {
      defisHeading: 'Los retos fotográficos de la fiesta',
      defisHow: 'Una foto por reto: escanee, elija el reto, envíe.',
      cardNumber: (number: number) => `Reto ${number}`,
      cardOf: (total: number) => `de ${total}`,
      cardCta: 'Su foto de este reto va aquí.',
      menuTitle: 'Menú',
      menuQr: 'Las fotos de esta noche, por aquí: escanee.',
      menuOr: 'o',
      placeHello: (first: string) => `Buenas noches ${first},`,
      placeHelloNameless: 'Buenas noches,',
      placeSay: 'Sus fotos de la fiesta van a la pantalla: escanee el código.',
      placeMeal: (meal: string) => `Su plato: ${meal}`,
      companionOf: (first: string) => `Acompañante de ${first}`,
      exampleMission: 'Su mejor foto de la fiesta',
      examplePerson: { first: 'Lucía', last: 'García' },
      bistrot: {
        loyaltyTitle: 'Tarjeta de fidelidad',
        stampWords: 'Vale por una foto',
        stampHere: 'Selle aquí',
        loyaltyHow: 'Una foto publicada, una casilla sellada: escanee y elija el reto.',
        bill: 'La cuenta',
        billTotal: 'Total a pagar',
        billOne: '1 foto',
        billQty: '1 ×',
        billCta: 'Aquí se paga, con una foto.',
        slate: 'La pizarra del día: sus fotos, ¡a la pantalla!',
        slateHow: 'Escanee con la cámara del teléfono.',
        lid: 'Cierre la tapa antes de frotar',
        strike: '¿Una foto? Raspe la cerilla: escanee y va a la pantalla.',
        tonight: (m: string) => `Esta noche: ${m}`,
      },
      ligne: {
        defisTitle: 'Línea de los retos',
        terminus: 'Fin de línea: la pantalla',
        defisHow: 'Una foto por parada: escanee y elija el reto.',
        station: (i: number, n: number) => `Parada ${i} de ${n}`,
        transfer: 'Transbordo',
        cardCta: 'Escanee: la foto va a la pantalla.',
        menuLine: (n: number) => `Línea ${n}`,
        menuLineNameless: 'Línea de la comida',
        toDessert: 'Dirección postre',
        transferPhotos: 'Transbordo de fotos',
        menuCta: 'Escanee: sus fotos llegan a la pantalla.',
        plate: 'Plaza',
        hello: (f: string) => `Buenas noches ${f}.`,
        helloNameless: 'Buenas noches.',
        say: 'Sus fotos de la fiesta llegan a la pantalla: escanee.',
      },
      /* Spec 52, PR 6: the Marché collection's own words. */
      marche: {
        stitchedMenu: 'MENÚ',
        menuPatchTitle: 'La mesa en fotos',
        menuPatchText: 'Escanee: sus fotos van a la pantalla.',
        listTitle: 'Para traer esta noche',
        listPostTitle: 'Sin olvidar:',
        listPostText: 'publicar cada foto aquí.',
        recipeNumber: (number: number) => `Receta número ${number}`,
        recipeIngredients: 'Ingredientes:',
        recipeIngredientsText: 'un teléfono, dos amigos como mínimo, una pizca de audacia.',
        recipeCta: 'Envíe la receta lograda: escanee.',
        placeCategory: 'Categoría extra',
        placePrice: 'Precio: incalculable',
        placeHello: (first: string) => `Buenas noches, ${first},`,
        placeHelloNameless: 'Buenas noches,',
        placeSay: 'Escanee la etiqueta: sus fotos van a la pantalla de la fiesta.',
        placeMeal: (meal: string) => `Su plato: ${meal}`,
      },
      /* The Hôtel collection (spec 52 PR 5): fixed words, humour included. */
      hotel: {
        serviceTitle: 'Servicio a la mesa',
        conciergeTitle: 'La conserjería',
        conciergeText: 'guarda sus fotos: escanee e irán al muro.',
        defisTitle: 'Retos de la noche',
        defisAsk: 'Marque cada reto fotografiado.',
        deskTitle: 'La recepción',
        deskText: 'Escanee: sus fotos se dejan en el muro.',
        absence: 'Durante su ausencia',
        forLabel: 'Para:',
        called: 'ha llamado',
        willReturn: 'volverá a pasar',
        wantsPhoto: 'pide una foto',
        urgentTick: 'urgente',
        reply: 'Responder en recepción: escanee.',
        dnd: 'Por favor, no molestar',
        butPhoto: (first: string) => `…salvo para una foto, ${first}.`,
        butPhotoNameless: '…salvo para una foto.',
        say: 'Escanee: sus fotos se unen al muro de la fiesta.',
      },
      /* The Jeux collection (spec 52 PR 5). */
      jeux: {
        menuName: 'El Menú',
        menuText: 'Triunfo de foto: escanee, sus fotos van al muro.',
        boardTitle: 'El juego de la oca de los retos',
        boardRules:
          'Cada casilla lograda se juega en foto: escanee, elija el reto, envíe. Marque la casilla. El primero en llegar: toda la mesa gana el derecho a levantarse a bailar.',
        start: 'Salida',
        finish: 'Meta',
        finishText: 'Todas las fotos en el muro',
        goose: 'La oca: repita una foto',
        bridge: 'El puente: avance dos casillas',
        well: 'El pozo: espere a que le fotografíen',
        familyIn: 'En la familia',
        iAsk: 'pido…',
        won: 'Carta ganada cuando la foto está en el muro: escanee.',
        play: (first: string) => `¡A jugar, ${first}!`,
        playNameless: '¡A jugar!',
        say: 'Escanee: sus fotos se unen al muro de la fiesta.',
      },
    },
  },
  /** The timed photo challenge (spec 10): the console's panel. The prompt inside it is content, never translated. */
  challenge: {
    title: 'Reto fotográfico',
    /** The console's name for it, beside the missions: the guest and the wall keep `title`. */
    hostTitle: 'Reto cronometrado',
    hint: 'Escriba lo que pide a la sala. El texto solo aparece al lanzar el reto.',
    prompt: 'Texto del reto',
    /** The text box's counter: how much of the sixty characters is used. */
    promptCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    recent: 'Últimos retos',
    ideasTitle: 'Ideas',
    /** Ready-made challenges the host may take as they are or correct; each is at most 60 characters. */
    ideas: [
      'Un selfi con su vecino de mesa',
      'Toda la mesa en la foto',
      'La mejor sonrisa de la noche',
      'Una foto de sus pies en la pista',
      'Un brindis a la cámara',
      'Una mueca, todos juntos',
    ],
    moreIdeas: 'Ver más ideas',
    fewerIdeas: 'Ver menos ideas',
    fromMission: 'Una de mis misiones',
    duration: 'Duración',
    minutes: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} minuto`,
        other: `${t.number(count)} minutos`,
      }),
    launch: 'Lanzar como reto',
    stop: 'Detener',
    remaining: (time: string) => `Reto en curso · ${time}`,
    notOpen: 'Un reto se puede lanzar cuando el evento está abierto.',
    ended: 'Reto terminado',
    answers: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto`,
        other: `${t.number(count)} fotos`,
      }),
    /** Said once to a screen reader when a challenge begins; the prompt in it is content. */
    announceStart: (prompt: string) => `Comienza el reto fotográfico: ${prompt}`,
    /** The box above "Envoyer" while a challenge runs (spec 18): checked, the photo answers it. */
    participate: 'Participo en el reto',
    announceEnd: 'Fin del reto fotográfico',
  },
  /** The disposable camera (spec 23): the host's section, band and confirmation. The guest's and the wall's sentences come with their own surfaces. */
  reveal: {
    title: 'Cámara desechable',
    hint: 'Las fotos permanecen ocultas para los invitados y la sala hasta la revelación. Usted las ve en cuanto llegan.',
    enabled: 'Activar la cámara desechable',
    timed: 'Revelar a una hora concreta',
    timedHint:
      'Sin hora, la revelación la hace usted, con el botón «Revelar ahora» de la página del evento.',
    at: 'Hora de la revelación',
    atLocked: 'La velada ya está revelada: la hora ya no se puede cambiar.',
    shots: 'Poses por invitado',
    shotsHint:
      'Una pose es una foto enviada. Sin límite, cada invitado envía las fotos que quiera.',
    shotsMore: 'Este límite también vale sin revelación.',
    film: 'Aspecto de carrete',
    filmHint:
      'En las pantallas, las fotos adoptan el aspecto de un carrete. Sus originales y las descargas quedan intactos.',
    liveWarning:
      'Ya han llegado fotos: las que están en pantalla desaparecerán hasta la revelación.',
    countdown: (hours: number, minutes: number) =>
      hours > 0
        ? `Revelación en ${t.number(hours)} h ${String(minutes).padStart(2, '0')} min`
        : `Revelación en ${t.number(minutes)} min`,
    soon: 'Revelación en menos de un minuto',
    manual: 'Las fotos permanecen ocultas hasta que usted las revele.',
    scheduledFor: (when: string) => `Revelación prevista el ${when}`,
    waiting: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto publicada espera la revelación`,
        other: `${t.number(count)} fotos publicadas esperan la revelación`,
      }),
    revealNow: 'Revelar ahora',
    editTime: 'Cambiar la hora',
    revealedAt: (time: string) => `Revelado a las ${time}`,
    revealedOn: (when: string) => `Revelado el ${when}`,
    confirmTitle: '¿Revelar ahora?',
    confirmPublished: (count: number) =>
      count === 0
        ? 'Todavía no hay ninguna foto publicada.'
        : t.count(count, {
            one: 'La foto publicada aparecerá en el muro y en los teléfonos.',
            other: `Las ${t.number(count)} fotos publicadas aparecerán en el muro y en los teléfonos.`,
          }),
    confirmPending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto espera todavía una decisión: seguirá oculta.`,
        other: `${t.number(count)} fotos esperan todavía una decisión: seguirán ocultas.`,
      }),
    definitive: 'Esta acción es definitiva.',
    closeTitle: (name: string) => `¿Terminar «${name}»?`,
    closeHeld:
      'Las fotos aún no se han revelado. Al terminar el evento siguen ocultas hasta que usted las revele, y la conservación de las fotos cuenta desde el cierre.',
    closedNotRevealed:
      'Las fotos no se han revelado. El evento está cerrado: siguen ocultas mientras no las revele.',
    closesBefore:
      'El cierre programado llega antes de la revelación. Sin revelación, las fotos seguirán ocultas.',
    templateOn: 'Fotos ocultas hasta la revelación',
    templateOff: 'Sin revelación diferida',
    templateFilmOn: 'Aspecto de carrete en pantalla',
    templateFilmOff: 'Sin aspecto de carrete',
    wallAt: (time: string) => `Revelación a las ${time}`,
    wallOn: (when: string) => `Revelación el ${when}`,
    wallSoon: 'Revelación pronto',
    developing: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto en revelado`,
        other: `${t.number(count)} fotos en revelado`,
      }),
    /* The guest's phone (spec 23): the roll, the veiled photographs, the hour and the moment of the reveal. */
    poses: (count: number) =>
      t.count(count, {
        one: `Le queda ${t.number(count)} foto`,
        other: `Le quedan ${t.number(count)} fotos`,
      }),
    freshRoll: (count: number) =>
      t.count(count, {
        one: `Carrete nuevo: ${t.number(count)} foto`,
        other: `Carrete nuevo: ${t.number(count)} fotos`,
      }),
    rollEmpty: 'Carrete terminado: su cámara está vacía',
    rollKept: (kept: number) =>
      t.count(kept, {
        one: 'Le quedaba 1 foto, así que se conserva la primera.',
        other: `Le quedaban ${t.number(kept)} fotos, así que se conservan las ${t.number(kept)} primeras.`,
      }),
    undeveloped: 'Se revelará en la revelación',
    guestAt: (time: string) => `Revelación a las ${time}`,
    guestOn: (when: string) => `Revelación el ${when}`,
    /* A day written out and its hour, for the line that says when the photos are developed (once, in the reader's language). */
    guestDayAt: (day: string, hour: string) => `${day} a las ${hour}`,
    guestLeft: (hours: number, minutes: number) =>
      hours > 0
        ? `dentro de ${t.number(hours)} h ${String(minutes).padStart(2, '0')}`
        : `dentro de ${t.number(minutes)} min`,
    guestSoon: 'en menos de un minuto',
    guestManual: 'Los anfitriones revelarán las fotos durante la velada.',
    bannerManual: 'Revelación con el botón',
    bannerWaiting: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto espera`,
        other: `${t.number(count)} fotos esperan`,
      }),
    guestIntro: 'Haga sus fotos: se revelarán en el momento de la revelación.',
    guestIntroAt: (time: string) =>
      `Haga sus fotos: se revelarán en el momento de la revelación, a las ${time}.`,
    guestIntroOn: (when: string) =>
      `Haga sus fotos: se revelarán en el momento de la revelación, el ${when}.`,
    noticeHeld: {
      afterReview:
        'El organizador aprueba cada foto, y las fotos aprobadas solo aparecen en la pantalla en la revelación. Él y sus moderadores las ven en cuanto llegan.',
      immediate:
        'Aparecen en la pantalla en la revelación, no antes. El organizador y sus moderadores las ven en cuanto llegan y pueden retirar cualquiera en todo momento.',
    },
    noticeShots: (count: number) =>
      t.count(count, {
        one: `Dispone de ${t.number(count)} toma: una toma es una foto enviada.`,
        other: `Dispone de ${t.number(count)} tomas: una toma es una foto enviada.`,
      }),
    noticeFilm:
      'El aspecto de carrete solo existe en la pantalla: su foto original se conserva tal cual.',
    wallDeveloping: 'Las fotos se revelarán en el momento de la revelación',
    developedNow: (count: number) =>
      t.count(count, {
        one: 'Su foto acaba de revelarse.',
        other: `Sus ${t.number(count)} fotos acaban de revelarse.`,
      }),
    feedAt: (time: string) => `Las fotos se revelarán a las ${time}`,
    feedOn: (when: string) => `Las fotos se revelarán el ${when}`,
    feedSoon: 'Las fotos se revelarán pronto',
    feedHint: 'Aparecerán aquí en la revelación. Sus propias fotos siguen en su lista.',
    /* The shared gallery (spec 23): a link that opens before the reveal, and what a download is. */
    galleryHeld: (when: string) => `Las fotos se revelarán el ${when}.`,
    galleryHeldSoon: 'Las fotos se revelarán pronto.',
    galleryOriginal:
      'Las fotos se descargan en resolución completa, sin el aspecto de carrete ni datos de ubicación.',
  },
  /** Messaging channels (spec 27): the settings switch, the "Telegram group" panel and the badge of the moderation console. The group's title is content, never translated. */
  channels: {
    settingsSection: 'Mensajería',
    allowTelegram: 'Recibir las fotos de un grupo de Telegram',
    allowTelegramHint:
      'Las fotos y los vídeos enviados al grupo pasan por Telegram antes de llegar aquí; solo se guardan el nombre de pila y una huella de la cuenta de Telegram. Siguen el mismo modo de validación que las fotos de los invitados.',
    on: 'Activado',
    off: 'Desactivado',
    notAllowed: 'No incluido en su plan',
    noBot: 'Esta instalación no tiene un bot de Telegram: quien la opera debe configurar uno.',
    notLive: 'Un grupo solo se puede vincular mientras el evento está abierto.',
    title: 'Grupo de Telegram',
    hint: 'Las fotos publicadas en un grupo de Telegram llegan aquí, como las de los invitados.',
    step1: (bot: string) => `Añada @${bot} a su grupo de Telegram.`,
    step2: 'En el grupo, envíe:',
    /** The word that connects a group, as the bot's profile lists it in this language (the bot accepts them all). */
    bindCommand: 'evento',
    copyCommand: 'Copiar el comando',
    copied: 'Comando copiado',
    copyFailed: 'No se ha podido copiar el comando: selecciónelo y cópielo a mano.',
    visibility:
      'El bot tiene que ver las fotos: nómbrelo administrador del grupo, o use un bot con el modo de privacidad desactivado (este ajuste solo vale para los grupos a los que el bot se une después: retírelo y añádalo de nuevo).',
    listTitle: 'Grupos vinculados',
    none: 'Todavía no hay ningún grupo vinculado.',
    boundOn: (date: string) => `vinculado el ${date}`,
    photos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto recibida`,
        other: `${t.number(count)} fotos recibidas`,
      }),
    unlink: 'Desvincular',
    ownerOnlyUnlink: 'Solo quien es propietario del evento puede desvincular un grupo.',
    unlinkConfirmTitle: '¿Desvincular este grupo?',
    unlinkConfirmBody: (title: string) =>
      `El bot dejará de recoger las fotos de «${title}». Lo dirá en el grupo y se quedará en él: puede retirarlo usted mismo.`,
    unlinked: 'Grupo desvinculado',
    viaTelegram: 'vía Telegram',
  },
  /** Scheduled announcements (spec 21): the host's panel and the wall drawer's section. The text inside is content, never translated. */
  announcement: {
    title: 'Anuncios',
    hint: 'Una frase para toda la sala, a la hora elegida. Solo aparece en el momento previsto.',
    text: 'Texto del anuncio',
    /** The text box's counter: how much of the eighty characters is used. */
    textCount: (used, max) => `${t.number(used)} / ${t.number(max)}`,
    ideasTitle: 'Ideas',
    /** Ready-made texts for a full-screen card; each is at most 80 characters. */
    ideas: [
      { label: 'Tarta', text: '¡Es la hora de la tarta!' },
      { label: 'Discursos', text: '¡Llega el turno de los discursos!' },
      { label: 'Primer baile', text: '¡Es la hora del primer baile!' },
      { label: 'Abre el buffet', text: 'El buffet ya está abierto, ¡sírvanse!' },
      { label: 'Última canción', text: '¡Aquí llega la última canción de la noche!' },
    ],
    /** The same for a discreet one, which says something that stays true for a while; each at most 80 characters. */
    ideasDiscreet: [
      { label: 'Buffet', text: 'El buffet está abierto' },
      { label: 'Fotomatón', text: 'El fotomatón le espera' },
      { label: 'Bar', text: 'Última ronda en el bar' },
    ],
    time: 'Hora',
    timeHint: 'Déjelo vacío para usar «Lanzar ahora».',
    /** The line that says which moment the typed time is: the day, the time, and how far away it is. */
    resolvedToday: (time, lead) => `Hoy ${time}, dentro de ${lead}`,
    resolvedTomorrow: (time, lead) => `Mañana ${time}, dentro de ${lead}`,
    resolvedOn: (date, time, lead) => `${date} ${time}, dentro de ${lead}`,
    /** How far away, from whole minutes: "1 h 12", "45 min". */
    lead: (minutes) => {
      if (minutes <= 0) return 'un instante'
      if (minutes < 60) return `${minutes} min`
      const rest = minutes % 60
      const hours = Math.floor(minutes / 60)
      return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`
    },
    far: 'Faltan más de 12 horas: compruebe la hora y el día.',
    kind: 'Tipo de anuncio',
    kindFullscreen: 'Pantalla completa',
    kindFullscreenHelp: 'Una tarjeta en medio de la pantalla, unos segundos.',
    kindDiscreet: 'Discreto',
    kindDiscreetHelp: 'Un texto discreto sobre las fotos, de 5 a 30 minutos.',
    countdown: 'Cuenta atrás',
    countdownNone: 'Ninguna',
    duration: 'Duración en pantalla',
    /** A span of seconds as the chips say it: under a minute in seconds, from a minute in minutes. */
    span: (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`),
    schedule: 'Programar',
    launchNow: 'Lanzar ahora',
    save: 'Guardar',
    cancel: 'Cancelar',
    edit: 'Modificar',
    relaunch: 'Volver a lanzar',
    remove: 'Eliminar',
    withdraw: 'Quitar de la pantalla',
    editing: 'Modificación de un anuncio',
    textOnly: 'Este anuncio está en pantalla: solo puede cambiar su texto.',
    listLabel: 'Anuncios de la fiesta',
    empty: 'Todavía no hay anuncios.',
    loadFailed: 'No se han podido cargar los anuncios.',
    eventOver:
      'La fiesta ha terminado: los anuncios ya no se pueden modificar. Vuelva a abrir el evento para lanzar uno.',
    notLive:
      'La fiesta aún no está abierta: el anuncio solo se mostrará cuando se abra la pantalla.',
    /** The state the row is in, in words: never by colour alone. */
    states: {
      upcoming: 'Próximo',
      counting: 'Cuenta atrás',
      showing: 'En pantalla',
      over: 'Pasado',
    },
  },
  exportPurge: {
    advanced: 'Verificación avanzada',
    deletesOn: (date: string, days: number) =>
      `Este álbum se eliminará el ${date} (${t.count(days, { one: 'en 1 día', other: `en ${t.number(days)} días` })}).`,
    deletesToday: (date: string) => `Este álbum se eliminará hoy, ${date}.`,
    passed: 'La fecha de eliminación prevista ya ha pasado.',
    downloadFirst: 'Descárguelo antes: pasada esa fecha ya no existirá en ningún sitio.',
    downloadAlbum: 'Descargar el álbum',
    directNote:
      'El servidor no puede comprobar esta descarga directa: el archivo MANIFEST.sha256 que contiene le permite comprobarla usted mismo.',
    prepare: 'Preparar un archivo verificado',
    downloadArchive: 'Descargar el archivo',
    rebuild: 'Volver a preparar el archivo',
    working: 'Archivo en preparación. Puede salir de esta página: se actualiza sola.',
    digest: 'Huella SHA-256',
    ready: (entries: number, size: string, sealedOn: string, until: string | null) =>
      `Archivo listo: ${t.count(entries, { one: `${t.number(entries)} fichero`, other: `${t.number(entries)} ficheros` })}, ${size}, verificado el ${sealedOn}.${until === null ? '' : ` Disponible hasta el ${until}.`}`,
    sent: (date: string) =>
      `Archivo enviado por completo el ${date}. Compruebe su fichero antes de eliminar nada.`,
    incomplete: (missing: number) =>
      `Archivo listo, pero ${t.count(missing, { one: `faltaba ${t.number(missing)} fichero`, other: `faltaban ${t.number(missing)} ficheros` })} en el disco del servidor: ${t.count(missing, { one: 'no está incluido.', other: 'no están incluidos.' })}`,
    voiceSecret: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} mensaje de voz sigue en secreto: se borraría sin haberse escuchado.`,
        other: `${t.number(count)} mensajes de voz siguen en secreto: se borrarían sin haberse escuchado.`,
      }),
    voicePending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} mensaje de voz espera su decisión: no estará en el álbum.`,
        other: `${t.number(count)} mensajes de voz esperan su decisión: no estarán en el álbum.`,
      }),
    retired: 'El archivo se retiró porque se borró una foto. Vuelva a prepararlo.',
    changed:
      'El álbum ha cambiado desde que se preparó el archivo, por lo que ya no se ofrece. Vuelva a prepararlo.',
    noRoom:
      'El servidor no tiene espacio suficiente para preparar el archivo. Descargue el álbum directamente o avise al operador.',
    tooLarge:
      'El archivo superaría el tamaño que el servidor acepta preparar. Descargue el álbum directamente.',
    failed:
      'No se pudo preparar el archivo. Inténtelo de nuevo; si se repite, contacte con el operador.',
    deleteNow: 'Eliminar ahora',
    deleteWithout: 'Eliminar sin archivo…',
    needsArchive:
      'Para eliminar el álbum ahora, prepare primero el archivo verificado y descárguelo por completo.',
    needsDownload: 'Para eliminar el álbum ahora, descargue primero el archivo por completo.',
    needsComplete:
      'El archivo está incompleto: faltaban ficheros en el disco del servidor. Aun así puede eliminar el álbum, tras confirmarlo.',
    wordPrompt: (word: string) =>
      `Este álbum no se ha archivado por completo. Para eliminarlo de todos modos, escriba ${word}.`,
    confirmWord: 'ELIMINAR',
    wordLabel: 'Palabra de confirmación',
  },
  /* Added by spec 29 (guest invitations): the page a guest opens from an invitation. */
  /** The page a mail's "stop" link opens (spec 45). */
  guestMailStop: {
    title: 'Dejar de recibir correos',
    sub: 'No se enviará ningún correo más a su dirección para esta fiesta. Su respuesta sigue guardada.',
    button: 'Dejar de recibir correos',
    done: 'Hecho. No recibirá más correos de esta fiesta.',
    failed: 'No se ha podido hacer. Inténtelo de nuevo en un momento.',
    missing: 'Este enlace está incompleto. Ábralo desde el correo que recibió.',
  },

  guestInvite: {
    page: {
      eyebrow: 'Invitación',
      when: 'Cuándo',
      where: 'Dónde',
      itinerary: 'Cómo llegar',
      agenda: 'Añadir a mi calendario',
      join: 'Unirse al muro de fotos',
      answer: 'Responder a la invitación',
      live: 'La fiesta ha empezado',
      tonight:
        'La noche de la fiesta, vuelva a esta página para compartir sus fotos en el muro de la fiesta.',
      notOpen: 'El muro de fotos aún no está abierto.',
      over: 'Esta fiesta ha terminado. Gracias por venir.',
      cancelled: 'La fiesta se ha cancelado. Las respuestas están cerradas.',
      gone: 'Esta invitación ya no está disponible',
      goneSub: 'Puede que el organizador haya cambiado el enlace. Pídale el nuevo.',
      report: 'Denunciar esta invitación',
      madeWith: 'Invitación creada con EventSlide',
      otherTz: (when: string, place: string) => `Es decir, ${when} en ${place}`,
      loading: 'Cargando la invitación',
      failed: 'No se pudo cargar la invitación. Compruebe su conexión.',
      busy: 'Mucha gente está abriendo esta invitación ahora mismo. Inténtelo de nuevo en un momento.',
      retry: 'Reintentar',
      logoAlt: (title: string) => `Logo de ${title}`,
      programme: 'Programa',
      practical: 'Información práctica',
      practicalKinds: {
        dress: 'Vestimenta',
        stay: 'Alojamiento',
        travel: 'Cómo llegar, aparcar',
        kids: 'Niños',
        gifts: 'Lista de regalos, bote',
      },
      menu: 'En el menú',
      openLink: 'Abrir el enlace',
      addressAfterReply: (maybe: boolean) =>
        maybe
          ? 'La dirección aparece cuando responda «Voy» o «Quizás».'
          : 'La dirección aparece cuando responda «Voy».',
    },
    host: {
      crumb: 'Invitaciones',
      title: 'Invitaciones',
      formTitle: 'El texto',
      titleLabel: 'Título',
      titleHint: (name: string) => `por defecto: ${name}`,
      venueLabel: 'Lugar',
      addressLabel: 'Dirección',
      addressHint: '2 líneas',
      addressWarning:
        'Cualquiera que tenga el enlace de la invitación ve esta dirección hasta el final de la fiesta.',
      messageLabel: 'Su mensaje',
      messageCount: (count: number, max: number) => `${count} / ${max}`,
      lineCount: (count: number, max: number) => `${count} / ${max} líneas`,
      languageLabel: 'Idioma de la invitación',
      languageHint: 'solo las etiquetas fijas',
      linkIntro: 'Una vez activada, la invitación tiene un enlace y un código QR.',
      activate: 'Activar la invitación',
      activateNeedsDate: 'Añada la fecha del evento para poder activar la invitación.',
      linkLabel: 'Dirección del enlace',
      copy: 'Copiar',
      copied: 'Enlace copiado.',
      copyFailed: 'El navegador rechazó la copia. Seleccione el enlace y cópielo a mano.',
      rotate: 'Cambiar el enlace',
      rotateTitle: '¿Cambiar el enlace de la invitación?',
      rotateBody:
        'El enlace anterior y los códigos QR ya impresos dejarán de funcionar. Recuerde volver a imprimir y enviar el nuevo enlace. El código de la fiesta no cambia.',
      rotateConfirm: 'Cambiar el enlace',
      rotated: 'Nuevo enlace. El anterior ya no funciona.',
      /** The bar's menu of rarer acts (spec 54, 5.9). */
      more: 'Más',
      cancelParty: 'Cancelar la fiesta',
      cancelTitle: '¿Cancelar la fiesta?',
      cancelBody:
        'Los invitados que abran el enlace verán «La fiesta se ha cancelado». La página sigue en línea, las respuestas se cierran y cada persona puede seguir leyendo o borrando su respuesta.',
      cancelMailNone: 'Nadie recibirá un correo: ningún invitado dejó su dirección.',
      cancelMailOne: '1 invitado recibirá un correo.',
      cancelMail: (count: number) => `${count} invitados recibirán un correo.`,
      cancelConfirm: 'Cancelar la fiesta',
      cancelDone: 'Fiesta cancelada. Las respuestas están cerradas.',
      cancelledStatus: 'La fiesta se ha cancelado. Las respuestas están cerradas.',
      restoreParty: 'Restablecer',
      restoreTitle: '¿Restablecer la fiesta?',
      restoreBody:
        'La página de la invitación vuelve a ser la de una fiesta que se celebra. Las respuestas siguen cerradas: reábralas desde la página Respuestas si lo desea.',
      restoreMailNone: 'Nadie recibirá un correo.',
      restoreMailOne: '1 invitado avisado de la cancelación recibirá un correo.',
      restoreMail: (count: number) =>
        `${count} invitados avisados de la cancelación recibirán un correo.`,
      cancelMailInviteOff:
        'La invitación está desactivada: su página responde «no disponible» y nadie recibirá un correo. La cancelación se mostrará cuando la reactive.',
      restoreMailInviteOff: 'La invitación está desactivada: nadie recibirá un correo.',
      mailsOff:
        'Los correos a los invitados están desactivados para este evento: nadie recibirá un correo.',
      mailNoRelay: 'Esta instalación no puede enviar correos: nadie recibirá un correo.',
      mailNoStart: 'La invitación no tiene fecha: nadie recibirá un correo.',
      restoreMailBegun: 'La fiesta ya ha empezado: nadie será avisado de que se celebra.',
      mailUnknown: 'No se pudo comprobar cuántos invitados recibirán un correo.',
      restoreConfirm: 'Restablecer la fiesta',
      restoreDone: 'Fiesta restablecida.',
      disable: 'Desactivar',
      disabled:
        'Invitación desactivada. La página responde «no disponible»; al reactivarla vuelve el mismo enlace.',
      enabled: 'Invitación activada. El enlace y el código QR existen.',
      openNote:
        'En cuanto abra la fiesta, aunque sea para probar, la página de la invitación muestra el botón para unirse al muro.',
      formatsLabel: 'Formatos de la invitación',
      tabPrint: 'Tarjeta impresa',
      tabImage: 'Imagen para compartir',
      tabEmail: 'Correo electrónico',
      locked: 'Añada la fecha y active la invitación para compartirla.',
      nonexistentHour:
        'Esa hora no existe ese día en esa zona (cambio a la hora de verano). Elija otra.',
      loadFailed: 'No se pudieron cargar las invitaciones.',
      ownerOnly: 'Solo el propietario del evento escribe la invitación.',
      printFormatLegend: 'Formato',
      printFormatCard: 'Tarjeta A6 · 4 por A4',
      printFormatA5: 'A5 · 2 por A4',
      shortLabel: 'Mensaje en la tarjeta',
      shortCount: (count: number, max: number) => `${count} / ${max}`,
      shortAuto: 'auto',
      /* Spec 46: the circled word of the Cahier Seyès card, and what a card gives up to keep every text at 7 pt. */
      circledLegend: 'Palabra rodeada',
      circledHint:
        'La palabra que el bolígrafo rodea en la tarjeta del cuaderno: una palabra del mensaje corto.',
      circledAuto: 'Automática',
      /* Spec 46 (Ronéo): the stamp's choice. */
      stampLegend: 'Sello',
      stampHint:
        'El sello de la tarjeta Ciclostil. «Gratis» es una afirmación: elíjalo solo si la entrada lo es.',
      /* Spec 46 (Bocal and Cuvée): the eco mode and the collar. */
      ecoLegend: 'Modo eco',
      ecoLabel: 'Imprimir el vichy en trama al 25\u00a0%',
      ecoHint: 'La tapa de vichy sigue siendo legible y el gasto de tinta baja un escalón.',
      collarLegend: 'Collarín',
      collarLine: 'Filete',
      collarFull: 'Lleno',
      collarHint:
        'El collarín de la tarjeta Etiqueta de añada: un simple filete, o una mancha plana de color (tinta alta).',
      degradedDress:
        'Para que todo quepa en 7 pt como mínimo en este diseño, se quita la línea de vestimenta.',
      degradedProgramme:
        'Para que todo quepa en 7 pt como mínimo en este diseño, se quita el programa.',
      degradedWord: 'Para que todo quepa en 7 pt como mínimo en este diseño, se acorta el mensaje.',
      degradedTooLong: 'Este diseño no tiene sitio: acorte el título, el lugar o la dirección.',
      degradedHousehold: (name: string) =>
        `El nombre del hogar «${name}» es demasiado largo para este diseño: acórtelo o elija otro diseño.`,
      shortHint: 'El mensaje completo está en la página de la invitación.',
      shortReset: 'Volver al texto automático',
      printA5Help: 'Para A5, imprima desde Chrome, Edge o Firefox: Safari no puede girar la hoja.',
      photoHint:
        'La foto se queda en este navegador: EventSlide no la envía a ninguna parte, y otro dispositivo no la verá.',
      photoNotKept:
        'No se pudo guardar la foto en este dispositivo: desaparecerá al salir de la página.',
      printButton: 'Imprimir',
      previewLabel: 'Vista previa de la tarjeta',
      printPerHouseholdLegend: 'Tarjetas para los hogares',
      printPerHouseholdFailed: 'No se pudo leer la lista de hogares.',
      printPerHouseholdStale:
        'No se pudo volver a leer la lista de hogares: no se imprimió nada. Compruebe su conexión e inténtelo de nuevo.',
      printHouseholdQrAlt: (name: string) => `Código QR del enlace personal de ${name}`,
      printPerHousehold: 'Una tarjeta por hogar',
      printPerHouseholdHint: (households: number, sheets: number) =>
        `${households} ${households === 1 ? 'tarjeta' : 'tarjetas'} por imprimir, en ${sheets} ${sheets === 1 ? 'hoja' : 'hojas'}. El nombre del hogar está en la tarjeta.`,
      printPerHouseholdPrivacy:
        'El QR de cada tarjeta abre el enlace personal de su hogar: entregue la tarjeta solo a ese hogar. El enlace secreto no está escrito en claro en ninguna parte.',
      printPerHouseholdPreview: 'La vista previa muestra la primera hoja; al imprimir salen todas.',
      printHelp:
        'En la ventana de impresión, elija una escala del 100 % y sin márgenes. La dirección va impresa en la tarjeta: entréguela solo a los invitados que haya elegido.',
      lookTitle: 'La apariencia',
      moreTitle: 'Dirección, mensaje e idioma',
      moreAddress: 'dirección',
      moreMessage: 'mensaje',
      photoNone: 'ninguna',
      photoChosen: 'foto elegida',
      colourMore: 'Más colores',
      colourAll: 'Todos los colores',
      sharePanelTitle: 'Compartir e imprimir',
      entryShareSummary: 'Tarjeta, imagen, correo, página del invitado',
      shareLocked: 'Añada la fecha y active la invitación para poder compartir e imprimir.',
      repliesSummary: (until: string | null, options: number) =>
        `${until === null ? 'Pedidas' : `Pedidas hasta el ${until}`}\u00a0·\u00a0${options} ${options === 1 ? 'opción' : 'opciones'}`,
      fieldProblem: (field: string, message: string) => `${field}: ${message}`,
      practicalTitle: 'Información práctica',
      practicalNone: 'ninguna',
      practicalHint:
        'Lo que los invitados suelen preguntar: qué ponerse, dónde dormir, cómo llegar. Seis bloques como máximo, en el orden que prefiera.',
      practicalAdd: 'Añadir un bloque',
      practicalKinds: {
        dress: 'Vestimenta',
        stay: 'Alojamiento',
        travel: 'Cómo llegar, aparcar',
        kids: 'Niños',
        gifts: 'Lista de regalos, bote',
        other: 'Otro',
      },
      practicalTitleLabel: 'Título del bloque',
      practicalTextLabel: 'Texto',
      practicalUrlLabel: 'Enlace',
      practicalUrlHint: 'Opcional. Una dirección que empiece por https://',
      practicalUp: (name: string) => `Subir «${name}»`,
      practicalDown: (name: string) => `Bajar «${name}»`,
      practicalRemove: (name: string) => `Quitar «${name}»`,
      practicalFull: 'Seis bloques como máximo.',
      practicalWarning:
        'Estos bloques los ve cualquiera que tenga el enlace, aunque la dirección quede reservada a quienes vienen.',
      addressAfterReplyLabel: 'Mostrar la dirección solo a quienes respondan «Voy»',
      addressAfterReplyHint:
        'El nombre del lugar sigue visible. Cuando se cierran las respuestas, la dirección se muestra a todos. El correo y la tarjeta impresa la conservan.',
      addressAfterReplyNeedsReplies: 'Active primero las respuestas de los invitados.',
      repliesUnavailable: 'Ajustes no cargados',
      statusOn: 'Invitación activa',
      statusOff: 'Invitación desactivada',
      statusBarLabel: 'Enlace de la invitación',
      saving: 'Guardando…',
      savedAuto: 'Guardado',
      saveFailed: 'El último cambio no se guardó.',
      saveRetry: 'Reintentar',
      leaveWarning: 'Los cambios de la invitación aún no están guardados. ¿Salir de la página?',
      lockedTitle: 'Su invitación aún no está lista',
      lockedStepDate: 'Añadir la fecha del evento',
      lockedStepActivate: 'Activar la invitación',
      lockedDateFocus: 'Escribir la fecha',
      tabGuest: 'Página del invitado',
      guestStateLegend: 'Momento',
      guestStateUpcoming: 'Antes de la fiesta',
      guestStateJoinable: 'Durante',
      guestStateOver: 'Después',
      guestHelp:
        'Lo que ve un invitado que escanea el código QR o abre el enlace. La misma noche, la página lleva al muro de fotos.',
      guestOpen: 'Abrir la página',
      guestCopy: 'Copiar el enlace',
      guestPreviewLabel: 'Vista previa de la página del invitado',
      previewEnlarge: 'Ver la vista previa en grande',
      previewClose: 'Cerrar la vista previa',
      lookLocked:
        'El diseño, el color y la foto se ajustan aquí en cuanto la invitación esté lista.',
    },
    image: {
      sameLook:
        'El diseño, el color y la foto se ajustan en la pantalla de la tarjeta, en «La apariencia».',
      formatLegend: 'Formato',
      formatSquare: 'Cuadrado',
      formatStory: 'Story',
      addressLegend: 'Dirección en la imagen',
      addressLabel: 'Mostrar la dirección',
      addressHint:
        'Una story la ven todos sus seguidores: sin dirección, solo la verá quien tenga el enlace.',
      textLabel: 'Texto que acompaña la imagen',
      textNote: 'solo esta vez',
      share: 'Compartir',
      download: 'Descargar la imagen',
      copy: 'Copiar el texto',
      rendering: 'Preparando la imagen…',
      copied: 'Texto copiado.',
      copiedBeforeShare:
        'Texto copiado: péguelo bajo la imagen si la aplicación no lo ha recogido.',
      copyFailed: 'No se pudo copiar el texto: selecciónelo en el campo.',
      renderFailed: 'No se pudo crear la imagen en este dispositivo.',
      retry: 'Reintentar',
      revertText: 'Volver al texto automático',
      downloaded: 'Imagen descargada.',
      shareFailed: 'No se pudo compartir: descargue la imagen y envíela desde su teléfono.',
      previewLabel: 'Vista previa de la imagen',
      help: 'En el teléfono, «Compartir» abre WhatsApp, Instagram, Mensajes… con la imagen y el texto. El texto también se copia, por si la aplicación lo olvida.',
      fileName: 'invitacion',
    },
    email: {
      subjectLabel: 'Asunto',
      bodyLabel: 'Mensaje',
      bodyNote: 'solo esta vez',
      counter: (length: number, max: number) =>
        `Enlace mailto: ${length} / ${max} caracteres codificados`,
      counterCut: 'texto cortado, el final remite a la página',
      open: 'Abrir en mi correo',
      copy: 'Copiar el texto',
      copied: 'Texto copiado.',
      copyFailed: 'No se pudo copiar el texto: selecciónelo en el campo.',
      download: 'Descargar la imagen',
      rendering: 'Preparando la imagen…',
      renderFailed: 'No se pudo crear la imagen en este dispositivo.',
      retry: 'Reintentar',
      revertText: 'Volver al texto automático',
      size: (kilobytes: number) => `${kilobytes} KB`,
      bccAdvice:
        'Ponga a sus invitados en copia oculta (CCO) para que no compartan sus direcciones entre sí. EventSlide no envía nada y no guarda ninguna dirección.',
      previewLabel: 'Vista previa del mensaje',
      previewHeader: 'Mensaje nuevo',
      previewTo: 'Para',
      previewToValue: 'usted mismo',
      previewBcc: 'CCO',
      previewBccValue: 'sus invitados',
      attachmentNote: '(si la adjunta)',
      fileName: 'invitacion',
    },
    card: {
      eyebrow: 'Invitación',
      more: 'Todos los detalles en la página de la invitación.',
      link: (link: string) => `Información y muro de fotos: ${link}`,
      entry: 'Entrada: usted',
      hourLabel: 'Hora',
      placeLabel: 'Lugar',
      stubLine: 'Todos los detalles y, esa noche, el muro de fotos.',
      startLabel: 'Inicio',
      endLabel: 'Fin',
      storyTop: 'Está invitado/a',
      /* Spec 46 (Cahier Seyès): the words of the invitation cards. */
      subject: 'Asunto:',
      replyBefore: 'Respuesta antes del',
      noted: 'Para apuntar',
      stampVenez: 'Vengan todos',
      stampFree: 'Gratis',
      programme: 'Programa:',
      forHousehold: 'Para: ',
      /* Spec 46 (Carnet de bal): the programme's title and the last line of the dance card. */
      eveningProgramme: 'El programa de la velada',
      dance: 'Su baile:',
      /* Spec 46 (Bocal and Cuvée): the jar's and the bottle's mentions. */
      jarOccasions:
        'Inauguración, Cumpleaños, Fiesta, Velada, Reunión, Comida, Brunch, Barbacoa, Cena',
      jarDefault: 'Fiesta en casa',
      jarMadeOn: 'Puesto en fiesta el',
      jarEatAt: 'Para consumir sin moderación en',
      jarEatSoon: 'Para consumir sin moderación muy pronto',
      jarAddressSoon: 'la dirección llegará',
      jarContains: 'Contiene: amigos',
      jarContainsMore: 'Contiene: amigos y buen humor',
      jarComposition: 'Composición:',
      jarDress: 'Vestimenta recomendada:',
      jarAdvice: 'Consejo del bote:',
      jarOpen: 'Para abrir sin esperar:',
      cuveeCollar: 'Celebrado en la finca',
      cuveeVintage: 'Añada',
      cuveeAppellation: 'D. O. Fiesta Controlada',
      cuveeContent: 'Contenido en buenos momentos: 100\u00a0%',
      cuveeClean: 'Sin conservantes. Contiene ataques de risa.',
      cuveeTasting: 'Notas de cata:',
      cuveeLater: 'El lugar y la hora llegarán.',
      dress: 'Vestimenta: ',
      replyLink: 'Responder: ',
      detailsLink: 'Detalles: ',
      infos: 'Info y muro de fotos',
      shareIntro: (title: string) => `${title}: está invitado/a.`,
      mailHello: 'Hola,',
      mailIntro: (title: string) => `${title}, y usted está invitado/a.`,
      whenLabel: 'Cuándo',
      whereLabel: 'Dónde',
      mailDetails: 'Todos los detalles y, esa noche, el muro de fotos de la fiesta:',
      mailSubject: (title: string, day: string) => `Invitación: ${title}, ${day}`,
      mailMore: '(más en la página de la invitación)',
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
      title: '¿Vendrá?',
      deadline: (day: string) => `Responda antes del ${day}, por favor.`,
      yes: 'Voy',
      maybe: 'Quizás',
      no: 'No puedo',
      nameLabel: 'Su nombre y apellido',
      namePlaceholder: 'Para que el anfitrión le reconozca',
      howManyLabel: '¿Cuántos serán?',
      howManyHint: (max: number) => `usted incluido, ${max} como máximo`,
      adults: 'Adultos',
      people: 'Personas',
      kids: 'Niños',
      kidsHint: 'menores de 12 años',
      less: 'Menos',
      more: 'Más',
      dietLabel: 'Alergias o dieta',
      dietHint: 'opcional, solo lo ve el anfitrión',
      dietPlaceholder: 'P. ej. sin gluten',
      messageLabel: 'Unas palabras para el anfitrión',
      optional: 'opcional',
      send: 'Enviar mi respuesta',
      save: 'Guardar mis cambios',
      cancel: 'Cancelar',
      notice:
        'Su respuesta solo la ve el anfitrión. Se borra como máximo dos meses después de la fiesta (o después del último cambio de su fecha, si es posterior). Puede cambiarla o borrarla con su enlace.',
      showNameLabel: 'Mostrar mi nombre de pila a los demás invitados',
      mailLabel: 'Recibir mi enlace y las novedades de la fiesta por correo',
      mailAddressLabel: 'Su dirección de correo',
      mailHint:
        'Le enviamos enseguida un correo con su enlace. El anfitrión nunca ve su dirección, y cada correo permite no recibir más con un clic.',
      mailHeld: (masked: string) => `Los correos de esta fiesta van a ${masked}.`,
      mailChangeLabel: 'Otra dirección',
      mailStopLabel: 'No recibir más correos de esta fiesta',
      recoverAsk: '¿Ya ha respondido? Recibir mi enlace',
      recoverLabel: 'La dirección de correo que dio con su respuesta',
      recoverSend: 'Recibir mi enlace',
      recoverDone: 'Si esta dirección se dio con una respuesta, sale un correo.',
      recoverBusy: 'Demasiadas solicitudes por ahora. Inténtelo más tarde.',
      recoverFailed: 'No se pudo enviar la solicitud. Inténtelo de nuevo.',
      recoverExpired: 'Este enlace ya no es válido. Pida uno nuevo.',
      recoverOpenFailed: 'No se pudo abrir el enlace: falló la conexión. Inténtelo de nuevo.',
      recoverRetry: 'Reintentar',
      recoverEmpty: 'Escriba la dirección que dio con su respuesta.',
      mailSent: (masked: string) => `Un correo con su enlace va de camino a ${masked}.`,
      noticeNames:
        'Su respuesta la ve el anfitrión. Solo su nombre de pila (la primera palabra de su nombre) puede mostrarse a cualquiera que tenga el enlace de la invitación, si marca la casilla. Se borra como máximo dos meses después de la fiesta (o después del último cambio de su fecha, si es posterior). Puede cambiarla o borrarla con su enlace.',
      noticeCount:
        'Su respuesta la ve el anfitrión. El número de personas que vienen se muestra a cualquiera que tenga el enlace de la invitación. Se borra como máximo dos meses después de la fiesta (o después del último cambio de su fecha, si es posterior). Puede cambiarla o borrarla con su enlace.',
      showNameShown: (first: string) => `Se mostrará: «${first}» (la primera palabra de su nombre)`,
      recapShowName: 'Su nombre se muestra a los demás invitados',
      doneYes: (first: string) => `Anotado, ${first}`,
      doneMaybe: 'Anotado: quizás',
      doneNo: (first: string) => `Qué pena, ${first}`,
      maybeSub: 'El anfitrión cuenta con una respuesta firme antes de la fiesta.',
      noSub:
        'El anfitrión ha recibido su respuesta. Puede cambiar de opinión mientras las respuestas estén abiertas.',
      recapYes: 'Viene',
      recapMaybe: 'Quizás',
      person: { one: 'persona', other: 'personas' },
      child: { one: 'niño', other: 'niños' },
      recapKids: (count: number, label: string) => `de ellas ${count} ${label}`,
      proofCountOne: '1 persona ha dicho que sí',
      proofCount: (count: number) => `${count} personas han dicho que sí`,
      proofNameOne: (name: string) => `${name} viene`,
      proofNames: (names: string) => `${names} vienen`,
      proofNamesAndOne: (names: string) => `${names} y 1 más vienen`,
      proofNamesAndMany: (names: string, others: number) => `${names} y ${others} más vienen`,
      recapNo: 'No viene',
      recapDiet: (diet: string) => `Dieta: ${diet}`,
      recapMessage: (message: string) => `Sus palabras: ${message}`,
      edit: 'Cambiar mi respuesta',
      delete: 'Borrar mi respuesta',
      deleteAsk: '¿Borrar mi respuesta?',
      deleteSub:
        'El anfitrión dejará de verla. Podrá responder de nuevo mientras las respuestas estén abiertas.',
      deleteYes: 'Sí, borrar',
      deleted: 'Su respuesta se ha borrado.',
      linkTitle: 'Para cambiarla desde otro dispositivo',
      copy: 'Copiar',
      copied: 'Enlace copiado',
      closedTitle: 'Las respuestas están cerradas',
      closedSub: '¿Un cambio? Avise al anfitrión directamente.',
      earlier: (summary: string) => `Había respondido: ${summary}`,
      failed: 'No se ha podido enviar su respuesta. Compruebe su conexión e inténtelo de nuevo.',
      busy: 'Mucha gente está respondiendo ahora. Inténtelo de nuevo en un momento.',
      householdGreeting: (name: string) => `Hola ${name}`,
      householdPlaces: (n: number) =>
        n === 1 ? 'Una plaza reservada para usted' : `${n} plazas reservadas para usted`,
      householdFailed:
        'No se pudo leer el enlace de su hogar. Compruebe su conexión e inténtelo de nuevo.',
      householdRetry: 'Reintentar',
      householdIncomplete:
        'Este enlace de hogar está incompleto: seguramente se cortó por el camino. Cópielo entero, o pídaselo al organizador.',
      householdNotYours: '¿No es su hogar?',
      replyNotYours: '¿No es su respuesta?',
      olderReply: (name: string) =>
        `Este dispositivo también guarda una respuesta con el nombre «${name}».`,
      olderReplyDelete: 'Eliminar esta respuesta',
      householdGone:
        'Este enlace de hogar ya no funciona. Pida uno nuevo al organizador, o responda más abajo.',
      forgotten: 'Este dispositivo ya no encuentra su respuesta: se borró o el enlace cambió.',
      companionsLabel: 'Nombres de quienes vienen con usted',
      companionLabel: (n: number) => `Acompañante ${n}`,
      companionPlaceholder: 'Nombre',
      you: 'Usted',
      personLabel: (n: number) => `Persona ${n}`,
      peopleLabel: 'Nombres y menús',
      firstNameLabel: 'Su nombre',
      householdNameHint: (name: string) => `Sin nombre, la respuesta va a nombre de ${name}.`,
      mealPick: 'Elegir un menú',
      myMeal: 'Su menú',
      mealsLabel: 'Menús',
      mealFor: (who: string) => `Menú de ${who}`,
      personFallback: (n: number) => `Persona ${n}`,
      answerPick: 'Elegir',
      recapCompanions: (names: string) => `Con usted: ${names}`,
      recapMeals: (meals: string) => `Menús: ${meals}`,
      recapAnswer: (label: string, value: string) => `${label}: ${value}`,
      recapAsked: (question: string, value: string) => `${question} ${value}`,
      momentsLabel: '¿A qué momentos vendrá?',
      momentsHint: 'al menos uno',
      recapMoments: (moments: string) => `Momentos: ${moments}`,
      momentsGone: 'El momento que eligió ya no existe: elija uno.',
      fullTitle: 'Está completo',
      fullSub:
        'Ya no quedan plazas. Puede apuntarse a la lista de espera: el anfitrión le avisa si se libera una.',
      waitlistJoin: 'Apuntarme a la lista de espera',
      doneWaitlist: 'Está en la lista de espera',
      waitlistSub:
        'El anfitrión le avisa si se libera una plaza. Puede cambiar de opinión mientras las respuestas estén abiertas.',
      recapWaitlist: 'En la lista de espera',
      limitedPlaces: 'Las plazas son limitadas.',
      stayWaitlist: 'Sigue en la lista de espera hasta que el anfitrión le haga pasar.',
      stayWaitlistChoice: 'Seguir en la lista de espera',
      trap: 'Deje este campo vacío',
      tooLarge: 'Su respuesta es demasiado larga para enviarla. Acorte sus textos.',
    },
    host: {
      absentNote: 'Dejar que quien no puede venir escriba un mensaje en el libro de visitas',
      absentNoteHint:
        'Un invitado que responde que no puede dejar un mensaje, que pasa por la moderación del libro de visitas. El libro de visitas debe estar abierto.',
      title: 'Respuestas de los invitados',
      stateOff: 'No se piden',
      stateOpen: 'Se piden',
      stateClosed: 'Cerradas',
      needsInvite:
        'Guarde primero la invitación (título y fecha): las respuestas se piden en su página.',
      askLabel: 'Pedir una respuesta',
      askHint: 'El bloque «¿Vendrá?» aparece en la página de la invitación.',
      deadlineLabel: 'Fecha límite',
      deadlineHint:
        'Se muestra a los invitados. Las respuestas siguen abiertas hasta el final de ese día y luego se cierran: cambie la fecha para reabrirlas.',
      deadlineClear: 'Quitar la fecha límite',
      closeAction: 'Cerrar las respuestas',
      reopenAction: 'Reabrir las respuestas',
      closedNote: 'Cerradas: la página de la invitación dice «Las respuestas están cerradas».',
      closesOn: (date: string) =>
        `Sin fecha límite, las respuestas se cierran al empezar la fiesta, el ${date}.`,
      erasedOn: (date: string) => `Las respuestas se borrarán el ${date}.`,
      offNote: 'Los invitados ven la tarjeta sin formulario de respuesta.',
      presetPartyNote: 'quizá, número de personas',
      presetWeddingNote: 'menús, nombres',
      presetCustomNote: 'sus ajustes',
      essentialsTitle: 'Lo esencial',
      moreOptionsTitle: 'Más opciones',
      groupMeals: 'Comida y acompañantes',
      groupPlaces: 'Plazas y visibilidad',
      groupAbsent: 'Mensaje de los ausentes',
      groupData: 'Sus datos y los de los invitados',
      summaryCompanions: 'nombres',
      summaryMeals: (count: number) => `${count} menús`,
      summaryNone: 'no',
      summaryOneMoment: 'solo uno',
      summaryNoLimit: 'sin límite',
      summaryPlaces: (count: number) => `${count} ${count === 1 ? 'plaza' : 'plazas'}`,
      summaryNothingShown: 'nada visible',
      summaryCountShown: 'número visible',
      summaryNamesShown: 'nombres visibles',
      summaryYes: 'sí',
      summaryNo: 'no',
      summaryMore: 'saber más',
      presetLabel: 'Tipo de fiesta',
      presetParty: 'Fiesta',
      presetWedding: 'Boda',
      presetCustom: 'A medida',
      presetHint:
        'Una boda no ofrece «Quizás», acepta 6 personas por respuesta y pide el nombre de los acompañantes; una fiesta, lo contrario.',
      maybeLabel: 'Ofrecer «Quizás»',
      maybeHint: 'Práctico para un cumpleaños, a menudo se quita para una boda.',
      sizeLabel: 'Número de personas',
      sizeHint: 'El invitado dice cuántos vienen, él incluido.',
      sizeMax: 'Como máximo',
      sizeUnit: 'por respuesta',
      sizeRange: (min: number, max: number) => `Entre ${min} y ${max}`,
      kidsLabel: 'Contar los niños aparte',
      kidsHint: 'Útil para el catering y los menús infantiles.',
      dietLabel: 'Alergias y dietas',
      dietHint:
        'Texto libre opcional. Dato de salud: solo lo ve usted, se borra con las respuestas.',
      saving: 'Guardando…',
      saved: 'Guardado',
      retry: 'Reintentar',
      loadFailed: 'No se han podido cargar los ajustes de las respuestas.',
      fewTitle: 'Por qué se exige tan poco',
      few: 'El nombre y la respuesta bastan. Cada campo de más pierde respuestas: las preguntas vienen después del «sí», en la misma pantalla.',
      noContactTitle: 'Sin dirección, sin número',
      noContact:
        'EventSlide no envía correos ni SMS. El invitado guarda su enlace privado; el recordatorio lo envía usted desde sus propias aplicaciones.',
      erasedTitle: 'Borradas tras la fiesta',
      erased:
        'Las respuestas desaparecen 30 días después de cerrar la velada, o 60 días después de su inicio (o después del último cambio de su fecha, si es posterior). Expórtelas antes.',
      previewName: 'Camille',
      archived: 'El evento está archivado: los ajustes ya no pueden cambiar.',
      openUntil: (day: string) => `Respuestas abiertas hasta el ${day}, incluido.`,
      closedByDate: 'Cerradas por la fecha límite: cámbiela para reabrir las respuestas.',
      reopenNeedsDate: 'La fecha límite ha pasado: cámbiela para poder reabrir.',
      stateFull: 'Completo',
      companionsLabel: 'Nombres de los acompañantes',
      companionsHint: 'El invitado anota el nombre de cada persona que viene con él.',
      companionsNeedSize:
        'Los nombres se piden por cada persona además del invitado: active también el número de personas.',
      visibilityLabel: 'Quién viene',
      visibilityHint:
        'Lo que la página de la invitación dice de las respuestas, a cualquiera que tenga el enlace. Nunca los «no», los «quizás», las notas ni las dietas. En una fiesta pequeña, el número puede revelar la respuesta de una sola persona. Salir de «nombres» retira las casillas marcadas: los invitados tendrán que marcar de nuevo.',
      visibilityOff: 'Nada',
      visibilityCount: 'El número de personas que vienen',
      visibilityNames: 'El número y los nombres de quienes aceptan',
      mealsLabel: 'Menús a elegir',
      mealsHint: 'Un menú por persona, solo para quienes vienen.',
      mealsOptionsLabel: 'Los menús',
      mealsOptionsHint: 'Uno por línea, de 2 a 6.',
      questionsTitle: 'Sus preguntas',
      questionsHint:
        'Tres como máximo, para quienes responden «sí» o «quizás». Quitar una pregunta no borra las respuestas ya dadas.',
      questionAdd: 'Añadir una pregunta',
      questionLabelLabel: 'La pregunta',
      questionKindLabel: 'Tipo de respuesta',
      questionKindText: 'Texto libre',
      questionKindChoice: 'Opciones',
      questionOptionsLabel: 'Las opciones',
      questionOptionsHint: 'Una por línea, de 2 a 6.',
      questionRemove: (label: string) => `Quitar la pregunta «${label}»`,
      questionConfirm: 'Añadir la pregunta',
      questionsFull: 'Tres preguntas como máximo.',
      momentsTitle: 'Varios momentos',
      momentsHint:
        'Por ejemplo un brunch y una velada. Cuatro como máximo. Cada invitado marca los momentos a los que irá; un hogar puede estar invitado solo a algunos. Quitar un momento borra las elecciones de los invitados para ese momento.',
      momentAdd: 'Añadir un momento',
      momentLabelLabel: (n: number) => `Momento ${n}`,
      momentPlaceholder: 'Ej. Brunch del domingo',
      momentRemove: (label: string) => `Quitar el momento «${label}»`,
      momentsFull: 'Cuatro momentos como máximo.',
      momentRemoveTitle: (label: string) => `¿Quitar el momento «${label}»?`,
      momentRemoveBody: (count: number) =>
        count === 0
          ? 'Ninguna respuesta ha elegido este momento. Para corregir un nombre, cambie el nombre del momento en lugar de quitarlo.'
          : `${count} ${count === 1 ? 'respuesta ha elegido' : 'respuestas han elegido'} este momento y perderán esa elección. Para corregir un nombre, cambie el nombre del momento en lugar de quitarlo.`,
      momentRemoveUnknown:
        'Las respuestas ya dadas perderán la elección de este momento. Para corregir un nombre, cambie el nombre del momento en lugar de quitarlo.',
      momentRemoveYes: 'Quitar el momento',
      momentDayLabel: 'Día',
      momentDaySame: 'El día de la fiesta',
      momentDayAfter: (n: number) => (n === 1 ? 'Al día siguiente' : `${n} días después`),
      momentTimeLabel: 'Hora',
      momentPlaceLabel: 'Lugar',
      momentPlaceHint: 'El nombre del lugar, visible para todos los invitados.',
      capacityLabel: 'Plazas limitadas',
      capacityHint:
        'Por encima del número de personas fijado, un «sí» pasa a la lista de espera y usted lo promueve a mano. Lo que anota usted mismo no tiene límite.',
      capacityField: 'Personas como máximo',
      capacityFieldHint: 'de 1 a 2000, niños incluidos',
      presetConfirmTitle: '¿Sustituir sus ajustes?',
      presetConfirm: (kind: string) =>
        `Sus opciones de «Quizás», número de personas, niños y nombres de acompañantes serán sustituidas por las de ${kind}.`,
      presetConfirmYes: 'Sustituir',
      presetKindParty: 'una fiesta',
      presetKindWedding: 'una boda',
    },
    /** The host's replies page (spec 30, lot 1). */
    absent: {
      offer: 'Dejar un mensaje en el libro de visitas',
      title: 'Un mensaje en el libro de visitas',
      hint: 'Su mensaje lleva su nombre de pila y pasa por la moderación del evento antes de ser leído.',
      label: 'Su mensaje',
      signatureLabel: 'Firma',
      signatureHint:
        'Su nombre de pila, que puede cambiar. Vacíe el campo para firmar «Un invitado que no pudo venir».',
      anonymous: 'Un invitado que no pudo venir',
      send: 'Enviar mi mensaje',
      sent: 'Gracias, su mensaje está enviado.',
      sentSub: 'El organizador lo leerá.',
      unavailable: 'El libro de visitas no acepta mensajes por el momento.',
      already: 'Ya ha dejado un mensaje.',
    },
    digest: {
      label: 'Recibir un resumen por correo (como máximo uno al día)',
      hint: 'Solo cifras, nunca el nombre de un invitado.',
      offByAccount: 'Ha desactivado los correos de las respuestas en Seguridad y correos.',
      failed: 'No se pudo guardar la elección. Inténtelo de nuevo en un momento.',
    },
    push: {
      // What the service worker shows (it has no locale table of its own: `lib/push/pushNotice.ts` holds the
      // same words, and a test holds the two together).
      noticeOne: 'Una respuesta nueva',
      noticeMany: (count: number) => `${count} respuestas nuevas`,
      noticeSome: 'Respuestas nuevas',
      label: 'Notificación del navegador',
      hint: 'Este navegador le avisa cuando llegan respuestas, sin decir quién ha respondido ni qué.',
      unsupported: 'Este navegador no puede mostrar notificaciones.',
      addToHomeScreen:
        'En iPhone, añada primero EventSlide a la pantalla de inicio y ábralo desde su icono: las notificaciones solo existen en la aplicación instalada.',
      denied:
        'Las notificaciones están bloqueadas para este sitio: permítalas en los ajustes del navegador y vuelva aquí.',
      failed: 'No se ha podido activar la notificación. Inténtelo de nuevo en un momento.',
      offFailed: 'No se ha podido desactivar la notificación. Inténtelo de nuevo en un momento.',
    },
    list: {
      crumb: 'Respuestas',
      title: 'Respuestas',
      loadFailed: 'No se pudieron cargar las respuestas.',
      retry: 'Reintentar',
      settings: 'Ajustes',
      reply: { one: 'respuesta', other: 'respuestas', zero: 'respuestas' },
      person: { one: 'persona', other: 'personas', zero: 'personas' },
      adult: { one: 'adulto', other: 'adultos', zero: 'adultos' },
      child: { one: 'niño', other: 'niños', zero: 'niños' },
      expected: {
        one: 'persona esperada',
        other: 'personas esperadas',
        zero: 'personas esperadas',
      },
      line: { one: 'fila', other: 'filas', zero: 'filas' },
      menuNew: { one: 'respuesta nueva', other: 'respuestas nuevas', zero: 'respuestas nuevas' },
      deadlineSub: (d: string) => `fecha límite el ${d}`,
      closedSub: 'respuestas cerradas',
      tilesLabel: 'Las cifras',
      tileYes: 'Vienen',
      tileMaybe: 'Quizás',
      tileNo: 'No vienen',
      tileMaybeDetail: (replies: string, people: string) => `${replies} · ${people}`,
      adultsKids: (a: string, k: string) => `${a}, ${k}`,
      barSummary: (parts: string) => `Reparto de las respuestas: ${parts}`,
      legendItem: (label: string, count: number, unit: string) => `${label}: ${count} ${unit}`,
      barUpTo: (n: number) => `, hasta ${n} con los «quizás»`,
      tabsLabel: 'Filtrar las respuestas',
      tabAll: 'Todas',
      tabYes: 'Vienen',
      tabMaybe: 'Quizás',
      tabNo: 'No vienen',
      searchLabel: 'Buscar un nombre',
      add: 'Añadir una respuesta',
      export: 'Exportar (hoja de cálculo)',
      colName: 'Nombre',
      colAnswer: 'Respuesta',
      colPeople: 'Pers.',
      colDiet: 'Dieta',
      colCompanions: 'Con',
      colMeals: 'Menús',
      colMessage: 'Nota',
      colReceived: 'Recibida',
      answerYes: 'Viene',
      answerMaybe: 'Quizás',
      answerNo: 'No viene',
      answerWaitlist: 'Lista de espera',
      none: '—',
      peopleKids: (a: number, k: number) => `${a} + ${k} niños`,
      mealCount: (meal: string, count: number) => `${meal} × ${count}`,
      showMore: (n: number) => `Mostrar las ${n} restantes`,
      rowsOf: (s: number, t: number) => `${s} de ${t}.`,
      rowsAll: (n: number, w: string) =>
        `${n} ${w}. ¿Una respuesta recibida por teléfono o en persona? «Añadir una respuesta» sobre la tabla.`,
      noneHere: 'Ninguna respuesta aquí.',
      emptyTitle: 'Aún no hay respuestas',
      emptyBody:
        'Las respuestas aparecen aquí en cuanto sus invitados contestan, sin recargar la página.',
      emptyOff: 'Todavía no pide respuestas. Actívelas en los ajustes de la invitación.',
      detailPeople: 'Personas',
      detailDiet: 'Dieta',
      detailCompanions: 'Acompañantes',
      detailMeals: 'Menús',
      detailShowName: 'Nombre mostrado a los invitados',
      detailYes: 'Sí',
      detailMessage: 'Nota',
      detailReceived: 'Recibida',
      sourceOpen: 'enlace común',
      sourceHost: 'introducida por usted',
      sourceHousehold: 'enlace del hogar',
      receivedVia: (d: string, s: string) => `${d} · ${s}`,
      edit: 'Editar',
      remove: 'Eliminar',
      deleteNote:
        'Eliminar sirve para duplicados y respuestas de broma: el enlace común no identifica a nadie. El enlace privado del invitado deja entonces de funcionar.',
      closeDetail: 'Cerrar',
      formAddTitle: 'Añadir una respuesta',
      formEditTitle: 'Editar la respuesta',
      formHint:
        'El mismo formulario del invitado, rellenado por usted: para una respuesta recibida por teléfono o en persona. Los límites de plazas no le afectan.',
      formName: 'Nombre',
      formAnswer: 'Respuesta',
      formAdults: 'Adultos',
      formKids: 'Niños',
      formDiet: 'Dieta o alergia',
      formCompanion: (n: number) => `Acompañante ${n}`,
      formMeal: (who: string) => `Menú de ${who}`,
      formQuestionNone: '—',
      formMessage: 'Nota',
      formSave: 'Guardar',
      formSaving: 'Guardando…',
      deleteTitle: (n: string) => `¿Eliminar la respuesta de ${n}?`,
      deleteBody: 'Desaparece de la lista y de las cifras. Esta acción es definitiva.',
      deleteYes: 'Eliminar',
      latestTitle: 'Últimas respuestas',
      latestYes: (n: string) => `${n} viene`,
      latestYesMany: (n: string, p: number) => `${n} viene con ${p} personas`,
      latestMaybe: (n: string) => `${n} quizás venga`,
      latestNo: (n: string) => `${n} no viene`,
      notifyTitle: 'Recibir avisos',
      notifyApp: 'Indicador en la app',
      notifyAppHint:
        'El número de respuestas nuevas, en la entrada «Respuestas» del menú del evento.',
      notifyLive: 'Tabla en directo',
      notifyLiveHint: 'Mientras está abierta, se actualiza sola con cada respuesta.',
      notifyNoEmail: 'La instancia no envía correos a los invitados.',
      mailToggleLabel: 'Ofrecer a los invitados recibir correos',
      mailToggleHint:
        'Aparece una casilla en el formulario de respuesta. Usted nunca ve las direcciones, solo cuántos invitados han dado una.',
      mailCountNone: 'Ningún invitado ha pedido recibir las novedades por correo.',
      mailCountOne: '1 invitado recibirá las novedades por correo.',
      mailCount: (count: number) => `${count} invitados recibirán las novedades por correo.`,
      mailUnsentOne: '1 correo a un invitado no pudo enviarse a tiempo.',
      mailUnsent: (count: number) => `${count} correos a invitados no pudieron enviarse a tiempo.`,
      mailIcon: 'Recibirá correos',
      mailFailed: 'No se ha podido guardar la elección. Inténtelo de nuevo en un momento.',
      catererTitle: 'Catering',
      catererHint: 'Lo que hay que decirle: quienes vienen, sin los «quizás».',
      catererAdults: 'Adultos',
      catererKids: 'Niños',
      catererMaybe: 'Quizás (no contados)',
      catererMeals: 'Menús',
      catererNoMeals: 'Aún no se ha elegido ningún menú.',
      catererDiets: 'Dietas y alergias',
      catererPrivate: 'Datos de salud: solo los ve usted, nunca en la página de los invitados.',
      catererExport: 'Exportar para el catering (CSV)',
      catererPrint: 'Imprimir la lista',
      printTitle: (event: string) => `Invitados que vienen · ${event}`,
      printConfidential: 'Documento confidencial: contiene dietas.',
      printTotals: (adults: number, kids: number) => `Adultos: ${adults} · Niños: ${kids}`,
      printPeople: (n: number) => `Personas: ${n}`,
      colMoments: 'Momentos',
      detailMoments: 'Momentos',
      formMoments: 'Momentos',
      momentsTitle: 'Por momento',
      momentLine: (label: string, yes: string, maybe: string | null) =>
        `${label}: ${yes}${maybe === null ? '' : ` (+ ${maybe} con «quizás»)`}`,
      catererMoments: 'Por momento',
      printMoments: 'Momentos',
      momentNoneLine: (people: string) => `Sin momento: ${people}`,
      formMomentsHint: 'al menos uno, para quienes vienen',
      tabWaitlist: 'Lista de espera',
      tileWaitlist: 'Lista de espera',
      promote: 'Promover',
      detailWaitlistHint: 'En la lista de espera: esta respuesta no cuenta en las plazas.',
      promoteOver: (capacity: number) => `Esta promoción supera la capacidad de ${capacity}.`,
      promoteAnyway: 'Promover de todos modos',
      promoteMail: 'Confirmar y avisar por correo',
      promoteMailAnyway: 'Confirmar de todos modos y avisar por correo',
      promoteMailHeld:
        'El correo al invitado saldrá en cuanto el límite de envíos del día lo permita.',
      promoteMailUnsent:
        'No se pudo enviar el correo al invitado. La respuesta queda confirmada igualmente.',
      overCapacity: (capacity: number) => `por encima de la capacidad de ${capacity}`,
      waitlistOrderHint: 'De la más antigua a la más reciente: promueva en este orden.',
      tileNoReply: 'Sin respuesta',
      tileNoReplyDetail: (households: string, places: number) => `${households} · ${places} plazas`,
      household: { one: 'hogar', other: 'hogares', zero: 'hogares' },
      guests: 'Lista de invitados',
      detailHousehold: 'Hogar',
      detailHouseholdNone: 'Ningún hogar',
      detailHouseholdHint: 'Archive esta respuesta bajo un hogar de su lista.',
      detailHouseholdFile: 'Asociar',
      detailHouseholdUnfile: 'Separar',
    },
    households: {
      title: 'Lista de invitados',
      backToReplies: 'Respuestas',
      intro:
        'Opcional. Anote sus hogares (un nombre y un número de plazas, nunca un correo ni un teléfono). Cada hogar recibe su enlace personal. EventSlide no envía nada: usted recuerda desde sus propias aplicaciones.',
      loadFailed: 'No se pudo cargar la lista.',
      retry: 'Reintentar',
      summary: (households: number, places: number) =>
        `${households} ${households === 1 ? 'hogar' : 'hogares'} · ${places} ${places === 1 ? 'plaza' : 'plazas'}`,
      filtersLabel: 'Filtrar la lista',
      filterAll: 'Todos',
      filterPending: 'Sin respuesta',
      filterAnswered: 'Han respondido',
      searchLabel: 'Buscar un hogar',
      add: 'Añadir un hogar',
      importList: 'Pegar una lista',
      remindAll: (n: number) => `Recordar a los ${n} sin respuesta`,
      colMoments: 'Momentos',
      momentsAll: 'Todos',
      formMoments: 'Momentos invitados',
      formMomentsHint: 'Por defecto, un hogar está invitado a todos los momentos.',
      colHousehold: 'Hogar',
      colPlaces: 'Plazas',
      colStatus: 'Respuesta',
      colLink: 'Enlace personal',
      statusPending: 'Sin respuesta',
      statusReminded: (date: string) => `Recordado el ${date}`,
      statusYes: (people: number) => `Viene · ${people}`,
      statusMaybe: (people: number) => `Quizás · ${people}`,
      statusNo: 'No viene',
      statusWaitlist: 'Lista de espera',
      copyLink: 'Copiar el enlace',
      linkCopied: 'Enlace copiado.',
      copyFailed: (link: string) => `La copia no funcionó. Copie el enlace a mano: ${link}`,
      edit: 'Modificar',
      remove: 'Eliminar',
      rotate: 'Cambiar el enlace',
      moreFor: (name: string) => `Más acciones para ${name}`,
      viewReply: 'Ver la respuesta',
      noneHere: 'Ningún hogar aquí.',
      emptyTitle: 'Todavía ningún hogar',
      emptyBody:
        'Añada un hogar, o pegue su lista de una vez: una línea por hogar, «Familia Martin ; 4».',
      noInvite: 'Guarde primero la invitación: el enlace de cada hogar depende de ella.',
      noInviteLink: 'Abrir la invitación',
      formAddTitle: 'Añadir un hogar',
      formEditTitle: 'Modificar el hogar',
      formHint: 'Un nombre y el número de plazas que reserva para él. Nada más.',
      formName: 'Nombre del hogar',
      formNamePlaceholder: 'Ej. Familia Martin',
      formPlaces: 'Plazas',
      formPlacesHint: 'de 1 a 10',
      formSave: 'Guardar',
      formSaving: 'Guardando…',
      importTitle: 'Pegar una lista',
      importHint:
        'Una línea por hogar: «Familia Martin ; 4». Una lista copiada de una hoja de cálculo también sirve (el nombre, un tabulador, las plazas). Sin número, un hogar tiene una plaza. 300 líneas como máximo.',
      importLabel: 'Su lista',
      importPlaceholder: 'Familia Martin ; 4\nLea Durand ; 2',
      importSubmit: 'Añadir estos hogares',
      importSending: 'Añadiendo…',
      importDone: (n: number) => (n === 1 ? '1 hogar añadido.' : `${n} hogares añadidos.`),
      importNothing: 'Ningún hogar que añadir.',
      importSkippedTitle: 'Líneas descartadas',
      importSkippedLine: (line: number, reason: string) => `Línea ${line}: ${reason}`,
      importReasons: {
        name: 'nombre vacío o de más de 80 caracteres',
        places: 'las plazas deben escribirse con un número de 1 a 10',
        duplicate: 'nombre ya presente en la lista',
      },
      importClose: 'Cerrar',
      deleteTitle: (name: string) => `¿Eliminar «${name}»?`,
      deleteBody:
        'El hogar sale de la lista y su enlace deja de funcionar. Su respuesta, si dio una, se conserva entre las respuestas.',
      deleteYes: 'Eliminar el hogar',
      rotateTitle: (name: string) => `¿Cambiar el enlace de «${name}»?`,
      rotateBody:
        'El enlace antiguo, y una tarjeta impresa con él, deja de funcionar enseguida. La respuesta del hogar se conserva.',
      rotateYes: 'Cambiar el enlace',
      reminderTitle: 'Recordatorio guiado',
      reminderClose: 'Cerrar el recordatorio',
      reminderProgress: (i: number, n: number) => `${i} de ${n} sin respuesta`,
      reminderMessageLabel: 'Mensaje',
      reminderEditable: 'editable',
      reminderWhatsapp: 'WhatsApp',
      reminderSms: 'SMS',
      reminderEmail: 'Correo',
      reminderCopy: 'Copiar',
      reminderCopied: 'Mensaje copiado.',
      reminderPrevious: 'Anterior',
      reminderNext: 'Siguiente',
      reminderNote:
        'WhatsApp, SMS y correo se abren con el mensaje listo: usted elige el contacto en su aplicación. EventSlide no conoce ningún número ni dirección.',
      reminderArchived: 'El evento está archivado: ya no se pueden enviar recordatorios.',
      reminderLoading: 'Cargando la invitación…',
      reminderInviteFailed: 'No se pudo leer la invitación.',
      reminderNoteMarked: 'La nota «recordado» se guarda en cuanto hace clic en un canal.',
      reminderAllDone: 'Todos han respondido.',
      reminderNoLink: 'Guarde primero la invitación: sin enlace no hay nada que enviar.',
      reminderNoteFailed: 'No se pudo guardar la nota «recordado».',
      reminderSubject: (title: string) => `Pequeño recordatorio: ${title}`,
      reminderMessage: (
        name: string,
        title: string,
        deadline: string | null,
        link: string | null,
      ) =>
        `Hola ${name}, un pequeño recordatorio: ${title}. ¿Pueden decirnos si vienen${deadline === null ? '' : ` antes del ${deadline}`}? Bastan dos clics:${link === null ? '' : `\n${link}`}`,
    },
  },

  /** The evening’s one date (spec 54): the form of the settings and of the invitation. */
  eveningDate: {
    dayLabel: 'Fecha del evento',
    timeLabel: 'Hora',
    endLabel: 'Fin',
    zone: (zone: string) => `Zona horaria: ${zone}`,
    zoneChange: 'cambiar de zona horaria',
    zoneLabel: 'Zona horaria',
    zoneHint: 'La del lugar de la fiesta. Las horas escritas no cambian al cambiarla.',
    save: 'Guardar la fecha',
    saveAndTell: (n: number) =>
      n === 1 ? 'Guardar y avisar a 1 invitado' : `Guardar y avisar a ${n} invitados`,
    saved: 'La fecha se ha guardado.',
    willMail: (n: number) =>
      n === 1
        ? 'El invitado que respondió y dejó su correo recibirá «La invitación ha cambiado», unas dos horas después de guardar.'
        : `Los ${n} invitados que respondieron y dejaron su correo recibirán «La invitación ha cambiado», unas dos horas después de guardar.`,
    capReached:
      'Ya se han enviado tres correos de cambio: no se avisará a sus invitados. La página de la invitación mostrará la nueva fecha.',
    nobodyPage:
      'No se avisará a nadie por correo. La página de la invitación mostrará la nueva fecha.',
    nobody: 'No se avisará a nadie por correo.',
    pastDate: 'Esta fecha ya ha pasado: no se avisará a nadie por correo.',
    willMailLater: (n: number, when: string) =>
      n === 1
        ? `El invitado que respondió dejando su correo recibirá «La invitación ha cambiado» a partir del ${when}.`
        : `Los ${n} invitados que respondieron dejando su correo recibirán «La invitación ha cambiado» a partir del ${when}.`,
    tooClose:
      'La fiesta está demasiado cerca: el correo no llegaría a tiempo, así que no se avisará a nadie.',
    noticeUnknown: 'No es posible saber si se avisará a sus invitados por correo.',
    openStays: (when: string) =>
      `La apertura sigue programada para el ${when}. No sigue la fecha del evento.`,
    closeStays: (when: string) =>
      `El final sigue programado para el ${when}. No sigue la fecha del evento.`,
    deadlineClosed: (day: string) =>
      `Las respuestas están cerradas desde la fecha límite, el ${day}. Cambiar la fecha no las vuelve a abrir.`,
    deadlineAfter: (day: string) =>
      `La fecha límite de respuesta, el ${day}, no se mueve. Ya no es anterior a la fiesta: las respuestas se cerrarán al empezar la fiesta.`,
    deadlineStays: (day: string) => `La fecha límite de respuesta sigue siendo el ${day}.`,
    seeReplies: 'Ver las respuestas',
    removeWhileOn: 'La invitación está activada: desactívela antes de quitar la fecha.',
    leaveWarning: 'La fecha del evento no está guardada. ¿Salir de la página?',
    noDate: 'Sin fecha',
  },

  /* The preparation checklist of a draft (spec 38). */
  preparation: {
    title: 'Preparar la velada',
    eyebrowLate: 'Es la hora',
    next: 'Siguiente paso',
    continue: 'Continuar',
    seeAll: 'Ver toda la preparación',
    otherSteps: 'Otros pasos',
    why: {
      schedule: 'La fecha marca el resto: invitaciones, apertura y cierre automáticos.',
      appearance: 'Colores, ambiente y logotipo: lo que verán sus invitados y la sala.',
      moderation: 'Decida si las fotos pasan por usted antes de llegar a la pantalla.',
      invitations:
        'Lugar, mensaje de bienvenida y respuestas en línea. Sus invitados reciben la invitación semanas antes.',
      rsvps: 'Saber quién viene, las dietas, los menús. Se abre con la invitación.',
      print: 'El código QR para las mesas, listo para imprimir.',
      rehearsal: 'Una foto real por el camino real, y luego se borra.',
      moderator: 'Alguien que valide las fotos mientras usted baila.',
    },
    from: (date: string) => `a partir del ${date}`,
    partial: 'muro abierto · foto por enviar',
    daysUntil: (days: number) => (days === 0 ? 'hoy' : days === 1 ? 'mañana' : `en ${days} días`),
    firstEvent: {
      hint: 'Tres tiempos para estar listo el día del evento.',
      essentials: 'Lo esencial: la fecha, el aspecto y quién ve las fotos primero.',
      invite: 'Invitar: la invitación y después las respuestas, unas semanas antes.',
      dayOf:
        'El día del evento: las tarjetas por imprimir, el ensayo general y los moderadores, la semana anterior.',
    },
    count: (done: number, total: number) => `${done} de ${total}`,
    lines: {
      schedule: 'Fecha del evento',
      appearance: 'Aspecto',
      moderation: 'Quién ve las fotos primero',
      invitations: 'Invitaciones',
      rsvps: 'Respuestas',
      print: 'Tarjetas y cartel',
      rehearsal: 'Probar mi evento',
      moderator: 'Moderadores',
    },
    pageIntro:
      'Todo lo que se hace antes de que lleguen los invitados. La lista se marca sola cuando está hecho; no envía nada a nadie.',
    groups: {
      essentials: 'Lo esencial',
      invite: 'Invitar',
      dayOf: 'El día del evento',
    },
    groupNow: 'aconsejado ahora',
    groupDone: 'hecho',
    fold: 'Replegar lo hecho',
    unfold: 'Desplegar lo hecho',
    others: 'Otras páginas',
    go: {
      schedule: 'Elegir la fecha',
      appearance: 'Elegir el aspecto',
      moderation: 'Elegir el ajuste',
      invitations: 'Crear la invitación',
      rsvps: 'Ver las respuestas',
      print: 'Imprimir',
      rehearsal: 'Hacer el ensayo',
      moderator: 'Invitar',
    },
    edit: 'Modificar',
    resume: 'Reanudar',
    chosen: {
      appearance: (name: string) => `Ambiente ${name}`,
      moderationManual: 'Usted valida cada foto antes de la pantalla',
      moderationAuto: 'Las fotos llegan a la pantalla sin validación',
      invitationOn: 'Invitación activada',
      invitationDeclined: 'Sin invitación para este evento',
      rsvps: 'Hay invitados en la lista o han respondido',
      doneOn: (when: string) => `Hecho el ${when}`,
    },
    chips: {
      wallOpen: 'Muro abierto',
      wallNotYet: 'Muro aún sin abrir',
      photoSeen: 'Foto de prueba vista en el muro',
      photoNotYet: 'Foto de prueba aún sin ver',
    },
    byTemplate: 'ajustado por la plantilla, revíselo si hace falta',
    byTemplateLead: 'Ajustado por la plantilla, revíselo si hace falta:',
    undo: 'Deshacer esta elección',
    liveNote: 'El evento está abierto: la lista es de lectura y ya no se modifica aquí.',
    barTodo: (count: string, line: string) => `${count} · ${line}: por hacer`,
    barDone: (count: string, line: string) => `${count} · ${line}: hecho`,
    barLabel: 'Este paso de la lista',
    barNext: 'Después:',
    optional: 'Opcional',
    done: 'Hecho',
    loading: 'Cargando la preparación…',
    keepAppearance: 'Conservar este',
    keepModeration: 'Conservar este ajuste',
    noInvitation: 'Sin invitación',
    allReady: 'Todo está listo para su velada',
    review: 'Revisar la preparación',
    remaining: (count: number) =>
      count === 1 ? 'Queda 1 cosa por revisar' : `Quedan ${count} cosas por revisar`,
    testLink: 'Probar mi evento',
    wallBanner: 'Modo preparación: los invitados aún no pueden enviar fotos',
    testPill: 'Prueba',
    test: {
      title: 'Probar mi evento',
      intro:
        'Un ensayo general: una foto de prueba real recorre el camino real (código QR, moderación, pantalla) y luego se borra sin dejar rastro.',
      unavailable: 'La prueba solo es posible en un evento en preparación o abierto.',
      back: 'Volver al evento',
      moderatorOnly: 'La prueba está reservada a quien organiza el evento.',
      starting: 'Preparando la prueba…',
      stepName: (n: number) => `Paso ${n}`,
      wallTitle: 'Abra la pantalla en un monitor',
      wallSeen: 'La pantalla está abierta en un monitor.',
      wallOpen: 'Abrir la pantalla',
      wallCopy: 'Copiar el enlace de la pantalla',
      wallCopied: 'Enlace de la pantalla copiado',
      wallPhoneHint:
        'Un teléfono no es la pantalla: envíe este enlace al ordenador que hará de pantalla.',
      wallNeedsTest:
        'La pantalla de un evento en preparación solo se abre durante una prueba: empiécela primero.',
      liveAutoWarning:
        'Su evento está abierto y la moderación es automática: la foto de prueba aparecerá en la pantalla pública, delante de todos, hasta que termine.',
      sendTitle: 'Envíe una foto con su teléfono',
      start: 'Empezar la prueba',
      restart: 'Empezar de nuevo',
      scan: 'Escanee este código con su teléfono.',
      openOnPhone: 'Abrir el enlace de invitado en este teléfono',
      copyInvite: 'Copiar el enlace de invitado',
      inviteCopied: 'Enlace de invitado copiado',
      privateWindow:
        '¿Sin teléfono a mano? Abra este enlace en una ventana privada o en otro navegador.',
      erasedNotice:
        'Esta foto es una prueba. Se borrará en cuanto termine y nunca aparecerá en el álbum, el libro ni las estadísticas.',
      validUntil: (when: string) => `Este enlace es válido hasta las ${when}.`,
      qrLabel: 'Código QR del enlace de prueba',
      linkLost:
        'Hay una prueba en curso, pero su enlace solo se muestra una vez. Empiece de nuevo para obtener otro.',
      startLimited: (minutes: number) =>
        t.count(minutes, {
          one: `Se han iniciado demasiadas pruebas. Inténtelo de nuevo en ${t.number(minutes)} minuto.`,
          other: `Se han iniciado demasiadas pruebas. Inténtelo de nuevo en ${t.number(minutes)} minutos.`,
        }),
      moderationTitle: 'Véala pasar por la moderación',
      waitingPhoto: 'Esperando su foto…',
      pendingPhoto: 'La foto espera su decisión. Es lo que verán sus moderadores.',
      validate: 'Aprobar la foto de prueba',
      publishedPhoto: 'Está publicada.',
      autoPublished: 'La moderación es automática: la foto se publica directamente.',
      rejectedPhoto: 'La rechazó. La prueba termina aquí: no llegará a la pantalla.',
      lookTitle: 'Mire la pantalla',
      needWall: 'Abra primero la pantalla.',
      notYetOnWall: 'La foto aún no está en la pantalla.',
      onWall: 'Su foto está en la pantalla. ¿La ve?',
      yes: 'Sí, todo funciona',
      no: 'No, no la veo',
      causesTitle: 'Las causas más habituales',
      causeOtherEvent: 'La pantalla está abierta en otro evento.',
      causeSleeping: 'La pestaña de la pantalla está dormida: tráigala al frente un momento.',
      causeBlocker: 'Un bloqueador de contenido impide que la pantalla se actualice.',
      abandon: 'Borrar y abandonar',
      eraseTest: 'Borrar la prueba',
      newLink: 'Nuevo enlace',
      finished:
        'Prueba terminada. La foto de prueba está borrada: no queda rastro en el álbum, el libro ni las estadísticas.',
      abandoned: 'Prueba abandonada. La foto de prueba está borrada.',
    },
    guest: {
      banner: 'Foto de prueba: se borrará',
      title: 'Envíe su foto de prueba',
      intro: 'Elija una foto. Llegará a la pantalla del evento y luego se borrará.',
      pick: 'Elegir una foto',
      sending: 'Enviando…',
      sent: 'Foto enviada. Mire la pantalla de quien organiza la prueba: puede cerrar esta página.',
      joining: 'Abriendo la prueba…',
      noLink:
        'Para hacer la prueba, escanee con este teléfono el código QR de la página de prueba.',
      retry: 'Reintentar',
    },
  },

  eventMenu: {
    label: 'Menú de la fiesta',
    tabBar: 'Navegación de la fiesta',
    /** The workshops' button that opens the whole menu (spec 54). */
    open: 'Menú',
    home: 'Inicio',
    /** Beside the moment the event is in. */
    current: 'ahora',
    moments: {
      before: 'Preparar',
      during: 'Durante la fiesta',
      after: 'Después de la fiesta',
    },
    /** The phone's tab bar, where four words share one line. */
    momentsShort: {
      before: 'Preparar',
      during: 'Fiesta',
      after: 'Después',
    },
    momentIntros: {
      before: 'Lo que se prepara antes de que lleguen los invitados.',
      during: 'Lo que pasa durante la fiesta.',
      after: 'Lo que queda de la fiesta.',
    },
    /** Beside an entry whose line of the preparation is done (read out, never alone). */
    prepared: 'hecho',
    sections: {
      appearance: 'Apariencia',
      access: 'Código QR y enlace',
      print: 'Tarjetas y cartel',
      rehearsal: 'Probar mi evento',
      invitations: 'Invitaciones',
      rsvps: 'Respuestas',
      missions: 'Misiones fotográficas',
      moderators: 'Moderadores',
      moderation: 'Moderación',
      wall: 'Pantalla de la sala',
      remote: 'Mando de la pantalla',
      announcements: 'Anuncios',
      challenge: 'Reto cronometrado',
      guestbook: 'Libro de visitas',
      reveal: 'Revelado',
      telegram: 'Telegram',
      guests: 'Invitados',
      album: 'Álbum para descargar',
      bestOf: 'Lo mejor',
      book: 'Libro de fotos',
      share: 'Compartir el álbum',
      stats: 'Estadísticas',
      settings: 'Ajustes',
    },
    /** One line under each entry, on the lists of the moments' pages. */
    hints: {
      appearance: 'Ambiente, color y logotipo',
      access: 'El código, el enlace y el QR para entrar',
      print: 'El código QR para las mesas',
      rehearsal: 'Una foto real, de principio a fin',
      invitations: 'La invitación y su enlace',
      rsvps: 'Quién viene, y cuántos',
      missions: 'Ideas de fotos para hacer',
      moderators: 'Moderar entre varios',
      moderation: 'Lo que sale en pantalla',
      wall: 'Para abrir en el proyector',
      remote: 'Pausa, foto destacada, código QR',
      announcements: 'Un mensaje para toda la sala',
      challenge: 'Un reto fotográfico con tiempo',
      guestbook: 'Las palabras de sus invitados',
      reveal: 'Cuándo aparecen las fotos',
      telegram: 'El grupo vinculado a la fiesta',
      guests: 'Quién se ha unido a la fiesta',
      album: 'Todas las fotos, en un archivo',
      bestOf: 'Sus fotos favoritas',
      book: 'Un libro de fotos para imprimir',
      share: 'Un enlace para quien no estuvo',
      stats: 'Quién publicó qué, y cuándo',
      settings: 'Fecha y hora, quién ve las fotos, pantalla',
    },
    newTab: 'abre una pestaña nueva',
    notHere: 'Esta página no existe para esta fiesta.',
    /** A page only the organiser has, reached by a moderator at its address: a matter of right, not of existence. */
    ownerOnly: 'Esta página es solo para quien organiza la fiesta.',
    backHome: 'Volver al inicio de la fiesta',
    albumTitle: 'El álbum',
    albumIntro: 'Todas las fotos y vídeos publicados, en un archivo ZIP.',
    dangerTitle: 'Eliminar la fiesta',
  },
  /* The photo book's own page (spec 26): the live preview beside the settings. */
  bookPage: {
    back: 'Volver al evento',
    groupTexts: 'Textos',
    groupPrint: 'Impresión',
    groupNoTitle: 'Sin título',
    groupCoverBy: (name: string) => `foto de ${name}`,
    groupStyleSummary: (name: string, hint: string) => `${name} · ${hint}`,
    groupContentWords: {
      shownAuthors: 'nombres',
      shownCaptions: 'pies de foto',
      shownGuestbook: 'libro de firmas',
      shownMissions: 'misiones',
      shownTimeline: 'curva de la velada',
      shownHourFooter: 'hora al pie de las páginas',
    },
    groupTextsSummary: (chapters: number, captions: number, dedication: boolean) =>
      `${dedication ? 'Una dedicatoria' : 'Sin dedicatoria'}, ${t.number(chapters)} ${chapters === 1 ? 'capítulo' : 'capítulos'}, ${t.number(captions)} ${captions === 1 ? 'pie de foto' : 'pies de foto'}`,
    groupTextsHint:
      'La dedicatoria, los nombres de los capítulos y los pies de foto se escriben página a página.',
    groupPrintScreen: 'PDF para ver y enviar',
    groupPrintBoth: (preset: string) => `PDF para enviar y versión de imprenta (${preset})`,
    counts: (pages: number, photos: number) =>
      `${t.number(pages)} páginas, ${t.number(photos)} ${photos === 1 ? 'foto' : 'fotos'}`,
    stripStart: 'Inicio',
    stripEnd: 'Final',
    coverLegend: 'Portada',
    previewLabel: 'Vista previa del libro',
    openHint: 'Elija una foto o un texto para modificarlo.',
    previewNote: 'Vista previa: el diseño final se hace al crear el libro.',
    summary: (pages: number, photos: number, style: string) =>
      `${t.count(pages, { one: `${t.number(pages)} página`, other: `${t.number(pages)} páginas` })} · ${t.count(photos, { one: `${t.number(photos)} foto`, other: `${t.number(photos)} fotos` })} · estilo ${style}`,
    refreshing: 'Actualizando la vista previa…',
    failed: 'No se pudo cargar la vista previa.',
    retry: 'Reintentar',
    empty:
      'Todavía no hay ninguna foto publicada. El libro se hace con las fotos publicadas: publique algunas desde la moderación.',
    unsupported: 'El libro de fotos no está disponible en este servidor.',
    prev: 'Páginas anteriores',
    next: 'Páginas siguientes',
    cover: 'Portada',
    inside: 'Interior de la portada',
    backCover: 'Contraportada',
    pageNumber: (n: number) => `Página ${n}`,
    pageNumbers: (a: number, b: number) => `Páginas ${a} y ${b}`,
    pageList: 'Ir a una página',
    pageOf: (k: number, n: number) => `Página ${k} de ${n}`,
    spreadPosition: (k: number, n: number) => `Doble página ${k} de ${n}`,
    backCoverPrintOnly: 'Contraportada: solo en la versión para imprenta',
    stripLabel: 'Dobles páginas',
    stripItem: (label: string) => `Ir a: ${label}`,
    big: 'Hojear',
    queued: 'Esperando su turno…',
    running: 'Maquetando el libro en el servidor…',
    workingNote: 'Su libro se está preparando. Puede salir de la página: le esperará aquí.',
  },

  bookEditor: {
    open: 'Editar página por página',
    opening: 'Abriendo el borrador…',
    gone: 'El borrador ya no existe.',
    goneBack: 'Volver al libro',
    noPhotoLeft: 'Ya no queda ninguna foto en este libro.',
    saved: 'Cambios guardados',
    saving: 'Guardando…',
    textUnsaved: 'Texto sin guardar',
    validateUnsaved: 'Hay un texto sin guardar: reinténtelo antes de crear el libro.',
    undo: 'Deshacer',
    redo: 'Rehacer',
    undone: 'Cambio deshecho.',
    redone: 'Cambio rehecho.',
    browse: 'Hojear',
    validate: 'Crear el libro',
    editAgain: 'Editar de nuevo',
    revert: 'Volver al libro automático',
    revertTitle: '¿Volver al libro automático?',
    revertHint:
      'Se eliminan el borrador y sus cambios. Un PDF que ya esté listo sigue disponible para descargar.',
    changedElsewhere: 'El libro se modificó en otro lugar. Hemos cargado la última versión.',
    badgeDraft: 'Borrador',
    badgeValidated: 'Validado · se imprimirá lo que ve',
    proofTitle: 'Revisión del libro',
    proofIntro:
      'Revise el libro tal como se imprimirá. Los puntos rojos impiden crearlo, los amarillos conviene revisarlos.',
    proofCounts: 'Resultado de los controles',
    tileRed: 'por corregir',
    tileYellow: 'por revisar',
    tileGreen: 'controles correctos',
    proofClear: 'Nada que corregir: puede crear el libro.',
    groupRed: 'Por corregir antes de crear el libro',
    groupYellow: 'Por revisar',
    groupAcked: 'Dejados así',
    newPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} foto ha llegado desde el borrador: espera en la bandeja.`,
        other: `${t.number(count)} fotos han llegado desde el borrador: esperan en la bandeja.`,
      }),
    seePage: (page: number) => `Ver página ${page}`,
    makeSmaller: 'Hacerla más pequeña',
    changeLayout: 'Cambiar la maquetación',
    leaveAsIs: 'Dejar así',
    checkAgain: 'Revisar de nuevo',
    dpiBlockTitle: 'Foto demasiado pequeña para este sitio',
    dpiBlockBody: (author: string, width: number, height: number, dpi: number) =>
      `${author} la envió en ${t.number(width)} × ${t.number(height)} px: ${t.number(Math.round(dpi))} ppp impresos aquí, 150 como mínimo.`,
    dpiWarnTitle: 'Foto algo borrosa en grande',
    dpiWarnBody: (author: string, dpi: number) =>
      `La foto de ${author} está a ${t.number(Math.round(dpi))} ppp aquí: con 200 la impresión sale nítida.`,
    overflowTitle: 'Un texto no cabe',
    overflowBody: (name: string) => `${name} no cabe en su sitio: acórtelo.`,
    emptyPageTitle: 'Página de texto vacía',
    emptyPageBody: 'Escriba algo en ella o elimínela.',
    captionNoBoxTitle: 'Pie de foto sin imprimir',
    captionNoBoxBody: (author: string) =>
      `Esta maquetación no tiene sitio para el pie de foto de ${author}.`,
    captionLongTitle: 'Pie de foto demasiado largo',
    captionLongBody: (author: string) =>
      `El pie de foto de ${author} se imprimirá más pequeño que los demás.`,
    emojiDroppedTitle: 'Emojis sin imprimir',
    emojiDroppedBody: (count: number) =>
      count === 1
        ? 'Un texto perderá sus emojis: el libro no los imprime.'
        : `${count} textos perderán sus emojis: el libro no los imprime.`,
    lettersDroppedTitle: 'Caracteres sin imprimir',
    lettersDroppedBody: (count: number) =>
      count === 1
        ? 'Un nombre o un texto tiene caracteres que el libro no puede imprimir (árabe, hebreo o chino, por ejemplo): se omitirán.'
        : `${count} nombres o textos tienen caracteres que el libro no puede imprimir (árabe, hebreo o chino, por ejemplo): se omitirán.`,
    hostLettersBody: (name: string) =>
      `${name} contiene caracteres que el libro no puede imprimir (árabe, hebreo o chino, por ejemplo): se eliminarán.`,
    guestbookOutTitle: 'Mensajes del libro de visitas sin imprimir',
    guestbookOutBody: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} mensaje del libro de visitas no cabe en el libro.`,
        other: `${t.number(count)} mensajes del libro de visitas no caben en el libro.`,
      }),
    printTooLongTitle: 'Demasiadas páginas para la versión de imprenta',
    printTooLongBody: (pages: number) =>
      `Con ${t.number(pages)} páginas, el libro no tendrá versión de imprenta.`,
    otherTitle: 'Un punto por revisar',
    texts: {
      title: 'El título',
      subtitle: 'El subtítulo',
      back: 'El texto de la contraportada',
      thanksTitle: 'El título de los agradecimientos',
      endNote: 'La nota final',
      dedication: 'La dedicatoria',
      chapterTitle: (chapter: number) => `El título del capítulo ${chapter}`,
      chapterSubtitle: (chapter: number) => `El subtítulo del capítulo ${chapter}`,
      dedicationSignature: 'La firma de la dedicatoria',
      textPageTitle: 'El título de una página de texto',
      textPage: 'El texto de una página añadida',
      mission: 'La consigna de una misión',
      programmeLabel: 'El nombre de un momento del programa de la invitación',
      programmePlace: 'El lugar de un momento del programa de la invitación',
      other: 'Un texto',
    },
    editHint: 'Elija una foto del libro. Arrastre una foto sobre otro sitio para intercambiarlas.',
    checkChip: (count: number) => `${t.number(count)} por revisar`,
    proofClose: 'Cerrar la revisión',
    factCheckSee: 'Verlos',
    arrivalNotice:
      'Ahora está modificando este libro. Las fotos publicadas después no entran solas.',
    arrivalDismiss: 'Entendido',
    openCover: 'Modificar la portada',
    openText: 'Modificar este texto',
    openPhoto: (name: string) => `Modificar la foto de ${name}`,
    photoHeading: 'Foto',
    fsEnter: 'Pantalla completa',
    fsExit: 'Salir de pantalla completa',
    fsModes: 'Modo',
    fsEdit: 'Editar',
    fsBrowse: 'Hojear',
    fsPages: 'Páginas',
    fsTools: 'Acciones de la foto',
    fsCaption: 'Pie de foto',
    fsLayout: 'Diseño',
    fsReplace: 'Reemplazar',
    fsSwap: 'Intercambiar',
    fsCrop: 'Recortar',
    fsEnlarge: 'Ampliar',
    fsShrink: 'Reducir',
    fsCover: 'Portada',
    fsUncover: 'Quitar portada',
    fsRemove: 'Quitar',
    fsRemoveMission: 'Quitar misión',
    fsClose: 'Cerrar',
    fsMissions: 'Misiones retiradas',
    fsSwapping: 'Toque la foto con la que intercambiarla.',
    closeSheet: 'Cerrar el panel de la foto',
    photoOf: (name: string) => `Foto de ${name}`,
    photoPage: (page: number) => `página ${page}`,
    photoHearts: (hearts: number) =>
      `${t.count(hearts, { one: `${t.number(hearts)} corazón`, other: `${t.number(hearts)} corazones` })}`,
    stripCover: 'Port.',
    resolutionSharp: 'Nítida al imprimir',
    resolutionWarn: 'Algo borrosa en grande',
    resolutionBlock: 'Demasiado pequeña para este sitio',
    replaceHint: 'Reemplazar: elija una foto abajo.',
    moveHint: 'Intercambiar: toque la foto con la que intercambiarla.',
    replaceBySwap:
      'Todas sus fotos ya están en el libro: toque aquella con la que quiere intercambiarla.',
    replaceNothing: 'Todas sus fotos ya están en el libro: ninguna puede ocupar este sitio.',
    cancel: 'Cancelar',
    actions: 'Acciones',
    replace: 'Reemplazar…',
    move: 'Intercambiar con…',
    crop: 'Recortar',
    cover: 'Poner en la portada',
    uncover: 'Quitar de la portada',
    remove: 'Quitar del libro',
    layoutHeading: (page: number) => `Maquetación de la página ${page}`,
    layouts: {
      full: 'Página completa',
      single: 'Foto sola con pie',
      bleedPage: 'Página a sangre',
      bleedSpread: 'Doble página',
      twoStack: 'Dos fotos, una sobre otra',
      twoSide: 'Dos fotos lado a lado',
      heroTwo: 'Una grande, dos pequeñas',
      portraitHero: 'Una grande a la izquierda, dos a la derecha',
      threePortraits: 'Dos a la izquierda, una grande a la derecha',
      grid4: 'Cuatro fotos',
      grid4Portrait: 'Cuatro retratos',
      strip6: 'Seis fotos',
      endpaper: 'Guarda (opción del libro)',
    },
    resetPage: 'Volver a la maquetación automática',
    optionPage: (label: string) => `Opción del libro: ${label}`,
    optionWithdraw: 'Quitar',
    removeMission: 'Quitar esta misión del libro',
    missionsOut: 'Misiones quitadas',
    restoreMission: 'Volver a poner',
    photoButton: (name: string, level: 'block' | 'check' | null) =>
      `Foto de ${name}${level === 'block' ? ', por corregir' : level === 'check' ? ', por revisar' : ''}`,
    trayTitle: 'Fotos fuera del libro',
    trayClose: 'Cerrar las fotos fuera del libro',
    trayCount: (total: number) =>
      t.count(total, {
        one: `${t.number(total)} foto · ordenada por corazones`,
        other: `${t.number(total)} fotos · ordenadas por corazones`,
      }),
    trayHint: 'Toque una foto del libro y luego «Reemplazar…» para elegir una aquí.',
    trayChoose: 'Toque la foto que ocupa su lugar.',
    trayEmpty: 'Todas las fotos publicadas están en el libro.',
    trayMore: 'Ver las siguientes',
    trayPhotoChoose: (position: number, total: number) =>
      `Poner la foto ${position} de ${total} en su lugar`,
    trayPhotoAlt: 'Foto fuera del libro',
    settingsHeading: 'Ajustes del libro',
    coverTitles: 'Cambiar el título y el subtítulo',
    settingsHint:
      'Estilo, fotos, nombres, libro de visitas, versión para imprenta. Nada cambia hasta que confirme.',
    settingsUnapplied: 'Ajustes sin aplicar.',
    settingsUnappliedSee: 'Verlos',
    settingsUnappliedValidate:
      'Los ajustes elegidos no están aplicados: el libro se hará sin ellos.',
    settingsApply: 'Aplicar los ajustes',
    settingsPending: 'Calculando qué cambia…',
    settingsConfirmTitle: '¿Aplicar estos ajustes?',
    settingsConfirm: 'Aplicar',
    settingsKept: 'Sus textos, sus pies de foto y las fotos que quitó se conservan.',
    settingsPlanKept: 'La maquetación se conserva: solo cambia el dibujo.',
    settingsRearranged: (pages: number) =>
      t.count(pages, {
        one: 'La página que ordenó a mano se rehace.',
        other: `${t.number(pages)} páginas que ordenó a mano se rehacen.`,
      }),
    settingsLostTitles: (chapters: string) =>
      `Los títulos de capítulo que escribió se pierden (capítulos ${chapters}).`,
    settingsNoUndo: 'Sus cambios anteriores ya no se podrán deshacer.',
    settingsApplied: 'Ajustes aplicados.',
    textsSaved: 'Cambio guardado.',
    txIntro:
      'Todas las palabras impresas en el libro, en un solo lugar. Lo escrito en gris es el texto automático: escriba encima para sustituirlo.',
    txCover: 'Portada y título',
    txCount: (count: number) =>
      t.count(count, { one: 'un texto', other: `${t.number(count)} textos` }),
    txTitle: 'Título del libro',
    txSubtitle: 'Subtítulo',
    txBack: 'Contraportada',
    txAuto: 'Texto automático',
    txProgramme: 'Del programa',
    txMine: 'Mi texto',
    txRestore: 'Restablecer',
    txFitOk: 'Cabe en la página',
    txFitSmaller: 'Cabe, más pequeño',
    txFitOver: 'Demasiado largo',
    txChapters: 'Títulos de los capítulos',
    txChapterTitle: (chapter: number) => `Título del capítulo ${t.number(chapter)}`,
    txChapterSubtitle: (chapter: number) => `Subtítulo del capítulo ${t.number(chapter)}`,
    txDedication: 'Dedicatoria',
    txDedicationMeta: 'página 2',
    txDedicationAdd: 'Añadir una dedicatoria',
    txDedicationText: 'Dedicatoria',
    txDedicationSignature: 'Firma',
    txDedicationRemove: 'Quitar la dedicatoria',
    txThanks: 'Agradecimientos y final',
    txThanksTitle: 'Título de los agradecimientos',
    txEndNote: 'Palabras finales',
    txPages: 'Páginas de texto añadidas',
    txPagesNone: 'ninguna',
    txPageAdd: 'Añadir una página de texto',
    txPageTitle: 'Título de la página',
    txPageText: 'Texto de la página',
    txPageRemove: 'Quitar esta página',
    txCaptions: 'Pies de foto',
    txCaptionsOf: (printed: number, total: number) => `${t.number(printed)} de ${t.number(total)}`,
    txFilterAll: (count: number) => `Todas (${t.number(count)})`,
    txFilterGuest: (count: number) => `Pie de foto del invitado (${t.number(count)})`,
    txFilterOwn: (count: number) => `Mi pie de foto (${t.number(count)})`,
    txFilterNone: (count: number) => `Sin pie de foto (${t.number(count)})`,
    txCaptionPage: (page: number) => `página ${t.number(page)}`,
    txCaptionsEmpty: 'Ninguna foto en el libro.',
    txGuestbook: 'Libro de honor',
    txGuestbookOff:
      'El libro de honor está desactivado en los ajustes: no se imprime ninguna palabra.',
    txGuestbookLoading: 'Cargando las palabras…',
    txGuestbookEmpty: 'Ninguna palabra publicada en el libro de honor.',
    txGuestbookNote:
      'Las palabras de los invitados se imprimen tal como las escribieron. Usted elige cuáles entran y cuál se convierte en la cita grande, no lo que dicen.',
    txGuestbookCount: (inBook: number, total: number) =>
      `${t.number(inBook)} de ${t.number(total)} palabras en el libro`,
    txGuestbookQuote: 'Como cita',
    txGuestbookAnonymous: 'Un invitado',
    txGuestbookInclude: (name: string) => `Poner las palabras de ${name} en el libro`,
    txGuestbookVoice: 'Los mensajes de voz nunca van en el libro.',
    noticePageRefreshedTitle: 'Se rehízo una página',
    noticePageRefreshedBody:
      'Una foto de esta página ya no está en el álbum: el libro rehízo la página para llenar el hueco.',
    noticePhotoRemovedTitle: 'Foto retirada del álbum',
    noticePhotoRemovedBody:
      'Una foto salió del álbum y por tanto del libro. El PDF ya validado está desactualizado: valídelo de nuevo para rehacerlo.',
    noticeCoverResetTitle: 'Portada sustituida',
    noticeCoverResetBody: 'La foto de portada ya no está en el álbum: el libro eligió otra.',
    captionHeading: 'Pie de foto en el libro',
    captionGuest: (name: string) => `El de ${name}`,
    captionNone: 'Ninguno',
    captionOwn: 'El mío',
    captionYours: 'Su pie de foto',
    captionFitOk: 'Cabe en la página',
    captionFitSmaller: 'Cabe, en letra más pequeña',
    captionFitOver: 'Demasiado largo',
    captionOverHint: 'Acórtelo: el libro no se puede crear con un pie de foto que no cabe.',
    captionCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    captionChanged: 'Pie de foto guardado.',
    captionBlocked: (count: number) =>
      t.count(count, {
        one: 'Un pie de foto es demasiado largo: acórtelo para crear el libro.',
        other: `${t.number(count)} pies de foto son demasiado largos: acórtelos para crear el libro.`,
      }),
    captionSee: 'Ver el pie de foto',
    validateBlocked: (count: number) =>
      t.count(count, {
        one: 'Un punto rojo impide crear el libro: corríjalo primero.',
        other: `${t.number(count)} puntos rojos impiden crear el libro: corríjalos primero.`,
      }),
    proofEditText: 'Editar este texto',
    captionNoBoxBodyOwn: 'Este diseño no tiene sitio para su pie de foto.',
    captionLongBodyOwn: 'Su pie de foto se imprimirá más pequeño que los demás.',
    removed: 'Foto quitada del libro.',
    replaced: 'Foto reemplazada.',
    swapped: 'Fotos intercambiadas.',
    resized: 'Tamaño de la foto cambiado.',
    coverSet: 'Portada cambiada.',
    layoutSet: 'Maquetación cambiada.',
    pageReset: 'Maquetación automática restablecida.',
    missionRemoved: 'Misión quitada del libro.',
    missionRestored: 'Misión puesta de nuevo en el libro.',
    cropped: 'Encuadre guardado.',
    acked: 'Punto dejado así.',
    unacked: 'Punto por revisar de nuevo.',
    cropTitle: 'Recortar la foto',
    cropHint: 'Arrastre la foto y haga zoom para elegir lo que aparece en la página.',
    cropPicture: 'Marco de la página sobre la foto: arrástrelo o use las flechas del teclado',
    cropZoom: 'Zoom',
    cropPreview: 'Vista previa en la página',
    cropAuto: 'Encuadre automático',
    cropSave: 'Guardar',
    validateTitle: '¿Crear el libro?',
    validateIntro:
      'El PDF se hace a partir de lo que ve, página por página. Podrá modificarlo después: se creará una nueva versión.',
    keepReading: 'Seguir revisando',
    validateConfirm: 'Crear el PDF',
    factPages: 'Páginas',
    factPagesValue: (pages: number) => `${t.number(pages)}, más la portada`,
    factPhotos: 'Fotos',
    factStyle: 'Estilo',
    factPrint: 'Versión de imprenta',
    factPrintYes: 'sí (interior y portada)',
    factPrintNo: 'no',
    factCheck: 'Por revisar',
    factCheckValue: (left: number, open: number) =>
      open > 0
        ? `${t.count(left, { one: `${t.number(left)} punto dejado así`, other: `${t.number(left)} puntos dejados así` })}, ${t.number(open)} por releer`
        : t.count(left, {
            one: `${t.number(left)} punto dejado así`,
            other: `${t.number(left)} puntos dejados así`,
          }),
    blockedFirst: (count: number, title: string, page: number | null) =>
      `${t.count(count, { one: `${t.number(count)} punto por corregir primero`, other: `${t.number(count)} puntos por corregir primero` })}: ${title}${page === null ? '' : ` (página ${page})`}.`,
    requestsLeft: (left: number) =>
      left < 1
        ? 'Ha alcanzado el límite de libros de hoy.'
        : left === 1
          ? 'Es el último libro que puede crear hoy.'
          : `Le quedan ${t.number(left)} libros por crear hoy.`,
    readBox: 'He leído los textos, los pies de foto y los nombres.',
    validatedAt: (
      kind: 'today' | 'yesterday' | 'on',
      day: string,
      time: string,
      version: number,
    ) => {
      const when =
        kind === 'today'
          ? `hoy, ${time}`
          : kind === 'yesterday'
            ? `ayer, ${time}`
            : `el ${day}, ${time}`
      return `Libro validado ${when}\u00a0· versión ${t.number(version)}`
    },
    validatedBody: 'Lo que ve es exactamente lo que se imprime. El PDF está listo.',
  },

  titles: {
    welcome: 'Evento creado',
    appearance: 'Apariencia del evento',
    print: 'Tarjetas y cartel',
    eventBook: 'Libro de fotos',
    eventTest: 'Probar mi evento',
    eventRemote: 'Mando de la pantalla',
    guestTest: 'Foto de prueba',
    join: 'Únase a la fiesta',
    upload: 'Envío de fotos',
    feed: 'Fotos de la velada',
    wall: 'Pantalla del evento',
    gallery: 'Álbum compartido',
    guestInvite: 'Invitación',
    guestMailStop: 'Dejar de recibir correos',
    guestInviteHost: 'Invitaciones',
    rsvps: 'Respuestas',
    rsvpGuests: 'Lista de invitados',
    about: 'Acerca de',
    notFound: 'Página no encontrada',
    login: 'Inicio de sesión',
    forgotPassword: 'Contraseña olvidada',
    resetPassword: 'Nueva contraseña',
    signup: 'Crear una cuenta',
    signupSent: 'Registro enviado',
    signupConfirm: 'Confirmar su dirección',
    invitation: 'Invitación',
    changePassword: 'Cambiar la contraseña',
    security: 'Seguridad y correos',
    deleteAccount: 'Eliminar mi cuenta',
    dashboard: 'Sus eventos',
    newEvent: 'Nuevo evento',
    event: 'Evento',
    eventAccess: 'Código QR y enlace',
    eventMissions: 'Misiones fotográficas',
    eventModerators: 'Moderadores',
    eventAnnouncements: 'Anuncios',
    eventChallenge: 'Reto cronometrado',
    eventGuestbook: 'Libro de visitas',
    eventReveal: 'Revelado',
    eventTelegram: 'Telegram',
    eventGuests: 'Invitados',
    eventAlbum: 'Álbum para descargar',
    eventBestOf: 'Lo mejor',
    eventShare: 'Compartir el álbum',
    eventBefore: 'Preparar la fiesta',
    eventDuring: 'Durante la fiesta',
    eventAfter: 'Después de la fiesta',
    moderation: 'Moderación',
    stats: 'Estadísticas de la fiesta',
    settings: 'Ajustes del evento',
    customAmbiance: 'Ambiente a medida',
    clientSpace: 'Espacio de cliente',
    site: 'Consola del operador',
    siteClient: 'Cliente',
    siteAccounts: 'Cuentas de la instancia',
    siteAudit: 'Registro de la instancia',
    siteStats: 'Estadísticas de la instancia',
    siteTakedown: 'Retirada de contenido',
    siteSignups: 'Inscripciones',
    siteAnnouncements: 'Anuncios a los anfitriones',
    feedback: 'Su opinión',
    siteFeedback: 'Opiniones de los anfitriones',
  },
  /* ==== Spec 39: remove what has just appeared, in one gesture. Keep additions inside this block. ==== */
  /** The wall remote's page (spec 40): one column, a thumb, a room looking at the screen. */
  wallRemote: {
    title: 'Mando de la pantalla',
    notLive: 'El mando funciona durante el evento.',
    loadFailed: 'No se pudo cargar el mando.',
    status: {
      running: 'El muro avanza',
      pausedSince: (time: string) => `El muro está en pausa desde las ${time}`,
      paused: 'El muro está en pausa',
      featured: (author: string, left: string) => `Foto de ${author} en pantalla · quedan ${left}`,
      /** The part of the line that does not tick: what a screen reader is told, once. */
      featuredNow: (author: string) => `Foto de ${author} en pantalla`,
      featuredNowUnknown: 'Hay una foto en pantalla',
      featuredUnknown: (left: string) => `Hay una foto en pantalla · quedan ${left}`,
      qrHidden: (time: string) => `Tarjeta QR oculta · vuelve a las ${time}`,
      qrHiddenUnknown: 'Tarjeta QR oculta',
      /** How many walls are open now: zero is its own sentence (French counts it as singular). */
      screens: (count: number) =>
        count === 0
          ? 'Ninguna pantalla abierta: el mando no controla nada por ahora.'
          : t.count(count, {
              one: '1 pantalla abierta',
              other: `${t.number(count)} pantallas abiertas`,
            }),
    },
    left: (seconds: number) => {
      if (seconds < 60) return `${seconds} s`
      const rest = seconds % 60
      const minutes = Math.floor(seconds / 60)
      return rest === 0 ? `${minutes} min` : `${minutes} min ${String(rest).padStart(2, '0')} s`
    },
    pause: 'Poner todas las pantallas en pausa',
    resume: 'Reanudar todas las pantallas',
    pauseHint:
      'El muro sigue en pausa hasta que usted lo reanude. Los anuncios se muestran igualmente.',
    resumeHint:
      'Toque el botón para que el muro vuelva a avanzar. Los anuncios se muestran igualmente.',
    gridHint: 'Toque una foto para retirarla de la pantalla o destacarla.',
    gridHintBeforeReveal:
      'Estas fotos se guardan para la revelación. Toque la que no quiera mostrar.',
    photoGone: 'Esta foto ya no está en la pantalla.',
    photoGoneBeforeReveal: 'Esta foto ya se había apartado.',
    openPhoto: (author: string, time: string) => `Foto de ${author}, enviada a las ${time}`,
    durationLegend: 'Durante cuánto tiempo',
    duration15: '15 s',
    duration30: '30 s',
    duration60: '1 min',
    durationUntilRemoved: 'hasta que la quite',
    putOnScreen: 'Destacar',
    cancel: 'Cancelar',
    clearFeatured: 'Quitar de lo destacado',
    /** The host's moment (Guinguette, Riviera, Noces, Cabaret, Bivouac): a button only while the setting is on. */
    moment: {
      title: 'Momento especial',
      /** `name` is the moment's own name (`wall.moments.names`). */
      launch: (name: string) => `Lanzar «${name}»`,
      hint: (seconds: number) => `Dura unos ${seconds} segundos, en todas las pantallas.`,
      playing: (left: string) => `Ya en curso · quedan ${left}`,
    },
    qrTitle: 'Tarjeta QR',
    hideQr: 'Ocultar la tarjeta QR',
    showQr: 'Mostrar la tarjeta QR',
    qrHint: 'La tarjeta vuelve sola a los 10 minutos.',
    qrChallenge: 'Hay un reto en curso: la tarjeta sigue visible.',
    qrSettingOff: 'La tarjeta QR está oculta en los ajustes.',
    qrSettingLink: 'Abrir los ajustes',
    announcementsTitle: 'Anuncios',
    announcementsNone: 'Ningún anuncio en curso.',
    announcementCounting: (left: string) => `Cuenta atrás · quedan ${left}`,
    announcementShowing: (left: string) => `En pantalla · quedan ${left}`,
    cutAnnouncement: 'Cortar el anuncio',
    nextTitle: 'Próximos',
    launchNow: 'Lanzar ahora',
    launchBlocked: 'Ya hay un anuncio de este tipo en pantalla.',
    writeAnnouncement: 'Escribir un anuncio',
  },
  removeFromScreen: {
    title: 'Quitar de la pantalla',
    titleBeforeReveal: 'Quitar antes de la revelación',
    hint: 'Las últimas fotos mostradas en el muro. Al tocar «Quitar», la foto desaparece de todas las pantallas al instante.',
    hintBeforeReveal: 'Estas fotos se guardan para la revelación. Quite las que no quiera mostrar.',
    empty: 'Todavía no hay nada en pantalla.',
    emptyBeforeReveal: 'Todavía no hay ninguna foto guardada.',
    remove: 'Quitar',
    removed: (author: string) => `Foto de ${author} quitada de la pantalla.`,
    removedBeforeReveal: (author: string) => `Foto de ${author} quitada de la revelación.`,
    undo: 'Deshacer',
    removeFailed: 'No se pudo quitar la foto. Inténtelo de nuevo.',
    restoreFailed: 'No se pudo volver a poner la foto en pantalla. Inténtelo de nuevo.',
    moreOptions: 'Más opciones',
    removeAt: (author: string, time: string) =>
      `Quitar la foto de ${author}, enviada a las ${time}`,
    moreOptionsOf: (author: string, time: string) =>
      `Más opciones para la foto de ${author}, enviada a las ${time}`,
    newPhotos: (count: number) =>
      t.count(count, {
        one: 'Una foto nueva',
        other: `${t.number(count)} fotos nuevas`,
      }),
    rejectTitle: '¿Rechazar esta foto?',
    rejectBody:
      'La foto sale del álbum, del libro y del archivo, y su autor la ve como «No seleccionada». No se puede deshacer.',
    rejectConfirm: 'Rechazar la foto',
    wallRemoved: 'Foto quitada · Z para deshacer',
    wallKeys: 'X quita la foto de la pantalla, Z deshace la retirada durante 10 segundos.',
  },
  /*
   * The carton everywhere (spec 42, ADR 0024): the words of its eyebrows and the question of the
   * guestbook, declared together so that the screens that wear it only read them. The Appareil
   * jetable eyebrow is `reveal.title`, which the guest's surface reads as well.
   */
  carton: {
    eyebrowWelcome: 'Bienvenidos',
    eyebrowTonight: 'Esta noche',
    eyebrowShare: 'Comparta sus fotos',
    scanPrompt: 'Escanee, fotografíe, envíe',
    guestbookPrompt: (eventName: string) => `¿Unas palabras para ${eventName}?`,
    sealReplied: 'Respuesta registrada',
    eyebrowThanks: 'Gracias',
    eyebrowAnnouncement: 'Aviso',
    sealClosed: 'Velada terminada',
  },
  feedback: {
    cardEyebrow: 'Su opinión',
    cardTitle: '¿Y qué tal la fiesta?',
    cardBody: (eventName: string, photos: string) =>
      `«${eventName}» recibió ${photos}. ¿Dos minutos para contarnos qué le pareció?`,
    cardGive: 'Dar mi opinión',
    cardLater: 'Más tarde',
    cardNever: 'No, gracias',
    cardLaterDone: 'De acuerdo, se lo volveremos a preguntar después de otra fiesta.',
    cardNeverDone: 'Anotado, no se lo volveremos a preguntar.',
    pageEyebrow: 'Después de la fiesta',
    pageTitle: 'Cuéntenos su fiesta',
    ratingQuestion: '¿Recomendaría EventSlide a alguien que prepara una fiesta?',
    ratingWords: ['Para nada', 'Regular', 'Quizás', 'Sí', 'Sin dudarlo'],
    ratingOption: (rating: number) => `${rating} de 5`,
    ratingRequired: 'Elija primero de uno a cinco corazones.',
    textLabel: 'Lo que le gustó, lo que echó de menos',
    textHint: 'Un momento, una anécdota, un defecto: todo nos ayuda.',
    textPlaceholder: 'El muro causó sensación cuando…',
    textCount: (count: number, max: number) => `${count} / ${max}`,
    publishEyebrow: 'En el sitio web',
    publishLabel: (site: string) =>
      `Acepto que mi opinión se publique en ${site}, posiblemente traducida a otros idiomas.`,
    publishWhy: 'Una opinión sincera ayuda a otras personas a animarse con su propia fiesta.',
    publishRetract: 'Podrá retirarla en cualquier momento desde su espacio de cliente.',
    publishNeedsText: 'Para publicar su opinión, escríbanos unas palabras.',
    nameLabel: 'Su nombre',
    nameHint: 'Déjelo vacío para permanecer en el anonimato.',
    occasionLabel: 'La ocasión',
    occasionNone: 'No precisar',
    occasions: {
      wedding: 'Boda',
      birthday: 'Cumpleaños',
      family: 'Fiesta familiar',
      friends: 'Fiesta con amigos',
      company: 'Evento de empresa',
      association: 'Asociación',
      other: 'Otra fiesta',
    },
    previewLabel: 'Vista previa',
    previewCaption: 'Su opinión tal como aparecería en el sitio web.',
    previewEmpty: 'Sus palabras aparecerán aquí.',
    anonymous: 'Anónimo',
    signed: (who: string) => `— ${who}`,
    submit: 'Enviar mi opinión',
    thanksEyebrow: 'Gracias',
    thanksTitle: 'Ha llegado bien.',
    thanksNote: 'Cada opinión se lee, una por una.',
    thanksPublished: (site: string) =>
      `Si la publicamos en ${site}, aparecerá firmada como en la vista previa.`,
    sealSent: 'Opinión enviada',
    backToEvent: 'Volver a la fiesta',
    backToEvents: 'Volver a mis eventos',
    nothingTitle: 'Nada que hacer aquí por ahora',
    nothingBody: 'Le pediremos su opinión después de su próxima fiesta.',
    alreadyTitle: 'Gracias por su opinión',
    alreadyBody: 'La encontrará en su espacio de cliente, donde también puede retirarla.',
    toAccount: 'Ir a mi espacio de cliente',
    loadFailed: 'No se pudo cargar esta página.',
    accountTitle: 'Su opinión',
    accountGiven: (date: string) => `Enviada el ${date}.`,
    accountPublished: (site: string | null) =>
      site === null ? 'Publicación aceptada.' : `Publicación en ${site} aceptada.`,
    accountPrivate: 'Solo la lee el equipo, sin publicación.',
    accountUnpublish: 'Dejar de publicar',
    accountUnpublished: 'Su opinión no se publicará.',
    accountDelete: 'Eliminar mi opinión',
    accountDeleteTitle: '¿Eliminar su opinión?',
    accountDeleteBody:
      'Se borrará. Si estaba publicada en el sitio web, se retirará a mano en los próximos días.',
    accountDeleted: 'Su opinión se ha eliminado.',
  },
  /** The "send the album to your guests" card on the home page of a finished event. */
  albumCard: {
    title: 'Envíe el álbum a sus invitados',
    body: 'La fiesta ha terminado y las fotos están listas. Un enlace basta para que sus invitados las encuentren y las descarguen, sin cuenta y sin aplicación.',
    lifetimeHint: 'El enlace queda abierto 30 días. Cualquiera que lo reciba puede ver el álbum.',
    create: 'Crear el enlace',
    creating: 'Creando el enlace…',
    created:
      'Aquí está el enlace, con un mensaje listo para enviar. Cópielo ahora: el enlace no volverá a mostrarse.',
    messageLabel: 'Su mensaje',
    message: (eventName: string, url: string, until: string) =>
      `Gracias por haber hecho de «${eventName}» una noche tan bonita.\nTodas las fotos están aquí: ${url}\nEl enlace queda abierto hasta el ${until}.`,
    tabsLabel: 'Formato del mensaje',
    tabText: 'Texto',
    tabHtml: 'HTML para una web',
    htmlLabel: 'HTML para pegar',
    copyHtml: 'Copiar el HTML',
    htmlCopied: 'HTML copiado.',
    siteHint:
      'Para una web de boda o una invitación en línea: pegue el HTML en una página de su web. Cópielo ahora: el enlace ya no se mostrará.',
    copyMessage: 'Copiar el mensaje',
    copied: 'Mensaje copiado.',
    copyFailed: 'Su navegador no ha querido copiar. El mensaje está seleccionado: cópielo a mano.',
    share: 'Compartir',
    later: 'Más tarde',
    never: 'No, gracias',
    leaveWarning:
      'El enlace no se ha copiado y no volverá a mostrarse. ¿Salir de esta página de todos modos?',
    options: 'Elegir una duración o una contraseña',
    mailTick: (count: number) =>
      t.count(count, {
        one: 'Enviar también el enlace por correo al invitado que lo pidió',
        other: `Enviar también el enlace por correo a los ${t.number(count)} invitados que lo pidieron`,
      }),
    mailHint:
      'Solo reciben el mensaje los invitados que dieron su dirección para esta fiesta. Usted nunca ve esas direcciones.',
    mailSending: (count: number) =>
      t.count(count, {
        one: 'Enviando el enlace a 1 invitado…',
        other: `Enviando el enlace a ${t.number(count)} invitados…`,
      }),
    mailDone: (count: number) =>
      t.count(count, {
        one: 'Enviado a 1 invitado',
        other: `Enviado a ${t.number(count)} invitados`,
      }),
    mailPartial: (sent: number, unsent: number) =>
      `${t.count(sent, { one: '1 enviado', other: `${t.number(sent)} enviados` })}, ${t.count(unsent, { one: '1 no pudo salir', other: `${t.number(unsent)} no pudieron salir` })} (límite diario de envíos o rechazo del servidor de correo). Un enlace nuevo, con la casilla marcada, se enviará a todos los invitados.`,
    mailDegraded:
      'El enlace está creado. No se pudo preparar el envío a los invitados: envíeles usted el enlace.',
  },
  siteFeedback: {
    title: 'Opiniones de los anfitriones',
    intro:
      'Las opiniones que dejan los organizadores después de su fiesta. Solo las que aceptan la publicación pueden ir al sitio web.',
    onlyPublishable: 'Solo con publicación aceptada',
    empty: 'Todavía no hay opiniones.',
    emptyFiltered: 'Ninguna opinión con publicación aceptada.',
    status: {
      new: 'Por revisar',
      published: 'Publicada',
      set_aside: 'Descartada',
      withdrawn: 'Retirada',
    },
    withdrawnNote: (id: string) => `Retirada por su autor: quite la entrada ${id} del sitio web.`,
    publishYes: 'Publicación aceptada',
    publishNo: 'Sin publicación',
    rating: (rating: number) => `${rating} de 5`,
    anonymous: 'Anónimo',
    erasedClient: 'Cliente borrado',
    copy: 'Copiar para el sitio web',
    copied: 'Entrada copiada.',
    copyFailed: 'La copia no funcionó: seleccione el texto a mano.',
    markPublished: 'Marcar como publicada',
    setAside: 'Descartar',
    reopen: 'Volver a revisar',
    clear: 'Borrar el rastro',
    changed: 'Opinión actualizada.',
    cleared: 'Rastro borrado.',
    nav: 'Opiniones',
    disabled: 'Esta instancia no pide opinión a los anfitriones.',
    disabledHint: 'Se activa en la configuración del servidor, como explica la documentación.',
  },
}
