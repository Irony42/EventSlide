/**
 * The preparation checklist and the rehearsal (spec 38, ADR 0022), transcribed from docs/API.md.
 *
 * Every line of the checklist is ticked from a fact the server saw, and `collapsed` is decided by the
 * server: the page keeps no rule of its own.
 */

export type PreparationKey = 'appearance' | 'moderation' | 'print' | 'wall' | 'test' | 'moderator'

/** The facts a click of the host may state: the two agreements and the kit opened for printing. */
export type AcknowledgeableKey = 'appearance' | 'moderation' | 'print'

export type PreparationItemState = 'done' | 'todo' | 'hidden'

export interface PreparationItemDto {
  readonly key: 'appearance' | 'moderation' | 'print' | 'wall' | 'test' | 'moderator'
  readonly state: 'done' | 'todo' | 'hidden'
  /** The ISO date of the fact, or `null` for a line derived from the event itself. */
  readonly doneAt: string | null
  readonly optional: boolean
}

/** Where the rehearsal stands: `none` when no session is open. */
export type TestState = 'none' | 'waiting' | 'pending' | 'published' | 'rejected' | 'onWall'

export interface PreparationDto {
  readonly items: readonly PreparationItemDto[]
  /** Required lines done, and required lines shown: "3 sur 5". */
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
