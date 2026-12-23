import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { csrfHeaders, expect, signInAsHost, test, wallUrl } from '../fixtures/app'
import { ownAClient } from '../fixtures/clients'
import { joinAndUpload } from '../fixtures/guest'
import { currentStep, enrolOperator, totp } from '../fixtures/operatorFactor'
import { linkIn, startSignupBox } from '../fixtures/signupBox'
import { startTestApp } from '../fixtures/startTestApp'
import { startSmtpSink } from '../../../src/infrastructure/mail/testing/smtpSink'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { seedTableEvent } from '../fixtures/tableEvent'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * Accessibility, asserted rather than assumed.
 *
 * axe catches the mechanical failures — a missing label, an unreachable contrast
 * ratio, an aria attribute on an element that cannot carry it. It does not catch a
 * keyboard trap or a control that is technically labelled and practically unusable, so
 * the keyboard journeys below are asserted by hand.
 *
 * 1.0's moderation grid was a clickable `div` with no focus treatment: invisible to a
 * screen reader and unreachable by keyboard. Nothing in the suite would have noticed.
 */

const seriousOnly = (violations: readonly { readonly impact?: string | null }[]) =>
  violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  )

const scan = async (page: Parameters<typeof joinAndUpload>[0]) =>
  new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()

/** Enough presses to cross any of these screens, few enough that a trap still fails. */
const TAB_LIMIT = 15

/**
 * Presses Tab until `target` holds the browser's focus.
 *
 * Tabbing *to* a control rather than counting presses to it is the point: a fixed count
 * asserts the shell's tab order, not the guest's ability to reach the field, and it is
 * wrong in both directions — the skip link is legitimately the first stop today, and a
 * page that later autofocused the field would break the same count by being better. The
 * bound keeps an unreachable control a failure rather than a hang, and returning zero
 * for something already focused means autofocus would satisfy this unchanged.
 */
const tabTo = async (page: Page, target: Locator): Promise<number> => {
  const holdsFocus = () => target.evaluate((node) => node === document.activeElement)

  if (await holdsFocus()) return 0
  for (let presses = 1; presses <= TAB_LIMIT; presses += 1) {
    await page.keyboard.press('Tab')
    if (await holdsFocus()) return presses
  }
  throw new Error(`no Tab stop reached the control within ${TAB_LIMIT} presses`)
}

test.describe('the guest surface', () => {
  test('the join page has no serious violation @smoke', async ({ app, surfaces }) => {
    const event = await app.seedEvent({ slug: 'mariage' })
    await surfaces.guest.goto(app.url(`/join/${event.joinCode}`))

    const { violations } = await scan(surfaces.guest)

    expect(seriousOnly(violations)).toEqual([])
  })

  test('the upload page has no serious violation', async ({ app, surfaces }) => {
    const event = await app.seedEvent({ slug: 'gala' })
    await joinAndUpload(surfaces.guest, app, event.joinCode, { displayName: 'Léa' })

    const { violations } = await scan(surfaces.guest)

    expect(seriousOnly(violations)).toEqual([])
  })

  test('the privacy notice has no serious violation, and is passed from the keyboard alone', async ({
    app,
    surfaces,
    browserName,
  }) => {
    // Roadmap 5.1. The notice stands between a guest and their first photo, so a guest
    // who cannot read it with a screen reader, or cannot get past it without a mouse,
    // cannot upload at all.
    const event = await app.seedEvent({ slug: 'avis' })
    await surfaces.guest.goto(app.url(`/join/${event.joinCode}`))
    await surfaces.guest.getByRole('button', { name: /Rejoindre/i }).click()
    const notice = surfaces.guest.getByRole('region', { name: fr.upload.noticeTitle })
    await expect(notice).toBeVisible()

    // Playwright's Firefox crashes ("Page crashed") while axe reads this page, three times out of
    // three (nightly.yml, 2026-12-22). The rules read the same DOM in the other engines; the keyboard
    // half below is what an engine can change, and it runs everywhere.
    if (browserName !== 'firefox') {
      const { violations } = await scan(surfaces.guest)
      expect(seriousOnly(violations)).toEqual([])
    }

    await tabTo(surfaces.guest, notice.getByRole('button', { name: fr.upload.noticeAcknowledge }))
    await surfaces.guest.keyboard.press('Enter')

    // The button pressed is gone; focus is on the picker, so the next Enter opens it
    // rather than starting again from the top of the page.
    await expect(surfaces.guest.getByTestId('photo-input')).toBeFocused()
  })

  test('every control is reachable with one thumb', async ({ app, surfaces }) => {
    // 44 px is the floor. A guest is holding a drink in the other hand, in a dark room,
    // and a 32 px button means three taps to hit it once.
    const event = await app.seedEvent({ slug: 'anniversaire' })
    await surfaces.guest.goto(app.url(`/join/${event.joinCode}`))

    // The join page resolves the code on mount and swaps its form, and `boundingBox()` does not
    // retry: wait for the button that stays, then poll its height rather than read it once.
    const submit = surfaces.guest.getByRole('button', { name: /Rejoindre/i })
    await expect(submit).toBeVisible()

    await expect
      .poll(async () => (await submit.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(44)
  })

  test('the whole join flow works from the keyboard alone', async ({ app, surfaces }) => {
    const event = await app.seedEvent({ slug: 'kermesse' })
    await surfaces.guest.goto(app.url('/join'))

    // Reached by tabbing, not by a count: `/join` does not autofocus the code field, and
    // the first stop is the skip link, which is correct practice and covered below.
    const code = surfaces.guest.getByLabel(fr.join.codeLabel)
    await tabTo(surfaces.guest, code)
    await expect(code).toBeFocused()

    await surfaces.guest.keyboard.type(event.joinCode)
    // Enter in a text field submits the form it belongs to. A guest who reaches for
    // the on-screen keyboard's return key must not be stuck.
    await surfaces.guest.keyboard.press('Enter')

    await expect(surfaces.guest).toHaveURL(/\/e\/[^/]+\/upload/)
  })

  test('the skip link is the first stop and leads to the main content', async ({
    app,
    surfaces,
    browserName,
  }) => {
    // It is in the tab order of every surface, so it is the first thing a keyboard user
    // meets — and the easiest thing to break without anyone noticing, because it is
    // invisible until it is focused. Both halves are asserted: that focus reveals it,
    // and that it points at a landmark that exists.
    await surfaces.guest.goto(app.url('/join'))

    const skip = surfaces.guest.getByRole('link', { name: fr.shell.skipToContent })

    // Reaching it by `Tab` is asserted everywhere except WebKit, where Safari leaves
    // links out of the sequential focus order unless the user turns on Full Keyboard
    // Access. That is a browser default, not a defect here: the sibling test that tabs
    // into the join *field* passes on WebKit, because form controls are focusable there
    // either way. Skipping the whole test would be the lazy read — everything below this
    // line is engine-independent and is the half most likely to break.
    if (browserName === 'webkit') {
      await skip.focus()
    } else {
      await surfaces.guest.keyboard.press('Tab')
    }
    await expect(skip).toBeFocused()

    // Parked off-screen with a transform and slid back on focus (AppShell.module.css).
    // A skip link that stays off-screen while focused is one a sighted keyboard user
    // cannot follow, and `toBeVisible` alone would not notice — polled because the slide
    // back is a transition.
    await expect.poll(async () => (await skip.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0)

    const href = await skip.getAttribute('href')
    expect(href).toMatch(/^#\S+$/)

    await surfaces.guest.keyboard.press('Enter')
    await expect.poll(() => new URL(surfaces.guest.url()).hash).toBe(href)

    // The target has to be the main landmark itself. A skip link whose fragment names an
    // id nothing carries any more still changes the URL and still does nothing at all.
    await expect(surfaces.guest.locator(`main[id="${(href ?? '#').slice(1)}"]`)).toHaveCount(1)
  })

  test('the focus ring is visible on the field a guest is typing in', async ({ app, surfaces }) => {
    const event = await app.seedEvent({ slug: 'salon' })
    await surfaces.guest.goto(app.url(`/join/${event.joinCode}`))

    // The join page resolves the code on mount and swaps its form for the welcome: a focus given
    // before the swap lands on a field React then removes (webkit-mobile, CI), and the ring is
    // read off an element that is no longer there. Wait for the welcome, focus, and check it held.
    await expect(
      surfaces.guest.getByRole('heading', { level: 1, name: /^Bienvenue/ }),
    ).toBeVisible()
    const field = surfaces.guest.getByLabel(/Votre prénom/i)
    await field.focus()
    await expect(field).toBeFocused()

    // base.css styles `:focus-visible` with a box-shadow and never removes the outline
    // without a replacement. Either mechanism is fine; neither being present is not.
    await expect
      .poll(() =>
        field.evaluate((node) => {
          const style = getComputedStyle(node)
          return style.boxShadow !== 'none' || style.outlineStyle !== 'none'
        }),
      )
      .toBe(true)
  })
})

test.describe('the shared gallery', () => {
  test('the album and its viewer have no serious violation', async ({ app, surfaces }) => {
    // Roadmap §4.1: the page somebody who was never at the event opens from a message.
    const event = await app.seedEvent({ slug: 'album-a11y' })
    await joinAndUpload(surfaces.guest, app, event.joinCode, { caption: 'Les confettis' })
    await surfaces.host.goto(app.url(`/admin/events/${event.slug}/moderation`))
    await surfaces.host
      .getByTestId('moderation-card')
      .first()
      .getByRole('button', { name: /Publier/i })
      .click()
    await expect(surfaces.host.getByTestId('moderation-card')).toHaveCount(0)
    const created = await surfaces.host.request.post(
      app.url(`/api/events/${event.slug}/share-link`),
      { data: {}, headers: await csrfHeaders(surfaces.host.request, app) },
    )
    const { url } = (await created.json()) as { url: string }

    await surfaces.projector.goto(url)
    await expect(
      surfaces.projector.getByRole('button', { name: fr.gallery.openPhoto(1) }),
    ).toBeVisible()
    expect(seriousOnly((await scan(surfaces.projector)).violations)).toEqual([])

    await surfaces.projector.getByRole('button', { name: fr.gallery.openPhoto(1) }).click()
    const viewer = surfaces.projector.getByRole('dialog')
    await expect(viewer).toBeVisible()
    // The panel fades in over `--duration-base`, and axe measures contrast on whatever
    // frame it finds — mid-fade, every colour is blended with the backdrop. Settled first,
    // so what is measured is the panel a guest reads.
    await viewer.evaluate((node) =>
      Promise.all(node.getAnimations({ subtree: true }).map((running) => running.finished)),
    )
    expect(seriousOnly((await scan(surfaces.projector)).violations)).toEqual([])
  })
})

test.describe('the host surface', () => {
  test('the login page has no serious violation', async ({ app, surfaces }) => {
    await surfaces.host.goto(app.url('/login'))

    const { violations } = await scan(surfaces.host)

    expect(seriousOnly(violations)).toEqual([])
  })

  test('the dashboard has no serious violation', async ({ app, surfaces }) => {
    await signInAsHost(surfaces.host, app)

    const { violations } = await scan(surfaces.host)

    expect(seriousOnly(violations)).toEqual([])
  })

  test('the security page, with its e-mail section, has no serious violation and its switches are reached from the keyboard', async ({
    browser,
  }, testInfo) => {
    // Its own server with a relay: the section is offered only where the box writes to its hosts (spec 32).
    const sink = await startSmtpSink()
    const mailing = await startTestApp({
      worker: testInfo.workerIndex,
      env: { SMTP_URL: `smtp://127.0.0.1:${sink.port}`, MAIL_FROM: 'no-reply@eventslide.test' },
    }).catch(async (error: unknown) => {
      await sink.close()
      throw error
    })
    const context = await browser.newContext({ baseURL: mailing.baseUrl, locale: SUITE_LOCALE })
    try {
      const page = await context.newPage()
      await signInAsHost(page, mailing)
      await page.goto(mailing.url('/admin/security'))
      const switchOne = page.getByRole('checkbox', { name: fr.auth.mailPreferences.rsvpLabel })
      await expect(switchOne).toBeVisible()

      const { violations } = await scan(page)
      expect(seriousOnly(violations)).toEqual([])

      await tabTo(page, switchOne)
      await page.keyboard.press('Space')
      await expect(switchOne).not.toBeChecked()
      await expect
        .poll(
          async () =>
            (await (await page.request.get(mailing.url('/api/me/mail-preferences'))).json()).rsvp,
        )
        .toBe(false)
      const after = await scan(page)
      expect(seriousOnly(after.violations)).toEqual([])
    } finally {
      await context.close()
      await mailing.dispose()
      await sink.close()
    }
  })

  test('the moderation console has no serious violation', async ({ app, surfaces }) => {
    const event = await app.seedEvent({ slug: 'convention' })
    await signInAsHost(surfaces.host, app)
    await joinAndUpload(surfaces.guest, app, event.joinCode, { displayName: 'Tom' })
    await surfaces.host.goto(app.url(`/admin/events/${event.slug}/moderation`))
    await expect(surfaces.host.getByTestId('moderation-card').first()).toBeVisible()

    const { violations } = await scan(surfaces.host)

    expect(seriousOnly(violations)).toEqual([])
  })

  test('the Table screen has no serious violation, on each of its five entries', async ({
    app,
    surfaces,
  }) => {
    const { host } = surfaces
    await signInAsHost(host, app)
    const event = await seedTableEvent(host, app, 'table-a11y')
    await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
    await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()

    for (const name of [
      fr.admin.tablePanelObject,
      fr.admin.tablePanelCollection,
      fr.admin.tablePanelContent,
      fr.admin.tablePanelColour,
      fr.admin.tablePanelPrint,
    ]) {
      await host.getByRole('tab', { name }).click()
      await expect(host.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true')
      const { violations } = await scan(host)
      expect(seriousOnly(violations), name).toEqual([])
    }
  })

  test('a decision button says which photo it acts on', async ({ app, surfaces }) => {
    // "Publier" three hundred times in a row tells a screen-reader user nothing about
    // which photo they are about to put on a screen in front of the room.
    const event = await app.seedEvent({ slug: 'fete' })
    await signInAsHost(surfaces.host, app)
    await joinAndUpload(surfaces.guest, app, event.joinCode, { displayName: 'Léa' })
    await surfaces.host.goto(app.url(`/admin/events/${event.slug}/moderation`))

    const card = surfaces.host.getByTestId('moderation-card').first()
    await expect(card).toBeVisible()
    const label = await card
      .getByRole('button', { name: /Publier/i })
      .evaluate((node) => node.getAttribute('aria-label') ?? node.textContent ?? '')

    expect(label.length).toBeGreaterThan('Publier'.length)
  })

  test('the moderation card is a real control, not a clickable div', async ({ app, surfaces }) => {
    // The exact 1.0 defect: `<div onClick>` with `role="button"` bolted on and no
    // focus treatment, so the whole screen was unusable by keyboard.
    const event = await app.seedEvent({ slug: 'gala-a11y' })
    await signInAsHost(surfaces.host, app)
    await joinAndUpload(surfaces.guest, app, event.joinCode, { displayName: 'Tom' })
    await surfaces.host.goto(app.url(`/admin/events/${event.slug}/moderation`))

    const card = surfaces.host.getByTestId('moderation-card').first()
    await expect(card).toBeVisible()

    // Whatever the card itself is, the actions inside it must be real buttons and the
    // selection a real checkbox.
    await expect(card.getByRole('button').first()).toBeVisible()
    const interactive = await card.evaluate(
      (node) => node.querySelectorAll('button, input, a[href]').length,
    )
    expect(interactive).toBeGreaterThan(0)
  })
})

test.describe('the projected surface', () => {
  test('the wall is operable from the keyboard for the host who walks up', async ({
    app,
    surfaces,
  }) => {
    // The wall assumes no input device, but a host does occasionally walk over. Space
    // must pause rather than scroll the page.
    const event = await app.seedEvent({ slug: 'mariage-wall' })
    await surfaces.projector.goto(wallUrl(app, event.slug))
    await expect(surfaces.projector.getByTestId('wall-empty')).toBeVisible()

    await surfaces.projector.keyboard.press('Space')

    // The page must not have scrolled — the wall is full-bleed and there is nowhere to
    // scroll to, so a scroll means the key was not handled.
    const scrolled = await surfaces.projector.evaluate(() => window.scrollY)
    expect(scrolled).toBe(0)
  })

  test('the empty state is announced, not just drawn', async ({ app, surfaces }) => {
    const event = await app.seedEvent({ slug: 'gala-wall' })
    await surfaces.projector.goto(wallUrl(app, event.slug))

    // The join code is the actionable content on that screen, so it has to be text a
    // reader can reach rather than part of an image.
    await expect(surfaces.projector.getByText(event.joinCode, { exact: true })).toBeVisible()
  })
})

test.describe('the browser tab', () => {
  test('tells the guest page, the console and the wall apart', async ({ app, surfaces }) => {
    // WCAG 2.4.2. Every address used to carry the same `<title>EventSlide</title>`, so a
    // host with the console, the wall and a phone's join page open could not tell the tabs
    // apart. Three surfaces, three titles, read from a real document.
    const event = await app.seedEvent({ slug: 'onglets' })
    await surfaces.guest.goto(app.url(`/join/${event.joinCode}`))
    await signInAsHost(surfaces.host, app)
    await surfaces.projector.goto(wallUrl(app, event.slug))

    await expect(surfaces.guest).toHaveTitle(`${fr.titles.join} · ${fr.app.name}`)
    await expect(surfaces.host).toHaveTitle(`${fr.titles.dashboard} · ${fr.app.name}`)
    await expect(surfaces.projector).toHaveTitle(`${fr.titles.wall} · ${fr.app.name}`)
  })
})

test.describe('self-service signup (spec 31)', () => {
  test('the form, the inbox page, the confirmation page, the operator’s list and its two dialogs have no serious violation', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(150_000)
    test.skip(
      testInfo.project.name !== 'chromium-desktop',
      'One project is enough: the case boots a server and a mail relay of its own',
    )
    const box = await startSignupBox(testInfo, { mode: 'review' })
    const { app, sink } = box
    const factor = await enrolOperator(app)
    const context = await browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })

    try {
      const page = await context.newPage()
      const audit = async (): Promise<void> => {
        // A dialog fades in: a scan taken mid-fade reads washed-out text as a contrast failure.
        await page.evaluate(() =>
          Promise.allSettled(
            document
              .getAnimations()
              .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
              .map((a) => a.finished),
          ),
        )
        const { violations } = await scan(page)
        expect(seriousOnly(violations)).toEqual([])
      }

      await page.goto(app.url('/signup'))
      await expect(page.getByRole('heading', { name: fr.signup.title })).toBeVisible()
      await audit()

      // The form with its errors showing: the messages are the part most likely to be unlabelled.
      await page.getByRole('button', { name: fr.signup.submit }).click()
      await expect(page.getByText(fr.signup.clientNameMissing)).toBeVisible()
      await audit()

      await page.getByLabel(fr.auth.email).fill('a11y@visiteur.example')
      await page.getByLabel(fr.signup.clientName).fill('Association Les Pieds Agiles')
      await page.getByRole('button', { name: fr.signup.submit }).click()
      await expect(page.getByRole('heading', { name: fr.signup.sentTitle })).toBeVisible()
      await audit()

      await expect
        .poll(() => linkIn(sink, 'a11y@visiteur.example', '', /\/signup\/confirm\/[A-Za-z0-9_-]+/))
        .not.toBeNull()
      await page.goto(
        linkIn(sink, 'a11y@visiteur.example', '', /https?:\/\/\S+\/signup\/confirm\/\S+/) ?? '',
      )
      await expect(page.getByRole('heading', { name: fr.signup.confirmTitle })).toBeVisible()
      await audit()
      await page.getByRole('button', { name: fr.signup.confirmSubmit }).click()
      await expect(page.getByRole('heading', { name: fr.signup.reviewTitle })).toBeVisible()
      await audit()

      // The operator's list, with one request waiting.
      await page.goto(app.url('/login'))
      await page.getByLabel(fr.auth.email).fill(app.owner.email)
      await page.getByLabel(fr.auth.password).fill(app.owner.password)
      await page.getByRole('button', { name: fr.auth.submit }).click()
      await page.getByLabel(fr.auth.secondFactorCode).fill(totp(factor.secret, currentStep() + 1))
      await page.getByRole('button', { name: fr.auth.secondFactorSubmit }).click()
      await page.waitForURL(/\/admin(?:\/(?!password))?/)
      await page.goto(app.url('/admin/site/signups'))
      await expect(
        page.getByRole('button', { name: fr.siteSignups.approve, exact: true }),
      ).toBeVisible()
      await audit()

      // Both decisions open a dialog: each is a place a label can be missing.
      await page.getByRole('button', { name: fr.siteSignups.approve, exact: true }).click()
      const approval = page.getByRole('dialog', {
        name: fr.siteSignups.approveTitle('Association Les Pieds Agiles'),
      })
      await expect(
        approval.getByRole('button', { name: fr.siteSignups.approveConfirm }),
      ).toBeVisible()
      await audit()
      await page.keyboard.press('Escape')
      await expect(approval).toHaveCount(0)

      await page.getByRole('button', { name: fr.siteSignups.refuse, exact: true }).click()
      const refusal = page.getByRole('dialog', {
        name: fr.siteSignups.refuseTitle('Association Les Pieds Agiles'),
      })
      await expect(refusal.getByLabel(fr.siteSignups.notify)).toBeVisible()
      await audit()
      await page.keyboard.press('Escape')
      await expect(refusal).toHaveCount(0)

      // The announcements page (spec 32, A8): the form, the preview, the confirmation and the past ones.
      // The audience is the active accounts that own a client: the operator becomes one, so the send button is live.
      ownAClient(app, app.owner.email)
      await page.goto(app.url('/admin/site/announcements'))
      await expect(
        page.getByRole('heading', { level: 1, name: fr.siteAnnouncements.title }),
      ).toBeVisible()
      await audit()
      await page.getByLabel(fr.siteAnnouncements.subject).fill('Nouvelles conditions')
      await page.getByLabel(fr.siteAnnouncements.text).fill('Elles changent le 1er janvier.')
      await expect(page.getByRole('region', { name: fr.siteAnnouncements.preview })).toContainText(
        'Nouvelles conditions',
      )
      await audit()
      await expect(
        page.getByRole('status').filter({ hasText: fr.siteAnnouncements.audience(1) }),
      ).toBeVisible()
      await page.getByRole('button', { name: fr.siteAnnouncements.send }).click()
      await expect(
        page.getByRole('dialog', { name: fr.siteAnnouncements.confirmTitle }),
      ).toBeVisible()
      await audit()
    } finally {
      await context.close()
      await box.close()
    }
  })

  test('the confirmation page that chooses the password has no serious violation, with its errors showing (spec 37)', async ({
    browser,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium-desktop',
      'One project is enough: the case boots a server and a mail relay of its own',
    )
    test.setTimeout(150_000)
    const box = await startSignupBox(testInfo, { mode: 'open', terms: true })
    const { app, sink } = box
    const context = await browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })

    try {
      const page = await context.newPage()
      await page.goto(app.url('/signup'))
      await page.getByLabel(fr.auth.email).fill('mdp@visiteur.example')
      await page.getByLabel(fr.signup.clientName).fill('Fête au village')
      await page.getByRole('button', { name: fr.signup.submit }).click()
      await expect(page.getByRole('heading', { name: fr.signup.sentTitle })).toBeVisible()
      await expect
        .poll(() =>
          linkIn(sink, 'mdp@visiteur.example', '', /https?:\/\/\S+\/signup\/confirm\/\S+/),
        )
        .not.toBeNull()
      await page.goto(
        linkIn(sink, 'mdp@visiteur.example', '', /https?:\/\/\S+\/signup\/confirm\/\S+/) ?? '',
      )
      await expect(
        page.getByRole('button', { name: fr.signup.confirmPasswordSubmit }),
      ).toBeVisible()
      const audit = async (): Promise<void> => {
        const { violations } = await scan(page)
        expect(seriousOnly(violations)).toEqual([])
      }
      await audit()

      // Sent empty: the messages are the part most likely to be unlabelled.
      await page.getByRole('button', { name: fr.signup.confirmPasswordSubmit }).click()
      await expect(page.getByText(fr.errors['accountName.empty'])).toBeVisible()
      await audit()
    } finally {
      await context.close()
      await box.close()
    }
  })

  test('the page of a request the disk guard held has no serious violation', async ({
    browser,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium-desktop',
      'One project is enough: the case boots a server and a mail relay of its own',
    )
    test.setTimeout(150_000)
    const box = await startSignupBox(testInfo, {
      mode: 'open',
      env: { MIN_FREE_DISK_BYTES: '900000000000000' },
    })
    const { app, sink } = box
    const context = await browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })

    try {
      const page = await context.newPage()
      await page.goto(app.url('/signup'))
      await page.getByLabel(fr.auth.email).fill('retenu@visiteur.example')
      await page.getByLabel(fr.signup.clientName).fill('Fête au village')
      await page.getByRole('button', { name: fr.signup.submit }).click()
      await expect(page.getByRole('heading', { name: fr.signup.sentTitle })).toBeVisible()
      await expect
        .poll(() =>
          linkIn(sink, 'retenu@visiteur.example', '', /https?:\/\/\S+\/signup\/confirm\/\S+/),
        )
        .not.toBeNull()
      await page.goto(
        linkIn(sink, 'retenu@visiteur.example', '', /https?:\/\/\S+\/signup\/confirm\/\S+/) ?? '',
      )
      await page.getByRole('button', { name: fr.signup.confirmSubmit }).click()
      await expect(page.getByRole('heading', { name: fr.signup.pendingTitle })).toBeVisible()

      const { violations } = await scan(page)
      expect(seriousOnly(violations)).toEqual([])
    } finally {
      await context.close()
      await box.close()
    }
  })
})
