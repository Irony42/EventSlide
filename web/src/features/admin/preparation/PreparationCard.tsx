import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Notice } from '../../../design-system/components/Notice'
import type { PreparationItemDto, PreparationKey } from '../../../lib/api/dto'
import { formatDateTime } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import type { PreparationController } from '../hooks/usePreparation'
import styles from './PreparationCard.module.css'

export interface PreparationCardProps {
  readonly slug: string
  readonly controller: PreparationController
  /** The one line that is not a page: "Inviter un modérateur" opens the moderators' panel. */
  readonly onOpenModerators: () => void
  /** The event has no logo yet and the reader can send one: the appearance line says so, with the way there. */
  readonly asksForLogo?: boolean
}

/**
 * The checklist of a draft (spec 38, surface: the owner, on a laptop and on a phone).
 *
 * **It replaces the list of links that had no boxes**, in the same place: a box per line, ticked only
 * from what the server saw, with the date in words ("Fait le 02/12 à 18 h 40"), the link to where the
 * thing is done, and for two lines a named agreement ("Garder celle-ci", "Garder ce réglage"). Folded
 * by the server once the essentials are done or the start time has passed; hidden on request, and
 * brought back from the page's header. It never disturbs: nothing here opens, sends or flashes.
 */
export function PreparationCard({
  slug,
  controller,
  onOpenModerators,
  asksForLogo = false,
}: PreparationCardProps) {
  const t = useTranslations()
  const headingId = useId()
  const { data } = controller
  // The reader may unfold a folded card without writing anything: "Revoir la liste".
  const [unfolded, setUnfolded] = useState(false)

  // The card that holds this decides what to draw before the first answer (a placeholder) and after a failed
  // read (the old links): nothing here.
  if (data === null) return null
  // Hidden by the host: the page's header carries the way back.
  if (data.dismissed) return null

  const shown = data.items.filter((item) => item.state !== 'hidden')
  const remaining = data.requiredCount - data.doneCount

  if (data.collapsed && !unfolded) {
    return (
      <p className={styles['folded']} data-testid="preparation-folded">
        {data.allDone ? (
          <>
            <span className={styles['foldedBox']} aria-hidden="true">
              ✓
            </span>
            <span>{t.preparation.allReady}</span>
          </>
        ) : (
          <span>{t.preparation.remaining(remaining)}</span>
        )}
        <Button size="sm" variant="ghost" onClick={() => setUnfolded(true)}>
          {t.preparation.review}
        </Button>
      </p>
    )
  }

  return (
    <div className={styles['wrap']} data-tour="preparation">
      <div className={styles['head']}>
        <h3 id={headingId} className={styles['heading']}>
          {t.preparation.title}
        </h3>
        <span className={styles['count']}>
          {t.preparation.count(data.doneCount, data.requiredCount)}
        </span>
      </div>

      <ol className={styles['list']} aria-labelledby={headingId}>
        {shown.map((item) => (
          <PreparationLine
            key={item.key}
            item={item}
            slug={slug}
            controller={controller}
            onOpenModerators={onOpenModerators}
            asksForLogo={asksForLogo}
          />
        ))}
      </ol>

      {controller.error === null ? null : (
        <Notice tone="danger" role="alert" variant="boxed">
          {controller.error}
        </Notice>
      )}

      <div className={styles['foot']}>
        <Button
          size="sm"
          variant="ghost"
          loading={controller.isPending('dismiss')}
          onClick={() => void controller.dismiss()}
        >
          {t.preparation.hide}
        </Button>
        {data.collapsed ? (
          <Button size="sm" variant="ghost" onClick={() => setUnfolded(false)}>
            {t.preparation.fold}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/** One line: its box, its label as the link to where it is done, its state in words, its agreement. */
function PreparationLine({
  item,
  slug,
  controller,
  onOpenModerators,
  asksForLogo,
}: {
  readonly asksForLogo: boolean
  readonly item: PreparationItemDto
  readonly slug: string
  readonly controller: PreparationController
  readonly onOpenModerators: () => void
}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const done = item.state === 'done'
  const base = `/admin/events/${slug}`
  const label = t.preparation.lines[item.key]

  const when = item.doneAt === null ? null : (formatDateTime(item.doneAt, locale) ?? item.doneAt)
  // The wall's facts are the server's observation of a request, not of a pair of eyes: said as what was
  // shown, never as "seen".
  const doneOn = item.key === 'rehearsal' ? t.preparation.testShownOn : t.preparation.doneOn
  const status = done ? (when === null ? t.preparation.done : doneOn(when)) : t.preparation.todo

  return (
    <li className={styles['item']} data-state={item.state} data-key={item.key}>
      <span className={styles['box']} aria-hidden="true">
        {done ? '✓' : ''}
      </span>
      <div className={styles['body']}>
        <span className={styles['label']}>
          {where(item.key, base, label, onOpenModerators)}
          {item.optional ? (
            <span className={styles['optional']}>{t.preparation.optional}</span>
          ) : null}
        </span>
        <span className={styles['status']}>{status}</span>
        {item.key === 'appearance' && asksForLogo ? (
          <span className={styles['status']}>
            <Link to={`${base}/appearance`}>{t.admin.nowDraftLogo}</Link>
          </span>
        ) : null}
      </div>
      {agreementOf(item, controller, {
        appearance: t.preparation.keepAppearance,
        moderation: t.preparation.keepModeration,
        invitations: t.preparation.noInvitation,
      })}
    </li>
  )
}

/** Where a line leads: a page, or the moderators' panel. */
function where(
  key: PreparationKey,
  base: string,
  label: string,
  onOpenModerators: () => void,
): ReactNode {
  switch (key) {
    case 'schedule':
    case 'moderation':
      return <Link to={`${base}/settings`}>{label}</Link>
    case 'appearance':
      return <Link to={`${base}/appearance`}>{label}</Link>
    case 'invitations':
      return <Link to={`${base}/invitations`}>{label}</Link>
    case 'rsvps':
      return <Link to={`${base}/rsvps`}>{label}</Link>
    case 'print':
      return <Link to={`${base}/print`}>{label}</Link>
    // A draft's wall is served only while a rehearsal is open: the line leads to the guide, whose first step
    // opens the wall.
    case 'rehearsal':
      return <Link to={`${base}/test`}>{label}</Link>
    case 'moderator':
      return (
        <button type="button" className={styles['linkButton']} onClick={onOpenModerators}>
          {label}
        </button>
      )
  }
}

/** The host's own word, for the two lines whose default can be the right choice. */
function agreementOf(
  item: PreparationItemDto,
  controller: PreparationController,
  words: Readonly<Record<'appearance' | 'moderation' | 'invitations', string>>,
): ReactNode {
  if (item.state !== 'todo') return null
  const key =
    item.key === 'appearance' || item.key === 'moderation' || item.key === 'invitations'
      ? item.key
      : null
  if (key === null) return null
  return (
    <div className={styles['actions']}>
      <Button
        size="sm"
        variant="secondary"
        loading={controller.isPending(key)}
        onClick={() => void controller.acknowledge(key)}
      >
        {words[key]}
      </Button>
    </div>
  )
}
