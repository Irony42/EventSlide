import { type EventLanguage } from '../events/eventLanguage'

/**
 * The words La Gazette prints (spec 46, 7.3), by language: the nameplate, the sections, the credit line, the three
 * classified ads and the mention at the end. The jokes (the classifieds, the masthead) are rewritten per language to keep their
 * spirit, not translated word for word. Every figure a page shows (a count, an hour, a name) comes from the plan: only
 * the words around it are here, and none of them is a guest's.
 */
export interface GazetteTexts {
  /** The nameplate of the front page. */
  readonly name: string
  readonly issue: string
  readonly edition: string
  readonly guests: (count: number) => string
  /** "4 editions, from 18:02 to 23:40": one per chapter. */
  readonly editions: (count: number, from: string, to: string) => string
  readonly front: string
  readonly inIssue: string
  /** The credit under a photograph; the first name is left out when authors are off. */
  readonly byline: (author: string | null, time: string) => string
  readonly letters: string
  readonly classifieds: string
  readonly ads: readonly [string, string, string]
  /** The masthead box ("l'ours") of the last page and its two mentions. */
  readonly ours: string
  readonly made: string
  readonly circulation: string
  readonly signoff: string
  /** The three lines of a section's brief: how many photographs came, the most loved, the order. */
  readonly briefArrived: (count: number, from: string, to: string) => string
  readonly briefLoved: (hearts: number) => string
  readonly briefOrder: string
}

const NB = '\u00a0'

export const GAZETTE_TEXTS: Readonly<Record<EventLanguage, GazetteTexts>> = {
  fr: {
    name: 'La Soirée',
    issue: `N°${NB}1`,
    edition: 'Édition unique',
    guests: (n) => (n === 1 ? '1 invité' : `${n} invités`),
    editions: (n, from, to) => `${n === 1 ? '1 édition' : `${n} éditions`}, de ${from} à ${to}`,
    front: 'À la une',
    inIssue: 'Dans ce numéro',
    byline: (author, time) => (author === null ? time : `Photo${NB}: ${author}, ${time}`),
    letters: 'Courrier des lecteurs',
    classifieds: 'Petites annonces',
    ads: [
      'Cherche partenaire de danse pour la prochaine fois.',
      `Trouvé sur la piste${NB}: une chaussure, pointure 41. À réclamer au bar.`,
      `À emporter${NB}: un gâteau, légèrement entamé.`,
    ],
    ours: 'L’ours',
    made: `Fabrication${NB}: mise en page par EventSlide, format carré de 21${NB}cm.`,
    circulation: `Diffusion${NB}: un seul exemplaire, celui que vous tenez.`,
    signoff: 'À la prochaine.',
    briefArrived: (n, from, to) =>
      n === 1
        ? `De ${from} à ${to}, 1 photo est arrivée sur l’écran de la soirée.`
        : `De ${from} à ${to}, ${n} photos sont arrivées sur l’écran de la soirée.`,
    briefLoved: (h) => `La photo la plus aimée a reçu ${h === 1 ? '1 cœur' : `${h} cœurs`}.`,
    briefOrder: 'Les images suivent dans l’ordre où elles ont été reçues.',
  },
  de: {
    name: 'Der Abend',
    issue: 'Nr. 1',
    edition: 'Einzige Ausgabe',
    guests: (n) => (n === 1 ? '1 Gast' : `${n} Gäste`),
    editions: (n, from, to) =>
      `${n === 1 ? '1 Ausgabe' : `${n} Ausgaben`}, von ${from} bis ${to} Uhr`,
    front: 'Auf der Titelseite',
    inIssue: 'In dieser Ausgabe',
    byline: (author, time) => (author === null ? time : `Foto: ${author}, ${time}`),
    letters: 'Leserbriefe',
    classifieds: 'Kleinanzeigen',
    ads: [
      'Tanzpartner für das nächste Mal gesucht.',
      'Auf der Tanzfläche gefunden: ein Schuh, Größe 41. Abzuholen an der Bar.',
      'Zum Mitnehmen: ein Kuchen, leicht angeschnitten.',
    ],
    ours: 'Impressum',
    made: 'Herstellung: Layout von EventSlide, quadratisches Format von 21 cm.',
    circulation: 'Auflage: ein einziges Exemplar, das Sie in den Händen halten.',
    signoff: 'Bis zum nächsten Mal.',
    briefArrived: (n, from, to) =>
      n === 1
        ? `Von ${from} bis ${to} Uhr kam 1 Foto auf dem Bildschirm des Abends an.`
        : `Von ${from} bis ${to} Uhr kamen ${n} Fotos auf dem Bildschirm des Abends an.`,
    briefLoved: (h) => `Das beliebteste Foto erhielt ${h === 1 ? '1 Herz' : `${h} Herzen`}.`,
    briefOrder: 'Die Bilder folgen in der Reihenfolge, in der sie eingegangen sind.',
  },
  en: {
    name: 'The Evening',
    issue: 'No. 1',
    edition: 'Single edition',
    guests: (n) => (n === 1 ? '1 guest' : `${n} guests`),
    editions: (n, from, to) => `${n === 1 ? '1 edition' : `${n} editions`}, from ${from} to ${to}`,
    front: 'Front page',
    inIssue: 'In this issue',
    byline: (author, time) => (author === null ? time : `Photo: ${author}, ${time}`),
    letters: 'Letters to the editor',
    classifieds: 'Classifieds',
    ads: [
      'Wanted: a dance partner for next time.',
      'Found on the dance floor: one shoe, size 8. Ask at the bar.',
      'Free to a good home: a cake, slightly eaten.',
    ],
    ours: 'Masthead',
    made: 'Production: laid out by EventSlide, 21 cm square.',
    circulation: 'Circulation: a single copy, the one you are holding.',
    signoff: 'See you next time.',
    briefArrived: (n, from, to) =>
      n === 1
        ? `From ${from} to ${to}, 1 photo arrived on the evening’s screen.`
        : `From ${from} to ${to}, ${n} photos arrived on the evening’s screen.`,
    briefLoved: (h) => `The most loved photo received ${h === 1 ? '1 heart' : `${h} hearts`}.`,
    briefOrder: 'The pictures follow in the order they were received.',
  },
  es: {
    name: 'La Velada',
    issue: 'N.º 1',
    edition: 'Edición única',
    guests: (n) => (n === 1 ? '1 invitado' : `${n} invitados`),
    editions: (n, from, to) => `${n === 1 ? '1 edición' : `${n} ediciones`}, de ${from} a ${to}`,
    front: 'En portada',
    inIssue: 'En este número',
    byline: (author, time) => (author === null ? time : `Foto: ${author}, ${time}`),
    letters: 'Cartas al director',
    classifieds: 'Anuncios por palabras',
    ads: [
      'Se busca pareja de baile para la próxima vez.',
      'Encontrado en la pista: un zapato, talla 41. Recogerlo en la barra.',
      'Se regala: una tarta, ligeramente empezada.',
    ],
    ours: 'Ficha técnica',
    made: 'Maquetación: EventSlide, formato cuadrado de 21 cm.',
    circulation: 'Tirada: un solo ejemplar, el que tienes en las manos.',
    signoff: 'Hasta la próxima.',
    briefArrived: (n, from, to) =>
      n === 1
        ? `De ${from} a ${to}, 1 foto llegó a la pantalla de la velada.`
        : `De ${from} a ${to}, ${n} fotos llegaron a la pantalla de la velada.`,
    briefLoved: (h) => `La foto más querida recibió ${h === 1 ? '1 corazón' : `${h} corazones`}.`,
    briefOrder: 'Las imágenes siguen en el orden en que se recibieron.',
  },
  it: {
    name: 'La Serata',
    issue: 'N. 1',
    edition: 'Edizione unica',
    guests: (n) => (n === 1 ? '1 ospite' : `${n} ospiti`),
    editions: (n, from, to) =>
      `${n === 1 ? '1 edizione' : `${n} edizioni`}, dalle ${from} alle ${to}`,
    front: 'In prima pagina',
    inIssue: 'In questo numero',
    byline: (author, time) => (author === null ? time : `Foto: ${author}, ${time}`),
    letters: 'Lettere al direttore',
    classifieds: 'Piccoli annunci',
    ads: [
      'Cercasi compagno o compagna di ballo per la prossima volta.',
      'Trovata in pista: una scarpa, numero 41. Da ritirare al bar.',
      'Regalasi: una torta, leggermente iniziata.',
    ],
    ours: 'Colophon',
    made: 'Realizzazione: impaginato da EventSlide, formato quadrato di 21 cm.',
    circulation: 'Tiratura: una sola copia, quella che tenete in mano.',
    signoff: 'Alla prossima.',
    briefArrived: (n, from, to) =>
      n === 1
        ? `Dalle ${from} alle ${to}, 1 foto è arrivata sullo schermo della serata.`
        : `Dalle ${from} alle ${to}, ${n} foto sono arrivate sullo schermo della serata.`,
    briefLoved: (h) => `La foto più amata ha ricevuto ${h === 1 ? '1 cuore' : `${h} cuori`}.`,
    briefOrder: 'Le immagini seguono nell’ordine in cui sono arrivate.',
  },
  nl: {
    name: 'De Avond',
    issue: 'Nr. 1',
    edition: 'Enige editie',
    guests: (n) => (n === 1 ? '1 gast' : `${n} gasten`),
    editions: (n, from, to) => `${n === 1 ? '1 editie' : `${n} edities`}, van ${from} tot ${to}`,
    front: 'Voorpagina',
    inIssue: 'In dit nummer',
    byline: (author, time) => (author === null ? time : `Foto: ${author}, ${time}`),
    letters: 'Ingezonden brieven',
    classifieds: 'Kleine advertenties',
    ads: [
      'Gezocht: danspartner voor de volgende keer.',
      'Gevonden op de dansvloer: één schoen, maat 41. Af te halen aan de bar.',
      'Gratis af te halen: een taart, een beetje aangesneden.',
    ],
    ours: 'Colofon',
    made: 'Productie: opmaak door EventSlide, vierkant formaat van 21 cm.',
    circulation: 'Oplage: één exemplaar, het exemplaar dat u vasthoudt.',
    signoff: 'Tot de volgende keer.',
    briefArrived: (n, from, to) =>
      n === 1
        ? `Van ${from} tot ${to} kwam er 1 foto binnen op het scherm van de avond.`
        : `Van ${from} tot ${to} kwamen er ${n} foto’s binnen op het scherm van de avond.`,
    briefLoved: (h) => `De meest geliefde foto kreeg ${h === 1 ? '1 hartje' : `${h} hartjes`}.`,
    briefOrder: 'De beelden volgen in de volgorde waarin ze zijn ontvangen.',
  },
  pt: {
    name: 'A Noite',
    issue: 'N.º 1',
    edition: 'Edição única',
    guests: (n) => (n === 1 ? '1 convidado' : `${n} convidados`),
    editions: (n, from, to) => `${n === 1 ? '1 edição' : `${n} edições`}, das ${from} às ${to}`,
    front: 'Na primeira página',
    inIssue: 'Neste número',
    byline: (author, time) => (author === null ? time : `Foto: ${author}, ${time}`),
    letters: 'Cartas dos leitores',
    classifieds: 'Classificados',
    ads: [
      'Procura-se par de dança para a próxima vez.',
      'Encontrado na pista: um sapato, tamanho 41. Levantar no bar.',
      'Oferece-se: um bolo, ligeiramente começado.',
    ],
    ours: 'Ficha técnica',
    made: 'Paginação: EventSlide, formato quadrado de 21 cm.',
    circulation: 'Tiragem: um único exemplar, o que tem nas mãos.',
    signoff: 'Até à próxima.',
    briefArrived: (n, from, to) =>
      n === 1
        ? `Das ${from} às ${to}, 1 foto chegou ao ecrã da noite.`
        : `Das ${from} às ${to}, ${n} fotos chegaram ao ecrã da noite.`,
    briefLoved: (h) => `A foto mais querida recebeu ${h === 1 ? '1 coração' : `${h} corações`}.`,
    briefOrder: 'As imagens seguem pela ordem em que foram recebidas.',
  },
}
