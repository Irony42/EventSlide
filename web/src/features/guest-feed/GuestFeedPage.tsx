import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CreateWallLine } from '../../app/CreateWallLine'
import { LeaveEventButton } from '../../app/LeaveEventButton'
import { Badge } from '../../design-system/components/Badge'
import { Button } from '../../design-system/components/Button'
import { EmptyState } from '../../design-system/components/EmptyState'
import { Eyebrow } from '../../design-system/components/Eyebrow'
import { Medallion } from '../../design-system/components/Medallion'
import { Ornament } from '../../design-system/components/Ornament'
import { Seal } from '../../design-system/components/Seal'
import { Notice } from '../../design-system/components/Notice'
import { Spinner } from '../../design-system/components/Spinner'
import { themeSurfaceProps } from '../../design-system/eventTheme'
import { RootGroundHue } from '../../design-system/useRootGroundHue'
import { forgetGuestSession, leaveGuestEvent, readGuestSession } from '../../lib/guestSession'
import { photoAlt } from '../../lib/photoAlt'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { awaitsReveal } from '../../lib/revealGate'
import { cx } from '../../design-system/classNames'
import { filmLook } from '../../design-system/filmLook'
import { useRevealSwitch } from '../../lib/useRevealSwitch'
import { FeedWait } from './components/FeedWait'
import type { UiText } from '../../lib/i18n/translations'
import { ReactionBar } from './components/ReactionBar'
import { SaveButton } from './components/SaveButton'
import { useFeedSignals } from './hooks/useFeedSignals'
import { useLiveFeed } from './hooks/useLiveFeed'
import { usePageActivity } from './hooks/usePageActivity'
import { usePhotoFeed } from './hooks/usePhotoFeed'
import { useSaveGate, type SaveAccess } from './hooks/useSaveGate'
import type { PublicEventDto } from '../../lib/api/dto'
import styles from './GuestFeedPage.module.css'

/**
 * `/e/:slug/photos`: "Les photos de la soirée".
 *
 * What the room is looking at, on the guest's phone, with the five reactions and a button to
 * save the photograph under every one that is somebody else's. It is a page of its own rather than a section of the
 * upload screen because the upload screen's job is to keep its controls under the thumb: a
 * list that grows all evening would push them off the bottom of the phone.
 *
 * Like the upload screen it works from the session the join wrote — there is no readable
 * "event by slug" — and a guest who arrives without one is sent to join.
 */

/** Photographs shown at a time. Twelve thumbnails is a screen and a half on a phone. */
const PAGE_SIZE = 12

export function GuestFeedPage() {
  const { slug } = useParams()
  const session = useMemo(() => (slug === undefined ? null : readGuestSession(slug)), [slug])

  if (slug === undefined || session === null) return <NotJoined />

  return <FeedScreen slug={slug} event={session.event} />
}

/** Reached by a bookmark, or after the tab was closed and reopened. */
function NotJoined() {
  const t = useTranslations()
  const { pathname } = useLocation()

  return (
    <EmptyState
      as="h1"
      title={t.upload.notJoinedTitle}
      description={t.upload.notJoinedHint}
      action={
        // Where the guest was heading, so the code entry returns here and not to the upload screen.
        <Link className={styles['rejoin']} to="/join" state={{ from: pathname }}>
          {t.upload.notJoinedAction}
        </Link>
      }
    >
      <p className={styles['albumHint']}>{t.join.albumHint}</p>
    </EmptyState>
  )
}

/**
 * The sentence for a feed that cannot save, by reason. A lapsed access reads by the state of the
 * evening: open, the code or the link opens it again; over, the door is shut (only a live evening
 * takes a guest) and the album's link is the way left.
 */
const saveAccessText = (why: SaveAccess, acceptsGuests: boolean, t: UiText): string => {
  switch (why) {
    case 'disabled':
      return t.feed.saveDisabled
    case 'revoked':
      return t.feed.saveRevoked
    case 'expired':
      return acceptsGuests ? t.feed.saveExpiredOpen : t.feed.saveExpiredClosed
  }
}

interface FeedScreenProps {
  readonly slug: string
  readonly event: PublicEventDto
}

function FeedScreen({ slug, event }: FeedScreenProps) {
  const t = useTranslations()
  const feed = usePhotoFeed(slug)
  const navigate = useNavigate()
  const gate = useSaveGate(feed)
  // The feed stays readable, but the device must stop resuming an event the server no longer
  // knows this phone for: found on load (the guest's own list said `401`) or at a tap on "Enregistrer".
  const signedOut = gate.expired
  useEffect(() => {
    if (signedOut) forgetGuestSession(slug)
  }, [signedOut, slug])
  const [shown, setShown] = useState(PAGE_SIZE)
  // A held evening (spec 23): the hour announces nothing, so this phone reads again on its own
  // timer, a little late on purpose, and the guest's "Actualiser" covers a reveal by hand.
  const reveal = feed.reveal
  const held = awaitsReveal(reveal ?? undefined)
  useRevealSwitch(reveal ?? undefined, feed.refresh)

  // The feed is live (ADR 0026): the guests' stream says "read again", the wall read stays the only
  // source of data, and what it changes under the thumb is decided by `useLiveFeed`.
  const activity = usePageActivity()
  useFeedSignals({ slug, visible: activity.visible, read: feed.refreshWall })
  const live = useLiveFeed(feed.items, activity)
  const items = live.rows
  const visible = items.slice(0, shown)

  /**
   * Where focus goes when "Voir plus" is pressed: the first photograph it added.
   *
   * On the last page the button unmounts under the finger that pressed it, and focus would
   * fall to `<body>` — the top of a long page. A ref and an effect that only moves focus: no
   * state is set from the effect.
   */
  const list = useRef<HTMLUListElement | null>(null)
  const focusIndex = useRef<number | null>(null)
  /** The pill was tapped: focus goes to the first card once the held photographs are drawn. */
  const focusFirst = useRef(false)
  useEffect(() => {
    if (focusIndex.current === null) return
    const target = list.current?.children.item(focusIndex.current)
    focusIndex.current = null
    if (target instanceof HTMLElement) target.focus()
  }, [shown])
  useEffect(() => {
    if (!focusFirst.current) return
    focusFirst.current = false
    const target = list.current?.children.item(0)
    // The scroll to the top is the pill's own, smooth when the guest allows it.
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }, [live.rows])

  return (
    // The wall's answer once it has one, the join's stored copy until then: a host's later change
    // reaches a guest who joined before it on this read, which the feed makes anyway.
    <div {...themeSurfaceProps(feed.theme ?? event.theme, 'guest')} className={styles['page']}>
      <RootGroundHue theme={feed.theme ?? event.theme} />
      <header className={styles['header']}>
        {/* The carton's head (spec 42): the evening's name as the eyebrow, the title in its face, the rule. */}
        <Eyebrow>{event.name}</Eyebrow>
        <h1 className={styles['title']}>{t.feed.title}</h1>
        <Ornament className={styles['ornament']} />
        <div className={styles['actions']}>
          {/* Not once the host has ended the evening: the upload screen would only say it is over. */}
          {feed.acceptsGuests ? (
            <Link className={styles['link']} to={`/e/${slug}/upload`}>
              {t.feed.back}
            </Link>
          ) : null}
          {feed.unavailable ? null : (
            <Button
              variant="ghost"
              size="sm"
              loading={feed.refreshing}
              onClick={() => {
                // The next answer is adopted whatever the scroll: the guest asked for the news.
                live.adoptNext()
                gate.refresh()
              }}
            >
              {t.feed.refresh}
            </Button>
          )}
        </div>
        <LeaveEventButton
          className={styles['notYours']}
          onConfirm={() => {
            leaveGuestEvent(slug)
            navigate('/join')
          }}
        />
      </header>

      {/* One sentence for a feed that cannot save, under the title, instead of a refusal per photograph. */}
      {gate.why === null ? null : (
        <Notice tone="warning" variant="boxed" role="status">
          {saveAccessText(gate.why, feed.acceptsGuests, t)}
        </Notice>
      )}

      {gate.goneNotice ? (
        <Notice tone="danger" variant="inline" role="alert">
          {t.feed.saveGone}
        </Notice>
      ) : null}

      {feed.unavailable ? (
        /* An evening that is no longer shown is an end, not a party: the moon, and the muted ink. */
        <EmptyState
          as="h2"
          title={t.feed.unavailable}
          description={t.feed.unavailableHint}
          icon={<Medallion size="sm" icon="moon" />}
          className={styles['gone']}
        />
      ) : null}

      {feed.items === null && feed.error !== null ? (
        <div className={styles['failure']}>
          <Notice tone="danger" variant="inline" role="alert">
            {t.feed.failed}
          </Notice>
          <Button variant="secondary" onClick={feed.refresh}>
            {t.app.retry}
          </Button>
        </div>
      ) : null}

      {/* A refresh that failed: what is on screen is older than the guest asked for, and
          they were waiting on the answer. */}
      {feed.items !== null && feed.error !== null ? (
        <Notice tone="danger" variant="inline" role="alert">
          {t.feed.failed}
        </Notice>
      ) : null}

      {feed.settling ? (
        <div className={styles['loading']}>
          <Spinner label={t.app.loading} />
        </div>
      ) : null}

      {!feed.settling && !feed.unavailable && held && reveal !== null ? (
        <FeedWait reveal={reveal} offsetMs={feed.offsetMs} />
      ) : null}

      {!feed.settling && feed.items !== null && items.length === 0 && !held ? (
        <EmptyState as="h2" title={t.feed.empty} description={t.feed.emptyHint} />
      ) : null}

      {/* The live region (`aria-live`, with no `status` role: the page's one status is the save notice) exists from the start, so that the pill is announced when it comes. It is a
          sticky strip of no height with the pill hung from it, and it takes back the flex gap it
          would add (a sticky item sticks within its parent, so no wrapper of the list can hold it). */}
      <div className={styles['pillZone']} aria-live="polite">
        {live.incoming > 0 && !held ? (
          <button
            type="button"
            className={styles['pill']}
            aria-label={t.feed.newPhotosShow(live.incoming)}
            onClick={() => {
              focusFirst.current = true
              live.adopt()
            }}
          >
            {t.feed.newPhotos(live.incoming)}
          </button>
        ) : null}
      </div>

      {!feed.settling && visible.length > 0 ? (
        <ul ref={list} className={styles['list']}>
          {visible.map(({ item, retired }, index) =>
            retired ? (
              <li key={item.id} tabIndex={-1} className={styles['card']}>
                {/* A photograph the host took off while the guest was scrolled: the box stays, so nothing
                    moves under the thumb, but the image, the words and the buttons are gone at once. */}
                <div
                  className={styles['retired']}
                  role="img"
                  aria-label={t.feed.retiredHint}
                  style={{ aspectRatio: `${item.width} / ${item.height}` }}
                >
                  <span aria-hidden="true">{t.feed.retired}</span>
                </div>
              </li>
            ) : (
              <li
                key={item.id}
                tabIndex={-1}
                className={cx(styles['card'], live.fresh.has(item.id) && styles['arrived'])}
              >
                <img
                  className={cx(styles['photo'], filmLook(reveal?.film))}
                  src={item.thumbUrl}
                  width={item.width}
                  height={item.height}
                  alt={photoAlt(item, t)}
                  loading="lazy"
                  decoding="async"
                />
                <div className={styles['meta']}>
                  {item.kind === 'clip' ? (
                    <Badge tone="neutral">{t.upload.mineClipBadge}</Badge>
                  ) : null}
                  {feed.ownIds.has(item.id) ? (
                    /* The guest's own photograph: the seal, and the word beside it (said once: the seal is
                     named by it and the word is drawn only). */
                    <span className={styles['own']}>
                      <Seal size="sm" name={t.feed.own} />
                      <span aria-hidden="true">{t.feed.own}</span>
                    </span>
                  ) : null}
                  {item.authorName === null ? null : (
                    <span className={styles['author']}>{item.authorName}</span>
                  )}
                </div>
                {item.caption === null || item.caption === '' ? null : (
                  <p className={styles['caption']}>{item.caption}</p>
                )}
                {feed.reactionsEnabled && !feed.ownIds.has(item.id) ? (
                  <ReactionBar slug={slug} photoId={item.id} position={index + 1} />
                ) : null}
                {/* A photograph of somebody else's: one's own is already on one's phone, in better
                  quality, and a clip is not saved in this version. Nothing is offered while the evening is held
                  back (spec 24, section 5.7): the server refuses it too, this is the screen not offering what the
                  route would refuse. */}
                {gate.offered && !held && item.kind === 'photo' && !feed.ownIds.has(item.id) ? (
                  <SaveButton
                    slug={slug}
                    item={item}
                    onRefused={gate.onRefused}
                    claimHelp={gate.claimHelp}
                  />
                ) : null}
              </li>
            ),
          )}
        </ul>
      ) : null}

      {!feed.settling && items.length > visible.length ? (
        <Button
          variant="secondary"
          block
          onClick={() => {
            focusIndex.current = visible.length
            setShown((count) => count + PAGE_SIZE)
          }}
        >
          {t.feed.more}
        </Button>
      ) : null}

      {/* After the list, never between photographs nor in the reaction or save controls. The feed holds nothing
          a guest would lose by following it, so it stays in this tab. */}
      <CreateWallLine from="feed" enabled={feed.signupInvite} text={t.signupInvite.line} sameTab />
    </div>
  )
}
