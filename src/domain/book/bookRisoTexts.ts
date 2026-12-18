import { type EventLanguage } from '../events/eventLanguage'

/**
 * The few words Riso prints (spec 46, 7.5), by language: the thanks heading, the goodbye of the last page and the line
 * under the colour bars of the back cover. Every figure and name comes from the plan; only the words around them are
 * here, and none of them is a guest's.
 */
export interface RisoTexts {
  readonly thanks: string
  readonly bye: string
  /** The control strip of the back cover: what the three bars are. */
  readonly proof: string
}

export const RISO_TEXTS: Readonly<Record<EventLanguage, RisoTexts>> = {
  fr: {
    thanks: 'Merci',
    bye: 'À la prochaine',
    proof: 'Mire de contrôle : bleu, couleur du thème, surimpression des deux',
  },
  en: {
    thanks: 'Thank you',
    bye: 'See you next time',
    proof: 'Control strip: blue, the theme colour, the two overprinted',
  },
  de: {
    thanks: 'Danke',
    bye: 'Bis zum nächsten Mal',
    proof: 'Kontrollstreifen: Blau, Themenfarbe, beide übereinander gedruckt',
  },
  es: {
    thanks: 'Gracias',
    bye: 'Hasta la próxima',
    proof: 'Tira de control: azul, color del tema, las dos superpuestas',
  },
  it: {
    thanks: 'Grazie',
    bye: 'Alla prossima',
    proof: 'Striscia di controllo: blu, colore del tema, le due sovrapposte',
  },
  nl: {
    thanks: 'Bedankt',
    bye: 'Tot de volgende keer',
    proof: 'Controlestrook: blauw, themakleur, beide over elkaar gedrukt',
  },
  pt: {
    thanks: 'Obrigado',
    bye: 'Até à próxima',
    proof: 'Faixa de controlo: azul, cor do tema, as duas sobrepostas',
  },
}
