import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { LeaveEventButton } from '../../app/LeaveEventButton'
import { Button } from '../../design-system/components/Button'
import { EmptyState } from '../../design-system/components/EmptyState'
import { Icon } from '../../design-system/components/Icon'
import { Medallion } from '../../design-system/components/Medallion'
import { Eyebrow } from '../../design-system/components/Eyebrow'
import { Ornament } from '../../design-system/components/Ornament'
import { Seal } from '../../design-system/components/Seal'
import { themeSurfaceProps } from '../../design-system/eventTheme'
import { RootGroundHue } from '../../design-system/useRootGroundHue'
import { leaveGuestEvent, readGuestSession } from '../../lib/guestSession'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { cx } from '../../design-system/classNames'
import { CaptionSendRow } from './components/CaptionSendRow'
import { ClipComposer } from './components/ClipComposer'
import { InstallCard } from './components/InstallCard'
import { ChallengeBand } from './components/ChallengeBand'
import { ParticipateBox } from './components/ParticipateBox'
import { isChallengeRunning } from './challengeRunning'
import { MissionChecklist } from './components/MissionChecklist'
import { FoldedBar } from './components/FoldedBar'
import { EraseEverything } from './components/EraseEverything'
import { GuestbookCard } from './components/GuestbookCard'
import { GuestIntro } from './components/GuestIntro'
import { GuestRoll } from './components/GuestRoll'
import { MyMessages } from './components/MyMessages'
import { saveRecordingToPhone } from './saveRecording'
import { HostGreeting } from '../../design-system/components/HostGreeting'
import { GuestFx } from '../../design-system/components/GuestFx'
import { useSentPulse } from './hooks/useSentPulse'
import { HostLogo } from '../../design-system/components/HostLogo'
import { MyPhotos } from './components/MyPhotos'
import { Notice } from '../../design-system/components/Notice'
import { OfflineNotice } from './components/OfflineNotice'
import { PhotoPicker } from './components/PhotoPicker'
import { PrivacyNoticeCard, PrivacyNoticeDialog } from './components/PrivacyNotice'
import { UploadQueue } from './components/UploadQueue'
import { WritingBar } from './components/WritingBar'
import { sendPlan } from './sendLabel'
import type { useEraseEverything } from './hooks/useEraseEverything'
import type { PrivacyNoticeState, PublicEventDto } from '../../lib/api/dto'
import { useUploadScreen } from './hooks/useUploadScreen'
import { useBookClearance } from './hooks/useBookClearance'
import styles from './GuestUploadPage.module.css'

/**
 * `/e/:slug/upload`. The screen the whole product depends on.
 *
 * Forty seconds, one thumb, a dark room and a saturated Wi-Fi. Everything the guest
 * has to press lives in the bottom half; everything else is there to tell them their
 * photos arrived, because a guest who cannot tell sends them again.
 */
export function GuestUploadPage() {
  const { slug } = useParams()

  /**
   * The event, as the join step left it.
   *
   * `POST /api/join` is the only endpoint that answers with a `PublicEventDto` — there
   * is deliberately no readable "event by slug" — so this screen cannot fetch the
   * event name or the host's caption setting for itself.
   */
  const session = useMemo(() => (slug === undefined ? null : readGuestSession(slug)), [slug])

  if (slug === undefined || session === null) return <NotJoined />

  return (
    <UploadScreen
      slug={slug}
      event={session.event}
      displayName={session.displayName}
      privacyNotice={session.privacyNotice}
    />
  )
}

/**
 * The host removed this guest. Nothing is offered to send, and the one thing that stays is the
 * right to take back what they sent (roadmap §5.2): the same button, the same confirmation.
 */
function Revoked({
  eventName,
  erasure,
}: {
  readonly eventName: string
  readonly erasure: ReturnType<typeof useEraseEverything>
}) {
  const t = useTranslations()

  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <h1 className={styles['title']}>{eventName}</h1>
        <Notice tone="warning" variant="boxed" role="status">
          <strong>{t.upload.revokedTitle}</strong> {t.upload.revokedBody}
        </Notice>
      </header>
      <EraseEverything state={erasure} />
    </div>
  )
}

/** After "delete everything I sent": said once, with the way back in if the guest wants it. */
function Erased() {
  const t = useTranslations()

  return (
    <EmptyState
      as="h1"
      title={t.upload.eraseDoneTitle}
      description={t.upload.eraseDone}
      action={
        <Link className={styles['rejoin']} to="/join">
          {t.upload.notJoinedAction}
        </Link>
      }
    />
  )
}

/** Reached by a bookmark, or after the tab was closed and reopened. */
function NotJoined() {
  const t = useTranslations()
  const { pathname } = useLocation()

  return (
    // The dead album's carton (spec 42): a moon, the title in the carton's face, the rule. The page
    // knows nothing of the evening, so no name, no ambiance, and no advice for a lost phone: the
    // server cannot tell a first visit from a changed phone.
    <section className={styles['deadEnd']}>
      <Medallion icon="moon" />
      <h1 className={styles['deadEndTitle']}>{t.upload.notJoinedTitle}</h1>
      <Ornament />
      <p className={styles['deadEndHint']}>{t.upload.notJoinedHint}</p>
      <p className={styles['deadEndHint']}>{t.join.albumHint}</p>
      {/* Where the guest was heading, so the code entry returns here. */}
      <Link className={styles['rejoin']} to="/join" state={{ from: pathname }}>
        {t.upload.notJoinedAction}
      </Link>
    </section>
  )
}

interface UploadScreenProps {
  readonly slug: string
  readonly event: PublicEventDto
  readonly displayName: string | null
  /** What the join (or the last read) said about the privacy notice. See the session. */
  readonly privacyNotice: PrivacyNoticeState | null
}

function UploadScreen({ slug, event, displayName, privacyNotice }: UploadScreenProps) {
  const t = useTranslations()
  const navigate = useNavigate()
  const {
    mine,
    messages,
    writer,
    voice,
    voiceRetry,
    retryVoice,
    erasure,
    notice,
    publication,
    missions,
    outbox,
    queue,
    roll,
    canCloseSafely,
    clip,
    install,
    libraryInput,
    noticeCard,
    gated,
    composer,
    oversized,
    paneContent,
    openButton,
    sendButton,
    canFold,
    isFolded,
    foldPane,
    openPane,
    mineHeading,
    viewMine,
    endHighlight,
    installSlot,
    dismissInstall,
    signedOut,
    noticeOpen,
    setNoticeOpen,
    participate,
    setParticipate,
    caption,
    setCaption,
    sendClip,
    pick,
    pickNote,
    pickRefused,
    pickHeavy,
    highlighted,
  } = useUploadScreen({ slug, event, privacyNotice })
  // The festive burst's input; a hook, so it sits above the early returns.
  const sentPulse = useSentPulse(queue.items)
  // At rest the pinned pane must not cut through the guestbook card's heading (art review 12/12).
  const bookSlot = useRef<HTMLDivElement | null>(null)
  // A message being written or recorded in the guestbook (spec 55, 3.9).
  const [writing, setWriting] = useState(false)
  const [takeInHand, setTakeInHand] = useState(false)
  const [closeRequest, setCloseRequest] = useState(0)
  // Set by the line that ends the writing, so that focus follows the guest to the pane.
  const returning = useRef(false)
  // With the roll used up the picker is gone and the send may be off: this is what is left to focus.
  const rollEnd = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (writing || !returning.current) return
    returning.current = false
    if (isFolded) openButton.current?.focus({ preventScroll: true })
    else if (sendButton.current?.disabled === false) sendButton.current.focus()
    else (libraryInput.current ?? rollEnd.current)?.focus()
  }, [writing, isFolded, openButton, sendButton, libraryInput])
  const bookShown =
    !messages.unavailable &&
    messages.accepting &&
    !mine.unavailable &&
    !(gated && notice.state !== null)
  const bookClearance = useBookClearance(bookSlot, composer, !gated && !oversized, bookShown)
  // Before the signed-out branch: the erased guest is signed out too, and the sentence for that
  // is not "scan again" but "it is done".
  if (erasure.done) return <Erased />
  if (signedOut) return <NotJoined />
  if (mine.revoked) return <Revoked eventName={event.name} erasure={erasure} />

  // While the notice stands in for the picker, the header keeps to what the notice does not say, so
  // its button is on the first screen (spec 55, 3.10).
  const noticeStands = gated && notice.state !== null
  const sending = queue.sending || outbox.draining || clip.stage === 'uploading'
  const trimmedCaption = caption.trim()
  // Only a pane that has something to send gives way: the closed evening's thank-you stays.
  const paneAway = writing && !gated && mine.acceptingUploads && !mine.unavailable
  // One send for the pane's button and the folded bar's: the challenge goes with both.
  const sendBatch = () => {
    // The id goes only when the box is checked and the challenge still runs by the
    // server's clock; the server decides all the same and keeps the photographs.
    const answering =
      participate &&
      missions.challenge !== null &&
      isChallengeRunning(missions.challenge, missions.offsetMs, Date.now())
    queue.send(
      trimmedCaption.length === 0 ? null : trimmedCaption,
      answering && missions.challenge !== null ? missions.challenge.id : null,
    )
    // The next batch starts checked again.
    setParticipate(true)
  }
  /** What the pane's send button sends: the queue's photos, the clip in hand, or both, with one caption. */
  const plan = sendPlan(
    {
      photos: queue.sendableCount,
      clip: {
        chosen: clip.file !== null,
        stage: clip.stage,
        retryable: clip.retryable,
        trimmed: clip.trim !== null,
      },
    },
    t,
  )
  const failedCount = queue.items.filter((item) => item.state === 'failed').length
  const sendAll = () => {
    if (plan.sendsPhotos) sendBatch()
    if (plan.sendsClip) sendClip(trimmedCaption.length === 0 ? null : trimmedCaption)
  }
  // Above "Envoyer", where the thumb is: only with a challenge running and a photo chosen. A video
  // does not answer a challenge, but photographs that leave with one still do, so the box stays
  // whenever there are photographs to send. The same node in the pane and the bar.
  const participateBox =
    missions.challenge === null || queue.sendableCount === 0 ? null : (
      <ParticipateBox
        challenge={missions.challenge}
        offsetMs={missions.offsetMs}
        checked={participate}
        onChange={setParticipate}
      />
    )
  /**
   * Whether the guest has anything on the server to list or take back (INV-12).
   *
   * A first visit used to read a card of an empty list and, under it, "Supprimer tout ce que j'ai
   * envoyé" with nothing to delete: a permanent-deletion button before the first photo, and two
   * empty states pushing the picker down. Neither is rendered until there is something in them. A
   * failed read still shows the card, because its retry is the only way back to the list.
   */
  const hasPhotos = mine.photos.length > 0
  /**
   * What the closed evening thanks the guest for: the photos the host let through. Not the ones still
   * waiting (said on their own line) nor the refused or hidden ones (UX pass 07/12, G9).
   */
  const thanked = mine.photos.filter((photo) => photo.status === 'published').length
  const stillPending = mine.photos.filter((photo) => photo.status === 'pending').length
  const showMine = !mine.unavailable && (hasPhotos || mine.error !== null)
  const hasMessages =
    !messages.unavailable && (messages.items.length > 0 || voice.entries.length > 0)
  /** Where a guest who may write is offered the card (spec 01): never behind the notice. */
  const bookOpen = !messages.unavailable && messages.accepting && !mine.unavailable

  /** The words of the chosen prompt, for the line under the send button. */
  const selectedPrompt =
    missions.missions.find((mission) => mission.id === missions.selected)?.prompt ?? null

  return (
    /**
     * The host's event rather than the product (roadmap 2.2).
     *
     * The accent only: a phone has no photo frames to style, and a font pairing is a
     * choice about `--text-display` on a projector, while this screen's largest type is
     * `--text-lg`. The pairings cost nothing because they are built from system faces
     * (DESIGN-SYSTEM.md §12); had they been bundled instead, this is the surface — a
     * phone on venue Wi-Fi — that would have paid for a face too small here to show off.
     *
     * Applied on the element rather than on `:root`, and read out of the session the join
     * already wrote, so the first frame is painted without waiting on a request: a
     * `sessionStorage` read is synchronous.
     *
     * **Then the server's answer, because the join's copy is a snapshot.** A host who changes
     * the colour after a guest joined has not changed what that guest's session holds, and this
     * screen cannot refetch the event. The guest's own-photos read — which the screen makes
     * anyway — carries the current theme, so it takes over the moment it answers: one repaint,
     * only for a guest whose theme actually changed, and never a request added to the first
     * screen. While that read is in the air, or if it fails, the stored theme stands. The same
     * answer is written back to the session (see `useMyPhotos`), so the next visit's first frame
     * is already the new one.
     */
    <div {...themeSurfaceProps(mine.theme ?? event.theme, 'guest')} className={styles['page']}>
      <RootGroundHue theme={mine.theme ?? event.theme} />
      {/* The four festive ambiances: a light layer behind the page, a small burst per photograph sent. */}
      <GuestFx ambiance={(mine.theme ?? event.theme).ambiance} pulse={sentPulse} />
      <header className={styles['header']}>
        {/* The event name, on the screen the guest actually uploads from. 1.0 read the
            event from a query parameter the QR page never set, so every photo went to
            the default event and nothing on the page would have shown it. */}
        {/* The carton's eyebrow over the name (spec 42): drawn only, the heading keeps its name. */}
        <div aria-hidden="true">
          {/* "Ce soir" is false once the host has closed the evening: the eyebrow says what is true. */}
          <Eyebrow>
            {mine.acceptingUploads || mine.unavailable
              ? t.carton.eyebrowTonight
              : t.carton.sealClosed}
          </Eyebrow>
        </div>
        <h1 className={styles['title']}>{event.name}</h1>
        {/* From the notice rather than written once: "after approval" is false on an
            event that publishes on arrival, and the notice below would say so. */}
        {/* Not once the evening takes no more photos: the card below says it is over. */}
        {(mine.acceptingUploads || mine.unavailable) && !noticeStands ? (
          <GuestIntro
            publication={publication}
            reveal={mine.unavailable ? null : mine.reveal}
            offsetMs={mine.offsetMs}
            className={styles['intro']}
          />
        ) : null}
        {/* The host's own words, from the fresh read when there is one: a message changed after the guest joined shows on the next open. */}
        <HostLogo
          url={(mine.brand ?? event.brand)?.logoUrl}
          eventName={event.name}
          variant="compact"
        />
        <HostGreeting message={(mine.brand ?? event.brand)?.welcomeMessage} variant="compact" />
        {/* Future tense ('will appear under the name'): not once the evening takes no more photos. */}
        {(mine.acceptingUploads || mine.unavailable) && !noticeStands ? (
          <p className={styles['signature']}>
            {displayName === null ? t.upload.signedAnonymous : t.upload.signedAs(displayName)}
          </p>
        ) : null}
        {/* The roll and the hour of a disposable-camera evening (spec 23): nothing for any other. */}
        {mine.unavailable || !mine.acceptingUploads ? null : (
          <GuestRoll
            left={roll.left}
            max={roll.max}
            fresh={roll.fresh}
            reveal={mine.reveal}
            offsetMs={mine.offsetMs}
            compact={noticeStands}
          />
        )}
        {/* What the room is looking at, on a page of its own: a list that grows all evening
            would push the controls below off the bottom of the phone. */}
        {/* Not once the server has stopped serving the gallery: the link would lead to a
            page that can only say so. A closed evening keeps it, even for a guest who sent
            nothing and only came to look: its feed has its own empty state. */}
        {mine.unavailable ? null : (
          <div>
            {/* Still a link while photos are on their way (INV-1), and still focusable, so a keyboard or
                screen-reader guest who was on it is not dropped to the top of the page when the send
                starts. It opens a page of its own in this tab, and leaving unmounts this screen, which
                cancels the sends in flight: so pressing it does nothing until they are over (the same
                rule as the button below), and `aria-disabled` says so to the technologies that read
                it. The reason is said in the status line under it, not by swapping the link for text. */}
            <Link
              className={cx(styles['feedLink'], sending && styles['feedLinkWaiting'])}
              to={`/e/${slug}/photos`}
              aria-disabled={sending ? 'true' : undefined}
              onClick={(event) => {
                if (sending) event.preventDefault()
              }}
            >
              {t.feed.link}
            </Link>
            {/* Rendered even when empty: a live region has to exist before its content changes, or the
                first announcement is swallowed. The count moves as each photo arrives. */}
            <span role="status" className={styles['leaveStatus']}>
              {!sending
                ? null
                : queue.sending && queue.items.length > 0
                  ? t.upload.leaveWaitCount(queue.batch.arrived, queue.items.length)
                  : t.upload.leaveWait}
            </span>
          </div>
        )}
      </header>

      {showMine ? (
        <MyPhotos
          photos={mine.photos}
          loading={mine.loading}
          error={mine.error}
          onRetry={mine.refresh}
          onDelete={mine.remove}
          arrival={mine.arrival}
          developed={mine.developed}
          film={mine.reveal?.film === true}
          headingRef={mineHeading}
          highlighted={highlighted}
          onHighlightEnd={endHighlight}
        />
      ) : null}
      {hasMessages ? (
        <MyMessages
          items={messages.items}
          onWall={messages.onWall}
          error={messages.error}
          onDelete={messages.remove}
          local={voice.entries}
          onRetryVoice={retryVoice}
          onSaveLocal={saveRecordingToPhone}
          onDiscardLocal={(entryId) => void voice.discard(entryId)}
        />
      ) : null}
      {(showMine && hasPhotos) || hasMessages ? (
        <EraseEverything state={erasure} guestbook={event.allowGuestbook === true} />
      ) : null}

      {/* Below the proof that it worked, above the controls: a reward for having sent
          something, never a gate in front of sending it.

          The wrapper outlives the card and takes focus when the card is dismissed.
          Without it the dismiss button unmounts under the guest's own finger and focus
          falls to <body>, which drops a keyboard or screen-reader guest back to the top
          of the page in the middle of sending photos. The page owns this rather than the
          card, because the page is what knows where the reading position should land. */}
      <div ref={installSlot} tabIndex={-1} className={styles['installSlot']}>
        <InstallCard
          offer={install.offer}
          onInstall={() => void install.install()}
          onDismiss={dismissInstall}
        />
      </div>
      {/* The guestbook card sits above the composer, in the page flow, never inside the pinned pane:
          the pane's height is a one-thumb budget (e2e guest-upload-pane), and a written word is not
          what a guest opens the page for. Locked behind the notice like the picker, and only while the
          server says the page is served. */}
      {bookShown ? (
        <div
          ref={bookSlot}
          className={styles['bookSlot']}
          style={
            bookClearance > 0
              ? ({ '--book-clearance': `${bookClearance}px` } as CSSProperties)
              : undefined
          }
        >
          <GuestbookCard
            eventName={event.name}
            onWritingChange={setWriting}
            onTakeChange={setTakeInHand}
            closeRequest={closeRequest}
            writer={writer}
            maxLength={event.guestbookMaxLength}
            publication={publication ?? 'afterReview'}
            voice={{
              offered: messages.voiceAvailable,
              maxSeconds: messages.voiceMaxSeconds,
              outbox: voice,
              openRequest: voiceRetry,
            }}
          />
        </div>
      ) : null}

      {/* Everything to press, kept together at the bottom of the screen: a control in
          the top half of a phone needs a second hand, and the guest is holding a
          drink with the other one. */}
      <div
        ref={composer}
        data-testid="upload-composer"
        className={styles['composer']}
        data-gated={gated ? '' : undefined}
        data-oversized={oversized ? '' : undefined}
        data-folded={isFolded ? '' : undefined}
        data-writing={paneAway ? '' : undefined}
      >
        {paneAway ? (
          <WritingBar
            photos={plan.sendsPhotos ? queue.sendableCount : 0}
            video={plan.sendsClip}
            status={
              queue.sending && queue.items.length > 0
                ? t.upload.queueSummary(queue.batch.arrived, queue.items.length)
                : clip.stage === 'uploading'
                  ? t.upload.leaveWait
                  : queue.batch.settledOk
                    ? t.upload.queueDone(queue.batch.arrived, queue.batch.alreadyThere)
                    : ''
            }
            failures={[
              ...(failedCount > 0 ? [t.upload.queueFailed(failedCount)] : []),
              ...(clip.stage === 'failed' && clip.message !== null ? [clip.message] : []),
            ]}
            notice={
              <OfflineNotice
                quiet
                waiting={outbox.waiting}
                voiceWaiting={voice.waiting}
                draining={outbox.draining}
                onSendNow={outbox.drain}
                canCloseSafely={canCloseSafely}
              />
            }
            holding={takeInHand}
            controls={paneContent}
            onReturn={() => {
              returning.current = true
              setCloseRequest((count) => count + 1)
            }}
          />
        ) : isFolded ? (
          <FoldedBar
            ref={openButton}
            items={queue.items}
            sendableCount={queue.sendableCount}
            sending={queue.sending}
            status={
              queue.batch.settledOk
                ? t.upload.queueDone(queue.batch.arrived, queue.batch.alreadyThere)
                : queue.sending
                  ? t.upload.queueSummary(queue.batch.arrived, queue.items.length)
                  : ''
            }
            controls={paneContent}
            notice={
              <OfflineNotice
                compact
                waiting={outbox.waiting}
                voiceWaiting={voice.waiting}
                draining={outbox.draining}
                onSendNow={outbox.drain}
                canCloseSafely={canCloseSafely}
              />
            }
            onOpen={openPane}
            onSend={sendBatch}
          />
        ) : null}
        <div id={paneContent} className={styles['paneContent']} hidden={isFolded || paneAway}>
          {/* Above the queue: it is the answer to "did my photos go?", and a guest who
            reads it stops pressing "Envoyer" again. */}
          {/* Not once the evening is over: "will be sent" would be a promise the box refuses. */}
          {mine.acceptingUploads && !mine.unavailable ? (
            <OfflineNotice
              waiting={outbox.waiting}
              voiceWaiting={voice.waiting}
              draining={outbox.draining}
              onSendNow={outbox.drain}
              canCloseSafely={canCloseSafely}
            />
          ) : null}
          {/* A closed evening has no "no photo selected": only what was already sent stays listed. */}
          {/* Nor above the privacy notice while the queue is empty: "no photo selected" over "Bon à savoir"
              says nothing the notice's own button does not. */}
          {(mine.acceptingUploads || mine.unavailable || queue.items.length > 0) &&
          !(gated && notice.state !== null && queue.items.length === 0) ? (
            <UploadQueue
              items={queue.items}
              batch={queue.batch}
              onRetry={queue.retry}
              onRemove={queue.remove}
              onDismiss={queue.clearSettled}
              closed={!mine.acceptingUploads && !mine.unavailable}
              // Not once the server has stopped serving the gallery: there is no list to go to.
              onViewMine={showMine ? viewMine : undefined}
              foldControl={
                canFold ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-expanded={true}
                    aria-controls={paneContent}
                    onClick={foldPane}
                  >
                    <span className="visually-hidden">{t.upload.foldPane}</span>
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </Button>
                ) : undefined
              }
            />
          ) : null}
          {/*
          The notice, in the place the picker will be, until this device has read the one
          in force. Everything below it picks or sends a new photo, so all of it waits;
          the queue above does not, because what it holds was already chosen.
        */}
          {mine.unavailable ? (
            // A suspended account, or an event the server no longer knows: it answers `404` before it
            // would even say the evening is over, and every send would fail. No form, no queue of
            // false hope.
            <>
              <Notice tone="warning" variant="boxed" role="status">
                {t.upload.galleryUnavailable}
              </Notice>
              {/* The same `404` is what the server says to a phone whose cookie names another
                event (this one was joined before a later one), and it cannot tell the two
                apart on purpose: so the way back to the code is offered here as well. */}
              <Link className={styles['rejoin']} to="/join" state={{ from: `/e/${slug}/upload` }}>
                {t.upload.galleryUnavailableAction}
              </Link>
            </>
          ) : !mine.acceptingUploads ? (
            // The host closed the evening (or archived it, or its account is suspended): there is
            // nothing left to send, so none of the controls is offered. A quiet thank-you and not a
            // warning (INV-4): nothing went wrong, the evening ended, and the guest's next question is
            // where the photos will be. The count is the list already on screen, so no request is added.
            // What the guest sent stays listed above.
            <>
              <section className={styles['ended']} role="status" data-testid="evening-ended">
                {/* A heart seal over the title, the rule under it (spec 42): drawn only. */}
                <span className={styles['endedSeal']} aria-hidden="true">
                  <Seal icon="heart" name={t.upload.endedTitle} />
                </span>
                <h2 className={styles['endedTitle']}>{t.upload.endedTitle}</h2>
                <Ornament className={styles['endedOrnament']} />
                <p className={styles['endedBody']}>
                  {thanked > 0 ? t.upload.endedThanks(thanked) : t.upload.endedThanksNone}
                </p>
                {stillPending > 0 ? (
                  <p className={styles['endedBody']}>{t.upload.endedPending(stillPending)}</p>
                ) : null}
                <p className={styles['endedBody']}>{t.upload.endedAlbum}</p>
              </section>
              {/* The written word of a closed evening (spec 01, Q4) is the card above the composer; only the
                notice, which locks it, shows here. */}
              {bookOpen && gated && notice.state !== null ? (
                <PrivacyNoticeCard
                  ref={noticeCard}
                  reveal={mine.unavailable ? null : mine.reveal}
                  offsetMs={mine.offsetMs}
                  state={notice.state}
                  onAcknowledge={() => {
                    setNoticeOpen(false)
                    notice.acknowledge()
                  }}
                />
              ) : null}
            </>
          ) : notice.state !== null && gated ? (
            <PrivacyNoticeCard
              ref={noticeCard}
              reveal={mine.unavailable ? null : mine.reveal}
              offsetMs={mine.offsetMs}
              state={notice.state}
              onAcknowledge={() => {
                // The dialog may have been open when a changed notice took the picker's
                // place, and it was only unmounted, not closed: without this it would pop
                // back up over the picker the moment the card went, and take the focus
                // meant for "Ajouter des photos" with it.
                setNoticeOpen(false)
                notice.acknowledge()
              }}
            />
          ) : (
            <>
              {/*
              Above the picker, because the order is the point: the checklist is what tells a
              guest there is something to photograph, and a list of prompts *after* the button
              that opens the camera arrives one decision too late. Inside the composer, because
              everything a thumb presses lives in the bottom half of the screen.

              Nothing at all for the majority of events, which set no prompts.
            */}
              {/* The host's timed challenge (spec 10): one band and one button, nothing for a guest
                who does not want to play; absent when none runs. */}
              {missions.challenge === null ? null : (
                <ChallengeBand
                  key={missions.challenge.id}
                  challenge={missions.challenge}
                  offsetMs={missions.offsetMs}
                />
              )}
              <MissionChecklist
                missions={missions.missions}
                selected={missions.selected}
                onToggle={missions.toggle}
              />
              {/* The chosen video, before the pickers that chose it: its trimmer and its stages are
                what the guest acts on next. Outside the roll's branch, so a video on its way stays on
                screen when the last pose of a disposable camera is used. Nothing while none is chosen. */}
              {event.allowClips ? (
                <ClipComposer
                  clip={clip}
                  limits={{ maxBytes: event.maxClipBytes, maxSeconds: event.maxClipSeconds }}
                />
              ) : null}
              {roll.empty ? (
                /* The roll is used up (spec 23): the picker leaves, what was sent stays listed above. */
                <div ref={rollEnd} tabIndex={-1}>
                  <Notice tone="neutral" variant="boxed" role="status">
                    <strong>{t.reveal.rollEmpty}</strong>
                  </Notice>
                </div>
              ) : (
                <>
                  <PhotoPicker
                    onPick={pick}
                    libraryRef={libraryInput}
                    cameraFirst={mine.reveal?.enabled === true}
                    acceptsClips={event.allowClips}
                  />
                  {/* What a guest should know before filming: the length, and that the wall plays it
                      without sound. The rest of the rule comes with the video, which says it again,
                      so the line leaves while one is chosen. */}
                  {event.allowClips && clip.file === null ? (
                    <p className={styles['clipLimit']}>
                      {t.upload.clipLimitLine(event.maxClipSeconds)}
                    </p>
                  ) : null}
                  {pickRefused.map((name) => (
                    <Notice key={`refused-${name}`} tone="warning" variant="inline" role="status">
                      {t.upload.pickRefused(name, event.allowClips)}
                    </Notice>
                  ))}
                  {pickHeavy.map((name) => (
                    <Notice key={`heavy-${name}`} tone="neutral" variant="inline" role="status">
                      {t.upload.pickHeavy(name)}
                    </Notice>
                  ))}
                  {pickNote === null ? null : (
                    <Notice tone="warning" variant="inline" role="status">
                      {pickNote === 'oneClipOnly'
                        ? t.upload.pickOneClipOnly
                        : t.upload.pickClipStillSending}
                    </Notice>
                  )}
                </>
              )}
              {/* The pick was cut to the poses left: said, while that batch still waits to be sent. */}
              {roll.keptNote === null || queue.sendableCount === 0 ? null : (
                <Notice tone="warning" variant="inline" role="status">
                  {t.reveal.rollKept(roll.keptNote)}
                </Notice>
              )}
              {participateBox}
              {/* The caption beside the send button, as in a messaging app: the empty field asks
                its question, the seal sends the photos and the video with whatever was written.
                Without captions (the host's setting) the full-width seal button stays. */}
              {event.allowCaptions ? (
                <CaptionSendRow
                  ref={sendButton}
                  caption={caption}
                  onCaptionChange={setCaption}
                  placeholder={
                    // A caption goes with what the next press sends: once the video has left, it
                    // goes with the next photographs.
                    plan.sendsClip && !plan.sendsPhotos
                      ? t.upload.captionPlaceholderClip
                      : t.upload.captionPlaceholder
                  }
                  label={plan.label}
                  count={plan.count}
                  disabled={plan.count === 0}
                  loading={queue.sending}
                  progress={queue.sendProgress ?? undefined}
                  onSend={sendAll}
                />
              ) : (
                <Button
                  ref={sendButton}
                  variant="seal"
                  size="lg"
                  block
                  icon={<Icon name="send" />}
                  loading={queue.sending}
                  progress={queue.sendProgress ?? undefined}
                  disabled={plan.count === 0}
                  onClick={sendAll}
                >
                  {plan.label}
                </Button>
              )}
              {/*
              Said once, under the button, rather than on every row of the checklist: the
              guest has just chosen a prompt and is about to send, and this is the moment a
              confirmation is worth its line. `aria-live` because the selection is made by a
              tap somewhere above it.
            */}
              {selectedPrompt === null ? null : (
                <p className={styles['missionNotice']} aria-live="polite">
                  {t.upload.missionFor(selectedPrompt)}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Rarely needed, so below everything (spec 54, 5.11): after the pane in the flow, which lets
          go of the bottom edge there, so both are always a scroll away. */}
      <div className={styles['foot']}>
        {/* The way out of an event that is not the guest's (navigation pass, A1/A10). */}
        <LeaveEventButton
          className={styles['noticeLink']}
          // Not while photos are on their way: leaving unmounts this screen, which cancels every
          // send in flight (the reason `NewTabLink` exists), and a thumb brushes a quiet link.
          disabled={sending}
          onConfirm={() => {
            leaveGuestEvent(slug)
            navigate('/join')
          }}
        />
        {/* The way back to the notice once it has been read. Not rendered while the card
              is on screen, where it would open the same text a second time. */}
        {notice.state === null || gated ? null : (
          <>
            <Button
              variant="ghost"
              size="sm"
              className={styles['noticeLink']}
              onClick={() => setNoticeOpen(true)}
            >
              {t.upload.noticeLink}
            </Button>
            <PrivacyNoticeDialog
              notice={notice.state.notice}
              open={noticeOpen}
              onClose={() => setNoticeOpen(false)}
              // The way to take everything back for a guest whose list is not on the page yet
              // (INV-12): the notice promises it, so it is offered where the notice is read.
              extra={
                mine.unavailable || hasPhotos || hasMessages ? undefined : (
                  <EraseEverything state={erasure} guestbook={event.allowGuestbook === true} />
                )
              }
            />
          </>
        )}
      </div>
    </div>
  )
}
