import { useState } from 'react'
import { Button } from '../../../design-system/components/Button'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import { Field } from '../../../design-system/components/Field'
import { Notice } from '../../../design-system/components/Notice'
import { Textarea } from '../../../design-system/components/Textarea'
import { TextInput } from '../../../design-system/components/TextInput'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { TABLE_TEXT_LIMITS } from '../../../lib/print/tableDesigns'
import {
  addedKey,
  parseAddedNames,
  type ListedPerson,
  type NameForm,
  type PeopleSettings,
  ADDED_NAMES_MAX,
} from './tablePeople'
import styles from './TableWorkshop.module.css'

/** The list on screen is paged by 50: a wedding of 300 does not draw 300 rows. */
export const PEOPLE_PAGE = 50

export interface PlacesPanelProps {
  readonly canManage: boolean
  /** `true` while the replies are being read for the first time. */
  readonly pending: boolean
  readonly error: string | null
  readonly erased: boolean
  readonly listed: readonly ListedPerson[]
  readonly settings: PeopleSettings
  readonly onSettings: (settings: PeopleSettings) => void
  /** The reply form offers meals: the back-of-card dish option exists. */
  readonly hasMeals: boolean
  readonly onClear: () => void
}

/**
 * The content of the name cards (spec 52 §3.1): who is listed, how the name is written, the meal on
 * the back, the names the host adds and the table of each person. Only the host and the
 * co-organiser read the replies; for a moderator this says so and calls nothing.
 *
 * Surface: the host. Names stay in this browser (`tablePreferences`), 90 days.
 */
export function PlacesPanel({
  canManage,
  pending,
  error,
  erased,
  listed,
  settings,
  onSettings,
  hasMeals,
  onClear,
}: PlacesPanelProps) {
  const t = useTranslations()
  const [shown, setShown] = useState(PEOPLE_PAGE)
  const [pasted, setPasted] = useState('')
  if (!canManage) return <p className={styles['help']}>{t.admin.tablePlacesHostOnly}</p>
  if (error !== null) {
    return (
      <Notice tone="danger" role="alert" variant="boxed">
        {t.admin.tablePlacesFailed} {error}
      </Notice>
    )
  }
  if (pending) return <p className={styles['help']}>{t.admin.tablePlacesLead}</p>

  const left = new Set(settings.excluded)
  const toggle = (key: string, on: boolean) =>
    onSettings({
      ...settings,
      excluded: on ? settings.excluded.filter((each) => each !== key) : [...settings.excluded, key],
    })
  const setTable = (key: string, value: string) => {
    const tables = { ...settings.tables }
    if (value.trim() === '') delete tables[key]
    else tables[key] = value
    onSettings({ ...settings, tables })
  }
  const nothing = listed.length === 0 && settings.added.length === 0
  const rows: readonly { key: string; name: string; meal: string | null }[] = [
    ...listed.map((person) => ({
      key: person.key,
      name: person.name !== '' ? person.name : t.admin.tablePlacesCompanionOf(person.ofGuest ?? ''),
      meal: person.meal,
    })),
    ...settings.added.map((name, index) => ({ key: addedKey(index), name, meal: null })),
  ]
  const nameForms: readonly (readonly [NameForm, string])[] = [
    ['first', t.admin.tablePlacesNameFirst],
    ['full', t.admin.tablePlacesNameFull],
  ]

  return (
    <>
      <p className={styles['help']}>{t.admin.tablePlacesLead}</p>
      {nothing ? (
        <Notice tone="neutral" role="status" variant="boxed">
          {listed.length === 0 && erased ? `${t.admin.tablePlacesNoneErased} ` : ''}
          {t.admin.tablePlacesNone} {t.admin.tablePlacesNoneAdded}
        </Notice>
      ) : null}
      <fieldset className={styles['group']}>
        <legend className={styles['legend']}>{t.admin.tablePlacesNameForm}</legend>
        {nameForms.map(([form, label]) => (
          <label key={form} className={styles['choice']}>
            <input
              type="radio"
              name="table-name-form"
              checked={settings.nameForm === form}
              onChange={() => onSettings({ ...settings, nameForm: form })}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {hasMeals ? (
        <CheckboxField
          label={t.admin.tablePlacesMealOnBack}
          checked={settings.mealOnBack}
          onChange={(checked) => onSettings({ ...settings, mealOnBack: checked })}
        />
      ) : null}
      <Field label={t.admin.tablePlacesAdd} hint={t.admin.tablePlacesAddHint}>
        {(control) => (
          <Textarea
            {...control}
            rows={3}
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
          />
        )}
      </Field>
      <div className={styles['row']}>
        <Button
          size="sm"
          variant="secondary"
          disabled={parseAddedNames(pasted).length === 0}
          onClick={() => {
            onSettings({
              ...settings,
              added: [...settings.added, ...parseAddedNames(pasted)].slice(0, ADDED_NAMES_MAX),
            })
            setPasted('')
          }}
        >
          {t.admin.tablePlacesAddButton}
        </Button>
      </div>
      {rows.length === 0 ? null : (
        <>
          <p className={styles['legend']}>{t.admin.tablePlacesCount(rows.length - left.size)}</p>
          <ul className={styles['people']}>
            {rows.slice(0, shown).map((row) => (
              <li key={row.key} className={styles['person']}>
                <label className={styles['choice']}>
                  <input
                    type="checkbox"
                    checked={!left.has(row.key)}
                    aria-label={t.admin.tablePlacesSkip(row.name)}
                    onChange={(event) => toggle(row.key, event.target.checked)}
                  />
                  <span className={styles['personName']}>{row.name}</span>
                </label>
                <TextInput
                  className={styles['tableInput']}
                  aria-label={t.admin.tablePlacesTableOf(row.name)}
                  placeholder={t.admin.tableTableLabel}
                  maxLength={TABLE_TEXT_LIMITS.table}
                  value={settings.tables[row.key] ?? ''}
                  onChange={(event) => setTable(row.key, event.target.value)}
                />
              </li>
            ))}
          </ul>
          {rows.length > shown ? (
            <Button size="sm" variant="ghost" onClick={() => setShown(shown + PEOPLE_PAGE)}>
              {t.admin.tablePlacesMore(Math.min(PEOPLE_PAGE, rows.length - shown))}
            </Button>
          ) : null}
        </>
      )}
      <p className={styles['help']}>{t.admin.tablePlacesClearHint}</p>
      <div className={styles['row']}>
        <Button size="sm" variant="ghost" onClick={onClear}>
          {t.admin.tablePlacesClear}
        </Button>
      </div>
    </>
  )
}
