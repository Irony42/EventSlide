import { useEffect, useId, useState, type CSSProperties, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { HostBreadcrumb } from '../../app/HostBreadcrumb'
import { useSharedReplace } from '../../app/eventChrome'
import { HostEventsLink } from '../../app/HostEventsLink'
import { Button } from '../../design-system/components/Button'
import { LoadFailure, Pending } from '../../design-system/components/Async'
import { Notice } from '../../design-system/components/Notice'
import { useToast } from '../../design-system/components/useToast'
import {
  CURATED_ACCENT_HUES,
  CURATED_ACCENT_NAMES,
  THEME_FACES,
  THEME_GROUNDS,
} from '../../design-system/eventTheme'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { messageForCode } from '../../lib/i18n/translations'
import { AmbiancePreview } from '../../app/AmbiancePreview'
import { VenuePhotoField } from './components/VenuePhotoField'
import { draftIdentity, draftTheme, HUE_MAX, HUE_MIN, initialCustom } from './customAmbianceDraft'
import { canManageEvent, isMutable } from '../../lib/eventLifecycle'
import { useSaveSettings } from './hooks/useEventActions'
import { useLeaveWarning } from './hooks/useLeaveWarning'
import { useEvent } from './hooks/useEventData'
import { toSettingsPatch } from './settingsPayload'
import styles from './CustomAmbiancePage.module.css'
import type { ThemeCustom, ThemeFaces, ThemeGround } from '../../lib/api/dto'

interface Draft {
  readonly custom: ThemeCustom
  readonly accentHue: number
}

/**
 * The simulation page of a host's own ambiance (ADR 0011, decisions 6 and 7):
 * `/admin/events/:slug/settings/ambiance`.
 *
 * Surface: **the host's laptop**, before the event. It serves the guest's phone and the room,
 * which are what the previews draw.
 *
 * Nothing is stored until Enregistrer, which is the existing `PATCH /settings`. Since the previews
 * change at once, a draft that differs from what is stored keeps Enregistrer at the foot of the
 * screen and leaving the page asks first (spec 55, 3.7). A draft the
 * server refuses is **shown refused, not corrected**: the sliders keep the host's angle, the
 * previews keep wearing it, and the sentence beside the button says why it was not saved. The
 * page itself keeps wearing the event's *saved* look (the breadcrumb's marker), because the
 * previews carry `data-template-preview`.
 */
export function CustomAmbiancePage() {
  const t = useTranslations()
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data: event, loading, error, reload, replace: replaceOwn } = useEvent(slug)
  // What a save returns reaches the menu and the ambiance around the page too (eventLayout/).
  const replace = useSharedReplace(replaceOwn)
  const save = useSaveSettings()

  const [draft, setDraft] = useState<Draft | null>(null)
  const [syncedFrom, setSyncedFrom] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const formId = useId()

  // Reset when the server's answer genuinely changed, adjusted during render as the settings
  // page does; a refetch with the same values keeps what the host is moving.
  if (event !== null && draftIdentity(event.settings.theme) !== syncedFrom) {
    setSyncedFrom(draftIdentity(event.settings.theme))
    setDraft({
      custom: initialCustom(event.settings.theme),
      accentHue: event.settings.theme.accentHue,
    })
  }

  // Told apart from what the page started from, not from what was touched: moved back, it is clean.
  const dirty =
    event !== null &&
    draft !== null &&
    draftIdentity(draftTheme(event.settings.theme, draft.custom, draft.accentHue)) !==
      draftIdentity(
        draftTheme(
          event.settings.theme,
          initialCustom(event.settings.theme),
          event.settings.theme.accentHue,
        ),
      )
  useLeaveWarning(dirty, t.admin.customLeaveWarning)

  // The stuck bar grows with a refusal, by as much as its sentence wraps: what the keyboard brings into
  // view keeps the room the bar really takes (`CustomAmbiancePage.module.css`).
  const [bar, setBar] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    const page = bar?.parentElement
    if (!bar || !page || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() =>
      page.style.setProperty('--save-bar-height', `${bar.offsetHeight}px`),
    )
    observer.observe(bar)
    return () => observer.disconnect()
  }, [bar])

  if (event === null || draft === null) {
    if (loading) return <Pending label={t.admin.eventLoading} />
    return (
      <div className={styles['page']}>
        <HostBreadcrumb slug={slug} page="ambiance" eventName={null} />
        <LoadFailure
          message={error ?? t.errors.unknown}
          onRetry={reload}
          as="h1"
          secondaryAction={<HostEventsLink />}
        />
      </div>
    )
  }

  const archived = !isMutable(event.status)
  const ownerOnly = !canManageEvent(event.role)
  const frozen = event.suspended === true
  const readOnly = archived || ownerOnly || frozen
  // Back to the page that offers it: the appearance page, where « Sur mesure » is a card.
  const appearancePath = `/admin/events/${encodeURIComponent(slug)}/appearance`
  const theme = draftTheme(event.settings.theme, draft.custom, draft.accentHue)

  // A refusal is about the draft it was given; once the host moves anything it is stale.
  const setCustom = (patch: Partial<ThemeCustom>) => {
    setFailure(null)
    setDraft({ ...draft, custom: { ...draft.custom, ...patch } })
  }

  // A dirty page holds a spare history entry for the Back button (`useLeaveWarning`): replaced,
  // not stacked on.
  const leave = () => navigate(appearancePath, { replace: dirty })
  const cancel = () => {
    if (dirty && !window.confirm(t.admin.customLeaveWarning)) return
    leave()
  }

  const handleSubmit = (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault()
    if (readOnly || save.busy) return
    setFailure(null)
    void save.run('save', slug, toSettingsPatch({ ...event.settings, theme })).then((result) => {
      if (!result.ok) {
        // The draft is not touched: the host sees their own angle, refused, and moves it.
        setFailure(result.message)
        return
      }
      replace(result.value)
      toast.show(t.admin.customSaved, { tone: 'success' })
      leave()
    })
  }

  const groundNames: Record<ThemeGround, string> = t.admin.customGroundNames

  return (
    <div className={styles['page']}>
      <HostBreadcrumb
        slug={event.slug}
        page="ambiance"
        eventName={event.name}
        ambiance={event.settings.theme.ambiance}
        custom={event.settings.theme.custom}
        groundUrl={event.settings.theme.groundUrl}
      />
      <h1 className={styles['title']}>{t.admin.customAmbianceTitle}</h1>
      <p className={styles['intro']}>{t.admin.customAmbianceIntro}</p>

      {readOnly ? (
        <p className={styles['notice']}>
          {frozen
            ? messageForCode('client.suspended', t)
            : archived
              ? t.admin.settingsReadOnly
              : t.admin.settingsOwnerOnly}
        </p>
      ) : null}

      <div className={styles['layout']}>
        <form id={formId} className={styles['controls']} onSubmit={handleSubmit} noValidate>
          <fieldset className={styles['group']}>
            <legend className={styles['legend']}>{t.admin.customGround}</legend>
            {THEME_GROUNDS.map((ground) => (
              <label key={ground} className={styles['choice']}>
                <input
                  type="radio"
                  className={styles['radio']}
                  name="customGround"
                  value={ground}
                  checked={draft.custom.ground === ground}
                  disabled={readOnly}
                  onChange={() => setCustom({ ground })}
                />
                {groundNames[ground]}
              </label>
            ))}
          </fieldset>

          <HueSlider
            label={t.admin.customGroundHue}
            hint={t.admin.customGroundHueHint}
            value={draft.custom.groundHue}
            disabled={readOnly}
            onChange={(groundHue) => setCustom({ groundHue })}
          />

          <HueSlider
            label={t.admin.customAccentHue}
            hint={t.admin.customAccentHueHint}
            value={draft.accentHue}
            disabled={readOnly}
            onChange={(accentHue) => {
              setFailure(null)
              setDraft({ ...draft, accentHue })
            }}
            swatchGround={draft.custom.ground}
          />

          {/* The four curated accents, a click away: hues the server is known to accept. */}
          <div className={styles['swatches']}>
            {CURATED_ACCENT_NAMES.map((name) => (
              <Button
                key={name}
                size="sm"
                variant="ghost"
                className={styles['accentChip']}
                disabled={readOnly}
                aria-pressed={draft.accentHue === CURATED_ACCENT_HUES[name]}
                // Drawn in the chosen polarity's tone, like the swatch, and marked as a preview so
                // it never dresses the console through the :root:has() twins.
                data-event-accent={String(CURATED_ACCENT_HUES[name])}
                data-event-ambiance="custom"
                data-ambiance-ground={draft.custom.ground}
                data-template-preview="accent"
                style={swatchStyle(CURATED_ACCENT_HUES[name])}
                onClick={() => {
                  setFailure(null)
                  setDraft({ ...draft, accentHue: CURATED_ACCENT_HUES[name] })
                }}
              >
                {t.admin.themeAccentNames[name]}
              </Button>
            ))}
          </div>

          <fieldset className={styles['group']}>
            <legend className={styles['legend']}>{t.admin.customFaces}</legend>
            <p className={styles['hint']}>{t.admin.customFacesHint}</p>
            {THEME_FACES.map((faces: ThemeFaces) => (
              <label key={faces} className={styles['choice']}>
                <input
                  type="radio"
                  className={styles['radio']}
                  name="customFaces"
                  value={faces}
                  checked={draft.custom.faces === faces}
                  disabled={readOnly}
                  onChange={() => setCustom({ faces })}
                />
                {/* The option is drawn in its own face: `tokens.css` re-declares
                    `--font-display` for this attribute on this very element. */}
                <span
                  className={styles['face']}
                  data-ambiance-faces={faces}
                  data-template-preview="faces"
                >
                  <span className={styles['faceName']}>{t.admin.themeAmbianceNames[faces]}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <VenuePhotoField
            slug={slug}
            groundUrl={event.settings.theme.groundUrl}
            disabled={readOnly}
            onChanged={replace}
          />
        </form>

        <section className={styles['preview']} aria-labelledby="custom-preview-title">
          <h2 id="custom-preview-title" className={styles['previewTitle']}>
            {t.admin.customPreview}
          </h2>
          <p className={styles['hint']}>{t.admin.customPreviewHint}</p>
          <AmbiancePreview
            theme={theme}
            eventName={event.name}
            startsAt={event.startsAt}
            timeZone={event.timeZone}
            join={{ code: event.joinCode, url: event.joinUrl }}
          />
        </section>
      </div>

      {/* Outside the form and after the previews, so it can stay at the foot of the screen for the
          whole page. The refusal travels with it: it is the answer to that button. */}
      <div ref={setBar} className={styles['actions']} data-dirty={dirty || undefined}>
        {failure === null ? null : (
          <Notice tone="danger" role="alert" variant="boxed" className={styles['refusal']}>
            {failure} {t.admin.customKept}
          </Notice>
        )}
        <Button
          type="submit"
          form={formId}
          variant="primary"
          loading={save.busy}
          disabled={readOnly}
        >
          {t.app.save}
        </Button>
        <Button variant="ghost" onClick={cancel}>
          {t.app.cancel}
        </Button>
      </div>
    </div>
  )
}

interface HueSliderProps {
  readonly label: string
  readonly hint: string
  readonly value: number
  readonly disabled: boolean
  readonly onChange: (value: number) => void
  /** Draws, beside the value, the accent this angle makes on this polarity (the tone the ground really wears). */
  readonly swatchGround?: ThemeGround
}

/** A labelled range with its value written out: the angle is never only a position. */
function HueSlider({ label, hint, value, disabled, onChange, swatchGround }: HueSliderProps) {
  const id = useId()
  return (
    <div className={styles['group']}>
      <label htmlFor={id} className={styles['legend']}>
        {label}
      </label>
      <div className={styles['sliderRow']}>
        <input
          id={id}
          type="range"
          className={styles['slider']}
          min={HUE_MIN}
          max={HUE_MAX}
          step={1}
          value={value}
          disabled={disabled}
          aria-describedby={`${id}-hint`}
          onChange={(changed) => onChange(Number(changed.target.value))}
        />
        {swatchGround !== undefined ? (
          <span
            className={styles['swatch']}
            aria-hidden="true"
            data-event-accent={String(value)}
            data-event-ambiance="custom"
            data-ambiance-ground={swatchGround}
            data-template-preview="accent"
            style={swatchStyle(value)}
          />
        ) : null}
        <output htmlFor={id} className={styles['value']}>
          {value}°
        </output>
      </div>
      <p id={`${id}-hint`} className={styles['hint']}>
        {hint}
      </p>
    </div>
  )
}

type SwatchStyle = CSSProperties & { readonly '--accent-hue': string }
const swatchStyle = (hue: number): SwatchStyle => ({ '--accent-hue': String(hue) })
