import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Field } from '../../../design-system/components/Field'
import { Textarea } from '../../../design-system/components/Textarea'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './WelcomeMessageField.module.css'

/** The domain's ceiling (`WELCOME_MAX_CHARS`), shown beside the field; the server is what enforces it. */
export const WELCOME_COUNTER_MAX = 280

export interface WelcomeMessageFieldProps {
  /** The text the event holds; `null` is "no message". */
  readonly value: string | null
  /**
   * The text the host settled on: called when they leave the field (or clear it), not on every key,
   * because the page saves what it is given, and an open event shows the message to the room as soon
   * as it is saved. Also called when the field is taken off the screen with text still in it.
   */
  readonly onChange: (value: string | null) => void
  readonly disabled: boolean
  /** A heading above already names the field: its label stays for assistive technology only. */
  readonly hideLabel?: boolean
}

/**
 * The host's welcome message: a few words their guests read when they join.
 *
 * No rule lives here. Cleaning, the 280 characters and the 4 lines are the domain's, and its
 * refusals come back by code in the host's language. The counter only tells the host where they
 * stand, counted in code points as the domain counts.
 *
 * The field keeps its own copy while the host types. A new `value` from the server replaces it; a
 * refused save leaves `value` where it was, so what the host typed stays in front of them to fix.
 *
 * Nothing typed is lost without a word: leaving the page from inside the app (a link, Back) hands the
 * text over, and a reload or a closed tab is asked about while the event does not hold the text.
 */
export function WelcomeMessageField({
  value,
  onChange,
  disabled,
  hideLabel = false,
}: WelcomeMessageFieldProps) {
  const t = useTranslations()
  const counterId = useId()
  const [text, setText] = useState(value ?? '')
  const [syncedFrom, setSyncedFrom] = useState(value)
  // While the host is typing, a server value (the echo of their previous save, or a re-read when the
  // tab comes back) must not replace the text under their cursor: it waits until they leave the field.
  const [focused, setFocused] = useState(false)
  if (value !== syncedFrom && !focused) {
    setSyncedFrom(value)
    setText(value ?? '')
  }
  const count = [...text].length

  // What was typed and not handed over yet. Back removes the field without a blur.
  const unsent = useRef<string | null>(null)
  const latest = useRef({ value, onChange })
  useLayoutEffect(() => {
    latest.current = { value, onChange }
  })
  // A layout cleanup: it runs before the page's autosave sends what is left on its way out.
  useLayoutEffect(
    () => () => {
      const left = unsent.current
      if (left !== null && left !== (latest.current.value ?? '')) latest.current.onChange(left)
    },
    [],
  )

  // The server trims what it keeps: blanks at the ends alone are nothing to lose.
  const atRisk = text.trim() !== (value ?? '').trim()
  useEffect(() => {
    if (!atRisk) return
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Some browsers still want a value to show the prompt at all.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [atRisk])

  return (
    <div className={styles['field']}>
      <Field
        label={t.admin.welcomeMessage}
        hint={t.admin.welcomeMessageHint}
        optional={!hideLabel}
        hideLabel={hideLabel}
      >
        {(control) => (
          <Textarea
            {...control}
            rows={3}
            value={text}
            disabled={disabled}
            placeholder={t.admin.welcomeMessagePlaceholder}
            dir="auto"
            aria-describedby={`${control['aria-describedby'] ?? ''} ${counterId}`.trim()}
            onChange={(changed) => {
              unsent.current = changed.target.value
              setText(changed.target.value)
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false)
              unsent.current = null
              // What the host typed wins over the value that arrived while they typed: it is sent, and
              // the server's answer to it is what replaces the text next.
              setSyncedFrom(value)
              if (text !== (value ?? '')) onChange(text)
            }}
          />
        )}
      </Field>
      <p
        id={counterId}
        className={count > WELCOME_COUNTER_MAX ? styles['countOver'] : styles['count']}
      >
        {t.admin.welcomeMessageCount(count, WELCOME_COUNTER_MAX)}
      </p>
      {text.length === 0 ? null : (
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => {
            unsent.current = null
            setText('')
            onChange(null)
          }}
        >
          {t.admin.welcomeMessageClear}
        </Button>
      )}
    </div>
  )
}
