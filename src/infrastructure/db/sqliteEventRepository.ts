import type Database from 'better-sqlite3'
import type {
  EventOwnerGrant,
  EventRepository,
  EventCounts,
  EventSummary,
  PurgePolicy,
} from '../../application/ports/eventRepository'
import type { ClientCeilings } from '../../domain/clients/clientCeilings'
import { ContentHash } from '../../domain/photos/contentHash'
import { restoreEveningDate, type EveningDate } from '../../domain/events/eveningDate'
import { Event } from '../../domain/events/event'
import type { ChangeTracking } from '../../domain/guestMail/trackedDetails'
import type { ChangeState } from '../../application/ports/guestInviteRepository'
import { writeChangeTracking } from './guestInviteChangeState'
import { EventName, foldName } from '../../domain/events/eventName'
import { restoreGuestbookVoiceSettings } from '../../domain/events/eventGuestbookVoiceSettings'
import { restoreWallSettings } from '../../domain/events/eventWallSettings'
import {
  restoreRevealSettings,
  type EventRevealSettings,
} from '../../domain/events/eventRevealSettings'
import { restoreWelcomeMessage } from '../../domain/events/welcomeMessage'
import {
  EventSettings,
  isModerationMode,
  type EventSettingsProps,
} from '../../domain/events/eventSettings'
import {
  DEFAULT_EVENT_LANGUAGE,
  isEventLanguage,
  type EventLanguage,
} from '../../domain/events/eventLanguage'
import {
  DEFAULT_EVENT_THEME,
  isThemeFonts,
  isThemeFrame,
  currentAmbianceName,
  isThemeAmbiance,
  isThemeFaces,
  isThemeGround,
  type EventThemeProps,
  type ThemeAmbiance,
  type ThemeCustom,
} from '../../domain/events/eventTheme'
import { isEventStatus, type EventStatus } from '../../domain/events/eventStatus'
import { DomainError } from '../../domain/shared/errors'
import {
  asClientId,
  asEventId,
  asUserId,
  type ClientId,
  type EventId,
  type UserId,
} from '../../domain/shared/ids'
import { JoinCode } from '../../domain/shared/joinCode'
import { err, ok, type Result } from '../../domain/shared/result'
import { Slug } from '../../domain/shared/slug'
import type { Db } from './connection'
import { eventHoldingBytesSum } from './clipJobStatusSql'
import { fromIsoText, fromNullableIsoText, toIsoText } from './rowMapping'

/**
 * `EventRepository` over SQLite.
 *
 * Two unique indexes carry the product's weight here. A duplicate slug points two QR
 * codes at one album; a duplicate join code sends a guest to the wrong party, which is
 * the shape of 1.0's worst defect. Neither is checked in TypeScript first — a
 * check-then-insert races two hosts creating an event in the same second — so `save`
 * lets the index refuse and the use case retries with a fresh code.
 */

interface EventRow {
  readonly id: string
  readonly owner_id: string
  readonly name: string
  readonly slug: string
  readonly join_code: string
  readonly status: string
  readonly settings: string
  readonly quota_bytes: number
  readonly created_at: string
  readonly starts_at: string | null
  readonly start_time_known: number
  readonly time_zone: string | null
  readonly ends_at: string | null
  readonly date_saved_at: string | null
  readonly client_id: string | null
  readonly closed_at: string | null
  readonly opened_at: string | null
  readonly scheduled_open_at: string | null
  readonly scheduled_close_at: string | null
  readonly schedule_discarded_at: string | null
  /** The operator's two levers (migration 015); read by every select, written by `setTakenDown` and `setPurgeHeld` only. */
  readonly taken_down_at: string | null
  readonly purge_held_at: string | null
  /** Only the three single-event lookups select it (`WITH_CLIENT_STANDING`). */
  readonly client_suspended_at?: string | null
}

/** Named rather than positional: sixteen columns in the right order by luck is no plan. */
interface EventParams {
  readonly id: string
  readonly ownerId: string
  readonly name: string
  readonly slug: string
  readonly joinCode: string
  readonly status: string
  readonly settings: string
  readonly quotaBytes: number
  readonly createdAt: string
  readonly startsAt: string | null
  readonly startTimeKnown: number
  readonly timeZone: string | null
  readonly endsAt: string | null
  readonly dateSavedAt: string | null
  readonly clientId: string | null
  readonly closedAt: string | null
  readonly openedAt: string | null
  readonly scheduledOpenAt: string | null
  readonly scheduledCloseAt: string | null
  readonly scheduleDiscardedAt: string | null
  /** The lookup's index column (migration 016): `foldName` of the name. */
  readonly nameFold: string
}

interface SummaryRow {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly status: string
  readonly created_at: string
  readonly starts_at: string | null
  readonly time_zone: string | null
  readonly scheduled_open_at: string | null
  /** json_extract(settings, '$.theme'): the theme alone, so a list never parses a whole blob. */
  readonly theme: string | null
  readonly client_suspended_at: string | null
  readonly photo_count: number
  readonly pending_count: number
  readonly published_count: number
  readonly guest_count: number
  readonly used_bytes: number
}

interface CountsRow {
  readonly photo_count: number
  readonly pending_count: number
  readonly published_count: number
  readonly guest_count: number
  readonly used_bytes: number
}

interface PresenceRow {
  readonly present: number
}

interface CountRow {
  readonly value: number
}

const EVENT_COLUMNS = `id, owner_id, name, slug, join_code, status, settings, quota_bytes,
                       created_at, starts_at, client_id, closed_at, opened_at,
                       scheduled_open_at, scheduled_close_at, schedule_discarded_at,
                       taken_down_at, purge_held_at, start_time_known, time_zone, ends_at, date_saved_at`

/**
 * What a **lookup of one event** adds: whether its client is suspended (roadmap §10.7), read from
 * the client's own row on every call so that a suspension is in force on the next request. The
 * three lookups the public surfaces use (by id, by slug, by join code) carry it; a listing does
 * not, and its events read as not suspended, because nothing serves a guest from a listing.
 */
const WITH_CLIENT_STANDING = `${EVENT_COLUMNS},
       (SELECT c.suspended_at FROM clients c WHERE c.id = events.client_id) AS client_suspended_at`

/**
 * `strftime`'s format for every instant this query builds, so each one is ISO-8601 to the
 * millisecond and compares lexicographically against `now` and against the stored columns.
 * `%f` is `SS.sss`: a deadline formatted to whole seconds would compare as later than the
 * instant it should match, and the last album of the night would never be collected.
 */
const ISO = `'%Y-%m-%dT%H:%M:%fZ'`

/**
 * `events.settings` is JSON, and the host's own retention lives in it, so the deadline stays
 * in one query: hydrating every closed event to ask the entity would make the nightly purge
 * scale with the size of the archive rather than with what is actually due.
 */
const HOST_RETENTION_DAYS = `json_extract(e.settings, '$.retentionDays')`

/**
 * `retention_cap_since + :noticeDays` for an album that was **already closed** when the ceiling
 * was lowered, and the beginning of time otherwise — nobody lowered anything, or the album was
 * closed after, under the lower ceiling from its first day. `closed_at` and
 * `retention_cap_since` are both ISO-8601 text to the millisecond, so `<` is the instant order.
 */
const NOTICE_FLOOR = `COALESCE(
    CASE WHEN e.closed_at < c.retention_cap_since
         THEN strftime(${ISO}, c.retention_cap_since, '+' || :noticeDays || ' days') END,
    '0000')`

/**
 * **The purge deadline, in SQL — `purgeDeadline` in the domain, spelled a second time.**
 * `eventRepositoryContract` runs one table of scenarios through both and requires this to
 * list an event from the exact millisecond the function names, so a change to either is
 * refused until the other follows. See that function for what each candidate is and why.
 *
 * Four candidates, each **`NULL` when it does not apply**, and the earliest wins:
 *
 * - `own`: `closed_at + the host's retentionDays`;
 * - `cap`: `max(closed_at + c.max_retention_days, notice floor)`, when the client has a
 *   retention ceiling;
 * - `live`: `max(opened_at + c.max_live_days + c.max_retention_days, notice floor)`, when
 *   the event opened, and the client has both a window and a ceiling;
 * - `c.purge_after`.
 *
 * **Every `NULL` is replaced by a sentinel in the far future before the scalar `MIN`**, and
 * that is the whole fix. SQLite's multi-argument `MIN(a, b)` is `NULL` when either argument
 * is, so the previous shape — guard `retentionDays IS NOT NULL`, then compare — would, once
 * a client ceiling was added to it as a second argument, have made an event kept "for ever"
 * under a ceiling the one thing never purged. A candidate that does not apply is the
 * sentinel, which is never due, and the others decide.
 *
 * A left join, so an event with no client has `c` all `NULL` and only `own` contributes —
 * which is what it has always been.
 */
const PURGE_DEADLINE_SQL = `MIN(
  COALESCE(
    CASE WHEN ${HOST_RETENTION_DAYS} IS NULL THEN NULL
         ELSE strftime(${ISO}, e.closed_at, '+' || ${HOST_RETENTION_DAYS} || ' days') END,
    :never),
  COALESCE(
    CASE WHEN c.max_retention_days IS NULL THEN NULL
         ELSE MAX(strftime(${ISO}, e.closed_at, '+' || c.max_retention_days || ' days'),
                  ${NOTICE_FLOOR}) END,
    :never),
  COALESCE(
    CASE WHEN c.max_retention_days IS NULL OR c.max_live_days IS NULL OR e.opened_at IS NULL
         THEN NULL
         ELSE MAX(strftime(${ISO}, e.opened_at,
                           '+' || (c.max_live_days + c.max_retention_days) || ' days'),
                  ${NOTICE_FLOOR}) END,
    :never),
  COALESCE(c.purge_after, :never)
)`

/** After every instant this product will ever store, so a candidate that is not due is never due. */
const NEVER = '9999-12-31T23:59:59.999Z'

interface PurgeParams {
  readonly now: string
  readonly noticeDays: number
  readonly never: string
}

const qualified = (alias: string, columns: string): string =>
  columns
    .split(',')
    .map((column) => `${alias}.${column.trim()}`)
    .join(', ')

const corrupt = (column: string, detail: string): Error =>
  new Error(`Corrupt events.${column} in the database: ${detail}`)

/**
 * Hydration trusts the row — the values were validated on the way in and the schema's
 * `CHECK` constraints back that up — so a value the domain now refuses means the file
 * was hand-edited or written by another program. Throwing names the column, because
 * the alternative is worse than a crash: a defaulted setting would silently turn a
 * host's "hold every photo until I say so" into auto-publish.
 */
const domainValue = <T>(result: Result<T, DomainError>, column: string, raw: string): T => {
  if (!result.ok) throw corrupt(column, `${result.error.code} (${raw})`)
  return result.value
}

const statusOf = (raw: string): EventStatus => {
  if (!isEventStatus(raw)) throw corrupt('status', raw)
  return raw
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const settingsBoolean = (value: unknown, field: string): boolean => {
  if (typeof value !== 'boolean') throw corrupt('settings', `${field} is not a boolean`)
  return value
}

const settingsInteger = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw corrupt('settings', `${field} is not an integer`)
  }
  return value
}

/** `null` is a real value in this column — "keep forever", "no per-guest limit". */
const settingsNullableInteger = (value: unknown, field: string): number | null =>
  value === null ? null : settingsInteger(value, field)

/**
 * The one exception to "every field is required", and it is the exception a settings
 * blob written as JSON always eventually needs.
 *
 * `allowClips` arrived with migration 003. Every event created before it has a
 * `settings` blob with no such key, and there is no way to backfill one — the column is
 * opaque JSON, so a migration would have to parse and rewrite every row of every album.
 * Refusing those rows would make the upgrade take down every existing wedding; silently
 * defaulting a field a host *did* choose is the failure the strict reading above exists
 * to prevent, and it cannot happen here because no host has ever chosen this one.
 *
 * **The fallback is what an absent key means, which is not the same as the default a new
 * event gets.** `EventSettings`' own default is the answer to "what should a host who
 * has not thought about it have"; this is the answer to "what should an event whose host
 * was never asked have". For a feature that costs nothing they are the same value; for
 * one that opens an 80 MB upload path onto a live event they are not, and conflating
 * them is how a deploy changes the behaviour of somebody's wedding at 21:00.
 *
 * A field added in a future migration belongs here too, with its own line saying which
 * migration introduced it, and its own answer to that question. A field that has always
 * existed does not.
 */
const settingsBooleanAddedLater = (value: unknown, field: string, fallback: boolean): boolean =>
  value === undefined ? fallback : settingsBoolean(value, field)

/**
 * The ambiance a themed event wears, for a `theme` object written before ambiances existed
 * (docs/adr/0010-event-ambiances.md). Absent is the product's own look, which is what that
 * blob has been rendering; present but unknown is corruption, like the other theme fields.
 */
const settingsAmbianceAddedLater = (value: unknown): ThemeAmbiance => {
  if (value === undefined) return DEFAULT_EVENT_THEME.ambiance
  // A theme stored while the Chambre noire existed says `darkroom`: it reads as EventSlide, the slate it was.
  const ambiance = currentAmbianceName(value)
  if (!isThemeAmbiance(ambiance)) throw corrupt('settings', 'unknown theme ambiance')
  return ambiance
}

/**
 * The host's own ambiance (ADR 0011), absent on every theme written before it and on every
 * theme that does not wear it. Present but malformed is corruption, like its neighbours; whether
 * it is *paired* with `ambiance: 'custom'` is the domain's question, which `restore` answers
 * leniently.
 */
const settingsCustomAddedLater = (value: unknown): ThemeCustom | undefined => {
  if (value === undefined) return undefined
  if (!isRecord(value)) throw corrupt('settings', 'theme.custom is not a JSON object')
  const ground = value['ground']
  if (!isThemeGround(ground)) throw corrupt('settings', 'unknown custom ground')
  const faces = value['faces']
  if (!isThemeFaces(faces)) throw corrupt('settings', 'unknown custom faces')
  return { ground, groundHue: settingsInteger(value['groundHue'], 'theme.custom.groundHue'), faces }
}

/**
 * The event's theme, added by roadmap 2.2, and the second field to need the treatment
 * above.
 *
 * **Its answer to "what does an absent key mean" is the opposite shape of `allowClips`'
 * and for the same reason.** That one had to differ from the domain default because
 * switching an 80 MB upload path onto a live wedding is a change nobody consented to.
 * A theme consents to nothing and costs nothing: `DEFAULT_EVENT_THEME` is the accent
 * `tokens.css` has always declared, the face it has always resolved to and the radius the
 * wall has always
 * drawn, so an event written before this field renders exactly what it rendered
 * yesterday. The two answers coincide here, and writing that down is the point — the
 * question still had to be asked.
 *
 * Present but malformed is still corruption: a blob carrying `theme` with a frame style
 * this build has never heard of was written by another program, and defaulting it would
 * show a host a wall they did not configure.
 *
 * **A `material` key in a stored theme is dead and ignored, whatever it holds.** Themes
 * written before 3.3 carry `'glass' | 'plain'` (or nothing); the glass material was retired
 * (ADR 0012), so the reader never looks at the key and the writer never writes it. No
 * migration: the column is opaque JSON and the key is harmless where it sits.
 */
const settingsThemeAddedLater = (value: unknown): EventThemeProps => {
  if (value === undefined) return DEFAULT_EVENT_THEME
  if (!isRecord(value)) throw corrupt('settings', 'theme is not a JSON object')

  const fonts = value['fonts']
  if (!isThemeFonts(fonts)) throw corrupt('settings', 'unknown theme font pairing')
  const frame = value['frame']
  if (!isThemeFrame(frame)) throw corrupt('settings', 'unknown theme frame style')

  const custom = settingsCustomAddedLater(value['custom'])
  return {
    accentHue: settingsInteger(value['accentHue'], 'theme.accentHue'),
    fonts,
    frame,
    ambiance: settingsAmbianceAddedLater(value['ambiance']),
    ...(custom === undefined ? {} : { custom }),
  }
}

/**
 * The language the wall speaks, for a settings blob written before there was one. Absent
 * is French and not a refusal, for {@link settingsThemeAddedLater}'s reason: it is what
 * that blob has been rendering all along.
 */
const settingsLanguageAddedLater = (value: unknown): EventLanguage => {
  if (value === undefined) return DEFAULT_EVENT_LANGUAGE
  if (!isEventLanguage(value)) throw corrupt('settings', 'unknown wall language')
  return value
}

/**
 * The host's venue photograph, for a settings blob that has none — which is every blob written
 * before ADR 0010's host photograph, and every event that never uploaded one.
 *
 * **Anything that is not a digest is the bundled photograph, and nothing throws.** It is the
 * theme's own rule one field over: a cosmetic field must not be able to fail `findById` and take
 * the wall, the join and the settings page down with it. A host who hand-edited the column to
 * something else loses a decoration, and the settings page offers the upload again.
 */
const settingsVenuePhotoAddedLater = (value: unknown): ContentHash | null => {
  const digest = ContentHash.create(value)
  return digest.ok ? digest.value : null
}

const decodeJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    throw corrupt('settings', 'not valid JSON')
  }
}

/**
 * Rebuilds `EventSettings` through its own factory instead of trusting the JSON.
 *
 * Every field is required here even though `EventSettings.create` would default an
 * absent one. A missing key means the stored policy is not the policy the host chose,
 * and defaulting it is how a retention window silently becomes "keep forever".
 */
const settingsRevealAddedLater = (raw: unknown): EventRevealSettings => {
  const reveal = restoreRevealSettings(raw)
  if (reveal === null) throw corrupt('settings', 'reveal is not the stored shape')
  return reveal
}

const settingsOf = (raw: string): EventSettings => {
  const decoded = decodeJson(raw)
  if (!isRecord(decoded)) throw corrupt('settings', 'not a JSON object')

  const moderation = decoded['moderation']
  if (!isModerationMode(moderation)) throw corrupt('settings', 'unknown moderation mode')

  const props: EventSettingsProps = {
    moderation,
    allowCaptions: settingsBoolean(decoded['allowCaptions'], 'allowCaptions'),
    allowReactions: settingsBoolean(decoded['allowReactions'], 'allowReactions'),
    /**
     * Added by migration 003, and **off** when the key is absent — the one place this
     * differs from the domain's own default of `true`.
     *
     * A row with no key predates the field, so its host was never asked, and switching on
     * an 80 MB upload path and a CPU-bound encoder for an event that may be live right
     * now is a change nobody consented to. An event created after this deploy is written
     * *with* the key and keeps `true`.
     *
     * The settings form carries a control for it (`EventSettingsPage`, and `allowClips` in
     * `web/src/lib/api/dto/host.ts`), so a host of an event that predates this deploy can
     * enable video from the page; `PATCH /api/events/:slug/settings` with
     * `{"allowClips": true}` does the same.
     *
     * And one consequence worth knowing before it is discovered: this is a **one-way
     * door**. The first save of *any* unrelated setting on a pre-deploy event writes the
     * whole blob, `allowClips: false` included — after which the key is present and
     * indistinguishable from a host who looked at the switch and chose no. No later
     * migration can tell those apart, so an upgrade path that wanted to revisit the
     * decision cannot be written afterwards.
     */
    allowClips: settingsBooleanAddedLater(decoded['allowClips'], 'allowClips', false),
    /** Added by spec 27, and **off** when the key is absent: a host who was never asked has no group connected. */
    allowTelegram: settingsBooleanAddedLater(decoded['allowTelegram'], 'allowTelegram', false),
    /**
     * Added by the guestbook (spec 01, 3.5.0), and **off** when the key is absent: an event
     * that predates it has a host who was never asked, and a free-text channel onto a room is
     * not something an upgrade opens. Without this line the first read of any 3.4.0 event
     * would throw `Corrupt events.settings`.
     */
    allowGuestbook: settingsBooleanAddedLater(decoded['allowGuestbook'], 'allowGuestbook', false),
    /**
     * Added by spec 24, and **off** when the key is absent: an event that predates it has a host
     * who was never asked, and an upgrade does not let guests carry each other's photographs away.
     */
    allowGuestSave: settingsBooleanAddedLater(decoded['allowGuestSave'], 'allowGuestSave', false),
    /**
     * Added with it, and **on** when absent: the opposite concession, because the wall showing
     * published messages is only reachable once the host has turned the guestbook on, and the
     * host who did has agreed to what it shows.
     */
    guestbookOnWall: settingsBooleanAddedLater(decoded['guestbookOnWall'], 'guestbookOnWall', true),
    /**
     * Added by the "Create your wall" line (17/12), and **on** when absent: the maintainer's decision, called
     * out in the release notes. It is the reverse concession (as `guestbookOnWall`), and it only shows on a
     * box that takes signups, so a self-hosted install with `SIGNUP=off` sees no change at all.
     */
    guestSignupInvite: settingsBooleanAddedLater(
      decoded['guestSignupInvite'],
      'guestSignupInvite',
      true,
    ),
    allowGuestSelfDelete: settingsBoolean(decoded['allowGuestSelfDelete'], 'allowGuestSelfDelete'),
    guestSelfDeleteGraceSeconds: settingsInteger(
      decoded['guestSelfDeleteGraceSeconds'],
      'guestSelfDeleteGraceSeconds',
    ),
    retentionDays: settingsNullableInteger(decoded['retentionDays'], 'retentionDays'),
    maxPhotosPerGuest: settingsNullableInteger(decoded['maxPhotosPerGuest'], 'maxPhotosPerGuest'),
    /**
     * Added by roadmap 2.2, and the default when the key is absent — which is not the
     * concession `allowClips` above makes, because here the default *is* what the event
     * already renders. See `settingsThemeAddedLater`.
     */
    theme: settingsThemeAddedLater(decoded['theme']),
    /**
     * Added by roadmap 1.5, and the **third** field to need the treatment above. Its
     * answer to "what does an absent key mean" is the theme's shape rather than
     * `allowClips`': French is what such an event's wall has been rendering since the day
     * it was created, so filling it in switches nothing on — and "absent" never has to be
     * told apart from "chose French" later, which is the one-way door `allowClips`
     * records.
     *
     * Present but outside the vocabulary is corruption, as an unknown moderation mode is:
     * a wall quietly in the wrong language for eight hours is worse than a boot that names
     * the column. Both halves are pinned in `sqliteEventRepository.test.ts`.
     */
    wallLanguage: settingsLanguageAddedLater(decoded['wallLanguage']),
    /** Added by the host's venue photograph (ADR 0010); absent and malformed both read as none. */
    venuePhoto: settingsVenuePhotoAddedLater(decoded['venuePhoto']),
    /** Added by spec 03; absent and malformed both read as none, and a cosmetic field never fails the read. */
    welcomeMessage: restoreWelcomeMessage(decoded['welcomeMessage']),
    /** Added by spec 03, read like the venue photograph: anything that is not a digest is none. */
    logo: settingsVenuePhotoAddedLater(decoded['logo']),
    /**
     * Added by spec 13, and the **only** group read tolerantly: a field that is absent or
     * unreadable takes today's behaviour and nothing throws `corrupt`. The other fields above are
     * policy, where a silent default is the failure; these are display preferences, and one that
     * cannot be read must not be able to take the wall down (same principle as `useLayoutParam`).
     */
    wall: restoreWallSettings(decoded['wall']),
    /**
     * Added by spec 23, and the **opposite** of `wall` above: an absent key is the default (off,
     * the event as it always was, a read and not a migration), but a key that is present and not
     * the stored shape is `corrupt`. This group is a gate in front of the photographs: reading it
     * as "off" when it cannot be read would publish an evening its host meant to hold back.
     */
    reveal: settingsRevealAddedLater(decoded['reveal']),
    /** Added by spec 25 and read tolerantly like `wall`: absent is off, not sealed, no opening time. */
    guestbookVoice: restoreGuestbookVoiceSettings(decoded['guestbookVoice']),
  }

  // `restore`, not `create`: a stored theme is judged on its shape and not on the
  // legibility rule it was chosen under. Tightening that rule must refuse a host's next
  // choice, never make an existing event unreadable — `restoreEventTheme` has the
  // argument. Every other field is still validated exactly as strictly as before.
  const settings = EventSettings.restore(props)
  if (!settings.ok) throw corrupt('settings', settings.error.code)
  return settings.value
}

const toEvent = (row: EventRow): Event =>
  Event.restore({
    id: asEventId(row.id),
    ownerId: asUserId(row.owner_id),
    name: domainValue(EventName.create(row.name), 'name', row.name),
    slug: domainValue(Slug.create(row.slug), 'slug', row.slug),
    joinCode: domainValue(JoinCode.create(row.join_code), 'join_code', row.join_code),
    status: statusOf(row.status),
    settings: settingsOf(row.settings),
    quotaBytes: row.quota_bytes,
    createdAt: fromIsoText(row.created_at),
    ...restoreEveningDate({
      startsAt: row.starts_at,
      startTimeKnown: row.start_time_known,
      timeZone: row.time_zone,
      endsAt: row.ends_at,
    }),
    dateSavedAt: fromNullableIsoText(row.date_saved_at),
    clientId: row.client_id === null ? null : asClientId(row.client_id),
    closedAt: fromNullableIsoText(row.closed_at),
    openedAt: fromNullableIsoText(row.opened_at),
    scheduledOpenAt: fromNullableIsoText(row.scheduled_open_at),
    scheduledCloseAt: fromNullableIsoText(row.scheduled_close_at),
    scheduleDiscardedAt: fromNullableIsoText(row.schedule_discarded_at),
    clientSuspendedAt: fromNullableIsoText(row.client_suspended_at ?? null),
    takenDownAt: fromNullableIsoText(row.taken_down_at),
    purgeHeldAt: fromNullableIsoText(row.purge_held_at),
  })

const toCounts = (row: CountsRow): EventCounts => ({
  photoCount: row.photo_count,
  pendingCount: row.pending_count,
  publishedCount: row.published_count,
  guestCount: row.guest_count,
  usedBytes: row.used_bytes,
})

const NO_COUNTS: EventCounts = {
  photoCount: 0,
  pendingCount: 0,
  publishedCount: 0,
  guestCount: 0,
  usedBytes: 0,
}

/**
 * The look a dashboard card wears. Cosmetic, so a theme that cannot be read is the product's own
 * look and not a reason for the whole list to fail (findById is where a corrupt blob refuses).
 */
const summaryThemeOf = (raw: string | null): EventThemeProps => {
  if (raw === null) return DEFAULT_EVENT_THEME
  try {
    return settingsThemeAddedLater(decodeJson(raw))
  } catch {
    return DEFAULT_EVENT_THEME
  }
}

const toSummary = (row: SummaryRow): EventSummary => ({
  id: asEventId(row.id),
  slug: row.slug,
  name: row.name,
  status: statusOf(row.status),
  ...toCounts(row),
  createdAt: fromIsoText(row.created_at),
  startsAt: fromNullableIsoText(row.starts_at),
  timeZone: restoreEveningDate({
    startsAt: row.starts_at,
    startTimeKnown: 0,
    timeZone: row.time_zone,
    endsAt: null,
  }).timeZone,
  scheduledOpenAt: fromNullableIsoText(row.scheduled_open_at),
  theme: summaryThemeOf(row.theme),
  clientSuspended: row.client_suspended_at !== null,
})

/**
 * The four counts of the event `e` is bound to, one correlated subquery each. Written once for
 * the dashboard's listing and for a single event's counts, so the number a host reads on the
 * dashboard and the number an event's own answer carries cannot be two queries that drifted.
 *
 * `used_bytes` is the one sum every reader of an event's bytes shares (photographs **and** the
 * clips still waiting to be transcoded), so the dashboard says what the upload path will
 * enforce: it used to count photographs alone.
 */
const COUNT_COLUMNS = `(SELECT COUNT(*) FROM photos p
                WHERE p.event_id = e.id AND p.taken_down_at IS NULL
                  AND p.is_test = 0) AS photo_count,
              (SELECT COUNT(*) FROM photos p
                WHERE p.event_id = e.id AND p.status = 'pending'
                  AND p.taken_down_at IS NULL AND p.is_test = 0)                         AS pending_count,
              (SELECT COUNT(*) FROM photos p
                WHERE p.event_id = e.id AND p.status = 'published'
                  AND p.taken_down_at IS NULL AND p.is_test = 0)                         AS published_count,
              (SELECT COUNT(*) FROM guests g
                WHERE g.event_id = e.id AND g.via_rsvp = 0 AND g.is_test = 0)            AS guest_count,
              ${eventHoldingBytesSum('e.id')}                           AS used_bytes`

/**
 * The column's text. The digest is written as its hex string: `ContentHash` is a class, and
 * `JSON.stringify` would write it as `{"value":"…"}`, which the read path would not recognise.
 */
const settingsJson = (props: EventSettingsProps): string =>
  JSON.stringify({
    ...props,
    venuePhoto: props.venuePhoto?.value ?? null,
    logo: props.logo?.value ?? null,
  })

const toParams = (event: Event): EventParams => {
  const props = event.toProps()
  return {
    id: props.id,
    ownerId: props.ownerId,
    name: props.name.value,
    slug: props.slug.value,
    joinCode: props.joinCode.value,
    status: props.status,
    settings: settingsJson(props.settings.toProps()),
    quotaBytes: props.quotaBytes,
    createdAt: toIsoText(props.createdAt),
    startsAt: props.startsAt === null ? null : toIsoText(props.startsAt),
    startTimeKnown: props.startTimeKnown ? 1 : 0,
    timeZone: props.timeZone,
    endsAt: props.endsAt === null ? null : toIsoText(props.endsAt),
    dateSavedAt: props.dateSavedAt === null ? null : toIsoText(props.dateSavedAt),
    clientId: props.clientId,
    closedAt: props.closedAt === null ? null : toIsoText(props.closedAt),
    openedAt: props.openedAt === null ? null : toIsoText(props.openedAt),
    scheduledOpenAt: props.scheduledOpenAt === null ? null : toIsoText(props.scheduledOpenAt),
    scheduledCloseAt: props.scheduledCloseAt === null ? null : toIsoText(props.scheduledCloseAt),
    scheduleDiscardedAt:
      props.scheduleDiscardedAt === null ? null : toIsoText(props.scheduleDiscardedAt),
    nameFold: foldName(props.name.value),
  }
}

export class SqliteEventRepository implements EventRepository {
  private readonly selectById: Database.Statement<[string], EventRow>
  private readonly selectByClient: Database.Statement<[string], EventRow>
  private readonly selectBySlug: Database.Statement<[string], EventRow>
  private readonly selectByJoinCode: Database.Statement<[string], EventRow>
  private readonly selectSummaries: Database.Statement<[string, string], SummaryRow>
  private readonly selectCounts: Database.Statement<[string], CountsRow>
  private readonly selectDueForPurge: Database.Statement<PurgeParams, EventRow>
  private readonly selectDueForSchedule: Database.Statement<[string, string], EventRow>
  private readonly selectLiveOfClients: Database.Statement<[], EventRow>
  private readonly selectSlug: Database.Statement<[string], PresenceRow>
  private readonly selectJoinCode: Database.Statement<[string], PresenceRow>
  private readonly insertEvent: Database.Statement<EventParams>
  private readonly upsert: Database.Statement<EventParams>
  private readonly insertOwner: Database.Statement<[string, string, string]>
  private readonly countClientEvents: Database.Statement<[string], CountRow>
  private readonly selectPeriodCounter: Database.Statement<[string], CountRow>
  private readonly bumpPeriodCounter: Database.Statement<[string]>
  private readonly deleteById: Database.Statement<[string]>
  private readonly updateTakenDown: Database.Statement<[string | null, string]>
  private readonly updatePurgeHeld: Database.Statement<[string | null, string]>
  private readonly deleteUnheld: Database.Statement<[string]>
  private readonly selectByName: Database.Statement<[string, number], EventRow>

  /**
   * Statements are prepared once per repository, not per call. `better-sqlite3` caches
   * the compiled plan on the statement object, and the wall re-reads an event on every
   * slide: re-preparing there is a parse per frame for no reason.
   */
  constructor(private readonly db: Db) {
    this.selectByClient = db.prepare<[string], EventRow>(
      `SELECT ${WITH_CLIENT_STANDING} FROM events WHERE client_id = ? ORDER BY created_at, id`,
    )

    this.selectById = db.prepare<[string], EventRow>(
      `SELECT ${WITH_CLIENT_STANDING} FROM events WHERE id = ?`,
    )

    this.selectBySlug = db.prepare<[string], EventRow>(
      `SELECT ${WITH_CLIENT_STANDING} FROM events WHERE slug = ?`,
    )

    this.selectByJoinCode = db.prepare<[string], EventRow>(
      `SELECT ${WITH_CLIENT_STANDING} FROM events WHERE join_code = ?`,
    )

    // Correlated subqueries instead of a query per count: a host with twenty events
    // would otherwise cost eighty round trips to draw one dashboard, which is exactly the
    // lag that makes an admin screen feel broken. Each subquery is served by an index
    // leading with event_id.
    //
    // The columns are `COUNT_COLUMNS`, shared with the one-event read below.
    this.selectSummaries = db.prepare<[string, string], SummaryRow>(
      `SELECT e.id, e.slug, e.name, e.status, e.created_at, e.starts_at, e.time_zone,
              e.scheduled_open_at,
              json_extract(e.settings, '$.theme') AS theme,
              (SELECT c.suspended_at FROM clients c WHERE c.id = e.client_id) AS client_suspended_at,
              ${COUNT_COLUMNS}
         FROM events e
        WHERE (e.owner_id = ?
           OR EXISTS (SELECT 1 FROM event_memberships m
                       WHERE m.event_id = e.id AND m.user_id = ?))
          AND e.taken_down_at IS NULL
        ORDER BY e.created_at DESC, e.id`,
    )

    // One event's counts: the same four columns, without listing the host's other events.
    this.selectCounts = db.prepare<[string], CountsRow>(
      `SELECT ${COUNT_COLUMNS}
         FROM events e
        WHERE e.id = ?`,
    )

    // The deadline is `PURGE_DEADLINE_SQL` — the host's retention, the client's ceiling, the
    // live-window bound and `purge_after` — compared as the same `now >= deadline` that
    // `purgeDeadline` applies. The columns are qualified because `clients` shares names
    // with `events` (`id`, `created_at`).
    this.selectDueForPurge = db.prepare<PurgeParams, EventRow>(
      `SELECT ${qualified('e', EVENT_COLUMNS)}
         FROM events e
         LEFT JOIN clients c ON c.id = e.client_id
        WHERE e.status IN ('closed', 'archived')
          AND e.closed_at IS NOT NULL
          AND ${PURGE_DEADLINE_SQL} <= :now
          AND e.purge_held_at IS NULL
        ORDER BY e.created_at DESC, e.id`,
    )

    // The scheduling sweep's query, and the one read in this repository that is not
    // scoped to an event: it asks which events, anywhere, are due. `<=` rather than `=`
    // is the point — the sweep that should have run at 18:00 may not have run at all,
    // and the next one has to open the party rather than wait for an instant that has
    // gone. ISO-8601 UTC text compares lexicographically, so this is the same
    // `now >= instant` the entity applies, and both partial indexes added by migration
    // 002 serve it.
    this.selectDueForSchedule = db.prepare<[string, string], EventRow>(
      `SELECT ${EVENT_COLUMNS}
         FROM events
        WHERE (scheduled_open_at  IS NOT NULL AND scheduled_open_at  <= ?)
           OR (scheduled_close_at IS NOT NULL AND scheduled_close_at <= ?)
        ORDER BY created_at DESC, id`,
    )

    // The live-window sweep's candidates: live, and with a client. Narrowing only — the
    // deadline is `ClientCeilings.liveWindowOver`, applied by the use case, so it is spelled
    // once. `idx_events_client` serves the `client_id IS NOT NULL` half.
    this.selectLiveOfClients = db.prepare<[], EventRow>(
      `SELECT ${EVENT_COLUMNS}
         FROM events
        WHERE status = 'live' AND client_id IS NOT NULL
        ORDER BY created_at DESC, id`,
    )

    this.selectSlug = db.prepare<[string], PresenceRow>(
      `SELECT 1 AS present FROM events WHERE slug = ? LIMIT 1`,
    )

    this.selectJoinCode = db.prepare<[string], PresenceRow>(
      `SELECT 1 AS present FROM events WHERE join_code = ? LIMIT 1`,
    )

    // The column list exists once. `createWithOwner` inserts with it and `save` appends an
    // `ON CONFLICT` to it, so a column added to one cannot be forgotten by the other.
    const insertSql = `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at, starts_at, client_id, closed_at, opened_at,
                           scheduled_open_at, scheduled_close_at, schedule_discarded_at, name_fold,
                           start_time_known, time_zone, ends_at, date_saved_at)
            VALUES (@id, @ownerId, @name, @slug, @joinCode, @status, @settings,
                    @quotaBytes, @createdAt, @startsAt, @clientId, @closedAt, @openedAt,
                    @scheduledOpenAt, @scheduledCloseAt, @scheduleDiscardedAt, @nameFold,
                    @startTimeKnown, @timeZone, @endsAt, @dateSavedAt)`

    this.insertEvent = db.prepare<EventParams>(insertSql)

    // `client_id` is deliberately absent from the update list. It is written when the row
    // is created and by nothing else: which client an event answers to decides which
    // ceilings bind it, so moving it is a handover (roadmap §10.7) with its own use case,
    // and a `save` of a copy read before that handover must not be able to undo it. The five date
    // columns are absent too: `saveDate` alone writes them (spec 54).
    this.upsert = db.prepare<EventParams>(
      `${insertSql}
       ON CONFLICT (id) DO UPDATE SET owner_id    = excluded.owner_id,
                                      name        = excluded.name,
                                      slug        = excluded.slug,
                                      join_code   = excluded.join_code,
                                      status      = excluded.status,
                                      settings    = excluded.settings,
                                      quota_bytes = excluded.quota_bytes,
                                      created_at  = excluded.created_at,
                                      closed_at   = excluded.closed_at,
                                      opened_at   = excluded.opened_at,
                                      scheduled_open_at  = excluded.scheduled_open_at,
                                      scheduled_close_at = excluded.scheduled_close_at,
                                      schedule_discarded_at = excluded.schedule_discarded_at,
                                      name_fold = excluded.name_fold`,
    )

    this.insertOwner = db.prepare<[string, string, string]>(
      `INSERT INTO event_memberships (event_id, user_id, role, granted_at)
            VALUES (?, ?, 'owner', ?)`,
    )

    // Every status, on purpose: a closed or archived event still holds its photographs, and
    // "events this client has" is the rows, not the live ones.
    this.countClientEvents = db.prepare<[string], CountRow>(
      `SELECT COUNT(*) AS value FROM events WHERE client_id = ?`,
    )

    this.selectPeriodCounter = db.prepare<[string], CountRow>(
      `SELECT events_created_in_period AS value FROM clients WHERE id = ?`,
    )

    // Increments in SQL rather than writing back a value read earlier: the read and the
    // write are one transaction here, but the statement being relative is what keeps it
    // right if a second writer ever touches the same row from elsewhere.
    this.bumpPeriodCounter = db.prepare<[string]>(
      `UPDATE clients SET events_created_in_period = events_created_in_period + 1
        WHERE id = ?`,
    )

    this.deleteById = db.prepare<[string]>(`DELETE FROM events WHERE id = ?`)

    // The operator's two levers. Each is its own statement and `save` writes neither column, so a
    // host's save of a copy read before the operator acted cannot undo the act.
    this.updateTakenDown = db.prepare<[string | null, string]>(
      `UPDATE events SET taken_down_at = ? WHERE id = ?`,
    )
    this.selectByName = db.prepare<[string, number], EventRow>(
      `SELECT ${WITH_CLIENT_STANDING} FROM events WHERE name_fold = ?
        ORDER BY created_at, id LIMIT ?`,
    )
    // Rows that predate migration 016 have no fold, and SQL cannot compute it: fill them once, here.
    // Never on a read-only connection (`purge --dry-run`): that handle cannot write, and the paths
    // it uses do not look anything up by name. The next writable open, the server's, does the fill.
    const unfolded = db.readonly
      ? []
      : db
          .prepare<[], { readonly id: string; readonly name: string }>(
            `SELECT id, name FROM events WHERE name_fold IS NULL`,
          )
          .all()
    if (unfolded.length > 0) {
      const fill = db.prepare<[string, string]>(`UPDATE events SET name_fold = ? WHERE id = ?`)
      db.transaction(() => {
        for (const row of unfolded) fill.run(foldName(row.name), row.id)
      })()
    }
    this.deleteUnheld = db.prepare<[string]>(
      `DELETE FROM events WHERE id = ? AND purge_held_at IS NULL`,
    )
    this.updatePurgeHeld = db.prepare<[string | null, string]>(
      `UPDATE events SET purge_held_at = ? WHERE id = ?`,
    )
  }

  async saveDate(
    id: EventId,
    date: EveningDate,
    savedAt: Date,
    track?: (state: ChangeState) => ChangeTracking,
  ): Promise<void> {
    this.db
      .transaction(() => {
        const written = this.db
          .prepare<[string | null, number, string | null, string | null, string, string]>(
            `UPDATE events
                SET starts_at = ?, start_time_known = ?, time_zone = ?, ends_at = ?, date_saved_at = ?
              WHERE id = ?`,
          )
          .run(
            date.startsAt === null ? null : toIsoText(date.startsAt),
            date.startTimeKnown ? 1 : 0,
            date.timeZone,
            date.endsAt === null ? null : toIsoText(date.endsAt),
            toIsoText(savedAt),
            id,
          )
        if (track !== undefined && written.changes > 0) writeChangeTracking(this.db, id, track)
      })
      .immediate()
  }

  async setTakenDown(id: EventId, at: Date | null): Promise<void> {
    this.updateTakenDown.run(at === null ? null : toIsoText(at), id)
  }

  async listByName(name: string, limit: number): Promise<readonly Event[]> {
    return this.selectByName.all(foldName(name), limit).map(toEvent)
  }

  async deleteUnlessHeld(id: EventId): Promise<boolean> {
    return this.deleteUnheld.run(id).changes > 0
  }

  async setPurgeHeld(id: EventId, at: Date | null): Promise<void> {
    this.updatePurgeHeld.run(at === null ? null : toIsoText(at), id)
  }

  async listByClient(clientId: ClientId): Promise<readonly Event[]> {
    return this.selectByClient.all(clientId).map(toEvent)
  }

  async findById(id: EventId): Promise<Event | null> {
    const row = this.selectById.get(id)
    return row === undefined ? null : toEvent(row)
  }

  async findBySlug(slug: Slug): Promise<Event | null> {
    const row = this.selectBySlug.get(slug.value)
    return row === undefined ? null : toEvent(row)
  }

  async findByJoinCode(code: JoinCode): Promise<Event | null> {
    const row = this.selectByJoinCode.get(code.value)
    return row === undefined ? null : toEvent(row)
  }

  /**
   * Owned or moderated, newest first. A moderator handed a laptop for the evening
   * needs the event on their dashboard, so membership qualifies as well as ownership;
   * ties break on id so two open dashboards agree on the order.
   */
  async listForUser(userId: UserId): Promise<readonly EventSummary[]> {
    return this.selectSummaries.all(userId, userId).map(toSummary)
  }

  async countsOf(id: EventId): Promise<EventCounts> {
    const row = this.selectCounts.get(id)
    return row === undefined ? NO_COUNTS : toCounts(row)
  }

  /** Insert or update. The unique indexes on slug and join code are the real guard. */
  async save(event: Event): Promise<void> {
    this.upsert.run(toParams(event))
  }

  /**
   * The event, its owner and its client's counter in one `.immediate()` transaction.
   *
   * `.immediate()` takes the write lock before the first read, which is what makes the
   * ceiling check honest: the count it compares and the rows it then inserts are the same
   * snapshot, so two creations for one client cannot both pass a ceiling of one. A plain
   * `transaction()` is deferred and would read first and lock later — the interleaving the
   * upload paths in this directory already document.
   *
   * Order inside it follows the rows' dependencies: the event, then the membership that
   * references it, then the counter. A throw anywhere rolls the lot back, which is the
   * defect this method exists to remove: `createEvent` used to save the event and grant
   * the owner as two calls, and a failure between them left an event nobody could open.
   */
  async createWithOwner(
    event: Event,
    owner: EventOwnerGrant,
    ceilings: ClientCeilings,
  ): Promise<Result<void, DomainError>> {
    const params = toParams(event)
    const clientId = event.clientId

    return this.db
      .transaction((): Result<void, DomainError> => {
        if (clientId !== null) {
          const total = this.countClientEvents.get(clientId)?.value ?? 0
          const createdInPeriod = this.selectPeriodCounter.get(clientId)?.value ?? 0

          // The rule is the domain's (`ClientCeilings.creationRefusal`); this only supplies
          // the two numbers it needs, read inside the transaction that then writes.
          const refusal = ceilings.creationRefusal(total, createdInPeriod)
          if (refusal !== null) {
            return err(
              DomainError.conflict('client.ceilingReached', {
                ceiling: refusal.ceiling,
                used: refusal.used,
                max: refusal.max,
              }),
            )
          }
        }

        this.insertEvent.run(params)
        this.insertOwner.run(event.id, owner.userId, toIsoText(owner.grantedAt))
        if (clientId !== null) this.bumpPeriodCounter.run(clientId)
        return ok(undefined)
      })
      .immediate()
  }

  /**
   * One statement. Photos, guests, reactions and memberships all carry
   * `ON DELETE CASCADE`, so this removes the whole album atomically — provided
   * `foreign_keys = ON`, which `connection.ts` sets per connection and without which
   * SQLite ignores every cascade in the schema.
   *
   * Media files are removed afterwards by the use case: the filesystem is not part of
   * this transaction, and a row pointing at a deleted file is worse than bytes nobody
   * references.
   *
   * **It does not touch `clients.events_created_in_period`**, and that omission is the rule:
   * the counter is what makes create, delete, recreate cost a slot each time.
   */
  async delete(id: EventId): Promise<void> {
    this.deleteById.run(id)
  }

  async slugTaken(slug: Slug): Promise<boolean> {
    return this.selectSlug.get(slug.value) !== undefined
  }

  async joinCodeTaken(code: JoinCode): Promise<boolean> {
    return this.selectJoinCode.get(code.value) !== undefined
  }

  async listDueForPurge(now: Date, policy: PurgePolicy): Promise<readonly Event[]> {
    return this.selectDueForPurge
      .all({ now: toIsoText(now), noticeDays: policy.capNoticeDays, never: NEVER })
      .map(toEvent)
  }

  async listLiveOfClients(): Promise<readonly Event[]> {
    return this.selectLiveOfClients.all().map(toEvent)
  }

  async listClosedBetween(from: Date, to: Date): Promise<readonly Event[]> {
    return this.db
      .prepare<[string, string], EventRow>(
        `SELECT ${EVENT_COLUMNS}
           FROM events
          WHERE status = 'closed' AND closed_at BETWEEN ? AND ?
          ORDER BY closed_at DESC, id`,
      )
      .all(toIsoText(from), toIsoText(to))
      .map(toEvent)
  }

  async listDueForSchedule(now: Date): Promise<readonly Event[]> {
    const at = toIsoText(now)
    return this.selectDueForSchedule.all(at, at).map(toEvent)
  }
}
