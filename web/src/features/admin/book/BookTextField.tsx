import { useId, useState } from 'react'
import { cx } from '../../../design-system/classNames'
import { Button } from '../../../design-system/components/Button'
import { TextInput } from '../../../design-system/components/TextInput'
import { Textarea } from '../../../design-system/components/Textarea'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './BookTexts.module.css'

export type TextFit = 'ok' | 'smaller' | 'overflow'
export type TextOrigin = 'auto' | 'programme' | 'host'

export interface BookTextFieldProps {
  readonly label: string
  /** The proof's name of this text (`title`, `chapter:0:title`...): « Modifier ce texte » finds the field by it. */
  readonly textKey?: string
  /** What the host wrote over the automatic text, `null` while the book writes it itself. */
  readonly value: string | null
  /** The automatic text, shown grey in the empty field. */
  readonly auto: string
  readonly max: number
  readonly origin: TextOrigin
  /** What the measurer says of the host's words (a missing entry fits). */
  readonly fit: TextFit | undefined
  readonly multiline?: boolean
  /** A text with no automatic version (dedication, added pages): no pastille, no « Rétablir ». */
  readonly plain?: boolean
  readonly busy: boolean
  /** The text as typed (`null`: emptied, the automatic text is back): written when the typing pauses. */
  readonly onType: (text: string | null) => void
  readonly onFlush: () => void
  /** « Rétablir »: the automatic text at once. */
  readonly onRestore?: () => void
}

const lengthOf = (text: string): number => Array.from(text).length

/**
 * One text of the book (spec 47, §4.2): the automatic one as the placeholder, the host's own written over it,
 * « Rétablir » to go back, and the live verdict of the measurer: fits, fits smaller, or « Trop long » in red.
 */
export function BookTextField(props: BookTextFieldProps) {
  const { label, value, auto, max, origin, fit, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const id = useId()
  const [text, setText] = useState(value ?? '')
  const [typing, setTyping] = useState(false)
  // Another screen, an undo or a restore changed the text: the field follows (never while the host types).
  const [seen, setSeen] = useState(value)
  if (seen !== value && !typing) {
    setSeen(value)
    setText(value ?? '')
  }

  const used = lengthOf(text)
  const over = used > max
  const written = (value !== null || props.plain === true) && text.trim() !== ''
  const state: TextFit = over ? 'overflow' : written ? (fit ?? 'ok') : 'ok'

  const shared = {
    id,
    value: text,
    placeholder: auto,
    maxLength: max,
    'aria-invalid': state === 'overflow',
    'aria-describedby': `${id}-state`,
    onFocus: () => setTyping(true),
    onBlur: () => {
      setTyping(false)
      props.onFlush()
    },
    onChange: (event: { target: { value: string } }) => {
      const next = event.target.value
      setText(next)
      props.onType(next.trim() === '' ? null : next)
    },
  }

  return (
    <div className={styles['field']} data-text-key={props.textKey}>
      <label className={styles['label']} htmlFor={id}>
        {label}
      </label>
      {props.multiline === true ? <Textarea {...shared} rows={3} /> : <TextInput {...shared} />}

      <div className={styles['meter']}>
        <span id={`${id}-state`} role="status" className={cx(styles['fit'], styles[state])}>
          {state === 'overflow' ? e.txFitOver : state === 'smaller' ? e.txFitSmaller : e.txFitOk}
        </span>
        {/* An automatic text is not written by the host: « 0 / 80 » under it would read as an empty field. */}
        {text === '' && props.plain !== true ? null : (
          <span className={cx(styles['count'], over && styles['overflow'])}>
            {e.captionCount(used, max)}
          </span>
        )}
      </div>
      {props.plain === true ? null : (
        <div className={styles['tags']}>
          {value === null ? (
            <span className={styles['tag']}>
              {origin === 'programme' ? e.txProgramme : e.txAuto}
            </span>
          ) : (
            <>
              <span className={cx(styles['tag'], styles['mine'])}>{e.txMine}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setText('')
                  props.onRestore?.()
                }}
              >
                {e.txRestore}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
