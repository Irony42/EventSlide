import { Button } from '../../../design-system/components/Button'
import { cx } from '../../../design-system/classNames'
import type { Locale } from '../../../lib/i18n/locale'
import { LanguageSelect, ViewToggle } from '../print/PrintToolbarControls'
import type { PrintView } from '../print/printWorkshop'
import styles from '../PrintKitPage.module.css'

/**
 * The Table screen's toolbar, laid out like the cards workshop's: the language of the paper, the
 * view (one face or the sheet) and « Imprimer ». On a phone the view goes on a row of its own.
 */
export function TableToolbar({
  phone,
  language,
  onLanguage,
  view,
  onView,
  printLabel,
  printDisabled,
  onPrint,
  label,
}: {
  readonly phone: boolean
  readonly language: Locale
  readonly onLanguage: (language: Locale) => void
  readonly view: PrintView
  readonly onView: (view: PrintView) => void
  readonly printLabel: string
  readonly printDisabled: boolean
  readonly onPrint: () => void
  readonly label: string
}) {
  const languageControl = (
    <LanguageSelect language={language} onLanguage={onLanguage} compact={phone} />
  )
  return (
    <div className={styles['toolbar']} role="group" aria-label={label}>
      {phone ? null : <div className={styles['toolGroup']}>{languageControl}</div>}
      <div className={cx(styles['toolGroup'], styles['toolEnd'])}>
        {phone ? languageControl : <ViewToggle view={view} onView={onView} />}
        <Button variant="primary" onClick={onPrint} disabled={printDisabled}>
          {printLabel}
        </Button>
      </div>
      {phone ? (
        <div className={cx(styles['toolGroup'], styles['toolRow'])}>
          <ViewToggle view={view} onView={onView} />
        </div>
      ) : null}
    </div>
  )
}
