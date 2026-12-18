import type { DomainError } from '../shared/errors'
import type { Result } from '../shared/result'
import type { EventGuestbookVoiceSettings } from './eventGuestbookVoiceSettings'
import type { EventRevealSettings } from './eventRevealSettings'
import { EventSettings, type EventSettingsProps } from './eventSettings'
import type { EventWallSettings } from './eventWallSettings'

/**
 * What "start from one of my evenings" takes from the evening it starts from (feature
 * "duplicate-event"). It serves the host who repeats a party or a yearly event: the copy is a new
 * draft with the same look and rules, and nothing a guest left behind.
 *
 * **One table, and it is exhaustive.** Every settings field is classified here, once, as
 * `carry` (the configuration travels) or `reset` (it starts again from the product default). The
 * tables are typed `Record<keyof ...>`, so a field added to `EventSettingsProps` (or to the wall,
 * reveal or voice settings) fails the typecheck until somebody decides, and
 * `eventDuplicate.test.ts` fails on an unclassified key too. That is the point: a copy that
 * silently forgets a new setting, or silently carries a new instant, is the defect this file
 * exists to prevent.
 *
 * What is reset, and why:
 *
 * - **Instants** (`reveal.at`, `guestbookVoice.opensAtMs`, `wall.mixedAnchorMs`): they date the
 *   source evening, not the host's configuration. Carried, the copy would reveal its album at last
 *   year's hour.
 * - **`allowTelegram`**: the bindings of a group are never copied, so the switch would read "on"
 *   with nothing connected. The host reconnects explicitly.
 * - **`logo` and `venuePhoto`**: content hashes of files that live under the source event's media
 *   scope. They start empty and are named only once their bytes are copied under the new event
 *   (`duplicateEvent`), so a row never names a file that is not on disk.
 *
 * Like a template (`eventTemplate.ts`), this is a copy and not an attachment: nothing records that
 * an event came from another.
 */

export type CarryDecision = 'carry' | 'reset'

/** `nested` fields are decided key by key in their own table below. */
export const SETTINGS_DECISIONS: Readonly<
  Record<keyof EventSettingsProps, CarryDecision | 'nested'>
> = {
  moderation: 'carry',
  allowCaptions: 'carry',
  allowReactions: 'carry',
  allowClips: 'carry',
  allowTelegram: 'reset',
  allowGuestbook: 'carry',
  allowGuestSave: 'carry',
  guestbookOnWall: 'carry',
  guestSignupInvite: 'carry',
  allowGuestSelfDelete: 'carry',
  guestSelfDeleteGraceSeconds: 'carry',
  retentionDays: 'carry',
  maxPhotosPerGuest: 'carry',
  theme: 'carry',
  wallLanguage: 'carry',
  venuePhoto: 'reset',
  welcomeMessage: 'carry',
  logo: 'reset',
  wall: 'nested',
  reveal: 'nested',
  guestbookVoice: 'nested',
}

export const WALL_DECISIONS: Readonly<Record<keyof EventWallSettings, CarryDecision>> = {
  layout: 'carry',
  slideIntervalMs: 'carry',
  mixedEnabled: 'carry',
  mixedWallSeconds: 'carry',
  mixedSlideshowSeconds: 'carry',
  mixedAnchorMs: 'reset',
  souvenirCounter: 'carry',
  newPhotoSignal: 'carry',
  freshLane: 'carry',
  tilt: 'carry',
  showTime: 'carry',
  qrVisible: 'carry',
  qrScale: 'carry',
  qrPlacement: 'carry',
  qrOnly: 'carry',
  soundEnabled: 'carry',
  soundTone: 'carry',
  soundVolume: 'carry',
  momentEnabled: 'carry',
}

export const REVEAL_DECISIONS: Readonly<Record<keyof EventRevealSettings, CarryDecision>> = {
  enabled: 'carry',
  at: 'reset',
  film: 'carry',
}

export const VOICE_DECISIONS: Readonly<Record<keyof EventGuestbookVoiceSettings, CarryDecision>> = {
  enabled: 'carry',
  sealed: 'carry',
  opensAtMs: 'reset',
}

/** `defaults` with every `carry` key of the table taken from `source`. */
const resolve = <T extends object>(
  source: T,
  defaults: T,
  table: Readonly<Record<keyof T, CarryDecision | 'nested'>>,
): T => {
  const resolved = { ...defaults }
  for (const key of Object.keys(table) as (keyof T)[]) {
    if (table[key] === 'carry') resolved[key] = source[key]
  }
  return resolved
}

/**
 * The settings a copy of `source` starts with. Built with `EventSettings.restore`, not `create`:
 * the theme is judged on shape only, so a theme that predates a tightened legibility rule still
 * copies, exactly as it still renders. Retention and clips are carried and then clamped by
 * `createEvent` against the destination client's ceilings.
 *
 * A `Result` because `restore` is one; the settings of a stored event are already valid, so the
 * error branch is only reachable by a source that is not an `EventSettings`.
 */
export const carriedOverSettings = (
  source: Pick<EventSettings, 'toProps'>,
): Result<EventSettings, DomainError> => {
  const from = source.toProps()
  const defaults = EventSettings.default().toProps()
  return EventSettings.restore({
    ...resolve(from, defaults, SETTINGS_DECISIONS),
    wall: resolve(from.wall, defaults.wall, WALL_DECISIONS),
    reveal: resolve(from.reveal, defaults.reveal, REVEAL_DECISIONS),
    guestbookVoice: resolve(from.guestbookVoice, defaults.guestbookVoice, VOICE_DECISIONS),
  })
}
