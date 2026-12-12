import { DomainError } from '../shared/errors'
import { SlideInterval } from '../slideshow/slideInterval'
import { WALL_LAYOUTS, type WallLayout } from '../slideshow/wallLayout'
import { MIXED_SLIDESHOW_SECONDS, MIXED_WALL_SECONDS } from '../slideshow/wallPhase'
import {
  DEFAULT_WALL_QR_PLACEMENT,
  DEFAULT_WALL_QR_SCALE,
  isWallQrPlacement,
  isWallQrScale,
  type WallQrPlacement,
} from './wallJoinCard'
import {
  DEFAULT_WALL_SOUND,
  isWallSoundTone,
  isWallSoundVolume,
  readWallSound,
  type WallSoundTone,
} from './wallSound'

/**
 * What the host decides about how the projected wall behaves, for every screen of the event
 * (spec 13). One flat object, one level deep, in the `wall` key of `events.settings`.
 *
 * **Merged field by field, unlike `theme`.** The panel on the wall and the settings page write
 * at different moments, each sending only what it changed; replacing the object whole would let
 * a save from one erase a choice made on the other. `mergeWallSettings` is that rule.
 *
 * **Every default is today's behaviour**, for an event that exists and for a new one: `null` on
 * the layout is "the chain the wall already used" (the screen's own choice, the ambiance's
 * suggestion, then the default), `null` on the interval is the 8 s default. Nothing changes on a
 * wall until its host chooses.
 *
 * Later specs (09, 11, 12, 14) add their keys here, flat, each with a default of "as before".
 */
export interface EventWallSettings {
  /** `null`: nothing chosen for the event, the screen decides as it always did. */
  readonly layout: WallLayout | null
  /** `null`: the {@link SlideInterval} default. Otherwise 2 s to 10 min. Ken Burns stays derived. */
  readonly slideIntervalMs: number | null
  /**
   * The mixed wall (spec 09): the projector alternates the event's layout with one large photo.
   * Off until the host turns it on, for a new event as for an existing one.
   */
  readonly mixedEnabled: boolean
  /** Seconds on the wall layout, 30 to 3600. */
  readonly mixedWallSeconds: number
  /** Seconds on the single large photo, 15 to 1800. */
  readonly mixedSlideshowSeconds: number
  /**
   * Server time at which the phases were last restarted. **Written by `updateEventSettings`
   * only**: no route schema carries it, so a request cannot choose the phase.
   */
  readonly mixedAnchorMs: number | null
  /* ---- Spec 11: the souvenir counter and the new-photo signal. Both off unless the host asks. ---- */
  /** Show « n souvenirs partagés » at the top centre of the wall. */
  readonly souvenirCounter: boolean
  /** Announce, briefly, that photos or clips have just become visible on the wall. */
  readonly newPhotoSignal: boolean
  /** A published photo takes the next slide, at most three in a row (the existing fresh lane). */
  readonly freshLane: boolean
  /** Prints and the clothesline lean a few degrees, statically (the existing `tiltFor`). */
  readonly tilt: boolean
  /** The time a photo was sent, under it (the browser's time zone, spec 13). Off by default. */
  readonly showTime: boolean
  /** The invitation card on a populated wall (spec 14). `false` hides it for good; `Q` stays temporary. */
  readonly qrVisible: boolean
  /** The card's scale, 0.8 to 1.5 in steps of 0.05; 1 is today's card (decision 14-6). */
  readonly qrScale: number
  readonly qrPlacement: WallQrPlacement
  /**
   * The spotlight's corner card draws its QR and nothing beside it: no prompt, no code, no address. The
   * other layouts give the invitation a place of their own, where the words belong to the picture, and
   * keep them; so does the empty wall. **On by default**, for an event stored before the key too (Pierre,
   * 12/12): the full-screen photograph is the one the words crowd.
   */
  readonly qrOnly: boolean
  /** Spec 12. Off by default, always: the wall plays nothing unless the host turned it on. */
  readonly soundEnabled: boolean
  readonly soundTone: WallSoundTone
  /** A whole number, 0 to 100. */
  readonly soundVolume: number
  /**
   * The ambiance's moment (a full-wall greeting: midnight, Halloween, « Vive les mariés »...). **On by
   * default**, for a new event and for one saved before the key existed (an absent key reads `true`):
   * the festive moments already played. Off: no automatic moment, no launch from the remote.
   * `?moment=essai` (the host's rehearsal) is not governed by it.
   */
  readonly momentEnabled: boolean
}

/**
 * Whether the wall's read must pay for the total of visible souvenirs (spec 11, shared with the
 * arrival sound of spec 12, which adds its own switch here). Off for every switch: no query.
 */
export const wallNeedsSouvenirCount = (wall: EventWallSettings): boolean =>
  wall.souvenirCounter || wall.newPhotoSignal || wall.soundEnabled

export type EventWallSettingsPatch = Partial<EventWallSettings>

export const DEFAULT_WALL_SETTINGS: EventWallSettings = {
  layout: null,
  slideIntervalMs: null,
  mixedEnabled: false,
  mixedWallSeconds: MIXED_WALL_SECONDS.default,
  mixedSlideshowSeconds: MIXED_SLIDESHOW_SECONDS.default,
  mixedAnchorMs: null,
  souvenirCounter: false,
  newPhotoSignal: false,
  freshLane: true,
  tilt: true,
  showTime: false,
  qrVisible: true,
  qrScale: DEFAULT_WALL_QR_SCALE,
  qrPlacement: DEFAULT_WALL_QR_PLACEMENT,
  qrOnly: true,
  soundEnabled: DEFAULT_WALL_SOUND.enabled,
  soundTone: DEFAULT_WALL_SOUND.tone,
  soundVolume: DEFAULT_WALL_SOUND.volume,
  momentEnabled: true,
}

export const isWallLayout = (value: unknown): value is WallLayout =>
  typeof value === 'string' && (WALL_LAYOUTS as readonly string[]).includes(value)

/** The stored object with the patch's own keys applied: an absent key leaves the stored one alone. */
export const mergeWallSettings = (
  base: EventWallSettings,
  patch: EventWallSettingsPatch | undefined,
): EventWallSettings => ({
  layout: patch?.layout === undefined ? base.layout : patch.layout,
  slideIntervalMs:
    patch?.slideIntervalMs === undefined ? base.slideIntervalMs : patch.slideIntervalMs,
  mixedEnabled: patch?.mixedEnabled === undefined ? base.mixedEnabled : patch.mixedEnabled,
  mixedWallSeconds:
    patch?.mixedWallSeconds === undefined ? base.mixedWallSeconds : patch.mixedWallSeconds,
  mixedSlideshowSeconds:
    patch?.mixedSlideshowSeconds === undefined
      ? base.mixedSlideshowSeconds
      : patch.mixedSlideshowSeconds,
  mixedAnchorMs: patch?.mixedAnchorMs === undefined ? base.mixedAnchorMs : patch.mixedAnchorMs,
  souvenirCounter: patch?.souvenirCounter ?? base.souvenirCounter,
  newPhotoSignal: patch?.newPhotoSignal ?? base.newPhotoSignal,
  freshLane: patch?.freshLane === undefined ? base.freshLane : patch.freshLane,
  tilt: patch?.tilt === undefined ? base.tilt : patch.tilt,
  showTime: patch?.showTime === undefined ? base.showTime : patch.showTime,
  qrVisible: patch?.qrVisible === undefined ? base.qrVisible : patch.qrVisible,
  qrScale: patch?.qrScale === undefined ? base.qrScale : patch.qrScale,
  qrPlacement: patch?.qrPlacement === undefined ? base.qrPlacement : patch.qrPlacement,
  qrOnly: patch?.qrOnly === undefined ? base.qrOnly : patch.qrOnly,
  soundEnabled: patch?.soundEnabled === undefined ? base.soundEnabled : patch.soundEnabled,
  soundTone: patch?.soundTone === undefined ? base.soundTone : patch.soundTone,
  soundVolume: patch?.soundVolume === undefined ? base.soundVolume : patch.soundVolume,
  momentEnabled: patch?.momentEnabled === undefined ? base.momentEnabled : patch.momentEnabled,
})

const outside = (value: number, bounds: { min: number; max: number }): 'short' | 'long' | null =>
  !Number.isInteger(value) || value < bounds.min ? 'short' : value > bounds.max ? 'long' : null

/** The mixed wall's bounds hold even while it is off, so a stored value is always sound. */
const mixedViolation = (wall: EventWallSettings): DomainError | null => {
  const wallSide = outside(wall.mixedWallSeconds, MIXED_WALL_SECONDS)
  if (wallSide !== null) {
    return DomainError.invalid(
      wallSide === 'short' ? 'wallMixed.wallTooShort' : 'wallMixed.wallTooLong',
    )
  }
  const slideshowSide = outside(wall.mixedSlideshowSeconds, MIXED_SLIDESHOW_SECONDS)
  if (slideshowSide !== null) {
    return DomainError.invalid(
      slideshowSide === 'short' ? 'wallMixed.slideshowTooShort' : 'wallMixed.slideshowTooLong',
    )
  }
  return null
}

/** The refusal of a host's choice, with the interval's own codes (`slideInterval.tooShort`, ...). */
export const wallSettingsViolation = (wall: EventWallSettings): DomainError | null => {
  if (wall.layout !== null && !isWallLayout(wall.layout)) {
    return DomainError.invalid('eventSettings.wallLayoutInvalid')
  }
  const mixed = mixedViolation(wall)
  if (mixed !== null) return mixed
  if (!isWallQrScale(wall.qrScale)) return DomainError.invalid('eventSettings.wallQrScaleInvalid')
  if (!isWallQrPlacement(wall.qrPlacement)) {
    return DomainError.invalid('eventSettings.wallQrPlacementInvalid')
  }
  if (!isWallSoundTone(wall.soundTone))
    return DomainError.invalid('eventSettings.wallSoundToneInvalid')
  if (!isWallSoundVolume(wall.soundVolume)) {
    return DomainError.invalid('eventSettings.wallSoundVolumeInvalid')
  }
  if (wall.slideIntervalMs === null) return null
  const interval = SlideInterval.create(wall.slideIntervalMs)
  return interval.ok ? null : interval.error
}

/**
 * Reads the stored `wall` object **tolerantly**: a field that is absent or unreadable takes its
 * default and nothing throws. A display preference must not be able to fail `findById` and take
 * the wall down, which is the principle `useLayoutParam` applies to a bad `?layout=`. The other
 * settings throw `corrupt` on purpose (a policy silently defaulted is a worse failure); this
 * group holds no policy.
 */
export const restoreWallSettings = (raw: unknown): EventWallSettings => {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const layout = record['layout']
  const interval = record['slideIntervalMs']
  const wallSeconds = record['mixedWallSeconds']
  const slideshowSeconds = record['mixedSlideshowSeconds']
  const anchor = record['mixedAnchorMs']
  return {
    layout: isWallLayout(layout) ? layout : DEFAULT_WALL_SETTINGS.layout,
    slideIntervalMs:
      typeof interval === 'number' && SlideInterval.create(interval).ok
        ? interval
        : DEFAULT_WALL_SETTINGS.slideIntervalMs,
    // An absent key reads "off": an event saved by 3.5.0 keeps the wall it had.
    mixedEnabled: record['mixedEnabled'] === true,
    mixedWallSeconds:
      typeof wallSeconds === 'number' && outside(wallSeconds, MIXED_WALL_SECONDS) === null
        ? wallSeconds
        : DEFAULT_WALL_SETTINGS.mixedWallSeconds,
    mixedSlideshowSeconds:
      typeof slideshowSeconds === 'number' &&
      outside(slideshowSeconds, MIXED_SLIDESHOW_SECONDS) === null
        ? slideshowSeconds
        : DEFAULT_WALL_SETTINGS.mixedSlideshowSeconds,
    mixedAnchorMs:
      typeof anchor === 'number' && Number.isFinite(anchor)
        ? anchor
        : DEFAULT_WALL_SETTINGS.mixedAnchorMs,
    // Only a stored `true` turns them on: absent or unreadable is off, as before spec 11.
    souvenirCounter: record['souvenirCounter'] === true,
    newPhotoSignal: record['newPhotoSignal'] === true,
    freshLane:
      typeof record['freshLane'] === 'boolean'
        ? record['freshLane']
        : DEFAULT_WALL_SETTINGS.freshLane,
    tilt: typeof record['tilt'] === 'boolean' ? record['tilt'] : DEFAULT_WALL_SETTINGS.tilt,
    showTime:
      typeof record['showTime'] === 'boolean' ? record['showTime'] : DEFAULT_WALL_SETTINGS.showTime,
    qrVisible:
      typeof record['qrVisible'] === 'boolean'
        ? record['qrVisible']
        : DEFAULT_WALL_SETTINGS.qrVisible,
    qrScale: isWallQrScale(record['qrScale']) ? record['qrScale'] : DEFAULT_WALL_SETTINGS.qrScale,
    qrPlacement: isWallQrPlacement(record['qrPlacement'])
      ? record['qrPlacement']
      : DEFAULT_WALL_SETTINGS.qrPlacement,
    // Only a stored `false` turns it off: absent or unreadable reads on, the default.
    qrOnly: record['qrOnly'] !== false,
    // Unlike the switches of spec 11, absent reads ON: moments played before they had a switch.
    momentEnabled:
      typeof record['momentEnabled'] === 'boolean'
        ? record['momentEnabled']
        : DEFAULT_WALL_SETTINGS.momentEnabled,
    ...restoreSound(record),
  }
}

const restoreSound = (record: Record<string, unknown>) => {
  const sound = readWallSound(record)
  return { soundEnabled: sound.enabled, soundTone: sound.tone, soundVolume: sound.volume }
}
