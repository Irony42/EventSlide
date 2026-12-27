import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { joinHost } from '../../../lib/joinHost'
import { isEventLogoUrl } from '../../../lib/brand'
import { formatDay } from '../../../lib/format'
import { eveningZone } from '../../../lib/invite/timeZones'
import { initialsOf } from '../../../lib/initials'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { HandNote } from '../../../design-system/components/HandNote'
import { HostLogo } from '../../../design-system/components/HostLogo'
import { Medallion } from '../../../design-system/components/Medallion'
import { Ornament } from '../../../design-system/components/Ornament'
import { JoinQr } from './JoinQr'
import { WallEndScreen } from './WallEndScreen'
import { WallRevealWait, type WallRevealWaitProps } from './WallRevealWait'
import { cx } from '../../../design-system/classNames'
import styles from './WallEmptyState.module.css'
import shine from './GoldShine.module.css'

export interface WallEmptyStateProps {
  readonly eventName: string
  /**
   * The code to read out and the link to encode, or `null` when the server presents
   * neither. The invitation still stands without them.
   *
   * One value rather than two, because there is no state in which the wall should print
   * one and not the other: the characters and the QR are the same instruction given twice,
   * and a QR built from anything but the server's answer is how a guest scans into nowhere
   * (§9 trap 1).
   */
  readonly join: { readonly code: string; readonly url: string } | null
  /**
   * False while guests cannot send: once the host has closed the event, when the wall is the end
   * screen (`WallEndScreen`, MUR-3) and invites nobody, and on a draft (see `preparation`).
   * Defaults to open, which is what every wall was before the server said otherwise.
   */
  readonly acceptsGuests?: boolean
  /**
   * A draft's wall, served for the rehearsal (spec 38). Nobody can send yet, but the evening has not
   * happened: it is the welcome wall, never the thanks, and it asks for no photograph, because the
   * banner above it says none can be sent (spec 54, 1.1).
   */
  readonly preparation?: boolean
  /** The host's own words (spec 03), shown under the event name. Content, never translated. */
  readonly welcomeMessage?: string | null
  /** The host's logo (spec 03): only ever on this empty wall, gone once photographs arrive. */
  readonly logoUrl?: string | null
  /**
   * Set while a disposable-camera evening waits for its reveal (spec 23): the hour, the time left
   * and how many photographs are being developed, under the title. The invitation stays: guests
   * still have to be able to join.
   */
  readonly reveal?: WallRevealWaitProps | null
  /**
   * The printed start of the evening, an ISO-8601 instant (spec 42). The carton shows the day only
   * when the host gave one, and never a place: the invitation alone says where.
   */
  readonly startsAt?: string | null
  /** The evening's own zone (spec 54): the day is read there, never where the screen is. */
  readonly timeZone?: string | null
}

/**
 * What the room looks at for the first twenty minutes of the party.
 *
 * 1.0 showed a black screen, and every host who saw it reloaded the page and then
 * rebooted the machine. This screen has a job of its own: it is the invitation. The
 * event name and the code are at `--text-display` because they are read from the back
 * of the room, and the QR is drawn inline so it survives a venue's Wi-Fi.
 */
export function WallEmptyState({
  eventName,
  join,
  acceptsGuests = true,
  preparation = false,
  welcomeMessage = null,
  logoUrl = null,
  reveal = null,
  startsAt = null,
  timeZone = null,
}: WallEmptyStateProps) {
  const text = useTranslations()
  const { locale } = useLocale()
  const day = startsAt === null ? null : formatDay(startsAt, locale, eveningZone(timeZone))
  const shown = join
  const host = shown === null ? null : joinHost(shown.url)
  /**
   * The line under the name. "The first photos will arrive soon" is the empty wall's, and on an
   * evening held for its reveal it is wrong twice (spec 23b): photographs have arrived and wait, or
   * none has and none will show before the hour. So the held wall says nothing above the count when
   * photographs wait, and its own sentence when none does.
   */
  /**
   * The empty wall's own sentence stays for a screen reader and for the language probe, but the room
   * does not read it: the carton and the QR already say it (spec 42, 2.5). The
   * reveal's sentences are the room's news, and stay on screen.
   */
  const quiet = reveal === null
  const title =
    reveal === null
      ? text.wall.empty
      : (reveal.readyCount ?? 0) > 0
        ? null
        : text.reveal.wallDeveloping

  // A closed evening is thanked, not invited, whatever else waits (MUR-3, front audit #5). Only a
  // closed one: a draft takes no guest either, and has nobody to thank (spec 54, 1.1).
  if (!acceptsGuests && !preparation)
    return (
      <WallEndScreen
        eventName={eventName}
        startsAt={startsAt}
        timeZone={timeZone}
        reveal={reveal}
      />
    )

  return (
    <section
      className={styles['empty']}
      data-testid="wall-empty"
      data-preparation={preparation ? (reveal === null ? 'true' : 'held') : undefined}
      data-reveal={reveal === null ? undefined : ''}
    >
      <div className={styles['carton']} data-testid="wall-empty-copy">
        {isEventLogoUrl(logoUrl) ? (
          <HostLogo url={logoUrl} eventName={eventName} variant="wall" />
        ) : (
          <Medallion initials={initialsOf(eventName)} />
        )}
        <Eyebrow size="xl">{text.carton.eyebrowWelcome}</Eyebrow>
        <h1 className={cx(styles['name'], shine['shine'])}>{eventName}</h1>
        <Ornament />
        {day === null ? null : (
          <p className={styles['date']} data-testid="wall-empty-date">
            {day}
          </p>
        )}
        {welcomeMessage === null ? null : (
          <div dir="auto" data-testid="wall-welcome">
            <HandNote size="xl" className={styles['note']}>
              {welcomeMessage}
            </HandNote>
          </div>
        )}
      </div>

      {/*
        The side of the QR (spec 42, 2.5): light, on the wall's own ground. `wall-join` names the
        block so a test can assert its presence or its absence once the event is closed. Both
        halves of it are the server's answer, so a baseline can compare them pixel for pixel,
        which is what a QR code, of all the regions on this wall, deserves.
      */}
      <div className={styles['side']}>
        {shown === null ? null : (
          <div className={styles['join']} data-testid="wall-join">
            {preparation ? null : (
              <Eyebrow size="xl" className={styles['shareEyebrow']}>
                {text.carton.eyebrowShare}
              </Eyebrow>
            )}
            <JoinQr url={shown.url} size="lg" />
            {preparation ? null : <p className={styles['prompt']}>{text.carton.scanPrompt}</p>}
            <p className={styles['code']}>{shown.code}</p>
            {host === null ? null : (
              <p className={styles['address']}>{text.wall.typeCodeAt(host)}</p>
            )}
          </div>
        )}
        {title === null ? null : (
          <p className={quiet ? 'visually-hidden' : styles['title']} data-testid="wall-empty-title">
            {title}
          </p>
        )}
        {reveal === null ? null : <WallRevealWait {...reveal} />}
      </div>
    </section>
  )
}
