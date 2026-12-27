import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { SignupConfirmedDto } from '../../../lib/api/dto'
import { siteLinkOnly } from '../../../lib/aboutAnswer'
import { PASSWORD_MIN_LENGTH } from '../../../lib/passwordPolicy'
import { ADMIN_HOME } from '../../../lib/landing'
import { useForgetSession } from '../../../lib/useSession'
import { Button } from '../../../design-system/components/Button'
import { Field } from '../../../design-system/components/Field'
import { Notice } from '../../../design-system/components/Notice'
import { Spinner } from '../../../design-system/components/Spinner'
import { TextInput } from '../../../design-system/components/TextInput'
import { useToast } from '../../../design-system/components/useToast'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { AuthActions, AuthPage } from '../components/AuthPage'
import { AuthForm } from '../components/AuthForm'
import { TermsAgreement } from '../components/TermsAgreement'
import { useLangParam } from './hooks/useLangParam'
import { useSignupConfirmation } from './hooks/useSignup'
import styles from './SignupConfirmPage.module.css'

/**
 * `/signup/confirm/:token` (spec 31, spec 37): confirm the address of a request, and, on a box that opens
 * accounts by itself, choose a name and a password on the same page.
 *
 * **The page acts on a button press and never on opening.** A mail client's antivirus opens the
 * links of a mail before the person reads it, so this page reads what the link is (spending
 * nothing), shows the masked address, and writes only when the button is pressed.
 *
 * The server says which page to draw (`preview.form`, spec 37):
 *
 * - `password`: a name, a password twice and, on a box that asks for them, the terms. The press confirms
 *   the address and opens the account in the same request, signed in (`signedIn`): the person lands in
 *   the console, in the same gesture. A discreet button under it, "I would rather get a link by
 *   e-mail", presses with no body: the invitation then goes by mail, as it always did, so a password
 *   manager that gets in the way never blocks the signup.
 * - `button`: the button alone (the operator validates each account, or the box is held back by its
 *   disk guard: the page does not say which). The sentence above it says that nothing opens until the
 *   operator has looked, **before** the press, so nobody types a password for nothing.
 *
 * What the press leads to is the server's word, `{ next }`, and never a link: `signedIn`, `mail` (the
 * account is open and an invitation is on its way), `review` or `held`. The password is never kept by
 * the page beyond the press, and never shown.
 *
 * `?lang=` is honoured like on `/signup`: the mail's link carries the language of the request.
 */
export function SignupConfirmPage() {
  const { token = '' } = useParams()
  const t = useTranslations()
  const navigate = useNavigate()
  const toast = useToast()
  const forgetSession = useForgetSession()
  useLangParam()
  const {
    preview,
    loading,
    loadError,
    unavailable,
    unknownLink,
    reload,
    confirm,
    confirming,
    error,
  } = useSignupConfirmation(token)
  const [next, setNext] = useState<Exclude<SignupConfirmedDto['next'], 'signedIn'> | null>(null)

  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const [blank, setBlank] = useState({ name: false, password: false })
  const [agreed, setAgreed] = useState(false)
  const [termsMissing, setTermsMissing] = useState(false)
  const termsBox = useRef<HTMLInputElement>(null)

  /** What the server answered. `signedIn` leaves this page for the console; the others say what happens next. */
  const settle = (result: SignupConfirmedDto['next'] | null) => {
    if (result === null) return
    if (result === 'signedIn') {
      // Somebody just signed in: what the shell knows of the session is out of date.
      forgetSession()
      toast.show(t.signup.welcomeToast, { tone: 'success' })
      navigate(ADMIN_HOME, { replace: true })
      return
    }
    setNext(result)
  }

  if (next !== null) {
    const done = {
      mail: { title: t.signup.mailTitle, body: t.signup.mailDone },
      review: { title: t.signup.reviewTitle, body: t.signup.reviewDone },
      held: { title: t.signup.pendingTitle, body: t.signup.pendingDone },
      // The account is open but the session could not be started: the password just chosen signs in.
      signIn: { title: t.signup.signInTitle, body: t.signup.signInDone },
    }[next]
    return (
      <AuthPage title={done.title} intro={done.body} focusTitle>
        <AuthActions>
          <Link to="/login">{t.auth.backToLogin}</Link>
        </AuthActions>
      </AuthPage>
    )
  }

  if (unavailable) {
    return (
      <AuthPage title={t.signup.confirmTitle} intro={t.signup.unavailable} focusTitle>
        <AuthActions>
          <Link to="/login">{t.auth.backToLogin}</Link>
        </AuthActions>
      </AuthPage>
    )
  }

  if (unknownLink) {
    return (
      <AuthPage title={t.signup.invalidTitle} intro={t.signup.invalid} focusTitle>
        <AuthActions>
          <Link to="/signup">{t.signup.restart}</Link>
        </AuthActions>
      </AuthPage>
    )
  }

  if (loadError !== null) {
    return (
      <AuthPage title={t.signup.confirmTitle} focusTitle>
        <Notice tone="danger" role="alert" variant="boxed">
          {loadError}
        </Notice>
        <AuthActions>
          <Button type="button" variant="secondary" onClick={reload}>
            {t.app.retry}
          </Button>
        </AuthActions>
      </AuthPage>
    )
  }

  if (loading || preview === null) {
    return <Spinner size="lg" label={t.app.loading} />
  }

  if (preview.state === 'spent') {
    return (
      <AuthPage title={t.signup.spentTitle} intro={t.signup.spent} focusTitle>
        <AuthActions>
          <Link to="/login">{t.auth.backToLogin}</Link>
        </AuthActions>
      </AuthPage>
    )
  }

  if (preview.state === 'expired') {
    return (
      <AuthPage title={t.signup.expiredTitle} intro={t.signup.expired} focusTitle>
        <AuthActions>
          <Link to="/signup">{t.signup.restart}</Link>
        </AuthActions>
      </AuthPage>
    )
  }

  if (preview.form === 'button') {
    return (
      <AuthPage title={t.signup.confirmTitle} intro={t.signup.confirmIntro(preview.maskedEmail)}>
        <p className={styles['notice']}>{t.signup.heldBeforeConfirm}</p>
        {error === null ? null : (
          <Notice tone="danger" role="alert" variant="boxed">
            {error}
          </Notice>
        )}
        <AuthActions>
          <Button
            type="button"
            loading={confirming}
            onClick={() => {
              void confirm().then(settle)
            }}
          >
            {t.signup.confirmSubmit}
          </Button>
        </AuthActions>
      </AuthPage>
    )
  }

  // The terms of a box that asks for them: the same box, the same link, the same sentence as an invitation's.
  const terms = preview.terms
  const termsField =
    terms === null ? null : (
      <TermsAgreement
        version={terms.version}
        href={siteLinkOnly(terms.url)}
        checked={agreed}
        boxRef={termsBox}
        onChange={(checked) => {
          setAgreed(checked)
          setTermsMissing(false)
        }}
        {...(termsMissing ? { error: t.errors['terms.notAccepted'] } : {})}
      />
    )

  const createAccount = () => {
    // Only what the client can see for itself is checked here: an empty box (the server's schema would
    // answer a generic refusal that says nothing about which one), two boxes that disagree (a typing
    // accident nobody could fix on a box with no way to reset), and the terms. Every rule about names and
    // passwords is the server's, and its answer is the sentence under the form.
    const missing = { name: displayName.trim() === '', password: password === '' }
    setBlank(missing)
    if (missing.name || missing.password) return
    if (password !== confirmation) {
      setMismatch(true)
      return
    }
    setMismatch(false)
    if (terms !== null && !agreed) {
      setTermsMissing(true)
      termsBox.current?.focus()
      return
    }
    void confirm({ displayName, password, ...(terms === null ? {} : { acceptTerms: true }) }).then(
      settle,
    )
  }

  return (
    <AuthForm
      title={t.signup.confirmTitle}
      intro={t.signup.confirmPasswordIntro(preview.maskedEmail)}
      error={error}
      submitting={confirming}
      submitLabel={t.signup.confirmPasswordSubmit}
      submitVariant="seal"
      submitIcon="check"
      onSubmit={createAccount}
      footer={
        <Button
          type="button"
          variant="ghost"
          disabled={confirming}
          onClick={() => {
            void confirm().then(settle)
          }}
        >
          {t.signup.confirmByMail}
        </Button>
      }
    >
      <Field
        label={t.auth.invitationName}
        hint={t.auth.invitationNameHint}
        {...(blank.name ? { error: t.errors['accountName.empty'] } : {})}
      >
        {(control) => (
          <TextInput
            {...control}
            type="text"
            name="displayName"
            autoComplete="name"
            required
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value)
              setBlank((current) => ({ ...current, name: false }))
            }}
          />
        )}
      </Field>

      <Field
        label={t.auth.password}
        hint={t.auth.newPasswordHint(PASSWORD_MIN_LENGTH)}
        {...(blank.password ? { error: t.errors['password.tooShort'] } : {})}
      >
        {(control) => (
          <TextInput
            {...control}
            type="password"
            name="password"
            // `new-password`: it is what makes a manager offer to generate and save one.
            autoComplete="new-password"
            required
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              setBlank((current) => ({ ...current, password: false }))
            }}
          />
        )}
      </Field>

      <Field
        label={t.auth.invitationConfirmPassword}
        {...(mismatch ? { error: t.errors['password.mismatch'] } : {})}
      >
        {(control) => (
          <TextInput
            {...control}
            type="password"
            name="confirmPassword"
            autoComplete="new-password"
            required
            value={confirmation}
            onChange={(event) => {
              setConfirmation(event.target.value)
              setMismatch(false)
            }}
          />
        )}
      </Field>

      {termsField}
    </AuthForm>
  )
}
