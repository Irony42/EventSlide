import type { HostUpdatedRsvp } from '../../../application/usecases/guestRsvps/hostUpdateRsvp'
import type { GuestRsvp } from '../../../domain/guestRsvps/rsvp'
import type { RsvpSettings } from '../../../domain/guestRsvps/rsvpSettings'
import type { RsvpStats } from '../../../domain/guestRsvps/rsvpStats'
import type { RsvpForm, RsvpMoment } from '../../../domain/guestRsvps/rsvpForm'
import type { RsvpFormView } from '../../../application/usecases/guestRsvps/getRsvpForm'
import type { GuestRsvpPageView } from '../../../application/usecases/guestInvites/viewGuestInvite'
import type { ImportedHouseholds } from '../../../application/usecases/guestRsvps/importHouseholds'
import type { HostHousehold } from '../../../application/usecases/guestRsvps/householdAccess'
import type { ViewedHousehold } from '../../../application/usecases/guestRsvps/viewHousehold'
import type { RsvpList } from '../../../application/usecases/guestRsvps/listRsvps'
import type {
  GuestOwnRsvpDto,
  GuestMailDto,
  GuestOwnRsvpResponseDto,
  GuestRsvpCreatedDto,
  GuestHouseholdResponseDto,
  GuestRsvpPageDto,
  HouseholdDto,
  HouseholdImportResponseDto,
  HouseholdListResponseDto,
  HouseholdResponseDto,
  RsvpDto,
  RsvpFormDto,
  RsvpFormResponseDto,
  RsvpMomentDto,
  RsvpListResponseDto,
  RsvpResponseDto,
  RsvpSettingsDto,
  RsvpStatsDto,
} from './dto'

/**
 * The host's side of the guests' replies, as the wire carries it (spec 30). Nothing here decides:
 * the state, the closing instant and the erasure date are the use case's, and the figures are the
 * domain's one `statsOf`.
 */

const isoOrNull = (date: Date | null): string | null => (date === null ? null : date.toISOString())

/** A moment and the parts of its programme the host gave (spec 33): an absent part stays absent. */
const toMomentDto = ({ id, label, day, time, place }: RsvpMoment): RsvpMomentDto => ({
  id,
  label,
  ...(day === undefined ? {} : { day }),
  ...(time === undefined ? {} : { time }),
  ...(place === undefined ? {} : { place }),
})

const toFormDto = (form: RsvpForm): RsvpFormDto => ({
  maybe: form.maybe,
  partySize: { enabled: form.partySize.enabled, max: form.partySize.max },
  kidsSeparate: form.kidsSeparate,
  diet: form.diet,
  companionNames: form.companionNames,
  meals: { enabled: form.meals.enabled, options: [...form.meals.options] },
  questions: form.questions.map((question) => ({
    id: question.id,
    label: question.label,
    kind: question.kind,
    ...(question.options === undefined ? {} : { options: [...question.options] }),
  })),
  visibility: form.visibility,
  capacity: form.capacity,
  moments: form.moments.map(toMomentDto),
  absentNote: form.absentNote,
})

interface SettingsView {
  readonly invite: unknown
  readonly settings: RsvpSettings
  readonly state: RsvpSettingsDto['state']
  readonly closesAt: Date | null
  readonly erasedAt: Date | null
}

const toSettingsDto = (view: SettingsView): RsvpSettingsDto => ({
  invited: view.invite !== null,
  enabled: view.settings.enabled,
  deadline: view.settings.deadline,
  closedAt: isoOrNull(view.settings.closedAt),
  form: toFormDto(view.settings.form),
  state: view.state,
  closesAt: isoOrNull(view.closesAt),
  erasedAt: isoOrNull(view.erasedAt),
})

/**
 * `hasMail` is the list's own fact (one read for the page, `GET …/rsvps`): a single reply answered after a write says
 * `false`, and the page keeps the envelope it already had. `mailOnPromote` is the same kind of fact: a promotion of this reply would
 * write to the guest now (an address, and a relay, the gate and the start date); the list says it, a write answers `false`. **The address is never in a DTO.**
 */
export const toRsvpDto = (rsvp: GuestRsvp, hasMail = false, mailOnPromote = false): RsvpDto => ({
  id: rsvp.id,
  householdId: rsvp.householdId,
  name: rsvp.name,
  answer: rsvp.answer,
  adults: rsvp.adults,
  kids: rsvp.kids,
  diet: rsvp.diet,
  message: rsvp.message,
  source: rsvp.source,
  hasMail,
  mailOnPromote,
  details: {
    companions: [...rsvp.details.companions],
    meals: [...rsvp.details.meals],
    answers: rsvp.details.answers.map(({ questionId, label, value }) => ({
      questionId,
      label,
      value,
    })),
    moments: [...rsvp.details.moments],
    showName: rsvp.details.showName,
  },
  createdAt: rsvp.createdAt.toISOString(),
  updatedAt: rsvp.updatedAt.toISOString(),
})

export const toRsvpResponseDto = (rsvp: GuestRsvp): RsvpResponseDto => ({ rsvp: toRsvpDto(rsvp) })

/**
 * The answer to the host's correction (`PUT …/rsvps/:id`): the reply, and, when the correction was a promotion that tried to write
 * to the guest (spec 45, G3), what became of the mail. `guestMail` is absent for any other correction.
 */
export const toRsvpUpdatedDto = (updated: HostUpdatedRsvp): RsvpResponseDto => ({
  rsvp: toRsvpDto(updated.rsvp),
  ...(updated.guestMail === 'none' ? {} : { guestMail: updated.guestMail }),
})

export const toRsvpFormResponseDto = (view: RsvpFormView): RsvpFormResponseDto => ({
  rsvpForm: toSettingsDto(view),
})

const toStatsDto = (stats: RsvpStats): RsvpStatsDto => ({
  yes: { ...stats.yes },
  maybe: { ...stats.maybe },
  no: { ...stats.no },
  waitlist: { ...stats.waitlist },
  diets: stats.diets.map(({ name, diet }) => ({ name, diet })),
  meals: stats.meals.map(({ label, count }) => ({ label, count })),
  noReply: { ...stats.noReply },
  moments: stats.moments.map(({ id, label, yes, maybe }) => ({
    id,
    label,
    yes: { ...yes },
    maybe: { ...maybe },
  })),
  noMoment: { ...stats.noMoment },
})

export const toRsvpListResponseDto = (view: RsvpList): RsvpListResponseDto => ({
  rsvpForm: toSettingsDto(view),
  rsvps: view.rsvps.map((rsvp) =>
    toRsvpDto(rsvp, view.withMail.has(rsvp.id), view.mailOnPromote.has(rsvp.id)),
  ),
  stats: toStatsDto(view.stats),
  unseen: view.unseen,
  rsvpDigest: view.rsvpDigest,
  mailCount: view.mailCount,
  guestMails: view.guestMails,
  unsentGuestMails: view.unsentGuestMails,
})

/** What a guest reads of their own reply: nothing they could not already have typed. */
export const toGuestOwnRsvpDto = (rsvp: GuestRsvp): GuestOwnRsvpDto => ({
  name: rsvp.name,
  answer: rsvp.answer,
  adults: rsvp.adults,
  kids: rsvp.kids,
  diet: rsvp.diet,
  message: rsvp.message,
  companions: [...rsvp.details.companions],
  meals: [...rsvp.details.meals],
  answers: rsvp.details.answers.map(({ questionId, label, value }) => ({
    questionId,
    label,
    value,
  })),
  moments: [...rsvp.details.moments],
  showName: rsvp.details.showName,
  absentNoteSent: rsvp.absentNoteGuestId !== null,
  updatedAt: rsvp.updatedAt.toISOString(),
})

/** `mail` is the masked address the reply holds, or `null` (spec 45): never the address itself. */
export const toGuestOwnRsvpResponseDto = (
  rsvp: GuestRsvp,
  mail: string | null = null,
): GuestOwnRsvpResponseDto => ({
  rsvp: toGuestOwnRsvpDto(rsvp),
  mail: mail === null ? null : ({ masked: mail } satisfies GuestMailDto),
})

/** `201`: the reply, and the token to keep, shown once. */
export const toGuestRsvpCreatedDto = (created: {
  readonly rsvp: GuestRsvp
  readonly editToken: string
  readonly mail: string | null
  readonly receipt: 'sending' | 'none'
}): GuestRsvpCreatedDto => ({
  ...toGuestOwnRsvpResponseDto(created.rsvp, created.mail),
  editToken: created.editToken,
  receipt: created.receipt,
})

export const toHouseholdDto = ({ household, reply }: HostHousehold): HouseholdDto => ({
  id: household.id,
  name: household.name,
  places: household.places,
  moments: household.moments === null ? null : [...household.moments],
  token: household.token.value,
  remindedAt: isoOrNull(household.remindedAt),
  createdAt: household.createdAt.toISOString(),
  updatedAt: household.updatedAt.toISOString(),
  reply: reply === null ? null : { id: reply.id, answer: reply.answer, people: reply.people },
})

export const toHouseholdResponseDto = (view: HostHousehold): HouseholdResponseDto => ({
  household: toHouseholdDto(view),
})

export const toHouseholdListResponseDto = (
  views: readonly HostHousehold[],
): HouseholdListResponseDto => ({ households: views.map(toHouseholdDto) })

export const toHouseholdImportResponseDto = (
  imported: ImportedHouseholds,
): HouseholdImportResponseDto => ({
  households: imported.households.map((household) => toHouseholdDto({ household, reply: null })),
  skipped: imported.skipped.map(({ line, reason }) => ({ line, reason })),
})

/** What a household reads of itself: its name, its places and its own reply. No token, no id. */
export const toGuestHouseholdResponseDto = (
  viewed: ViewedHousehold,
  mail: string | null = null,
): GuestHouseholdResponseDto => ({
  household: {
    name: viewed.household.name,
    places: viewed.household.places,
    moments: viewed.moments.map(toMomentDto),
    ...(viewed.rsvp === null ? {} : { rsvp: toGuestOwnRsvpDto(viewed.rsvp) }),
  },
  mail: mail === null ? null : ({ masked: mail } satisfies GuestMailDto),
})

/** What the invitation page says about answering: the form the guest must see, and the proof if the host chose one. */
export const toGuestRsvpPageDto = (view: GuestRsvpPageView): GuestRsvpPageDto => ({
  state: view.state,
  deadline: view.deadline,
  absentNoteAvailable: view.absentNoteAvailable,
  mailOffered: view.mailOffered,
  form: {
    ...view.form,
    meals: { enabled: view.form.meals.enabled, options: [...view.form.meals.options] },
    moments: view.form.moments.map(toMomentDto),
    questions: view.form.questions.map((question) => ({
      id: question.id,
      label: question.label,
      kind: question.kind,
      ...(question.options === undefined ? {} : { options: [...question.options] }),
    })),
  },
  ...(view.proof === null
    ? {}
    : { proof: { count: view.proof.count, names: [...view.proof.names] } }),
})
