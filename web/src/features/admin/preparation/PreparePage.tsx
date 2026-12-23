import { useState } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../../design-system/classNames'
import { Button } from '../../../design-system/components/Button'
import { Notice } from '../../../design-system/components/Notice'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import type { EventDto, PreparationDto, PreparationItemDto } from '../../../lib/api/dto'
import { formatDayMonth, formatEventStart } from '../../../lib/format'
import { eveningZone } from '../../../lib/invite/timeZones'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useServerNow } from '../../../lib/useServerNow'
import { EventActionIcon } from '../components/EventActionIcon'
import { usePreparation, type PreparationController } from '../hooks/usePreparation'
import { SectionLink } from '../eventLayout/EventNav'
import { useEventPage } from '../eventLayout/useEventPage'
import { PreparationBar } from './PreparationBar'
import { lineSentence } from './preparationSentences'
import {
  LINE_GLYPH,
  LINE_PATH,
  canUndoDecline,
  cellsOf,
  daysUntil,
  isAgreement,
  isPartial,
} from './preparationView'
import styles from './PreparePage.module.css'

/** The pages that belong to no line of the list: the way in for the guests, the ideas of photos, the settings. */
const OTHER_PAGES = ['access', 'missions', 'settings'] as const

/**
 * « Préparer » as the list (spec 41, surface: the owner, laptop and phone): the three times of the evening
 * with their lines, each saying what was chosen or why it matters, and the one action that goes with it.
 *
 * While the event is a draft the list is the menu's own entry and carries the host's agreements. Once the doors
 * are open it stays readable (what was done, and when) with the agreements gone and the rehearsal still there.
 * Everything that is ticked, counted or advised comes from the server; folding what is done is this page's own.
 */
export function PreparePage() {
  const t = useTranslations()
  const { event, preparation, offsetMs } = useEventPage()
  const live = event.status === 'live'
  // A draft's list is the layout's (the menu reads it too); an open event asks for its own, read only.
  const own = usePreparation(event.slug, live)
  const controller = live ? own : preparation
  const [folded, setFolded] = useState(false)

  const { data } = controller
  if (data === null) {
    return (
      <div className={styles['page']}>
        <h1 className={styles['title']}>{t.preparation.title}</h1>
        {controller.error === null ? (
          <p className={styles['loading']} role="status">
            {t.preparation.loading}
          </p>
        ) : (
          <Notice tone="danger" variant="boxed">
            {controller.error}
          </Notice>
        )}
      </div>
    )
  }

  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <h1 className={styles['title']}>{t.preparation.title}</h1>
        <p className={styles['intro']}>{t.preparation.pageIntro}</p>
      </header>

      {live ? (
        <div className={styles['liveNote']}>
          <p>{t.preparation.liveNote}</p>
          <Link className={styles['testLink']} to={`/admin/events/${event.slug}/test`}>
            {t.preparation.testLink}
          </Link>
        </div>
      ) : (
        <Progress data={data} event={event} offsetMs={offsetMs} />
      )}

      {controller.error === null ? null : (
        <Notice tone="danger" role="alert" variant="boxed">
          {controller.error}
        </Notice>
      )}

      {data.groups.map((group) => (
        <GroupCard
          key={group.key}
          data={data}
          group={group}
          controller={controller}
          folded={folded}
          readOnly={live}
          facts={{
            startsAt: event.startsAt,
            startTimeKnown: event.startTimeKnown,
            timeZone: event.timeZone,
            moderation: event.settings.moderation,
            ambiance: event.settings.theme.ambiance,
          }}
          slug={event.slug}
        />
      ))}

      <section className={styles['others']} aria-labelledby="prepare-others">
        <h2 id="prepare-others" className={styles['groupTitle']}>
          {t.preparation.others}
        </h2>
        <ul className={styles['otherList']}>
          {OTHER_PAGES.map((section) => (
            <li key={section}>
              <SectionLink
                event={event}
                section={section}
                hint={t.eventMenu.hints[section]}
                className={styles['otherRow']}
              />
            </li>
          ))}
        </ul>
      </section>

      <p className={styles['foot']}>
        <Button size="sm" variant="ghost" onClick={() => setFolded((was) => !was)}>
          {folded ? t.preparation.unfold : t.preparation.fold}
        </Button>
      </p>
    </div>
  )
}

/** The bar, "3 sur 6", and the evening's date with how far it is when there is one. */
function Progress({
  data,
  event,
  offsetMs,
}: {
  readonly data: PreparationDto
  readonly event: Pick<EventDto, 'startsAt' | 'startTimeKnown' | 'timeZone'>
  readonly offsetMs: number
}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const nowMs = useServerNow(offsetMs)
  const { startsAt, startTimeKnown } = event
  const zone = eveningZone(event.timeZone)
  const when = startsAt === null ? null : formatEventStart(startsAt, locale, zone, startTimeKnown)
  const days = startsAt === null ? null : daysUntil(startsAt, nowMs, zone)
  const where =
    when === null
      ? null
      : days === null || days < 0
        ? when
        : `${when}, ${t.preparation.daysUntil(days)}`

  return (
    <div className={styles['progress']}>
      <PreparationBar cells={cellsOf(data)} />
      <span className={styles['count']}>
        {t.preparation.count(data.doneCount, data.requiredCount)}
        {where === null ? null : <small> · {where}</small>}
      </span>
    </div>
  )
}

function GroupCard({
  data,
  group,
  controller,
  folded,
  readOnly,
  facts,
  slug,
}: {
  readonly data: PreparationDto
  readonly group: PreparationDto['groups'][number]
  readonly controller: PreparationController
  readonly folded: boolean
  readonly readOnly: boolean
  readonly facts: Parameters<typeof lineSentence>[2]
  readonly slug: string
}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const lines = data.items.filter((item) => item.group === group.key && item.state !== 'hidden')
  if (lines.length === 0) return null
  const allDone = lines.every((line) => line.state === 'done')
  const advised =
    group.advisedFrom === null || group.advisedNow
      ? null
      : formatDayMonth(group.advisedFrom, locale)
  const mention = allDone
    ? t.preparation.groupDone
    : group.advisedNow
      ? t.preparation.groupNow
      : advised === null
        ? null
        : t.preparation.from(advised)
  const shown = folded ? lines.filter((line) => line.state !== 'done') : lines

  return (
    <section className={styles['group']} data-group={group.key} data-now={group.advisedNow}>
      <header className={styles['groupHead']}>
        <h2 className={styles['groupTitle']}>{t.preparation.groups[group.key]}</h2>
        {mention === null ? null : (
          <span className={cx(styles['mention'], group.advisedNow && !allDone && styles['now'])}>
            {mention}
          </span>
        )}
      </header>
      {shown.length === 0 ? null : (
        <ul className={styles['lines']}>
          {shown.map((item) => (
            <Line
              key={item.key}
              data={data}
              item={item}
              controller={controller}
              readOnly={readOnly}
              facts={facts}
              slug={slug}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function Line({
  data,
  item,
  controller,
  readOnly,
  facts,
  slug,
}: {
  readonly data: PreparationDto
  readonly item: PreparationItemDto
  readonly controller: PreparationController
  readonly readOnly: boolean
  readonly facts: Parameters<typeof lineSentence>[2]
  readonly slug: string
}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const key = item.key
  const done = item.state === 'done'
  const to = `/admin/events/${slug}/${LINE_PATH[key]}`
  const words = {
    appearance: t.preparation.keepAppearance,
    moderation: t.preparation.keepModeration,
    invitations: t.preparation.noInvitation,
  } as const
  const next = data.nextKey === key
  const wallOpen = item.wallSeenAt != null || done
  const goWord = isPartial(item) ? t.preparation.resume : t.preparation.go[key]

  return (
    <li className={styles['line']} data-key={key} data-state={item.state} data-next={next}>
      <span className={styles['box']} aria-hidden="true">
        {done ? '✓' : ''}
      </span>
      <span className={styles['icon']}>
        <EventActionIcon glyph={LINE_GLYPH[key]} />
      </span>
      <div className={styles['body']}>
        <p className={styles['label']}>
          {t.preparation.lines[key]}
          {done ? <VisuallyHidden>{`, ${t.eventMenu.prepared}`}</VisuallyHidden> : null}
          {item.optional ? (
            <span className={styles['optional']}>{t.preparation.optional}</span>
          ) : null}
        </p>
        <p className={styles['sentence']}>{lineSentence(item, data, facts, t, locale)}</p>
        {key === 'rehearsal' ? (
          <p className={styles['chips']}>
            <span className={styles['chip']} data-done={wallOpen}>
              {wallOpen ? '✓ ' : '○ '}
              {wallOpen ? t.preparation.chips.wallOpen : t.preparation.chips.wallNotYet}
            </span>
            <span className={styles['chip']} data-done={done}>
              {done ? '✓ ' : '○ '}
              {done ? t.preparation.chips.photoSeen : t.preparation.chips.photoNotYet}
            </span>
          </p>
        ) : null}
      </div>
      <div className={styles['actions']}>
        {readOnly ? null : (
          <>
            {item.state === 'todo' && isAgreement(key) ? (
              <Button
                size="sm"
                variant="ghost"
                loading={controller.isPending(key)}
                onClick={() => void controller.acknowledge(key)}
              >
                {words[key]}
              </Button>
            ) : null}
            {key === 'invitations' && canUndoDecline(data) ? (
              <Button
                size="sm"
                variant="ghost"
                loading={controller.isPending('invitations')}
                onClick={() => void controller.retract('invitations')}
              >
                {t.preparation.undo}
              </Button>
            ) : null}
          </>
        )}
        <Link className={!done && next ? styles['goPrimary'] : styles['go']} to={to}>
          {done ? t.preparation.edit : goWord}
          <VisuallyHidden> {t.preparation.lines[key]}</VisuallyHidden>
        </Link>
      </div>
    </li>
  )
}
