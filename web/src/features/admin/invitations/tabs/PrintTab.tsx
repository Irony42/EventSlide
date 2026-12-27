import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '../../../../design-system/components/Button'
import { Field } from '../../../../design-system/components/Field'
import { Notice } from '../../../../design-system/components/Notice'
import { Textarea } from '../../../../design-system/components/Textarea'
import { useTranslations } from '../../../../lib/i18n/useTranslations'
import { householdLink } from '../../../../lib/rsvp/households'
import { useApi } from '../../../../lib/useApi'
import { useLoader } from '../../../../lib/useLoader'
import { useRevalidateWhenVisible } from '../../hooks/useRevalidateWhenVisible'
import { SHORT_MESSAGE_MAX, graphemeCount, graphemesOf } from '../../../../lib/invite/cardTexts'
import { invitationInkLoadOf, invitationQrShareOf } from '../../../../lib/print/printDesigns'
import { PrintSheet } from '../../print/PrintSheet'
import { PRINT_FORMAT_SPECS, isQrTooSmall } from '../../print/printKit'
import { usePrintPageRule } from '../../print/usePrintPageRule'
import { INVITE_FORMATS } from './invitePreferences'
import { inviteCardOf } from './inviteCard'
import { withoutBlocks } from '../../../../lib/print/degradeInvitation'
import { DegradeNotice } from './DegradeNotice'
import { PreviewBox } from './PreviewBox'
import { useFitScale } from './useFitScale'
import { useDegradedInvitation } from './useDegradedInvitation'
import { duotonePending, whenDuotoneReady } from '../../../../lib/print/duotoneReady'
import { openPrintDialog } from '../../../../lib/print/openPrintDialog'
import type { OutputProps } from './tabProps'
import printStyles from '../../PrintKitPage.module.css'
import styles from './PrintTab.module.css'

/**
 * The sheet laid out at the size of the paper and shrunk whole to the room, so that every text is on
 * the same lines in the preview and on paper. A component of its own: the frame comes and goes with
 * the panel, and the hook starts to measure when it mounts.
 */
function PaperPreview({
  width,
  children,
}: {
  readonly width: number
  readonly children: ReactNode
}) {
  const [frame, scale] = useFitScale(width)
  return (
    <div ref={frame} className={styles['frame']}>
      <div
        className={styles['scaled']}
        style={{ transform: `scale(${scale})`, width: `${width}px` }}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * The printed card: A6 four to a sheet or A5 two to a sheet (spec 29, PR 4). It hands the page two
 * halves, the sheet for the middle and its options (format, word, the print button) for the right.
 * The design, colour and photo are the page's (`AppearancePanel`), shared with the image.
 *
 * Surface: the host's paper. The card is read in the **language and the zone of the invitation**,
 * not the console's, and the QR leads to the invitation's own link. The address **is printed**:
 * paper goes to the guests the host chose, and the help line says so.
 */
export function PrintTab({
  event,
  invite,
  preferences,
  onPreferences,
  photoUrl,
  rsvp,
  cardOnly = false,
  children,
}: OutputProps) {
  const t = useTranslations()
  const text = t.guestInvite.host
  const [totalModules, setTotalModules] = useState<number | null>(null)
  usePrintPageRule()

  // The guest list (spec 30, lot 3): when the host listed households, a card can be printed for each one.
  const api = useApi()
  const loadHouseholds = useCallback(
    (signal: AbortSignal) => api.households(event.slug, signal),
    [api, event.slug],
  )
  const listed = useLoader(loadHouseholds)
  const households = useMemo(() => listed.data?.households ?? [], [listed.data])
  const [perHousehold, setPerHousehold] = useState(false)
  const [stale, setStale] = useState(false)
  // The list is the host's, and changes while this tab is open (a household added in another one): it is
  // read again when the tab comes back, and **right before printing**, so no card is missed or stale.
  useRevalidateWhenVisible(listed.reload)
  const view = inviteCardOf(event, invite, preferences, { showAddress: true, rsvp })
  const { lang, format, design, focusX, focusY, eventColour, chosen, hue, auto, isAuto, shown } =
    view
  const { texts } = view

  // The card gives up its optional blocks, in order, before any text is cut or shrunk under 7 pt
  // (spec 46 §4.2.3): what it gave up is said to the host, and shared by every card printed.
  // Measured on the copy the paper takes, at its real size; on the card's own screen, on the card shown.
  const sheetRef = useRef<HTMLDivElement>(null)
  // One card per household: the list is part of what is measured (a name, the moments it is invited to).
  const cardsKey = useMemo(
    () =>
      perHousehold && !cardOnly
        ? JSON.stringify(households.map(({ id, name, moments }) => [id, name, moments]))
        : '',
    [perHousehold, cardOnly, households],
  )
  const degraded = useDegradedInvitation(
    sheetRef,
    view.invitation,
    `${format}|${design}|${cardOnly}|${photoUrl === null}|${perHousehold}|${texts.title}`,
    { keepProgramme: design === 'carnet', cardsKey },
  )
  const invitation = degraded.invitation

  // One card per household runs Intl formatting and the programme for each: not on every render
  // (the degrade hook renders again), and `PrintSheet` gets the same `cards` while nothing changed.
  const momentCount = view.invitation.moments.length
  const droppedBlocks = degraded.dropped
  const cards = useMemo(
    () =>
      households.map((household) => ({
        id: household.id,
        name: household.name,
        url: householdLink(invite.url, household) ?? invite.url,
        // A card per household shows only the moments it is invited to (`programmeOf`, `invited`).
        ...(rsvp !== undefined && household.moments !== null && momentCount > 0
          ? {
              invitation: withoutBlocks(
                inviteCardOf(event, invite, preferences, {
                  showAddress: true,
                  rsvp,
                  invited: household.moments,
                }).invitation,
                droppedBlocks,
              ),
            }
          : {}),
      })),
    [households, invite, event, preferences, rsvp, momentCount, droppedBlocks],
  )

  // The preview is one sheet, on paper too: the others are the copy's.
  const { perSheet } = PRINT_FORMAT_SPECS[format]
  const firstCards = useMemo(() => cards.slice(0, perSheet), [cards, perSheet])
  const oneEach = !cardOnly && perHousehold && cards.length > 0
  // The width of the sheet on paper, in CSS pixels: an A4, turned landscape for the A5.
  const paperWidth = ((format === 'a5' ? 297 : 210) * 96) / 25.4

  const setShort = (value: string) => {
    const { short: _dropped, ...rest } = preferences
    const kept = graphemesOf(value).slice(0, SHORT_MESSAGE_MAX).join('')
    // An emptied field is the host's choice of no word at all, not a return to the automatic cut.
    onPreferences(kept === auto ? rest : { ...rest, short: kept })
  }

  const resetShort = () => {
    const { short: _dropped, ...rest } = preferences
    onPreferences(rest)
  }

  const options = (
    <div className={styles['controls']}>
      {invitationInkLoadOf(design, view.invitation) === 'high' ? (
        <Notice tone="neutral" role="status" variant="boxed">
          {t.admin.printKitInkHeavy}
        </Notice>
      ) : null}

      <fieldset className={styles['group']}>
        <legend className={styles['legend']}>{text.printFormatLegend}</legend>
        {INVITE_FORMATS.map((choice) => (
          <label key={choice} className={styles['radio']}>
            <input
              type="radio"
              name="invite-format"
              value={choice}
              checked={format === choice}
              onChange={() => onPreferences({ ...preferences, format: choice })}
            />
            {choice === 'card' ? text.printFormatCard : text.printFormatA5}
          </label>
        ))}
        <p className={styles['help']}>{text.printA5Help}</p>
      </fieldset>

      {listed.error !== null && listed.data === null ? (
        <Notice tone="warning" role="status" variant="boxed">
          {text.printPerHouseholdFailed}
          <Button size="sm" onClick={listed.reload}>
            {t.rsvp.households.retry}
          </Button>
        </Notice>
      ) : null}

      {households.length === 0 ? null : (
        <fieldset className={styles['group']}>
          <legend className={styles['legend']}>{text.printPerHouseholdLegend}</legend>
          <label className={styles['radio']}>
            <input
              type="checkbox"
              name="invite-per-household"
              checked={perHousehold}
              onChange={(e) => setPerHousehold(e.target.checked)}
            />
            {text.printPerHousehold}
          </label>
          {perHousehold ? (
            <>
              <p className={styles['help']}>
                {text.printPerHouseholdHint(
                  households.length,
                  Math.ceil(households.length / PRINT_FORMAT_SPECS[format].perSheet),
                )}
              </p>
              {/* Static text, not a live region: ticking the box again must not read it out again. */}
              <Notice tone="warning" variant="boxed">
                {text.printPerHouseholdPrivacy}
              </Notice>
              <p className={styles['help']}>{text.printPerHouseholdPreview}</p>
            </>
          ) : null}
        </fieldset>
      )}

      <Field label={text.shortLabel} hint={text.shortHint}>
        {(control) => (
          <>
            <Textarea
              {...control}
              rows={4}
              grow={false}
              value={shown}
              onChange={(e) => setShort(e.target.value)}
            />
            <p className={styles['count']}>
              <span>{text.shortCount(graphemeCount(shown), SHORT_MESSAGE_MAX)}</span>
              {isAuto ? <span className={styles['auto']}>{text.shortAuto}</span> : null}
            </p>
            {isAuto ? null : (
              <button type="button" className={styles['reset']} onClick={resetShort}>
                {text.shortReset}
              </button>
            )}
          </>
        )}
      </Field>

      {totalModules !== null && isQrTooSmall(format, invitationQrShareOf(design), totalModules) ? (
        <Notice tone="warning" role="status" variant="boxed">
          {t.admin.printKitLongLink}
        </Notice>
      ) : null}

      <p className={styles['help']}>{text.printHelp}</p>
    </div>
  )

  /**
   * Prints. With a card for each household the list is read again first and the sheets built from the
   * answer, then the browser's dialog opens; a list that cannot be read is said, and nothing is printed:
   * a card missing for a household is worse than no print.
   */
  /** The dialog, once a Ronéo photograph in the sheet is made and the faces are in; at once when nothing is pending. */
  const printNow = async (): Promise<void> => {
    if (duotonePending()) await whenDuotoneReady()
    openPrintDialog()
  }

  const print = async (): Promise<void> => {
    if (!perHousehold) {
      await printNow()
      return
    }
    try {
      const fresh = await api.households(event.slug)
      flushSync(() => listed.replace(fresh))
      setStale(false)
      await printNow()
    } catch {
      setStale(true)
    }
  }

  // Said right above the button, in the panel's footer that never scrolls: what a card gave up is read
  // before it is printed, wherever the host is in the options.
  const actions = (
    <>
      <DegradeNotice
        dropped={degraded.dropped}
        stuck={degraded.stuck}
        longName={degraded.longName}
        className={styles['told']}
      />
      {stale ? (
        <Notice tone="danger" role="alert" variant="boxed">
          {text.printPerHouseholdStale}
        </Notice>
      ) : null}
      <Button variant="primary" onClick={() => void print()}>
        {text.printButton}
      </Button>
    </>
  )

  const sheet = (
    shownCards: typeof cards,
    onQrModules?: (modules: number | null) => void,
  ): ReactNode => (
    <PrintSheet
      eventName={event.name}
      joinUrl={invite.url}
      joinCode=""
      format={format}
      locale={lang}
      ink="black"
      accentHue={hue}
      colour={chosen ?? eventColour}
      design={design}
      texts={texts}
      steps={false}
      photoUrl={photoUrl}
      focusX={focusX}
      focusY={focusY}
      invitation={invitation}
      single={cardOnly}
      households={oneEach ? shownCards : undefined}
      {...(onQrModules === undefined ? {} : { onQrModules })}
    />
  )

  const preview = (
    <div
      ref={cardOnly ? sheetRef : undefined}
      className={styles['sheet']}
      {...(cardOnly ? {} : { 'data-invite-sheet': '' })}
    >
      <PreviewBox
        ratio={
          cardOnly
            ? format === 'a5'
              ? [148, 210]
              : [105, 148]
            : format === 'a5'
              ? [297, 210]
              : [210, 297]
        }
        label={text.previewLabel}
        {...(cardOnly ? {} : { maxWidth: paperWidth })}
      >
        {cardOnly ? (
          sheet(firstCards, setTotalModules)
        ) : (
          <PaperPreview width={paperWidth}>{sheet(firstCards, setTotalModules)}</PaperPreview>
        )}
      </PreviewBox>
      {cardOnly ? null : (
        // What the paper takes, never the preview: laid out at the size of the paper, so the texts are
        // fitted (and a block given up) on what is printed, but invisible on screen.
        <div ref={sheetRef} className={printStyles['printCopy']} data-print="sheet">
          {sheet(cards)}
        </div>
      )}
    </div>
  )

  return <>{children({ preview, options, actions })}</>
}
