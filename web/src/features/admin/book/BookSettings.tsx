import { useId, useState, type ReactNode } from 'react'
import { SelectField } from '../../../design-system/components/SelectField'
import { Button } from '../../../design-system/components/Button'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import { ChoiceChips } from '../../../design-system/components/ChoiceChips'
import { Field } from '../../../design-system/components/Field'
import { TextInput } from '../../../design-system/components/TextInput'
import {
  BOOK_LENGTH_TARGET,
  BOOK_LENGTHS,
  BOOK_PRINT_PRESETS,
  type BookLength,
  type BookPrintPreset,
} from '../../../lib/bookStyle'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import {
  CURVE_OFFERED_FROM,
  BOOK_COVER_CHOICES,
  BOOK_OPENER_CHOICES,
  ENDPAPER_CHOICES,
  GUESTBOOK_CHOICES,
  type BookChoices,
  type BookLimits,
  type LookAt,
} from './bookOptions'
import { BookSettingGroup } from './BookSettingGroup'
import { BookStyleCards } from './BookStyleCards'
import {
  contentSummary,
  coverSummary,
  printSummary,
  styleSummary,
  textsSummary,
} from './bookSettingSummaries'
import type { BookPreviewDto } from '../../../lib/api/dto'
import styles from './BookSettings.module.css'

export type BookSettingGroupId = 'style' | 'cover' | 'content' | 'texts' | 'print'

export interface BookSettingsProps {
  readonly choices: BookChoices
  readonly limits: BookLimits
  readonly fromWall: boolean
  /** A draft always prints captions: each photograph has its own state (spec 47, §4.3), so the switch is not offered. */
  readonly hideCaptions?: boolean
  /** A change, and what the preview should show for it. */
  readonly onChange: (patch: Partial<BookChoices>, look?: LookAt) => void
  /** The book as planned, for the cover photograph and the summaries. */
  readonly preview?: BookPreviewDto | null | undefined
  /**
   * A draft's title and subtitle are written among its texts, which win over the settings: the cover group then
   * leads there instead of holding a second pair of fields that would change nothing.
   */
  readonly onEditTitles?: (() => void) | undefined
  /** The « Textes » group, when whoever holds the settings has something to put in it. */
  readonly texts?: ReactNode
  readonly headingLevel?: 2 | 3 | undefined
  /** A phone's sheet (spec 53, P17): this group's content alone, without its header. */
  readonly only?: BookSettingGroupId | undefined
  /** Every group folded at first, instead of the style's open. */
  readonly folded?: boolean | undefined
  /** The open group, when the screen around decides it (spec 53, P16); with `onOpenGroup`. */
  readonly openGroup?: BookSettingGroupId | null | undefined
  readonly onOpenGroup?: ((group: BookSettingGroupId | null) => void) | undefined
}

/**
 * The book's settings in five folded groups (spec 53, P15): style, cover, content, texts, print; one open at a
 * time. Controlled and rule-free: what is possible comes from `limits` (the box's ceilings and the album as it is
 * now), and every change goes up so that the preview can show it at once.
 */
export function BookSettings({
  choices,
  limits,
  fromWall,
  hideCaptions = false,
  onChange,
  preview,
  onEditTitles,
  texts,
  headingLevel,
  only,
  folded = false,
  openGroup,
  onOpenGroup,
}: BookSettingsProps) {
  const t = useTranslations()
  const group = useId()
  const allFits = limits.photos <= limits.maxPhotos
  const effectiveAll = choices.all && allFits
  const [own, setOwn] = useState<BookSettingGroupId | null>(folded ? null : 'style')
  const open = openGroup === undefined ? own : openGroup
  const groupProps = (id: BookSettingGroupId) => ({
    open: open === id,
    onToggle: () => {
      const next = open === id ? null : id
      setOwn(next)
      onOpenGroup?.(next)
    },
    headingLevel,
    bare: only !== undefined,
    absent: only !== undefined && only !== id,
  })

  return (
    <div className={styles['settings']}>
      <BookSettingGroup
        title={t.admin.bookStyleLegend}
        summary={styleSummary(t, choices)}
        {...groupProps('style')}
      >
        <fieldset className={styles['group']}>
          <legend className="visually-hidden">{t.admin.bookStyleLegend}</legend>
          <BookStyleCards
            value={choices.style}
            preview={preview}
            onChange={(style) => onChange({ style })}
          />
        </fieldset>
        {only === undefined ? null : <p className={styles['hint']}>{styleSummary(t, choices)}</p>}
        {choices.style === 'noir' ? (
          <p className={styles['hint']}>{t.admin.bookNoirInkNote}</p>
        ) : null}
        {choices.style === 'planche' ? (
          <p className={styles['hint']}>{t.admin.bookPlancheInkNote}</p>
        ) : null}
        {choices.style === 'collection' ? (
          <p className={styles['hint']}>{t.admin.bookCollectionInkNote}</p>
        ) : null}
        {choices.style === 'gazette' ? (
          <p className={styles['hint']}>{t.admin.bookGazetteInkNote}</p>
        ) : null}
        {choices.style === 'riso' ? (
          <p className={styles['hint']}>{t.admin.bookRisoInkNote}</p>
        ) : null}
        {fromWall ? <p className={styles['hint']}>{t.admin.bookStyleFromWall}</p> : null}
      </BookSettingGroup>

      <BookSettingGroup
        title={t.bookPage.coverLegend}
        summary={coverSummary(
          t,
          // The title the draft's cover draws, not the one its settings were made with.
          onEditTitles === undefined
            ? choices
            : { ...choices, title: preview?.cover.title ?? choices.title },
          preview,
        )}
        {...groupProps('cover')}
      >
        {onEditTitles !== undefined ? (
          <div>
            <Button type="button" variant="secondary" size="sm" onClick={onEditTitles}>
              {t.bookEditor.coverTitles}
            </Button>
          </div>
        ) : (
          <>
            <Field label={t.admin.bookTitle}>
              {(control) => (
                <TextInput
                  {...control}
                  name="bookTitle"
                  autoComplete="off"
                  required
                  value={choices.title}
                  onChange={(event) => onChange({ title: event.target.value }, 'cover')}
                />
              )}
            </Field>
            <Field label={t.admin.bookSubtitle} optional hint={t.admin.bookSubtitleHint}>
              {(control) => (
                <TextInput
                  {...control}
                  name="bookSubtitle"
                  autoComplete="off"
                  value={choices.subtitle}
                  onChange={(event) => onChange({ subtitle: event.target.value }, 'cover')}
                />
              )}
            </Field>
          </>
        )}
        <ChoiceChips
          legend={t.admin.bookCoverKindLegend}
          value={choices.cover}
          options={BOOK_COVER_CHOICES.map((value) => ({
            value,
            label: t.admin.bookCoverKinds[value],
          }))}
          onChange={(value) => {
            BOOK_COVER_CHOICES.filter((choice) => choice === value).forEach((cover) =>
              onChange({ cover }, 'cover'),
            )
          }}
        />
      </BookSettingGroup>

      <BookSettingGroup
        title={t.admin.bookOptionsLegend}
        summary={contentSummary(t, choices, limits, hideCaptions)}
        {...groupProps('content')}
      >
        <fieldset className={styles['group']}>
          <legend className={styles['legend']}>{t.admin.bookPhotosLegend}</legend>
          <div className={styles['choices']}>
            <label className={styles['choice']}>
              <input
                type="radio"
                className={styles['choiceInput']}
                name={`${group}-selection`}
                checked={effectiveAll}
                disabled={!allFits}
                onChange={() => onChange({ all: true })}
              />
              <span className={styles['choiceText']}>
                <span>{t.admin.bookSelectionAll(limits.photos)}</span>
                {allFits ? null : (
                  <span className={styles['hint']}>
                    {t.admin.bookSelectionAllTooMany(limits.maxPhotos)}
                  </span>
                )}
              </span>
            </label>
            <label className={styles['choice']}>
              <input
                type="radio"
                className={styles['choiceInput']}
                name={`${group}-selection`}
                checked={!effectiveAll}
                onChange={() => onChange({ all: false })}
              />
              <span className={styles['choiceText']}>
                <span>{t.admin.bookSelectionBest}</span>
                <span className={styles['hint']}>{t.admin.bookSelectionBestHint}</span>
              </span>
            </label>
          </div>
          {effectiveAll ? null : (
            <ChoiceChips
              legend={t.admin.bookLengthLegend}
              value={choices.length}
              options={BOOK_LENGTHS.map((option) => ({
                value: option,
                label: t.admin.bookLengthChip(
                  t.admin.bookLengthNames[option],
                  BOOK_LENGTH_TARGET[option],
                ),
              }))}
              onChange={(value) =>
                onChange({
                  length: BOOK_LENGTHS.find((l): l is BookLength => l === value) ?? 'medium',
                })
              }
            />
          )}
        </fieldset>

        <CheckboxField
          label={t.admin.bookShowAuthors}
          hint={t.admin.bookShowAuthorsHint}
          checked={choices.showAuthors}
          onChange={(showAuthors) => onChange({ showAuthors }, showAuthors ? 'authors' : undefined)}
        />
        {hideCaptions ? null : (
          <CheckboxField
            label={t.admin.bookShowCaptions}
            checked={choices.showCaptions}
            onChange={(showCaptions) =>
              onChange({ showCaptions }, showCaptions ? 'captions' : undefined)
            }
          />
        )}
        {limits.messages > 0 ? (
          <CheckboxField
            label={t.admin.bookGuestbook}
            hint={t.admin.bookGuestbookHint(limits.messages, limits.maxMessages)}
            checked={choices.guestbook}
            onChange={(guestbook) => onChange({ guestbook }, guestbook ? 'messages' : undefined)}
          />
        ) : null}
        {limits.photos >= CURVE_OFFERED_FROM ? (
          <CheckboxField
            label={t.admin.bookTimeline}
            hint={t.admin.bookTimelineHint}
            checked={choices.timeline}
            onChange={(timeline) => onChange({ timeline }, timeline ? 'timeline' : undefined)}
          />
        ) : null}
        <CheckboxField
          label={t.admin.bookHourFooter}
          hint={t.admin.bookHourFooterHint}
          checked={choices.hourFooter}
          onChange={(hourFooter) => onChange({ hourFooter }, hourFooter ? 'hourFooter' : undefined)}
        />
        <CheckboxField
          label={t.admin.bookMissions}
          hint={t.admin.bookMissionsHint}
          checked={choices.missions}
          onChange={(missions) => onChange({ missions }, missions ? 'missions' : undefined)}
        />
        <ChoiceChips
          legend={t.admin.bookEndpapersLegend}
          value={choices.endpapers}
          options={ENDPAPER_CHOICES.map((value) => ({
            value,
            label: t.admin.bookEndpapers[value],
          }))}
          onChange={(value) =>
            onChange(
              { endpapers: ENDPAPER_CHOICES.find((c) => c === value) ?? 'none' },
              'endpapers',
            )
          }
        />
        {choices.endpapers === 'none' ? null : (
          <p className={styles['hint']}>{t.admin.bookEndpapersHint}</p>
        )}
        {limits.messages > 0 && choices.guestbook ? (
          <ChoiceChips
            legend={t.admin.bookGuestbookObjectLegend}
            value={choices.guestbookObject}
            options={GUESTBOOK_CHOICES.map((value) => ({
              value,
              label: t.admin.bookGuestbookObjects[value],
            }))}
            onChange={(value) =>
              onChange(
                { guestbookObject: GUESTBOOK_CHOICES.find((c) => c === value) ?? 'auto' },
                'messages',
              )
            }
          />
        ) : null}
        <ChoiceChips
          legend={t.admin.bookOpenerKindLegend}
          value={choices.opener}
          options={BOOK_OPENER_CHOICES.map((value) => ({
            value,
            label: t.admin.bookOpenerKinds[value],
          }))}
          onChange={(value) => {
            BOOK_OPENER_CHOICES.filter((choice) => choice === value).forEach((opener) =>
              onChange({ opener }, 'opener'),
            )
          }}
        />
      </BookSettingGroup>

      {texts === undefined ? null : (
        <BookSettingGroup
          title={t.bookPage.groupTexts}
          summary={textsSummary(t, preview)}
          {...groupProps('texts')}
        >
          {texts}
        </BookSettingGroup>
      )}

      <BookSettingGroup
        title={t.bookPage.groupPrint}
        summary={printSummary(t, choices, limits)}
        {...groupProps('print')}
      >
        {limits.printOffered ? (
          <CheckboxField
            label={t.admin.bookPrintVersion}
            hint={t.admin.bookPrintVersionHint}
            checked={choices.print}
            onChange={(print) => onChange({ print })}
          />
        ) : null}
        {limits.printOffered && choices.print ? (
          <SelectField
            label={t.admin.bookPrintPresetLegend}
            value={choices.printPreset}
            options={BOOK_PRINT_PRESETS.map((value) => ({
              value,
              label: t.admin.bookPrintPresets[value],
            }))}
            hint={t.admin.bookPrintPresetHints[choices.printPreset]}
            onChange={(value) =>
              onChange({
                printPreset:
                  BOOK_PRINT_PRESETS.find((p): p is BookPrintPreset => p === value) ?? 'standard',
              })
            }
          />
        ) : null}
        <CheckboxField
          label={t.admin.bookRetouch}
          hint={t.admin.bookRetouchHint}
          checked={choices.retouch}
          onChange={(retouch) => onChange({ retouch })}
        />
      </BookSettingGroup>
    </div>
  )
}
