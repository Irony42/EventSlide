import { EVENT_LANGUAGES, type EventLanguage } from '../events/eventLanguage'
import { ENDING_TEXTS, type EndingTexts } from './bookEndingTexts'
import { GAZETTE_TEXTS, type GazetteTexts } from './bookGazetteTexts'
import { RISO_TEXTS, type RisoTexts } from './bookRisoTexts'
import { TYPED_TEXTS, type TypedTexts } from './bookTypedTexts'
import type { DayMoment } from './bookTime'

/** French elides before a vowel: "Photo d’Inès". Before an h it is left as written ("de Hugo"). */
export const ofInFrench = (author: string): string =>
  /^[aàâeéèêëiîïoôuùûAÀÂEÉÈÊËIÎÏOÔUÙÛ]/.test(author) ? `d’${author}` : `de ${author}`

/**
 * The words of the book itself (closing page), by language.
 *
 * Only the interface text of the PDF lives here. A title, a caption and a first name are
 * content and are never translated. The web cannot import `src/`, so the host dialog has its
 * own strings in `web/src/lib/i18n/`; a contract test pins this table's languages to
 * `EVENT_LANGUAGES`.
 */
export interface BookTexts {
  readonly createdWith: string
  readonly videosNotIncluded: (count: number) => string
  /** Chapter titles by moment of the day: `title` alone, `inline` after a weekday. */
  readonly moments: Readonly<Record<DayMoment, { readonly title: string; readonly inline: string }>>
  /** Sunday first. */
  readonly weekdays: readonly string[]
  readonly withDay: (weekday: string, inlineMoment: string) => string
  readonly continued: (title: string) => string
  readonly timeRange: (from: string, to: string) => string
  /** One time, when a chapter starts and ends on the same minute (a lone photograph): "à 19 h 30". */
  readonly timeAt: (time: string) => string
  readonly photoCount: (count: number) => string
  readonly contents: string
  readonly statsTitle: string
  readonly statPhotos: (count: number) => string
  readonly statPhotographers: (count: number) => string
  readonly statHearts: (count: number) => string
  readonly statMessages: (count: number) => string
  readonly favourites: string
  readonly guestbook: string
  readonly thanksTo: (photographers: number) => string
  readonly thanksAnonymous: (photographers: number) => string
  readonly extraMessages: (count: number) => string
  readonly voicesNotIncluded: (count: number) => string
  readonly mission: (prompt: string) => string
  /** The credit line of a photograph in Album noir: "photo Léa". */
  readonly photoBy: (author: string) => string
  /** Spec 53, P7: under a guest-book message alone on its page, the photograph of the same guest. */
  readonly messagePhoto: (author: string, time: string) => string
  /** Planche-contact: "Plate 2" and its tally of views. */
  readonly plate: (n: number) => string
  readonly views: (shown: number, total: number) => string
  readonly circledNote: string
  /** Collection: "Series 2", the numbers of a series and the tally of the last page. */
  readonly series: (n: number) => string
  readonly numbersRange: (from: string, to: string) => string
  readonly collectionComplete: string
  readonly emptyCase: string
  readonly stickersIn: (count: number) => string
  /** La Gazette: the nameplate, the sections, the credit line, the classifieds. */
  readonly gazette: GazetteTexts
  /** Riso: the thanks heading, the goodbye and the line under the control strip. */
  readonly riso: RisoTexts
  /** The covers and openers the host may choose (spec 49): the cahier's labels and the suffix of the giant hour. */
  readonly typed: TypedTexts
  /** Spec 53, P8: the two last pages. */
  readonly ending: EndingTexts
}

/** The table below, before the words of La Gazette (kept in their own file) are joined to it. */
type BaseTexts = Omit<BookTexts, 'gazette' | 'riso' | 'typed' | 'ending'>

const BASE_TEXTS: Readonly<Record<EventLanguage, BaseTexts>> = {
  fr: {
    createdWith: 'Album créé avec EventSlide',
    videosNotIncluded: (n) =>
      n === 1
        ? '1 vidéo de cette soirée ne figure pas dans ce livre'
        : `${n} vidéos de cette soirée ne figurent pas dans ce livre`,
    moments: {
      morning: { title: 'Le matin', inline: 'le matin' },
      afternoon: { title: 'L’après-midi', inline: 'l’après-midi' },
      evening: { title: 'La soirée', inline: 'la soirée' },
      night: { title: 'La nuit', inline: 'la nuit' },
    },
    weekdays: ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'],
    withDay: (weekday, inlineMoment) => `${weekday}, ${inlineMoment}`,
    continued: (title) => `${title}, suite`,
    timeRange: (from, to) => `de ${from} à ${to}`,
    timeAt: (t) => `à ${t}`,
    photoCount: (n) => (n === 1 ? '1 photo' : `${n} photos`),
    contents: 'Sommaire',
    statsTitle: 'La soirée en chiffres',
    statPhotos: (n) => (n === 1 ? 'photo partagée' : 'photos partagées'),
    statPhotographers: (n) => (n === 1 ? 'photographe' : 'photographes'),
    statHearts: (n) => (n === 1 ? 'cœur envoyé' : 'cœurs envoyés'),
    statMessages: (n) => (n === 1 ? 'mot dans le livre d’or' : 'mots dans le livre d’or'),
    favourites: 'Les coups de cœur',
    guestbook: 'Le livre d’or',
    thanksTo: (n) => (n === 1 ? 'Merci à notre photographe' : `Merci à nos ${n} photographes`),
    thanksAnonymous: (n) =>
      n === 1 ? 'Merci au photographe de la soirée' : `Merci aux ${n} photographes de la soirée`,
    extraMessages: (n) =>
      n === 1
        ? '1 autre mot du livre d’or est dans l’export de l’album'
        : `${n} autres mots du livre d’or sont dans l’export de l’album`,
    voicesNotIncluded: (n) =>
      n === 1
        ? 'Un message vocal ne peut pas figurer dans un livre'
        : `${n} messages vocaux ne peuvent pas figurer dans un livre`,
    mission: (prompt) => `Mission\u00a0: ${prompt}`,
    photoBy: (author) => `photo ${author}`,
    messagePhoto: (author, time) => `Une photo ${ofInFrench(author)}, ${time}`,
    plate: (n) => `Planche ${n}`,
    views: (shown, total) => (shown === total ? `${total} vues` : `${shown} vues / ${total}`),
    circledNote: 'Les vues cerclées au crayon sont agrandies sur les pages suivantes.',
    series: (n) => `Série ${n}`,
    numbersRange: (from, to) => `Numéros ${from} à ${to}`,
    collectionComplete: 'Collection complète',
    emptyCase: 'non retenue',
    stickersIn: (n) =>
      n === 1 ? `1 vignette collée dans cette série` : `${n} vignettes collées dans cette série`,
  },
  de: {
    createdWith: 'Album erstellt mit EventSlide',
    videosNotIncluded: (n) =>
      n === 1
        ? '1 Video dieses Abends ist in diesem Buch nicht enthalten'
        : `${n} Videos dieses Abends sind in diesem Buch nicht enthalten`,
    moments: {
      morning: { title: 'Der Morgen', inline: 'am Morgen' },
      afternoon: { title: 'Der Nachmittag', inline: 'am Nachmittag' },
      evening: { title: 'Der Abend', inline: 'am Abend' },
      night: { title: 'Die Nacht', inline: 'in der Nacht' },
    },
    weekdays: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
    withDay: (weekday, inlineMoment) => `${weekday}, ${inlineMoment}`,
    continued: (title) => `${title}, Fortsetzung`,
    timeRange: (from, to) => `von ${from} bis ${to} Uhr`,
    timeAt: (t) => `um ${t} Uhr`,
    photoCount: (n) => (n === 1 ? '1 Foto' : `${n} Fotos`),
    contents: 'Inhalt',
    statsTitle: 'Der Abend in Zahlen',
    statPhotos: (n) => (n === 1 ? 'geteiltes Foto' : 'geteilte Fotos'),
    statPhotographers: (n) => (n === 1 ? 'Fotograf' : 'Fotografen'),
    statHearts: (n) => (n === 1 ? 'gesendetes Herz' : 'gesendete Herzen'),
    statMessages: (n) => (n === 1 ? 'Eintrag im Gästebuch' : 'Einträge im Gästebuch'),
    favourites: 'Die Lieblingsfotos',
    guestbook: 'Das Gästebuch',
    thanksTo: (n) => (n === 1 ? 'Danke an unseren Fotografen' : `Danke an unsere ${n} Fotografen`),
    thanksAnonymous: (n) =>
      n === 1 ? 'Danke an den Fotografen des Abends' : `Danke an die ${n} Fotografen des Abends`,
    extraMessages: (n) =>
      n === 1
        ? 'Ein weiterer Gästebucheintrag steht im Export des Albums'
        : `${n} weitere Gästebucheinträge stehen im Export des Albums`,
    voicesNotIncluded: (n) =>
      n === 1
        ? 'Eine Sprachnachricht kann nicht in einem Buch stehen'
        : `${n} Sprachnachrichten können nicht in einem Buch stehen`,
    mission: (prompt) => `Mission: ${prompt}`,
    photoBy: (author) => `Foto ${author}`,
    messagePhoto: (author, time) => `Ein Foto von ${author}, ${time}`,
    plate: (n) => `Kontaktbogen ${n}`,
    views: (shown, total) =>
      shown === total ? `${total} Aufnahmen` : `${shown} Aufnahmen / ${total}`,
    circledNote:
      'Die mit Bleistift eingekreisten Aufnahmen sind auf den folgenden Seiten vergrößert.',
    series: (n) => `Serie ${n}`,
    numbersRange: (from, to) => `Nummern ${from} bis ${to}`,
    collectionComplete: 'Sammlung komplett',
    emptyCase: 'nicht ausgewählt',
    stickersIn: (n) => (n === 1 ? `1 Sticker in dieser Serie` : `${n} Sticker in dieser Serie`),
  },
  en: {
    createdWith: 'Album created with EventSlide',
    videosNotIncluded: (n) =>
      n === 1
        ? '1 video from this event is not in this book'
        : `${n} videos from this event are not in this book`,
    moments: {
      morning: { title: 'Morning', inline: 'morning' },
      afternoon: { title: 'Afternoon', inline: 'afternoon' },
      evening: { title: 'Evening', inline: 'evening' },
      night: { title: 'Night', inline: 'night' },
    },
    weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    withDay: (weekday, inlineMoment) => `${weekday} ${inlineMoment}`,
    continued: (title) => `${title}, continued`,
    timeRange: (from, to) => `from ${from} to ${to}`,
    timeAt: (t) => `at ${t}`,
    photoCount: (n) => (n === 1 ? '1 photo' : `${n} photos`),
    contents: 'Contents',
    statsTitle: 'The evening in numbers',
    statPhotos: (n) => (n === 1 ? 'photo shared' : 'photos shared'),
    statPhotographers: (n) => (n === 1 ? 'photographer' : 'photographers'),
    statHearts: (n) => (n === 1 ? 'heart sent' : 'hearts sent'),
    statMessages: (n) => (n === 1 ? 'guest book message' : 'guest book messages'),
    favourites: 'Favourites',
    guestbook: 'The guest book',
    thanksTo: (n) =>
      n === 1 ? 'Thank you to our photographer' : `Thank you to our ${n} photographers`,
    thanksAnonymous: (n) =>
      n === 1
        ? 'Thank you to the photographer of the evening'
        : `Thank you to the ${n} photographers of the evening`,
    extraMessages: (n) =>
      n === 1
        ? '1 more guest book message is in the album export'
        : `${n} more guest book messages are in the album export`,
    voicesNotIncluded: (n) =>
      n === 1
        ? 'A voice message cannot be part of a book'
        : `${n} voice messages cannot be part of a book`,
    mission: (prompt) => `Mission: ${prompt}`,
    photoBy: (author) => `photo ${author}`,
    messagePhoto: (author, time) => `A photo by ${author}, ${time}`,
    plate: (n) => `Contact sheet ${n}`,
    views: (shown, total) => (shown === total ? `${total} views` : `${shown} views / ${total}`),
    circledNote: 'The views circled in pencil are enlarged on the following pages.',
    series: (n) => `Series ${n}`,
    numbersRange: (from, to) => `Numbers ${from} to ${to}`,
    collectionComplete: 'Collection complete',
    emptyCase: 'not kept',
    stickersIn: (n) =>
      n === 1 ? `1 sticker stuck in this series` : `${n} stickers stuck in this series`,
  },
  es: {
    createdWith: 'Álbum creado con EventSlide',
    videosNotIncluded: (n) =>
      n === 1
        ? '1 vídeo de esta fiesta no aparece en este libro'
        : `${n} vídeos de esta fiesta no aparecen en este libro`,
    moments: {
      morning: { title: 'La mañana', inline: 'la mañana' },
      afternoon: { title: 'La tarde', inline: 'la tarde' },
      evening: { title: 'La noche', inline: 'la noche' },
      night: { title: 'La madrugada', inline: 'la madrugada' },
    },
    weekdays: ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
    withDay: (weekday, inlineMoment) => `${weekday}, ${inlineMoment}`,
    continued: (title) => `${title}, continuación`,
    timeRange: (from, to) => `de ${from} a ${to}`,
    timeAt: (t) => (t.startsWith('1:') ? `a la ${t}` : `a las ${t}`),
    photoCount: (n) => (n === 1 ? '1 foto' : `${n} fotos`),
    contents: 'Índice',
    statsTitle: 'La fiesta en cifras',
    statPhotos: (n) => (n === 1 ? 'foto compartida' : 'fotos compartidas'),
    statPhotographers: (n) => (n === 1 ? 'fotógrafo' : 'fotógrafos'),
    statHearts: (n) => (n === 1 ? 'corazón enviado' : 'corazones enviados'),
    statMessages: (n) =>
      n === 1 ? 'mensaje en el libro de visitas' : 'mensajes en el libro de visitas',
    favourites: 'Los favoritos',
    guestbook: 'El libro de visitas',
    thanksTo: (n) =>
      n === 1 ? 'Gracias a nuestro fotógrafo' : `Gracias a nuestros ${n} fotógrafos`,
    thanksAnonymous: (n) =>
      n === 1 ? 'Gracias al fotógrafo de la fiesta' : `Gracias a los ${n} fotógrafos de la fiesta`,
    extraMessages: (n) =>
      n === 1
        ? 'Otro mensaje del libro de visitas está en la exportación del álbum'
        : `${n} mensajes más del libro de visitas están en la exportación del álbum`,
    voicesNotIncluded: (n) =>
      n === 1
        ? 'Un mensaje de voz no puede figurar en un libro'
        : `${n} mensajes de voz no pueden figurar en un libro`,
    mission: (prompt) => `Misión: ${prompt}`,
    photoBy: (author) => `foto ${author}`,
    messagePhoto: (author, time) => `Una foto de ${author}, ${time}`,
    plate: (n) => `Hoja de contactos ${n}`,
    views: (shown, total) => (shown === total ? `${total} vistas` : `${shown} vistas / ${total}`),
    circledNote: 'Las vistas rodeadas a lápiz se amplían en las páginas siguientes.',
    series: (n) => `Serie ${n}`,
    numbersRange: (from, to) => `Números ${from} a ${to}`,
    collectionComplete: 'Colección completa',
    emptyCase: 'no elegida',
    stickersIn: (n) =>
      n === 1 ? `1 cromo pegado en esta serie` : `${n} cromos pegados en esta serie`,
  },
  it: {
    createdWith: 'Album creato con EventSlide',
    videosNotIncluded: (n) =>
      n === 1
        ? '1 video di questa serata non è in questo libro'
        : `${n} video di questa serata non sono in questo libro`,
    moments: {
      morning: { title: 'La mattina', inline: 'la mattina' },
      afternoon: { title: 'Il pomeriggio', inline: 'il pomeriggio' },
      evening: { title: 'La sera', inline: 'la sera' },
      night: { title: 'La notte', inline: 'la notte' },
    },
    weekdays: ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'],
    withDay: (weekday, inlineMoment) => `${weekday}, ${inlineMoment}`,
    continued: (title) => `${title}, continua`,
    timeRange: (from, to) => `dalle ${from} alle ${to}`,
    timeAt: (t) => (t.startsWith('1:') ? `all’${t}` : `alle ${t}`),
    photoCount: (n) => (n === 1 ? '1 foto' : `${n} foto`),
    contents: 'Indice',
    statsTitle: 'La serata in numeri',
    statPhotos: (n) => (n === 1 ? 'foto condivisa' : 'foto condivise'),
    statPhotographers: (n) => (n === 1 ? 'fotografo' : 'fotografi'),
    statHearts: (n) => (n === 1 ? 'cuore inviato' : 'cuori inviati'),
    statMessages: (n) =>
      n === 1 ? 'messaggio nel libro degli ospiti' : 'messaggi nel libro degli ospiti',
    favourites: 'I preferiti',
    guestbook: 'Il libro degli ospiti',
    thanksTo: (n) => (n === 1 ? 'Grazie al nostro fotografo' : `Grazie ai nostri ${n} fotografi`),
    thanksAnonymous: (n) =>
      n === 1 ? 'Grazie al fotografo della serata' : `Grazie ai ${n} fotografi della serata`,
    extraMessages: (n) =>
      n === 1
        ? 'Un altro messaggio del libro degli ospiti è nell’esportazione dell’album'
        : `${n} altri messaggi del libro degli ospiti sono nell’esportazione dell’album`,
    voicesNotIncluded: (n) =>
      n === 1
        ? 'Un messaggio vocale non può far parte di un libro'
        : `${n} messaggi vocali non possono far parte di un libro`,
    mission: (prompt) => `Missione: ${prompt}`,
    photoBy: (author) => `foto ${author}`,
    messagePhoto: (author, time) => `Una foto di ${author}, ${time}`,
    plate: (n) => `Provino ${n}`,
    views: (shown, total) => (shown === total ? `${total} scatti` : `${shown} scatti / ${total}`),
    circledNote: 'Gli scatti cerchiati a matita sono ingranditi nelle pagine seguenti.',
    series: (n) => `Serie ${n}`,
    numbersRange: (from, to) => `Numeri ${from} a ${to}`,
    collectionComplete: 'Collezione completa',
    emptyCase: 'non scelta',
    stickersIn: (n) =>
      n === 1 ? `1 figurina incollata in questa serie` : `${n} figurine incollate in questa serie`,
  },
  nl: {
    createdWith: 'Album gemaakt met EventSlide',
    videosNotIncluded: (n) =>
      n === 1
        ? '1 video van dit feest staat niet in dit boek'
        : `${n} video’s van dit feest staan niet in dit boek`,
    moments: {
      morning: { title: 'De ochtend', inline: '’s ochtends' },
      afternoon: { title: 'De middag', inline: '’s middags' },
      evening: { title: 'De avond', inline: '’s avonds' },
      night: { title: 'De nacht', inline: '’s nachts' },
    },
    weekdays: ['Zondag', 'Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag'],
    withDay: (weekday, inlineMoment) => `${weekday}, ${inlineMoment}`,
    continued: (title) => `${title}, vervolg`,
    timeRange: (from, to) => `van ${from} tot ${to}`,
    timeAt: (t) => `om ${t}`,
    photoCount: (n) => (n === 1 ? '1 foto' : `${n} foto’s`),
    contents: 'Inhoud',
    statsTitle: 'Het feest in cijfers',
    statPhotos: (n) => (n === 1 ? 'gedeelde foto' : 'gedeelde foto’s'),
    statPhotographers: (n) => (n === 1 ? 'fotograaf' : 'fotografen'),
    statHearts: (n) => (n === 1 ? 'verstuurd hartje' : 'verstuurde hartjes'),
    statMessages: (n) => (n === 1 ? 'bericht in het gastenboek' : 'berichten in het gastenboek'),
    favourites: 'De favorieten',
    guestbook: 'Het gastenboek',
    thanksTo: (n) => (n === 1 ? 'Dank aan onze fotograaf' : `Dank aan onze ${n} fotografen`),
    thanksAnonymous: (n) =>
      n === 1 ? 'Dank aan de fotograaf van het feest' : `Dank aan de ${n} fotografen van het feest`,
    extraMessages: (n) =>
      n === 1
        ? 'Nog 1 bericht uit het gastenboek staat in de export van het album'
        : `Nog ${n} berichten uit het gastenboek staan in de export van het album`,
    voicesNotIncluded: (n) =>
      n === 1
        ? 'Een spraakbericht kan niet in een boek staan'
        : `${n} spraakberichten kunnen niet in een boek staan`,
    mission: (prompt) => `Opdracht: ${prompt}`,
    photoBy: (author) => `foto ${author}`,
    messagePhoto: (author, time) => `Een foto van ${author}, ${time}`,
    plate: (n) => `Contactblad ${n}`,
    views: (shown, total) => (shown === total ? `${total} opnamen` : `${shown} opnamen / ${total}`),
    circledNote: "De met potlood omcirkelde opnamen staan vergroot op de volgende pagina's.",
    series: (n) => `Serie ${n}`,
    numbersRange: (from, to) => `Nummers ${from} tot ${to}`,
    collectionComplete: 'Collectie compleet',
    emptyCase: 'niet gekozen',
    stickersIn: (n) =>
      n === 1 ? `1 sticker geplakt in deze serie` : `${n} stickers geplakt in deze serie`,
  },
  pt: {
    createdWith: 'Álbum criado com EventSlide',
    videosNotIncluded: (n) =>
      n === 1
        ? '1 vídeo desta festa não está neste livro'
        : `${n} vídeos desta festa não estão neste livro`,
    moments: {
      morning: { title: 'A manhã', inline: 'de manhã' },
      afternoon: { title: 'A tarde', inline: 'à tarde' },
      evening: { title: 'A noite', inline: 'à noite' },
      night: { title: 'A madrugada', inline: 'de madrugada' },
    },
    weekdays: [
      'Domingo',
      'Segunda-feira',
      'Terça-feira',
      'Quarta-feira',
      'Quinta-feira',
      'Sexta-feira',
      'Sábado',
    ],
    withDay: (weekday, inlineMoment) => `${weekday}, ${inlineMoment}`,
    continued: (title) => `${title}, continuação`,
    timeRange: (from, to) => `das ${from} às ${to}`,
    timeAt: (t) => (t.startsWith('1h') ? `à ${t}` : `às ${t}`),
    photoCount: (n) => (n === 1 ? '1 foto' : `${n} fotos`),
    contents: 'Sumário',
    statsTitle: 'A festa em números',
    statPhotos: (n) => (n === 1 ? 'foto compartilhada' : 'fotos compartilhadas'),
    statPhotographers: (n) => (n === 1 ? 'fotógrafo' : 'fotógrafos'),
    statHearts: (n) => (n === 1 ? 'coração enviado' : 'corações enviados'),
    statMessages: (n) =>
      n === 1 ? 'mensagem no livro de recados' : 'mensagens no livro de recados',
    favourites: 'Os favoritos',
    guestbook: 'O livro de recados',
    thanksTo: (n) =>
      n === 1 ? 'Obrigado ao nosso fotógrafo' : `Obrigado aos nossos ${n} fotógrafos`,
    thanksAnonymous: (n) =>
      n === 1 ? 'Obrigado ao fotógrafo da festa' : `Obrigado aos ${n} fotógrafos da festa`,
    extraMessages: (n) =>
      n === 1
        ? 'Mais 1 mensagem do livro de recados está na exportação do álbum'
        : `Mais ${n} mensagens do livro de recados estão na exportação do álbum`,
    voicesNotIncluded: (n) =>
      n === 1
        ? 'Uma mensagem de voz não pode fazer parte de um livro'
        : `${n} mensagens de voz não podem fazer parte de um livro`,
    mission: (prompt) => `Missão: ${prompt}`,
    photoBy: (author) => `foto ${author}`,
    messagePhoto: (author, time) => `Uma foto de ${author}, ${time}`,
    plate: (n) => `Folha de contactos ${n}`,
    views: (shown, total) => (shown === total ? `${total} vistas` : `${shown} vistas / ${total}`),
    circledNote: 'As vistas circuladas a lápis são ampliadas nas páginas seguintes.',
    series: (n) => `Série ${n}`,
    numbersRange: (from, to) => `Números ${from} a ${to}`,
    collectionComplete: 'Coleção completa',
    emptyCase: 'não escolhida',
    stickersIn: (n) => (n === 1 ? `1 cromo colado nesta série` : `${n} cromos colados nesta série`),
  },
}

export const BOOK_TEXTS: Readonly<Record<EventLanguage, BookTexts>> = Object.fromEntries(
  EVENT_LANGUAGES.map((language) => [
    language,
    {
      ...BASE_TEXTS[language],
      gazette: GAZETTE_TEXTS[language],
      riso: RISO_TEXTS[language],
      typed: TYPED_TEXTS[language],
      ending: ENDING_TEXTS[language],
    },
  ]),
) as Record<EventLanguage, BookTexts>

/** Every language of an event has a table; a language added to `EVENT_LANGUAGES` fails to compile here. */
export const BOOK_LANGUAGES: readonly EventLanguage[] = EVENT_LANGUAGES

/** The line about clips left out, or `null` when there are none. */
export const videosNoteFor = (count: number, language: EventLanguage): string | null =>
  count < 1 ? null : BOOK_TEXTS[language].videosNotIncluded(count)
