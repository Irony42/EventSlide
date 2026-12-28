import { expect, type Browser, type Page, type TestInfo } from '@playwright/test'
import { test } from '../fixtures/webkitStall'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { currentStep, enrolOperator, totp, type OperatorFactor } from '../fixtures/operatorFactor'
import { sessionOn, succeeded } from '../fixtures/session'
import { OWNER_SETTLED_PASSWORD } from '../fixtures/startTestApp'
import { CONTACT, linkIn, mailsTo, startSignupBox, TERMS_VERSION } from '../fixtures/signupBox'
import type { SmtpSink } from '../../../src/infrastructure/mail/testing/smtpSink'
import type { TestApp } from '../fixtures/startTestApp'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * Self-service signup, end to end (spec 31, ADR 0018): a stranger asks for an account on the
 * hosted instance's configuration and ends up in a console of their own.
 *
 * **Its own server per case**, with a real mail relay in this process (as `forgot-password.spec.ts`):
 * the shared server has no relay on purpose, so `features.signup` is `off` there and `/signup`
 * answers that signing up is not open.
 *
 * What only real infrastructure can break: the confirmation link built from `PUBLIC_URL` with the
 * visitor's `?lang=`, the page that acts only on its button (a mail scanner that opens the link
 * confirms nothing), the three flows (`open`, `review`, a request the disk guard holds), the
 * operator's step-up on a write, and the same answer for an address that already has an account.
 *
 * Spec 37, ADR 0021: in `open` the person chooses their password **on the confirmation page**, so the
 * only mail before the door is the confirmation, and the account opens signed in. The page of a held
 * request and the whole `review` path stay as they were, and "I would rather get a link by e-mail" keeps
 * the historic invitation alive.
 */

const CONFIRM_LINK = /https?:\/\/\S+\/signup\/confirm\/[A-Za-z0-9_-]+\?lang=[a-z]{2}/
const INVITE_LINK = /https?:\/\/\S+\/invite\/[A-Za-z0-9_-]{43}/
const CONFIRM_SUBJECT = 'Confirmez votre adresse'
const INVITATION_SUBJECT = ''
const PASSWORD = 'e2e-fixture-signup-chosen-passphrase'

const ONE_MAIL_CASE =
  'mode open: one mail, the password is chosen on the page and the account opens signed in'

// eslint-disable-next-line no-empty-pattern -- Playwright reads the first parameter's pattern.
test.beforeEach(({}, testInfo) => {
  const phoneToo = testInfo.title === ONE_MAIL_CASE && testInfo.project.name === 'webkit-mobile'
  test.skip(
    testInfo.project.name !== 'chromium-desktop' && !phoneToo,
    'One project is enough: each case boots a server and a relay of its own (the one-mail form also runs on a phone)',
  )
})

/** A visitor's browser: the project's own screen, so the form is also seen at the width of a phone. */
const visitor = async (
  browser: Browser,
  app: TestApp,
  testInfo?: TestInfo,
): Promise<{ page: Page; close: () => Promise<void> }> => {
  const use = testInfo?.project.use
  const context = await browser.newContext({
    baseURL: app.baseUrl,
    locale: SUITE_LOCALE,
    ...(use?.viewport === undefined || use.viewport === null ? {} : { viewport: use.viewport }),
    ...(use?.userAgent === undefined ? {} : { userAgent: use.userAgent }),
    ...(use?.isMobile === undefined ? {} : { isMobile: use.isMobile }),
    ...(use?.hasTouch === undefined ? {} : { hasTouch: use.hasTouch }),
    ...(use?.deviceScaleFactor === undefined ? {} : { deviceScaleFactor: use.deviceScaleFactor }),
  })
  return { page: await context.newPage(), close: () => context.close() }
}

const waitFor = async (what: string, read: () => string | null): Promise<string> => {
  await expect.poll(read, { message: what }).not.toBeNull()
  return read() ?? ''
}

/** Fills and sends the form; resolves with the server's answer to it. */
const askForAnAccount = async (
  page: Page,
  app: TestApp,
  who: { email: string; space: string; note?: string },
  path = '/signup?lang=fr',
): Promise<{ status: number; body: string }> => {
  await page.goto(app.url(path))
  await page.getByLabel(fr.auth.email).fill(who.email)
  await page.getByLabel(fr.signup.clientName).fill(who.space)
  if (who.note !== undefined) await page.getByLabel(fr.signup.note).fill(who.note)
  const answered = page.waitForResponse(
    (response) => response.url().endsWith('/api/signup') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: fr.signup.submit }).click()
  const response = await answered
  return { status: response.status(), body: await response.text() }
}

/** The confirmation mail's link for `email`, opened and confirmed with the button. */
const confirmAddress = async (page: Page, sink: SmtpSink, email: string): Promise<void> => {
  const link = await waitFor('the confirmation mail', () =>
    linkIn(sink, email, CONFIRM_SUBJECT, CONFIRM_LINK),
  )
  await page.goto(link)
  await expect(page.getByRole('heading', { name: fr.signup.confirmTitle })).toBeVisible()
  await page.getByRole('button', { name: fr.signup.confirmSubmit }).click()
}

const acceptInvitation = async (page: Page, sink: SmtpSink, email: string, space: string) => {
  const link = await waitFor('the invitation mail', () =>
    linkIn(sink, email, INVITATION_SUBJECT, INVITE_LINK),
  )
  await page.goto(link)
  await expect(page.getByText(fr.auth.invitationToOwn(space), { exact: false })).toBeVisible()
  await page.getByLabel(fr.auth.invitationName).fill('Léa')
  await page.getByLabel(fr.auth.password, { exact: true }).fill(PASSWORD)
  await page.getByLabel(fr.auth.invitationConfirmPassword, { exact: true }).fill(PASSWORD)
  const terms = page.getByLabel(fr.auth.invitationAcceptTerms(TERMS_VERSION))
  if ((await terms.count()) > 0) await terms.check()
  await page.getByRole('button', { name: fr.auth.invitationSubmit }).click()
  await expect(page).toHaveURL(/\/admin/)
  await expect(page.getByRole('button', { name: fr.auth.accountMenu, exact: true })).toBeVisible()
}

/** The operator signs in with the password and the code of their authenticator. */
const signInOperator = async (page: Page, app: TestApp, factor: OperatorFactor): Promise<void> => {
  await page.goto(app.url('/login'))
  await page.getByLabel(fr.auth.email).fill(app.owner.email)
  await page.getByLabel(fr.auth.password).fill(app.owner.password)
  await page.getByRole('button', { name: fr.auth.submit }).click()
  await page.getByLabel(fr.auth.secondFactorCode).fill(totp(factor.secret, currentStep() + 1))
  await page.getByRole('button', { name: fr.auth.secondFactorSubmit }).click()
  await page.waitForURL(/\/admin(?:\/(?!password))?/)
}

/** Answers the step-up prompt a first write meets, with a recovery code. */
const confirmStepUp = async (page: Page, app: TestApp, code: string): Promise<void> => {
  const prompt = page.getByRole('dialog', { name: fr.site.stepUpTitle })
  await expect(prompt).toBeVisible()
  await prompt.getByLabel(fr.auth.password).fill(app.owner.password)
  await prompt.getByRole('button', { name: fr.auth.secondFactorRecoveryToggle }).click()
  await prompt.getByLabel(fr.auth.recoveryCode).fill(code)
  await prompt.getByRole('button', { name: fr.auth.stepUpSubmit }).click()
}

test(ONE_MAIL_CASE, async ({ browser }, testInfo) => {
  test.setTimeout(150_000)
  const box = await startSignupBox(testInfo, { mode: 'open', terms: true })
  const { app, sink } = box
  const { page, close } = await visitor(browser, app, testInfo)
  const email = 'lea@visiteur.example'
  const space = 'Mariage de Léa et Hugo'

  try {
    // The form is offered because the box says signing up is open.
    const answer = await askForAnAccount(page, app, { email, space, note: 'Un mariage en juin' })
    expect(answer.status).toBe(202)
    await expect(page).toHaveURL(/\/signup\/sent$/)
    await expect(page.getByRole('heading', { name: fr.signup.sentTitle })).toBeVisible()

    // The link carries the language the form was in and the box's own address.
    const link = await waitFor('the confirmation mail', () =>
      linkIn(sink, email, CONFIRM_SUBJECT, CONFIRM_LINK),
    )
    expect(link.startsWith(app.baseUrl)).toBe(true)
    expect(link).toContain('?lang=fr')

    // Opening the link (a mail scanner does it) confirms nothing: only the button does. The page is the
    // password form, which the server chose (`form`) and which carries the box's terms.
    const opened = await page.goto(link)
    expect(opened?.headers()['cache-control']).toBe('no-store')
    expect(opened?.headers()['referrer-policy']).toBe('no-referrer')
    await expect(page.getByRole('heading', { name: fr.signup.confirmTitle })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: fr.signup.confirmPasswordSubmit })).toBeVisible()
    // The state the server holds, read without spending the link: still usable after two GETs.
    const token = /\/signup\/confirm\/([A-Za-z0-9_-]+)/.exec(link)?.[1] ?? ''
    const preview = await page.request.get(app.url(`/api/signup/confirm/${token}`))
    expect(await preview.json()).toMatchObject({
      state: 'usable',
      form: 'password',
      terms: { version: TERMS_VERSION },
    })

    // The one mail before the door: nothing but the confirmation is in the box.
    expect(mailsTo(sink, email)).toHaveLength(1)

    // A password is judged before the link is spent: a refusal leaves the same link working.
    await page.getByLabel(fr.auth.invitationName).fill('Léa')
    await page.getByLabel(fr.auth.password, { exact: true }).fill('motdepasse123')
    await page.getByLabel(fr.auth.invitationConfirmPassword, { exact: true }).fill('motdepasse123')
    await page.getByLabel(fr.auth.invitationAcceptTerms(TERMS_VERSION)).check()
    await page.getByRole('button', { name: fr.signup.confirmPasswordSubmit }).click()
    await expect(page.getByRole('alert')).toContainText(fr.errors['password.tooCommon'])
    expect(
      (await (await page.request.get(app.url(`/api/signup/confirm/${token}`))).json()) as {
        state: string
      },
    ).toMatchObject({ state: 'usable' })

    // The right password: the account opens in this press and the person is in the console, signed in.
    await page.getByLabel(fr.auth.password, { exact: true }).fill(PASSWORD)
    await page.getByLabel(fr.auth.invitationConfirmPassword, { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: fr.signup.confirmPasswordSubmit }).click()
    await expect(page).toHaveURL(/\/admin/)
    await expect(page.getByRole('button', { name: fr.auth.accountMenu, exact: true })).toBeVisible()

    // The welcome mail arrives after the door, from the contact address named in it: the only addition.
    const welcome = await waitFor(
      'the welcome mail',
      () => mailsTo(sink, email).find((mail) => mail.subject.includes('Bienvenue'))?.text ?? null,
    )
    expect(welcome).toContain(CONTACT)
    expect(welcome).toContain(app.url('/legal/avant-evenement'))
    await expect.poll(() => mailsTo(sink, email).length).toBe(2)
    expect(mailsTo(sink, email).some((mail) => INVITE_LINK.test(mail.text))).toBe(false)
    expect(mailsTo(sink, email).map((mail) => mail.subject)).toEqual([
      expect.stringContaining(CONFIRM_SUBJECT),
      expect.stringContaining('Bienvenue'),
    ])

    // Spent: the same link says so, and opens nothing a second time.
    await page.goto(link)
    await expect(page.getByRole('heading', { name: fr.signup.spentTitle })).toBeVisible()
    await expect(page.getByLabel(fr.auth.password, { exact: true })).toHaveCount(0)
  } finally {
    await close()
    await box.close()
  }
})

test('hosted profile: a host who has just signed up creates their first event through the form', async ({
  browser,
}, testInfo) => {
  // The journey that failed in production on 06/12/2026: sign up, open the console, create an event.
  // The 3.21.2 form offered an « Adresse » that the hosted box refuses (`ALLOW_CUSTOM_SLUGS=false`),
  // and nine tries later the host left with no event. Only a server with the hosted product settings
  // (`hostedProfile.ts`) and a real browser on the built form can show the two agreeing.
  test.setTimeout(150_000)
  const box = await startSignupBox(testInfo, { mode: 'open', terms: true, profile: 'hosted' })
  const { app, sink } = box
  const { page, close } = await visitor(browser, app)
  const email = 'margaux@visiteur.example'
  const name = 'Les Noces de Margaux'

  try {
    await askForAnAccount(page, app, { email, space: 'Mariage de Margaux et Inès' })
    const link = await waitFor('the confirmation mail', () =>
      linkIn(sink, email, CONFIRM_SUBJECT, CONFIRM_LINK),
    )
    await page.goto(link)
    await page.getByLabel(fr.auth.invitationName).fill('Margaux')
    await page.getByLabel(fr.auth.password, { exact: true }).fill(PASSWORD)
    await page.getByLabel(fr.auth.invitationConfirmPassword, { exact: true }).fill(PASSWORD)
    await page.getByLabel(fr.auth.invitationAcceptTerms(TERMS_VERSION)).check()
    await page.getByRole('button', { name: fr.signup.confirmPasswordSubmit }).click()
    await expect(page).toHaveURL(/\/admin/)

    // The form offers no address the box would refuse, and says the box ends the one it derives.
    await page.goto(app.url('/admin/events/new'))
    await page.getByLabel(fr.admin.eventName).fill(name)
    await page.getByText(fr.admin.moreOptions).click()
    await expect(page.getByText('/e/les-noces-de-margaux-')).toBeVisible()
    await expect(page.getByText(fr.admin.slugRandomSuffixNote)).toBeVisible()
    await expect(page.getByLabel(fr.admin.slug, { exact: true })).toHaveCount(0)

    // And the event is created at the first press, at the address the box drew.
    await page.getByRole('button', { name: fr.admin.create }).click()
    await page.waitForURL(/\/admin\/events\/les-noces-de-margaux-[0-9a-z]{6}\/welcome$/)
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(name) })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)

    // With the box's join code, longer than the stock six characters.
    const slug = /\/admin\/events\/([^/]+)\/welcome$/.exec(page.url())?.[1] ?? ''
    const event = (await (await page.request.get(app.url(`/api/events/${slug}`))).json()) as {
      joinCode?: string
    }
    expect(event.joinCode).toHaveLength(8)
  } finally {
    await close()
    await box.close()
  }
})

test('mode open: "I would rather get a link by e-mail" keeps the historic invitation alive', async ({
  browser,
}, testInfo) => {
  test.setTimeout(150_000)
  const box = await startSignupBox(testInfo, { mode: 'open', terms: true })
  const { app, sink } = box
  const { page, close } = await visitor(browser, app)
  const email = 'camille@visiteur.example'
  const space = 'Association Les Pieds Agiles'

  try {
    await askForAnAccount(page, app, { email, space })
    const link = await waitFor('the confirmation mail', () =>
      linkIn(sink, email, CONFIRM_SUBJECT, CONFIRM_LINK),
    )
    await page.goto(link)
    await page.getByRole('button', { name: fr.signup.confirmByMail }).click()
    await expect(page.getByRole('heading', { name: fr.signup.mailTitle })).toBeVisible()

    // The usual invitation arrives, and choosing the password there works as it always did.
    await acceptInvitation(page, sink, email, space)
  } finally {
    await close()
    await box.close()
  }
})

test('mode review: confirming waits for the operator, who approves one request and refuses another', async ({
  browser,
}, testInfo) => {
  test.setTimeout(150_000)
  const box = await startSignupBox(testInfo, { mode: 'review' })
  const { app, sink } = box
  const factor = await enrolOperator(app)
  const guest = await visitor(browser, app)
  const refusedGuest = await visitor(browser, app)
  const operator = await visitor(browser, app)
  const first = { email: 'camille@visiteur.example', space: 'Association Les Pieds Agiles' }
  const second = { email: 'sacha@visiteur.example', space: 'Anniversaire de Sacha' }

  try {
    await askForAnAccount(guest.page, app, first)
    await confirmAddress(guest.page, sink, first.email)
    await expect(guest.page.getByRole('heading', { name: fr.signup.reviewTitle })).toBeVisible()
    await askForAnAccount(refusedGuest.page, app, second)
    await confirmAddress(refusedGuest.page, sink, second.email)
    await expect(
      refusedGuest.page.getByRole('heading', { name: fr.signup.reviewTitle }),
    ).toBeVisible()

    // Nothing opened by itself: no invitation, no refusal.
    expect(mailsTo(sink, first.email).map((mail) => mail.subject)).toEqual([
      expect.stringContaining(CONFIRM_SUBJECT),
    ])

    // ---- the operator sees both and approves the first ----------------------------------
    const page = operator.page
    await signInOperator(page, app, factor)
    await page.goto(app.url('/admin/site/signups'))
    await expect(page.getByRole('heading', { name: fr.siteSignups.title })).toBeVisible()
    await expect(page.getByRole('link', { name: fr.siteSignups.navPending(2) })).toBeVisible()
    const row = (space: string) => page.getByRole('row', { name: new RegExp(space) })
    await expect(row(first.space)).toContainText(first.email)

    await row(first.space).getByRole('button', { name: fr.siteSignups.approve }).click()
    const approval = page.getByRole('dialog', { name: fr.siteSignups.approveTitle(first.space) })
    await approval.getByRole('button', { name: fr.siteSignups.approveConfirm }).click()
    await confirmStepUp(page, app, factor.recoveryCodes[0] ?? '')
    await expect(page.getByText(fr.siteSignups.approvedDone(first.space))).toBeVisible()

    // The invitation reached the person, who accepts it and lands in their console.
    await acceptInvitation(guest.page, sink, first.email, first.space)

    // ---- the operator refuses the second, telling the person, with no second prompt -----
    await page.goto(app.url('/admin/site/signups'))
    await row(second.space).getByRole('button', { name: fr.siteSignups.refuse }).click()
    const refusal = page.getByRole('dialog', { name: fr.siteSignups.refuseTitle(second.space) })
    await expect(refusal.getByLabel(fr.siteSignups.notify)).toBeChecked()
    await refusal.getByRole('button', { name: fr.siteSignups.refuseConfirm }).click()
    await expect(page.getByText(fr.siteSignups.refusedDone)).toBeVisible()
    // The write went through on the confirmation of a moment ago: no prompt opened for it.
    await expect(page.getByRole('dialog', { name: fr.site.stepUpTitle })).toHaveCount(0)

    const refusedMail = await waitFor(
      'the refusal mail',
      () =>
        mailsTo(sink, second.email).find(
          (mail) => mail.subject === 'Votre demande de compte EventSlide',
        )?.text ?? null,
    )
    expect(refusedMail).not.toContain('/invite/')
    expect(mailsTo(sink, second.email)).toHaveLength(2)
    expect(mailsTo(sink, second.email).some((mail) => INVITE_LINK.test(mail.text))).toBe(false)
  } finally {
    await Promise.all([guest.close(), refusedGuest.close(), operator.close()])
    await box.close()
  }
})

test('an address that already has an account gets the same answer and the same mail as a new one', async ({
  browser,
}, testInfo) => {
  const box = await startSignupBox(testInfo, { mode: 'open' })
  const { app, sink } = box
  const { page, close } = await visitor(browser, app)
  const fresh = 'nouveau@visiteur.example'

  try {
    // The bootstrap owner is an account the box knows.
    const known = await askForAnAccount(page, app, {
      email: app.owner.email,
      space: 'Espace connu',
    })
    await expect(page.getByRole('heading', { name: fr.signup.sentTitle })).toBeVisible()
    const unknown = await askForAnAccount(page, app, { email: fresh, space: 'Espace neuf' })
    await expect(page.getByRole('heading', { name: fr.signup.sentTitle })).toBeVisible()

    expect(known).toEqual(unknown)
    expect(known.status).toBe(202)

    // Both mails are polled: the answer is sent before the mail, and an oracle would be a mail that
    // never comes for one of the two.
    await expect.poll(() => mailsTo(sink, app.owner.email).length).toBe(1)
    await expect.poll(() => mailsTo(sink, fresh).length).toBe(1)
    const [knownMail] = mailsTo(sink, app.owner.email)
    const [freshMail] = mailsTo(sink, fresh)
    expect(knownMail).toBeDefined()
    expect(freshMail).toBeDefined()
    expect(knownMail?.subject).toBe(freshMail?.subject)
    const bare = (text: string | undefined): string => (text ?? '').replace(CONFIRM_LINK, '<link>')
    expect(bare(knownMail?.text)).toBe(bare(freshMail?.text))
    expect(bare(knownMail?.text)).toContain('<link>')
  } finally {
    await close()
    await box.close()
  }
})

test('past the day’s ceiling the form says to come back tomorrow, and sends nothing', async ({
  browser,
}, testInfo) => {
  const box = await startSignupBox(testInfo, { mode: 'open', env: { SIGNUP_MAX_PER_DAY: '1' } })
  const { app, sink } = box
  const { page, close } = await visitor(browser, app)

  try {
    await askForAnAccount(page, app, { email: 'un@visiteur.example', space: 'Premier' })
    await expect(page.getByRole('heading', { name: fr.signup.sentTitle })).toBeVisible()

    await askForAnAccount(page, app, { email: 'deux@visiteur.example', space: 'Second' })
    await expect(page.getByRole('heading', { name: fr.signup.busyTitle })).toBeVisible()
    await expect(page.getByText(fr.signup.busy)).toBeVisible()
    expect(mailsTo(sink, 'deux@visiteur.example')).toHaveLength(0)
  } finally {
    await close()
    await box.close()
  }
})

test('mode open with too little free disk: the address is confirmed, nothing opens, the operator decides', async ({
  browser,
}, testInfo) => {
  test.setTimeout(150_000)
  // No hook: a floor no disk can meet is the plain setting an operator would use to stop signups.
  const box = await startSignupBox(testInfo, {
    mode: 'open',
    env: { MIN_FREE_DISK_BYTES: '900000000000000' },
  })
  const { app, sink } = box
  const factor = await enrolOperator(app)
  const guest = await visitor(browser, app)
  const operator = await visitor(browser, app)
  const who = { email: 'attente@visiteur.example', space: 'Fête au village' }

  try {
    await askForAnAccount(guest.page, app, who)
    await confirmAddress(guest.page, sink, who.email)
    await expect(guest.page.getByRole('heading', { name: fr.signup.pendingTitle })).toBeVisible()
    await expect(guest.page.getByText(fr.signup.pendingDone)).toBeVisible()

    // No invitation left: the account did not open.
    expect(mailsTo(sink, who.email)).toHaveLength(1)

    await signInOperator(operator.page, app, factor)
    await operator.page.goto(app.url('/admin/site/signups'))
    await expect(
      operator.page.getByRole('heading', { name: fr.siteSignups.heldHeading }),
    ).toBeVisible()
    await expect(operator.page.getByRole('row', { name: new RegExp(who.space) })).toContainText(
      who.email,
    )
  } finally {
    await Promise.all([guest.close(), operator.close()])
    await box.close()
  }
})

/** An event on the box, with a shared-album link made as the host does, before the owner enrols a factor. */
const eventWithAnAlbum = async (
  app: TestApp,
  slug: string,
): Promise<{ readonly slug: string; readonly album: string }> => {
  const event = await app.seedEvent({ slug, name: 'Camille & Sacha' })
  const host = await sessionOn(app.baseUrl)
  const login = await host.post('/api/auth/login', {
    email: app.owner.email,
    password: OWNER_SETTLED_PASSWORD,
  })
  expect(succeeded(login)).toBe(true)
  const made = await host.post(`/api/events/${event.slug}/share-link`, {})
  expect(succeeded(made), `the share link answered ${made.status}`).toBe(true)
  const url = made.body['url']
  if (typeof url !== 'string') throw new Error('the share link carried no url')
  return { slug: event.slug, album: url }
}

test('"Create your wall": a guest follows the album line, signs up, and the operator counts it under the album', async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000)
  const box = await startSignupBox(testInfo, { mode: 'open' })
  const { app, sink } = box
  const { slug, album } = await eventWithAnAlbum(app, 'mariage-ligne')
  const factor = await enrolOperator(app)
  const guest = await visitor(browser, app)
  const operator = await visitor(browser, app)
  const email = 'invitee@visiteur.example'
  const space = 'Anniversaire de Nina'

  try {
    // The shared album carries the line, towards a signup that names only the kind of page.
    await guest.page.goto(album)
    await expect(
      guest.page.getByRole('heading', { level: 1, name: 'Camille & Sacha' }),
    ).toBeVisible()
    const line = guest.page.locator('[data-create-wall-line="gallery"]')
    await expect(line).toBeVisible()
    const link = line.getByRole('link', { name: new RegExp(fr.signupInvite.action) })
    await expect(link).toHaveAttribute('href', '/signup?from=gallery')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')

    // It opens in a tab of its own: the album stays where it was.
    const [signupTab] = await Promise.all([guest.page.context().waitForEvent('page'), link.click()])
    await signupTab.waitForLoadState()
    expect(new URL(signupTab.url()).pathname + new URL(signupTab.url()).search).toBe(
      '/signup?from=gallery',
    )
    await expect(guest.page).toHaveURL(album)

    // The form sends the origin; the box confirms by mail and opens the account (mode open).
    await signupTab.getByLabel(fr.auth.email).fill(email)
    await signupTab.getByLabel(fr.signup.clientName).fill(space)
    const posted = signupTab.waitForRequest(
      (request) => request.url().endsWith('/api/signup') && request.method() === 'POST',
    )
    await signupTab.getByRole('button', { name: fr.signup.submit }).click()
    expect((await posted).postDataJSON()).toMatchObject({ from: 'gallery' })
    const confirmLink = await waitFor('the confirmation mail', () =>
      linkIn(sink, email, CONFIRM_SUBJECT, CONFIRM_LINK),
    )
    await signupTab.goto(confirmLink)
    await expect(signupTab.getByRole('heading', { name: fr.signup.confirmTitle })).toBeVisible()
    await signupTab.getByLabel(fr.auth.invitationName).fill('Nina')
    await signupTab.getByLabel(fr.auth.password, { exact: true }).fill(PASSWORD)
    await signupTab.getByLabel(fr.auth.invitationConfirmPassword, { exact: true }).fill(PASSWORD)
    await signupTab.getByRole('button', { name: fr.signup.confirmPasswordSubmit }).click()
    await expect(signupTab).toHaveURL(/\/admin/)

    // The operator reads one request and one opened account under « Album partagé ».
    await signInOperator(operator.page, app, factor)
    await operator.page.goto(app.url('/admin/site/signups'))
    const gallery = operator.page.getByRole('row', {
      name: new RegExp(fr.siteSignups.originGallery),
    })
    await expect(gallery.getByRole('cell')).toHaveText(['1', '1', '1', '1'])
    const direct = operator.page.getByRole('row', { name: new RegExp(fr.siteSignups.originDirect) })
    await expect(direct.getByRole('cell')).toHaveText(['0', '0', '0', '0'])

    // The projected wall never carries the line, whatever the host chose.
    const wall = await guest.page.context().newPage()
    await wall.goto(app.url(`/e/${slug}/display`))
    await expect(wall.getByTestId('wall-slide').or(wall.locator('main'))).toBeVisible()
    await expect(wall.locator('a[href*="/signup"]')).toHaveCount(0)
  } finally {
    await Promise.all([guest.close(), operator.close()])
    await box.close()
  }
})

test('"Create your wall": the host turns the line off, and the album and the feed lose it', async ({
  browser,
}, testInfo) => {
  test.setTimeout(150_000)
  const box = await startSignupBox(testInfo, { mode: 'open' })
  const { app } = box
  const { slug, album } = await eventWithAnAlbum(app, 'mariage-sans-ligne')
  const guest = await visitor(browser, app)
  const host = await visitor(browser, app)

  try {
    // On by default, as for events that existed before the switch.
    await guest.page.goto(album)
    await expect(guest.page.locator('[data-create-wall-line="gallery"]')).toBeVisible()

    // The host switches it off on the settings page; the change is saved by itself.
    await host.page.goto(app.url('/login'))
    await host.page.getByLabel(fr.auth.email).fill(app.owner.email)
    await host.page.getByLabel(fr.auth.password).fill(OWNER_SETTLED_PASSWORD)
    await host.page.getByRole('button', { name: fr.auth.submit }).click()
    await host.page.waitForURL(/\/admin/)
    await host.page.goto(app.url(`/admin/events/${slug}/settings#guests`))
    const switchOff = host.page.getByLabel(fr.admin.guestSignupInvite)
    await expect(switchOff).toBeChecked()
    const saved = host.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/events/${slug}/settings`) &&
        response.request().method() === 'PATCH',
    )
    await switchOff.uncheck()
    expect((await saved).ok()).toBe(true)

    await guest.page.reload()
    await expect(
      guest.page.getByRole('heading', { level: 1, name: 'Camille & Sacha' }),
    ).toBeVisible()
    await expect(guest.page.locator('[data-create-wall-line]')).toHaveCount(0)

    // The feed of the evening, for a guest who joined, says nothing either.
    await guest.page.goto(app.url(`/e/${slug}/photos`))
    await expect(guest.page.locator('[data-create-wall-line]')).toHaveCount(0)
  } finally {
    await Promise.all([guest.close(), host.close()])
    await box.close()
  }
})
