import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { SignupConfirmPage } from './SignupConfirmPage'
import { ApiError } from '../../../lib/http'
import { fr } from '../../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import type { Api } from '../../../lib/api/client'
import { de } from '../../../lib/i18n/de'
import type { Locale } from '../../../lib/i18n/locale'

const TOKEN = 'T'.repeat(43)

const render = (api: Api, route = `/signup/confirm/${TOKEN}`, locale?: Locale) =>
  renderWithProviders(
    <Routes>
      <Route path="/signup/confirm/:token" element={<SignupConfirmPage />} />
      <Route path="/signup" element={<p>Formulaire</p>} />
      <Route path="/login" element={<p>Connexion</p>} />
      <Route path="/admin" element={<p>Console</p>} />
    </Routes>,
    { api, route, ...(locale === undefined ? {} : { locale }) },
  )

const press = () => userEvent.click(screen.getByRole('button', { name: fr.signup.confirmSubmit }))

/** The tables write a no-break space before a colon or a question mark; the DOM query folds it. */
const plain = (text: string) => text.replace(/[^\S ]/g, ' ')

describe('SignupConfirmPage', () => {
  it('shows the masked address and writes nothing until the button is pressed', async () => {
    const api = fakeApi()
    render(api)

    expect(await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))).toBeVisible()
    expect(api.signupPreview).toHaveBeenCalledWith(TOKEN, expect.anything())
    expect(api.confirmSignup).not.toHaveBeenCalled()
  })

  it('says the account is open when the server answers mail', async () => {
    const api = fakeApi()
    render(api)
    await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))
    await press()

    expect(await screen.findByText(plain(fr.signup.mailDone))).toBeVisible()
    expect(api.confirmSignup).toHaveBeenCalledWith(TOKEN, undefined)
    expect(screen.queryByRole('button', { name: fr.signup.confirmSubmit })).toBeNull()
  })

  it('says the operator validates by hand when the server answers review', async () => {
    const api = fakeApi({ confirmSignup: vi.fn(async () => ({ next: 'review' as const })) })
    render(api)
    await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))
    await press()

    expect(await screen.findByText(fr.signup.reviewDone)).toBeVisible()
  })

  it('says the account opens as soon as possible when the server answers held (disk guard)', async () => {
    const api = fakeApi({ confirmSignup: vi.fn(async () => ({ next: 'held' as const })) })
    render(api)
    await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))
    await press()

    expect(await screen.findByText(plain(fr.signup.pendingDone))).toBeVisible()
    expect(screen.queryByText(plain(fr.signup.reviewDone))).toBeNull()
  })

  it('says so when the link was already spent, with no button', async () => {
    render(
      fakeApi({
        signupPreview: vi.fn(async () => ({
          state: 'spent' as const,
          maskedEmail: 'x',
          form: 'button' as const,
          terms: null,
        })),
      }),
    )

    expect(await screen.findByText(plain(fr.signup.spent))).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.signup.confirmSubmit })).toBeNull()
  })

  it('offers to start again when the link expired', async () => {
    render(
      fakeApi({
        signupPreview: vi.fn(async () => ({
          state: 'expired' as const,
          maskedEmail: 'x',
          form: 'button' as const,
          terms: null,
        })),
      }),
    )
    await userEvent.click(await screen.findByRole('link', { name: fr.signup.restart }))

    expect(await screen.findByText('Formulaire')).toBeVisible()
  })

  it('keeps the button and says why when the press fails', async () => {
    const api = fakeApi({
      confirmSignup: vi.fn(async () => {
        throw new ApiError(500, 'internal')
      }),
    })
    render(api)
    await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))
    await press()

    expect(await screen.findByRole('alert')).toBeVisible()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: fr.signup.confirmSubmit })).toBeEnabled(),
    )
  })

  it('says a link nothing answers to is not valid, and leads back to the signup', async () => {
    const preview = vi.fn(async () => {
      throw new ApiError(404, 'signup.confirmationNotFound')
    })
    render(fakeApi({ signupPreview: preview }))

    expect(
      await screen.findByRole('heading', { level: 1, name: fr.signup.invalidTitle }),
    ).toBeVisible()
    expect(screen.getByText(plain(fr.signup.invalid))).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.app.retry })).toBeNull()
    await userEvent.click(screen.getByRole('link', { name: fr.signup.restart }))
    expect(screen.getByText('Formulaire')).toBeVisible()
  })

  it('offers a retry when the link could not be read', async () => {
    const preview = vi.fn().mockRejectedValueOnce(ApiError.network()).mockResolvedValue({
      state: 'usable',
      maskedEmail: 'l•••@example.org',
      form: 'button',
      terms: null,
    })
    render(fakeApi({ signupPreview: preview }))
    await userEvent.click(await screen.findByRole('button', { name: fr.app.retry }))

    expect(await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))).toBeVisible()
  })

  it('answers a 404 feature.unavailable on the preview with the unavailable sentence', async () => {
    render(
      fakeApi({
        signupPreview: vi.fn(async () => {
          throw new ApiError(404, 'feature.unavailable')
        }),
      }),
    )

    expect(await screen.findByText(fr.signup.unavailable)).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.signup.confirmSubmit })).toBeNull()
  })

  it('answers a 404 feature.unavailable on the press with the unavailable sentence', async () => {
    render(
      fakeApi({
        confirmSignup: vi.fn(async () => {
          throw new ApiError(404, 'feature.unavailable')
        }),
      }),
    )
    await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))
    await press()

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.signup.unavailable)
  })

  it('re-reads the link after a failed press and shows what it has become', async () => {
    const preview = vi
      .fn()
      .mockResolvedValueOnce({
        state: 'usable',
        maskedEmail: 'l•••@example.org',
        form: 'button',
        terms: null,
      })
      .mockResolvedValue({
        state: 'spent',
        maskedEmail: 'l•••@example.org',
        form: 'button',
        terms: null,
      })
    const api = fakeApi({
      signupPreview: preview,
      confirmSignup: vi.fn(async () => {
        throw new ApiError(404, 'signup.notFound')
      }),
    })
    render(api)
    await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))
    await press()

    expect(await screen.findByText(plain(fr.signup.spent))).toBeVisible()
    expect(preview).toHaveBeenCalledTimes(2)
  })

  it('opens in the language the mail link asks for', async () => {
    render(fakeApi(), `/signup/confirm/${TOKEN}?lang=de`)

    expect(await screen.findByRole('button', { name: de.signup.confirmSubmit })).toBeVisible()
  })

  it('replaces a stored language with the one in the address', async () => {
    render(fakeApi(), `/signup/confirm/${TOKEN}?lang=en`, 'de')

    expect(await screen.findByRole('button', { name: 'Confirm my address' })).toBeVisible()
  })
})

// ----------------------------------------------- the password chosen on the page (spec 37) --

const PASSWORD_FORM = {
  state: 'usable' as const,
  maskedEmail: 'l•••@example.org',
  form: 'password' as const,
  terms: null,
}

const passwordApi = (overrides: Partial<Api> = {}): Api =>
  fakeApi({
    signupPreview: vi.fn(async () => PASSWORD_FORM),
    confirmSignup: vi.fn(async () => ({ next: 'signedIn' as const })),
    ...overrides,
  })

const fillIn = async (name = 'Léa', password = 'un-mot-de-passe-long', again = password) => {
  await userEvent.type(await screen.findByLabelText(fr.auth.invitationName), name)
  await userEvent.type(screen.getByLabelText(fr.auth.password, { exact: true }), password)
  await userEvent.type(
    screen.getByLabelText(fr.auth.invitationConfirmPassword, { exact: true }),
    again,
  )
}

const submit = () =>
  userEvent.click(screen.getByRole('button', { name: fr.signup.confirmPasswordSubmit }))

describe('SignupConfirmPage with the password form', () => {
  it('asks for a name and a password twice, and writes nothing until it is sent', async () => {
    const api = passwordApi()
    render(api)

    expect(
      await screen.findByText(plain(fr.signup.confirmPasswordIntro('l•••@example.org'))),
    ).toBeVisible()
    expect(screen.getByLabelText(fr.auth.invitationName)).toBeVisible()
    expect(screen.getByLabelText(fr.auth.password, { exact: true })).toHaveAttribute(
      'autocomplete',
      'new-password',
    )
    expect(screen.getByLabelText(fr.auth.invitationConfirmPassword, { exact: true })).toBeVisible()
    expect(screen.getByText(fr.auth.newPasswordHint(12))).toBeVisible()
    expect(api.confirmSignup).not.toHaveBeenCalled()
  })

  it('sends the name and the password, and lands in the console signed in', async () => {
    const api = passwordApi()
    render(api)
    await fillIn()
    await submit()

    expect(await screen.findByText('Console')).toBeVisible()
    expect(api.confirmSignup).toHaveBeenCalledWith(TOKEN, {
      displayName: 'Léa',
      password: 'un-mot-de-passe-long',
    })
  })

  it('does not send two passwords that differ, and says so under the box', async () => {
    const api = passwordApi()
    render(api)
    await fillIn('Léa', 'un-mot-de-passe-long', 'un-autre-mot-de-passe')
    await submit()

    expect(await screen.findByText(fr.errors['password.mismatch'])).toBeVisible()
    expect(api.confirmSignup).not.toHaveBeenCalled()
  })

  it('does not send an empty name or an empty password, and says which', async () => {
    const api = passwordApi()
    render(api)
    await screen.findByLabelText(fr.auth.invitationName)
    await submit()

    expect(await screen.findByText(fr.errors['accountName.empty'])).toBeVisible()
    expect(screen.getByText(fr.errors['password.tooShort'])).toBeVisible()
    expect(api.confirmSignup).not.toHaveBeenCalled()
  })

  it('shows the sentence of a refusal, keeps what was typed and does not read the link again', async () => {
    const preview = vi.fn(async () => PASSWORD_FORM)
    const api = passwordApi({
      signupPreview: preview,
      confirmSignup: vi.fn(async () => {
        throw new ApiError(400, 'password.tooCommon')
      }),
    })
    render(api)
    await fillIn()
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['password.tooCommon'])
    expect(screen.getByLabelText(fr.auth.invitationName)).toHaveValue('Léa')
    expect(screen.getByLabelText(fr.auth.password, { exact: true })).toHaveValue(
      'un-mot-de-passe-long',
    )
    expect(preview).toHaveBeenCalledTimes(1)
  })

  it('reads the link again when it died under the form, and shows what it has become', async () => {
    const preview = vi
      .fn()
      .mockResolvedValueOnce(PASSWORD_FORM)
      .mockResolvedValue({ ...PASSWORD_FORM, state: 'spent' })
    const api = passwordApi({
      signupPreview: preview,
      confirmSignup: vi.fn(async () => {
        throw new ApiError(404, 'signup.confirmationNotFound')
      }),
    })
    render(api)
    await fillIn()
    await submit()

    expect(await screen.findByText(plain(fr.signup.spent))).toBeVisible()
  })

  it('says the account is open and to sign in when the server could not start the session', async () => {
    const api = passwordApi({ confirmSignup: vi.fn(async () => ({ next: 'signIn' as const })) })
    render(api)
    await fillIn()
    await submit()

    expect(await screen.findByText(plain(fr.signup.signInDone))).toBeVisible()
    expect(screen.getByRole('link', { name: fr.auth.backToLogin })).toBeVisible()
    expect(screen.queryByText('Console')).toBeNull()
  })

  it('sends no body when the person prefers a link by e-mail, and says the space is open', async () => {
    const api = passwordApi({ confirmSignup: vi.fn(async () => ({ next: 'mail' as const })) })
    render(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.signup.confirmByMail }))

    expect(api.confirmSignup).toHaveBeenCalledWith(TOKEN, undefined)
    expect(await screen.findByText(plain(fr.signup.mailDone))).toBeVisible()
  })

  it('says the account opens later when the box held the request back after the press', async () => {
    const api = passwordApi({ confirmSignup: vi.fn(async () => ({ next: 'held' as const })) })
    render(api)
    await fillIn()
    await submit()

    expect(await screen.findByText(plain(fr.signup.pendingDone))).toBeVisible()
  })

  describe('on a box that asks for the terms', () => {
    const TERMS = { url: '/legal/cgu', version: '2026-12' }
    const withTerms = () =>
      passwordApi({ signupPreview: vi.fn(async () => ({ ...PASSWORD_FORM, terms: TERMS })) })

    it('asks for the box, unticked, and does not send without it', async () => {
      const api = withTerms()
      render(api)
      await fillIn()
      const box = await screen.findByRole('checkbox', {
        name: fr.auth.invitationAcceptTerms(TERMS.version),
      })
      expect(box).not.toBeChecked()
      await submit()

      expect(await screen.findByText(fr.errors['terms.notAccepted'])).toBeVisible()
      expect(api.confirmSignup).not.toHaveBeenCalled()
    })

    it('sends the tick with the name and the password once it is given', async () => {
      const api = withTerms()
      render(api)
      await fillIn()
      await userEvent.click(
        await screen.findByRole('checkbox', {
          name: fr.auth.invitationAcceptTerms(TERMS.version),
        }),
      )
      await submit()

      expect(await screen.findByText('Console')).toBeVisible()
      expect(api.confirmSignup).toHaveBeenCalledWith(TOKEN, {
        displayName: 'Léa',
        password: 'un-mot-de-passe-long',
        acceptTerms: true,
      })
    })

    it('asks for no box on a box with no terms', async () => {
      render(passwordApi())

      await screen.findByLabelText(fr.auth.invitationName)
      expect(screen.queryByRole('checkbox')).toBeNull()
    })
  })
})

describe('SignupConfirmPage with the button alone', () => {
  it('says before the press that accounts are validated by hand, and asks for no password', async () => {
    render(fakeApi())

    expect(await screen.findByText(plain(fr.signup.heldBeforeConfirm))).toBeVisible()
    expect(screen.queryByLabelText(fr.auth.password, { exact: true })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.signup.confirmByMail })).toBeNull()
  })

  it('sends no body', async () => {
    const api = fakeApi()
    render(api)
    await screen.findByText(fr.signup.confirmIntro('l•••@example.org'))
    await press()

    expect(api.confirmSignup).toHaveBeenCalledWith(TOKEN, undefined)
  })
})
