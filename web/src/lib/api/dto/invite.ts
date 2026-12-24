// The guest invitation a guest opens by its link (spec 29).
import type { EventThemeDto } from './common'

/** One practical block of an invitation (spec 33): `title` for `other` only, `url` an `https://` link or `null`. */
export interface PracticalInfoDto {
  readonly kind: 'dress' | 'stay' | 'travel' | 'kids' | 'gifts' | 'other'
  readonly title: string | null
  readonly text: string
  readonly url: string | null
}

/**
 * A moment of the replies' form (spec 30, lot 4) and its programme (spec 33): `day` counts from the
 * invitation's first day (absent on that day), `time` is `HH:MM` in its zone, `place` a venue's name.
 */
export interface RsvpMomentDto {
  readonly id: string
  readonly label: string
  readonly day?: number
  readonly time?: string
  readonly place?: string
}

/** `GET /api/i/:token/address`: the address a host keeps for guests who answer "yes" or "maybe". */
export interface GuestInviteAddressDto {
  readonly address: string | null
}

/** The event's look without its venue photograph: see {@link GuestInvitePageDto.theme}. */
export type GuestInviteThemeDto = Omit<EventThemeDto, 'groundUrl'>

/**
 * What the invitation's public page shows. The state is the server's and the page never
 * recomputes it. `address` and `message` are **absent** once the event is `over`; `joinUrl` (a
 * path, `/join/<code>`) is present **only** while `joinable`; `logoUrl` (a path) only when the
 * event has a logo.
 */
export interface GuestInvitePageDto {
  /** The host's `guestSignupInvite`; the page adds the box's own condition (signup on) before it shows the line. */
  readonly signupInvite: boolean
  /** Whether and how the guest may answer (spec 30); with `state: 'off'` the page shows no block. */
  readonly rsvp: GuestRsvpPageDto
  readonly state: 'upcoming' | 'joinable' | 'over' | 'cancelled'
  readonly title: string
  readonly when: {
    readonly startsAt: string
    /** `false`: `startsAt` only names the day, and no hour is to be shown. */
    readonly startTimeKnown: boolean
    readonly endsAt: string | null
    readonly timeZone: string
  }
  readonly venueName: string | null
  readonly address?: string | null
  /** Present, `true`, when the address is kept for guests who answer "yes" or "maybe" (spec 33). */
  readonly addressHidden?: true
  readonly message?: string | null
  /** The host's practical blocks (spec 33); absent once `over`. */
  readonly practicalInfo?: readonly PracticalInfoDto[]
  /** The host's menu (spec 52); absent once `over` or `cancelled`, when the host hid it, and when there is none. */
  readonly menu?: readonly MenuCourseDto[]
  readonly language: string
  /** The event's accent hue, 0 to 359 (the same as `theme.accentHue`). */
  readonly accentHue: number
  /**
   * The event's look (spec 42): ambiance, accent, fonts, frame and, for a `custom` ambiance, its block,
   * so the page can wear the ambiance. **No `groundUrl`, on purpose**: the host's venue photograph is
   * served under a path that holds the event's slug, which a page reached by a token never reveals.
   * The page shows the ambiance's bundled ground, or none.
   */
  readonly theme: GuestInviteThemeDto
  readonly logoUrl?: string
  readonly joinUrl?: string
}

/** One course of the event's menu (spec 52): a label ('' when none) and its dishes, as the host wrote them. */
export interface MenuCourseDto {
  readonly label: string
  readonly dishes: readonly string[]
}

/** The event's menu (spec 52): its courses, and whether the guest invitation shows it. */
export interface EventMenuDto {
  readonly courses: readonly MenuCourseDto[]
  readonly showOnInvite: boolean
}

/** What both host routes of the menu answer. */
export interface EventMenuResponseDto {
  readonly menu: EventMenuDto
}

/**
 * The host's reading of the event's guest invitation. `configured` is `false` until the host first
 * saves: the content is then all `null`, there is no link yet, and `defaultTitle` and
 * `defaultStartsAt` (the event's own name and date) are what the form starts from. `url` is the
 * absolute link, present as soon as a row exists, switched on or not.
 */
export interface GuestInviteDto {
  readonly configured: boolean
  readonly enabled: boolean
  readonly url: string | null
  readonly title: string | null
  readonly startsAt: string | null
  readonly startTimeKnown: boolean
  readonly endsAt: string | null
  readonly timeZone: string | null
  readonly venueName: string | null
  readonly address: string | null
  readonly message: string | null
  readonly language: string
  readonly practicalInfo: readonly PracticalInfoDto[]
  readonly addressAfterReply: boolean
  readonly defaultTitle: string
  readonly defaultStartsAt: string | null
}

/** What every host route of the guest invitation answers. */
export interface GuestInviteResponse {
  readonly guestInvite: GuestInviteDto
}

/**
 * What the cancel and restore dialog says (spec 45): whether the party is cancelled and how many guests the next act writes
 * to by e-mail (the cancellation's recipients, or, once cancelled, those who were told of it). A number, never an address.
 */
export interface GuestInviteCancellationDto {
  readonly cancelled: boolean
  /** `false` for a closed event: the action is not offered. Absent from an older server. */
  readonly cancellable?: boolean
  readonly willMail: number
  /** Why nobody will be written to when `willMail` is 0; absent from an older server. */
  readonly reason?: GuestInviteNoMailReason | null
}

/** Why a cancel or restore writes to nobody (spec 45). */
export type GuestInviteNoMailReason =
  'noAddress' | 'mailsOff' | 'inviteOff' | 'noRelay' | 'noStart' | 'begun' | 'noneTold' | 'unknown'

/** What the invitation page says about answering (spec 30), as the guest reads it. */
export interface GuestRsvpPageDto {
  readonly state: 'off' | 'open' | 'closed' | 'full'
  /** A local day, read in the invitation's zone, or `null`. */
  readonly deadline: string | null
  readonly form: {
    readonly maybe: boolean
    readonly partySize: { readonly enabled: boolean; readonly max: number }
    readonly kidsSeparate: boolean
    readonly diet: boolean
    readonly companionNames: boolean
    readonly meals: { readonly enabled: boolean; readonly options: readonly string[] }
    readonly questions: readonly {
      readonly id: string
      readonly label: string
      readonly kind: 'text' | 'choice'
      readonly options?: readonly string[]
    }[]
    readonly visibility: 'off' | 'count' | 'names'
    readonly moments: readonly RsvpMomentDto[]
    readonly limited: boolean
  }
  /** Only when the host chose to show who comes: the people coming, and the first names allowed. */
  readonly proof?: { readonly count: number; readonly names: readonly string[] }
  /** A guest who answered "no" may leave a word in the guestbook (lot 4): allowed, and the guestbook takes entries now. */
  readonly absentNoteAvailable: boolean
  /** The invitation's switch for the mails to guests (spec 45); the page also needs `features.guestMail`. */
  readonly mailOffered: boolean
}

/** A guest's own reply, as they read it back. No id, no source: nothing they could not know. */
export interface GuestOwnRsvpDto {
  readonly name: string
  readonly answer: 'yes' | 'maybe' | 'no' | 'waitlist'
  readonly adults: number
  readonly kids: number
  readonly diet: string | null
  readonly message: string | null
  readonly companions: readonly string[]
  readonly meals: readonly string[]
  readonly answers: readonly {
    readonly questionId: string
    readonly label: string
    readonly value: string
  }[]
  /** Ids of the moments chosen (some may no longer be in the form: the page ignores those). */
  readonly moments: readonly string[]
  readonly showName: boolean
  /** A word was already left in the guestbook with this reply (lot 4): one per reply. */
  readonly absentNoteSent: boolean
  readonly updatedAt: string
}

/** The address a guest gave, as they read it back: masked (`a***@domaine.fr`). */
export interface GuestMailDto {
  readonly masked: string
}

/** `201` of `POST /api/i/:token/absent-note`. */
export interface GuestAbsentNoteResponseDto {
  readonly absentNoteSent: true
}

export interface GuestOwnRsvpResponseDto {
  readonly rsvp: GuestOwnRsvpDto
  /** Spec 45: where the mails go, masked; `null` when the guest gave no address. */
  readonly mail?: GuestMailDto | null
}

/** `201` of the creation: the reply, and the token to keep, shown once. */
export interface GuestRsvpCreatedDto extends GuestOwnRsvpResponseDto {
  readonly editToken: string
  /** G1 is on its way, or the call gave no address. */
  readonly receipt?: 'sending' | 'none'
}

// The host's side of the guests' replies (spec 30).

/** The form a host built: what the invitation page asks guests. */
export interface RsvpFormDto {
  readonly maybe: boolean
  readonly partySize: { readonly enabled: boolean; readonly max: number }
  readonly kidsSeparate: boolean
  readonly diet: boolean
  readonly companionNames: boolean
  readonly meals: { readonly enabled: boolean; readonly options: readonly string[] }
  readonly questions: readonly {
    readonly id: string
    readonly label: string
    readonly kind: 'text' | 'choice'
    readonly options?: readonly string[]
  }[]
  readonly visibility: 'off' | 'count' | 'names'
  readonly capacity: number | null
  readonly moments: readonly RsvpMomentDto[]
  readonly absentNote: boolean
}

/**
 * The replies' settings, and where the window stands **now** on the server's clock. `state` and
 * `closesAt` are `null` while the event has no invitation (`invited: false`); `erasedAt` is `null`
 * while there is no reply. `deadline` is a local day, the others are ISO-8601 instants.
 */
export interface RsvpSettingsDto {
  readonly invited: boolean
  readonly enabled: boolean
  readonly deadline: string | null
  readonly closedAt: string | null
  readonly form: RsvpFormDto
  readonly state: 'off' | 'open' | 'closed' | 'full' | null
  readonly closesAt: string | null
  readonly erasedAt: string | null
}

export interface RsvpFormResponseDto {
  readonly rsvpForm: RsvpSettingsDto
}

/** What a household reads when it opens its personal link (spec 30, lot 3): no token, no id. */
export interface GuestHouseholdResponseDto {
  readonly household: {
    readonly name: string
    readonly places: number
    /** The moments it is invited to (lot 4): only the form's today, empty when the form has none. */
    readonly moments: readonly RsvpMomentDto[]
    /** Its reply, when it gave one. */
    readonly rsvp?: GuestOwnRsvpDto
  }
  /** Spec 45: where the household's mails go, masked; `null` when it gave no address. */
  readonly mail?: GuestMailDto | null
}

/** One reply as the host reads it. The guest's edit token is never part of it. */
export interface RsvpDto {
  readonly id: string
  /** The household of the guest list this reply answers for (lot 3), or `null`. */
  readonly householdId: string | null
  readonly name: string
  readonly answer: 'yes' | 'maybe' | 'no' | 'waitlist'
  readonly adults: number
  readonly kids: number
  readonly diet: string | null
  readonly message: string | null
  readonly source: 'open' | 'household' | 'host'
  /** The guest gave an address to be written to (spec 45): an envelope. Never the address. */
  readonly hasMail: boolean
  /** Promoting this reply from the waiting list would e-mail the guest now (spec 45, G3). */
  readonly mailOnPromote: boolean
  readonly details: {
    readonly companions: readonly string[]
    readonly meals: readonly string[]
    readonly answers: readonly {
      readonly questionId: string
      readonly label: string
      readonly value: string
    }[]
    readonly moments: readonly string[]
    readonly showName: boolean
  }
  readonly createdAt: string
  readonly updatedAt: string
}

export interface RsvpResponseDto {
  readonly rsvp: RsvpDto
  /** Only after a promotion of a guest who gave an address (spec 45, G3): the mail left, waits for the day's limit, or could not leave. */
  readonly guestMail?: 'sent' | 'held' | 'unsent'
}

/** The figures of the replies: one function on the server, so the table, the tiles and the export agree. */
export interface RsvpStatsDto {
  readonly yes: {
    readonly responses: number
    readonly people: number
    readonly adults: number
    readonly kids: number
  }
  readonly maybe: { readonly responses: number; readonly people: number }
  readonly no: { readonly responses: number }
  readonly waitlist: { readonly responses: number; readonly people: number }
  readonly diets: readonly { readonly name: string; readonly diet: string }[]
  readonly meals: readonly { readonly label: string; readonly count: number }[]
  /** Households of the guest list with no reply, and the places kept for them (lot 3). */
  readonly noReply: { readonly households: number; readonly places: number }
  /** Who comes to each moment of the form today (lot 4), in the form's order. */
  readonly moments: readonly {
    readonly id: string
    readonly label: string
    readonly yes: { readonly responses: number; readonly people: number }
    readonly maybe: { readonly responses: number; readonly people: number }
  }[]
  /** The yes replies that come to no moment that exists today (told apart so they can be asked again). */
  readonly noMoment: { readonly responses: number; readonly people: number }
}

/** One household of the host's guest list (spec 30, lot 3), with the secret of its personal link. */
export interface HouseholdDto {
  readonly id: string
  readonly name: string
  readonly places: number
  /** Ids of the moments it is invited to (lot 4), or `null` for all of the form's. */
  readonly moments: readonly string[] | null
  /** The link's secret: the page is `/i/<invitation token>#f=<this>`. */
  readonly token: string
  readonly remindedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
  /** The reply filed under this household, or `null` while it has none. */
  readonly reply: {
    readonly id: string
    readonly answer: 'yes' | 'maybe' | 'no' | 'waitlist'
    readonly people: number
  } | null
}

export interface HouseholdResponseDto {
  readonly household: HouseholdDto
}

export interface HouseholdListResponseDto {
  readonly households: readonly HouseholdDto[]
}

/** What a pasted list stored, and the lines left out with the reason. */
export interface HouseholdImportResponseDto {
  readonly households: readonly HouseholdDto[]
  readonly skipped: readonly {
    readonly line: number
    readonly reason: 'name' | 'places' | 'duplicate'
  }[]
}

/** `GET /events/:slug/rsvps`: the replies page, with the settings beside it. */
export interface RsvpListResponseDto {
  readonly rsvpForm: RsvpSettingsDto
  readonly rsvps: readonly RsvpDto[]
  readonly stats: RsvpStatsDto
  /** How many replies were written or changed since the caller last looked. */
  readonly unseen: number
  /** The caller ticked the daily summary of the replies for this event (spec 32, R2). */
  readonly rsvpDigest: boolean
  /** How many replies gave an address (spec 45): a number, never the addresses. */
  readonly mailCount?: number
  /** The invitation's own switch for the mails to guests (on by default). */
  readonly guestMails?: boolean
  /** Mails to guests that could not leave in time (the day's limit): a number, nothing more. */
  readonly unsentGuestMails?: number
}

/** `GET /push/key`: the box's public VAPID key (spec 30, lot 4), what a browser subscribes with. */
export interface PushKeyResponseDto {
  readonly publicKey: string | null
}
