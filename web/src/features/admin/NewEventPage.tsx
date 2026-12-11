import { useId, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../design-system/components/Button'
import { Field } from '../../design-system/components/Field'
import { Notice } from '../../design-system/components/Notice'
import { TextInput } from '../../design-system/components/TextInput'
import {
  isAmbianceInSeason,
  seasonReferenceDate,
  type PlainAmbiance,
} from '../../design-system/ambianceSeasons'
import { useLocale, useTranslations } from '../../lib/i18n/useTranslations'
import { SLUG_MAX_LENGTH, SLUG_SUFFIX_WIDTH, slugify } from '../../lib/slugify'
import { eventCreationBlocked } from '../../lib/ceilingLevels'
import { useAbout } from '../../lib/useAbout'
import { CeilingBanner } from './components/CeilingBanner'
import { EventTemplatePicker } from './components/EventTemplatePicker'
import { SeasonalAmbiancePicker } from './components/SeasonalAmbiancePicker'
import { SuspensionScreen } from './components/SuspensionScreen'
import { useClientLimits } from '../../lib/useClientLimits'
import { useCreateEvent } from './hooks/useEventActions'
import styles from './NewEventPage.module.css'
import type { EventTemplateKey } from '../../lib/api/dto'

/**
 * The printed start the API takes (`startsAt`, an instant in UTC) for the day the host picked: noon
 * on that day where the host is, so the same calendar day reads back in any zone near theirs. `null`
 * while the field is empty.
 */
const startsAtOf = (day: string): string | null => {
  if (day === '') return null
  const noon = new Date(`${day}T12:00:00`)
  return Number.isNaN(noon.getTime()) ? null : noon.toISOString()
}

export interface NewEventPageProps {
  /** Today, for the season the ambiances are judged on when no day is typed. Tests inject it. */
  readonly today?: Date
}

/** Surface: the host's laptop, usually the day before the event. */
export function NewEventPage({ today }: NewEventPageProps = {}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const create = useCreateEvent()
  const { clients, contact } = useClientLimits()
  // `ALLOW_CUSTOM_SLUGS` and `EVENT_SLUG_SUFFIX`, as the box states them: a box that refuses an address
  // the host typed (`400 event.customSlugNotAllowed`) is not offered the field to type it in.
  const { customSlugs, slugSuffix } = useAbout().features
  const suspended = clients.some((client) => client.suspended)
  // The refusal is a `409` after the fact and its sentence used to appear under the template list,
  // below the fold. Said here, before the press, and the button stays out of reach until it could work.
  const blocked = eventCreationBlocked(clients)
  const blockedReason = useId()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [day, setDay] = useState('')
  /** `null` is "Sans modèle", which is what a host who does not choose one gets. */
  const [template, setTemplate] = useState<EventTemplateKey | null>(null)
  /** The in-season ambiance picked under the templates; `null` keeps the template's own. */
  const [ambiance, setAmbiance] = useState<PlainAmbiance | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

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

  // Read once per visit, so a form left open over midnight does not re-theme under the host's hand.
  const opened = useMemo(() => today ?? new Date(), [today])
  const seasonDay = seasonReferenceDate(startsAtOf(day), opened)
  const changeDay = (next: string) => {
    setDay(next)
    // A choice that falls out of season with the new date is dropped, for good: it does not come
    // back if the host types the first date again.
    if (
      ambiance !== null &&
      !isAmbianceInSeason(ambiance, seasonReferenceDate(startsAtOf(next), opened))
    ) {
      setAmbiance(null)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFailure(null)

    const startsAt = startsAtOf(day)

    void create
      .run('create', {
        name: name.trim(),
        // Absent, not empty: the server derives the slug from the name when the field
        // is omitted, and an empty string would be a validation failure instead.
        ...(ownSlug ? { slug: slugify(slug) } : {}),
        // Absent when the host gave no day: the API takes none as "no printed start".
        ...(startsAt === null ? {} : { startsAt }),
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
      .then((result) => {
        if (!result.ok) {
          setFailure(result.message)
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
            <Field label={t.admin.eventName} hint={t.admin.eventNameHint}>
              {(control) => (
                <TextInput
                  {...control}
                  name="name"
                  autoComplete="off"
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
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
                  onChange={(event) => changeDay(event.target.value)}
                />
              )}
            </Field>

            {/* The hint already opens with "Facultatif", so `Field`'s own optional marker
            would say it twice in the same breath. */}
            {customSlugs ? (
              <Field label={t.admin.slug} hint={t.admin.slugHint}>
                {(control) => (
                  <TextInput
                    {...control}
                    name="slug"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={slug}
                    onChange={(event) => setSlug(event.target.value)}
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

            {/*
          After the address rather than before it: the name is what the form is for and
          the address is derived from it, so the two stay together at the top and the
          policy decision — which is optional, and which the host may not have an opinion
          about — comes last.
        */}
            <EventTemplatePicker value={template} disabled={create.busy} onChange={setTemplate} />

            {/* Under the templates, since it comes on top of one: the ambiances of the date, if any. */}
            <SeasonalAmbiancePicker
              value={ambiance}
              disabled={create.busy}
              on={seasonDay}
              onChange={setAmbiance}
            />

            {failure === null ? null : (
              <Notice tone="danger" role="alert" variant="boxed">
                {failure}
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
                loading={create.busy}
                disabled={blocked}
                {...(blocked ? { 'aria-describedby': blockedReason } : {})}
              >
                {t.admin.create}
              </Button>
              <Link to="/admin">{t.app.cancel}</Link>
            </div>
          </form>
        </>
      )}
    </div>
  )
}
