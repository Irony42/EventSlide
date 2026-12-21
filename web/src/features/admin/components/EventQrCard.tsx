import { useState, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Card } from '../../../design-system/components/Card'
import { Dialog } from '../../../design-system/components/Dialog'
import { Notice } from '../../../design-system/components/Notice'
import { useToast } from '../../../design-system/components/useToast'
import { copyToClipboard } from '../../../lib/clipboard'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { Locale } from '../../../lib/i18n/locale'
import { SiteSnippetDialog } from '../siteSnippet/SiteSnippetDialog'
import { EventActionIcon } from './EventActionIcon'
import styles from './EventQrCard.module.css'

export interface EventQrCardProps {
  readonly eventName: string
  readonly joinCode: string
  /**
   * The server builds this from `PUBLIC_URL`. Never assembled here: 1.0's QR page
   * emitted `?partyname=` while the upload page read `?party`, so every guest silently
   * uploaded to the default event. One source for the link, and it is the server's.
   */
  readonly joinUrl: string
  /** Links and buttons under the main actions (the table cards, a new code); hidden on paper. */
  readonly extraActions?: ReactNode
  /**
   * Where the host goes to print: the « Cartes et affiche » workshop, whose designed cards carry this
   * same QR. No link for an event that has no workshop any more (archived).
   */
  readonly printTo?: string
  /**
   * A caution above the QR, for a card whose link does not work yet (a draft: the guest who scans it
   * lands on "no open evening"). Screen only: it does not belong on the paper card.
   */
  readonly notice?: string
  /**
   * Offers « Pour un site ou un faire-part » (spec 51): the link as text and HTML, and the QR as a PNG. Given only
   * while the link still leads somewhere (not for a closed or archived evening); `language` is the evening's.
   */
  readonly siteSnippet?: { readonly slug: string; readonly language: Locale }
}

/** The QR itself, on its light plate: dark modules on a light field, or no phone reads it. */
function QrPlate({
  joinUrl,
  label,
  large = false,
}: {
  readonly joinUrl: string
  readonly label: string
  readonly large?: boolean
}) {
  return (
    // The accessible name lives on the wrapper: a QR code is a picture of a link, and role="img"
    // is what stops a screen reader walking a thousand <path>s.
    <div
      className={styles['plate']}
      data-size={large ? 'large' : 'small'}
      role="img"
      aria-label={label}
    >
      <QRCodeSVG
        className={styles['qr']}
        value={joinUrl}
        // Both colours are inherited from the plate, which is styled from tokens.
        bgColor="transparent"
        fgColor="currentColor"
        // A printed card gets handled, folded and photographed at an angle; M recovers from
        // about 15% damage where the default L gives up at 7%.
        level="M"
        // The quiet zone is the plate's padding, so it scales with the card.
        marginSize={0}
      />
    </div>
  )
}

/**
 * How a guest gets in: the code, the link and the QR, on one compact card beside the
 * "Maintenant" card (the host and the moderator, on the event page).
 *
 * The QR used to fill half the page, which is the size of a sheet of paper and not of anything a
 * host does with it on screen. On screen it is small, with the code large enough to read out and
 * the link one press from the clipboard; "Afficher en grand" puts it full size for the guest
 * standing at the laptop. Printing is the workshop's: the card's print action leads there, to the
 * designed cards and poster, instead of printing this plain card (08/12, Pierre). A Ctrl+P still
 * gets this card alone, at the size a table needs (the print rules in the stylesheet).
 *
 * Inline SVG, no remote image: the CSP forbids a third-party QR service and a venue's Wi-Fi
 * would drop it anyway — and the code would then be missing from the one artefact that has to
 * work on paper.
 */
export function EventQrCard({
  eventName,
  joinCode,
  joinUrl,
  extraActions,
  printTo,
  notice,
  siteSnippet,
}: EventQrCardProps) {
  const t = useTranslations()
  const toast = useToast()
  const [enlarged, setEnlarged] = useState(false)
  const [snippetOpen, setSnippetOpen] = useState(false)

  const copyLink = () => {
    // A browser that refuses the clipboard (or has none, on a plain-HTTP address) costs the host
    // a selection by hand, and is told so; the link is on the card either way.
    void copyToClipboard(joinUrl).then((copied) =>
      copied
        ? toast.show(t.admin.joinLinkCopied, { tone: 'success' })
        : toast.show(t.admin.joinLinkCopyFailed, { tone: 'danger' }),
    )
  }

  return (
    <Card as="h2" title={t.admin.accessTitle}>
      {notice === undefined ? null : (
        <Notice tone="warning" variant="boxed" className={styles['notice']}>
          {notice}
        </Notice>
      )}
      <div className={styles['printable']}>
        {/* On paper only: on screen the page's own heading already names the event. */}
        <p className={styles['eventName']}>{eventName}</p>
        <QrPlate joinUrl={joinUrl} label={t.admin.qrAlt(eventName)} />
        <p className={styles['prompt']}>{t.admin.qrScanPrompt}</p>
        {/* The guest's join page names it with the same words, so what is said aloud matches. */}
        <p className={styles['codeLabel']}>{t.admin.joinCode}</p>
        <p className={styles['code']}>{joinCode}</p>
      </div>
      <p className={styles['url']}>
        <span className={styles['urlLabel']}>{t.admin.joinLink}</span>{' '}
        <a href={joinUrl}>{joinUrl}</a>
      </p>
      <div className={styles['actions']}>
        <Button size="sm" icon={<EventActionIcon glyph="copy" />} onClick={copyLink}>
          {t.admin.copyJoinLink}
        </Button>
        {siteSnippet === undefined ? null : (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setSnippetOpen(true)}
            aria-haspopup="dialog"
          >
            {t.admin.siteSnippet.button}
          </Button>
        )}
        {printTo === undefined ? null : (
          <Link to={printTo} className={styles['printLink']}>
            <EventActionIcon glyph="print" />
            {t.admin.printCards}
          </Link>
        )}
        <Button
          size="sm"
          variant="ghost"
          icon={<EventActionIcon glyph="expand" />}
          onClick={() => setEnlarged(true)}
          aria-haspopup="dialog"
        >
          {t.admin.qrEnlarge}
        </Button>
      </div>
      {extraActions === undefined ? null : <div className={styles['extra']}>{extraActions}</div>}

      <Dialog
        open={enlarged}
        title={eventName}
        description={t.admin.qrEnlargedHint}
        onClose={() => setEnlarged(false)}
        className={styles['enlarged']}
        footer={
          <Button variant="primary" onClick={() => setEnlarged(false)}>
            {t.app.close}
          </Button>
        }
      >
        <div className={styles['enlargedBody']}>
          <QrPlate joinUrl={joinUrl} label={t.admin.qrAlt(eventName)} large />
          <p className={styles['enlargedCode']}>{joinCode}</p>
        </div>
      </Dialog>
      {siteSnippet === undefined || !snippetOpen ? null : (
        <SiteSnippetDialog
          open
          onClose={() => setSnippetOpen(false)}
          eventName={eventName}
          slug={siteSnippet.slug}
          joinUrl={joinUrl}
          joinCode={joinCode}
          language={siteSnippet.language}
        />
      )}
    </Card>
  )
}
