import type { CardMoment } from '../invite/programme'

/**
 * What an invitation card says (spec 29), already in the language of the invitation: the date and
 * the hours in the zone of the party, the place and the address (**printed**: paper goes to guests
 * the host chose, unlike a story), the short word, a line saying the rest is on the page, and the
 * short readable link under the QR. The host's words are printed as written.
 */
export interface PrintCardInvitation {
  readonly eyebrow: string
  readonly day: string
  readonly hours: string
  readonly venue: string | null
  readonly address: string | null
  readonly message: string | null
  /** Set when the full word is longer than the one printed. */
  readonly more: string | null
  readonly link: string
  /** The day with its month in letters and its year (`11 déc. 2027`), for the designs with a narrow column. */
  readonly dayShort: string
  /** The weekday, the day and the month (`samedi 11 décembre`), no year: the date line of a Seyès card, as in the mock-up. */
  readonly dayLong: string
  /** The day and the month in letters, with no year (`11 déc.`): the stamp of a Seyès card. */
  readonly dayMonth: string
  /** The line saying the rest of the word is on the page, put on the card when a cut shortens it. */
  readonly moreLabel: string
  /** The year of the party in the invitation's zone (Cuvée's vintage), or `null`. */
  readonly year: string | null
  /** The programme: 0 to 4 moments from the replies' form (`programmeOf`); empty unless the host asked for it. */
  readonly moments: readonly CardMoment[]
  /** The « tenue » line (40 characters at most, cut at a word), or `null`. */
  readonly dress: string | null
  /** The word circled by hand on a Seyès card, or `null`. */
  readonly circled: string | null
  /** The stamp of a Ronéo card: « Venez nombreux » (the default) or « Gratuit », which only the host may claim. */
  readonly stamp: 'venez' | 'gratuit'
  /** The replies' deadline as a reader says it (« 14 décembre »), only while replies are not off. */
  readonly reply: string | null
  /** Replies are on: the image says « Répondre : <link> », else « Détails : <link> ». */
  readonly replyOn: boolean
  /** Bocal's economy mode: the gingham is a 25 % screen (the host's choice, off by default). */
  readonly eco: boolean
  /** Cuvée's collar: a hairline rule (the default) or a flat band of green. */
  readonly collar: 'line' | 'full'
  /** « Réservez la date »: title, date and a word only (`false` in the first wave). */
  readonly short: boolean
}
