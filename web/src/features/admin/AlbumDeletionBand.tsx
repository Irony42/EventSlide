import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../design-system/components/Button'
import { Card } from '../../design-system/components/Card'
import { useToast } from '../../design-system/components/useToast'
import { formatBytes, formatDateTime, formatDay } from '../../lib/format'
import { useLocale, useTranslations } from '../../lib/i18n/useTranslations'
import type { PurgeVoicesDto } from '../../lib/api/dto'
import type { LoaderState } from '../../lib/useLoader'
import { useApi } from '../../lib/useApi'
import {
  archiveView,
  type AlbumExportRead,
  type ArchiveView,
  type DeletionMoment,
} from './albumDeletion'
import { useArchiveDownload } from './hooks/useArchiveDownload'
import { useRequestAlbumExport } from './hooks/useAlbumExport'
import { cx } from '../../design-system/classNames'
import styles from './AlbumDeletionBand.module.css'

export interface AlbumDeletionBandProps {
  readonly slug: string
  /** When the album will be deleted, an ISO-8601 instant: the page counts it against the server's clock. */
  readonly at: string | null
  /** `null` while there is no date to speak of (an album kept, or a date further than a month away). */
  readonly moment: DeletionMoment | null
  /** The archive's read, held by the page: the early-deletion button reads the same one. */
  readonly archive: LoaderState<AlbumExportRead>
  /** The streamed ZIP's address, unchanged. */
  readonly albumUrl: string
  /**
   * The voice messages the purge would take unheard or undecided, which the server counts in the
   * last week before the date (spec 25): 0 and 0 before it.
   */
  readonly voices?: PurgeVoicesDto
  /** The page that makes the gallery link; absent for a viewer who may not share. */
  readonly shareHref?: string | undefined
  readonly subtitle?: string
  /** Counts the times the page asked for the fold to be shown: "Supprimer maintenant" without an archive. */
  readonly revealRequest?: number
  /** What the album's page adds under the fold: the room the album takes. */
  readonly children?: ReactNode
}

/**
 * The album's card once there is an album to hand over (specs 22 and 55): download it, share it, and
 * when it will be deleted. It heads the home page of a finished event, and the album's page.
 *
 * **Two ways first, then the date.** The date is said from 30 days before (spec 22: the host is told
 * whether or not an e-mail reached them), with the urgency in words, never in a colour alone. The
 * verified archive, its fingerprint and its preparation are under "Vérification avancée", which opens
 * by itself once the host has asked for an archive (being made, ready, failed or withdrawn), when it
 * cannot be read, and when the page asks ({@link AlbumDeletionBandProps.revealRequest}).
 *
 * It states no rule: the server decides what may be asked (`409 export.noRoom`, the daily ceiling)
 * and its refusal is shown as the sentence for its code. It says **sent**, never "received": the
 * server sees the last byte leave, not the host's disk. And it never says why a date has passed or
 * that the operator may hold a purge: a hold is invisible to the host, who may be the person concerned.
 *
 * **In the last week** it also says how many voice messages would go unheard (kept secret) and how
 * many are still waiting for a decision (only a published one is in the album): a host who has not
 * decided the lot would otherwise lose them in silence. That warning stays outside the fold.
 */
export function AlbumDeletionBand({
  slug,
  at,
  moment,
  archive,
  albumUrl,
  voices,
  shareHref,
  subtitle,
  revealRequest = 0,
  children,
}: AlbumDeletionBandProps) {
  const text = useTranslations()
  const t = text.exportPurge
  const { locale } = useLocale()
  const api = useApi()
  const toast = useToast()
  const request = useRequestAlbumExport()
  const onDownload = useArchiveDownload()
  const statusId = useId()

  const view = archiveView(archive.data)
  const voiceLines = [
    voices !== undefined && voices.secret > 0 ? t.voiceSecret(voices.secret) : null,
    voices !== undefined && voices.pending > 0 ? t.voicePending(voices.pending) : null,
  ].filter((line): line is string => line !== null)
  const day = at === null ? '' : (formatDay(at, locale) ?? at)

  const prepare = () => {
    void request.run('request', slug).then((result) => {
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      archive.replace(result.value)
    })
  }

  const headline =
    moment === null
      ? null
      : moment.kind === 'passed'
        ? t.passed
        : moment.kind === 'today'
          ? t.deletesToday(day)
          : t.deletesOn(day, moment.days)

  const sentences = (current: ArchiveView): readonly string[] => {
    switch (current.kind) {
      case 'loading':
      case 'none':
        return []
      case 'working':
        return [t.working]
      case 'retired':
        return [t.retired]
      case 'changed':
        return [t.changed]
      case 'failed':
        return [
          current.cause === 'noRoom'
            ? t.noRoom
            : current.cause === 'tooLarge'
              ? t.tooLarge
              : t.failed,
        ]
      case 'ready': {
        const { archive: sealed } = current
        const sealedOn = formatDateTime(sealed.sealedAt ?? sealed.requestedAt, locale) ?? ''
        const until =
          sealed.expiresAt === null ? null : (formatDateTime(sealed.expiresAt, locale) ?? null)
        const lines = [
          t.ready(sealed.entries ?? 0, formatBytes(sealed.bytes ?? 0, locale), sealedOn, until),
        ]
        if (current.missing > 0) lines.push(t.incomplete(current.missing))
        if (current.sentAt !== null) {
          lines.push(t.sent(formatDateTime(current.sentAt, locale) ?? current.sentAt))
        }
        return lines
      }
    }
  }

  // The archive could not be read (a refusal, the server down) and there is no archive to show: say so
  // and offer to ask again, rather than a band that is silent and offers nothing. `none` counts, as the
  // loader starts from it while the band is not on the page yet: it is not an answer of the server's.
  const unread = (archive.data === null || archive.data === 'none') && archive.error !== null
  const lines = unread ? [archive.error ?? ''] : sentences(view)
  const hasArchive = view.kind === 'ready'

  // The fold opens when there is something in it the host asked for or must see, and stays the
  // host's to close. Adjusted during render (not in an effect) so it opens with what it shows.
  const attention = unread || (view.kind !== 'none' && view.kind !== 'loading')
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(false)
  if (attention !== seen) {
    setSeen(attention)
    if (attention) setOpen(true)
  }
  const [answered, setAnswered] = useState(revealRequest)
  if (revealRequest !== answered) {
    setAnswered(revealRequest)
    setOpen(true)
  }
  const summary = useRef<HTMLElement>(null)
  useEffect(() => {
    if (revealRequest === 0) return
    summary.current?.focus()
    // Clear of the phone's tab bar; jsdom has no scrolling.
    summary.current?.scrollIntoView?.({ block: 'center' })
  }, [revealRequest])

  return (
    <Card
      as="h2"
      title={text.eventMenu.albumTitle}
      {...(subtitle === undefined ? {} : { subtitle })}
      className={cx(styles['band'], moment === null ? undefined : styles['dated'])}
    >
      <div className={styles['ways']}>
        <a className={styles['download']} href={albumUrl} download onClick={onDownload}>
          {t.downloadAlbum}
        </a>
        {shareHref === undefined ? null : (
          <Link className={styles['share']} to={shareHref}>
            {text.admin.shareLink}
          </Link>
        )}
      </div>

      {headline === null || moment === null ? null : (
        <p className={styles['headline']}>
          {headline}
          {moment.kind === 'passed' ? null : <> {t.downloadFirst}</>}
        </p>
      )}

      {voiceLines.length === 0 ? null : (
        <ul className={styles['voices']}>
          {voiceLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}

      {moment === null ? null : (
        <details
          className={styles['advanced']}
          open={open}
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary ref={summary} className={styles['summary']}>
            {t.advanced}
          </summary>
          <div className={styles['inside']}>
            {/* Announced without moving focus: the archive finishes while the host is elsewhere. */}
            <div className={styles['status']} role="status" aria-live="polite" id={statusId}>
              {lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {view.kind === 'ready' && view.archive.sha256 !== null ? (
                <p>
                  {t.digest} <code className={styles['digest']}>{view.archive.sha256}</code>
                </p>
              ) : null}
            </div>

            <div className={styles['actions']}>
              {hasArchive ? (
                <a
                  className={styles['link']}
                  href={api.albumExportUrl(slug)}
                  download
                  onClick={onDownload}
                >
                  {t.downloadArchive}
                </a>
              ) : null}
              {unread ? (
                <Button variant="secondary" loading={archive.loading} onClick={archive.reload}>
                  {text.app.retry}
                </Button>
              ) : view.kind === 'loading' || view.kind === 'working' ? null : (
                <Button variant="secondary" loading={request.busy} onClick={prepare}>
                  {view.kind === 'none' ? t.prepare : t.rebuild}
                </Button>
              )}
            </div>
            <p className={styles['note']}>{t.directNote}</p>
          </div>
        </details>
      )}
      {children}
    </Card>
  )
}
