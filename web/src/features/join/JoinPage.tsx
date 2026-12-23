import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { LeaveEventButton } from '../../app/LeaveEventButton'
import { Button } from '../../design-system/components/Button'
import { Icon } from '../../design-system/components/Icon'
import { Card } from '../../design-system/components/Card'
import { Eyebrow } from '../../design-system/components/Eyebrow'
import { themeSurfaceProps } from '../../design-system/eventTheme'
import { Medallion } from '../../design-system/components/Medallion'
import { Ornament } from '../../design-system/components/Ornament'
import { Field } from '../../design-system/components/Field'
import { Notice } from '../../design-system/components/Notice'
import { Spinner } from '../../design-system/components/Spinner'
import { Stack } from '../../design-system/components/Stack'
import { TextInput } from '../../design-system/components/TextInput'
import { isEventLogoUrl } from '../../lib/brand'
import { formatEventStart } from '../../lib/format'
import { initialsOf } from '../../lib/initials'
import { dayLabel } from '../../lib/invite/inviteTexts'
import { readRememberedGuestSession } from '../../lib/guestSession'
import { isInstalled } from '../../lib/pwa/install'
import { useLocale, useTranslations } from '../../lib/i18n/useTranslations'
import { fromOf, useJoin } from './hooks/useJoin'
import { clearJoinNamePrefill, readJoinNamePrefill } from '../../lib/rsvp/rsvpDevice'
import styles from './JoinPage.module.css'
import { TestArrival } from './TestArrival'
import { HostGreeting } from '../../design-system/components/HostGreeting'
import { AmbianceMarker } from '../../design-system/components/AmbianceMarker'
import { GuestFx } from '../../design-system/components/GuestFx'

/**
 * The front door, on a phone. `/join/:code` and `/join`.
 *
 * Two ways in, one destination:
 *
 * - **Scanned a QR code.** The code is in the path, so it is submitted on mount. The
 *   guest pressed nothing to get here and must not have to press anything to have the
 *   code accepted. What is left is their first name, which is optional, so the screen
 *   they land on is a welcome and not a form.
 * - **Read a printed card.** They type the six characters themselves. Nothing is
 *   validated locally: the server normalises case, separators and confusable
 *   characters, and a client that rejected `h7k-2qm` would be wrong about a code the
 *   server accepts.
 *
 * **The installed app's icon opens `/join` with no code** (navigation pass, A1). A phone that
 * has joined an event before sends the guest straight back to it, from what the device
 * remembers (`lib/guestSession.ts`): no request, and the card with the code is not needed.
 * Only the installed app does this. In a browser tab `/join` is the code entry it has always
 * been, so a guest who types the next evening's code is not carried to last night's event.
 * "Ce n'est pas votre soirée ?" is the way out of both.
 *
 * The path is a path and not `?code=`, which is the 1.0 defect this whole route exists
 * to prevent: the QR page emitted `?partyname=` and the upload page read `?party`, so
 * every guest silently uploaded to the default event.
 */
/**
 * The front door. With `?test=` (spec 38) it is the rehearsal's arrival, not a welcome: see {@link TestArrival}.
 */
export function JoinPage() {
  const { code } = useParams()
  const testKey = useSearchParams()[0].get('test')
  return code !== undefined && testKey !== null && testKey !== '' ? (
    <TestArrival code={code} testKey={testKey} />
  ) : (
    <JoinScreen />
  )
}

/** The reader's own zone: the event's is not in what a guest may know, and a day is all that is shown. */
const readerTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone

function JoinScreen() {
  const t = useTranslations()
  const { locale } = useLocale()
  const { code: codeFromPath } = useParams()
  const { phase, event, error, errorCode, opensAt, join, continueToUpload, leave, reset } =
    useJoin()

  const [code, setCode] = useState(codeFromPath ?? '')
  /** Read once, at mount: the memory is not something this screen re-reads as it renders. */
  const heading = fromOf(useLocation().state)
  const [resumable] = useState(() =>
    // Not when a guest screen sent them here to type a code (`from`): they asked for that
    // event's address, and carrying them to the remembered one would hide the code entry they
    // were sent to.
    codeFromPath === undefined && heading === undefined && isInstalled()
      ? readRememberedGuestSession()
      : null,
  )
  // The first name this device gave on the invitation, if it answered there (spec 30, section 9.1).
  const [name, setName] = useState(() => readJoinNamePrefill(codeFromPath) ?? '')
  useEffect(() => {
    // Read once: it is offered here and nowhere else.
    clearJoinNamePrefill()
  }, [])

  const codeRef = useRef<HTMLInputElement>(null)
  const autoSubmitted = useRef(false)
  /**
   * Whether the guest has pressed anything yet.
   *
   * It decides between a full-screen wait — right for a scan the guest did not press
   * for — and a busy button, which keeps the form and the values they typed on screen.
   */
  const [pressed, setPressed] = useState(false)

  useEffect(() => {
    if (codeFromPath === undefined || autoSubmitted.current) return
    autoSubmitted.current = true
    join({ code: codeFromPath, displayName: null, advance: false })
  }, [codeFromPath, join])

  if (resumable !== null) {
    return <Navigate to={`/e/${encodeURIComponent(resumable.event.slug)}/upload`} replace />
  }

  const trimmedName = name.trim()
  const displayName = trimmedName.length > 0 ? trimmedName : null
  const busy = phase === 'joining'
  /**
   * A scanned code that has not answered yet. Decided from the route and not from async state,
   * so the first committed render is already the wait: the name field never shows for a frame
   * and then vanishes under a guest's thumb.
   */
  const resolvingScan = codeFromPath !== undefined && event === null && error === null

  const submit = (withName: boolean) => {
    setPressed(true)
    if (event !== null) {
      // The code already resolved on mount, so the name is the only thing left to
      // record and an empty one is nothing to ask the server about.
      if (!withName || displayName === null) {
        continueToUpload(event.slug)
        return
      }
      join({ code, displayName, advance: true })
      return
    }
    join({ code, displayName: withName ? displayName : null, advance: true })
  }

  const handleSubmit = (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault()
    // No code yet (the buttons stay in their full look and wait for it): take the guest to the field.
    if (event === null && code.trim().length === 0) {
      codeRef.current?.focus()
      return
    }
    submit(true)
  }

  const nameField = (
    <Field label={t.join.nameLabel} hint={t.join.nameHint} optional>
      {(control) => (
        <TextInput
          {...control}
          value={name}
          onChange={(changed) => setName(changed.target.value)}
          autoComplete="given-name"
          enterKeyHint="go"
        />
      )}
    </Field>
  )

  const actions = (
    <Stack gap="3">
      <Button
        type="submit"
        variant="seal"
        icon={<Icon name="arrow" />}
        size="lg"
        block
        loading={busy}
      >
        {t.join.submit}
      </Button>
      {/* Anonymity is a supported choice, so it keeps its own written control: a quiet one, since
          "Rejoindre" with an empty name does the same (spec 54, 5.12). It never sends the name
          typed or filled in above. */}
      <button
        type="button"
        className={styles['anonymous']}
        disabled={busy}
        onClick={() => submit(false)}
      >
        {t.join.anonymous}
      </button>
    </Stack>
  )

  if (event === null && !pressed && (busy || resolvingScan)) {
    return (
      <Card className={styles['card']}>
        <Stack align="center" gap="4">
          <Spinner size="lg" />
          {/* role="status" rather than a Spinner label: on a phone the wait needs to
              be readable, not only announced. */}
          <p className={styles['resolving']} role="status">
            {t.join.submitting}
          </p>
        </Stack>
      </Card>
    )
  }

  if (event !== null) {
    return (
      <>
        {/* The welcome is the first screen of the event: it wears its ambiance (ADR 0010). */}
        <AmbianceMarker
          ambiance={event.theme.ambiance}
          custom={event.theme.custom}
          groundUrl={event.theme.groundUrl}
        />
        {/* The festive ambiances' light layer, no burst: nothing is sent from here. */}
        <GuestFx ambiance={event.theme.ambiance} />
        {/* No frame (spec 42, the light touch): the carton's vocabulary only. The title read stays
            "Bienvenue à …"; what is drawn is the eyebrow and the name, hidden from assistive technology. */}
        <div
          className={styles['arrival']}
          // The event's own accent hue, as the upload and feed pages wear it: without it the arrival
          // is the ambiance's default colour and the colour jumps after "Rejoindre". The ambiance is
          // named too, because the Noces derivation reads both on one element; the ground is the marker's.
          {...themeSurfaceProps({ ...event.theme, groundUrl: null }, 'guest')}
        >
          <header className={styles['head']}>
            {/* Dropped on a short screen (see the stylesheet) when it only carries initials: on a 320 x 568
                phone it pushed the name field and "Rejoindre" below the fold. A host's logo stays. */}
            <div
              className={styles['medallion']}
              data-logo={isEventLogoUrl(event.brand?.logoUrl) ? '' : undefined}
            >
              <Medallion
                initials={initialsOf(event.name)}
                {...(isEventLogoUrl(event.brand?.logoUrl)
                  ? { logoUrl: event.brand.logoUrl, label: t.join.logoAlt(event.name) }
                  : {})}
              />
            </div>
            <h1 className="visually-hidden">{t.join.welcome(event.name)}</h1>
            <div className={styles['headDrawn']} aria-hidden="true">
              <Eyebrow>{t.carton.eyebrowWelcome}</Eyebrow>
              <p className={styles['name']}>{event.name}</p>
            </div>
            <Ornament />
            {/* The date only when the host gave a start; never a venue, which is the invitation's alone. */}
            {event.startsAt === undefined ? null : (
              <p className={styles['date']}>
                {dayLabel(new Date(event.startsAt), locale, readerTimeZone())}
              </p>
            )}
          </header>
          <HostGreeting message={event.brand?.welcomeMessage} />
          <form className={styles['form']} onSubmit={handleSubmit} noValidate>
            {/*
            The failure that belongs to the whole step rather than to one field: a name
            could not be recorded, or the connection dropped after the code had already
            resolved. A code that was refused is reported on the code field instead,
            where the correction has to happen.
          */}
            {error === null ? null : (
              <Notice tone="danger" role="alert" variant="boxed">
                {error}
              </Notice>
            )}
            {nameField}
            {actions}
            {/* A scan of somebody else's card, or last night's: the guest has no other way
              back to a code entry, and the code in the address would resolve again. */}
            <LeaveEventButton
              block
              onConfirm={() => {
                // The typed code is the one that led here: left in the box it would be offered again.
                setCode('')
                setName('')
                setPressed(false)
                leave(event.slug)
              }}
            />
          </form>
        </div>
      </>
    )
  }

  // A right code on an event that has not opened (a draft): said calmly, with no field to correct and
  // no button that leads nowhere. What is left is to try again, or to type another code.
  if (errorCode === 'event.notOpenYet') {
    const opening = opensAt === null ? null : formatEventStart(opensAt, locale)
    return (
      <div className={styles['arrival']}>
        <header className={styles['head']}>
          <Medallion icon="moon" size="sm" />
          <h1 className={styles['name']}>{t.join.notOpenYetTitle}</h1>
          <Ornament />
          {opening === null ? null : (
            <p className={styles['date']}>{t.join.notOpenYetOpensAt(opening)}</p>
          )}
          <p className={styles['hint']} role="status">
            {t.join.notOpenYetLater}
          </p>
        </header>
        <Stack gap="3">
          <Button
            variant="secondary"
            size="lg"
            block
            onClick={() => {
              // Back to the full-screen wait, so the retry does not flash the code form.
              setPressed(false)
              join({ code: code.trim(), displayName: null, advance: false })
            }}
          >
            {t.join.tryAgain}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            block
            onClick={() => {
              setCode('')
              setPressed(false)
              reset()
            }}
          >
            {t.join.otherCode}
          </Button>
        </Stack>
      </div>
    )
  }

  return (
    <div className={styles['arrival']}>
      <header className={styles['head']}>
        <h1 className="visually-hidden">{t.join.title}</h1>
        <div aria-hidden="true">
          <Eyebrow>{t.join.title}</Eyebrow>
        </div>
      </header>
      <form className={styles['form']} onSubmit={handleSubmit} noValidate>
        <Field
          label={t.join.codeLabel}
          hint={t.join.codeHint}
          {...(error === null ? {} : { error })}
        >
          {(control) => (
            <TextInput
              {...control}
              ref={codeRef}
              variant="code"
              className={styles['codeInput']}
              // Six dots in the carton's face: an empty field then draws in the face the typed code
              // wears (the face is only fetched once a glyph needs it), and a placeholder is never the label.
              placeholder="······"
              value={code}
              onChange={(changed) => setCode(changed.target.value)}
              // `text`, not `numeric`: a join code mixes letters and digits, and a
              // number pad would leave a guest hunting for the letters.
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              required
            />
          )}
        </Field>
        {/* The server answers one thing for a code it does not know, an evening that is
            over and one that has not opened (so that codes cannot be enumerated), and so does
            this line: it says what the guest can do, not which one it is. */}
        {errorCode === 'event.notFound' ? (
          // The dead album's carton in small (spec 42): a moon and the rule over the same line.
          <div className={styles['deadEnd']} role="status">
            <Medallion icon="moon" size="sm" />
            <Ornament />
            <p className={styles['hint']}>{t.join.notOpenHint}</p>
          </div>
        ) : null}
        {nameField}
        <Stack gap="3">
          <Button
            type="submit"
            variant="seal"
            icon={<Icon name="arrow" />}
            size="lg"
            block
            loading={busy}
            aria-disabled={code.trim().length === 0 || undefined}
          >
            {t.join.submit}
          </Button>
          {/* Both keep their full look while the code is empty: `aria-disabled`, not `disabled`, so
              neither fades to a grey nobody reads, and pressing either takes the guest to the missing field. */}
          <button
            type="button"
            className={styles['anonymous']}
            disabled={busy}
            aria-disabled={code.trim().length === 0 || undefined}
            onClick={() => (code.trim().length === 0 ? codeRef.current?.focus() : submit(false))}
          >
            {t.join.anonymous}
          </button>
        </Stack>
      </form>
      {/* Discreet, and a plain link: no request is made for it. The front door stays the
          guest's, and a host who typed the bare domain still has a way in (decision 1). */}
      <Link className={styles['organiser']} to="/login">
        {t.join.organiserLink}
      </Link>
    </div>
  )
}
