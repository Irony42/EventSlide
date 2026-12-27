import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../design-system/components/Button'
import { Field } from '../../design-system/components/Field'
import { Notice } from '../../design-system/components/Notice'
import { SelectField } from '../../design-system/components/SelectField'
import { TextInput } from '../../design-system/components/TextInput'
import {
  isAmbianceInSeason,
  seasonReferenceDate,
  type PlainAmbiance,
} from '../../design-system/ambianceSeasons'
import { useLocale, useTranslations } from '../../lib/i18n/useTranslations'
import { localInputToInstant } from '../../lib/invite/inviteTexts'
import { browserTimeZone, eveningZone } from '../../lib/invite/timeZones'
import { SLUG_MAX_LENGTH, SLUG_SUFFIX_WIDTH, slugify } from '../../lib/slugify'
import { eventCreationBlocked } from '../../lib/ceilingLevels'
import { canDuplicateEvent } from '../../lib/eventLifecycle'
import { useAbout, useAboutHeard } from '../../lib/useAbout'
import { useSession } from '../../lib/useSession'
import { CeilingBanner } from './components/CeilingBanner'
import { DuplicateSummary } from './components/DuplicateSummary'
import { EventTemplatePicker } from './components/EventTemplatePicker'
import { SeasonalAmbiancePicker } from './components/SeasonalAmbiancePicker'
import { SuspensionScreen } from './components/SuspensionScreen'
import { useClientLimits } from '../../lib/useClientLimits'
import { useEventList } from './hooks/useEventData'
import { useCreateEvent, useDuplicateEvent } from './hooks/useEventActions'
import { retentionCapOf } from './eventTemplates'
import styles from './NewEventPage.module.css'
import type { EventTemplateKey } from '../../lib/api/dto'

/** Noon of the typed day, only to judge the season of the ambiances: `null` while the field is empty. */
const startsAtOf = (day: string): string | null => {
  if (day === '') return null
  const noon = new Date(`${day}T12:00:00`)
  return Number.isNaN(noon.getTime()) ? null : noon.toISOString()
}

/** `EventName.maxLength`: a prefilled copy name is cut here, so the first press cannot be refused for length. */
const NAME_MAX_LENGTH = 80

/** Whether a refusal is about the address, the one the host typed or the one derived from the name. */
const isAboutAddress = (code: string | undefined): boolean =>
  code === 'event.slugUnavailable' || code?.startsWith('slug.') === true

/**
 * Whether the request schema refused the address alone, before any address rule could name it. The form
 * folds what is typed, which leaves it one thing to refuse: fewer than two characters.
 */
const isAddressTooShort = (code: string | undefined, fields: unknown): boolean =>
  code === 'request.invalid' && fields === 'slug'

/** The select's value for "start from nothing". An address cannot be empty, so the two cannot meet. */
const FROM_SCRATCH = ''

export interface NewEventPageProps {
  /** Today, for the season the ambiances are judged on when no day is typed. Tests inject it. */
  readonly today?: Date
}

/** Surface: the host's laptop, usually the day before the event. */
export function NewEventPage({ today }: NewEventPageProps = {}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const create = useCreateEvent()
  const duplicate = useDuplicateEvent()
  const limits = useClientLimits()
  const { clients, contact } = limits
  // `ALLOW_CUSTOM_SLUGS` and `EVENT_SLUG_SUFFIX`, as the box states them: a box that refuses an address
  // the host typed (`400 event.customSlugNotAllowed`) is not offered the field to type it in.
  const { customSlugs, slugSuffix, siteAdmin } = useAbout().features
  // What the template cards may announce as retention (see `retentionCapOf`).
  const aboutHeard = useAboutHeard()
  const { session } = useSession()
  const operator = session?.authenticated === true ? session.user.canOperateSite : null
  const retentionCap = retentionCapOf({
    known: aboutHeard && (!siteAdmin || (operator !== null && !limits.loading && !limits.failed)),
    operator: operator === true,
    clients,
  })
  const suspended = clients.some((client) => client.suspended)
  // The refusal is a `409` after the fact and its sentence used to appear under the template list,
  // below the fold. Said here, before the press, and the button stays out of reach until it could work.
  const blocked = eventCreationBlocked(clients)
  const blockedReason = useId()
  const navigate = useNavigate()

  /**
   * What the host typed in the name box, or `null` while they have not touched it: an untouched
   * box follows the evening they start from (`<name> (copie)`), a touched one is theirs.
   */
  const [typedName, setTypedName] = useState<string | null>(null)
  const [slug, setSlug] = useState('')
  /** `null` while the host has not touched the box, which then shows the day given at signup. */
  const [typedDay, setDay] = useState<string | null>(null)
  const [time, setTime] = useState('')
  const [timeProblem, setTimeProblem] = useState<string | null>(null)
  /** `null` is "Sans modèle", which is what a host who does not choose one gets. */
  const [template, setTemplate] = useState<EventTemplateKey | null>(null)
  /** The in-season ambiance picked under the templates; `null` keeps the template's own. */
  const [ambiance, setAmbiance] = useState<PlainAmbiance | null>(null)
  const [failure, setFailure] = useState<{
    readonly message: string
    readonly aboutAddress: boolean
    readonly aboutName: boolean
  } | null>(null)

  // Starting from one of the host's own evenings ("Repartir d'une de vos soirées"). The list is the
  // dashboard's: only the evenings they own are offered, since a copy is the owner's act.
  const mine = useEventList()
  const owned = useMemo(
    () => (mine.data ?? []).filter((candidate) => canDuplicateEvent(candidate.role)),
    [mine.data],
  )
  // Only an account whose list of evenings is in and empty, a shared one counting, is offered it
  // (spec 54, point 2.3); the server offers it to nobody else than such an account's owner.
  const signupDay = clients.find((client) => client.firstEventDay !== null)?.firstEventDay
  const day = typedDay ?? (mine.data?.length === 0 ? (signupDay ?? '') : '')
  const requested = useSearchParams()[0].get('from')
  /** `undefined`: follow `?from=`; `FROM_SCRATCH`: the host chose to start from nothing; else a slug. */
  const [choice, setChoice] = useState<string | undefined>(undefined)
  const wanted = choice === undefined ? requested : choice === FROM_SCRATCH ? null : choice
  const source = wanted === null ? undefined : owned.find((candidate) => candidate.slug === wanted)
  // A `?from=` that names nothing of theirs: said once the list is in, and the form stays a plain one.
  const unknownSource =
    choice === undefined && requested !== null && mine.data !== null && source === undefined
  /**
   * A `?from=` link whose list has not come in yet: the form cannot say whether it is a copy or a new
   * evening, so it is not submittable. Pressed now, it would create a blank event the host takes for
   * the copy. A list that failed to load ends the wait (the form is then a plain one).
   */
  const awaitingSource =
    choice === undefined && requested !== null && mine.data === null && mine.error === null
  // The venue's zone: a copy keeps its source's, a new evening takes the one the host is in.
  const zone = source?.timeZone ? eveningZone(source.timeZone) : browserTimeZone()
  /** Either write is running: the one form stays still for both. */
  const busy = create.busy || duplicate.busy
  const name =
    typedName ??
    (source === undefined
      ? ''
      : Array.from(t.admin.duplicate.copyName(source.name)).slice(0, NAME_MAX_LENGTH).join(''))

  /**
   * Whether the host wrote an address of their own. A box holding only spaces did not: the
   * form sends none and the server derives one from the name, so the preview and the
   * submit below ask this one question rather than two that differ by a `trim`.
   */
  const ownSlug = slug.trim().length > 0

  /**
   * Whether the server will append its random ending: only to an address it derives itself, never
   * to one the host typed.
   */
  const randomEnding = !ownSlug && slugSuffix === 'random'

  /**
   * What the address will be, or its base when the server adds a random ending.
   *
   * Derived with the same function the server uses when `slug` is left out, and cut where it cuts
   * before its ending, so the preview cannot promise an address the server will not give. A host
   * who types their own slug sees theirs folded the same way, because that is what gets stored.
   */
  const preview = ownSlug
    ? slugify(slug)
    : slugify(name, randomEnding ? SLUG_MAX_LENGTH - SLUG_SUFFIX_WIDTH : SLUG_MAX_LENGTH)

  // « Plus d'options » never hides a value or a refusal (spec 55, 3.5): it opens on what it holds, and
  // stays open while it does.
  const [moreOpen, setMoreOpen] = useState(false)
  // A refusal about the address is said under the field that mends it, where there is one.
  const addressRefusal = customSlugs && failure?.aboutAddress === true ? failure : null
  const holdsSomething =
    slug.trim().length > 0 || source !== undefined || unknownSource || addressRefusal !== null
  if (holdsSomething && !moreOpen) setMoreOpen(true)

  const addressRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const field = addressRef.current
    if (addressRefusal === null || field === null) return
    field.focus({ preventScroll: true })
    // To the middle: the sentence under it must not end up behind the stuck « Créer ».
    field.scrollIntoView?.({ block: 'center', behavior: 'instant' })
  }, [addressRefusal])

  // A refusal about the name is said under its field too: the end of the form is out of a phone's sight.
  const nameRefusal = failure?.aboutName === true ? failure : null
  const nameRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const field = nameRef.current
    if (nameRefusal === null || field === null) return
    field.focus({ preventScroll: true })
    field.scrollIntoView?.({ block: 'center', behavior: 'instant' })
  }, [nameRefusal])

  /** The refusal was about that address: once it changes, it says nothing any more. */
  const forgetAddressRefusal = () => {
    if (failure?.aboutAddress === true) setFailure(null)
  }

  // Picking an evening to start from swaps the templates above the list for a summary of another height:
  // the page is scrolled by the difference, so the list stays where the host pressed it.
  const fromRef = useRef<HTMLDivElement>(null)
  const fromTop = useRef<number | null>(null)
  useLayoutEffect(() => {
    const before = fromTop.current
    fromTop.current = null
    if (before === null || fromRef.current === null) return
    const moved = fromRef.current.getBoundingClientRect().top - before
    // At once: the page scrolls smoothly by default (base.css), which would be seen as the very jump.
    if (moved !== 0) window.scrollBy({ top: moved, behavior: 'instant' })
  }, [choice])

  // Read once per visit, so a form left open over midnight does not re-theme under the host's hand.
  const opened = useMemo(() => today ?? new Date(), [today])
  const seasonDay = seasonReferenceDate(startsAtOf(day), opened)
  // A choice that falls out of season with the date is dropped, for good: it does not come back if
  // the first date returns. Judged on the day the form shows, which the date given at signup fills
  // once the reads are in, possibly after the host picked.
  if (ambiance !== null && !isAmbianceInSeason(ambiance, seasonDay)) setAmbiance(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFailure(null)

    // Without an hour the day is sent at noon in the venue's zone, and no hour is ever shown (spec 54).
    const start = day === '' ? null : localInputToInstant(`${day}T${time || '12:00'}`, zone)
    if (start !== null && !start.ok) {
      setTimeProblem(
        start.reason === 'nonexistent'
          ? t.guestInvite.host.nonexistentHour
          : t.errors['guestInvite.startsAtInvalid'],
      )
      return
    }

    // The three things only the host can say, for a new event and for a copy alike. Absent, not
    // empty: the server derives the slug from the name when the field is omitted (an empty string
    // would be a validation failure), and takes no day as "no printed start".
    const typed = {
      name: name.trim(),
      ...(ownSlug ? { slug: slugify(slug) } : {}),
      ...(start === null
        ? {}
        : { startsAt: start.instant, startTimeKnown: time !== '', timeZone: zone }),
    }

    // A copy takes its look, language and rules from the evening it starts from: no template, season
    // or language is sent, and the server refuses a body that names them.
    const answer =
      source === undefined
        ? create.run('create', {
            ...typed,
            // Same shape and the same reason. There is no "no template" value on the wire —
            // absence is what says it — so nothing is sent when the host picked none.
            ...(template === null ? {} : { template }),
            // Over the template's own ambiance, and only that. Absent when the host kept the usual one.
            ...(ambiance === null ? {} : { ambiance }),
            // The language this host is reading, right now, which becomes the language of the
            // projector in the room (roadmap 1.5). Read once here and stored on the event —
            // nothing consults the preference again, so a host who later switches their own
            // browser has not moved a screen two hundred people are looking at. The settings
            // page is where they change it deliberately.
            wallLanguage: locale,
          })
        : duplicate.run('duplicate', source.slug, typed)

    void answer.then((result) => {
      if (!result.ok) {
        const tooShort = isAddressTooShort(result.code, result.details?.['fields'])
        setFailure({
          message: tooShort ? t.errors['slug.tooShort'] : result.message,
          aboutAddress: tooShort || isAboutAddress(result.code),
          aboutName: result.code?.startsWith('eventName.') === true,
        })
        return
      }
      // Not the event's page: the logo is asked for first, once, while it is still easy to say.
      navigate(`/admin/events/${result.value.slug}/welcome`, { replace: true })
    })
  }

  return (
    <div className={styles['page']}>
      <h1 className={styles['title']}>{t.admin.newEvent}</h1>

      {/* A suspended account cannot create: it is told so here, before it fills a form the server
          would refuse (`403 client.suspended`), and the form is not offered. Otherwise the limits
          that are close come first, because the refusal of a ceiling is a `409` after the fact. */}
      {suspended ? (
        <SuspensionScreen contact={contact} />
      ) : (
        <>
          {clients.map((client) => (
            <CeilingBanner key={client.id} limits={client} contact={contact} />
          ))}

          <form className={styles['form']} onSubmit={handleSubmit} noValidate>
            <Field
              label={t.admin.eventName}
              hint={t.admin.eventNameHint}
              {...(nameRefusal === null ? {} : { error: nameRefusal.message })}
            >
              {(control) => (
                <TextInput
                  {...control}
                  ref={nameRef}
                  name="name"
                  autoComplete="off"
                  required
                  value={name}
                  onChange={(event) => {
                    setTypedName(event.target.value)
                    forgetAddressRefusal()
                    if (nameRefusal !== null) setFailure(null)
                  }}
                />
              )}
            </Field>

            <Field label={t.admin.startsAtLabel} hint={t.admin.startsAtHint}>
              {(control) => (
                <TextInput
                  {...control}
                  name="startsAt"
                  type="date"
                  value={day}
                  onChange={(event) => {
                    setDay(event.target.value)
                    setTimeProblem(null)
                  }}
                />
              )}
            </Field>

            <Field
              label={t.eveningDate.timeLabel}
              optional
              {...(timeProblem === null ? {} : { error: timeProblem })}
            >
              {(control) => (
                <TextInput
                  {...control}
                  name="startTime"
                  type="time"
                  value={time}
                  disabled={day === ''}
                  onChange={(event) => {
                    setTime(event.target.value)
                    setTimeProblem(null)
                  }}
                />
              )}
            </Field>
            {day !== '' && time !== '' ? (
              <p className={styles['noSource']}>{t.eveningDate.zone(zone)}</p>
            ) : null}

            {/* A stale « Dupliquer » link: said where the host looks, not under the folded block. */}
            {unknownSource ? (
              <Notice tone="warning" role="status" variant="boxed">
                {t.admin.duplicate.unknownSource}
              </Notice>
            ) : null}

            {source === undefined ? (
              <>
                <EventTemplatePicker
                  value={template}
                  disabled={busy}
                  onChange={setTemplate}
                  retentionCap={retentionCap}
                />

                {/* Under the templates, since it comes on top of one: the ambiances of the date, if any. */}
                <SeasonalAmbiancePicker
                  value={ambiance}
                  disabled={busy}
                  on={seasonDay}
                  onChange={setAmbiance}
                />
              </>
            ) : (
              // A copy has the look of its source: what is and is not carried is said, not asked.
              <DuplicateSummary sourceName={source.name} />
            )}

            {/* The end of the link and « Repartir d'une soirée », which few hosts touch (spec 55, 3.5). */}
            <details
              className={styles['more']}
              open={moreOpen}
              onToggle={(event) => setMoreOpen(event.currentTarget.open)}
            >
              <summary
                className={styles['moreSummary']}
                onClick={(event) => {
                  if (holdsSomething) event.preventDefault()
                }}
              >
                {t.admin.moreOptions}
              </summary>
              <div className={styles['moreBody']}>
                {/* The hint already opens with "Facultatif", so `Field`'s own optional marker
                would say it twice in the same breath. */}
                {customSlugs ? (
                  <Field
                    label={t.admin.slug}
                    hint={t.admin.slugHint}
                    {...(addressRefusal === null ? {} : { error: addressRefusal.message })}
                  >
                    {(control) => (
                      <TextInput
                        {...control}
                        ref={addressRef}
                        name="slug"
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={slug}
                        onChange={(event) => {
                          setSlug(event.target.value)
                          forgetAddressRefusal()
                        }}
                      />
                    )}
                  </Field>
                ) : null}

                {/*
              The region is mounted from the start, empty or not: a live region announces
              changes to content it already had, and one created at the same moment as its
              text is silent.
            */}
                <div className={styles['preview']}>
                  <div className={styles['previewLive']} aria-live="polite">
                    <span className={styles['previewLabel']}>{t.admin.slugPreviewLabel}</span>
                    {preview.length === 0 ? (
                      <span className={styles['previewEmpty']}>{t.admin.slugPreviewEmpty}</span>
                    ) : (
                      <span className={styles['previewValue']}>
                        {/* The whole link a guest would be given, not only its end. */}
                        {randomEnding
                          ? `${window.location.origin}/e/${preview}-`
                          : `${window.location.origin}/e/${preview}`}
                        {/* Six dots for the six characters the server draws: a shape, not text to read
                            out, since the note below says it in words. */}
                        {randomEnding ? (
                          <span className={styles['previewSuffix']} aria-hidden="true">
                            ······
                          </span>
                        ) : null}
                      </span>
                    )}
                  </div>
                  {/* Outside the live region, so a keystroke re-announces the address and not this
                      sentence with it; and only once there is an address for it to be about. */}
                  {randomEnding && preview.length > 0 ? (
                    <span className={styles['previewNote']}>{t.admin.slugRandomSuffixNote}</span>
                  ) : null}
                </div>

                {/* "Repartir d'une de vos soirées": offered once the host's list is in and holds an evening of
                    theirs to start from. */}
                {owned.length > 0 ? (
                  <div ref={fromRef}>
                    <SelectField
                      label={t.admin.duplicate.fromLabel}
                      value={source === undefined ? FROM_SCRATCH : source.slug}
                      disabled={busy}
                      options={[
                        { value: FROM_SCRATCH, label: t.admin.duplicate.fromScratch },
                        ...owned.map((candidate) => ({
                          value: candidate.slug,
                          label: candidate.name,
                        })),
                      ]}
                      onChange={(next) => {
                        // The refusal belonged to the source it came from, not to the one picked now.
                        setFailure(null)
                        fromTop.current = fromRef.current?.getBoundingClientRect().top ?? null
                        setChoice(next)
                      }}
                    />
                  </div>
                ) : mine.data !== null && mine.data.length > 0 ? (
                  // Evenings on the list, none of them theirs: a moderator's account.
                  <p className={styles['noSource']}>{t.admin.duplicate.none}</p>
                ) : null}
              </div>
            </details>

            {failure === null || addressRefusal !== null || nameRefusal !== null ? null : (
              <Notice tone="danger" role="alert" variant="boxed">
                {failure.message}
              </Notice>
            )}

            {blocked ? (
              <Notice tone="warning" variant="boxed">
                <span id={blockedReason}>{t.errors['client.ceilingReached']}</span>
              </Notice>
            ) : null}

            <div className={styles['actions']}>
              <Button
                type="submit"
                variant="primary"
                loading={busy}
                disabled={blocked || awaitingSource}
                {...(blocked ? { 'aria-describedby': blockedReason } : {})}
              >
                {source === undefined ? t.admin.create : t.admin.duplicate.submit}
              </Button>
              <Link to="/admin">{t.app.cancel}</Link>
            </div>
          </form>
        </>
      )}
    </div>
  )
}
