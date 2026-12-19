import { useId, useState } from 'react'
import { cx } from '../../../design-system/classNames'
import { Textarea } from '../../../design-system/components/Textarea'
import type { BookCaptionEdit } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './BookCaptionField.module.css'

/** The longest caption the book takes (the server's `BOOK_EDIT_LIMITS.caption`). */
export const BOOK_CAPTION_MAX = 140

type Choice = 'guest' | 'none' | 'own'
export type CaptionFit = 'ok' | 'smaller' | 'overflow'

const choiceOf = (edit: BookCaptionEdit | undefined): Choice =>
  edit === undefined ? 'guest' : edit.mode === 'hidden' ? 'none' : 'own'

const lengthOf = (text: string): number => Array.from(text).length

export interface BookCaptionFieldProps {
  /** What the guest wrote, as written: shown to the host, never copied into the draft. */
  readonly guestCaption: string | null
  readonly guestName: string
  /** The host's choice, absent while the book prints the guest's own. */
  readonly edit: BookCaptionEdit | undefined
  /** What the measurer says of the host's own words (a key absent fits). */
  readonly fit: CaptionFit | undefined
  readonly busy: boolean
  /** A choice between the three states: one operation at once (`null`: the guest's again). */
  readonly onChoose: (caption: BookCaptionEdit | null) => void
  /** The host's own words, as typed: written when the typing pauses. */
  readonly onType: (text: string) => void
  /** The host left the field: whatever is waiting is written now. */
  /** What was typed is not to be written (another choice, an empty or too long field). */
  readonly onCancel: () => void
  readonly onFlush: () => void
  /** The heading is already said by the row it sits in (the list of captions): kept for screen readers only. */
  readonly quiet?: boolean
}

/**
 * « Légende dans le livre » (spec 47, §4.3): the guest's caption, none, or the host's own. The host's own is
 * pre-filled with the guest's as a starting point, in the field only; the guest's text itself is never
 * rewritten. A caption too long for its place is shown at once, in red, and the book cannot be validated with it.
 */
export function BookCaptionField(props: BookCaptionFieldProps) {
  const { guestCaption, guestName, edit, fit, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const uid = useId()
  const titleId = `${uid}-title`
  const textId = `${uid}-text`
  const stateId = `${uid}-state`
  const [choice, setChoice] = useState<Choice>(choiceOf(edit))
  const [text, setText] = useState(edit?.mode === 'own' ? edit.text : (guestCaption ?? ''))
  const [typing, setTyping] = useState(false)

  // An undo, a redo or another screen changed the host's choice: the field follows (not while the host types).
  const editMode = edit?.mode
  const editText = edit?.mode === 'own' ? edit.text : null
  const signature = `${editMode ?? ''}|${editText ?? ''}`
  const [seen, setSeen] = useState(signature)
  if (seen !== signature && !typing) {
    setSeen(signature)
    setChoice(editMode === undefined ? 'guest' : editMode === 'hidden' ? 'none' : 'own')
    if (editText !== null) setText(editText)
  }

  const used = lengthOf(text)
  const over = choice === 'own' && used > BOOK_CAPTION_MAX
  const state: CaptionFit | null =
    choice !== 'own' || text.trim() === '' ? null : over ? 'overflow' : (fit ?? 'ok')
  const names = guestCaption !== null && guestCaption !== ''

  const choose = (next: Choice): void => {
    if (next === choice || busy) return
    setChoice(next)
    if (next !== 'own') props.onCancel()
    if (next === 'guest') props.onChoose(null)
    else if (next === 'none') props.onChoose({ mode: 'hidden' })
    else if (text.trim() !== '' && used <= BOOK_CAPTION_MAX) props.onChoose({ mode: 'own', text })
  }

  const options: readonly (readonly [Choice, string])[] = [
    ...(names || choice !== 'guest' ? ([['guest', e.captionGuest(guestName)]] as const) : []),
    ['none', e.captionNone],
    ['own', e.captionOwn],
  ]

  return (
    <section className={styles['caption']} aria-labelledby={titleId}>
      <h3 id={titleId} className={cx(styles['heading'], props.quiet === true && styles['quiet'])}>
        {e.captionHeading}
      </h3>
      <div className={styles['choices']} role="group" aria-label={e.captionHeading}>
        {options.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={styles['choice']}
            aria-pressed={choice === id}
            disabled={busy}
            onClick={() => choose(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {choice === 'guest' && names ? <p className={styles['guest']}>{guestCaption}</p> : null}
      {choice === 'own' ? (
        <div className={styles['own']}>
          <label className={styles['label']} htmlFor={textId}>
            {e.captionYours}
          </label>
          <Textarea
            id={textId}
            value={text}
            maxLength={BOOK_CAPTION_MAX}
            aria-invalid={over || fit === 'overflow'}
            aria-describedby={stateId}
            onFocus={() => {
              setTyping(true)
            }}
            onChange={(event) => {
              const next = event.target.value
              setText(next)
              if (next.trim() !== '' && lengthOf(next) <= BOOK_CAPTION_MAX) props.onType(next)
              else props.onCancel()
            }}
            onBlur={() => {
              setTyping(false)
              props.onFlush()
            }}
          />
          <div className={styles['meter']}>
            <span
              id={stateId}
              role="status"
              className={cx(styles['fit'], state !== null && styles[state])}
            >
              {state === null
                ? ''
                : state === 'overflow'
                  ? e.captionFitOver
                  : state === 'smaller'
                    ? e.captionFitSmaller
                    : e.captionFitOk}
            </span>
            <span className={cx(styles['count'], over && styles['overflow'])}>
              {e.captionCount(used, BOOK_CAPTION_MAX)}
            </span>
          </div>
          {state === 'overflow' ? <p className={styles['hint']}>{e.captionOverHint}</p> : null}
        </div>
      ) : null}
    </section>
  )
}
