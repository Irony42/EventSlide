import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Field } from '../../../design-system/components/Field'
import { Notice } from '../../../design-system/components/Notice'
import { SelectField } from '../../../design-system/components/SelectField'
import { TextInput } from '../../../design-system/components/TextInput'
import { formatDateTime, formatDay } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { timeZoneOptions } from '../../../lib/invite/timeZones'
import { upcomingMoves } from '../eventSchedule'
import { deadlineNote } from '../eveningDateDraft'
import type { EveningDateState } from '../hooks/useEveningDate'
import styles from './EveningDateForm.module.css'

export interface EveningDateFormProps {
  readonly date: EveningDateState
  /** An archived evening is a record, and a moderator reads: the fields are then read-only. */
  readonly disabled: boolean
  /** How the sentence about the reply deadline reaches the replies: a link or a button. */
  readonly repliesDoor: ReactNode
}

/**
 * "Date de la soirée" (spec 54), in the settings and in the invitation: **the same data**, saved by its
 * own button. Before the press it says who will be written to and what will not follow the date.
 *
 * Not a `<form>`: the invitation already is one, and forms do not nest. Enter saves all the same.
 */
export function EveningDateForm({ date, disabled, repliesDoor }: EveningDateFormProps) {
  const t = useTranslations()
  const text = t.eveningDate
  const { locale } = useLocale()
  const [choosingZone, setChoosingZone] = useState(false)
  const { draft, saved, dirty, problem, event } = date
  const actions = useRef<HTMLDivElement>(null)
  // In a narrow scrolling column the sentences and the button can open below the fold, while the
  // rest of the column saves by itself: they are brought into view, the focus left where it is.
  const answered = date.notice !== null
  const repliesRead = date.replies !== null
  useEffect(() => {
    if (dirty) actions.current?.scrollIntoView?.({ block: 'nearest' })
  }, [dirty, answered, repliesRead])

  const errorOf = (field: 'day' | 'time' | 'end'): { error: string } | Record<string, never> =>
    problem?.field === field ? { error: problem.message } : {}

  const onEnter = (pressed: KeyboardEvent<HTMLDivElement>) => {
    if (pressed.key !== 'Enter' || !(pressed.target instanceof HTMLInputElement)) return
    pressed.preventDefault()
    date.save()
  }

  const day = (value: string) => formatDay(`${value}T12:00:00Z`, locale, 'UTC') ?? value
  const moment = (iso: string) => formatDateTime(iso, locale) ?? iso
  const moves = upcomingMoves(event.status, event)
  const note = date.replies === null ? null : deadlineNote(date.replies, draft, saved, date.nowMs)

  /** Who is told, before the press: the server's answer about the date typed. */
  const mailSentence = ((): string | null => {
    if (date.noticeFailed) return text.noticeUnknown
    if (date.notice === null) return null
    const { willMail, reason, sendsAt } = date.notice
    if (reason === null) {
      return sendsAt === null
        ? text.willMail(willMail)
        : text.willMailLater(willMail, moment(sendsAt))
    }
    switch (reason) {
      case 'inviteOff':
        return null
      case 'needsDate':
        return text.removeWhileOn
      case 'cancelled':
        return text.nobody
      case 'past':
        return text.pastDate
      case 'tooClose':
        return text.tooClose
      case 'capReached':
        return text.capReached
      default:
        return text.nobodyPage
    }
  })()
  const willMail = date.notice?.willMail ?? 0

  /** An opening or an end programmed for another day than the evening's: still said after the save. */
  const elsewhere = moves.some(
    (move) =>
      saved.day !== '' && (formatDay(move.at, locale, saved.timeZone) ?? '') !== day(saved.day),
  )

  return (
    <div className={styles['root']} onKeyDown={onEnter}>
      <div className={styles['fields']} data-field="date">
        <Field label={text.dayLabel} {...errorOf('day')}>
          {(control) => (
            <TextInput
              {...control}
              type="date"
              value={draft.day}
              disabled={disabled}
              onChange={(e) => date.change({ day: e.target.value })}
            />
          )}
        </Field>
        <Field label={text.timeLabel} optional {...errorOf('time')}>
          {(control) => (
            <TextInput
              {...control}
              type="time"
              value={draft.time}
              disabled={disabled || draft.day === ''}
              onChange={(e) => date.change({ time: e.target.value })}
            />
          )}
        </Field>
      </div>

      {draft.day !== '' && draft.time !== '' ? (
        <Field label={text.endLabel} optional {...errorOf('end')}>
          {(control) => (
            <TextInput
              {...control}
              type="datetime-local"
              value={draft.end}
              disabled={disabled}
              onChange={(e) => date.change({ end: e.target.value })}
            />
          )}
        </Field>
      ) : null}

      {draft.day === '' ? null : (
        <p className={styles['zone']}>
          {text.zone(draft.timeZone)}
          {disabled ? null : (
            <>
              {'\u00a0·\u00a0'}
              <button
                type="button"
                className={styles['linkButton']}
                aria-expanded={choosingZone}
                onClick={() => setChoosingZone((open) => !open)}
              >
                {text.zoneChange}
              </button>
            </>
          )}
        </p>
      )}
      {choosingZone && draft.day !== '' ? (
        <SelectField
          label={text.zoneLabel}
          hint={text.zoneHint}
          value={draft.timeZone}
          disabled={disabled}
          options={timeZoneOptions(draft.timeZone).map((zone) => ({ value: zone, label: zone }))}
          onChange={(timeZone) => date.change({ timeZone })}
        />
      ) : null}

      {/* Mounted whether or not it holds anything: a live region announces what changes inside it. */}
      <div className={styles['sentences']} aria-live="polite">
        {dirty ? (
          <>
            {mailSentence === null ? null : <p>{mailSentence}</p>}
            {moves.map((move) => (
              <p key={move.kind}>
                {move.kind === 'open'
                  ? text.openStays(moment(move.at))
                  : text.closeStays(moment(move.at))}
              </p>
            ))}
            {note === null || date.replies?.deadline == null ? null : (
              <p>
                {note === 'closed'
                  ? text.deadlineClosed(day(date.replies.deadline))
                  : note === 'after'
                    ? text.deadlineAfter(day(date.replies.deadline))
                    : text.deadlineStays(day(date.replies.deadline))}{' '}
                {repliesDoor}
              </p>
            )}
          </>
        ) : (
          <>
            {date.justSaved ? <p className={styles['saved']}>{text.saved}</p> : null}
            {elsewhere
              ? moves.map((move) => (
                  <p key={move.kind}>
                    {move.kind === 'open'
                      ? text.openStays(moment(move.at))
                      : text.closeStays(moment(move.at))}
                  </p>
                ))
              : null}
          </>
        )}
      </div>

      {problem !== null && problem.field === null ? (
        <Notice tone="danger" role="alert" variant="boxed">
          {problem.message}
        </Notice>
      ) : null}

      {dirty ? (
        <div className={styles['actions']} ref={actions}>
          <Button
            variant="primary"
            // Held while the answer to "who will be told" is on its way, so the words come first.
            disabled={disabled || date.noticeLoading}
            loading={date.saving}
            onClick={date.save}
          >
            {willMail > 0 ? text.saveAndTell(willMail) : text.save}
          </Button>
          <Button variant="ghost" disabled={date.saving} onClick={date.cancel}>
            {t.app.cancel}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
