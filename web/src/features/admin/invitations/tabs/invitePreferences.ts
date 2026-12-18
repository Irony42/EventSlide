import { isHexColour } from '../../print/printKit'
import {
  isInvitationDesign,
  isUndrawnInvitationDesign,
  type InvitationDesign,
} from '../../../../lib/print/printDesigns'
import { SHORT_MESSAGE_MAX, graphemeCount } from '../../../../lib/invite/cardTexts'

/**
 * What the host last chose for the invitation's card and image on this device, per event
 * (spec 29): the design, the colour, the format, the framing of the photo and the short word of the
 * card. The photograph itself is the print kit's (`printPhoto`, one pick for the table cards and the
 * invitation: half the storage). Shared by the paper
 * and the image so they stay one look. **Nothing here leaves the device**: the link and the token
 * are never stored (a stored link would outlive a change of it), and the server is told none of it.
 *
 * The same discipline as the table cards' preferences: read and written under `try/catch`
 * (a private window must leave the page working), and a value is kept only when it is of the
 * right kind.
 */

export type InviteFormat = 'card' | 'a5'

export const INVITE_STAMPS = ['venez', 'gratuit'] as const
export type InviteStamp = (typeof INVITE_STAMPS)[number]
export const INVITE_COLLARS = ['line', 'full'] as const
export type InviteCollar = (typeof INVITE_COLLARS)[number]
const isStamp = (value: unknown): value is InviteStamp =>
  INVITE_STAMPS.some((stamp) => stamp === value)

/** The shape of the image to share: a square for groups and messages, a story. */
export type InviteShot = 'square' | 'story'

export const INVITE_SHOTS: readonly InviteShot[] = ['square', 'story']
export const DEFAULT_INVITE_SHOT: InviteShot = 'square'

export const INVITE_FORMATS: readonly InviteFormat[] = ['card', 'a5']
export const DEFAULT_INVITE_FORMAT: InviteFormat = 'card'
export const DEFAULT_INVITE_DESIGN: InvitationDesign = 'essentiel'

export interface InvitePreferences {
  readonly design?: InvitationDesign
  /** `#rrggbb`; absent wears the event's own colour. */
  readonly colour?: string
  readonly format?: InviteFormat
  /** The word printed on the card **when the host wrote one of their own**; absent is the automatic cut. */
  readonly short?: string
  /** The image to share: its shape, and whether it shows the address (it does not by default). */
  readonly shot?: InviteShot
  readonly showAddress?: boolean
  /** Where the photograph is framed, in percent of its width and height. */
  readonly focusX?: number
  readonly focusY?: number
  /** Cahier Seyès: the word circled by hand (a word of the short word); absent is the automatic one. */
  readonly circled?: string
  /** Ronéo: the stamp's text (« Gratuit » is the host's own claim, never the default). */
  readonly stamp?: InviteStamp
  /** Bocal: print the gingham as a 25 % screen (saves ink); absent is full colour. */
  readonly eco?: boolean
  /** Cuvée: the collar is a flat band of green; absent is the hairline rule. */
  readonly collar?: InviteCollar
  /** Print the programme from the replies' moments (the host's choice; Carnet de bal always does). */
  readonly programme?: boolean
  /** Print the « tenue » line from the practical block, when the host wrote one. */
  readonly dress?: boolean
}

/** The longest word the host can circle: a word of the short word, never a sentence. */
const CIRCLED_MAX = 40

const keyFor = (slug: string): string => `eventslide.invite.${slug}`

const isFormat = (value: unknown): value is InviteFormat =>
  INVITE_FORMATS.some((format) => format === value)

const isPercent = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100

export const readInvitePreferences = (slug: string): InvitePreferences => {
  try {
    const raw = window.localStorage.getItem(keyFor(slug))
    if (raw === null) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return {}
    const {
      design,
      colour,
      format,
      short,
      focusX,
      focusY,
      shot,
      showAddress,
      circled,
      programme,
      dress,
      stamp,
      eco,
      collar,
    } = parsed as Record<string, unknown>
    return {
      // A design whose layout a later PR draws is not offered: a stored one falls back to the default.
      ...(isInvitationDesign(design) && !isUndrawnInvitationDesign(design) ? { design } : {}),
      ...(typeof circled === 'string' &&
      circled !== '' &&
      circled.length <= CIRCLED_MAX &&
      !/\s/.test(circled)
        ? { circled }
        : {}),
      ...(isStamp(stamp) ? { stamp } : {}),
      // Only the choice that is not the default is kept: `true` and `full`.
      ...(eco === true ? { eco } : {}),
      ...(collar === 'full' ? { collar } : {}),
      ...(typeof programme === 'boolean' ? { programme } : {}),
      ...(typeof dress === 'boolean' ? { dress } : {}),
      ...(isHexColour(colour) ? { colour: colour.toLowerCase() } : {}),
      ...(isFormat(format) ? { format } : {}),
      ...(typeof short === 'string' && graphemeCount(short) <= SHORT_MESSAGE_MAX ? { short } : {}),
      ...(INVITE_SHOTS.some((known) => known === shot) ? { shot: shot as InviteShot } : {}),
      ...(typeof showAddress === 'boolean' ? { showAddress } : {}),
      ...(isPercent(focusX) ? { focusX } : {}),
      ...(isPercent(focusY) ? { focusY } : {}),
    }
  } catch {
    return {}
  }
}

export const writeInvitePreferences = (slug: string, preferences: InvitePreferences): void => {
  try {
    window.localStorage.setItem(keyFor(slug), JSON.stringify(preferences))
  } catch {
    // Storage is a convenience; the page works without it.
  }
}
