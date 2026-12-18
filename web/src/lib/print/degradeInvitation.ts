import { SHORT_MESSAGE_MAX, shortMessageOf } from '../invite/cardTexts'
import type { PrintCardInvitation } from './cardInvitation'

/**
 * What an invitation card gives up when its design has no room (spec 46 §4.2.3, §6.0): the optional
 * blocks go **before any text is cut or shrunk below 7 pt**, in a fixed order taken from the mock-up
 * (`invitations.html`): the « tenue » line first, then the programme, then the host's word cut to
 * 64 characters (at a whole word, with an ellipsis). Past that the title, the place or the address
 * are too long for the design, and the workshop asks the host to shorten them.
 *
 * Pure: the caller measures. `degradeInvitation` takes the measure as a function, the React hook
 * (`useDegradedInvitation`) takes the steps one by one, between two renders, with the same
 * {@link degradeStep}.
 */
export type DroppedBlock = 'dress' | 'programme' | 'word'

/** The order in which the blocks are given up. */
export const DEGRADE_ORDER: readonly DroppedBlock[] = ['dress', 'programme', 'word']

/** The characters the host's word keeps once it is the first block of the card to go short. */
export const WORD_DEGRADED_MAX = 64

export interface Degraded {
  readonly invitation: PrintCardInvitation
  readonly dropped: readonly DroppedBlock[]
}

export interface DegradeOptions {
  /** The programme is the content of the design (Carnet de bal), not an option: it is never given up. */
  readonly keepProgramme?: boolean
}

const without = (
  invitation: PrintCardInvitation,
  block: DroppedBlock,
): PrintCardInvitation | null => {
  switch (block) {
    case 'dress':
      return invitation.dress === null ? null : { ...invitation, dress: null }
    case 'programme':
      return invitation.moments.length === 0 ? null : { ...invitation, moments: [] }
    case 'word': {
      const short = shortMessageOf(invitation.message, WORD_DEGRADED_MAX)
      if (invitation.message === null || short === invitation.message) return null
      // The full word is on the invitation page: the card says so, as with the 140-character cut.
      return { ...invitation, message: short, more: invitation.more ?? invitation.moreLabel }
    }
  }
}

/**
 * The next card, one block further down the order, or `null` when nothing is left to give up. A
 * block the card does not carry (no « tenue » line) is passed over without being reported.
 */
export const degradeStep = (current: Degraded, options: DegradeOptions = {}): Degraded | null => {
  for (const block of DEGRADE_ORDER) {
    if (current.dropped.includes(block)) continue
    if (block === 'programme' && options.keepProgramme === true) continue
    const next = without(current.invitation, block)
    if (next === null) continue
    return { invitation: next, dropped: [...current.dropped, block] }
  }
  return null
}

/**
 * Gives blocks up, in order, until `fits` says the card holds its texts at 7 pt or more; stops at
 * the first card that fits, or at the last one there is.
 */
export const degradeInvitation = (
  invitation: PrintCardInvitation,
  fits: (candidate: PrintCardInvitation) => boolean,
  options: DegradeOptions = {},
): Degraded => {
  let current: Degraded = { invitation, dropped: [] }
  while (!fits(current.invitation)) {
    const next = degradeStep(current, options)
    if (next === null) break
    current = next
  }
  return current
}

/** The word's own limit, for a caller that needs to compare. */
export const WORD_FULL_MAX = SHORT_MESSAGE_MAX

/** The same blocks given up on another card (a household's own, with its own moments). */
export const withoutBlocks = (
  invitation: PrintCardInvitation,
  dropped: readonly DroppedBlock[],
): PrintCardInvitation =>
  dropped.reduce<PrintCardInvitation>((card, block) => without(card, block) ?? card, invitation)
