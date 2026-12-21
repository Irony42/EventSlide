import type { Locale } from '../../../lib/i18n/locale'

/**
 * The two sentences the host puts on a wedding website or an online invitation, in the language of the
 * evening (the one the cards of the print workshop use): the host is speaking to their guests, not
 * reading the interface.
 *
 * Kept out of the translation tables on purpose, like the mission ideas: the tables other than `fr`
 * load on demand (`localeTables.ts`), and the evening's language is not the interface's. French
 * typography (no-break space before `:`) is checked by `siteSnippetTexts.test.ts`.
 */
export interface SiteSnippetTexts {
  /** Invites guests to share photos; ends with the colon that introduces the link. */
  readonly lead: string
  /** Says no app is needed; ends with the colon that introduces the code. */
  readonly noApp: string
}

const NBSP = String.fromCharCode(0xa0)

export const SITE_SNIPPET_TEXTS: Readonly<Record<Locale, SiteSnippetTexts>> = {
  fr: {
    lead: `Le jour J, partagez vos photos avec nous${NBSP}:`,
    noApp: `Pas besoin d’application. Le code de la soirée${NBSP}:`,
  },
  en: {
    lead: 'On the day, share your photos with us:',
    noApp: 'No app needed. The party code:',
  },
  de: {
    lead: 'Teilen Sie am Tag der Feier Ihre Fotos mit uns:',
    noApp: 'Eine App brauchen Sie nicht. Der Code der Feier:',
  },
  es: {
    lead: 'El día de la fiesta, comparte tus fotos con nosotros:',
    noApp: 'No hace falta ninguna aplicación. El código de la fiesta:',
  },
  it: {
    lead: 'Il giorno della festa, condividi le tue foto con noi:',
    noApp: 'Non serve nessuna app. Il codice della festa:',
  },
  nl: {
    lead: 'Deel op de dag zelf je foto’s met ons:',
    noApp: 'Geen app nodig. De code van het feest:',
  },
  pt: {
    lead: 'No dia da festa, compartilhe suas fotos com a gente:',
    noApp: 'Não precisa de aplicativo. O código da festa:',
  },
}
