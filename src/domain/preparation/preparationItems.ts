import { DEFAULT_EVENT_THEME, type EventThemeProps } from '../events/eventTheme'
import type { ModerationMode } from '../events/eventSettings'
import type { EventStatus } from '../events/eventStatus'

/**
 * The host's preparation checklist (spec 38, ADR 0022).
 *
 * **Every line is ticked from a fact the server saw, never from a box somebody clicked.** The old
 * list of links (`DraftSteps`) had no boxes because the page could not know whether the cards had
 * been printed, and a list that guesses is a list nobody believes. Each line below says which fact
 * ticks it. The two exceptions are the host's own words (`appearance` and `moderation`, "Garder
 * celle-ci" / "Garder ce réglage"): a default can be the right choice, and the only way to know is to
 * ask.
 *
 * The checklist never disturbs: it sends nothing, it folds itself away once the essentials are done
 * or the evening has started, and the host can hide it. `collapsed` is computed here, so the web
 * carries no rule.
 */

export const PREPARATION_KEYS = [
  'appearance',
  'moderation',
  'print',
  'wall',
  'test',
  'moderator',
] as const

export type PreparationKey = (typeof PREPARATION_KEYS)[number]

/**
 * The facts a click of the host may state: the two agreements and the printing of the kit. (The wall
 * seen is the server's own observation, and no route lets a client claim it.)
 */
export const ACKNOWLEDGEABLE_KEYS = ['appearance', 'moderation', 'print'] as const

export type AcknowledgeableKey = (typeof ACKNOWLEDGEABLE_KEYS)[number]

export const isAcknowledgeableKey = (value: unknown): value is AcknowledgeableKey =>
  typeof value === 'string' && (ACKNOWLEDGEABLE_KEYS as readonly string[]).includes(value)

/** What the server knows, and nothing more: dates it recorded and facts read from the event. */
export interface PreparationFacts {
  readonly status: EventStatus
  readonly startsAt: Date | null
  readonly now: Date
  readonly moderation: ModerationMode
  readonly theme: EventThemeProps
  readonly hasLogo: boolean
  readonly appearanceAckAt: Date | null
  readonly moderationAckAt: Date | null
  readonly printOpenedAt: Date | null
  readonly wallSeenAt: Date | null
  /** The last time the wall served the rehearsal's photograph: a dated fact that outlives its erasure. */
  readonly testWallServedAt: Date | null
  /** A member other than the owner, accepted or invited, with the moderator role. */
  readonly hasOtherModerator: boolean
  readonly dismissedAt: Date | null
}

export type PreparationItemState = 'done' | 'todo' | 'hidden'

export interface PreparationItem {
  readonly key: PreparationKey
  readonly state: PreparationItemState
  /** When the fact happened, or `null` when it is derived from the event itself. */
  readonly doneAt: Date | null
  readonly optional: boolean
}

export interface PreparationView {
  readonly items: readonly PreparationItem[]
  /** Required lines done, and required lines shown: "3 sur 5". */
  readonly doneCount: number
  readonly requiredCount: number
  readonly allDone: boolean
  readonly dismissed: boolean
  /** Whether the card shows as one line: all done, or the start time has passed. */
  readonly collapsed: boolean
}

/**
 * Whether the look differs from what an event has when nobody chose one: the hue, the fonts, the
 * frame, the ambiance (and with it the ground), a custom ambiance, or a logo. A model chosen at the
 * creation that fixes a hue therefore ticks the line: the host chose a model.
 */
export const appearanceDiffersFromDefault = (theme: EventThemeProps, hasLogo: boolean): boolean =>
  hasLogo ||
  theme.accentHue !== DEFAULT_EVENT_THEME.accentHue ||
  theme.fonts !== DEFAULT_EVENT_THEME.fonts ||
  theme.frame !== DEFAULT_EVENT_THEME.frame ||
  theme.ambiance !== DEFAULT_EVENT_THEME.ambiance ||
  theme.custom !== undefined

const doneWhen = (
  key: PreparationKey,
  done: boolean,
  doneAt: Date | null,
  optional = false,
): PreparationItem => ({
  key,
  state: done ? 'done' : 'todo',
  doneAt: done ? doneAt : null,
  optional,
})

/** The checklist at one instant, in the order the host does things. */
export const preparationView = (facts: PreparationFacts): PreparationView => {
  const items: PreparationItem[] = [
    doneWhen(
      'appearance',
      facts.appearanceAckAt !== null || appearanceDiffersFromDefault(facts.theme, facts.hasLogo),
      facts.appearanceAckAt,
    ),
    doneWhen('moderation', facts.moderationAckAt !== null, facts.moderationAckAt),
    doneWhen('print', facts.printOpenedAt !== null, facts.printOpenedAt),
    doneWhen('wall', facts.wallSeenAt !== null, facts.wallSeenAt),
    // The closest the server can come to "seen on the wall": it served the photograph there. The host
    // confirms on the screen. The line stays ticked after the photograph is erased.
    doneWhen('test', facts.testWallServedAt !== null, facts.testWallServedAt),
    // Nobody has anything to validate under automatic moderation, so asking for a moderator would
    // be asking for nothing.
    facts.moderation === 'auto'
      ? { key: 'moderator', state: 'hidden', doneAt: null, optional: true }
      : doneWhen('moderator', facts.hasOtherModerator, null, true),
  ]

  const required = items.filter((item) => !item.optional && item.state !== 'hidden')
  const doneCount = required.filter((item) => item.state === 'done').length
  const allDone = doneCount === required.length
  const started = facts.startsAt !== null && facts.startsAt.getTime() <= facts.now.getTime()

  return {
    items,
    doneCount,
    requiredCount: required.length,
    allDone,
    dismissed: facts.dismissedAt !== null,
    // Never unfolded on its own: a draft whose time has come is folded, and once the evening is
    // open or over the card is not shown at all (the web asks the status).
    collapsed: facts.status !== 'draft' || allDone || started,
  }
}
