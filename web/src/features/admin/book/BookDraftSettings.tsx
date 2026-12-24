import { useCallback, useState, type ReactNode } from 'react'
import { Button } from '../../../design-system/components/Button'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import type {
  BookDraftDto,
  BookOptionsV2,
  BookPreviewDto,
  RecomposeReport,
} from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { BookSettings, type BookSettingGroupId } from './BookSettings'
import {
  coverChoiceOf,
  endpapersChoiceOf,
  guestbookChoiceOf,
  printPresetOf,
  lengthOf,
  openerChoiceOf,
  optionsOf,
  type BookChoices,
  type BookLimits,
} from './bookOptions'
import type { RecomposeResult } from './useBookDraft'
import styles from './BookDraftSettings.module.css'

/** The settings of the draft as the form holds them. */
export const choicesOfDraft = (options: BookOptionsV2, limits: BookLimits): BookChoices => ({
  title: options.title,
  subtitle: options.subtitle,
  style: options.style,
  cover: coverChoiceOf(options.cover),
  opener: openerChoiceOf(options.opener),
  all: options.selection.kind === 'all' && limits.photos <= limits.maxPhotos,
  length: lengthOf(options.selection),
  showAuthors: options.showAuthors,
  showCaptions: true,
  guestbook: options.includeGuestbook,
  missions: options.missions === true,
  endpapers: endpapersChoiceOf(options.endpapers),
  guestbookObject: guestbookChoiceOf(options.guestbook),
  print: options.printVersion,
  printPreset: printPresetOf(options.printPreset),
  timeline: options.timeline === true,
  hourFooter: options.hourFooter === true,
  retouch: options.autoRetouch !== false,
})

/**
 * The whole of the options the server takes: what the form edits laid over what the draft holds, so that the design
 * choices of spec 46 (cover, opener, endpapers...) and the language go back as they were instead of being reset.
 */
export const optionsBody = (
  options: BookOptionsV2,
  choices: BookChoices,
  limits: BookLimits,
): BookOptionsV2 => ({
  ...options,
  ...optionsOf(choices, limits),
  // The draft's own choice is replaced, `auto` included: an absent field would keep the old one.
  cover: choices.cover === 'auto' ? undefined : choices.cover,
  opener: choices.opener === 'auto' ? undefined : choices.opener,
  language: options.language,
  // Unticked, the stored choice goes (absent is off).
  ...(choices.missions ? {} : { missions: undefined }),
  // The zone the book was dated in stays: the host may be on another browser today.
  timeZone: options.timeZone,
  // A draft prints every caption: each photograph says for itself.
  showCaptions: true,
})

export interface BookDraftSettingsProps {
  readonly draft: BookDraftDto
  readonly preview: BookPreviewDto | null
  readonly limits: BookLimits
  readonly busy: boolean
  readonly onRecompose: (options: BookOptionsV2, dryRun: boolean) => Promise<RecomposeResult>
  /** Said once the settings are applied (the toast and the way the editor goes on). */
  readonly onApplied: () => void
  readonly onError: (message: string) => void
  /** The workshop's groups (spec 53, P16): which one is open, and what « Textes » holds. */
  readonly openGroup: BookSettingGroupId | null
  readonly onOpenGroup: (group: BookSettingGroupId | null) => void
  readonly texts: ReactNode
  /** Leads from the cover group to the title among the texts. */
  readonly onEditTitles: () => void
  /** A phone's sheet: one group's content alone. */
  readonly only?: BookSettingGroupId | undefined
  /** The form's values held by the screen around (a sheet that closes must not lose them). */
  readonly held?: BookChoices | null | undefined
  readonly onHold?: ((choices: BookChoices) => void) | undefined
}

/**
 * « Réglages » (spec 47, §6): the settings of today's page, applied to the draft. Nothing is changed by a click on a
 * setting: « Appliquer » first asks the server what it would cost (a dry run), shows it, and recomposes only when the
 * host confirms.
 */
export function BookDraftSettings(props: BookDraftSettingsProps) {
  const { draft, limits, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const [own, setOwn] = useState<BookChoices>(() => choicesOfDraft(draft.options, limits))
  const choices = props.held ?? own
  const setChoices = (patch: Partial<BookChoices>): void => {
    setOwn({ ...choices, ...patch })
    props.onHold?.({ ...choices, ...patch })
  }
  const [asking, setAsking] = useState(false)
  const [report, setReport] = useState<{
    readonly body: BookOptionsV2
    readonly cost: RecomposeReport
  } | null>(null)
  const [applying, setApplying] = useState(false)

  const body = optionsBody(draft.options, choices, limits)
  const same = JSON.stringify(choices) === JSON.stringify(choicesOfDraft(draft.options, limits))

  const ask = useCallback(async () => {
    setAsking(true)
    const result = await props.onRecompose(body, true)
    setAsking(false)
    if (result.ok) setReport({ body, cost: result.report })
    else if (!result.conflict) props.onError(result.message)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- props.onRecompose and onError are stable callbacks of the editor
  }, [body, props.onRecompose, props.onError])

  const confirm = async (): Promise<void> => {
    if (report === null) return
    setApplying(true)
    const result = await props.onRecompose(report.body, false)
    setApplying(false)
    setReport(null)
    if (result.ok) props.onApplied()
    else if (!result.conflict) props.onError(result.message)
  }

  const cost = report?.cost
  return (
    <section className={styles['settings']} aria-labelledby="book-settings-title">
      <h2 id="book-settings-title" className="visually-hidden">
        {e.settingsHeading}
      </h2>
      <BookSettings
        choices={choices}
        limits={limits}
        fromWall={false}
        preview={props.preview}
        headingLevel={3}
        hideCaptions
        openGroup={props.openGroup}
        onOpenGroup={props.onOpenGroup}
        texts={props.texts}
        onEditTitles={props.onEditTitles}
        only={props.only}
        onChange={setChoices}
      />
      {/* The texts are written as they are typed: nothing to apply under them on a phone. */}
      {props.only === 'texts' ? null : (
        <>
          <p className={styles['hint']}>{e.settingsHint}</p>
          <div
            className={styles['actions']}
            data-settings-actions
            data-pending={same ? undefined : true}
          >
            <Button variant="primary" disabled={same || busy || asking} onClick={() => void ask()}>
              {asking ? e.settingsPending : e.settingsApply}
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={cost !== undefined}
        title={e.settingsConfirmTitle}
        confirmLabel={e.settingsConfirm}
        confirmVariant="primary"
        busy={applying}
        onConfirm={() => void confirm()}
        onCancel={() => setReport(null)}
      >
        {cost === undefined ? null : (
          <ul className={styles['report']}>
            {cost.planKept ? <li>{e.settingsPlanKept}</li> : null}
            <li>{e.settingsKept}</li>
            {cost.rearrangedPages > 0 ? (
              <li>{e.settingsRearranged(cost.rearrangedPages)}</li>
            ) : null}
            {cost.lostChapterTitles.length > 0 ? (
              <li>{e.settingsLostTitles(cost.lostChapterTitles.map((i) => i + 1).join(', '))}</li>
            ) : null}
            <li>{e.settingsNoUndo}</li>
          </ul>
        )}
      </ConfirmDialog>
    </section>
  )
}
