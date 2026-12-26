import { useId, useState } from 'react'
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
   * The text as the host writes it: called on every key (and when they clear it). The page's autosave
   * waits for a pause before sending, and sends what is left when the page is closed.
   */
  readonly onChange: (value: string | null) => void
  /** A save of the message is waiting or on its way: what comes back meanwhile may be an earlier part. */
  readonly unsaved: boolean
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
 * The field keeps its own copy while the host types. A new `value` from the server replaces it once
 * nothing is `unsaved`; a refused save leaves `value` where it was, so what the host typed stays in
 * front of them to fix.
 */
export function WelcomeMessageField({
  value,
  onChange,
  unsaved,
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
    if (!unsaved) setText(value ?? '')
  }
  const count = [...text].length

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
              setText(changed.target.value)
              onChange(changed.target.value)
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false)
              // What the host typed wins over a value that arrived while they were in the field: it is
              // sent again, and the server's answer to it is what replaces the text next.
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
