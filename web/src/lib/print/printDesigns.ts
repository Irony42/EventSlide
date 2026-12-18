/**
 * The looks a printed card can wear (spec 28, spec 46): twenty designs over one set of host texts.
 *
 * Pure and DOM-free. A design is a drawing in `cqw` on an A6 portrait card; A6, A5 and A4 share
 * the ratio 1 : √2, so the same drawing grows with the paper and only the QR's size in millimetres
 * changes. Each design declares the share of the card's width its QR takes ({@link qrShareOf}):
 * the stylesheet sizes the code from that very number (`--qr-share`), and `printKit` judges the
 * printed module from it, so the two cannot drift apart.
 */

export const PRINT_DESIGNS = [
  'essentiel',
  'classique',
  'ticket',
  'bd',
  'magazine',
  'souvenir',
  'postale',
  'billet',
  'embarquement',
  'jetable',
  'affiche',
  'confettis',
  'seventies',
  'nuit',
  'guirlande',
  // Spec 46: the five designs of the 2026 lot, in the order of their mock-up.
  'quine',
  'carreau',
  'conserve',
  'fanzine',
  'grille',
] as const

export type PrintDesign = (typeof PRINT_DESIGNS)[number]

/**
 * The designs that have an invitation layout (spec 29): the first lot of six. A design outside
 * this list is never offered for an invitation; `PrintCard` still draws one it is handed with the
 * Essentiel layout rather than nothing.
 */
export const INVITATION_DESIGNS = [
  'essentiel',
  'ticket',
  'souvenir',
  'billet',
  'embarquement',
  'guirlande',
] as const satisfies readonly PrintDesign[]

export type InvitationDesign = (typeof INVITATION_DESIGNS)[number]

export const isInvitationDesign = (value: unknown): value is InvitationDesign =>
  typeof value === 'string' && (INVITATION_DESIGNS as readonly string[]).includes(value)

/** Designs that print the host's photograph on an invitation (Essentiel is photo-free on purpose). */
export const invitationUsesPhoto = (design: InvitationDesign): boolean => design !== 'essentiel'

/** The card that was the only one before spec 28, improved: a host who chooses nothing gets it. */
export const DEFAULT_PRINT_DESIGN: PrintDesign = 'essentiel'

export const isPrintDesign = (value: unknown): value is PrintDesign =>
  typeof value === 'string' && (PRINT_DESIGNS as readonly string[]).includes(value)

/** How much ink a design lays down: the host is told before printing a whole sheet of black. */
export type InkLoad = 'low' | 'medium' | 'high'

interface DesignSpec {
  /** Side of the QR, quiet zone included, as a share of the card's width. */
  readonly qrShare: number
  readonly ink: InkLoad
}

/**
 * Every share keeps the code at 40 mm or more on the A6 card (0.39 x 105 mm = 41 mm), the size
 * the single card had before spec 28.
 */
const SPECS: Readonly<Record<PrintDesign, DesignSpec>> = {
  essentiel: { qrShare: 0.48, ink: 'low' },
  classique: { qrShare: 0.4, ink: 'low' },
  ticket: { qrShare: 0.4, ink: 'low' },
  bd: { qrShare: 0.43, ink: 'medium' },
  magazine: { qrShare: 0.41, ink: 'high' },
  souvenir: { qrShare: 0.45, ink: 'high' },
  postale: { qrShare: 0.41, ink: 'medium' },
  billet: { qrShare: 0.39, ink: 'medium' },
  embarquement: { qrShare: 0.4, ink: 'low' },
  jetable: { qrShare: 0.43, ink: 'medium' },
  affiche: { qrShare: 0.44, ink: 'high' },
  confettis: { qrShare: 0.42, ink: 'low' },
  seventies: { qrShare: 0.4, ink: 'medium' },
  nuit: { qrShare: 0.42, ink: 'high' },
  guirlande: { qrShare: 0.41, ink: 'low' },
  quine: { qrShare: 0.44, ink: 'medium' },
  carreau: { qrShare: 0.441, ink: 'medium' },
  conserve: { qrShare: 0.42, ink: 'high' },
  fanzine: { qrShare: 0.452, ink: 'low' },
  grille: { qrShare: 0.4, ink: 'low' },
}

export const qrShareOf = (design: PrintDesign): number => SPECS[design].qrShare

/**
 * The QR's share of the card's width on an **invitation**: the card carries more lines (moment,
 * place, address, word, link), so a design that is short of room draws a smaller code. Still
 * judged by `printKit.isQrTooSmall`, from this very number.
 */
const INVITATION_QR_SHARE: Partial<Record<InvitationDesign, number>> = {
  essentiel: 0.42,
  guirlande: 0.286,
}

export const invitationQrShareOf = (design: InvitationDesign): number =>
  INVITATION_QR_SHARE[design] ?? SPECS[design].qrShare
/** Conserve's two looks: solid (the red band, the oval filled), or lines only (spec 46 §4.6). */
export const CONSERVE_VARIANTS = ['full', 'lines'] as const
export type ConserveVariant = (typeof CONSERVE_VARIANTS)[number]
export const DEFAULT_CONSERVE_VARIANT: ConserveVariant = 'full'
export const isConserveVariant = (value: unknown): value is ConserveVariant =>
  typeof value === 'string' && (CONSERVE_VARIANTS as readonly string[]).includes(value)

/** The choices that change how much ink a card lays down (spec 46 §4.6). */
export interface InkChoices {
  /** Carreau's border: the thin one is lighter. */
  readonly border?: 'full' | 'thin' | undefined
  /** Conserve's look: lines only is lighter. */
  readonly variant?: ConserveVariant | undefined
}

/**
 * How much ink a design lays down, for the choices the host made: Carreau with its thin border is
 * `low` (otherwise `medium`), Conserve in lines only is `medium` (otherwise `high`).
 */
export const inkLoadOf = (design: PrintDesign, choices: InkChoices = {}): InkLoad => {
  if (design === 'carreau' && choices.border === 'thin') return 'low'
  if (design === 'conserve' && choices.variant === 'lines') return 'medium'
  return SPECS[design].ink
}

/**
 * What stands in for the photograph when the host gave none: the two initials of a couple
 * ("Camille & Sacha" gives "C & S"), else the first number of the title ("Les 40 ans de Léa"
 * gives "40"), else the initials of its first two words that are not little words.
 */
export const monogramOf = (title: string): string => {
  const words = title
    .split(/[\s&,·]+/)
    .filter((word) => /\p{L}/u.test(word) && !LITTLE_WORDS.has(word.toLowerCase()))
  if (/&|\set\s|\sand\s/i.test(title) && words.length >= 2) {
    return `${initialOf(words[0])} & ${initialOf(words[1])}`
  }
  const number = /[0-9]+/.exec(title)
  if (number !== null) return number[0]
  const letters = words.slice(0, 2).map(initialOf).join('')
  return letters === '' ? '★' : letters
}

const LITTLE_WORDS = new Set(['et', 'and', 'de', 'des', 'du', 'la', 'le', 'les', 'the', 'of', 'l'])

const initialOf = (word: string | undefined): string =>
  (word ?? '')
    .replace(/[^\p{L}0-9]/gu, '')
    .charAt(0)
    .toUpperCase()

/** The part of a "date · place" line before its first separator: the date, for a stamp. */
export const datePartOf = (line: string): string => line.split('·')[0]?.trim() ?? line

/** Host texts, each capped where the longest design still lays it out. */
export const PRINT_TEXT_LIMITS = {
  title: 60,
  tagline: 70,
  note: 140,
  date: 50,
  table: 18,
} as const

export type PrintTextField = keyof typeof PRINT_TEXT_LIMITS

/** Grille's disc: a flat colour (blended into the figure) or its outline only (spec 46 §4.6). */
export const GRILLE_DISCS = ['fill', 'outline'] as const
export type GrilleDisc = (typeof GRILLE_DISCS)[number]
export const DEFAULT_GRILLE_DISC: GrilleDisc = 'fill'
export const isGrilleDisc = (value: unknown): value is GrilleDisc =>
  typeof value === 'string' && (GRILLE_DISCS as readonly string[]).includes(value)

/**
 * The legibility floor of every text of a design of spec 46, in `cqw` of the card: 7 pt on an A6
 * card (2.35 x 1.05 mm x 2.83 pt/mm). A text shrinks to it and no further, and then it is reported
 * (`data-clipped`), never cut.
 */
export const TEXT_FLOOR_CQW = 2.35
