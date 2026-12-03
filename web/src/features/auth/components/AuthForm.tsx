import type { FormEvent, ReactNode } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Notice } from '../../../design-system/components/Notice'
import { AuthPage } from './AuthPage'
import styles from './AuthForm.module.css'

export interface AuthFormProps {
  readonly title: string
  readonly intro?: string
  /** See {@link AuthPage}: for a form that appears in answer to something. */
  readonly focusTitle?: boolean
  /** See {@link AuthPage}: the sign-in page's garland. */
  readonly garland?: boolean
  /**
   * The whole-form failure, already a sentence in the reader's language. `null` while
   * there is nothing to say.
   */
  readonly error: string | null
  readonly submitting: boolean
  readonly submitLabel: string
  /** `danger` for an act that is not undone. Primary by default. */
  readonly submitVariant?: 'primary' | 'danger'
  readonly onSubmit: () => void
  /** The submit button spans the column, as the guest forms' primary action does. */
  readonly blockSubmit?: boolean
  /** The fields. Each one brings its own `Field` so the label wiring stays local. */
  readonly children: ReactNode
  readonly footer?: ReactNode
}

/**
 * The shell both auth screens share: heading, real `<form>`, one failure region.
 *
 * A real form element rather than a button with a click handler, so <kbd>Enter</kbd>
 * in either field submits — a host signing in at a venue types their password and
 * presses Enter without looking, and 1.0's login was a `div` with an `onClick`.
 */
export function AuthForm({
  title,
  intro,
  focusTitle = false,
  garland = false,
  error,
  submitting,
  submitLabel,
  submitVariant = 'primary',
  onSubmit,
  blockSubmit = false,
  children,
  footer,
}: AuthFormProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmit()
  }

  return (
    <AuthPage
      title={title}
      {...(intro === undefined ? {} : { intro })}
      focusTitle={focusTitle}
      garland={garland}
    >
      <form className={styles['form']} onSubmit={handleSubmit} noValidate>
        {children}

        {/*
          Mounted only when there is a failure: inserting a role="alert" node is what
          every current screen reader announces, and an always-present empty alert
          would make getByRole('alert') ambiguous for the rest of the page.

          The form-level failure, not attached to a field: the server answers "one of
          these two is wrong" and says no more, so pointing at the e-mail box would be a
          guess the UI is not entitled to make.
        */}
        {error === null ? null : (
          <Notice tone="danger" role="alert" variant="boxed">
            {error}
          </Notice>
        )}

        <div className={styles['actions']}>
          <Button type="submit" variant={submitVariant} loading={submitting} block={blockSubmit}>
            {submitLabel}
          </Button>
          {footer}
        </div>
      </form>
    </AuthPage>
  )
}
