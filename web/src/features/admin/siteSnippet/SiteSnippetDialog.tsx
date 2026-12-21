import { useRef } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { Button } from '../../../design-system/components/Button'
import { Dialog } from '../../../design-system/components/Dialog'
import { useToast } from '../../../design-system/components/useToast'
import type { Locale } from '../../../lib/i18n/locale'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { SnippetField } from './SnippetField'
import { SnippetTabs } from './SnippetTabs'
import { buildEventSnippet } from './siteSnippet'
import styles from './SiteSnippet.module.css'

/** The PNG's side in pixels: sharp on a wedding site and in print, still a small file. */
export const QR_PNG_SIZE = 1024

/** The preview's side on screen, in CSS pixels. */
const QR_PREVIEW_SIZE = 120

export interface SiteSnippetDialogProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly eventName: string
  readonly slug: string
  readonly joinUrl: string
  readonly joinCode: string
  /** The evening's language (the print workshop's), not the interface's. */
  readonly language: Locale
}

/**
 * « Pour un site ou un faire-part » (spec 51): the evening's link as text and as HTML, and the QR as a PNG.
 *
 * Audience: the host, on a computer, editing their wedding website. Nothing is sent anywhere: the
 * snippets are built here from the server's `joinUrl`, shown in read-only fields, and the PNG is drawn
 * by the browser (explicit black on white, a four-module quiet zone: the app's own QR is
 * `currentColor` on transparent, which no wedding site's editor would keep legible).
 */
export function SiteSnippetDialog({
  open,
  onClose,
  eventName,
  slug,
  joinUrl,
  joinCode,
  language,
}: SiteSnippetDialogProps) {
  const t = useTranslations()
  const toast = useToast()
  const canvas = useRef<HTMLCanvasElement>(null)
  const pixelRatio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1
  const snippet = buildEventSnippet(language, joinUrl, joinCode)
  const copy = {
    copyLabel: t.admin.siteSnippet.copy,
    copiedMessage: t.admin.joinLinkCopied,
    copyFailedMessage: t.admin.joinLinkCopyFailed,
  }

  const download = () => {
    const drawn = canvas.current
    if (drawn === null || typeof drawn.toBlob !== 'function') {
      toast.show(t.admin.siteSnippet.qrFailed, { tone: 'danger' })
      return
    }
    drawn.toBlob((blob) => {
      if (blob === null) {
        toast.show(t.admin.siteSnippet.qrFailed, { tone: 'danger' })
        return
      }
      const href = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = href
      link.download = `qr-${slug}.png`
      document.body.append(link)
      link.click()
      link.remove()
      // Not at once: some browsers cancel a download whose address is revoked in the same tick.
      window.setTimeout(() => URL.revokeObjectURL(href), 1000)
    }, 'image/png')
  }

  return (
    <Dialog
      open={open}
      title={t.admin.siteSnippet.title}
      description={t.admin.siteSnippet.help}
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          {t.app.close}
        </Button>
      }
    >
      <SnippetTabs
        label={t.admin.siteSnippet.tabsLabel}
        tabs={[
          {
            id: 'text',
            label: t.admin.siteSnippet.textTab,
            panel: (
              <SnippetField label={t.admin.siteSnippet.textLabel} value={snippet.text} {...copy} />
            ),
          },
          {
            id: 'html',
            label: t.admin.siteSnippet.htmlTab,
            panel: (
              <SnippetField label={t.admin.siteSnippet.htmlLabel} value={snippet.html} {...copy} />
            ),
          },
        ]}
      />
      <div className={styles['qrRow']}>
        <QRCodeCanvas
          ref={canvas}
          className={styles['qrPreview']}
          aria-label={t.admin.qrAlt(eventName)}
          role="img"
          value={joinUrl}
          // qrcode.react multiplies the size by devicePixelRatio: dividing it back keeps the file at 1024 px
          // on a retina screen too. The preview's size is the style's.
          size={QR_PNG_SIZE / pixelRatio}
          style={{ inlineSize: QR_PREVIEW_SIZE, blockSize: QR_PREVIEW_SIZE }}
          // Explicit colours, not the screen's `currentColor` on transparent: the file is read
          // by other people's software, on white or dark pages alike.
          fgColor="#000000"
          bgColor="#FFFFFF"
          level="M"
          marginSize={4}
        />
        <Button variant="secondary" size="sm" onClick={download}>
          {t.admin.siteSnippet.downloadQr}
        </Button>
      </div>
      <p className={styles['reminder']}>{t.admin.siteSnippet.rotateReminder}</p>
    </Dialog>
  )
}
