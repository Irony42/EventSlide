import type { Transport } from '../../http'
import type {
  EventMenuDto,
  EventMenuResponseDto,
  GuestAbsentNoteResponseDto,
  GuestInviteAddressDto,
  GuestInviteCancellationDto,
  GuestInvitePageDto,
  GuestInviteResponse,
  GuestOwnRsvpResponseDto,
  GuestHouseholdResponseDto,
  GuestRsvpCreatedDto,
  HouseholdImportResponseDto,
  HouseholdListResponseDto,
  HouseholdResponseDto,
  PushKeyResponseDto,
  RsvpFormResponseDto,
  RsvpListResponseDto,
  RsvpResponseDto,
} from '../dto'
import { encode } from './shared'

// The guest invitation (spec 29): what a guest opens by its link, and the owner's side of it.

/**
 * What a save sends: every field optional. **An absent one is left as it was, `null` clears it**;
 * the instants are ISO 8601 with an offset, and a start needs the zone it is read in.
 */
export interface GuestInviteInput {
  readonly title?: string | null
  readonly startsAt?: string | null
  readonly endsAt?: string | null
  readonly timeZone?: string | null
  readonly venueName?: string | null
  readonly address?: string | null
  readonly message?: string | null
  readonly language?: string
  /** The practical blocks sent whole, in order (spec 33); `[]` clears them. */
  readonly practicalInfo?: readonly {
    readonly kind: 'dress' | 'stay' | 'travel' | 'kids' | 'gifts' | 'other'
    readonly title?: string | null
    readonly text: string
    readonly url?: string | null
  }[]
  /** Keep the address for those who answer "yes" or "maybe" (spec 33). */
  readonly addressAfterReply?: boolean
  /** The invitation's own switch for the mails to guests (spec 45). */
  readonly guestMails?: boolean
}

/**
 * What a guest sends of their reply (spec 30): the same fields the form asks. Nothing else is
 * accepted by the server: no source, no household, no token.
 */
export interface GuestRsvpInput {
  readonly name: string
  readonly answer: 'yes' | 'maybe' | 'no'
  readonly adults?: number
  readonly kids?: number
  readonly diet?: string | null
  readonly message?: string | null
  readonly companions?: readonly string[]
  readonly meals?: readonly string[]
  readonly answers?: readonly { readonly questionId: string; readonly value: string }[]
  /** Ids of the moments the guest comes to (lot 4). */
  readonly moments?: readonly string[]
  readonly showName?: boolean
  /** Spec 45: the address to write to (G1); `null` erases it; absent leaves it as it was. */
  readonly email?: string | null
}

/** What a browser's `PushSubscription.toJSON()` holds, less its expiry: the address and the two keys. */
export interface PushSubscriptionInput {
  readonly endpoint: string
  readonly keys: { readonly p256dh: string; readonly auth: string }
}

/** The word of a guest who cannot come (lot 4): the guestbook's own text, and the honeypot a person leaves empty. */
export interface AbsentNoteInput {
  readonly text: string
  /** Who signs it, as the guest edited it (40 characters at most); absent: the first word of the reply's name. */
  readonly signature?: string
  readonly website?: string
}

/** "Recevoir mon lien" (spec 45, G2): the address the guest gave, and the honeypot a person leaves empty. */
export interface GuestRecoverInput {
  readonly email: string
  readonly website?: string
}

/** The creation adds the honeypot: a hidden field a person leaves empty and a script fills. */
export interface GuestRsvpCreateInput extends GuestRsvpInput {
  readonly website?: string
}

/**
 * What a host saves of the replies' settings (spec 30): every field optional, **an absent one is
 * left as it was**, `null` clears the deadline. The questions are sent whole: one with an `id` is an existing one, one without gets its id from the server.
 */
export interface RsvpFormInput {
  readonly enabled?: boolean
  readonly deadline?: string | null
  readonly form?: {
    readonly maybe?: boolean
    readonly partySize?: { readonly enabled?: boolean; readonly max?: number }
    readonly kidsSeparate?: boolean
    readonly diet?: boolean
    /** The word of those who cannot come, in the guestbook (lot 4). */
    readonly absentNote?: boolean
    readonly companionNames?: boolean
    readonly meals?: { readonly enabled?: boolean; readonly options?: readonly string[] }
    readonly visibility?: 'off' | 'count' | 'names'
    /** People at most; `null` lifts the limit (lot 4). */
    readonly capacity?: number | null
    /** The moments sent whole, in order: one with an `id` is an existing one (lot 4). */
    readonly moments?: readonly {
      readonly id?: string
      readonly label: string
      /** The programme (spec 33): days after the first, `HH:MM`, a venue's name; `null` clears. */
      readonly day?: number | null
      readonly time?: string | null
      readonly place?: string | null
    }[]
    readonly questions?: readonly {
      readonly id?: string
      readonly label: string
      readonly kind: 'text' | 'choice'
      readonly options?: readonly string[]
    }[]
  }
}

/** What the host types of a reply (spec 30): the guest's fields, judged by the same form. */
export interface RsvpReplyInput {
  readonly name: string
  /** `waitlist` only keeps a reply that is already on the waiting list; `yes` then promotes it. */
  readonly answer: 'yes' | 'maybe' | 'no' | 'waitlist'
  readonly adults?: number
  readonly kids?: number
  readonly diet?: string | null
  readonly message?: string | null
  readonly companions?: readonly string[]
  readonly meals?: readonly string[]
  readonly answers?: readonly { readonly questionId: string; readonly value: string }[]
  readonly moments?: readonly string[]
}

/** What the host types of a household (spec 30, lot 3). */
export interface HouseholdInput {
  readonly name: string
  readonly places: number
  /** `null`: all the form's moments; absent: unchanged (lot 4). */
  readonly moments?: readonly string[] | null
}

/** The guest's token travels in this header, never in a path or a query (those reach access logs). */
const rsvpToken = (editToken: string): Readonly<Record<string, string>> => ({
  'X-Rsvp-Token': editToken,
})

/** The household's link travels in this header, never in a path or a query (those reach access logs). */
const householdToken = (token: string): Readonly<Record<string, string>> => ({
  'X-Household-Token': token,
})

export const guestInviteApi = (transport: Transport) => ({
  /**
   * What the invitation's page shows. `404 guestInvite.notAvailable` for a link that is dead,
   * whatever killed it: the server gives one answer for all of them.
   */
  guestInvitePage: (token: string, signal?: AbortSignal): Promise<GuestInvitePageDto> =>
    transport.get(`/api/i/${encode(token)}`, undefined, signal),

  /**
   * A guest answers (spec 30): `201` with the reply and **the token to keep**, shown once.
   * `409 rsvp.closed` / `rsvp.off`, `409 rsvp.tooMany`, the domain's `400 rsvp.*` codes.
   */
  guestRsvpCreate: (
    token: string,
    input: GuestRsvpCreateInput,
    signal?: AbortSignal,
  ): Promise<GuestRsvpCreatedDto> => transport.post(`/api/i/${encode(token)}/rsvp`, input, signal),

  /**
   * "Ne plus recevoir" (spec 45): the stop token of a mail erases the address. `204` for any token, known or not,
   * so nothing here says whether a token was good.
   */
  guestMailStop: (stopToken: string, signal?: AbortSignal): Promise<void> =>
    transport.post(`/api/i/mail-stop/${encode(stopToken)}`, {}, signal),

  /**
   * "Recevoir mon lien" (spec 45, G2): `202` whatever the address, so nothing here says whether it was known; the
   * mail, if any, leaves after the answer.
   */
  guestRecoverRequest: (
    token: string,
    input: GuestRecoverInput,
    signal?: AbortSignal,
  ): Promise<{ readonly requested: true }> =>
    transport.post(`/api/i/${encode(token)}/rsvp/recover`, input, signal),

  /**
   * Opens the recovery link of a mail: `200` with a **new** edit token (the old one stops), or
   * `404 rsvp.recoverExpired` for a link that is unknown, expired or already opened.
   */
  guestRecoverConfirm: (
    token: string,
    recoverToken: string,
    signal?: AbortSignal,
  ): Promise<{ readonly editToken: string }> =>
    transport.post(`/api/i/${encode(token)}/rsvp/recover/confirm`, { recoverToken }, signal),

  /**
   * What a household's personal link opens (spec 30, lot 3): its name, its places and its reply if it
   * gave one. `404 rsvp.notFound` for a link the box does not know (another event's, changed, deleted).
   */
  guestHousehold: (
    token: string,
    household: string,
    signal?: AbortSignal,
  ): Promise<GuestHouseholdResponseDto> =>
    transport.get(
      `/api/i/${encode(token)}/household`,
      undefined,
      signal,
      householdToken(household),
    ),

  /**
   * The household answers: `201` for its first reply, `200` when it changed the one it had (a
   * household has one reply). No reply token comes back: the link is the key.
   */
  guestHouseholdRsvpCreate: (
    token: string,
    household: string,
    input: GuestRsvpCreateInput,
    signal?: AbortSignal,
  ): Promise<GuestOwnRsvpResponseDto> =>
    transport.post(`/api/i/${encode(token)}/rsvp`, input, signal, householdToken(household)),

  guestHouseholdRsvpUpdate: (
    token: string,
    household: string,
    input: GuestRsvpInput,
    signal?: AbortSignal,
  ): Promise<GuestOwnRsvpResponseDto> =>
    transport.put(`/api/i/${encode(token)}/rsvp`, input, signal, householdToken(household)),

  guestHouseholdRsvpDelete: (
    token: string,
    household: string,
    signal?: AbortSignal,
  ): Promise<void> =>
    transport.del(`/api/i/${encode(token)}/rsvp`, signal, householdToken(household)),

  /**
   * The address a host keeps for those who come (spec 33), with the key to a "yes" or "maybe" reply:
   * the reply's own token, or the household's link. `403 guestInvite.addressForReplies` otherwise.
   */
  guestInviteAddress: (
    token: string,
    key: { readonly editToken: string } | { readonly household: string },
    signal?: AbortSignal,
  ): Promise<GuestInviteAddressDto> =>
    transport.get(
      `/api/i/${encode(token)}/address`,
      undefined,
      signal,
      'editToken' in key ? rsvpToken(key.editToken) : householdToken(key.household),
    ),

  /** The reply the token stands for; `404 rsvp.notFound` for a token the box does not know. */
  guestRsvp: (
    token: string,
    editToken: string,
    signal?: AbortSignal,
  ): Promise<GuestOwnRsvpResponseDto> =>
    transport.get(`/api/i/${encode(token)}/rsvp`, undefined, signal, rsvpToken(editToken)),

  /** Only while the window is open (`409 rsvp.closed`). */
  guestRsvpUpdate: (
    token: string,
    editToken: string,
    input: GuestRsvpInput,
    signal?: AbortSignal,
  ): Promise<GuestOwnRsvpResponseDto> =>
    transport.put(`/api/i/${encode(token)}/rsvp`, input, signal, rsvpToken(editToken)),

  /** Always, while the page is served: the right to erase does not end with the window. */
  guestRsvpDelete: (token: string, editToken: string, signal?: AbortSignal): Promise<void> =>
    transport.del(`/api/i/${encode(token)}/rsvp`, signal, rsvpToken(editToken)),

  /**
   * The word of a guest who answered "no", left in the guestbook (lot 4): the reply's own token, or a
   * household's link, in its header. `409 rsvp.absentNoteUnavailable | rsvp.absentNoteSent`, the guestbook's
   * own codes for the text. `website` is the honeypot.
   */
  guestAbsentNote: (
    token: string,
    key: { readonly editToken: string } | { readonly household: string },
    input: AbsentNoteInput,
    signal?: AbortSignal,
  ): Promise<GuestAbsentNoteResponseDto> =>
    transport.post(
      `/api/i/${encode(token)}/absent-note`,
      input,
      signal,
      'editToken' in key ? rsvpToken(key.editToken) : householdToken(key.household),
    ),

  /** The replies page: every reply, the figures, how many the caller has not seen. */
  rsvps: (slug: string, signal?: AbortSignal): Promise<RsvpListResponseDto> =>
    transport.get(`/api/events/${encode(slug)}/rsvps`, undefined, signal),

  /** "Ajouter une réponse": a reply the host types, not held to the places. */
  addRsvp: (slug: string, input: RsvpReplyInput): Promise<RsvpResponseDto> =>
    transport.post(`/api/events/${encode(slug)}/rsvps`, input),

  /** The whole reply is sent again, judged by the form of the moment. */
  updateRsvp: (slug: string, id: string, input: RsvpReplyInput): Promise<RsvpResponseDto> =>
    transport.put(`/api/events/${encode(slug)}/rsvps/${encode(id)}`, input),

  deleteRsvp: (slug: string, id: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/rsvps/${encode(id)}`),

  /** The owner ticks or unticks the daily summary of the replies for this event, `204` (spec 32, R2). */
  setRsvpDigest: (slug: string, on: boolean): Promise<void> =>
    transport.put(`/api/events/${encode(slug)}/rsvp-digest`, { on }),

  /** The host looked: the badge counts from now on. */
  markRsvpsSeen: (slug: string): Promise<void> =>
    transport.post(`/api/events/${encode(slug)}/rsvps/seen`, {}),

  /** The guest list: every household, in the order it was listed, with its link and its reply. */
  households: (slug: string, signal?: AbortSignal): Promise<HouseholdListResponseDto> =>
    transport.get(`/api/events/${encode(slug)}/households`, undefined, signal),

  /** A household with a link of its own; `409 rsvp.inviteRequired`, `409 household.tooMany`. */
  addHousehold: (slug: string, input: HouseholdInput): Promise<HouseholdResponseDto> =>
    transport.post(`/api/events/${encode(slug)}/households`, input),

  updateHousehold: (
    slug: string,
    id: string,
    input: HouseholdInput,
  ): Promise<HouseholdResponseDto> =>
    transport.put(`/api/events/${encode(slug)}/households/${encode(id)}`, input),

  /** The household leaves the list; its reply is kept, filed under nobody. */
  deleteHousehold: (slug: string, id: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/households/${encode(id)}`),

  /** "Coller une liste": one household per line, `Nom ; places`. Says what it left out. */
  importHouseholds: (slug: string, text: string): Promise<HouseholdImportResponseDto> =>
    transport.post(`/api/events/${encode(slug)}/households/import`, { text }),

  /** The dialog's read (spec 45): is the party cancelled, and how many guests will the next act write to. */
  guestInviteCancellation: (
    slug: string,
    signal?: AbortSignal,
  ): Promise<GuestInviteCancellationDto> =>
    transport.get(`/api/events/${encode(slug)}/guest-invite/cancellation`, undefined, signal),

  /** "Annuler la fête": the replies close, the guests who left an address are told. */
  cancelGuestInvite: (slug: string): Promise<void> =>
    transport.post(`/api/events/${encode(slug)}/guest-invite/cancel`, {}),

  /** "Rétablir": the replies stay closed, the guests who were told of the cancellation are told it is back. */
  restoreGuestInvite: (slug: string): Promise<void> =>
    transport.post(`/api/events/${encode(slug)}/guest-invite/restore`, {}),

  /** "Changer le lien": the old link stops at once. */
  rotateHousehold: (slug: string, id: string): Promise<HouseholdResponseDto> =>
    transport.post(`/api/events/${encode(slug)}/households/${encode(id)}/rotate`, {}),

  /** The host's own note "relancé": EventSlide sends nothing. */
  remindHousehold: (slug: string, id: string): Promise<HouseholdResponseDto> =>
    transport.post(`/api/events/${encode(slug)}/households/${encode(id)}/reminded`, {}),

  /** "Associer à un foyer": `null` detaches the reply. `409 household.alreadyAnswered`. */
  fileRsvpUnderHousehold: (
    slug: string,
    rsvpId: string,
    householdId: string | null,
  ): Promise<RsvpResponseDto> =>
    transport.post(`/api/events/${encode(slug)}/rsvps/${encode(rsvpId)}/household`, {
      householdId,
    }),

  /** The box's public push key, or `null` while it has none (the checkbox is then not offered). */
  pushKey: (signal?: AbortSignal): Promise<PushKeyResponseDto> =>
    transport.get('/api/push/key', undefined, signal),

  /** Subscribes this browser to the event's replies (the owner's); `204`, nothing comes back. */
  subscribePush: (slug: string, input: PushSubscriptionInput): Promise<void> =>
    transport.post(`/api/events/${encode(slug)}/push-subscription`, input),

  /** Forgets this browser for the event: idempotent, any member. */
  unsubscribePush: (slug: string, endpoint: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/push-subscription`, undefined, undefined, {
      endpoint,
    }),

  /** A sign-out: this browser, forgotten for every event of the account. Idempotent. */
  unsubscribePushEverywhere: (endpoint: string): Promise<void> =>
    transport.del('/api/push-subscriptions', undefined, undefined, { endpoint }),

  /** The replies as a spreadsheet, for the browser to download. */
  rsvpExportUrl: (slug: string, view: 'all' | 'caterer' = 'all'): string =>
    `/api/events/${encode(slug)}/rsvps/export?view=${view}`,

  /** The owner's reading of the replies' settings: the defaults, with `invited: false`, before an invitation exists. */
  rsvpForm: (slug: string, signal?: AbortSignal): Promise<RsvpFormResponseDto> =>
    transport.get(`/api/events/${encode(slug)}/rsvp-form`, undefined, signal),

  /** `409 rsvp.inviteRequired` while the event has no invitation. */
  saveRsvpForm: (slug: string, input: RsvpFormInput): Promise<RsvpFormResponseDto> =>
    transport.put(`/api/events/${encode(slug)}/rsvp-form`, input),

  /** "Fermer les réponses": the host's hand on the window, whatever the deadline says. */
  closeRsvps: (slug: string): Promise<RsvpFormResponseDto> =>
    transport.post(`/api/events/${encode(slug)}/rsvp-form/close`, {}),

  reopenRsvps: (slug: string): Promise<RsvpFormResponseDto> =>
    transport.post(`/api/events/${encode(slug)}/rsvp-form/reopen`, {}),

  /** The owner's reading: `configured: false` and the blanks to start from until something is saved. */
  guestInvite: (slug: string, signal?: AbortSignal): Promise<GuestInviteResponse> =>
    transport.get(`/api/events/${encode(slug)}/guest-invite`, undefined, signal),

  saveGuestInvite: (slug: string, input: GuestInviteInput): Promise<GuestInviteResponse> =>
    transport.put(`/api/events/${encode(slug)}/guest-invite`, input),

  /**
   * The event's menu (spec 52), the host's: the empty menu, shown on the invitation, until one is saved. Never reads the
   * guests' replies; the owner and a co-organiser may, a moderator is `403 auth.forbidden`.
   */
  getEventMenu: (slug: string, signal?: AbortSignal): Promise<EventMenuResponseDto> =>
    transport.get(`/api/events/${encode(slug)}/menu`, undefined, signal),

  /** The whole menu; one with no course removes it. Judged field by field: `400 eventMenu.*`. */
  saveEventMenu: (slug: string, menu: EventMenuDto): Promise<EventMenuResponseDto> =>
    transport.put(`/api/events/${encode(slug)}/menu`, menu),

  /** "Activer l'invitation": needs a start (`400 guestInvite.needsDate`). */
  enableGuestInvite: (slug: string): Promise<GuestInviteResponse> =>
    transport.post(`/api/events/${encode(slug)}/guest-invite/enable`, {}),

  /** The text and the link are kept: switching on again gives the same link. */
  disableGuestInvite: (slug: string): Promise<GuestInviteResponse> =>
    transport.post(`/api/events/${encode(slug)}/guest-invite/disable`, {}),

  /** "Changer le lien": the old link, and every QR printed with it, stops at once. */
  rotateGuestInviteToken: (slug: string): Promise<GuestInviteResponse> =>
    transport.post(`/api/events/${encode(slug)}/guest-invite/rotate`, {}),
})
