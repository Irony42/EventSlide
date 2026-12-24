import type { GuestInviteInput } from '../../../lib/api/client'
import type { GuestInviteDto } from '../../../lib/api/dto'
import { draftsOf, practicalInput, type PracticalDraft } from './practicalDrafts'

/**
 * The invitation's form as the host edits it, and what it becomes on the wire.
 *
 * No rule lives here: the bounds are the server's, answered by code. **The date is not part of it**
 * (spec 54): it is the evening's, typed and saved by `EveningDateForm`.
 */

export interface InvitationForm {
  readonly title: string
  readonly venueName: string
  readonly address: string
  readonly message: string
  readonly language: string
  /** The practical blocks (spec 33), in the host's order. */
  readonly practicalInfo: readonly PracticalDraft[]
  /** Keep the address for those who answer "yes" or "maybe" (spec 33). */
  readonly addressAfterReply: boolean
}

/**
 * The form the server's answer fills: before anything is saved the language is the one the host is
 * reading in; after, it is exactly what was saved.
 */
export const formFromInvite = (invite: GuestInviteDto, readerLanguage: string): InvitationForm => ({
  title: invite.title ?? '',
  venueName: invite.venueName ?? '',
  address: invite.address ?? '',
  message: invite.message ?? '',
  language: invite.configured ? invite.language : readerLanguage,
  practicalInfo: draftsOf(invite.practicalInfo),
  addressAfterReply: invite.addressAfterReply,
})

/** The parts of the form an error can be tied to: it is shown under its field, and the field is focused. */
export type FormField = 'title' | 'venueName' | 'address' | 'message' | 'practicalInfo'

/**
 * Which field a server code is about, `null` for one that is not about a field (the zone, the
 * language, a refusal of the whole). Written as a table, so a code the server gains is a line here
 * and not a guess.
 */
const FIELD_OF_CODE: Readonly<Record<string, FormField>> = {
  'guestInvite.titleTooLong': 'title',
  'guestInvite.titleInvalid': 'title',
  'guestInvite.venueTooLong': 'venueName',
  'guestInvite.venueInvalid': 'venueName',
  'guestInvite.addressTooLong': 'address',
  'guestInvite.addressTooManyLines': 'address',
  'guestInvite.addressInvalid': 'address',
  'guestInvite.messageTooLong': 'message',
  'guestInvite.messageTooManyLines': 'message',
  'guestInvite.messageInvalid': 'message',
  'guestInvite.practicalInfoInvalid': 'practicalInfo',
  'guestInvite.practicalTextInvalid': 'practicalInfo',
  'guestInvite.practicalTitleInvalid': 'practicalInfo',
  'guestInvite.practicalUrlInvalid': 'practicalInfo',
}

export const fieldOfCode = (code: string): FormField | null => FIELD_OF_CODE[code] ?? null

/** The lines a host wrote, as the server counts them: blank lines do not count. */
export const lineCount = (text: string): number =>
  text.split(/\r\n|[\r\n\u2028\u2029]/).filter((line) => line.trim() !== '').length

const ADDRESS_MAX_LINES = 2
const MESSAGE_MAX_LINES = 8

export type SaveInput =
  | { readonly ok: true; readonly input: GuestInviteInput }
  | {
      readonly ok: false
      readonly field: FormField
      /** What is wrong, for the page to word: too many lines. */
      readonly reason: 'tooManyLines'
    }

const orNull = (text: string): string | null => (text.trim() === '' ? null : text)

/** What the host typed, as a save. A field left empty is sent as `null`, which clears it. */
export const inputFromForm = (form: InvitationForm): SaveInput => {
  if (lineCount(form.address) > ADDRESS_MAX_LINES) {
    return { ok: false, field: 'address', reason: 'tooManyLines' }
  }
  if (lineCount(form.message) > MESSAGE_MAX_LINES) {
    return { ok: false, field: 'message', reason: 'tooManyLines' }
  }

  return {
    ok: true,
    input: {
      title: orNull(form.title),
      venueName: orNull(form.venueName),
      address: orNull(form.address),
      message: orNull(form.message),
      language: form.language,
      practicalInfo: practicalInput(form.practicalInfo),
      addressAfterReply: form.addressAfterReply,
    },
  }
}
