import { eventTemplateSettings, templateOfLook } from '../events/eventTemplate'
import { DEFAULT_EVENT_THEME, type EventThemeProps } from '../events/eventTheme'
import type { ModerationMode } from '../events/eventSettings'
import type { EventStatus } from '../events/eventStatus'

/**
 * The host's preparation checklist (spec 38, ADR 0022, reshaped by spec 41).
 *
 * **Every line is ticked from a fact the server saw, or from a named agreement of the host, never
 * from a box somebody clicked.** The old list of links (`DraftSteps`) had no boxes because the page
 * could not know whether the cards had been printed, and a list that guesses is a list nobody
 * believes. Each line below says which fact ticks it. The exceptions are the host's own words
 * (`appearance`, `moderation` and `invitations`: "Garder celle-ci", "Garder ce réglage", "Pas
 * d'invitation"): a default can be the right choice, and the only way to know is to ask.
 *
 * A line a model settled at the creation says so (spec 54, 5.14): see {@link settledByTemplate}.
 *
 * The checklist never disturbs: it sends nothing, it folds itself away once the essentials are done
 * or the evening has started, and the host can hide it. `collapsed`, the groups' dates and the next
 * line are computed here, so the web carries no rule.
 */

export const PREPARATION_KEYS = [
  'schedule',
  'appearance',
  'moderation',
  'invitations',
  'rsvps',
  'print',
  'rehearsal',
  'moderator',
] as const

export type PreparationKey = (typeof PREPARATION_KEYS)[number]

/** The three blocks of the list: what an evening needs, who is invited, and the day itself. */
export const PREPARATION_GROUPS = ['essentials', 'invite', 'dayOf'] as const

export type PreparationGroupKey = (typeof PREPARATION_GROUPS)[number]

const GROUP_OF: Readonly<Record<PreparationKey, PreparationGroupKey>> = {
  schedule: 'essentials',
  appearance: 'essentials',
  moderation: 'essentials',
  invitations: 'invite',
  rsvps: 'invite',
  print: 'dayOf',
  rehearsal: 'dayOf',
  moderator: 'dayOf',
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The invitations are advised from this many days before the evening starts. */
export const INVITE_ADVISED_DAYS_BEFORE = 42

/** The day-of group (cards, rehearsal, moderators) is advised from this many days before. */
export const DAY_OF_ADVISED_DAYS_BEFORE = 7

/**
 * The facts a click of the host may state: the three agreements ("Garder celle-ci", "Garder ce
 * réglage", "Pas d'invitation") and the printing of the kit. (The wall seen is the server's own
 * observation, and no route lets a client claim it.)
 */
export const ACKNOWLEDGEABLE_KEYS = ['appearance', 'moderation', 'print', 'invitations'] as const

export type AcknowledgeableKey = (typeof ACKNOWLEDGEABLE_KEYS)[number]

export const isAcknowledgeableKey = (value: unknown): value is AcknowledgeableKey =>
  typeof value === 'string' && (ACKNOWLEDGEABLE_KEYS as readonly string[]).includes(value)

/** The agreements a host may take back: "Pas d'invitation" only (the other three are facts). */
export const RETRACTABLE_KEYS = ['invitations'] as const

export type RetractableKey = (typeof RETRACTABLE_KEYS)[number]

export const isRetractableKey = (value: unknown): value is RetractableKey =>
  typeof value === 'string' && (RETRACTABLE_KEYS as readonly string[]).includes(value)

/** What the server knows, and nothing more: dates it recorded and facts read from the event. */
export interface PreparationFacts {
  readonly status: EventStatus
  readonly startsAt: Date | null
  /**
   * When the doors open by themselves (Réglages › Horaires), or `null`. The create form never asks
   * for `startsAt` and no route edits it, so this is the date a host actually gives; it ticks the
   * schedule line without ever driving the lifecycle (`Event.scheduledOpenAt`).
   */
  readonly scheduledOpenAt: Date | null
  /** The start the host typed on the invitation, or `null`: also a date of the evening. */
  readonly invitationStartsAt: Date | null
  /** When the event was created: what tells the creation's own agreement from the host's. */
  readonly createdAt: Date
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
  /** The invitation of the event exists and is switched on. */
  readonly invitationEnabled: boolean
  /** "Pas d'invitation": the host said this evening has none. */
  readonly invitationsDeclinedAt: Date | null
  /** The guest list holds a household, or a reply has come in. */
  readonly hasGuestList: boolean
}

export type PreparationItemState = 'done' | 'todo' | 'hidden'

export interface PreparationItem {
  readonly key: PreparationKey
  readonly group: PreparationGroupKey
  readonly state: PreparationItemState
  /** When the fact happened, or `null` when it is derived from the event itself. */
  readonly doneAt: Date | null
  readonly optional: boolean
  /** `rehearsal` only: when the public wall was first seen open, the half of the rehearsal alone. */
  readonly wallSeenAt?: Date | null
  /** `appearance` and `moderation` only, and only when true: the model chosen at the creation settled the line. */
  readonly byTemplate?: true
  /** `invitations` only: when the host agreed "Pas d'invitation", kept even if the invitation is on. */
  readonly declinedAt?: Date | null
}

export interface PreparationGroup {
  readonly key: PreparationGroupKey
  /**
   * From when the group is advised, or `null`: `essentials` is advised at once, and the other two
   * have no date while the evening has no start.
   */
  readonly advisedFrom: Date | null
  /** Advised by now, with a required line still to do. */
  readonly advisedNow: boolean
}

export interface PreparationView {
  readonly items: readonly PreparationItem[]
  readonly groups: readonly PreparationGroup[]
  /** The line to do next: the first required `todo`, else the first optional `todo`, else `null`. */
  readonly nextKey: PreparationKey | null
  /** Required lines done, and required lines shown: "3 sur 6". */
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

/**
 * Which of the two lines the model settled, and nobody since (spec 54, 5.14). No column says which model an event
 * came from, so two facts stand for it: the creation with a model writes the moderation agreement at the very
 * instant of the event's creation (the host's own come later, and the first date stays), and the look still is
 * one model's. A later change of the mode or of the reveal moves that date (`PreparationRepository.restate`),
 * so a host who went away and came back is not told the model chose. A mode or an ambiance that is no longer that model's is the host's choice and is not marked. An
 * event whose look was changed since is not marked at all: a line says nothing rather than something untrue.
 */
const settledByTemplate = (facts: PreparationFacts): ReadonlySet<PreparationKey> => {
  const marked = new Set<PreparationKey>()
  if (facts.moderationAckAt?.getTime() !== facts.createdAt.getTime()) return marked
  const key = templateOfLook(facts.theme)
  if (key === undefined) return marked
  const model = eventTemplateSettings(key)
  if (model.moderation === facts.moderation) marked.add('moderation')
  // A model's look and ambiance always differ from the default ones, so such a line is done.
  if (
    facts.appearanceAckAt === null &&
    !facts.hasLogo &&
    facts.theme.ambiance === model.theme.ambiance
  ) {
    marked.add('appearance')
  }
  return marked
}

const doneWhen = (
  key: PreparationKey,
  done: boolean,
  doneAt: Date | null,
  optional = false,
): PreparationItem => ({
  key,
  group: GROUP_OF[key],
  state: done ? 'done' : 'todo',
  doneAt: done ? doneAt : null,
  optional,
})

const hiddenItem = (key: PreparationKey): PreparationItem => ({
  key,
  group: GROUP_OF[key],
  state: 'hidden',
  doneAt: null,
  optional: true,
})

/**
 * When a group starts being advised, for an evening that starts at `startsAt`. The 42 and 7 days are
 * fixed-length durations (24 h each), deliberately not calendar days in the event's zone: the figure is
 * a rough "about six weeks / a week before", and a daylight-saving hour moves it by an hour at most.
 */
const advisedFromOf = (group: PreparationGroupKey, startsAt: Date | null): Date | null => {
  if (startsAt === null || group === 'essentials') return null
  const days = group === 'invite' ? INVITE_ADVISED_DAYS_BEFORE : DAY_OF_ADVISED_DAYS_BEFORE
  return new Date(startsAt.getTime() - days * DAY_MS)
}

/**
 * The date the host gave for the evening, whichever way they gave it: the printed start, else the
 * start of the invitation, else the automatic opening. `null` while they gave none.
 */
const eveningStartOf = (facts: PreparationFacts): Date | null =>
  facts.startsAt ?? facts.invitationStartsAt ?? facts.scheduledOpenAt

/** The checklist at one instant, in the order the host does things. */
export const preparationView = (facts: PreparationFacts): PreparationView => {
  const eveningStart = eveningStartOf(facts)
  const items: PreparationItem[] = [
    // An evening that is no longer a draft has had its date, even when the instant that opened it
    // (`scheduledOpenAt`) was spent by the sweep and is null again.
    doneWhen('schedule', eveningStart !== null || facts.status !== 'draft', null),
    doneWhen(
      'appearance',
      facts.appearanceAckAt !== null || appearanceDiffersFromDefault(facts.theme, facts.hasLogo),
      facts.appearanceAckAt,
    ),
    doneWhen('moderation', facts.moderationAckAt !== null, facts.moderationAckAt),
    {
      ...doneWhen(
        'invitations',
        facts.invitationEnabled || facts.invitationsDeclinedAt !== null,
        facts.invitationEnabled ? null : facts.invitationsDeclinedAt,
      ),
      declinedAt: facts.invitationsDeclinedAt,
    },
    // Replies come from the invitation: nothing to say about them until it is on. A switched-on
    // invitation wins: if "Pas d'invitation" was agreed earlier, the agreement is tolerated (harmless,
    // still reported as `declinedAt`) and the replies are shown all the same.
    facts.invitationEnabled
      ? doneWhen('rsvps', facts.hasGuestList, null, true)
      : hiddenItem('rsvps'),
    doneWhen('print', facts.printOpenedAt !== null, facts.printOpenedAt),
    {
      // The closest the server can come to "seen on the wall": it served the photograph there. The
      // host confirms on the screen. The line stays ticked after the photograph is erased. The
      // wall seen open is its first half, kept as a sub-fact.
      ...doneWhen('rehearsal', facts.testWallServedAt !== null, facts.testWallServedAt),
      wallSeenAt: facts.wallSeenAt,
    },
    // Nobody has anything to validate under automatic moderation, so asking for a moderator would
    // be asking for nothing.
    facts.moderation === 'auto'
      ? hiddenItem('moderator')
      : doneWhen('moderator', facts.hasOtherModerator, null, true),
  ]

  const byTemplate = settledByTemplate(facts)
  const required = items.filter((item) => !item.optional && item.state !== 'hidden')
  const doneCount = required.filter((item) => item.state === 'done').length
  const allDone = doneCount === required.length
  const started = eveningStart !== null && eveningStart.getTime() <= facts.now.getTime()

  const groups = PREPARATION_GROUPS.map((key): PreparationGroup => {
    const advisedFrom = advisedFromOf(key, eveningStart)
    const reached = key === 'essentials' || (advisedFrom !== null && facts.now >= advisedFrom)
    const openRequired = required.some((item) => item.group === key && item.state === 'todo')
    return { key, advisedFrom, advisedNow: reached && openRequired }
  })

  const todo = items.filter((item) => item.state === 'todo')
  const next = todo.find((item) => !item.optional) ?? todo[0]

  return {
    items: items.map((item) => (byTemplate.has(item.key) ? { ...item, byTemplate: true } : item)),
    groups,
    nextKey: next?.key ?? null,
    doneCount,
    requiredCount: required.length,
    allDone,
    dismissed: facts.dismissedAt !== null,
    // Never unfolded on its own: a draft whose time has come is folded, and once the evening is
    // open or over the card is not shown at all (the web asks the status).
    collapsed: facts.status !== 'draft' || allDone || started,
  }
}
