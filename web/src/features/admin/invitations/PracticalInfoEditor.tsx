import { Button } from '../../../design-system/components/Button'
import { Field } from '../../../design-system/components/Field'
import { Notice } from '../../../design-system/components/Notice'
import { Textarea } from '../../../design-system/components/Textarea'
import { TextInput } from '../../../design-system/components/TextInput'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import {
  PRACTICAL_KINDS,
  PRACTICAL_MAX,
  addPractical,
  kindsLeft,
  movePractical,
  type PracticalDraft,
} from './practicalDrafts'
import styles from './InvitationsPage.module.css'

/** The bounds are the server's; the form shows them and the server holds them. */
const TEXT_MAX = 300
const TEXT_ROWS = 4
const TITLE_MAX = 40
const URL_MAX = 300

export interface PracticalInfoEditorProps {
  readonly blocks: readonly PracticalDraft[]
  readonly onChange: (blocks: readonly PracticalDraft[]) => void
  /** A refusal of the server about the blocks, shown under them. */
  readonly error?: string
  readonly disabled: boolean
}

/**
 * "Infos pratiques" (spec 33): up to six blocks a guest reads under the host's word: the dress code,
 * where to stay, how to come, the children, the gift list, and blocks of the host's own. Each kind
 * once (except "Autre"), in the order the host sets with "monter" and "descendre"; a link is
 * optional and must be an `https://` address, which the server judges. Saved as it is typed, with
 * the rest of the invitation's text.
 *
 * Surface: the host (the owner).
 */
export function PracticalInfoEditor({
  blocks,
  onChange,
  error,
  disabled,
}: PracticalInfoEditorProps) {
  const text = useTranslations().guestInvite.host
  /** "Autre 2" for the second untitled "Autre": every block's buttons and legend say which one. */
  const nameOf = (block: PracticalDraft, index: number): string => {
    if (block.kind !== 'other') return text.practicalKinds[block.kind]
    if (block.title.trim() !== '') return block.title
    const rank = blocks.slice(0, index + 1).filter((other) => other.kind === 'other').length
    const others = blocks.filter((other) => other.kind === 'other').length
    return others > 1 ? `${text.practicalKinds.other} ${rank}` : text.practicalKinds.other
  }
  const update = (index: number, patch: Partial<PracticalDraft>) =>
    onChange(blocks.map((block, at) => (at === index ? { ...block, ...patch } : block)))
  const left = kindsLeft(blocks)

  return (
    <div className={styles['practical']} data-field="practicalInfo">
      <p className={styles['note']}>{text.practicalHint}</p>
      <Notice tone="neutral" variant="inline">
        {text.practicalWarning}
      </Notice>
      {blocks.map((block, index) => (
        <fieldset key={block.key} className={styles['practicalBlock']}>
          <legend className={styles['practicalLegend']}>{nameOf(block, index)}</legend>
          {block.kind === 'other' ? (
            <Field label={text.practicalTitleLabel}>
              {(control) => (
                <TextInput
                  {...control}
                  value={block.title}
                  maxLength={TITLE_MAX}
                  disabled={disabled}
                  onChange={(e) => update(index, { title: e.target.value })}
                />
              )}
            </Field>
          ) : null}
          <Field label={text.practicalTextLabel} hint={`${block.text.length} / ${TEXT_MAX}`}>
            {(control) => (
              <Textarea
                {...control}
                rows={TEXT_ROWS}
                grow={false}
                value={block.text}
                maxLength={TEXT_MAX}
                disabled={disabled}
                onChange={(e) => update(index, { text: e.target.value })}
              />
            )}
          </Field>
          <Field label={text.practicalUrlLabel} hint={text.practicalUrlHint} optional>
            {(control) => (
              <TextInput
                {...control}
                type="url"
                inputMode="url"
                value={block.url}
                maxLength={URL_MAX}
                disabled={disabled}
                onChange={(e) => update(index, { url: e.target.value })}
              />
            )}
          </Field>
          <div className={styles['practicalActions']}>
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled || index === 0}
              onClick={() => onChange(movePractical(blocks, index, -1))}
            >
              {text.practicalUp(nameOf(block, index))}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled || index === blocks.length - 1}
              onClick={() => onChange(movePractical(blocks, index, 1))}
            >
              {text.practicalDown(nameOf(block, index))}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => onChange(blocks.filter((_, at) => at !== index))}
            >
              {text.practicalRemove(nameOf(block, index))}
            </Button>
          </div>
        </fieldset>
      ))}
      {error === undefined ? null : (
        <Notice tone="danger" variant="inline" role="alert">
          {error}
        </Notice>
      )}
      {blocks.length < PRACTICAL_MAX ? (
        <div className={styles['practicalAdd']} role="group" aria-label={text.practicalAdd}>
          <span className={styles['note']}>{text.practicalAdd}</span>
          {PRACTICAL_KINDS.filter((kind) => left.includes(kind)).map((kind) => (
            <Button
              key={kind}
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => onChange(addPractical(blocks, kind))}
            >
              {text.practicalKinds[kind]}
            </Button>
          ))}
        </div>
      ) : (
        <p className={styles['note']}>{text.practicalFull}</p>
      )}
    </div>
  )
}
