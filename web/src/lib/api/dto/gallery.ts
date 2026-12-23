// The shared gallery and its link.
import type { EventThemeDto, MediaKind, RevealDto } from './common'

/**
 * The event's shared gallery link as its owner sees it (roadmap §4.1). No address: only the
 * token's digest is stored, so the address exists once, on {@link ShareLinkCreated}.
 */
export interface ShareLinkDto {
  readonly id: string
  readonly createdAt: string
  readonly expiresAt: string
  readonly hasPassword: boolean
  /** Whether a guest opening it right now would see the album. */
  readonly available: boolean
}
/** How the guests' mail of the current link stands (spec 45, G7): numbers only. */
export interface AlbumMailRoundDto {
  /** The guests attempted (while the round is in flight, the guests it writes to). */
  readonly planned: number
  readonly sent: number
  /** The guests the day's budget, a ceiling or the relay kept the mail from. */
  readonly unsent: number
  /** No round of this event is in flight. */
  readonly done: boolean
}
export interface ShareLinkResponse {
  readonly link: ShareLinkDto | null
  /** The mail of the link to the guests (spec 45, G7): numbers only. Absent from an older server. */
  readonly guestMail?: { readonly audience: number; readonly round: AlbumMailRoundDto | null }
}
/** What the page polls while the mails leave. */
export interface AlbumMailRoundResponse {
  readonly round: AlbumMailRoundDto | null
}
/** The new link and its address — the only time the address exists anywhere but here. */
export interface ShareLinkCreated {
  readonly link: ShareLinkDto
  readonly url: string
  /** Present when the host asked to mail the guests: how many the mails leave for, and whether the plan failed. */
  readonly guestMail?: { readonly sending: number; readonly degraded: boolean }
}
/** What a guest who opened the link sees above the grid. */
export interface GalleryDto {
  /** Content: the host's own words, never translated. */
  readonly eventName: string
  /** The printed start, an ISO-8601 instant; absent when the host gave none (spec 42). */
  readonly startsAt?: string
  /** The zone the day of `startsAt` is read in (spec 54); present with it. */
  readonly timeZone?: string
  readonly theme: EventThemeDto
  readonly photoCount: number
  readonly expiresAt: string
  readonly archiveUrl: string
  /** Before the reveal the link opens with an empty grid (spec 23). Absent from an older server. */
  readonly reveal?: RevealDto
  /** The host's `guestSignupInvite`; the page adds the box's own condition (signup on) before it shows the line. */
  readonly signupInvite: boolean
}
/** One tile. Three signed URLs, each good for an hour. */
export interface GalleryPhotoDto {
  readonly id: string
  readonly kind: MediaKind
  readonly width: number
  readonly height: number
  /** Content, as the guest typed it. */
  readonly caption: string | null
  readonly previewUrl: string
  readonly viewUrl: string
  readonly downloadUrl: string
}
export interface GalleryPage {
  readonly items: readonly GalleryPhotoDto[]
  readonly nextCursor: string | null
  readonly reveal?: RevealDto
}
