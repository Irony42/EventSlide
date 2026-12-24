import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { LocaleOverride } from '../../../lib/i18n/LocaleProvider'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { joinHost } from '../../../lib/joinHost'
import { cardNameOf } from '../../../lib/rsvp/households'
import { cardsToFit } from '../../../lib/print/cardsToFit'
import {
  PrintCard,
  designAndInvitation,
  type CardDesign,
  type PrintCardInvitation,
  type PrintCardTexts,
} from './PrintCard'
import {
  PRINT_FORMAT_SPECS,
  LOGO_MAX_SHARE,
  QUIET_ZONE_MODULES,
  qrLevelOf,
  totalModulesOf,
  type PrintFormat,
  type PrintInk,
} from './printKit'
import type { ConserveVariant, GrilleDisc } from '../../../lib/print/printDesigns'
import type { CarreauBorder, CarreauMotif } from '../../../lib/print/tiles'
import { useFitText } from './useFitText'
import { useIsPrinting } from './useIsPrinting'
import styles from './PrintSheet.module.css'
import type { Locale } from '../../../lib/i18n/locale'

/**
 * One household's card (spec 30, lot 3, PR 12): its name replaces the card's eyebrow, and **its own
 * link** (`<invitation>#f=<token>`) is what the QR carries. The secret is in the fragment, so it is
 * in no log and no request; it is printed only inside the code, never as text.
 */
export interface PrintHouseholdCard {
  readonly id: string
  readonly name: string
  readonly url: string
  /** This household's own card text: its own moments (a card per household shows only those). */
  readonly invitation?: PrintCardInvitation | undefined
}

export interface PrintSheetProps {
  /** Content: printed as written, never translated. */
  readonly eventName: string
  /** The server's link, never recomposed (CLAUDE.md §9 trap 1). */
  readonly joinUrl: string
  readonly joinCode: string
  readonly format: PrintFormat
  /** The language of the evening, which is not necessarily the console's. */
  readonly locale: Locale
  /** `black` is the safest; `event` wears the card's hue, darkened (spec 02, PR 2). */
  readonly ink: PrintInk
  /** The hue the darker and paler shades are drawn from (oklch degrees). */
  readonly accentHue: number
  /** The card's colour as CSS: the host's `#rrggbb`, or the event's accent. */
  readonly colour: string
  /** The event's logo, drawn at the centre of the QR (level H); `null` for the plain code. */
  readonly logoUrl?: string | null
  readonly design: CardDesign
  /** Grille's disc (spec 46). */
  readonly disc?: GrilleDisc | undefined
  /** Carreau's pattern and border, Conserve's look (spec 46). */
  readonly motif?: CarreauMotif | undefined
  readonly border?: CarreauBorder | undefined
  readonly variant?: ConserveVariant | undefined
  /** The host's words with the defaults already filled in (spec 28). */
  readonly texts: PrintCardTexts
  readonly steps: boolean
  readonly photoUrl: string | null
  readonly focusX: number
  readonly focusY: number
  /** One card, drawn alone and big, for design work; the sheet with its cut marks otherwise. */
  readonly single?: boolean
  /** An invitation card (spec 29): the QR then leads to `joinUrl`, which is the invitation's link. */
  readonly invitation?: PrintCardInvitation | undefined
  /** Told the module count of the rendered QR (quiet zone included), once it is drawn. */
  readonly onQrModules?: (totalModules: number | null) => void
  /**
   * One card per household instead of the same card repeated (an invitation card only): as many
   * sheets as it takes, the last one short. The paper takes all of them; until then only the first is built,
   * and the few cards that say whether the others fit (`cardsToFit`): given a sheet's worth, there is none.
   */
  readonly households?: readonly PrintHouseholdCard[] | undefined
}

/**
 * The A4 sheet a host prints: four A6 cards, two A5 side by side on a landscape sheet, or one A4,
 * all in the design the host chose (spec 28).
 *
 * Surface: the host's paper, never the room's wall. The QR is dark on white and never inverted;
 * the quiet zone is the SVG's own margin, not a fill.
 */
export function PrintSheet({
  eventName,
  joinUrl,
  joinCode,
  format,
  locale,
  ink,
  accentHue,
  colour,
  logoUrl = null,
  design,
  disc,
  motif,
  border,
  variant,
  texts,
  steps,
  photoUrl,
  focusX,
  focusY,
  invitation,
  single = false,
  onQrModules,
  households,
}: PrintSheetProps) {
  const root = useRef<HTMLDivElement>(null)
  const t = useTranslations()
  // The households' sheets other than the first exist only while printing: on a list of 500 the screen
  // would otherwise build, fit and redraw 500 cards on every keystroke. The cards that tell whether those
  // sheets fit are built all the same: once printing, it is too late to give a block up or to say so.
  const printing = useIsPrinting()
  const { perSheet } = PRINT_FORMAT_SPECS[format]
  const witnesses = useMemo(() => cardsToFit(households ?? [], perSheet), [households, perSheet])

  useEffect(() => {
    onQrModules?.(totalModulesOf(root.current?.querySelector('svg') ?? null))
  }, [joinUrl, format, logoUrl, design, single, onQrModules, households])

  useFitText(
    root,
    `${format}|${single}|${design}|${disc ?? ''}|${motif ?? ''}|${border ?? ''}|${variant ?? ''}|${locale}|${JSON.stringify(texts)}|${steps}|${photoUrl === null}|${JSON.stringify(invitation ?? null)}|${JSON.stringify(households ?? null)}|${printing}`,
  )

  // A card for each household: the sheets are laid one after the other, one page each on paper.
  if (households !== undefined && invitation !== undefined && !single) {
    const built = printing ? households : [...households.slice(0, perSheet), ...witnesses]
    const shown = Array.from({ length: Math.ceil(built.length / perSheet) }, (_, page) =>
      built.slice(page * perSheet, (page + 1) * perSheet),
    )
    return (
      <div className={styles['stage']} ref={root}>
        {shown.map((cards, page) => (
          <div
            key={cards[0]?.id ?? page}
            className={styles['sheet']}
            data-format={format}
            data-ink={ink}
            data-household-sheet=""
            lang={locale}
            style={{ '--accent-hue': String(accentHue), '--pd-color': colour } as CSSProperties}
          >
            <LocaleOverride locale={locale}>
              {cards.map((card) => (
                <div key={card.id} className={styles['cell']} data-household-card={card.name}>
                  <PrintCard
                    {...designAndInvitation(design, card.invitation ?? invitation)}
                    disc={disc}
                    motif={motif}
                    border={border}
                    variant={variant}
                    texts={texts}
                    steps={steps}
                    photoUrl={photoUrl}
                    focusX={focusX}
                    focusY={focusY}
                    forHousehold={cardNameOf(card.name)}
                    joinCode={joinCode}
                    address={joinHost(joinUrl)}
                    qr={
                      <SheetQr
                        eventName={eventName}
                        joinUrl={card.url}
                        logoUrl={logoUrl}
                        label={t.guestInvite.host.printHouseholdQrAlt(card.name)}
                      />
                    }
                  />
                </div>
              ))}
            </LocaleOverride>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className={styles['stage']}>
      <div
        ref={root}
        className={styles['sheet']}
        data-format={format}
        data-ink={ink}
        {...(single ? { 'data-single': '' } : {})}
        lang={locale}
        style={{ '--accent-hue': String(accentHue), '--pd-color': colour } as CSSProperties}
      >
        <LocaleOverride locale={locale}>
          {Array.from({ length: single ? 1 : perSheet }, (_, index) => (
            <div key={index} className={styles['cell']}>
              <PrintCard
                {...designAndInvitation(design, invitation)}
                disc={disc}
                motif={motif}
                border={border}
                variant={variant}
                texts={texts}
                steps={steps}
                photoUrl={photoUrl}
                focusX={focusX}
                focusY={focusY}
                joinCode={joinCode}
                address={joinHost(joinUrl)}
                qr={<SheetQr eventName={eventName} joinUrl={joinUrl} logoUrl={logoUrl} />}
              />
            </div>
          ))}
        </LocaleOverride>
      </div>
    </div>
  )
}

/** Drawing units of the SVG; the stylesheet scales it, so only the logo's share matters. */
const QR_SIZE = 100

/** Centred, cleared to the module grid so no module is half-hidden, at most 20 % of the side. */
const logoSettings = (src: string) => ({
  src,
  width: QR_SIZE * LOGO_MAX_SHARE,
  height: QR_SIZE * LOGO_MAX_SHARE,
  excavate: true,
})

export const SheetQr = memo(function SheetQr({
  eventName,
  joinUrl,
  logoUrl,
  label,
}: {
  readonly eventName: string
  readonly joinUrl: string
  readonly logoUrl: string | null
  /** What the code is called for a reader that cannot see it: the household's name, never its link. */
  readonly label?: string
}) {
  const t = useTranslations()
  return (
    <div role="img" aria-label={label ?? t.admin.qrAlt(eventName)}>
      <QRCodeSVG
        value={joinUrl}
        fgColor="currentColor"
        bgColor="transparent"
        level={qrLevelOf(logoUrl !== null)}
        size={QR_SIZE}
        {...(logoUrl === null ? {} : { imageSettings: logoSettings(logoUrl) })}
        marginSize={QUIET_ZONE_MODULES}
        // The wrapper is the one named image: a second, unnamed one inside it fails the accessibility audit.
        aria-hidden="true"
      />
    </div>
  )
})
