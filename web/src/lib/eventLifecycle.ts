import type { BadgeTone } from '../design-system/components/Badge'
import type { EventRole, EventStatus } from './api/dto'
import type { UiText } from './i18n/translations'

/**
 * How the event lifecycle is presented, and nothing more.
 *
 * The rules themselves live in `src/domain/events/eventStatus.ts`; this file is a
 * presentation of them, because the DTO carries a status and not a list of buttons
 * and lint forbids the web app importing the domain. It is a deliberate **subset** of the
 * domain's transition table (a live event is offered "end the evening" and not "archive"),
 * not a copy. The server stays the authority: every one of these actions is a request that
 * can come back `event.illegalTransition`, and that answer is surfaced rather than pre-empted.
 *
 * Kept in one module so there is exactly one place to correct if the lifecycle moves.
 * `eventLifecycle.test.ts` pins what the console offers; the domain's own test
 * (`eventStatus.test.ts`) pins the full table the subset is taken from.
 */

const TONES: Readonly<Record<EventStatus, BadgeTone>> = {
  draft: 'neutral',
  live: 'success',
  closed: 'accent',
  archived: 'neutral',
}

/**
 * The word for each status, read out of the table the caller is rendering in.
 *
 * A table of lookups rather than a table of strings, because this module is not a
 * component and cannot call `useTranslations`: the shape stays the one
 * `eventLifecycle.test.ts` pins against the domain, and the language arrives with the
 * question.
 */
const LABELS: Readonly<Record<EventStatus, (text: UiText) => string>> = {
  draft: (text) => text.admin.statusDraft,
  live: (text) => text.admin.statusLive,
  closed: (text) => text.admin.statusClosed,
  archived: (text) => text.admin.statusArchived,
}

export const statusTone = (status: EventStatus): BadgeTone => TONES[status]
export const statusLabel = (status: EventStatus, text: UiText): string => LABELS[status](text)

export interface LifecycleAction {
  readonly to: EventStatus
  readonly label: string
  /** The one action a host is most likely to want next, at most one per status. */
  readonly primary: boolean
}

/**
 * What the console offers from each status. A subset of `ALLOWED_TRANSITIONS`, on purpose.
 *
 * The label depends on where the host is coming from: `closed → live` is a reopening
 * after the speeches ran late, `draft → live` is opening the doors. One word for both
 * would be wrong in one of the two cases.
 *
 * **A live event is not offered "Archive" beside "End the evening".** The domain allows
 * `live → archived`, and the server would accept it, but archiving is terminal (the screen
 * stops, the settings freeze, nothing brings it back) and the two buttons sit one thumb-width
 * apart: a slip at 23:00 would switch the projector off in front of the room. The way to
 * archive is to end the evening first, which is also the order a host thinks in.
 * `eventLifecycle.test.ts` pins this subset; the domain's own test pins the full table.
 */
const TRANSITIONS: Readonly<Record<EventStatus, (text: UiText) => readonly LifecycleAction[]>> = {
  draft: (text) => [
    { to: 'live', label: text.admin.goLive, primary: true },
    { to: 'archived', label: text.admin.archiveEvent, primary: false },
  ],
  live: (text) => [{ to: 'closed', label: text.admin.closeEvent, primary: false }],
  closed: (text) => [
    { to: 'live', label: text.admin.reopenEvent, primary: false },
    { to: 'archived', label: text.admin.archiveEvent, primary: false },
  ],
  // Terminal. Restoring an archived event is a restore-from-backup operation, not a
  // button, because it has to answer what happened to the media in between.
  archived: () => [],
}

export const lifecycleActions = (
  from: EventStatus,
  text: UiText,
  role: EventRole = 'owner',
): readonly LifecycleAction[] =>
  // Archiving is the owner's alone (ADR 0028): a co-host is offered the other moves, never a button
  // whose every press is refused.
  TRANSITIONS[from](text).filter((action) => action.to !== 'archived' || canArchiveEvent(role))

/**
 * Which transitions ask first, and how heavily.
 *
 * - `archive`: terminal, so it always asks and says what stops.
 * - `open`: opening a draft cannot be undone either (there is no way back to "not started
 *   yet", guests may hold the link), so it asks once, lightly.
 * - `close`: ending an evening whose photos were never revealed (spec 23 §3.5): the one ending that
 *   asks, because the photos stay hidden and the retention starts counting from the closure.
 * - `end`: any other ending. It stops every guest at once, on a list where the button sits beside
 *   the links (revue UX 07/12, G2), so it asks too, and says it can be reopened.
 * - `null`: reopening an ended evening, the one move that undoes another: it goes through on one
 *   press and the toast says what happened.
 */
export type TransitionConfirmation = 'archive' | 'open' | 'close' | 'end'

export const confirmationFor = (
  from: EventStatus,
  to: EventStatus,
  heldReveal = false,
): TransitionConfirmation | null => {
  if (to === 'archived') return 'archive'
  if (from === 'draft' && to === 'live') return 'open'
  if (from === 'live' && to === 'closed') return heldReveal ? 'close' : 'end'
  return null
}

/**
 * The toast for a transition, one sentence per move: the host learns what changed for the
 * room, not that "the new state is saved". `draft → live` and `closed → live` are different
 * moments and get different words, and so do archiving a draft (nothing ran, so there is no album
 * to say stays downloadable) and archiving an evening that happened.
 */
export const transitionNotice = (from: EventStatus, to: EventStatus, text: UiText): string => {
  if (to === 'archived') {
    return from === 'draft' ? text.admin.noticeArchivedDraft : text.admin.noticeArchived
  }
  if (to === 'closed') return text.admin.noticeClosed
  if (to === 'live') return from === 'closed' ? text.admin.noticeReopened : text.admin.noticeOpened
  return text.admin.noticeOpened
}

/** Mirrors `allowsModeration`: an archived event is read-only. */
export const allowsModeration = (status: EventStatus): boolean => status !== 'archived'

/**
 * Mirrors `servesWall`. A closed event keeps playing — the projector is usually still
 * on while people say goodbye — but an archived one does not.
 */
export const servesWall = (status: EventStatus): boolean => status === 'live' || status === 'closed'

/**
 * Whether the host's page for an event may carry the one-time mention of the project's
 * funding (roadmap G4-02): after the event is **closed**, and at no other moment.
 *
 * **Presentation only, with nothing to mirror in the domain.** It is not a rule about the
 * event; it says when a host is least likely to be mid-task. A live event is in use — the
 * host is moderating, the wall is up — and a draft has not happened yet; asking then would
 * be asking at the wrong moment. An archived one is a read-only record the host has already
 * put away, so the invitation is not repeated there.
 */
export const offersSupport = (status: EventStatus): boolean => status === 'closed'

/**
 * Whether the event page offers a wall tile. Broader than `servesWall`: a draft has no wall to
 * serve (a rehearsal opens one for a moment, spec 38), yet the host plugs the projector in before
 * the doors open and a tile that only appears after "Open to guests" asks them to test the screen
 * in the one minute they have guests. So the tile is there, but it does not pretend: the owner's
 * leads to the rehearsal guide, a moderator's says the screen lights up by itself at the opening,
 * and archived events only have none.
 */
export const linksToWall = (status: EventStatus): boolean => status !== 'archived'

/**
 * Whether the evening is over, closed or archived: the host's job is now the album, not the
 * screen, and the page leads with it.
 */
export const isAfterEvening = (status: EventStatus): boolean =>
  status === 'closed' || status === 'archived'

/** Mirrors `allowsAnnouncementWrites`: a closed or archived event's list is read. */
export const allowsAnnouncementWrites = (status: EventStatus): boolean =>
  status === 'draft' || status === 'live'

/** Mirrors `isMutable`: settings, name and join code are frozen once archived. */
export const isMutable = (status: EventStatus): boolean => status !== 'archived'

/**
 * Mirrors `can(role, 'manageEvent')` (`src/domain/events/eventRole.ts`): the host's own decisions, the
 * lifecycle among them, belong to the owner **and the co-host**. A moderator is handed a laptop to
 * approve photographs, and every lifecycle request they sent would be answered `403 auth.forbidden`,
 * so the console leaves those buttons out rather than offer a control whose every press is refused.
 *
 * **A presentation of the rule, not the rule.** The server still refuses the request
 * (`changeEventStatus` asks `requireEventRole(…, 'manageEvent')`); this only keeps the console from
 * offering what it knows will be refused. `hostConsoleContract.test.ts` runs this module against the
 * domain's capability table for every role, so the two cannot drift.
 */
export const canManageEvent = (role: EventRole): boolean => role !== 'moderator'

/** The five doors the co-host does not get (ADR 0028): each mirrors one cell of the domain table. */
export const canSetRetention = (role: EventRole): boolean => role === 'owner'
export const canArchiveEvent = (role: EventRole): boolean => role === 'owner'
export const canManageCohosts = (role: EventRole): boolean => role === 'owner'
export const canRotateJoinCode = (role: EventRole): boolean => role === 'owner'
export const canDeleteEvent = (role: EventRole): boolean => role === 'owner'

/**
 * Mirrors the `duplicateEvent` capability (`src/domain/events/eventRole.ts`): starting a new event from this
 * one makes the caller the owner of a brand-new event, so it is the owner's alone and a grant of
 * its own: widening who may manage an event does not widen this one.
 *
 * **A presentation of the rule, not the rule.** The server refuses the rest (`404` for a stranger,
 * `403` for a moderator); this only keeps the console from offering a link it knows will fail.
 */
export const canDuplicateEvent = (role: EventRole): boolean => role === 'owner'
