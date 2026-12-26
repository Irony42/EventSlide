import { useEffect, useRef, useState } from 'react'
import { Async } from '../../design-system/components/Async'
import { Button } from '../../design-system/components/Button'
import { Card } from '../../design-system/components/Card'
import { useArchiveDownload } from './hooks/useArchiveDownload'
import { useToast } from '../../design-system/components/useToast'
import { useApi } from '../../lib/useApi'
import { useTranslations } from '../../lib/i18n/useTranslations'
import type { FavouritePhotoDto, ReelDto } from '../../lib/api/dto'
import {
  useBestOf,
  usePreselectHighlights,
  useRemoveHighlight,
  useRequestReel,
} from './hooks/useBestOf'
import styles from './BestOfPanel.module.css'

/** How many photographs "pre-select the most liked" stars. A product default, shown in the answer. */
const PRESELECT_LIMIT = 20

/** The server's own reason of a failed montage, in words; the generic sentence for a code unknown here. */
const failureMessage = (
  reel: ReelDto,
  errors: Readonly<Record<string, string>>,
  fallback: string,
): string => (reel.failureCode === undefined ? undefined : errors[reel.failureCode]) ?? fallback

export interface BestOfPanelProps {
  readonly slug: string
  /** Whether the event can still be moderated: starring is a moderation decision. */
  readonly canStar: boolean
}

/**
 * The host's best-of (spec 08): the favourites' count and their thumbnails, each with a star to
 * take it off (spec 55), the pre-selection from the reactions, the ZIP of the favourites (step 1),
 * and the highlight video made from them (step 2). The server sends a bounded first page of the
 * favourites; taking a star off brings the next one in.
 *
 * Renders nothing for a server that does not know the routes. The count and the montage's state
 * are the server's: the panel states no rule, and the ZIP button is disabled at zero because the
 * server would answer `highlight.empty` to it. The montage is read again every few seconds while
 * it is queued or running (`useBestOf`), and its state is announced without moving focus.
 */
export function BestOfPanel({ slug, canStar }: BestOfPanelProps) {
  const t = useTranslations()
  const api = useApi()
  const toast = useToast()
  const downloadArchive = useArchiveDownload()
  const best = useBestOf(slug)
  const preselect = usePreselectHighlights()
  const requestReel = useRequestReel()
  const removeHighlight = useRemoveHighlight()
  const grid = useRef<HTMLUListElement>(null)
  const preselectButton = useRef<HTMLButtonElement>(null)
  /** Where the focus goes once a star is gone: the place it was in. */
  const refocus = useRef<{ readonly index: number; readonly id: string } | null>(null)
  /** The star the server refused to take off, and how many refusals there were, to act on each. */
  const refused = useRef<HTMLButtonElement | null>(null)
  const [refusals, setRefusals] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  // A server without the transcoder answers 500 `reel.transcoderUnavailable`: step 2 goes away.
  const [noTranscoder, setNoTranscoder] = useState(false)

  const read = best.data === null || best.data === 'unsupported' ? null : best.data
  const photos: readonly FavouritePhotoDto[] = read?.photos ?? []

  // « The video was started » is news only while it is being made: the status above says what became of it.
  const reelKey = read?.reel == null ? null : `${read.reel.status} ${read.reel.updatedAt}`
  const [seenReel, setSeenReel] = useState(reelKey)
  if (seenReel !== reelKey) {
    setSeenReel(reelKey)
    const status = read?.reel?.status
    if (status !== 'queued' && status !== 'running' && announcement === t.admin.reelAsked)
      setAnnouncement('')
  }

  // Once the unstarred photograph has left the grid, the focus goes to the star in its place, or, with
  // no star left, to the pre-selection that can bring some back.
  useEffect(() => {
    const wanted = refocus.current
    if (wanted === null || read === null) return
    if (read.photos?.some((photo) => photo.id === wanted.id) === true) return
    const stars = grid.current?.querySelectorAll('button') ?? []
    const next = stars[Math.min(wanted.index, stars.length - 1)] ?? preselectButton.current
    next?.focus()
    refocus.current = null
  }, [read])

  // A star is disabled while the server answers, which drops its focus: a refusal gives it back,
  // once the star is enabled again, unless the host has moved somewhere else in the meantime.
  useEffect(() => {
    const star = refused.current
    if (star === null || removeHighlight.busy) return
    if (document.activeElement === document.body) star.focus()
    refused.current = null
  }, [refusals, removeHighlight.busy])

  if (best.data === 'unsupported') return null
  const count = best.data?.count ?? 0
  const reel = best.data?.reel ?? null
  const making = reel?.status === 'queued' || reel?.status === 'running'

  const runPreselect = () => {
    void preselect.run('preselect', slug, PRESELECT_LIMIT).then((result) => {
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      setAnnouncement(
        result.value.added === 0
          ? t.admin.bestOfPreselectNothing
          : t.admin.bestOfPreselected(result.value.added),
      )
      best.reload()
    })
  }

  const unstar = (id: string, index: number, star: HTMLButtonElement) => {
    void removeHighlight.run('unstar', slug, id).then((result) => {
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        refused.current = star
        setRefusals((times) => times + 1)
        return
      }
      refocus.current = { index, id }
      setAnnouncement(t.admin.bestOfRemoved)
      best.reload()
    })
  }

  const runReel = () => {
    void requestReel.run('reel', slug).then((result) => {
      if (result.ok) {
        setAnnouncement(t.admin.reelAsked)
      } else if (result.message === t.errors['reel.transcoderUnavailable']) {
        setNoTranscoder(true)
      } else {
        // `reel.alreadyRunning` lands here too: the toast says so and the read below shows it.
        toast.show(result.message, { tone: 'danger' })
      }
      best.reload()
    })
  }

  const reelStatus = (): string | null => {
    if (reel === null) return null
    switch (reel.status) {
      case 'queued':
        return t.admin.reelQueued
      case 'running':
        return t.admin.reelRunning
      case 'failed':
        return failureMessage(reel, t.errors, t.admin.reelFailed)
      case 'stale':
        return t.admin.reelStale
      case 'done':
        return t.admin.reelReady(reel.photoCount)
    }
  }

  return (
    <Card as="h2" title={t.admin.bestOf} subtitle={t.admin.bestOfHint}>
      <Async state={best} as="h3">
        {() => (
          <p className={count === 0 ? styles['none'] : styles['count']}>
            {count === 0 ? t.admin.bestOfNone : t.admin.bestOfCount(count)}
          </p>
        )}
      </Async>

      {/* The downloads stay above the thumbnails: two dozen of them would push them off a phone. */}
      <div className={styles['actions']}>
        {canStar ? (
          <Button
            ref={preselectButton}
            variant="secondary"
            loading={preselect.busy}
            onClick={runPreselect}
          >
            {t.admin.bestOfPreselect}
          </Button>
        ) : null}
        {count === 0 ? (
          <Button variant="primary" disabled>
            {t.admin.bestOfDownload}
          </Button>
        ) : (
          <a
            className={styles['download']}
            href={api.bestOfUrl(slug)}
            download
            onClick={downloadArchive}
          >
            {t.admin.bestOfDownload}
          </a>
        )}
      </div>

      {photos.length === 0 ? null : (
        <ul className={styles['favourites']} ref={grid}>
          {photos.map((photo, index) => {
            const name = photo.caption ?? t.admin.bestOfPhoto(index + 1)
            return (
              <li key={photo.id} className={styles['favourite']}>
                <img className={styles['thumb']} src={photo.thumbUrl} alt={name} loading="lazy" />
                {canStar ? (
                  <button
                    type="button"
                    className={styles['star']}
                    aria-label={t.admin.bestOfRemove(name)}
                    title={t.admin.bestOfRemove(name)}
                    disabled={removeHighlight.busy}
                    onClick={(event) => unstar(photo.id, index, event.currentTarget)}
                  >
                    <span aria-hidden="true">★</span>
                  </button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      {photos.length === 0 || count <= photos.length ? null : (
        <p className={styles['none']}>{t.admin.bestOfShown(photos.length, count)}</p>
      )}

      {/* A montage that is out of date keeps saying so, even with the last star off. */}
      {noTranscoder ||
      (count === 0 && reel?.status !== 'stale') ||
      !canStar ||
      best.data === null ? null : (
        <section className={styles['reel']} aria-labelledby="reel-title">
          <h3 id="reel-title">{t.admin.reelTitle}</h3>
          <p className={styles['none']}>{t.admin.reelHint}</p>
          <p role="status" aria-live="polite">
            {reelStatus()}
          </p>
          {reel?.status === 'done' ? (
            <video className={styles['player']} controls preload="metadata" src={api.reelUrl(slug)}>
              {t.admin.reelPlayer}
            </video>
          ) : null}
          <div className={styles['actions']}>
            <Button
              variant="secondary"
              loading={requestReel.busy || making}
              disabled={making || count === 0}
              onClick={runReel}
            >
              {reel === null ? t.admin.reelCreate : t.admin.reelRedo}
            </Button>
            {reel?.status === 'done' ? (
              <a className={styles['download']} href={api.reelUrl(slug)} download>
                {t.admin.reelDownload}
              </a>
            ) : null}
          </div>
        </section>
      )}

      {/* The answer of the pre-selection, announced without moving focus. */}
      <p className={styles['announcement']} role="status" aria-live="polite">
        {announcement}
      </p>
    </Card>
  )
}
