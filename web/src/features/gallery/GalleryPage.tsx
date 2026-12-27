import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type CSSProperties,
} from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { CreateWallLine } from '../../app/CreateWallLine'
import { Badge } from '../../design-system/components/Badge'
import { Button } from '../../design-system/components/Button'
import { Icon } from '../../design-system/components/Icon'
import { Card } from '../../design-system/components/Card'
import { EmptyState } from '../../design-system/components/EmptyState'
import { Eyebrow } from '../../design-system/components/Eyebrow'
import { Field } from '../../design-system/components/Field'
import { Medallion } from '../../design-system/components/Medallion'
import { Notice } from '../../design-system/components/Notice'
import { Ornament } from '../../design-system/components/Ornament'
import { Spinner } from '../../design-system/components/Spinner'
import { TextInput } from '../../design-system/components/TextInput'
import { cx } from '../../design-system/classNames'
import { filmLook } from '../../design-system/filmLook'
import { themeSurfaceProps } from '../../design-system/eventTheme'
import { RootGroundHue } from '../../design-system/useRootGroundHue'
import { formatDateTime, formatDay } from '../../lib/format'
import { eveningZone } from '../../lib/invite/timeZones'
import { initialsOf } from '../../lib/initials'
import { awaitsReveal } from '../../lib/revealGate'
import { messageForError } from '../../lib/i18n/translations'
import { useLocale, useTranslations } from '../../lib/i18n/useTranslations'
import { useProbedDownload } from '../../lib/useProbedDownload'
import { useRevealSwitch } from '../../lib/useRevealSwitch'
import { GalleryViewer } from './components/GalleryViewer'
import { useGallery } from './hooks/useGallery'
import styles from './GalleryPage.module.css'

/**
 * The shared gallery, on whatever the link was opened on (roadmap §4.1). `/g/:token`.
 *
 * Surface: the guest's — or the aunt's who was not there, since links get forwarded. It
 * is read in the **reader's** language, like the rest of the guest surface, and it wears
 * the event's accent and material, like the upload screen; the event's name and every
 * caption are content and are shown exactly as written.
 *
 * Four screens, one per answer the server can give: the album, a password form, "this
 * link is not available" — one sentence for every way a link can die, because the server
 * gives one answer for all of them — and a failure with a retry.
 *
 * `<meta name="robots">` on every one of them, hoisted to the document head by React:
 * the server already sends `X-Robots-Tag`, and a crawler that reads only markup is told
 * the same thing.
 */

/**
 * Which photograph the viewer shows (its id), read from the history entry that opened it.
 *
 * Opening a photograph **pushes** an entry (A6): on a phone the Back gesture closes the
 * viewer instead of leaving the album and losing the guest's place in it. The position is
 * router state and not part of the address, so the shared link stays the same one and
 * nothing about a photograph is written into a URL that gets forwarded.
 *
 * By id and not by position in the list: the list is re-read while the viewer is open, and a
 * photograph hidden or added before the open one would otherwise slide another under it.
 */
const openedFrom = (state: unknown): string | null => {
  if (typeof state !== 'object' || state === null) return null
  const id: unknown = Reflect.get(state, 'photo')
  return typeof id === 'string' && id !== '' ? id : null
}

/**
 * The two screens that know nothing of the evening: a password form and a dead link. Root look, no
 * ambiance and no event name (nothing may leak before the password, and a dead link answers the same
 * whatever killed it, SECURITY.md §15): a padlock or a moon, the title in the carton's face, the rule.
 * A dead link is muted, so that a dead end does not look like a party.
 */
function SoberCarton({
  icon,
  title,
  muted = false,
  children,
}: {
  readonly icon: 'lock' | 'moon'
  readonly title: string
  readonly muted?: boolean
  readonly children: ReactNode
}) {
  return (
    <section className={cx(styles['sober'], muted && styles['muted'])}>
      <Medallion icon={icon} />
      <h1 className={styles['soberTitle']}>{title}</h1>
      <Ornament />
      {children}
    </section>
  )
}

const Robots = () => <meta name="robots" content="noindex,nofollow" />

export function GalleryPage() {
  const t = useTranslations()
  const { locale } = useLocale()
  const { token = '' } = useParams()
  const state = useGallery(token)
  // The hour announces nothing (spec 23): a link opened before it reads again when it comes.
  useRevealSwitch(state.gallery?.reveal, state.retry)
  const [password, setPassword] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const open = openedFrom(location.state)
  const openPhoto = (id: string) => navigate('.', { state: { photo: id } })
  // Walking the album replaces the entry instead of pushing: Back still closes the viewer in one step.
  const showPhoto = (id: string) => navigate('.', { replace: true, state: { photo: id } })
  // Back, not a second push: closing walks the history the opening made. An entry that did not
  // come from this page (nothing before it) is replaced instead, so closing never leaves the album.
  //
  // Once per opening: Back lands a moment later (popstate), so a double tap on the close button
  // would otherwise pop a second entry and leave the album. `open` changing re-arms it.
  const closing = useRef(false)
  useEffect(() => {
    closing.current = false
  }, [open])
  // The archive's own refusal, said in a sentence instead of the server's raw answer.
  const downloadArchive = useProbedDownload((refusal) =>
    refusal.reason === 'busy'
      ? t.gallery.downloadBusy(refusal.retryAfterSeconds)
      : refusal.reason === 'notReady'
        ? t.gallery.downloadNotReady(refusal.retryAfterSeconds)
        : t.gallery.downloadFailed,
  )
  const closePhoto = () => {
    if (closing.current) return
    closing.current = true
    if (location.key === 'default') navigate('.', { replace: true, state: null })
    else navigate(-1)
  }

  if (state.phase === 'loading') {
    return (
      <div className={styles['centered']}>
        <Robots />
        <Spinner size="lg" label={t.gallery.opening} />
      </div>
    )
  }

  if (state.phase === 'unavailable') {
    return (
      <SoberCarton icon="moon" title={t.gallery.unavailableTitle} muted>
        <Robots />
        <p className={styles['hint']}>{t.gallery.unavailableHint}</p>
      </SoberCarton>
    )
  }

  if (state.phase === 'locked') {
    const submit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      // Not trimmed: spaces are legitimate characters in a passphrase, as the host's
      // own password field already treats them.
      if (password.length > 0) void state.unlock(password)
    }
    const failure = state.unlockFailure === null ? null : messageForError(state.unlockFailure, t)
    return (
      <SoberCarton icon="lock" title={t.gallery.lockedTitle}>
        <Robots />
        <form className={styles['form']} onSubmit={submit} noValidate>
          <p className={cx(styles['hint'], styles['centred'])}>{t.gallery.lockedHint}</p>
          <Field label={t.gallery.passwordLabel} {...(failure === null ? {} : { error: failure })}>
            {(control) => (
              <TextInput
                {...control}
                type="password"
                name="galleryPassword"
                autoComplete="current-password"
                enterKeyHint="go"
                required
                value={password}
                onChange={(changed) => setPassword(changed.target.value)}
              />
            )}
          </Field>
          <Button
            type="submit"
            variant="seal"
            icon={<Icon name="lock" />}
            size="lg"
            block
            loading={state.unlocking}
            disabled={password.length === 0}
          >
            {t.gallery.unlock}
          </Button>
        </form>
      </SoberCarton>
    )
  }

  if (state.phase === 'failed' || state.gallery === null) {
    return (
      <Card as="h1" title={t.gallery.title} className={styles['card']}>
        <Robots />
        <Notice tone="danger" role="alert" variant="boxed">
          {messageForError(state.failure, t)}
        </Notice>
        <Button variant="secondary" onClick={state.retry}>
          {t.app.retry}
        </Button>
      </Card>
    )
  }

  const { gallery, items } = state
  const until = formatDay(gallery.expiresAt, locale)
  // Only an album whose host printed a start (an open album: the protected one answers none of it).
  const day =
    gallery.startsAt === undefined
      ? null
      : formatDay(gallery.startsAt, locale, eveningZone(gallery.timeZone))
  const film = gallery.reveal?.film === true
  const held = awaitsReveal(gallery.reveal)
  const revealOn =
    gallery.reveal?.atMs == null
      ? null
      : formatDateTime(new Date(gallery.reveal.atMs).toISOString(), locale)
  const openIndex = open === null ? -1 : items.findIndex((photo) => photo.id === open)
  const viewing = openIndex < 0 ? null : (items[openIndex] ?? null)
  // Only what is loaded: the walk stops at the last of it, "Show more photos" brings the rest.
  const previous = viewing === null ? null : (items[openIndex - 1] ?? null)
  const next = viewing === null ? null : (items[openIndex + 1] ?? null)

  return (
    <div {...themeSurfaceProps(gallery.theme, 'guest')} className={styles['page']}>
      <RootGroundHue theme={gallery.theme} />
      <Robots />
      <header className={styles['header']}>
        <Medallion initials={initialsOf(gallery.eventName)} />
        <Eyebrow>{t.gallery.title}</Eyebrow>
        {/* Content: the host's own name for their evening, which is also what the heading is called. */}
        <h1 className={styles['title']}>{gallery.eventName}</h1>
        <Ornament />
        {/* One line in the carton's face: the evening's day (when the host printed a start) and the size. */}
        <p className={styles['day']}>
          {day === null
            ? t.gallery.photoCount(gallery.photoCount)
            : `${day} · ${t.gallery.photoCount(gallery.photoCount)}`}
        </p>
        {until === null ? null : (
          <p className={styles['quiet']}>{t.gallery.availableUntil(until)}</p>
        )}
        {/* Spec 23: the look is for the screen. What a guest downloads is the photograph as it was sent:
            one sentence, the film evening's own saying it without the look as well. */}
        <p className={styles['quiet']}>{film ? t.reveal.galleryOriginal : t.gallery.privacyNote}</p>
      </header>

      {items.length === 0 && held ? (
        <EmptyState
          as="h2"
          title={revealOn === null ? t.reveal.galleryHeldSoon : t.reveal.galleryHeld(revealOn)}
          data-testid="gallery-reveal"
        />
      ) : items.length === 0 ? (
        <EmptyState as="h2" title={t.gallery.empty} />
      ) : (
        // The count lets a wide screen centre an album that does not fill a row (spec 55, 4.7).
        <ul className={styles['grid']} style={{ '--tiles': items.length } as CSSProperties}>
          {items.map((photo, index) => (
            <li key={photo.id} className={styles['tile']}>
              <button
                type="button"
                className={styles['open']}
                aria-label={t.gallery.openPhoto(index + 1)}
                aria-haspopup="dialog"
                onClick={() => openPhoto(photo.id)}
              >
                {/* Decorative inside a labelled button: the viewer carries the caption. */}
                <img
                  className={cx(styles['thumb'], filmLook(film))}
                  src={photo.previewUrl}
                  alt=""
                  loading="lazy"
                  width={photo.width}
                  height={photo.height}
                />
                {photo.kind === 'clip' ? (
                  <span className={styles['badge']}>
                    <Badge tone="neutral">{t.gallery.clipBadge}</Badge>
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}

      {state.failure === null ? null : (
        <Notice tone="danger" role="alert" variant="boxed">
          {messageForError(state.failure, t)}
        </Notice>
      )}

      {state.hasMore ? (
        <div className={styles['more']}>
          <Button
            variant="secondary"
            loading={state.loadingMore}
            onClick={() => void state.loadMore()}
          >
            {t.gallery.loadMore}
          </Button>
        </div>
      ) : null}

      {items.length === 0 ? null : (
        <div className={styles['bar']}>
          {/* A link, not a fetch: the archive is streamed and can be gigabytes. */}
          <a
            className={styles['downloadAll']}
            href={gallery.archiveUrl}
            download
            onClick={downloadArchive}
          >
            {t.gallery.downloadAll}
          </a>
        </div>
      )}

      {/* After the grid, outside the viewer: the line is not photo content, and a lightbox is no place for it. */}
      <CreateWallLine from="gallery" enabled={gallery.signupInvite} text={t.signupInvite.line} />

      <GalleryViewer
        photo={viewing}
        position={openIndex + 1}
        total={gallery.photoCount}
        film={film}
        onClose={closePhoto}
        onPrevious={previous === null ? undefined : () => showPhoto(previous.id)}
        onNext={next === null ? undefined : () => showPhoto(next.id)}
      />
    </div>
  )
}
