import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { HostBreadcrumb } from '../../../app/HostBreadcrumb'
import { HostEventsLink } from '../../../app/HostEventsLink'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Button } from '../../../design-system/components/Button'
import { Icon } from '../../../design-system/components/Icon'
import { IconButton } from '../../../design-system/components/IconButton'
import { Notice } from '../../../design-system/components/Notice'
import { cx } from '../../../design-system/classNames'
import { LOCALE_NAMES, parseLocale } from '../../../lib/i18n/locale'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { canManageEvent } from '../../../lib/eventLifecycle'
import { useApi } from '../../../lib/useApi'
import { useEvent } from '../hooks/useEventData'
import { useRevalidateWhenVisible } from '../hooks/useRevalidateWhenVisible'
import { isEventLogoUrl } from '../../../lib/brand'
import { PrintSheet } from './PrintSheet'
import {
  CarreauControls,
  ColourPicker,
  DesignPicker,
  DiscControl,
  InkControls,
  PhotoControls,
  TextControls,
  TinControl,
} from './PrintCardControls'
import { PrintRail } from './PrintRail'
import { FormatSegment, LanguageSelect, ViewToggle } from './PrintToolbarControls'
import {
  DEFAULT_PRINT_PANEL,
  PRINT_PANEL_ID,
  defaultViewOf,
  printTabId,
  type PrintPanel,
  type PrintView,
} from './printWorkshop'
import {
  DEFAULT_CONSERVE_VARIANT,
  DEFAULT_GRILLE_DISC,
  DEFAULT_PRINT_DESIGN,
  inkLoadOf,
  isPrintDesign,
  qrShareOf,
  type PrintDesign,
  type PrintTextField,
} from '../../../lib/print/printDesigns'
import { DEFAULT_CARREAU_BORDER, DEFAULT_CARREAU_MOTIF } from '../../../lib/print/tiles'
import { readPrintPhoto, writePrintPhoto } from './printPhoto'
import { useImageReady } from './useImageReady'
import { useMediaQuery } from './useMediaQuery'
import { usePhotoFraming } from './usePhotoFraming'
import { usePrintPageRule } from './usePrintPageRule'
import {
  DEFAULT_PRINT_FORMAT,
  DEFAULT_PRINT_INK,
  availabilityOf,
  hueOfHex,
  isQrTooSmall,
} from './printKit'
import {
  readPrintPreferences,
  writePrintPreferences,
  type PrintPreferences,
} from './printPreferences'
import styles from '../PrintKitPage.module.css'

/** A phone: the canvas is pinned on top, the rail is a bar at the bottom, the settings sit between. */
const PHONE = '(max-width: 47.99rem)'

/**
 * The workshop of the cards and the poster (spec 02, laid out as a workshop), as it was before the
 * page gained its top navigation (spec 52): the page frame, `PrintKitPage`, hands it the event's
 * slug and the navigation, which this workshop draws right under the breadcrumb.
 *
 * Table cards and posters: the sheet a host prints for the tables, drawn from the event the server
 * describes and printed by the browser's own dialog.
 *
 * Surface: the host and the moderator, on a laptop first, on a phone too. The link and the code
 * come from the server (`joinUrl`), never from this page's address. Printing a code that may be
 * stale is the worst thing this page can do, so the button reloads the event first and prints only
 * if that worked; a direct Ctrl+P bypasses it, which the help text says.
 *
 * The preview never leaves the screen while a setting changes: on a laptop the workspace fills the
 * window and only the panel scrolls, on a phone the canvas is pinned on top.
 */
export function CardsWorkshop({ slug, nav }: { readonly slug: string; readonly nav: ReactNode }) {
  // Keyed by the event: its preferences and photograph are read once, when the page mounts, and
  // the router keeps the element when only the slug changes.
  return <EventPrintKit key={slug} slug={slug} nav={nav} />
}

function EventPrintKit({ slug, nav }: { readonly slug: string; readonly nav: ReactNode }) {
  const t = useTranslations()
  const api = useApi()
  const { data: event, loading, error, reload } = useEvent(slug)

  const [preferences, setPreferences] = useState(() => readPrintPreferences(slug))
  const [photoUrl, setPhotoUrl] = useState(() => readPrintPhoto(slug))
  const [totalModules, setTotalModules] = useState<number | null>(null)
  const panel: PrintPanel = preferences.panel ?? DEFAULT_PRINT_PANEL
  const [view, setView] = useState<PrintView>(() => defaultViewOf(panel))
  const [big, setBig] = useState(false)
  const phone = useMediaQuery(PHONE)
  const bigButton = useRef<HTMLButtonElement>(null)
  const closeBigButton = useRef<HTMLButtonElement>(null)
  // Set by the button, read once the reload it started has settled. A ref and not state: it
  // drives no rendering, only the one `print()` that follows the reload.
  const printWanted = useRef(false)
  const [seenCode, setSeenCode] = useState<string | null>(null)
  const [codeChanged, setCodeChanged] = useState(false)

  // The code the host first saw on this page, so a rotation elsewhere is announced.
  if (event !== null && event.joinCode !== seenCode) {
    if (seenCode !== null) setCodeChanged(true)
    setSeenCode(event.joinCode)
  }

  usePrintPageRule()
  const eventLogo = event?.settings.brand?.logoUrl
  const availableLogo = isEventLogoUrl(eventLogo) ? eventLogo : null
  const wantsLogo = preferences.logo === true && availableLogo !== null
  const logoState = useImageReady(wantsLogo ? availableLogo : null)
  useRevalidateWhenVisible(reload)

  // The print waits for the reload it asked for, and never happens when that reload failed.
  useEffect(() => {
    // A logo still on its way would print as an empty centre in a code encoded for it.
    if (!printWanted.current || loading || logoState === 'loading') return
    printWanted.current = false
    if (error !== null) return
    // The checklist's line 3 (spec 38): the host launched the printing of the kit. Best effort, and the
    // owner's alone: a moderator has no checklist, and the call must never delay the print dialog.
    if (event !== null && event.status === 'draft' && canManageEvent(event.role)) {
      api.acknowledgePreparation(slug, 'print').catch(() => undefined)
    }
    // The effect runs after the commit that drew the reloaded sheet, so the dialog sees it.
    // Some in-app browsers ship no `print()`.
    // A halftone still being computed (Fanzine) would print as an empty frame: wait for it, briefly.
    const print = () => {
      if (typeof window.print === 'function') window.print()
    }
    const startedAt = Date.now()
    const tick = () => {
      if (
        document.querySelector('[data-halftone-pending]') !== null &&
        Date.now() - startedAt < 3000
      ) {
        window.setTimeout(tick, 50)
      } else {
        print()
      }
    }
    tick()
  }, [loading, error, logoState, event, api, slug])

  // The full-screen preview is a phone's: it leaves on Escape, and when the window grows past a phone.
  const showingBig = big && phone
  useEffect(() => {
    if (!showingBig) return
    const onKey = (key: KeyboardEvent) => {
      if (key.key === 'Escape') setBig(false)
    }
    window.addEventListener('keydown', onKey)
    closeBigButton.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [showingBig])

  // The big view is a phone's: it is closed, not merely hidden, when the window grows past a phone,
  // so turning the phone back does not reopen it.
  if (!phone && big) setBig(false)

  // Leaving the big view (button or Escape) puts focus back on the button that opened it.
  const wasBig = useRef(false)
  useEffect(() => {
    if (wasBig.current && !showingBig) bigButton.current?.focus()
    wasBig.current = showingBig
  }, [showingBig])

  // Behind the big view nothing can be reached: it says it is a modal, so it behaves like one.
  const inertWhenBig = showingBig ? { inert: true } : {}

  const handlePrint = () => {
    printWanted.current = true
    reload()
  }

  const update = useCallback(
    (patch: PrintPreferences) => {
      const next = { ...preferences, ...patch }
      setPreferences(next)
      writePrintPreferences(slug, next)
    },
    [preferences, slug],
  )

  const updateText = (field: PrintTextField, value: string) => {
    const texts = { ...preferences.texts }
    if (value === '') delete texts[field]
    else texts[field] = value
    update({ texts })
  }

  const updatePhoto = (url: string | null) => {
    setPhotoUrl(url)
    writePrintPhoto(slug, url)
  }

  const choosePanel = (next: PrintPanel) => {
    // The sheet is what the Impression entry is about; leaving it goes back to one card. Between the
    // other entries the host's own choice of view stays.
    if ((next === 'print') !== (panel === 'print')) setView(defaultViewOf(next))
    update({ panel: next })
  }

  const framing = usePhotoFraming({
    focusX: preferences.focusX ?? 50,
    focusY: preferences.focusY ?? 50,
    onFrame: (focusX, focusY) => update({ focusX, focusY }),
  })

  if (event === null && loading) return <Pending label={t.admin.eventLoading} />
  if (event === null) {
    return (
      <div className={styles['page']}>
        <HostBreadcrumb slug={slug} page="print" eventName={null} />
        <div className={styles['screenOnly']}>{nav}</div>
        <LoadFailure
          message={error ?? t.errors.unknown}
          onRetry={reload}
          as="h1"
          secondaryAction={<HostEventsLink />}
        />
      </div>
    )
  }

  const availability = availabilityOf(event.status)
  const format = preferences.format ?? DEFAULT_PRINT_FORMAT
  const ink = preferences.ink ?? DEFAULT_PRINT_INK
  const language = preferences.language ?? parseLocale(event.settings.wallLanguage) ?? 'fr'
  const design: PrintDesign = preferences.design ?? DEFAULT_PRINT_DESIGN
  const eventHue = event.settings.theme.accentHue
  const eventColour = `oklch(58% 0.14 ${eventHue})`
  const chosenColour = preferences.colour ?? null
  const accentHue = chosenColour === null ? eventHue : (hueOfHex(chosenColour) ?? eventHue)
  const typed = preferences.texts ?? {}
  const blankToNull = (value: string | undefined) =>
    value === undefined || value.trim() === '' ? null : value.trim()
  const texts = {
    title: blankToNull(typed.title) ?? event.name,
    tagline: blankToNull(typed.tagline),
    note: blankToNull(typed.note),
    date: blankToNull(typed.date),
    table: blankToNull(typed.table),
  }
  const disc = preferences.disc ?? DEFAULT_GRILLE_DISC
  const motif = preferences.motif ?? DEFAULT_CARREAU_MOTIF
  const border = preferences.border ?? DEFAULT_CARREAU_BORDER
  const variant = preferences.variant ?? DEFAULT_CONSERVE_VARIANT
  const steps = preferences.steps ?? true
  const focusX = preferences.focusX ?? 50
  const focusY = preferences.focusY ?? 50
  const longLink = totalModules !== null && isQrTooSmall(format, qrShareOf(design), totalModules)
  const heavyInk = inkLoadOf(design, { border, variant }) === 'high'
  const landscape = format === 'a5' && view === 'sheet'

  const sheet = (single: boolean, onQrModules?: (modules: number | null) => void) => (
    <PrintSheet
      eventName={event.name}
      joinUrl={event.joinUrl}
      joinCode={event.joinCode}
      format={format}
      locale={language}
      ink={ink}
      accentHue={accentHue}
      colour={chosenColour ?? eventColour}
      logoUrl={wantsLogo && logoState === 'ready' ? availableLogo : null}
      design={design}
      disc={disc}
      motif={motif}
      border={border}
      variant={variant}
      texts={texts}
      steps={steps}
      photoUrl={photoUrl}
      focusX={focusX}
      focusY={focusY}
      single={single}
      {...(onQrModules === undefined ? {} : { onQrModules })}
    />
  )

  const formatControls = (
    <FormatSegment format={format} onFormat={(chosen) => update({ format: chosen })} />
  )

  // One control in the toolbar on both layouts, never tucked into a panel: the language printed
  // on the cards is the setting a host reading the console in another language misses.
  const languageControl = (
    <LanguageSelect
      language={language}
      onLanguage={(chosen) => update({ language: chosen })}
      compact={phone}
    />
  )

  const heavyInkNotice = heavyInk ? (
    <Notice tone="neutral" role="status" variant="boxed">
      {t.admin.printKitInkHeavy}
    </Notice>
  ) : null

  const panelBody: Record<PrintPanel, ReactNode> = {
    design: (
      <>
        <DesignPicker
          design={design}
          onDesign={(chosen) => {
            if (isPrintDesign(chosen)) update({ design: chosen })
          }}
          previewTexts={texts}
          steps={steps}
          photoUrl={photoUrl}
          focusX={focusX}
          focusY={focusY}
          accentHue={accentHue}
          colour={chosenColour}
          eventColour={eventColour}
          locale={language}
        />
        {design === 'grille' ? (
          <DiscControl disc={disc} onDisc={(chosen) => update({ disc: chosen })} />
        ) : null}
        {design === 'carreau' ? (
          <CarreauControls
            motif={motif}
            border={border}
            onMotif={(chosen) => update({ motif: chosen })}
            onBorder={(chosen) => update({ border: chosen })}
          />
        ) : null}
        {design === 'conserve' ? (
          <TinControl variant={variant} onVariant={(chosen) => update({ variant: chosen })} />
        ) : null}
        {heavyInkNotice}
      </>
    ),
    texts: (
      <TextControls
        texts={typed}
        onText={updateText}
        eventName={event.name}
        steps={steps}
        onSteps={(on) => update({ steps: on })}
        previewTexts={texts}
      />
    ),
    photo: (
      <>
        <PhotoControls
          photoUrl={photoUrl}
          onPhoto={updatePhoto}
          focusX={focusX}
          focusY={focusY}
          onFocus={(axis, value) => update({ [axis]: value })}
        />
        {photoUrl === null || phone ? null : (
          <p className={styles['help']}>{t.admin.printPhotoDragHint}</p>
        )}
      </>
    ),
    colours: (
      <>
        <ColourPicker
          colour={chosenColour}
          onColour={(colour) => {
            const { colour: _dropped, ...rest } = preferences
            const next = colour === null ? rest : { ...rest, colour }
            setPreferences(next)
            writePrintPreferences(slug, next)
          }}
          eventColour={eventColour}
        />
        <InkControls
          ink={ink}
          onInk={(chosen) => update({ ink: chosen })}
          logoAvailable={availableLogo !== null}
          logo={wantsLogo}
          onLogo={(on) => update({ logo: on })}
        />
        <p className={styles['help']}>{t.admin.printKitColoursHint}</p>
      </>
    ),
    print: (
      <>
        <p className={styles['help']}>{t.admin.printPanelPrintLead}</p>
        {phone ? (
          <div className={styles['group']}>
            <span className={styles['legend']}>{t.admin.printKitFormat}</span>
            {formatControls}
          </div>
        ) : null}
        <dl className={styles['summary']}>
          <dt>{t.admin.printKitDesign}</dt>
          <dd>{t.admin.printDesignNames[design]}</dd>
          <dt>{t.admin.printKitInk}</dt>
          <dd>{ink === 'black' ? t.admin.printInkBlack : t.admin.printInkEvent}</dd>
          <dt>{t.admin.printKitLanguage}</dt>
          <dd>{LOCALE_NAMES[language]}</dd>
        </dl>
        <p className={styles['help']}>{t.admin.printKitLanguageHint}</p>
        {heavyInkNotice}
        <p className={styles['help']}>{t.admin.printKitHelp}</p>
      </>
    ),
  }

  return (
    <div className={styles['page']}>
      <div className={styles['screenOnly']}>
        <HostBreadcrumb slug={slug} page="print" eventName={event.name} />
      </div>
      <div className={styles['screenOnly']}>{nav}</div>
      <div className={styles['head']}>
        <h1 className={styles['title']}>{t.admin.printKitTitle}</h1>
        {availability === 'unavailable' ? null : (
          <p className={styles['intro']}>{t.admin.printKitIntro}</p>
        )}
      </div>

      {availability === 'unavailable' ? (
        <div className={styles['screenOnly']}>
          <Notice tone="warning" role="status" variant="boxed">
            {t.admin.printKitArchived}
          </Notice>
          <Link className={styles['back']} to={`/admin/events/${slug}`}>
            {t.admin.printKitBack}
          </Link>
        </div>
      ) : (
        <div className={styles['workspace']} data-big={showingBig ? '' : undefined}>
          <div className={styles['rail']} {...inertWhenBig}>
            <PrintRail active={panel} onChange={choosePanel} />
          </div>

          <div
            role="tabpanel"
            id={PRINT_PANEL_ID}
            aria-labelledby={printTabId(panel)}
            className={styles['panel']}
            {...inertWhenBig}
          >
            <div className={styles['panelBody']}>{panelBody[panel]}</div>
          </div>

          <div className={styles['notices']} {...inertWhenBig}>
            {availability === 'closed' ? (
              <Notice tone="warning" role="status" variant="boxed" className={styles['slim']}>
                {t.admin.printKitClosed}
              </Notice>
            ) : null}
            {availability === 'draft' ? (
              <Notice tone="neutral" role="status" variant="boxed" className={styles['slim']}>
                {t.admin.printKitDraft}
              </Notice>
            ) : null}
            {codeChanged ? (
              <Notice tone="warning" role="status" variant="boxed" className={styles['slim']}>
                {t.admin.printKitCodeChanged}
              </Notice>
            ) : null}
            {longLink ? (
              <Notice tone="warning" role="status" variant="boxed" className={styles['slim']}>
                {t.admin.printKitLongLink}
              </Notice>
            ) : null}
            {error !== null ? (
              <Notice tone="danger" role="alert" variant="boxed" className={styles['slim']}>
                {error}{' '}
                <Button size="sm" onClick={reload} disabled={loading}>
                  {t.app.retry}
                </Button>
              </Notice>
            ) : null}
          </div>

          <div
            className={styles['canvas']}
            data-view={view}
            role={showingBig ? 'dialog' : undefined}
            aria-modal={showingBig ? true : undefined}
            aria-label={showingBig ? t.admin.printKitPreview : undefined}
          >
            <div className={styles['toolbar']} role="group" aria-label={t.admin.printToolbarLabel}>
              {phone ? null : (
                <div className={styles['toolGroup']}>
                  {languageControl}
                  {formatControls}
                </div>
              )}
              <div className={cx(styles['toolGroup'], styles['toolEnd'])}>
                {phone ? languageControl : <ViewToggle view={view} onView={setView} />}
                {phone ? (
                  showingBig ? (
                    <IconButton
                      ref={closeBigButton}
                      variant="solid"
                      aria-label={t.admin.printCloseBig}
                      title={t.admin.printCloseBig}
                      icon={<Icon name="close" />}
                      onClick={() => setBig(false)}
                    />
                  ) : (
                    <IconButton
                      ref={bigButton}
                      variant="solid"
                      aria-label={t.admin.printSeeBig}
                      title={t.admin.printSeeBig}
                      icon={<Icon name="fullscreen" />}
                      onClick={() => setBig(true)}
                    />
                  )
                ) : null}
                <Button variant="primary" onClick={handlePrint} disabled={loading}>
                  {loading ? t.admin.printKitPrinting : t.admin.printKitPrint}
                </Button>
              </div>
              {/* A phone has no room for the four on one line: the view goes on a row of its own. */}
              {phone ? (
                <div className={cx(styles['toolGroup'], styles['toolRow'])}>
                  <ViewToggle view={view} onView={setView} />
                </div>
              ) : null}
            </div>

            <section
              className={cx(styles['fit'], styles['preview'])}
              aria-label={t.admin.printKitPreview}
              data-print={view === 'sheet' ? 'sheet' : 'off'}
              {...framing}
            >
              <div
                className={styles['frame']}
                data-landscape={landscape ? '' : undefined}
                data-framing={photoUrl === null ? undefined : ''}
              >
                {sheet(view === 'card', setTotalModules)}
              </div>
            </section>

            {view === 'card' ? (
              // The paper always carries the sheet, whatever the preview shows. It is laid out, so
              // the text fitting can measure it, but invisible on screen.
              <div className={cx(styles['printCopy'], styles['preview'])} data-print="sheet">
                {sheet(false)}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
