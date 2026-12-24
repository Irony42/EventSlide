import { useId } from 'react'
import { Notice } from '../../../design-system/components/Notice'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import {
  EVENT_TEMPLATE_KEYS,
  EVENT_TEMPLATE_PATCHES,
  templateModerationLine,
  templateRetentionLine,
  templateSummary,
  templateWarning,
  type RetentionCap,
} from '../eventTemplates'
import { TemplateThemePreview } from './TemplateThemePreview'
import styles from './EventTemplatePicker.module.css'
import type { EventTemplateKey } from '../../../lib/api/dto'

/**
 * Which kind of evening this is (roadmap 3.5), on the create form.
 *
 * Surface: the host's laptop, usually the day before the event, on the one screen that
 * until now asked for a name and nothing else.
 *
 * ## One line each, the contents of the chosen one underneath (spec 55, 3.5)
 *
 * Five full cards stood between the date and the create button, on a page of 4000 px, and a host could
 * create a wedding without having seen that templates existed. Each option is now one line: its name, and
 * whether photographs are approved before the screen, which is what a host compares. What the chosen one
 * changes is shown under the list, so choosing never moves the line that was pressed. The others' details
 * stay in the page, hidden, as their radios' accessible descriptions.
 *
 * ## Why the chosen option shows what it does
 *
 * A preset that a host cannot see the contents of is a box they tick and then discover
 * the consequences of at 21:00. So each option lists the settings it changes, rendered
 * from the same table the server applies — it cannot promise a change that will not
 * happen, and it cannot stay quiet about one that will. The list is short because a
 * template is defined by its differences from the defaults, which is three or four lines.
 *
 * ## Why "Sans modèle" is an option and the default
 *
 * A host who does not want an opinion must be able to have none without hunting for the
 * absence of one, and the product's defaults are a deliberate configuration rather than a
 * fallback. It is also what every event created before this existed got, which is what
 * makes adding this screen safe. It states its own consequences for the same reason the
 * other four do — unlimited retention is a decision, not the absence of one.
 *
 * The hint says the thing that decides whether this feature is helpful or a trap: what a
 * template sets is ordinary settings, editable immediately and for good. Nothing here is
 * remembered — the event stores the values, not the choice — so no value can come back
 * at the host later.
 *
 * ## Why the description sits outside the label
 *
 * A `<ul>` inside a `<label>` is invalid, and jsdom will never say so — but the real cost
 * is not the validity. Everything inside a label becomes part of the control's accessible
 * name, so each radio announced as a twenty-word paragraph instead of "Mariage", and the
 * list stopped being a list to anybody listening. The label holds the name, the
 * description is bound with `aria-describedby`, and a screen reader reads the option and
 * then what it does — including the warning, at the moment the option is reached.
 */

/** `null` is "Sans modèle", which is the absence of a choice rather than a fifth one. */
export interface EventTemplatePickerProps {
  readonly value: EventTemplateKey | null
  readonly disabled: boolean
  readonly onChange: (value: EventTemplateKey | null) => void
  /** The account's ceiling on retention, which the cards announce instead of the template's figure. */
  readonly retentionCap?: RetentionCap
}

const NONE = 'none'

/**
 * A sentence whose duration nobody can vouch for yet: it keeps its place, unseen and unheard, so
 * nothing moves when the answer lands, and over it is what holds whatever the answer will be.
 */
function Held({ claim, meanwhile }: { readonly claim: string; readonly meanwhile: string }) {
  return (
    <span className={styles['held']}>
      <span className={styles['pending']} aria-hidden="true">
        {claim}
      </span>
      <span>{meanwhile}</span>
    </span>
  )
}

export function EventTemplatePicker({
  value,
  disabled,
  onChange,
  retentionCap = null,
}: EventTemplatePickerProps) {
  const t = useTranslations()
  // One prefix per mounted picker, so two on a page cannot collide on an id.
  const prefix = useId()
  const describedBy = (key: string): string => `${prefix}-${key}`
  // While the ceiling is unknown, what carries a duration is held back (see `Held`).
  const cap = retentionCap === 'unknown' ? null : retentionCap
  const pending = retentionCap === 'unknown'
  const noneSummary =
    cap === null
      ? t.admin.templateNoneSummary
      : t.admin.templateNoneSummaryCapped(t.admin.retentionDays(cap))

  const options = [
    {
      key: null,
      name: t.admin.templateNone,
      fact: t.admin.templateModerationManual,
    },
    ...EVENT_TEMPLATE_KEYS.map((key) => ({
      key,
      name: t.admin.templateNames[key],
      fact: templateModerationLine(EVENT_TEMPLATE_PATCHES[key], t),
    })),
  ]

  const changesOf = (key: EventTemplateKey) => {
    const warning = templateWarning(EVENT_TEMPLATE_PATCHES[key], t)
    // The moderation line is said once, first, for every template: it is the line a host compares.
    const { moderation: _moderation, ...otherChanges } = EVENT_TEMPLATE_PATCHES[key]
    const { retentionDays } = otherChanges
    const retention =
      retentionDays === undefined ? null : templateRetentionLine(retentionDays, t, cap)

    return (
      <div className={styles['body']} id={describedBy(key)}>
        {/*
          A list rather than a sentence: these are independent facts about separate
          settings, and a screen reader announcing "liste de trois éléments" is the
          honest shape — which it only is now that the list is not folded into the
          radio's name. The heading before it is what stops the lines reading as
          promises about the whole product rather than as what this option changes.
        */}
        <p className={styles['summary']}>{t.admin.templateChanges}</p>
        <ul className={styles['changes']}>
          <li className={styles['moderation']}>
            {templateModerationLine(EVENT_TEMPLATE_PATCHES[key], t)}
          </li>
          {templateSummary(otherChanges, t, cap).map((line) => (
            <li key={line}>
              {/* Every template deletes, whatever the ceiling: only the duration waits. */}
              {pending && line === retention ? (
                <Held claim={line} meanwhile={t.admin.retention} />
              ) : (
                line
              )}
            </li>
          ))}
        </ul>

        {warning === null ? null : (
          /*
            Same component and same string as the settings page shows when a host
            selects `auto` there. It is inside the described-by region on purpose:
            a host reaching this option hears what it does before they choose it,
            which is stronger than the settings page's `aria-live`, where the
            warning arrives after the choice.
          */
          <Notice tone="warning" variant="boxed">
            {warning}
          </Notice>
        )}
      </div>
    )
  }

  return (
    <fieldset className={styles['group']}>
      <legend className={styles['legend']}>{t.admin.template}</legend>

      <div className={styles['choices']}>
        {options.map((option) => (
          <div key={option.key ?? NONE} className={styles['choice']}>
            <label className={styles['control']}>
              <input
                type="radio"
                className={styles['radio']}
                name="template"
                value={option.key ?? NONE}
                checked={value === option.key}
                disabled={disabled}
                aria-describedby={describedBy(option.key ?? NONE)}
                onChange={() => onChange(option.key)}
              />
              <span className={styles['name']}>{option.name}</span>
            </label>
            {/* Already in the option's description: shown here to the eye, so lines compare. */}
            <span className={styles['fact']} aria-hidden="true">
              {option.fact}
            </span>
          </div>
        ))}
      </div>

      <p className={styles['hint']}>{t.admin.templateHint}</p>

      <div className={styles['details']} hidden={value !== null}>
        <p className={styles['summary']} id={describedBy(NONE)}>
          {pending ? (
            <Held claim={noneSummary} meanwhile={t.admin.templateModerationManual} />
          ) : (
            noneSummary
          )}
        </p>
        <TemplateThemePreview template={null} />
      </div>
      {EVENT_TEMPLATE_KEYS.map((key) => (
        <div key={key} className={styles['details']} hidden={value !== key}>
          {changesOf(key)}
          <TemplateThemePreview template={key} />
        </div>
      ))}
    </fieldset>
  )
}
