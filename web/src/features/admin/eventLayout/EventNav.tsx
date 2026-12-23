import { useId, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { cx } from '../../../design-system/classNames'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import type { EventDto, PreparationDto } from '../../../lib/api/dto'
import { sectionPrepared } from '../preparation/preparationView'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { EventActionIcon, type EventActionGlyph } from '../components/EventActionIcon'
import { MOMENT_GLYPH, SECTION_GLYPH } from './sectionGlyphs'
import { EventStatusBadge } from '../components/EventStatusBadge'
import {
  eventBase,
  eventMenu,
  hasSettings,
  MOMENT_PATH,
  momentOf,
  SECTION_KIND,
  SECTION_MOMENT,
  SECTION_PATH,
  sectionHref,
  type EventMoment,
  type EventSection,
} from './eventSections'
import { unseenLabel } from '../../../lib/rsvp/rsvpList'
import { sectionFactsOf } from './useEventPage'
import { useMediaQuery } from '../print/useMediaQuery'
import { RailLabel } from './RailLabel'
import {
  isGroupOpen,
  readGroupChoices,
  totalWaiting,
  waitingIn,
  writeGroupChoices,
  type GroupChoices,
  type Waiting,
} from './menuGroups'
import { RAIL_QUERY, railLabelProps } from './railLabelProps'
import styles from './EventNav.module.css'

type NavEvent = Pick<
  EventDto,
  'slug' | 'name' | 'status' | 'role' | 'pendingCount' | 'unseenRsvps' | 'settings' | 'reveal'
>

/**
 * One entry of the menu: a page under the layout, the console, or the wall in a new tab.
 *
 * The queue's entry carries the number of photos waiting, the guestbook's the messages: read out
 * with the entry ("Modération, 3 photos en attente"), not as a lone number after it.
 */
export function SectionLink({
  event,
  section,
  className,
  hint,
  prepared = false,
  messages = 0,
}: {
  readonly event: NavEvent
  readonly section: EventSection
  readonly className?: string | undefined
  /** The line under the name, on the moments' pages. */
  readonly hint?: string | undefined
  /** The line of the list this entry leads to is done: a quiet tick (spec 41). */
  readonly prepared?: boolean
  /** Guestbook messages waiting for a decision, carried by the guestbook's entry. */
  readonly messages?: number
}) {
  const t = useTranslations()
  const name = t.eventMenu.sections[section]
  const pending = section === 'moderation' ? event.pendingCount : 0
  // The replies' entry carries how many guests' replies the host has not seen (spec 30).
  const unseen = section === 'rsvps' ? (event.unseenRsvps ?? 0) : 0
  const waiting = section === 'guestbook' ? messages : 0
  const count = pending + unseen + waiting
  const countSentence =
    section === 'rsvps'
      ? unseenLabel(unseen, t.rsvp.list)
      : section === 'guestbook'
        ? t.moderation.messagesPendingAnnounce(waiting)
        : t.moderation.pending(pending)
  // The guided tour's « two gestures of the day » light these two entries when the home page has
  // no tile for them (before the evening).
  const tour = section === 'moderation' ? 'moderate' : section === 'wall' ? 'wall' : undefined
  // What the folded rail's label says beside the glyph: the badge's sentence, else « fait », else
  // that the screen opens in a new tab.
  const label =
    count > 0
      ? railLabelProps(name, countSentence, 'warning')
      : prepared
        ? railLabelProps(name, t.eventMenu.prepared, 'success')
        : SECTION_KIND[section] === 'wall'
          ? railLabelProps(name, t.eventMenu.newTab)
          : railLabelProps(name)
  const body = (
    <>
      <EventActionIcon glyph={SECTION_GLYPH[section]} className={styles['glyph']} />
      <span className={styles['text']}>
        <span className={styles['name']}>{name}</span>
        {hint === undefined ? null : <span className={styles['hint']}>{hint}</span>}
      </span>
      {prepared ? (
        <>
          <span className={styles['tick']} aria-hidden="true">
            ✓
          </span>
          <VisuallyHidden>{`, ${t.eventMenu.prepared}`}</VisuallyHidden>
        </>
      ) : null}
      {count > 0 ? (
        <>
          <span className={styles['count']} aria-hidden="true">
            {count}
          </span>
          <VisuallyHidden>{`, ${countSentence}`}</VisuallyHidden>
        </>
      ) : null}
      {SECTION_KIND[section] === 'wall' ? (
        <>
          <EventActionIcon glyph="external" className={styles['external']} />
          <VisuallyHidden>{t.eventMenu.newTab}</VisuallyHidden>
        </>
      ) : null}
    </>
  )

  if (SECTION_KIND[section] === 'wall') {
    return (
      <a
        className={cx(styles['entry'], className)}
        href={sectionHref(event.slug, section)}
        target="_blank"
        rel="noopener"
        data-tour={tour}
        {...label}
      >
        {body}
      </a>
    )
  }
  return (
    <NavLink
      className={({ isActive }) => cx(styles['entry'], className, isActive && styles['active'])}
      to={sectionHref(event.slug, section)}
      data-tour={tour}
      {...label}
    >
      {body}
    </NavLink>
  )
}

/**
 * The menu beside every page of an event, on a laptop (surface: the host and the moderator).
 *
 * The way back to the list, the event's name and status, the home page, then the three moments
 * with the one the event is in marked « maintenant », then the settings apart. A moment's title is
 * a button: the moment the event is in and the one of the page on screen are open, the others are
 * folded with what waits in them on their title (spec 54, `menuGroups.ts`). Below 64rem it folds
 * to its glyphs, every moment open (the names stay, for a screen reader and in `RailLabel` beside
 * a glyph), and below 48rem the phone's tab bar takes over (`EventTabBar`). The workshops have no
 * column: they open this same menu from a button, over the page (`EventMenuButton`).
 */
export function EventNav({
  event,
  inDrawer = false,
  preparation = null,
  messages = 0,
  touring = false,
}: {
  readonly event: NavEvent
  /** The owner's checklist of a draft: the count on « Préparer » and the ticks. `null` shows neither. */
  readonly preparation?: PreparationDto | null
  /** Drawn in the workshop's « Menu » panel rather than as a column: never the rail. */
  readonly inDrawer?: boolean
  /** Guestbook messages waiting for a decision. */
  readonly messages?: number
  /** The guided tour is open: the evening's entries it lights must be on screen. */
  readonly touring?: boolean
}) {
  const t = useTranslations()
  const menu = eventMenu(sectionFactsOf(event))
  const base = eventBase(event.slug)
  const { pathname } = useLocation()
  const id = useId()
  // A callback ref kept in state: `RailLabel` listens on the element as soon as it exists.
  const [navElement, setNavElement] = useState<HTMLElement | null>(null)
  const narrow = useMediaQuery(RAIL_QUERY)
  // The rail has no room for a title to press: it keeps every entry.
  const collapsible = inDrawer || !narrow
  const [choices, setChoices] = useState<GroupChoices>(() => readGroupChoices(event.slug))
  const here = momentOfPath(event.slug, pathname)
  const pageMoment = here === 'home' ? null : here
  // The page on which the host closed its own moment: the next page shows its entry again.
  const [closedOn, setClosedOn] = useState<string | null>(null)
  if (closedOn !== null && closedOn !== pathname) setClosedOn(null)
  const waiting: Waiting = {
    photos: event.pendingCount,
    messages,
    replies: event.unseenRsvps ?? 0,
  }
  const ticked = (section: EventSection): boolean =>
    preparation !== null && sectionPrepared(preparation, section)
  const prepCount =
    preparation === null
      ? null
      : t.preparation.count(preparation.doneCount, preparation.requiredCount)

  return (
    // `data-tour`: the guided tour's last region before the replay ("Tout le reste est ici").
    <nav
      ref={setNavElement}
      className={cx(styles['nav'], inDrawer && styles['inDrawer'])}
      aria-label={t.eventMenu.label}
      data-tour={inDrawer ? undefined : 'overview'}
    >
      <RailLabel nav={navElement} enabled={!inDrawer && narrow} />
      <Link className={styles['back']} to="/admin" {...railLabelProps(t.admin.events)}>
        <span aria-hidden="true">←</span>
        <span className={styles['backText']}>{t.admin.events}</span>
      </Link>
      <div className={styles['event']}>
        <p className={styles['eventName']}>{event.name}</p>
        <EventStatusBadge status={event.status} />
      </div>

      <ul className={styles['list']}>
        <li>
          <NavLink
            end
            to={base}
            {...railLabelProps(t.eventMenu.home)}
            className={({ isActive }) => cx(styles['entry'], isActive && styles['active'])}
          >
            <EventActionIcon glyph="home" className={styles['glyph']} />
            <span className={styles['text']}>
              <span className={styles['name']}>{t.eventMenu.home}</span>
            </span>
          </NavLink>
        </li>
      </ul>

      {menu.map((group) => {
        const touringHere = touring && group.moment === 'during'
        const open =
          !collapsible ||
          touringHere ||
          isGroupOpen(group, pageMoment, choices[group.moment], closedOn === pathname)
        const listId = `${id}-${group.moment}`
        const toggle = () => {
          const next = { ...choices, [group.moment]: !open }
          setChoices(next)
          writeGroupChoices(event.slug, next)
          if (group.moment === pageMoment) setClosedOn(open ? pathname : null)
        }
        const toggleProps = {
          type: 'button' as const,
          'aria-expanded': open,
          'aria-controls': listId,
          onClick: toggle,
        }
        const linked = group.moment === 'before' && prepCount !== null
        const title = t.eventMenu.moments[group.moment]
        const now = group.current ? (
          <span className={styles['now']}>{t.eventMenu.current}</span>
        ) : null
        const hidden = waitingIn(group.sections, waiting)
        const sum = totalWaiting(hidden)
        const waits =
          open || sum === 0 ? null : (
            <>
              <span className={styles['count']} aria-hidden="true">
                {sum}
              </span>
              <VisuallyHidden>
                {[
                  hidden.photos > 0 ? t.moderation.pending(hidden.photos) : null,
                  hidden.messages > 0
                    ? t.moderation.messagesPendingAnnounce(hidden.messages)
                    : null,
                  hidden.replies > 0 ? unseenLabel(hidden.replies, t.rsvp.list) : null,
                ]
                  .filter((sentence) => sentence !== null)
                  .map((sentence) => `, ${sentence}`)
                  .join('')}
              </VisuallyHidden>
            </>
          )
        const chevron = (
          <span className={cx(styles['chevron'], open && styles['chevronOpen'])} aria-hidden="true">
            ›
          </span>
        )
        return (
          <div key={group.moment} className={styles['group']}>
            <p className={styles['groupLabel']}>
              {linked ? (
                // « Préparer » is the list itself (spec 41): a link, the count in plain grey beside
                // it, and the chevron is the button that folds the moment.
                <>
                  <Link
                    className={styles['groupLink']}
                    to={`${base}/before`}
                    aria-current={pathname === `${base}/before` ? 'page' : undefined}
                  >
                    {title}
                  </Link>
                  <span className={styles['prepCount']}>{prepCount}</span>
                  {now}
                  {collapsible ? (
                    <button {...toggleProps} className={styles['fold']} aria-label={title}>
                      {waits}
                      {chevron}
                    </button>
                  ) : null}
                </>
              ) : collapsible ? (
                <button {...toggleProps} className={styles['groupToggle']}>
                  <span className={styles['groupTitle']}>{title}</span>
                  {now}
                  {waits}
                  {chevron}
                </button>
              ) : (
                <>
                  <span>{title}</span>
                  {now}
                </>
              )}
            </p>
            <ul id={listId} className={styles['list']} aria-label={title} hidden={!open}>
              {linked ? (
                // The folded rail has no room for the label: the list's own icon leads the group.
                <li className={styles['railOnly']}>
                  <NavLink
                    end
                    to={`${base}/before`}
                    className={({ isActive }) => cx(styles['entry'], isActive && styles['active'])}
                    aria-label={`${t.eventMenu.moments.before}, ${prepCount}`}
                    {...railLabelProps(t.eventMenu.moments.before, prepCount)}
                  >
                    <EventActionIcon glyph={MOMENT_GLYPH.before} className={styles['glyph']} />
                  </NavLink>
                </li>
              ) : null}
              {group.sections.map((section) => (
                <li key={section}>
                  <SectionLink
                    event={event}
                    section={section}
                    prepared={ticked(section)}
                    messages={messages}
                  />
                </li>
              ))}
            </ul>
          </div>
        )
      })}

      {hasSettings(event.role) ? (
        <ul className={cx(styles['list'], styles['foot'])}>
          <li>
            <SectionLink event={event} section="settings" prepared={ticked('settings')} />
          </li>
        </ul>
      ) : null}
    </nav>
  )
}

/** The moment a page belongs to: its section's, or the moment's own page. */
const momentOfPath = (slug: string, pathname: string): EventMoment | 'home' | null => {
  const base = eventBase(slug)
  if (pathname === base || pathname === `${base}/`) return 'home'
  const rest = pathname.slice(base.length + 1).split('/')[0] ?? ''
  for (const moment of ['before', 'during', 'after'] as const) {
    if (rest === MOMENT_PATH[moment]) return moment
  }
  for (const [section, path] of Object.entries(SECTION_PATH)) {
    if (path === rest && section !== 'settings' && section !== 'moderation') {
      return SECTION_MOMENT[section as Exclude<EventSection, 'settings' | 'wall'>]
    }
  }
  return null
}

/**
 * The phone's way around an event: four tabs at the bottom of the screen, under the thumb.
 *
 * Home, then the three moments; each moment's tab opens the list of its pages, and stays lit on
 * every one of them. The evening's tab carries the photos waiting, because on a phone during the
 * party that is the one number that matters. Hidden from 48rem up, where the menu is on the side.
 */
export function EventTabBar({
  event,
  besideTools = false,
  preparation = null,
}: {
  readonly event: NavEvent
  /** The owner's checklist of a draft: « 3/6 » on the « Préparer » tab. */
  readonly preparation?: PreparationDto | null
  /** The page has its own bar of tools at the bottom of a phone: the tab bar steps aside there. */
  readonly besideTools?: boolean
}) {
  const t = useTranslations()
  const { pathname } = useLocation()
  const base = eventBase(event.slug)
  const here = momentOfPath(event.slug, pathname)
  const now = momentOf(event.status)
  const pending = event.pendingCount

  // `data-tour`: the guided tour's phone stops light the three moments' tabs, and the evening's alone.
  const tourOf = (key: EventMoment | 'home') =>
    key === 'home' ? undefined : key === 'during' ? 'tabMoments tabDuring' : 'tabMoments'
  const tab = (key: EventMoment | 'home', to: string, glyph: EventActionGlyph, label: string) => {
    const current = here === key
    // The moment's own list is the page; a page inside the moment only belongs to it.
    const exact = pathname === to || pathname === `${to}/`
    return (
      <li key={key}>
        <Link
          to={to}
          className={cx(styles['tab'], current && styles['tabActive'])}
          aria-current={current ? (exact ? 'page' : 'true') : undefined}
          data-tour={tourOf(key)}
        >
          <span className={styles['tabGlyph']}>
            <EventActionIcon glyph={glyph} />
            {key === 'during' && pending > 0 ? (
              <span className={styles['tabCount']} aria-hidden="true">
                {pending}
              </span>
            ) : null}
            {key !== 'home' && key === now ? (
              <span className={styles['tabNow']} aria-hidden="true" />
            ) : null}
          </span>
          <span className={styles['tabLabel']}>{label}</span>
          {key === 'before' && preparation !== null ? (
            <>
              <span className={styles['tabProgress']} aria-hidden="true">
                {`${preparation.doneCount}/${preparation.requiredCount}`}
              </span>
              <VisuallyHidden>
                {`, ${t.preparation.count(preparation.doneCount, preparation.requiredCount)}`}
              </VisuallyHidden>
            </>
          ) : null}
          {key === 'during' && pending > 0 ? (
            <VisuallyHidden>{`, ${t.moderation.pending(pending)}`}</VisuallyHidden>
          ) : null}
          {key !== 'home' && key === now ? (
            <VisuallyHidden>{`, ${t.eventMenu.current}`}</VisuallyHidden>
          ) : null}
        </Link>
      </li>
    )
  }

  return (
    <nav
      className={cx(styles['tabBar'], besideTools && styles['besideTools'])}
      aria-label={t.eventMenu.tabBar}
    >
      <ul className={styles['tabs']}>
        {tab('home', base, 'home', t.eventMenu.home)}
        {(['before', 'during', 'after'] as const).map((moment) =>
          tab(
            moment,
            `${base}/${MOMENT_PATH[moment]}`,
            MOMENT_GLYPH[moment],
            t.eventMenu.momentsShort[moment],
          ),
        )}
      </ul>
    </nav>
  )
}
