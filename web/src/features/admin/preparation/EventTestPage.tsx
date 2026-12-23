import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '../../../design-system/components/Button'
import { Notice } from '../../../design-system/components/Notice'
import { Spinner } from '../../../design-system/components/Spinner'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import { cx } from '../../../design-system/classNames'
import { copyToClipboard } from '../../../lib/clipboard'
import { canManageEvent } from '../../../lib/eventLifecycle'
import { formatTime } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useEventPage } from '../eventLayout/useEventPage'
import { useMediaQuery } from '../print/useMediaQuery'
import { useTestRehearsal, type TestRehearsal } from './useTestRehearsal'
import styles from './EventTestPage.module.css'

/** A phone: the QR code is skipped (it is already on the right device) and the wall is a link to send. */
const PHONE = '(max-width: 47.99rem)'

/**
 * "Tester mon événement" (spec 38): the rehearsal, in four steps (surface: the owner, on a laptop and on a
 * phone). Open the wall, send a photo from a phone through the guest link, watch it go through moderation,
 * see it on the wall. Whatever the host answers, the photograph is erased at the end.
 *
 * Everything shown is what the server says (`useTestRehearsal`); the page decides nothing about the
 * rehearsal itself.
 */
export function EventTestPage() {
  const t = useTranslations()
  const { event } = useEventPage()
  const isOwner = canManageEvent(event.role)
  const open = event.status === 'draft' || event.status === 'live'
  const rehearsal = useTestRehearsal(event.slug, isOwner && open)
  const back = (
    <Link to={`/admin/events/${event.slug}`} className={styles['back']}>
      {t.preparation.test.back}
    </Link>
  )

  if (!isOwner || !open) {
    return (
      <div className={styles['page']}>
        <h1 className={styles['title']}>{t.preparation.test.title}</h1>
        <Notice tone="warning" variant="boxed" role="status">
          {isOwner ? t.preparation.test.unavailable : t.preparation.test.moderatorOnly}
        </Notice>
        {back}
      </div>
    )
  }

  const { data } = rehearsal
  return (
    <div className={styles['page']}>
      <header className={styles['head']}>
        <h1 className={styles['title']}>{t.preparation.test.title}</h1>
        <p className={styles['intro']}>{t.preparation.test.intro}</p>
      </header>

      {rehearsal.error === null ? null : (
        <Notice tone="danger" variant="boxed" role="alert">
          {rehearsal.error}
        </Notice>
      )}

      {data === null ? (
        rehearsal.error === null ? (
          <p className={styles['loading']} role="status">
            <Spinner size="sm" /> {t.preparation.test.starting}
          </p>
        ) : null
      ) : rehearsal.ended === null ? (
        <>
          {event.status === 'live' &&
          event.settings.moderation === 'auto' &&
          (data.test.state === 'none' || data.test.state === 'waiting') ? (
            // The doors are open and nothing holds the photograph back: say it before the host starts,
            // and no longer once the photograph has arrived (spec 54, 1.3).
            <Notice tone="warning" variant="boxed" role="status">
              {t.preparation.test.liveAutoWarning}
            </Notice>
          ) : null}
          <Steps
            slug={event.slug}
            auto={event.settings.moderation === 'auto'}
            rehearsal={rehearsal}
          />
        </>
      ) : (
        <div className={styles['ended']}>
          <Notice tone="success" variant="boxed" role="status">
            {rehearsal.ended === 'finished'
              ? t.preparation.test.finished
              : t.preparation.test.abandoned}
          </Notice>
          <Button
            variant="secondary"
            loading={rehearsal.isPending('start')}
            onClick={() => void rehearsal.start()}
          >
            {t.preparation.test.restart}
          </Button>
        </div>
      )}
      {back}
    </div>
  )
}

/** One numbered step: a heading with its number and, once done, a tick that is also said in words. */
function Step({
  index,
  title,
  done,
  children,
}: {
  readonly index: number
  readonly title: string
  readonly done: boolean
  readonly children: ReactNode
}) {
  const t = useTranslations()
  return (
    <li className={styles['step']} data-done={done ? 'true' : 'false'} data-step={index}>
      <h2 className={styles['stepHeading']}>
        <span className={cx(styles['badge'], done && styles['badgeDone'])} aria-hidden="true">
          {done ? '✓' : index}
        </span>
        <span>
          <VisuallyHidden>{t.preparation.test.stepName(index)}. </VisuallyHidden>
          {title}
          {done ? <VisuallyHidden>. {t.preparation.done}</VisuallyHidden> : null}
        </span>
      </h2>
      <div className={styles['stepBody']}>{children}</div>
    </li>
  )
}

function Steps({
  slug,
  auto,
  rehearsal,
}: {
  readonly slug: string
  readonly auto: boolean
  readonly rehearsal: TestRehearsal
}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const phone = useMediaQuery(PHONE)
  const [copied, setCopied] = useState<'wall' | 'invite' | null>(null)
  const { data, session } = rehearsal
  if (data === null) return null

  const testState = data.test.state
  // A wall that has shown the test photograph has been seen, even if it was closed before the server
  // recorded it (spec 54, 1.4). The recorded fact itself is untouched (ADR 0022).
  const wallSeen =
    testState === 'onWall' ||
    data.items.some(
      (item) =>
        item.key === 'rehearsal' && item.wallSeenAt !== undefined && item.wallSeenAt !== null,
    )
  const wallUrl = `${window.location.origin}/e/${slug}/display`
  const running = testState !== 'none'
  const sent = testState !== 'none' && testState !== 'waiting'
  const decided = testState === 'published' || testState === 'onWall'
  const expiry = data.test.expiresAt === null ? null : formatTime(data.test.expiresAt, locale)

  const copy = async (what: 'wall' | 'invite', text: string) => {
    if (await copyToClipboard(text)) setCopied(what)
  }

  return (
    <>
      {/* Whatever step a running test is stuck on (a link lost with the page, no photograph, a wall never opened),
          the way out is always here: erase it, or begin again with a new link. */}
      {running ? (
        <div className={styles['actions']}>
          <Button
            variant="secondary"
            block={phone}
            loading={rehearsal.isPending('end')}
            onClick={() => void rehearsal.end('abandoned')}
          >
            {t.preparation.test.eraseTest}
          </Button>
          <Button
            variant="secondary"
            block={phone}
            loading={rehearsal.isPending('start')}
            onClick={() => void rehearsal.start()}
          >
            {t.preparation.test.newLink}
          </Button>
        </div>
      ) : null}
      <ol className={styles['steps']}>
        <Step index={1} title={t.preparation.test.wallTitle} done={wallSeen}>
          {wallSeen ? <p>{t.preparation.test.wallSeen}</p> : null}
          {running ? (
            <>
              <div className={styles['actions']}>
                {phone ? (
                  <Button variant="secondary" block onClick={() => void copy('wall', wallUrl)}>
                    {t.preparation.test.wallCopy}
                  </Button>
                ) : (
                  <a className={styles['linkButton']} href={wallUrl} target="_blank" rel="noopener">
                    {t.preparation.test.wallOpen}
                    <VisuallyHidden> ({t.about.opensInNewTab})</VisuallyHidden>
                  </a>
                )}
              </div>
              {phone ? <p className={styles['hint']}>{t.preparation.test.wallPhoneHint}</p> : null}
            </>
          ) : (
            <>
              <p>{t.preparation.test.wallNeedsTest}</p>
              <Button
                variant="primary"
                block={phone}
                loading={rehearsal.isPending('start')}
                onClick={() => void rehearsal.start()}
              >
                {t.preparation.test.start}
              </Button>
            </>
          )}
          {copied === 'wall' ? (
            <p className={styles['hint']} role="status">
              {t.preparation.test.wallCopied}
            </p>
          ) : null}
        </Step>

        <Step index={2} title={t.preparation.test.sendTitle} done={sent}>
          {session === null ? (
            // Only while the photograph is still to come: once it is in, nobody needs the link.
            testState === 'waiting' ? (
              <Notice tone="warning" variant="boxed">
                {t.preparation.test.linkLost}
              </Notice>
            ) : null
          ) : (
            <div className={styles['invite']}>
              {phone ? null : (
                <div className={styles['plate']} role="img" aria-label={t.preparation.test.qrLabel}>
                  <QRCodeSVG
                    value={session.link}
                    bgColor="transparent"
                    fgColor="currentColor"
                    level="M"
                    marginSize={0}
                    className={styles['qr']}
                  />
                </div>
              )}
              <div className={styles['inviteText']}>
                {phone ? null : <p>{t.preparation.test.scan}</p>}
                {/* The link in words, to read or to select: the QR code is not the only way to carry it. */}
                <p className={styles['link']} data-testid="test-link">
                  {session.link}
                </p>
                <div className={styles['actions']}>
                  {phone ? (
                    <a className={styles['linkButton']} href={session.link}>
                      {t.preparation.test.openOnPhone}
                    </a>
                  ) : null}
                  <Button
                    variant="secondary"
                    block={phone}
                    onClick={() => void copy('invite', session.link)}
                  >
                    {t.preparation.test.copyInvite}
                  </Button>
                </div>
                {copied === 'invite' ? (
                  <p className={styles['hint']} role="status">
                    {t.preparation.test.inviteCopied}
                  </p>
                ) : null}
                {phone ? null : (
                  <p className={styles['hint']}>{t.preparation.test.privateWindow}</p>
                )}
                {expiry === null ? null : (
                  <p className={styles['hint']}>{t.preparation.test.validUntil(expiry)}</p>
                )}
              </div>
            </div>
          )}
          <p className={styles['erased']}>{t.preparation.test.erasedNotice}</p>
          {testState === 'rejected' ? (
            <Button
              variant="primary"
              block={phone}
              loading={rehearsal.isPending('start')}
              onClick={() => void rehearsal.start()}
            >
              {t.preparation.test.restart}
            </Button>
          ) : null}
        </Step>

        <Step index={3} title={t.preparation.test.moderationTitle} done={decided}>
          <div role="status">
            {testState === 'none' || testState === 'waiting' ? (
              <p>{t.preparation.test.waitingPhoto}</p>
            ) : testState === 'pending' ? (
              <p>{t.preparation.test.pendingPhoto}</p>
            ) : testState === 'rejected' ? (
              <p>{t.preparation.test.rejectedPhoto}</p>
            ) : auto ? (
              <p>{t.preparation.test.autoPublished}</p>
            ) : (
              <p>{t.preparation.test.publishedPhoto}</p>
            )}
          </div>
          {testState === 'pending' ? (
            <Button
              variant="primary"
              block={phone}
              disabled={rehearsal.pendingPhotoId === null}
              loading={rehearsal.isPending('validate')}
              onClick={() => void rehearsal.validate()}
            >
              {t.preparation.test.validate}
            </Button>
          ) : null}
        </Step>

        <Step index={4} title={t.preparation.test.lookTitle} done={false}>
          <LookStep rehearsal={rehearsal} wallSeen={wallSeen} phone={phone} />
        </Step>
      </ol>
    </>
  )
}

/** The last step: is the photograph on the wall, and does the host see it? */
function LookStep({
  rehearsal,
  wallSeen,
  phone,
}: {
  readonly rehearsal: TestRehearsal
  readonly wallSeen: boolean
  readonly phone: boolean
}) {
  const t = useTranslations()
  const [missing, setMissing] = useState(false)
  const state = rehearsal.data?.test.state ?? 'none'

  if (!wallSeen) return <p role="status">{t.preparation.test.needWall}</p>
  if (state !== 'onWall') return <p role="status">{t.preparation.test.notYetOnWall}</p>

  return (
    <>
      <p role="status">{t.preparation.test.onWall}</p>
      <div className={styles['actions']}>
        <Button
          variant="primary"
          block={phone}
          loading={rehearsal.isPending('end')}
          onClick={() => void rehearsal.end('finished')}
        >
          {t.preparation.test.yes}
        </Button>
        <Button variant="secondary" block={phone} onClick={() => setMissing(true)}>
          {t.preparation.test.no}
        </Button>
      </div>
      {missing ? (
        <div className={styles['causes']}>
          <h3 className={styles['causesTitle']}>{t.preparation.test.causesTitle}</h3>
          <ul>
            <li>{t.preparation.test.causeOtherEvent}</li>
            <li>{t.preparation.test.causeSleeping}</li>
            <li>{t.preparation.test.causeBlocker}</li>
          </ul>
          <Button
            variant="ghost"
            block={phone}
            loading={rehearsal.isPending('end')}
            onClick={() => void rehearsal.end('abandoned')}
          >
            {t.preparation.test.abandon}
          </Button>
        </div>
      ) : null}
    </>
  )
}
