import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import type { WallResponse } from '../../lib/api/dto'
import { serverNowFrom } from '../../lib/serverClock'
import { affords, wallBudgetProps } from '../../design-system/budget'
import { cx } from '../../design-system/classNames'
import { readEventTheme, themeSurfaceProps } from '../../design-system/eventTheme'
import { useRootGroundHue } from '../../design-system/useRootGroundHue'
import { Button } from '../../design-system/components/Button'
import { Dialog } from '../../design-system/components/Dialog'
import { Spinner } from '../../design-system/components/Spinner'
import { Medallion } from '../../design-system/components/Medallion'
import { Ornament } from '../../design-system/components/Ornament'
import { StatusIcon, type StatusTone } from '../../design-system/components/StatusIcon'
import { VisuallyHidden } from '../../design-system/components/VisuallyHidden'
import type { WallItemDto, WallLayout, WallMissionDto } from '../../lib/api/dto'
import type { UiText } from '../../lib/i18n/translations'
import { ApiError } from '../../lib/http'
import { useAnnounceLocale } from '../../lib/i18n/deferredLocale'
import { parseLocale } from '../../lib/i18n/locale'
import { messageForCode } from '../../lib/i18n/translations'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { AMBIANCE_LAYOUT } from './ambianceLayout'
import { FxLayer } from '../../design-system/components/FxLayer'
import { fxLevel, isFxAmbiance, momentLevel } from '../../lib/particles/particles'
import { PHOTO_AREA, type FxArea } from '../../lib/particles/effects'
import { readBurstArea } from './burstArea'
import { hidesStaticGarland } from '../../lib/particles/loadAmbiance'
import fx from './components/WallFx.module.css'
import frames from './components/fx/AmbianceFrames.module.css'
import { ReactionBurst } from './components/ReactionBurst'
import { WallEmptyState } from './components/WallEmptyState'
import { WallControls } from './components/WallControls'
import { WallLayouts } from './components/WallLayouts'
import { WallMediaFailureContext } from './components/wallMediaFailure'
import { FilmLookContext } from './components/filmLookContext'
import { WallMessage } from './components/WallMessage'
import { WallChallenge } from './components/WallChallenge'
import { WallAnnouncementBand } from './components/WallAnnouncementBand'
import { WallAnnouncementCard } from './components/WallAnnouncementCard'
import { WallFeaturedPhoto } from './components/WallFeaturedPhoto'
import { WallAnnouncementPill } from './components/WallAnnouncementPill'
import { WallTopCentre } from './components/WallTopCentre'
import { NewPhotoSignal } from './components/NewPhotoSignal'
import { WallSoundButton } from './components/WallSoundButton'
import { SouvenirCounter } from './components/SouvenirCounter'
import { WallMissions } from './components/WallMissions'
import { WallMissionFold } from './components/WallMissionFold'
import { WallOverlay } from './components/WallOverlay'
import { joinSlotOf } from './joinSlot'
import { useFrameBudget } from './hooks/useFrameBudget'
import { useLayoutParam } from './hooks/useLayoutParam'
import { useIdleCursor } from './hooks/useIdleCursor'
import { useNewPhotoSignal } from './hooks/useNewPhotoSignal'
import { useWallSound } from './hooks/useWallSound'
import { useOutageStage } from './hooks/useOutageStage'
import { useSlideshow } from './hooks/useSlideshow'
import { useWallGuestbook } from './hooks/useWallGuestbook'
import { useMissionCarton } from './hooks/useMissionCarton'
import { useMissionPlace } from './hooks/useMissionPlace'
import { WallMissionCarton } from './components/WallMissionCarton'
import { usePrefersReducedMotion } from './hooks/usePrefersReducedMotion'
import { useWallAnnouncements } from './hooks/useWallAnnouncements'
import { useWallPhase } from './hooks/useWallPhase'
import { useWallRemote } from './hooks/useWallRemote'
import { useWallRemoteResume } from './hooks/useWallRemoteResume'
import { useTimingOverrides } from './hooks/useTimingOverrides'
import { useWallOwner } from './hooks/useWallOwner'
import { useWakeLock } from './hooks/useWakeLock'
import { useWallKeyboard } from './hooks/useWallKeyboard'
import { useWallRemoval } from './hooks/useWallRemoval'
import { useWallPlaylist } from './hooks/useWallPlaylist'
import { useArrivalBurst } from './hooks/useArrivalBurst'
import { useMidnightMoment } from './hooks/useMidnightMoment'
import { momentKindOf } from './midnightMoment'
import { WallMidnightMoment } from './components/WallMidnightMoment'
import { WallMoment } from './components/WallMoment'
import { useScriptMoment } from './hooks/useScriptMoment'
import { useRevealSwitch } from './hooks/useRevealSwitch'
import { awaitsReveal } from './revealGate'
import { useWallChrome } from './hooks/useWallChrome'
import styles from './WallPage.module.css'

export { QR_HIDDEN_MS } from './wallChrome'

/** One frozen array, so an empty playlist keeps a stable identity between renders. */
const NO_ITEMS: readonly WallItemDto[] = []
const NO_MISSIONS: readonly WallMissionDto[] = []

/**
 * What the `L` key walks through: every layout this build renders.
 *
 * Where a wall starts arrives in the wall response — the domain's default, since no
 * layout is persisted per event. This is the on-the-spot change for somebody standing
 * at the projector who wants the room to see more photos at once during the cocktail
 * hour, and `?layout=` on the display URL is the same change made in advance, for a
 * projector nobody is standing at.
 *
 * The order is the two layouts 2.0 shipped, then the four 2.3 added, then the clothesline.
 * It is not sorted by anything — by slot count it would read 1, 6, 3, 5, 12, 2, 5 — and the
 * reason it is not is that the first press has always landed on the mosaic, in every host's
 * hands and in the visual suite. Re-sorting the cycle to make a comment true would move that for no gain.
 * The help dialog reads the order off this array, so a layout added here cannot fall out
 * of the copy that names it.
 */
const LAYOUT_CYCLE: readonly WallLayout[] = [
  'spotlight',
  'mosaic',
  'polaroid',
  'filmstrip',
  'collage',
  'split',
  'clothesline',
]

/**
 * The names of the cycle, in cycle order, in the language the room is in. Built per render
 * rather than at module load — six property reads and a join, on a dialog that opens only
 * when a host presses `?`.
 */
const layoutOrderHint = (text: UiText): string =>
  text.wall.layoutOrder(LAYOUT_CYCLE.map((name) => text.wall.layoutNames[name]))

const nextLayout = (current: WallLayout): WallLayout => {
  const at = LAYOUT_CYCLE.indexOf(current)
  return LAYOUT_CYCLE[(at + 1) % LAYOUT_CYCLE.length] ?? current
}

interface WallNoticeProps {
  readonly tone: StatusTone
  readonly text: string
}

/**
 * A status pill, at the projector's type scale.
 *
 * `Badge` is the primitive for this shape, and it is sized for the host's laptop
 * (`--text-xs`): nothing below `--text-xl` is readable at five metres. It keeps
 * `StatusIcon` and a word next to the colour, so the signal survives a colourblind
 * viewer and a washed-out projector lamp.
 */
function WallNotice({ tone, text }: WallNoticeProps) {
  return (
    <p className={cx(styles['notice'], styles[tone])} data-wall-keep-clear="">
      <StatusIcon tone={tone} className={styles['noticeIcon']} />
      {text}
    </p>
  )
}

interface WallSceneProps {
  readonly alternating: boolean
  readonly fading: boolean
  readonly transitionMs: number | null
  readonly children: ReactNode
}

/**
 * The layouts, and only them, wrapped so the mixed wall can fade the scene through black between
 * its two phases (spec 09, rule 9). Not wrapped at all when the wall is not alternating: that wall
 * renders the DOM it always rendered.
 */
function WallScene({ alternating, fading, transitionMs, children }: WallSceneProps) {
  if (!alternating) return <>{children}</>
  return (
    <div
      className={styles['scene']}
      data-fading={fading ? 'true' : undefined}
      // `?e2e_transition=` reaches the scene the way it reaches the layouts.
      style={
        transitionMs === null
          ? undefined
          : ({ '--wall-transition': `${transitionMs}ms` } as CSSProperties)
      }
    >
      {children}
    </div>
  )
}

const toggleFullscreen = (): void => {
  const root = document.documentElement

  if (document.fullscreenElement == null) {
    // A projector browser may refuse without a gesture, or not implement it at all.
    // Neither is worth taking the wall down for.
    if (typeof root.requestFullscreen !== 'function') return
    void root.requestFullscreen().catch(() => undefined)
    return
  }

  if (typeof document.exitFullscreen !== 'function') return
  void document.exitFullscreen().catch(() => undefined)
}

/**
 * The projected wall.
 *
 * Full-bleed and fixed, so the photo reaches the physical edge while every piece of
 * text stays inside the 4% overscan inset. It composes and owns no rules: the interval,
 * the Ken Burns duration and the playlist window are all decisions the server has
 * already made. The layout is the one thing this screen decides for itself — from its
 * own URL, or from the host's `L` key — because it is what the room looks like and not
 * what the event is.
 *
 * The states in order of how often a room actually sees them: empty (the first twenty
 * minutes of the party, and the whole of a well-moderated evening's start), populated,
 * offline-but-playing, and only then loading and failed. 1.0 shipped the last two as a
 * black screen, which is why every host reloaded the page.
 */
export function WallPage() {
  const { slug } = useParams()
  const eventSlug = slug ?? ''

  const newPhotoSignal = useNewPhotoSignal()
  const wallSound = useWallSound(eventSlug)
  const arrivalBurst = useArrivalBurst()
  const { observe: observeBurst, hold: holdBurst } = arrivalBurst
  const { observe: observeSignal } = newPhotoSignal
  const { observe: observeSound } = wallSound
  // One read feeds both: they share `detectArrivals`, so what the room sees and hears is one fact.
  const observeReads = useCallback(
    (response: WallResponse) => {
      observeSignal(response)
      observeSound(response)
      observeBurst(response)
    },
    [observeSignal, observeSound, observeBurst],
  )
  const {
    wall,
    loading,
    error,
    notServed,
    offline,
    readFailing,
    reactionPulse,
    serverOffsetMs,
    refresh,
  } = useWallPlaylist(eventSlug, observeReads)
  const text = useTranslations()
  // Spec 23: while the evening waits for its reveal the room sees the invitation, the hour and a
  // count; at the hour this screen reads the playlist again on its own timer (nothing announces it).
  const waitingForReveal = awaitsReveal(wall?.reveal)
  useRevealSwitch(wall?.reveal, refresh)
  // A stream that is down says nothing about the network while the wall's own reads keep
  // coming back: a proxy that buffers event streams leaves it down all night. The room is told
  // only when the reads fail too.
  const outage = useOutageStage(offline && readFailing)
  const awake = useWakeLock()
  const pointerIdle = useIdleCursor()
  // A touch screen has no pointer to move, so the icon that follows the idle cursor would never
  // come back there: it stays put (spec 12). Read once, a projector does not change its input.
  const canHover =
    typeof window.matchMedia !== 'function' || !window.matchMedia('(hover: none)').matches
  /**
   * The owner's session, if this browser has one (spec 13). Asked once, after the wall has
   * something to show, and `null` for everybody else: the controls and the panel exist only
   * for the owner, and the `R` key does nothing without it.
   */
  const owner = useWallOwner(eventSlug, wall !== null)
  const [panelOpen, setPanelOpen] = useState(false)
  // The owner steers with the mouse while the drawer is open: the arrow never leaves then, and
  // the bar and the sound icon that follow it stay too, whatever the idle count says.
  const cursorIdle = pointerIdle && !panelOpen
  // Read by the button and by the root, which moves the bottom-start caption aside for it.
  const soundButtonShown = wallSound.enabled && !wallSound.active && (!canHover || !cursorIdle)
  const panelOpener = useRef<HTMLButtonElement>(null)
  const closePanel = useCallback(() => setPanelOpen(false), [])

  /**
   * The language the room is in, told to the shell above this page. It is the **event's**,
   * not this browser's — `src/domain/events/eventLanguage.ts` has the argument.
   *
   * `parseLocale` rather than a cast, as the stored guest preference is narrowed: this
   * crossed a network boundary, and a projector left open across a deploy that added a
   * sixth language must render the default rather than index a table with no entry. An
   * absent field takes the same path, which is what an older server sends. Both halves are
   * guarded in `router.test.tsx`, under "which language each surface speaks".
   *
   * Announced from an effect because it writes state in the component above. No flash to
   * pay for: nothing but a visually-hidden spinner label renders until this same response.
   */
  const announceLocale = useAnnounceLocale()
  const wallLocale = parseLocale(wall?.wallLanguage)

  useEffect(() => {
    if (wallLocale !== null) announceLocale(wallLocale)
  }, [wallLocale, announceLocale])

  const { transitionMs, phaseMs, intervalMs: intervalOverrideMs } = useTimingOverrides()
  const urlLayout = useLayoutParam()
  // `?e2e_fx=off` (useTimingOverrides' kin): a visual baseline that is about something else than the decor (the
  // reduced-motion shots, whose wall must advance) pins the decor off, as a frozen wall does, so it compares the
  // composition it is about. On a real projector it takes the decor away and, like a frozen wall, the moments with it.
  const [searchParams] = useSearchParams()
  const decorPinnedOff = searchParams.get('e2e_fx') === 'off'
  // The wall's effects (the festive four and the nine « wahou » ambiances) are off while the slideshow is frozen
  // (`intervalMs` 0), so a still frame stays still (visual baselines, the frame-rate spec).
  const fxFrozen = decorPinnedOff || (intervalOverrideMs ?? wall?.slideIntervalMs ?? 0) <= 0
  /**
   * The event's own look, narrowed. Read once, here, because three things want it: the
   * surface that wears it below, the layout its ambiance suggests and the frame budget.
   */
  const eventTheme = readEventTheme(wall?.theme ?? null)
  // The budget's first rung is the decor, for a wall that wears one (`budget.ts`).
  const budget = useFrameBudget(!fxFrozen && isFxAmbiance(eventTheme?.ambiance))

  const items = wall?.items ?? NO_ITEMS
  // `Date.now` is read only when the phase is asked for, never while rendering a value of its own.
  const serverNow = useCallback(() => serverNowFrom(Date.now(), serverOffsetMs), [serverOffsetMs])
  // The wall remote control (spec 40): what every screen obeys, judged on the server's clock.
  const remote = useWallRemote(wall?.remote, serverNow)
  const featuredItem =
    remote.featured === null
      ? null
      : (items.find((item) => item.id === remote.featured?.photoId) ?? null)
  const remoteResume = useWallRemoteResume(eventSlug, refresh)
  // The guestbook card is up while this is true, and the slideshow waits underneath it.
  const [cardUp, setCardUp] = useState(false)
  // The same for a mission carton (the missions' place, 03/12).
  const [cartonUp, setCartonUp] = useState(false)
  // The layout the slide clock last started a slide on (spec 09, rule 11): written below, once the
  // layout is known, because the slideshow is asked before the phase that decides it.
  const [clockLayout, setClockLayout] = useState<WallLayout | null>(null)
  const slideshow = useSlideshow({
    items,
    intervalMs: wall?.slideIntervalMs ?? 0,
    loaded: wall !== null,
    // The guestbook card, and a featured photograph: the wall returns where it was when it ends.
    hold: cardUp || cartonUp || featuredItem !== null,
    freshLane: wall?.freshLane !== false,
    remotePaused: remote.paused,
    restartKey: clockLayout,
  })
  // Spec 39: `X` and `Z`, the owner's only (the handlers are absent for everybody else). While a photograph is
  // featured it is the one the room sees, so it is the one `X` takes down (the slideshow is held under it).
  const removal = useWallRemoval(eventSlug, owner !== null, featuredItem ?? slideshow.current)
  // The mixed wall (spec 09): which half the room is on, from the server's clock. One slideshow
  // cursor serves both halves; the phase never touches it (rule 7).
  const reducedMotion = usePrefersReducedMotion()
  const phaseView = useWallPhase({
    mixed: wall?.mixed,
    now: serverNow,
    paused: slideshow.paused,
    instant: reducedMotion || !affords(budget, 'crossfade'),
    fadeMs: transitionMs,
    phaseMsOverride: phaseMs,
  })
  // Scheduled announcements (spec 21): layers over the wall, derived from the server's clock. They
  // hold nothing and touch no cursor: the slideshow above is told nothing about them (rule 17).
  const announcementLayers = useWallAnnouncements(wall?.announcements, serverNow)
  const { message: guestbookMessage, dismiss: dismissGuestbook } = useWallGuestbook(
    wall?.guestbook,
    slideshow.automaticChanges,
    // Spec 10: the room's attention belongs to a running challenge (the server's state), and
    // spec 21 to a fullscreen announcement that counts down or is on screen.
    wall?.challenge?.state === 'running' || announcementLayers.active,
  )
  // Adjusted while rendering, not in an effect: the slideshow above needs the answer of the hook
  // below it, and an effect would let one photograph go by under a card that just appeared.
  if (cardUp !== (guestbookMessage !== null)) setCardUp(guestbookMessage !== null)
  // Every sixth photograph, one of the host's prompts full frame. Only while the room can still send
  // photographs and has some on screen (the panel's own rule), and never over another card.
  const missionCarton = useMissionCarton(
    wall?.acceptsGuests !== false && items.length > 0
      ? (wall?.missions ?? NO_MISSIONS)
      : NO_MISSIONS,
    slideshow.automaticChanges,
    wall?.challenge?.state === 'running' ||
      announcementLayers.active ||
      guestbookMessage !== null ||
      featuredItem !== null,
  )
  const shownCarton = guestbookMessage === null ? missionCarton.carton : null
  if (cartonUp !== (shownCarton !== null)) setCartonUp(shownCarton !== null)

  /**
   * Four sources, in the order a room means them: the key somebody just pressed, then
   * the display URL the projector was launched on, then the layout the event's ambiance
   * suggests (`ambianceLayout.ts`), then the layout the wall response carries. Derived
   * rather than seeded into the state, so `L` is still the only thing that writes here and
   * there is no copy of the URL to fall out of date.
   */
  const [layoutOverride, setLayoutOverride] = useState<WallLayout | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  /**
   * The corner QR, put away by the host: `Q`, or the card's own button.
   *
   * **Escape is not this.** It used to put away the QR and the missions with no way back, and
   * it is also the key the browser's own advice for leaving fullscreen points at, so a host
   * who pressed it twice while setting the projector up took the only door a late guest has
   * off the wall for the whole night (MUR-5). It closes the help now, and nothing more.
   *
   * It comes back on its own after `QR_HIDDEN_MS`: the projector is unattended, so a wrong
   * dismissal must not last until somebody reloads it.
   */
  const serverLayout = wall?.layout

  const ambianceLayout = eventTheme === null ? null : AMBIANCE_LAYOUT[eventTheme.ambiance]
  useRootGroundHue(eventTheme?.ambiance, eventTheme?.custom)
  const fxAmbiance =
    eventTheme !== null && isFxAmbiance(eventTheme.ambiance) ? eventTheme.ambiance : null
  const fxState = fxLevel({ reducedMotion, budget, frozen: fxFrozen })
  const momentState = momentLevel({ reducedMotion, budget, frozen: fxFrozen })
  const ambientMounted = wall !== null && fxAmbiance !== null && fxState !== 'off'
  // The moments. The festive two (31/12, 24/12) are the wall machine's local midnight on the server's clock, never
  // while frozen or paused. Halloween and Saint-Valentin are the same, from a script; the host's five start from the
  // remote's instant and play on a paused wall too (the host asked), never on a frozen one. The setting (Appearance)
  // off: nothing by itself, nothing from the remote; `?moment=essai` still rehearses, it is the host's own test.
  const momentsOn = wall?.momentEnabled !== false
  const rehearse = searchParams.get('moment') === 'essai'
  const wallRuns = wall !== null && momentState !== 'off'
  const momentFrame = useMidnightMoment({
    kind: fxAmbiance === null ? null : momentKindOf(fxAmbiance),
    now: serverNow,
    enabled: wallRuns && !slideshow.paused && (momentsOn || rehearse),
    rehearse,
  })
  const scriptMoment = useScriptMoment({
    ambiance: fxAmbiance,
    now: serverNow,
    remoteMoment: wall?.remote?.moment,
    byDate: wallRuns && !slideshow.paused && momentsOn,
    fromHost: wallRuns && momentsOn,
    rehearse: rehearse && wallRuns && !slideshow.paused,
  })
  const closeHelp = useCallback(() => setHelpOpen(false), [])
  // `R` is listed only for the owner, who is the only one it does anything for (spec 13, rule 13).
  const shortcutsHelp = `${text.wall.shortcutsHint} ${layoutOrderHint(text)} ${text.wall.soundShortcutHint} ${text.wall.leaveHint}${
    owner === null ? '' : ` ${text.wall.panel.openHint} ${text.removeFromScreen.wallKeys}`
  }${wall?.mixed == null ? '' : ` ${text.wall.mixedHint}`}${remote.paused ? ` ${text.wall.panel.remotePausedHint}` : ''}`

  /**
   * What the room is looking at, named on the wall element itself.
   *
   * The layout is chosen in three places and stored in none of them, so without this
   * there is nothing outside React that can answer "which layout is this projector
   * showing" — and that is the question a second projector is compared on, and the one a
   * wall that quietly fell back to the spotlight answers wrongly.
   */
  // The event's own choice (spec 13) sits between the screen's URL and the ambiance's suggestion.
  const eventLayout = wall?.layoutChosen === true ? serverLayout : undefined
  // The mixed wall comes after the screen's own choices (`L`, `?layout=`) and before the event's
  // (its wall phase already is the event's layout): a screen that names its layout leaves the
  // alternation until it is reloaded (spec 09, rule 8).
  const mixedLayout =
    phaseView.phase === null || wall?.mixed == null
      ? undefined
      : phaseView.phase === 'slideshow'
        ? 'spotlight'
        : wall.mixed.layout
  const followsPhase = layoutOverride === null && urlLayout === null && mixedLayout !== undefined
  const layout =
    layoutOverride ??
    urlLayout ??
    mixedLayout ??
    eventLayout ??
    ambianceLayout ??
    serverLayout ??
    null
  // A new layout gives the photo on screen a whole slide: the mixed wall's spotlight used to open on
  // what was left of the overview's last one. Adjusted while rendering, like `cardUp` above, so the
  // slide timer is re-armed in the same commit as the layout it is for.
  if (clockLayout !== layout) setClockLayout(layout)

  // The arrival burst lands on the photograph that just arrived, clear of its caption, of the join
  // card and of the other tiles, or in the free ground around them (`burstArea.ts`, art review 12/12).
  // The spotlight keeps it near the middle of its photograph, as the default area did.
  const { newestId } = arrivalBurst
  const burstArea = useCallback(
    (layer: DOMRect): FxArea | undefined =>
      readBurstArea(
        document,
        layer,
        newestId(),
        layout === null || layout === 'spotlight' ? PHOTO_AREA : undefined,
      ),
    [layout, newestId],
  )

  // The chrome rules are `wallChrome.ts`'s; this page draws what they say.
  // The layout on screen decides where the invitation lives (`joinSlot.ts`): only a corner slot
  // is reserved around, stacked in a top corner, and moved by the host’s corner choice.
  const cornerCard = joinSlotOf(layout ?? 'spotlight') === 'corner'
  const {
    join,
    acceptsGuests,
    invitation,
    shownChallenge,
    showsChallenge,
    placement,
    qrOnly,
    cardEnabled,
    showsOverlay,
    showsCorner,
    cardScale,
    stackStart,
    stackEnd,
    chrome,
    hideQr,
    toggleQr,
    qrHidden,
    leaveChallenge,
  } = useWallChrome(
    wall,
    items.length,
    cornerCard,
    announcementLayers.band !== null,
    remote.qrHidden,
  )
  // A corner card in front of a full-frame card would cover it at 720p (review of 03/12): it steps aside
  // for the few seconds a guestbook message or a mission carton is up.
  const guestbookCardUp = guestbookMessage !== null && items.length > 0
  const cornerCardShown =
    showsCorner && invitation !== null && shownCarton === null && !guestbookCardUp
  // Decision 11-4: while the banner is up the counter is hidden and the new-photo signal is held
  // (its arrivals wait in the reserve and are announced together afterwards).
  const { hold: holdSignal } = newPhotoSignal
  useEffect(() => holdSignal(showsChallenge), [showsChallenge, holdSignal])
  useEffect(() => holdBurst(showsChallenge), [showsChallenge, holdBurst])
  // Spec 21: the challenge banner keeps the top centre; the announcement's countdown gives way to it.
  const announcementBand = shownChallenge === null ? announcementLayers.band : null

  const noticeShown = outage === 'text' || slideshow.paused || removal.notice !== null

  /** One region for the whole concern, mounted once. Stacked under the card when it is top-end. */
  const noticesRegion = (
    <div className={cx(styles['notices'], stackEnd && styles['noticesStacked'])} aria-live="polite">
      {/*
        A lost connection is not announced to the room (MUR-9). Nothing for a minute, then a
        dot with no words, and the sentence only once it has lasted for minutes. The dot
        still carries its text, visually hidden, for the laptop a host sets up from.
      */}
      {outage === 'dot' ? (
        <span
          className={styles['outageDot']}
          role="status"
          data-testid="wall-outage-dot"
          data-wall-keep-clear=""
        >
          <VisuallyHidden>{text.wall.offline}</VisuallyHidden>
        </span>
      ) : null}
      {outage === 'text' ? <WallNotice tone="warning" text={text.wall.offline} /> : null}
      {slideshow.paused ? <WallNotice tone="accent" text={text.wall.paused} /> : null}
      {removal.notice === null ? null : (
        <WallNotice
          tone="accent"
          text={
            removal.notice === 'removed'
              ? text.removeFromScreen.wallRemoved
              : messageForCode('moderation.statusChanged', text)
          }
        />
      )}
    </div>
  )

  useWallKeyboard({
    onTogglePause: () => (slideshow.locallyPaused ? slideshow.resume() : slideshow.pause()),
    onStep: (step) => {
      // An arrow leaves a card for the photograph under it, then steps: photographs only.
      dismissGuestbook()
      missionCarton.dismiss()
      slideshow.advance(step)
    },
    onToggleFullscreen: toggleFullscreen,
    onCycleLayout: () =>
      setLayoutOverride((current) =>
        nextLayout(
          current ??
            urlLayout ??
            mixedLayout ??
            eventLayout ??
            ambianceLayout ??
            serverLayout ??
            'spotlight',
        ),
      ),
    onToggleHelp: () => setHelpOpen((open) => !open),
    onActivateSound: () => {
      if (wallSound.enabled) wallSound.activate()
    },
    // Escape closes the panel, then the help, and nothing else: it never hides the QR (MUR-5), and
    // leaving fullscreen is the browser's own.
    onDismiss: () => (panelOpen ? closePanel() : closeHelp()),
    onOpenPanel: owner === null ? undefined : () => setPanelOpen(true),
    // Not while the owner's panel is open: its keys are the panel's, and the owner is not looking at the wall.
    onRemoveCurrent: panelOpen ? undefined : removal.remove,
    onUndoRemoval: panelOpen ? undefined : removal.undo,
    onToggleQr: () => {
      // Nothing to put away on a closed event, with no invitation from the server, or on the
      // empty wall (whose full-screen invitation this key does not touch): flipping the flag
      // then would hide the corner card at some later moment for no reason.
      if (cardEnabled) toggleQr()
    },
  })

  /**
   * The host's prompts, when there are any (roadmap §2.1).
   *
   * Withheld while the wall is still empty, for the reason the join card is: the empty
   * state is a full-screen invitation, and a panel over it would be chrome covering the
   * one message the room needs at that moment. `?? []` because the field is optional on
   * the response — a server build that predates missions leaves the projector drawing
   * nothing rather than crashing it.
   */
  const missions = wall?.missions ?? []
  const showsMissions = acceptsGuests && items.length > 0 && missions.length > 0

  /**
   * Where the prompts go (the missions' place, 03/12): every layout that draws the invitation in a
   * place of its own carries them in it, one at a time, so no prompt covers a photograph. The
   * corner panel remains for the spotlight only. A wall whose invitation is not on screen (put away
   * with `Q`, or switched off by the host) keeps the place, with the prompt alone in it.
   */
  const layoutInvite =
    cornerCard || (!showsMissions && !(showsOverlay && invitation !== null))
      ? null
      : {
          // Put away (Q) or switched off, the place stays for the prompts alone: the floating panel
          // that stood in for it lay over the photographs of every layout (front audit, leftovers).
          join: showsOverlay ? invitation : null,
          onDismiss: hideQr,
          missions: showsMissions ? missions : [],
        }
  const missionsInInvite = showsMissions && layoutInvite !== null
  const showsMissionPanel = showsMissions && !missionsInInvite
  /**
   * The spotlight keeps no invitation slot of its own, so its prompts get a column at the start side
   * of the screen. A corner card at the start joins it rather than sitting on it.
   *
   * The photograph stays centred and full size (08/12): beside a narrow one the whole list stands in
   * the letterbox, over a wide one it folds into the corner (`missionPlace.ts`), decided per photograph.
   */
  const missionColumn = showsMissionPanel && cornerCard
  const startCard = showsCorner && invitation !== null && placement.endsWith('start')
  const missionProbe = useRef<HTMLSpanElement>(null)
  const missionPlace = useMissionPlace(missionProbe, slideshow.current, missionColumn)

  /**
   * The event's own look, worn by the element that renders it (roadmap 2.2).
   *
   * Not a `:root` write from an effect, which would land after React had already produced
   * a frame and make the projector blink the product's violet before the host's rose on
   * every reload. Here the attributes and the photos they theme are one render, so there
   * is no frame in between to be wrong — and before the response arrives there is nothing
   * accent-coloured on screen at all: the loading state is a `--text-primary` spinner on
   * `--surface-base`, neither of which a theme touches.
   *
   * Empty for an event that chose nothing, so an unthemed wall renders the DOM the
   * committed baselines were taken from.
   */
  // Narrowed rather than trusted, exactly as the guest path narrows a stored session:
  // the projector runs unattended, and a hue the wire says is 4000 makes
  // `oklch(72% 0.17 var(--accent-hue))` invalid at computed-value time, which strips the
  // colour from every `--accent` consumer on the wall rather than failing loudly.
  const theme = themeSurfaceProps(eventTheme, 'wall')

  return (
    <div
      {...theme}
      // Only a scale other than 1 is spread: a wall nobody touched renders the DOM it always did.
      // Beside the theme's own inline custom properties, never instead of them.
      style={
        cardScale === 1
          ? theme.style
          : ({ ...theme.style, '--wall-join-scale': cardScale } as CSSProperties)
      }
      // What this machine has turned out not to be able to afford — roadmap 11.3.
      //
      // Every rung is a verdict taken here, on the night, by the wall watching its own frames: `budget.ts` holds the order and
      // `useFrameBudget` holds the loop. It is an attribute on the root so that
      // custom properties and descendant selectors reach
      // everything inside in the same paint, and no component below learns that a budget
      // exists. A wall that is coping spreads nothing at all.
      {...wallBudgetProps(budget)}
      className={cx(styles['wall'], frames['frames'])}
      // The ambient effects sit between the wall's ground and the tiles: the layouts let the ground show through.
      data-fx-ambient={ambientMounted ? 'true' : undefined}
      // « Never two garlands »: an ambiance that opted in (`hidesStaticGarland` in its registry entry)
      // hides its static garland while the animated decor is mounted; frozen (`off`), it comes back.
      data-fx-garland={
        ambientMounted && fxAmbiance !== null && hidesStaticGarland(fxAmbiance)
          ? 'hidden'
          : undefined
      }
      data-wall-layout={layout ?? undefined}
      // Absent when the wall is not alternating, and when this screen left the alternation.
      data-wall-phase={
        followsPhase ? (phaseView.phase === 'slideshow' ? 'slideshow' : 'wall') : undefined
      }
      // The bottom-right corner is spoken for while the invitation is up, and a layout
      // that would otherwise centre a caption under it lays out inside what is left.
      // The card is chrome and the caption is the guest's words, so the card is what the
      // wall reserves around rather than what it prints over.
      data-wall-chrome={chrome === '' ? undefined : chrome}
      // Which corner, only when it is not the bottom end the wall always used (spec 14): the
      // reservation follows the side, the caption makes way for a bottom-start card.
      data-wall-join-corner={showsCorner && placement !== 'bottom-end' ? placement : undefined}
      // The spotlight's mission column, unfolded beside the photograph or folded in its corner: what
      // the caption, the controls and the top centre keep clear of (`WallPage.module.css`).
      data-wall-missions={missionColumn ? missionPlace : undefined}
      // The sound button is up, bottom start: the caption there makes way for it.
      data-wall-sound={soundButtonShown ? 'true' : undefined}
      // A notice stands top right, outside any corner stack: the top centre keeps clear of it.
      data-wall-notice={noticeShown && !stackEnd ? 'true' : undefined}
      // The arrow is taken off the photo after a few idle seconds (MUR-2), and is back at the
      // first movement. An attribute, so the rule that hides it is one selector in CSS.
      data-idle={cursorIdle ? 'true' : undefined}
    >
      {stackEnd ? null : noticesRegion}

      {/* A draft's wall, served for the rehearsal (spec 38): the room is told, in words, that it is not the evening. */}
      {wall?.preparation === true ? (
        <p
          className={styles['preparationBanner']}
          role="status"
          data-testid="wall-preparation-banner"
          data-wall-keep-clear=""
        >
          {text.preparation.wallBanner}
        </p>
      ) : null}

      {/* The festive ambiances (veillee, flocons, minuit, champagne): the ambient layer, under the photographs. */}
      {wall !== null && fxAmbiance !== null ? (
        <FxLayer ambiance={fxAmbiance} kind="ambient" level={fxState} className={fx['back']} />
      ) : null}

      {wall === null ? (
        <div className={styles['centre']}>
          {loading ? (
            <Spinner size="lg" label={text.app.loading} />
          ) : (
            <div className={styles['failure']} role={notServed ? 'status' : 'alert'}>
              {/*
                An event that is not on yet is not a failure (MUR-4): a host who opens the
                projector's address the day before is testing, and a red icon over "Réessayer"
                on a screen with no mouse told them it was broken. A hollow, neutral glyph,
                no button, and a promise. The server answers 404 for a draft, an archive and a
                slug that does not exist alike, so this says nothing about which one it is.
              */}
              {notServed ? (
                <Medallion icon="clock" />
              ) : (
                <StatusIcon tone="danger" className={styles['failureIcon']} />
              )}
              <h1 className={cx(styles['failureTitle'], notServed && styles['cartonTitle'])}>
                {notServed
                  ? text.wall.notServedTitle
                  : error instanceof ApiError
                    ? messageForCode(error.code, text)
                    : text.wall.errorTitle}
              </h1>
              {notServed ? <Ornament /> : null}
              <p className={styles['failureHint']}>
                {notServed ? text.wall.notServedHint : text.wall.errorHint}
              </p>
              {/* The wall retries on its own; this is for the host who walked over
                  rather than waiting for the next attempt. A not-served screen offers none:
                  it reads again every few seconds and wakes by itself. */}
              {notServed ? null : (
                <Button size="lg" onClick={refresh}>
                  {text.app.retry}
                </Button>
              )}
            </div>
          )}
        </div>
      ) : items.length === 0 ? (
        <WallEmptyState
          eventName={wall.event.name}
          startsAt={wall.event.startsAt ?? null}
          timeZone={wall.event.timeZone ?? null}
          join={join}
          acceptsGuests={acceptsGuests}
          preparation={wall.preparation === true}
          welcomeMessage={wall.brand?.welcomeMessage ?? null}
          logoUrl={wall.brand?.logoUrl ?? null}
          reveal={
            waitingForReveal
              ? {
                  atMs: wall.reveal?.atMs ?? null,
                  readyCount: wall.reveal?.readyCount ?? null,
                  offsetMs: serverOffsetMs,
                }
              : null
          }
        />
      ) : (
        <WallScene
          fading={followsPhase && phaseView.fading}
          alternating={followsPhase}
          transitionMs={transitionMs}
        >
          <WallMediaFailureContext.Provider value={refresh}>
            {/* Spec 23: the film look is the server's word for this evening, drawn on the images only. */}
            <FilmLookContext.Provider value={wall.reveal?.film === true}>
              <WallLayouts
                layout={layout ?? wall.layout}
                items={items}
                slideshow={slideshow}
                kenBurnsDurationMs={wall.kenBurnsDurationMs}
                transitionMs={transitionMs}
                tilt={wall.tilt !== false}
                showTime={wall.showTime === true}
                // Every layout but the spotlight draws the invitation in a place of its own.
                invite={layoutInvite}
              />
            </FilmLookContext.Provider>
          </WallMediaFailureContext.Provider>
        </WallScene>
      )}

      {showsMissionPanel && !missionColumn && !stackStart ? (
        <WallMissions missions={missions} />
      ) : null}
      {missionColumn ? (
        <div
          className={styles['missionColumn']}
          data-testid="wall-mission-column"
          data-wall-keep-clear=""
        >
          {startCard && placement === 'top-start' && invitation !== null ? (
            <WallOverlay
              join={invitation}
              placement={placement}
              qrOnly={qrOnly}
              stacked
              onDismiss={hideQr}
            />
          ) : null}
          <WallMissionFold missions={missions} place={missionPlace} probeRef={missionProbe} />
          {startCard && placement === 'bottom-start' && invitation !== null ? (
            <div className={styles['missionColumnFoot']}>
              <WallOverlay
                join={invitation}
                placement={placement}
                qrOnly={qrOnly}
                stacked
                onDismiss={hideQr}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {/*
        The top-centre column (spec 21, rule 19): whichever of the challenge banner, the
        announcement's countdown and the souvenir counter holds the place, then the discreet
        announcement's pill under it. Drawn before the guestbook card, which therefore covers the
        pill (and the counter) and gives it back; the challenge banner keeps its own higher rung.
      */}
      <WallTopCentre
        occupant={
          shownChallenge !== null ? (
            <WallChallenge
              key={shownChallenge.id}
              challenge={shownChallenge}
              offsetMs={serverOffsetMs}
              onElapsed={refresh}
              onLeave={leaveChallenge}
            />
          ) : announcementBand !== null ? (
            <WallAnnouncementBand
              key={announcementBand.id}
              announcement={announcementBand}
              offsetMs={serverOffsetMs}
            />
          ) : /* Spec 11: the host's switch, and the server's total (never `items.length`, which is capped). Silent before a reveal (spec 23). */ !waitingForReveal &&
            wall?.souvenirCounter === true &&
            typeof wall.souvenirCount === 'number' ? (
            <SouvenirCounter count={wall.souvenirCount} />
          ) : null
        }
        pill={
          announcementLayers.pill !== null ? (
            <WallAnnouncementPill
              key={announcementLayers.pill.id}
              announcement={announcementLayers.pill}
              now={serverNow}
            />
          ) : null
        }
      />

      {/* The arrival burst of the festive ambiances: in front of the photographs, under the cards. */}
      {wall !== null && fxAmbiance !== null ? (
        <FxLayer
          ambiance={fxAmbiance}
          kind="burst"
          level={fxState}
          pulse={arrivalBurst.pulse}
          area={burstArea}
          className={fx['front']}
        />
      ) : null}

      {guestbookCardUp ? <WallMessage message={guestbookMessage} /> : null}
      {shownCarton !== null ? (
        <WallMissionCarton carton={shownCarton} join={showsOverlay ? invitation : null} />
      ) : null}

      {/* Spec 11: only a host-enabled signal ever produces a bubble. */}
      <NewPhotoSignal bubble={newPhotoSignal.bubble} />

      {/* Spec 12: public and harmless, it only lets this browser play; it writes nothing. */}
      <WallSoundButton visible={soundButtonShown} onActivate={wallSound.activate} />

      {cornerCardShown &&
      invitation !== null &&
      !stackStart &&
      !stackEnd &&
      !(missionColumn && startCard) ? (
        <WallOverlay join={invitation} placement={placement} qrOnly={qrOnly} onDismiss={hideQr} />
      ) : null}
      {stackStart && !missionColumn ? (
        <div className={cx(styles['cornerStack'], styles['cornerStart'])}>
          {cornerCardShown && invitation !== null ? (
            <WallOverlay
              join={invitation}
              placement={placement}
              qrOnly={qrOnly}
              stacked
              onDismiss={hideQr}
            />
          ) : null}
          {showsMissionPanel ? <WallMissions missions={missions} stacked /> : null}
        </div>
      ) : null}
      {stackEnd ? (
        <div className={cx(styles['cornerStack'], styles['cornerEnd'])}>
          {cornerCardShown && invitation !== null ? (
            <WallOverlay
              join={invitation}
              placement={placement}
              qrOnly={qrOnly}
              stacked
              onDismiss={hideQr}
            />
          ) : null}
          {noticesRegion}
        </div>
      ) : null}

      <ReactionBurst pulse={reactionPulse} />

      {/*
        Spec 40: the photograph a host put in front of the whole room, over the layouts and the corner
        chrome and under the announcement card below, which a promise made at a time beats. Mounted only
        while the server's clock says the featuring runs, so its end is the layer leaving.
      */}
      {featuredItem === null ? null : (
        <FilmLookContext.Provider value={wall?.reveal?.film === true}>
          <WallFeaturedPhoto
            key={featuredItem.id}
            item={featuredItem}
            showTime={wall?.showTime === true}
          />
        </FilmLookContext.Provider>
      )}

      {/* Spec 21: in front of everything, the invitation card included: a promise made at a time. */}
      {announcementLayers.card !== null ? (
        <WallAnnouncementCard
          key={announcementLayers.card.id}
          announcement={announcementLayers.card}
        />
      ) : null}

      {momentFrame !== null && fxAmbiance !== null ? (
        <WallMidnightMoment frame={momentFrame} ambiance={fxAmbiance} level={momentState} />
      ) : null}
      {scriptMoment !== null && fxAmbiance !== null ? (
        <WallMoment
          key={`${scriptMoment.kind}-${scriptMoment.startMs}`}
          window={scriptMoment}
          now={serverNow}
          ambiance={fxAmbiance}
          level={momentState}
        />
      ) : null}

      {owner === null || wall === null ? null : (
        <WallControls
          slug={eventSlug}
          owner={owner}
          active={!cursorIdle}
          panelOpen={panelOpen}
          onOpenPanel={() => setPanelOpen(true)}
          onClosePanel={closePanel}
          openerRef={panelOpener}
          screen={{
            // This screen’s own pause: the button and Space write it, the remote’s has its own line.
            paused: slideshow.locallyPaused,
            onTogglePause: () => (slideshow.locallyPaused ? slideshow.resume() : slideshow.pause()),
            remotePause: remote.paused
              ? {
                  onResume: remoteResume.resume,
                  pending: remoteResume.pending,
                  failure:
                    remoteResume.failure === null
                      ? null
                      : remoteResume.failure instanceof ApiError
                        ? messageForCode(remoteResume.failure.code, text)
                        : text.wall.panel.saveFailed,
                }
              : null,
            onToggleFullscreen: toggleFullscreen,
            layoutName: text.wall.layoutNames[layout ?? wall.layout],
            onCycleLayout: () =>
              setLayoutOverride((current) =>
                nextLayout(
                  current ??
                    urlLayout ??
                    mixedLayout ??
                    eventLayout ??
                    ambianceLayout ??
                    serverLayout ??
                    'spotlight',
                ),
              ),
            localLayout:
              layoutOverride === null ? null : { onReset: () => setLayoutOverride(null) },
            sound: { active: wallSound.active, onActivate: wallSound.activate },
            qr: cardEnabled ? { hidden: qrHidden, onToggle: toggleQr } : null,
          }}
        />
      )}

      <Dialog
        open={helpOpen}
        title={text.wall.shortcuts}
        // Six layouts is more than a host can hold in their head at a projector, so the
        // one screen that explains `L` names what it walks through.
        // And how to leave: there is deliberately no exit button on the projected screen, so a guest
        // cannot drop the picture by mistake (navigation pass, A5; decision 5).
        // Only a wall the browser could not keep awake needs the last sentence (MUR-2): the host's
        // own computer is then the one thing left that can turn the projector off.
        description={awake ? shortcutsHelp : `${shortcutsHelp} ${text.wall.keepAwakeHint}`}
        onClose={closeHelp}
      >
        {remote.paused && owner !== null ? (
          <Button size="sm" onClick={remoteResume.resume} disabled={remoteResume.pending}>
            {text.wall.panel.resumeAll}
          </Button>
        ) : null}
        {remote.paused && owner !== null && remoteResume.failure !== null ? (
          <p role="alert">
            {remoteResume.failure instanceof ApiError
              ? messageForCode(remoteResume.failure.code, text)
              : text.wall.panel.saveFailed}
          </p>
        ) : null}
        {/* The way in for a projector nobody is signed in on: in the help only, never a floating button. */}
        {owner === null ? (
          <Link to="/login" state={{ from: `/e/${encodeURIComponent(eventSlug)}/display` }}>
            {text.wall.panel.signInToSet}
          </Link>
        ) : null}
      </Dialog>
    </div>
  )
}
