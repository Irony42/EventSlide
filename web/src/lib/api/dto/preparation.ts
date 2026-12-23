/**
 * The preparation checklist and the rehearsal (spec 38, ADR 0022), transcribed from docs/API.md.
 *
 * Every line of the checklist is ticked from a fact the server saw, and `collapsed` is decided by the
 * server: the page keeps no rule of its own.
 */

export type PreparationKey =
  | 'schedule'
  | 'appearance'
  | 'moderation'
  | 'invitations'
  | 'rsvps'
  | 'print'
  | 'rehearsal'
  | 'moderator'

/** The blocks of the list (spec 41): what an evening needs, who is invited, the day itself. */
export type PreparationGroupKey = 'essentials' | 'invite' | 'dayOf'

/** The facts a click of the host may state: the three agreements and the kit opened for printing. */
export type AcknowledgeableKey = 'appearance' | 'moderation' | 'print' | 'invitations'

export type PreparationItemState = 'done' | 'todo' | 'hidden'

export interface PreparationItemDto {
  readonly key: PreparationKey
  readonly group: PreparationGroupKey
  readonly state: 'done' | 'todo' | 'hidden'
  /** The ISO date of the fact, or `null` for a line derived from the event itself. */
  readonly doneAt: string | null
  readonly optional: boolean
  /** `rehearsal` only: when the public wall was first seen open. */
  readonly wallSeenAt?: string | null
  /** `invitations` only: when the host agreed "Pas d'invitation", whether or not the invitation is on. */
  readonly declinedAt?: string | null
  /** `appearance` and `moderation`: present when the model chosen at the creation settled the line. */
  readonly byTemplate?: true
}

/** A block of the list: from when it is advised (`null`: at once, or no start date), and whether it is now. */
export interface PreparationGroupDto {
  readonly key: PreparationGroupKey
  readonly advisedFrom: string | null
  readonly advisedNow: boolean
}

/** Where the rehearsal stands: `none` when no session is open. */
export type TestState = 'none' | 'waiting' | 'pending' | 'published' | 'rejected' | 'onWall'

export interface PreparationDto {
  readonly items: readonly PreparationItemDto[]
  readonly groups: readonly PreparationGroupDto[]
  /** The line to do next: the first required one to do, else the first optional one, else `null`. */
  readonly nextKey: PreparationKey | null
  /** Required lines done, and required lines shown: "3 sur 6". */
  readonly doneCount: number
  readonly requiredCount: number
  readonly allDone: boolean
  readonly dismissed: boolean
  /** The card shows as one line: all done, the start time passed, or the event no longer a draft. */
  readonly collapsed: boolean
  /** Where the rehearsal stands: `none` when no session is open. */
  readonly test: {
    readonly state: 'none' | 'waiting' | 'pending' | 'published' | 'rejected' | 'onWall'
    readonly expiresAt: string | null
  }
}

/** `POST …/preparation/test`: the rehearsal's link, **shown once** (only a digest of the key is kept). */
export interface TestSessionDto {
  readonly link: string
  readonly token: string
  readonly expiresAt: string
}
