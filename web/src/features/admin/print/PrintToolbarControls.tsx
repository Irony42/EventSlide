import { useId } from 'react'
import { Icon } from '../../../design-system/components/Icon'
import { LOCALE_NAMES, SUPPORTED_LOCALES, parseLocale, type Locale } from '../../../lib/i18n/locale'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { UiText } from '../../../lib/i18n/translations'
import { PRINT_FORMATS, type PrintFormat } from './printKit'
import type { PrintView } from './printWorkshop'
import styles from './PrintToolbarControls.module.css'

const SHORT_FORMAT: Readonly<Record<PrintFormat, (text: UiText) => string>> = {
  card: (text) => text.admin.printFormatShortCard,
  a5: (text) => text.admin.printFormatShortA5,
  a4: (text) => text.admin.printFormatShortA4,
}

const LONG_FORMAT: Readonly<Record<PrintFormat, (text: UiText) => string>> = {
  card: (text) => text.admin.printFormatCard,
  a5: (text) => text.admin.printFormatA5,
  a4: (text) => text.admin.printFormatA4,
}

/** The three formats as one segmented control: radios underneath, so the arrows and a screen reader work. */
export function FormatSegment({
  format,
  onFormat,
}: {
  readonly format: PrintFormat
  readonly onFormat: (format: PrintFormat) => void
}) {
  const t = useTranslations()
  return (
    <div role="radiogroup" aria-label={t.admin.printKitFormat} className={styles['segment']}>
      {PRINT_FORMATS.map((choice) => (
        <label key={choice} className={styles['option']} title={LONG_FORMAT[choice](t)}>
          <input
            type="radio"
            name="print-format"
            value={choice}
            checked={format === choice}
            onChange={() => onFormat(choice)}
            className={styles['optionInput']}
          />
          <span>{SHORT_FORMAT[choice](t)}</span>
        </label>
      ))}
    </div>
  )
}

/**
 * The language printed on the cards, as a chip at the head of the toolbar: a globe, the name of the
 * language, a chevron. It is the one setting of the sheet a host reading the console in another
 * language does not think to look for, so it sits where the eye lands, on a phone too.
 *
 * The native select is laid over the chip, invisible, so the platform's own list opens (and a screen
 * reader hears a combobox named by `printKitLanguage`); the chip only draws the choice. Compact
 * (a phone's toolbar) shows the language's code; the list still names each language in itself.
 */
export function LanguageSelect({
  language,
  onLanguage,
  compact = false,
}: {
  readonly language: Locale
  readonly onLanguage: (language: Locale) => void
  readonly compact?: boolean
}) {
  const t = useTranslations()
  const hintId = useId()
  return (
    <label className={styles['language']} title={t.admin.printKitLanguageHint}>
      {/* The tooltip is for a mouse; the select carries the same sentence for everyone else. */}
      <span id={hintId} className="visually-hidden">
        {t.admin.printKitLanguageHint}
      </span>
      <Icon name="globe" size="sm" />
      {compact ? null : (
        <span className={styles['languageLabel']} aria-hidden="true">
          {t.admin.printKitLanguage}
        </span>
      )}
      <span className={styles['languageValue']} aria-hidden="true">
        {compact ? language.toUpperCase() : LOCALE_NAMES[language]}
      </span>
      <Icon name="chevron" size="sm" className={styles['languageChevron']} />
      <select
        className={styles['select']}
        aria-label={t.admin.printKitLanguage}
        aria-describedby={hintId}
        value={language}
        onChange={(event) => {
          const chosen = parseLocale(event.target.value)
          if (chosen !== null) onLanguage(chosen)
        }}
      >
        {SUPPORTED_LOCALES.map((locale) => (
          <option key={locale} value={locale}>
            {LOCALE_NAMES[locale]}
          </option>
        ))}
      </select>
    </label>
  )
}

/** One card big, or the whole sheet with its cut marks. */
export function ViewToggle({
  view,
  onView,
}: {
  readonly view: PrintView
  readonly onView: (view: PrintView) => void
}) {
  const t = useTranslations()
  const entries: readonly (readonly [PrintView, string])[] = [
    ['card', t.admin.printViewCard],
    ['sheet', t.admin.printViewSheet],
  ]
  return (
    <div role="group" aria-label={t.admin.printViewLabel} className={styles['segment']}>
      {entries.map(([choice, label]) => (
        <button
          key={choice}
          type="button"
          aria-pressed={view === choice}
          className={styles['toggle']}
          onClick={() => onView(choice)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
