import type { GuestInviteDto } from '../../../lib/api/dto'
import type { InvitationForm } from './invitationFormModel'
import { practicalPreview } from './practicalDrafts'

const orNull = (text: string): string | null => (text.trim() === '' ? null : text)

/**
 * The invitation as the host is writing it **right now**: the saved one with the form laid over
 * it, so the previews follow every keystroke instead of waiting for the save.
 *
 * The date is not typed here (spec 54): it is the saved evening's. The link, whether it is on and the
 * language of an invitation that is not saved are the server's.
 */
export const draftInvite = (saved: GuestInviteDto, form: InvitationForm): GuestInviteDto => {
  return {
    ...saved,
    title: orNull(form.title),
    venueName: orNull(form.venueName),
    address: orNull(form.address),
    message: orNull(form.message),
    language: form.language,
    practicalInfo: practicalPreview(form.practicalInfo),
    addressAfterReply: form.addressAfterReply,
  }
}
