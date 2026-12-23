import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../design-system/components/Badge'
import { Button, SealFace } from '../design-system/components/Button'
import { Eyebrow } from '../design-system/components/Eyebrow'
import { HandNote } from '../design-system/components/HandNote'
import { Icon, type IconName } from '../design-system/components/Icon'
import { Medallion } from '../design-system/components/Medallion'
import { NewTabLink } from '../design-system/components/NewTabLink'
import { Ornament } from '../design-system/components/Ornament'
import { themeSurfaceProps } from '../design-system/eventTheme'
import { useRootGroundHue } from '../design-system/useRootGroundHue'
import type { GuestInvitePageDto, MenuCourseDto, PracticalInfoDto } from '../lib/api/dto'
import { initialsOf } from '../lib/initials'
import { DEFAULT_LOCALE, parseLocale } from '../lib/i18n/locale'
import { useLocale, useTranslations } from '../lib/i18n/useTranslations'
import { eveningHasCome, eveningIsOn } from '../lib/invite/eveningIsOn'
import { icsOf, itineraryHref, whenParts } from '../lib/invite/inviteTexts'
import { programmeOf, type ProgrammeLine } from '../lib/invite/programme'
import { writeJoinNamePrefill } from '../lib/rsvp/rsvpDevice'
import { GuestRsvpBlock } from './guestRsvp/GuestRsvpBlock'
import styles from './GuestInvitation.module.css'

/**
 * What a guest reads at the invitation's link (spec 29), as a component of its own: the guest's
 * page (`/i/:token`) shows it, and so does the host's "Invitations" page, in a phone frame, from
 * what the host is typing. It lives in `app/` because a feature may not import another feature.
 *
 * It only draws a `GuestInvitePageDto`: where the page comes from (the server's answer, or the
 * host's draft) is the caller's business. The server's `state` is shown, never recomputed.
 */

/** Where the person who sees something wrong is sent: the operator's contact on the About page. */
const REPORT_TO = '/about#about-operator-title'

const viewerTimeZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone

/** A file of the browser's own making: nothing is sent anywhere. */
const downloadCalendar = (ics: string): void => {
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: 'invitation.ics' })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

function Item({
  icon,
  label,
  children,
}: {
  readonly icon: IconName
  readonly label: string
  readonly children: React.ReactNode
}) {
  return (
    <div className={styles['item']}>
      <p className={styles['label']}>
        <Icon name={icon} size="sm" />
        {label}
      </p>
      {children}
    </div>
  )
}

/** "16 h 30 · Cérémonie", then the place and its directions: one line of the programme (spec 33). */
function Programme({ lines }: { readonly lines: readonly ProgrammeLine[] }) {
  const t = useTranslations().guestInvite.page
  return (
    <Item icon="calendar" label={t.programme}>
      <ol className={styles['programme']}>
        {lines.map((line) => (
          <li key={line.id} className={styles['programmeLine']}>
            {line.day === null ? null : <p className={styles['programmeDay']}>{line.day}</p>}
            <p className={styles['main']}>
              {line.time === null ? line.label : `${line.time} · ${line.label}`}
            </p>
            {line.place === null ? null : <p className={styles['sub']}>{line.place}</p>}
            {line.directions === null ? null : (
              <NewTabLink href={line.directions} className={styles['directions']}>
                {t.itinerary}
              </NewTabLink>
            )}
          </li>
        ))}
      </ol>
    </Item>
  )
}

/** The host's link, its site in clear beside the button: the reader sees where it goes (ADR 0020). */
const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/** "Tenue", "Hébergement"… each block with its title, its words, and its link when the host gave one. */
function PracticalInfo({ blocks }: { readonly blocks: readonly PracticalInfoDto[] }) {
  const t = useTranslations().guestInvite.page
  return (
    <section className={styles['practical']} aria-labelledby="invite-practical">
      <h2 id="invite-practical" className={styles['label']}>
        <Icon name="text" size="sm" />
        {t.practical}
      </h2>
      {blocks.map((block, index) => (
        <div key={`${block.kind}-${index}`} className={styles['practicalBlock']}>
          <h3 className={styles['practicalTitle']}>
            {block.kind === 'other' ? block.title : t.practicalKinds[block.kind]}
          </h3>
          <p className={styles['sub']}>{block.text}</p>
          {/* The server takes only https links (ADR 0020); the page draws no other, whatever it is sent. */}
          {block.url === null || !/^https:\/\//i.test(block.url) ? null : (
            <p className={styles['practicalLink']}>
              <a
                href={block.url}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                className={styles['directions']}
              >
                {t.openLink}
              </a>
              <span className={styles['practicalHost']}>{hostOf(block.url)}</span>
            </p>
          )}
        </div>
      ))}
    </section>
  )
}

/**
 * "Au menu" (spec 52): the host's courses, each with its label when it has one and its dishes. The host's own
 * words, never translated; only the heading is the invitation's language. The server leaves the key out once the
 * party is over or cancelled, when the host hid it, and when there is no menu: the page then draws no section.
 */
function Menu({ courses }: { readonly courses: readonly MenuCourseDto[] }) {
  const t = useTranslations().guestInvite.page
  return (
    <section className={styles['menu']} aria-labelledby="invite-menu">
      <h2 id="invite-menu" className={styles['label']}>
        <Icon name="heart" size="sm" />
        {t.menu}
      </h2>
      {courses.map((course, index) => (
        <div key={`${course.label}-${index}`} className={styles['menuCourse']}>
          {course.label === '' ? null : (
            <h3 className={styles['practicalTitle']}>{course.label}</h3>
          )}
          <ul className={styles['menuDishes']}>
            {course.dishes.map((dish, at) => (
              <li key={`${dish}-${at}`} className={styles['sub']}>
                {dish}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

/** The line under the invitation: where to report it, and who made it. */
function GuestInvitationFooter() {
  const t = useTranslations().guestInvite.page
  return (
    <div className={styles['foot']}>
      <Link to={REPORT_TO} className={styles['footLink']}>
        {t.report}
      </Link>
      <span>{t.madeWith}</span>
    </div>
  )
}

export interface GuestInvitationProps {
  readonly page: GuestInvitePageDto
  readonly token: string
  /** The instant the page is read at, for "the hour has come and the wall is not open". */
  readonly readAt: number
  /**
   * Whether the answering block reads and sends (spec 30). `false` in the host's preview, which
   * draws it and does nothing more.
   */
  readonly interactive?: boolean
  /** A name to fill the form with in the host's preview, which shows it open on a "yes" (spec 30). */
  readonly previewName?: string
  /** Reads the invitation again, keeping what is on screen (the answering block asks for it). */
  readonly onRefresh?: () => void
  /**
   * The page is drawn **inside another page** (the host's phone frame): it wears the ambiance as a
   * preview, so `tokens.css` and `base.css` do not re-skin the host's own page around it (spec 42).
   */
  readonly preview?: boolean
}

export function GuestInvitation({
  page,
  token,
  readAt,
  interactive = true,
  previewName,
  onRefresh,
  preview = false,
}: GuestInvitationProps) {
  const t = useTranslations().guestInvite.page
  const [knownName, setKnownName] = useState<string | null>(null)
  // The address the host keeps for those who come (spec 33): the box gives it for this device's reply.
  const [given, setGiven] = useState<string | null>(null)
  const onAddress = useCallback((address: string | null) => setGiven(address), [])
  // The household whose link opened the page sees only its own moments in the programme.
  // `undefined`: a household's link is being read, and nothing is shown before its own are known.
  const [invited, setInvited] = useState<readonly string[] | null | undefined>(null)
  const onHouseholdMoments = useCallback(
    (ids: readonly string[] | null | undefined) => setInvited(ids),
    [],
  )
  const hidden = page.addressHidden === true
  const address = hidden ? given : (page.address ?? null)
  // Dates, hours and the interface follow the reader (the picker, or the host's preview frame); the
  // host's word keeps the language the host wrote it in, which is only the quote marks' business.
  const { locale: lang } = useLocale()
  const wordLang = parseLocale(page.language) ?? DEFAULT_LOCALE
  const parts = useMemo(() => whenParts(page.when, lang, viewerTimeZone()), [page.when, lang])
  // No way there while the address is kept back: a search on the venue's name could lead to it.
  const directions = hidden && address === null ? null : itineraryHref(page.venueName, address)
  const hasPlace = page.venueName !== null || address !== null || hidden
  const programme = useMemo(
    () =>
      page.state === 'over' || page.state === 'cancelled' || invited === undefined
        ? []
        : programmeOf(page.rsvp.form.moments, page.when, lang, invited),
    [page.state, page.rsvp.form.moments, page.when, lang, invited],
  )
  const opened = page.state === 'joinable'
  // A party whose hour has come and that its host has not opened: say so rather than "tonight".
  const hourPassed = eveningHasCome(page.when, readAt)
  // « La soirée a commencé » only while the evening is on (start to end); the host's preview of the
  // « joinable » moment shows it whatever hour the draft has, since it stands for that moment.
  const showLive = opened && (preview || eveningIsOn(page.when, readAt))

  // The ambiance's own look and nothing of the host's venue photograph, whatever the page carries:
  // that photograph is served under a path that holds the event's slug (spec 42, 2.8).
  const surface = themeSurfaceProps({ ...page.theme, groundUrl: null }, 'guest', { preview })
  // A custom ambiance's ground hue goes up to `<html>`, for the page around the invitation; a
  // preview never writes it (it would paint the host's own page).
  useRootGroundHue(preview ? null : page.theme.ambiance, preview ? null : page.theme.custom)

  // Before the evening, while answers are open, the guest's one move is to answer: that comes
  // first, and the wall's button waits below the answer. The host's preview keeps the joinable moment.
  const answerFirst =
    opened && !preview && (page.rsvp.state === 'open' || page.rsvp.state === 'full') && !hourPassed
  const joinLink =
    page.joinUrl === undefined ? null : (
      <Link
        to={page.joinUrl}
        className={styles['join']}
        onClick={(event) => {
          // The first name this device gave, offered on the join screen (nothing in the address),
          // only for a plain press: a new tab or window is not the move it is meant for.
          const plain =
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey
          if (interactive && plain && knownName !== null && page.joinUrl !== undefined) {
            writeJoinNamePrefill(knownName, page.joinUrl)
          }
        }}
      >
        <SealFace icon={<Icon name="arrow" />}>{t.join}</SealFace>
      </Link>
    )

  const addToCalendar = () =>
    downloadCalendar(
      icsOf(
        {
          token,
          title: page.title,
          when: page.when,
          venueName: page.venueName,
          address,
          message: page.message ?? null,
        },
        window.location.href.split('#')[0] ?? window.location.href,
        new Date(),
      ),
    )

  return (
    <article
      className={styles['page']}
      // The event's ambiance and colour, as every guest surface wears it (spec 42): nothing when it
      // is the product's own. The framed sheet below stays opaque over the ambiance's ground.
      {...surface}
      {...(preview ? { 'data-template-preview': 'invitation' } : {})}
    >
      <div className={styles['carton']}>
        <header className={styles['head']}>
          {/* A logo that does not load (the file is gone) leaves the initials: the medallion's own. */}
          <Medallion
            initials={initialsOf(page.title)}
            logoUrl={page.logoUrl}
            label={page.logoUrl === undefined ? undefined : t.logoAlt(page.title)}
          />
          <Eyebrow className={styles['eyebrow']}>{t.eyebrow}</Eyebrow>
          <h1 className={styles['title']} lang={wordLang}>
            {page.title}
          </h1>
        </header>

        {opened ? (
          <>
            {showLive ? <Badge tone="accent">{t.live}</Badge> : null}
            {answerFirst ? (
              <a
                href="#invite-rsvp"
                className={styles['join']}
                onClick={(event) => {
                  event.preventDefault()
                  const target = document.getElementById('invite-rsvp')
                  target?.scrollIntoView({ block: 'start' })
                  // The scroll is ours, not the browser's: focus follows it for keyboard and screen readers.
                  target?.focus({ preventScroll: true })
                }}
              >
                <SealFace icon={<Icon name="arrow" />}>{t.answer}</SealFace>
              </a>
            ) : (
              joinLink
            )}
          </>
        ) : null}

        {/* The server's word, said once: the replies are closed, the page stays for what it still holds. */}
        {page.state === 'cancelled' ? <p className={styles['cancelled']}>{t.cancelled}</p> : null}

        <Ornament />

        <section className={styles['details']}>
          <Item icon="calendar" label={t.when}>
            <p className={styles['day']}>{parts.day}</p>
            {parts.hours === '' ? null : <p className={styles['sub']}>{parts.hours}</p>}
            {parts.viewer === null ? null : (
              <p className={styles['otherZone']}>
                {t.otherTz(parts.viewer.when, parts.viewer.place)}
              </p>
            )}
          </Item>
          {hasPlace ? (
            <Item icon="pin" label={t.where}>
              {page.venueName === null ? null : <p className={styles['main']}>{page.venueName}</p>}
              {address === null ? null : <p className={styles['sub']}>{address}</p>}
              {hidden && address === null ? (
                <p className={styles['addressHidden']}>
                  {t.addressAfterReply(page.rsvp.form.maybe)}
                </p>
              ) : null}
              {directions === null || page.state === 'over' || page.state === 'cancelled' ? null : (
                <NewTabLink href={directions} className={styles['directions']}>
                  {t.itinerary}
                </NewTabLink>
              )}
            </Item>
          ) : null}
          {programme.length === 0 ? null : <Programme lines={programme} />}
        </section>

        {(page.message ?? null) === null ? null : (
          <HandNote lang={wordLang} className={styles['message']}>
            {page.message}
          </HandNote>
        )}
        {page.practicalInfo === undefined || page.practicalInfo.length === 0 ? null : (
          <PracticalInfo blocks={page.practicalInfo} />
        )}
        {page.menu === undefined || page.menu.length === 0 ? null : <Menu courses={page.menu} />}
      </div>

      {/* Serez-vous là ? Asked while the host asks it, and kept reachable (the reply, its deletion) after. */}
      <div id="invite-rsvp" tabIndex={-1} className={styles['rsvpAnchor']}>
        <GuestRsvpBlock
          rsvp={page.rsvp}
          token={token}
          locale={lang}
          interactive={interactive}
          {...(previewName === undefined ? {} : { previewName })}
          {...(onRefresh === undefined ? {} : { onStale: onRefresh })}
          onKnownName={setKnownName}
          wantsAddress={hidden}
          onAddress={onAddress}
          onHouseholdMoments={onHouseholdMoments}
        />
      </div>
      {answerFirst ? joinLink : null}

      {page.state === 'upcoming' ? (
        <>
          <Button variant="secondary" size="lg" block onClick={addToCalendar}>
            {t.agenda}
          </Button>
          <p className={styles['hint']}>
            <Icon name="camera" />
            <span>{hourPassed ? t.notOpen : t.tonight}</span>
          </p>
        </>
      ) : null}

      {page.state === 'over' ? (
        <p className={styles['hint']}>
          <Icon name="camera" />
          <span>{t.over}</span>
        </p>
      ) : null}

      <GuestInvitationFooter />
    </article>
  )
}
