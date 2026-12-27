import {
  programmeLabelsOf,
  programmeSlotsOf,
  momentsLosingLetters,
  type ProgrammeLabels,
  type ProgrammeSlot,
} from '../../../domain/book/bookProgramme'
import type { EventId } from '../../../domain/shared/ids'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'

/**
 * What the book reads of the invitation (spec 47, PR 6): two reads, **no write**. The port is
 * the invitation repository narrowed to those two reads.
 */
export type BookProgrammeSource = Pick<GuestInviteRepository, 'findByEvent' | 'findRsvpSettings'>

export interface BookProgramme {
  /** The moments placed in time, for the composition. */
  readonly slots: readonly ProgrammeSlot[]
  /** Their words, for the drawing. */
  readonly labels: ProgrammeLabels
  /** The moments whose words the fonts do not carry in full: told in the proof. */
  readonly losingLetters: ReturnType<typeof momentsLosingLetters>
}

const NONE: BookProgramme = { slots: [], labels: new Map(), losingLetters: new Map() }

/**
 * The programme of the event's invitation as it stands **now**. No invitation, a cancelled one, one
 * without a start, or no moment: nothing. Called once to compose and again when the pages are drawn,
 * so a moment renamed or deleted in between is followed.
 */
export const readBookProgramme = async (
  source: BookProgrammeSource,
  eventId: EventId,
): Promise<BookProgramme> => {
  const invite = await source.findByEvent(eventId)
  if (invite === null || invite.cancelledAt !== null) return NONE
  const settings = await source.findRsvpSettings(eventId)
  if (settings === null) return NONE
  const moments = settings.form.moments
  if (moments.length === 0) return NONE
  return {
    slots: programmeSlotsOf(invite.content, moments),
    labels: programmeLabelsOf(moments),
    losingLetters: momentsLosingLetters(moments),
  }
}
