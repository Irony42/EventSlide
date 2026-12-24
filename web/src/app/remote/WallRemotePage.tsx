import { useEffect, useRef, useState } from 'react'
import type { ModerationPhotoDto } from '../../lib/api/dto'
import { Link } from 'react-router-dom'
import { Button } from '../../design-system/components/Button'
import { ConfirmDialog } from '../../design-system/components/ConfirmDialog'
import { LoadFailure, Pending } from '../../design-system/components/Async'
import { Notice } from '../../design-system/components/Notice'
import { useToast } from '../../design-system/components/useToast'
import { RemovalNotices } from '../../features/admin/components/RemoveFromScreenBlock'
import { useRemoveFromScreen } from '../../features/admin/hooks/useRemoveFromScreen'
import { sectionHref } from '../../features/admin/eventLayout/eventSections'
import { useEventPage } from '../../features/admin/eventLayout/useEventPage'
import { revealBandOf } from '../../features/admin/revealBand'
import { canManageEvent } from '../../lib/eventLifecycle'
import { formatTime } from '../../lib/format'
import { messageForError } from '../../lib/i18n/translations'
import { useLocale } from '../../lib/i18n/useTranslations'
import { removerFacts } from '../../lib/removerFacts'
import { PhotoSheet } from './PhotoSheet'
import {
  FEATURED_READ_COUNT,
  announcementsViewOf,
  bannerLinesOf,
  gridPhotosOf,
  momentBlockOf,
  qrBlockOf,
  type BannerLine,
} from './remoteView'
import { useWallRemoteConsole } from './useWallRemoteConsole'
import styles from './WallRemotePage.module.css'

/**
 * "Télécommande de l’écran" (spec 40; surface: the host and the moderator, standing in the room with
 * a phone in one hand). One column, big buttons, one state banner that follows the server: every
 * command goes to **all** the screens, and two people on this page see the same thing.
 *
 * It decides nothing: the server judges every command and every deadline, `remoteView.ts` derives
 * what each block says at the server's instant, and this file draws it. Outside a live event it
 * says so and draws no button, because every command would be refused.
 */
export function WallRemotePage() {
  const { event } = useEventPage()
  const { text: t } = useLocale()
  const copy = t.wallRemote

  return (
    <div className={styles['page']}>
      <h1 className={styles['title']}>{copy.title}</h1>
      {event.status === 'live' ? (
        <WallRemoteConsole slug={event.slug} />
      ) : (
        <Notice tone="neutral" role="status" variant="boxed">
          {copy.notLive}
        </Notice>
      )}
    </div>
  )
}

function WallRemoteConsole({ slug }: { readonly slug: string }) {
  const { event, refresh } = useEventPage()
  const { text: t, locale } = useLocale()
  const copy = t.wallRemote
  const toast = useToast()
  const remote = useWallRemoteConsole(slug, refresh)
  // Ids, looked up in every read: a sheet never acts on a photograph somebody else has taken off.
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  // Before the reveal of a disposable camera nothing is on the screen: the photos are being kept.
  const beforeReveal =
    removerFacts({
      status: event.status,
      moderation: event.settings.moderation,
      revealHeld: revealBandOf(event, remote.nowMs)?.kind === 'waiting',
    }).kind === 'beforeReveal'
  // The grid and its removals, with their rules (spec 39): hidden at once, undoable for ten
  // seconds, put back when the server refuses.
  const removal = useRemoveFromScreen(slug, true, beforeReveal, FEATURED_READ_COUNT)
  const photoOfId = (id: string | null): ModerationPhotoDto | null =>
    removal.photos?.find((photo) => photo.id === id) ?? null
  const sheetPhoto = photoOfId(sheetId)
  const rejecting = photoOfId(rejectingId)
  const openId = sheetId ?? rejectingId
  const gone = openId !== null && removal.photos !== null && photoOfId(openId) === null

  const headingRef = useRef<HTMLHeadingElement>(null)
  const gridRef = useRef<HTMLUListElement>(null)
  // The removed photo's button is gone with it: the focus goes to its neighbour, or the heading.
  const focusAfter = useRef<{ readonly id: string | null } | null>(null)

  // The open photograph was taken off elsewhere: its sheet and its confirmation close, and say why.
  // Adjusted during the render, so no button is ever drawn over a photograph that has gone.
  const [goneNotice, setGoneNotice] = useState<{ readonly message: string } | null>(null)
  if (gone) {
    setSheetId(null)
    setRejectingId(null)
    setGoneNotice({ message: beforeReveal ? copy.photoGoneBeforeReveal : copy.photoGone })
  }
  useEffect(() => {
    if (goneNotice === null) return
    focusAfter.current = { id: null }
    toast.show(goneNotice.message)
  }, [goneNotice, toast])

  useEffect(() => {
    // After the sheet's own effect has closed it: an element behind an open modal is inert.
    const pending = focusAfter.current
    if (pending === null || sheetId !== null || rejectingId !== null) return
    focusAfter.current = null
    const next =
      pending.id === null
        ? null
        : gridRef.current?.querySelector<HTMLElement>(`[data-photo="${pending.id}"]`)
    ;(next ?? headingRef.current)?.focus()
  }, [sheetId, rejectingId, goneNotice])

  if (remote.loadError !== null) {
    return <LoadFailure message={remote.loadError} onRetry={remote.retry} title={copy.loadFailed} />
  }
  if (remote.remote === null) return <Pending label={t.app.loading} />

  const { nowMs } = remote
  const state = remote.remote
  const photos = gridPhotosOf(removal.photos ?? [])
  const authorOf = (photoId: string): string | null => {
    const photo = removal.photos?.find((candidate) => candidate.id === photoId)
    return photo === undefined ? null : (photo.authorName ?? t.moderation.anonymousInName)
  }
  const paused = state.paused
  const clock = (ms: number): string => formatTime(ms, locale) ?? ''
  const left = (untilMs: number): string =>
    copy.left(Math.max(0, Math.ceil((untilMs - nowMs) / 1000)))

  /** What the live region says: the same line without the seconds, so it is not read again every tick. */
  const stableWording = (line: BannerLine): string => {
    if (line.kind !== 'featured') return wording(line)
    const author = authorOf(line.photoId)
    return author === null ? copy.status.featuredNowUnknown : copy.status.featuredNow(author)
  }

  const wording = (line: BannerLine): string => {
    switch (line.kind) {
      case 'running':
        return copy.status.running
      case 'paused':
        return line.sinceMs === null
          ? copy.status.paused
          : copy.status.pausedSince(clock(line.sinceMs))
      case 'qrHidden':
        return Number.isNaN(line.untilMs)
          ? copy.status.qrHiddenUnknown
          : copy.status.qrHidden(clock(line.untilMs))
      case 'featured': {
        const author = authorOf(line.photoId)
        return author === null
          ? copy.status.featuredUnknown(left(line.untilMs))
          : copy.status.featured(author, left(line.untilMs))
      }
    }
  }

  const qr = qrBlockOf({
    qrSettingVisible: event.settings.wall.qrVisible,
    remote: state,
    challenge: remote.challenge,
    nowMs,
  })
  const lines = bannerLinesOf(state, nowMs, qr.kind === 'challenge')
  const featured = lines.find((line) => line.kind === 'featured')
  const moment = momentBlockOf(state, nowMs)
  const announcements = announcementsViewOf(remote.announcements.data?.announcements ?? [], nowMs)
  const isOwner = canManageEvent(event.role)
  const sheetAuthor =
    sheetPhoto === null ? '' : (sheetPhoto.authorName ?? t.moderation.anonymousInName)
  const gridTitle = beforeReveal
    ? t.removeFromScreen.titleBeforeReveal
    : t.mobileModeration.onScreenTitle
  /** The second of the upload, so that a burst from one guest gives buttons that can be told apart. */
  const sentAt = (photo: ModerationPhotoDto): string => {
    const date = new Date(photo.createdAt)
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleTimeString(locale, { timeStyle: 'medium' })
  }
  const closeSheet = () => {
    remote.clearError()
    setSheetId(null)
  }
  const removeFromSheet = () => {
    if (sheetPhoto === null) return
    const at = photos.findIndex((photo) => photo.id === sheetPhoto.id)
    focusAfter.current = { id: (photos[at + 1] ?? photos[at - 1])?.id ?? null }
    removal.remove(sheetPhoto)
    closeSheet()
  }

  return (
    <>
      <div className={styles['banner']}>
        <div className={styles['lines']} data-testid="remote-banner">
          <div role="status" aria-live="polite" className="visually-hidden">
            {lines.map((line) => (
              <p key={line.kind}>{stableWording(line)}</p>
            ))}
          </div>
          {lines.map((line) => (
            <p key={line.kind} className={styles['line']} aria-hidden="true">
              {wording(line)}
            </p>
          ))}
          <p className={styles['screens']} data-testid="remote-screens">
            {copy.status.screens(state.screens)}
          </p>
        </div>
        {featured === undefined ? null : (
          <Button
            variant="secondary"
            className={styles['big']}
            disabled={remote.busy}
            onClick={remote.clearFeatured}
          >
            {copy.clearFeatured}
          </Button>
        )}
      </div>

      {remote.commandError === null ? null : (
        <Notice tone="danger" role="alert" variant="boxed">
          {remote.commandError}
        </Notice>
      )}

      <section className={styles['block']}>
        <Button
          variant={paused ? 'primary' : 'secondary'}
          className={styles['big']}
          aria-pressed={paused}
          disabled={remote.busy}
          onClick={paused ? remote.resume : remote.pause}
        >
          {paused ? copy.resume : copy.pause}
        </Button>
        <p className={styles['hint']}>{paused ? copy.resumeHint : copy.pauseHint}</p>
      </section>

      <section className={styles['block']} aria-labelledby="remote-photos">
        <h2 id="remote-photos" ref={headingRef} tabIndex={-1} className={styles['heading']}>
          {gridTitle}
        </h2>
        {removal.photos === null ? (
          removal.error === null ? (
            <Pending label={t.app.loading} />
          ) : (
            <LoadFailure message={messageForError(removal.error, t)} onRetry={removal.retry} />
          )
        ) : photos.length === 0 ? (
          <p className={styles['hint']}>
            {beforeReveal ? t.removeFromScreen.emptyBeforeReveal : t.removeFromScreen.empty}
          </p>
        ) : (
          <>
            <p className={styles['hint']}>
              {beforeReveal ? copy.gridHintBeforeReveal : copy.gridHint}
            </p>
            <ul ref={gridRef} className={styles['grid']}>
              {photos.map((photo) => {
                const author = photo.authorName ?? t.moderation.anonymousInName
                return (
                  <li key={photo.id}>
                    <button
                      type="button"
                      className={styles['thumb']}
                      data-photo={photo.id}
                      aria-label={copy.openPhoto(author, sentAt(photo))}
                      onClick={() => {
                        remote.clearError()
                        setSheetId(photo.id)
                      }}
                    >
                      <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>

      {moment === null ? null : (
        <section
          className={styles['block']}
          aria-labelledby="remote-moment"
          data-remote-moment={moment.kind}
        >
          <h2 id="remote-moment" className={styles['heading']}>
            {copy.moment.title}
          </h2>
          <Button
            variant="secondary"
            className={styles['big']}
            disabled={remote.busy || moment.playingUntilMs !== null}
            aria-describedby="remote-moment-hint"
            onClick={remote.launchMoment}
          >
            {copy.moment.launch(t.wall.moments.names[moment.kind])}
          </Button>
          <p id="remote-moment-hint" className={styles['hint']}>
            {moment.playingUntilMs === null
              ? copy.moment.hint(moment.lengthSeconds)
              : copy.moment.playing(left(moment.playingUntilMs))}
          </p>
        </section>
      )}

      <section className={styles['block']} aria-labelledby="remote-qr">
        <h2 id="remote-qr" className={styles['heading']}>
          {copy.qrTitle}
        </h2>
        {qr.kind === 'settingOff' ? (
          <>
            <p className={styles['hint']}>{copy.qrSettingOff}</p>
            {isOwner ? (
              <Link className={styles['link']} to={sectionHref(event.slug, 'settings')}>
                {copy.qrSettingLink}
              </Link>
            ) : null}
          </>
        ) : qr.kind === 'challenge' ? (
          <p className={styles['hint']}>{copy.qrChallenge}</p>
        ) : (
          <>
            <Button
              variant="secondary"
              className={styles['big']}
              disabled={remote.busy}
              onClick={qr.kind === 'hidden' ? remote.showQr : remote.hideQr}
            >
              {qr.kind === 'hidden' ? copy.showQr : copy.hideQr}
            </Button>
            <p className={styles['hint']}>{copy.qrHint}</p>
          </>
        )}
      </section>

      <section className={styles['block']} aria-labelledby="remote-announcements">
        <h2 id="remote-announcements" className={styles['heading']}>
          {copy.announcementsTitle}
        </h2>
        {announcements.running.length === 0 ? (
          <p className={styles['hint']}>{copy.announcementsNone}</p>
        ) : (
          <ul className={styles['rows']}>
            {announcements.running.map(({ item, phase, remainingMs }) => (
              <li key={item.id} className={styles['row']}>
                <p className={styles['rowText']}>{item.text}</p>
                <p className={styles['hint']}>
                  {phase === 'counting'
                    ? copy.announcementCounting(copy.left(Math.ceil(remainingMs / 1000)))
                    : copy.announcementShowing(copy.left(Math.ceil(remainingMs / 1000)))}
                </p>
                <Button
                  variant="danger"
                  className={styles['big']}
                  disabled={remote.busy}
                  onClick={() => remote.endAnnouncement(item.id)}
                >
                  {copy.cutAnnouncement}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {announcements.next.length === 0 ? null : (
          <>
            <h3 className={styles['subheading']}>{copy.nextTitle}</h3>
            <ul className={styles['rows']}>
              {announcements.next.map(({ item, blocked }) => (
                <li key={item.id} className={styles['row']}>
                  <p className={styles['rowText']}>{item.text}</p>
                  <Button
                    variant="secondary"
                    className={styles['big']}
                    disabled={remote.busy || blocked}
                    aria-describedby={blocked ? `blocked-${item.id}` : undefined}
                    onClick={() => remote.launchAnnouncement(item.id)}
                  >
                    {copy.launchNow}
                  </Button>
                  {blocked ? (
                    <p id={`blocked-${item.id}`} className={styles['hint']}>
                      {copy.launchBlocked}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
        <Link className={styles['link']} to={sectionHref(event.slug, 'announcements')}>
          {copy.writeAnnouncement}
        </Link>
      </section>

      <PhotoSheet
        photo={sheetPhoto}
        authorName={sheetAuthor}
        canFeature={!beforeReveal}
        isFeatured={
          sheetPhoto !== null && featured?.kind === 'featured' && featured.photoId === sheetPhoto.id
        }
        highlighted={sheetPhoto?.highlighted === true}
        busy={remote.busy}
        error={remote.commandError}
        onClose={closeSheet}
        onRemove={removeFromSheet}
        onReject={() => {
          setRejectingId(sheetId)
          closeSheet()
        }}
        onToggleHighlight={() => {
          if (sheetPhoto !== null) removal.toggleHighlight(sheetPhoto)
        }}
        onFeature={(seconds) => {
          if (sheetPhoto === null) return
          void remote.feature(sheetPhoto.id, seconds).then((done) => {
            if (done) setSheetId(null)
          })
        }}
        onClear={() => {
          void remote.clearFeatured().then((done) => {
            if (done) setSheetId(null)
          })
        }}
      />

      <ConfirmDialog
        open={rejecting !== null}
        title={t.removeFromScreen.rejectTitle}
        description={t.removeFromScreen.rejectBody}
        confirmLabel={t.removeFromScreen.rejectConfirm}
        onConfirm={() => {
          if (rejecting !== null) {
            focusAfter.current = { id: null }
            removal.reject(rejecting)
          }
          setRejectingId(null)
        }}
        onCancel={() => setRejectingId(null)}
      />

      <RemovalNotices removal={removal} />
    </>
  )
}
