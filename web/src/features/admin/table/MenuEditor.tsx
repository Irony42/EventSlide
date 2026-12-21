import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import { Field } from '../../../design-system/components/Field'
import { Icon } from '../../../design-system/components/Icon'
import { IconButton } from '../../../design-system/components/IconButton'
import { Notice } from '../../../design-system/components/Notice'
import { TextInput } from '../../../design-system/components/TextInput'
import type { EventMenuDto } from '../../../lib/api/dto'
import { messageForError } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import {
  MENU_LIMITS,
  canAddCourse,
  canAddDish,
  cleanMenu,
  isMenuDirty,
  menuDraftOf,
  withFormMeals,
  type MenuDraft,
} from './tableMenu'
import styles from './TableWorkshop.module.css'

export interface MenuEditorProps {
  readonly slug: string
  /** What the server has. */
  readonly saved: EventMenuDto
  readonly draft: MenuDraft
  readonly onDraft: (draft: MenuDraft) => void
  /** The server's answer to a save: the new saved menu. */
  readonly onSaved: (menu: EventMenuDto) => void
  /** The reply form's meal options today, for « Reprendre les plats du formulaire ». */
  readonly formMeals: readonly string[]
  /** The invitation's switch: `null` while it is not known. */
  readonly inviteEnabled: boolean | null
}

/**
 * The event's menu, written here and nowhere else (spec 52 §3.1, §5.5): courses with up to six
 * dishes, an explicit « Enregistrer » (every save is written to the journal, so nothing is saved
 * as you type) and the switch that shows it on the guest invitation. The page keeps Print
 * disabled while the draft differs from the saved menu.
 *
 * Surface: the host and the co-organiser. The text is content: never translated.
 */
export function MenuEditor({
  slug,
  saved,
  draft,
  onDraft,
  onSaved,
  formMeals,
  inviteEnabled,
}: MenuEditorProps) {
  const t = useTranslations()
  const api = useApi()
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  const dirty = isMenuDirty(saved, draft)

  const change = (next: MenuDraft) => {
    setJustSaved(false)
    setFailure(null)
    onDraft(next)
  }
  const setCourse = (index: number, patch: Partial<MenuDraft['courses'][number]>) =>
    change({
      ...draft,
      courses: draft.courses.map((course, at) => (at === index ? { ...course, ...patch } : course)),
    })
  const setDish = (course: number, dish: number, value: string) =>
    setCourse(course, {
      dishes: (draft.courses[course]?.dishes ?? []).map((each, at) => (at === dish ? value : each)),
    })

  const save = async () => {
    setSaving(true)
    setFailure(null)
    try {
      const answer = await api.saveEventMenu(slug, cleanMenu(draft))
      onSaved(answer.menu)
      onDraft(menuDraftOf(answer.menu))
      setJustSaved(true)
    } catch (cause) {
      setFailure(messageForError(cause, t))
    } finally {
      setSaving(false)
    }
  }

  const fromForm = withFormMeals(draft, formMeals, t.admin.tableMenuFromFormLabel)

  return (
    <div className={styles['menuEditor']}>
      <p className={styles['help']}>{t.admin.tableMenuLead}</p>
      {draft.courses.length === 0 ? (
        <p className={styles['help']}>{t.admin.tableMenuEmpty}</p>
      ) : null}
      {draft.courses.map((course, index) => (
        <fieldset key={index} className={styles['course']}>
          <legend className={styles['legend']}>{t.admin.tableMenuCourse(index + 1)}</legend>
          <Field label={t.admin.tableMenuCourseLabel} hint={t.admin.tableMenuCourseLabelHint}>
            {(control) => (
              <TextInput
                {...control}
                value={course.label}
                maxLength={MENU_LIMITS.label}
                onChange={(event) => setCourse(index, { label: event.target.value })}
              />
            )}
          </Field>
          {course.dishes.map((dish, at) => (
            <div key={at} className={styles['dishRow']}>
              <Field label={t.admin.tableMenuDish(at + 1)} className={styles['dishField']}>
                {(control) => (
                  <TextInput
                    {...control}
                    value={dish}
                    maxLength={MENU_LIMITS.dish}
                    onChange={(event) => setDish(index, at, event.target.value)}
                  />
                )}
              </Field>
              <IconButton
                variant="ghost"
                aria-label={t.admin.tableMenuRemoveDish(index + 1, at + 1)}
                title={t.admin.tableMenuRemoveDish(index + 1, at + 1)}
                icon={<Icon name="close" />}
                onClick={() =>
                  setCourse(index, { dishes: course.dishes.filter((_, each) => each !== at) })
                }
              />
            </div>
          ))}
          <div className={styles['row']}>
            <Button
              size="sm"
              variant="secondary"
              disabled={!canAddDish(draft, index)}
              onClick={() => setCourse(index, { dishes: [...course.dishes, ''] })}
            >
              {t.admin.tableMenuAddDish}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={t.admin.tableMenuRemoveCourse(index + 1)}
              onClick={() =>
                change({ ...draft, courses: draft.courses.filter((_, each) => each !== index) })
              }
            >
              <Icon name="trash" />
              {t.admin.tableMenuRemoveCourse(index + 1)}
            </Button>
          </div>
        </fieldset>
      ))}
      <div className={styles['row']}>
        <Button
          size="sm"
          variant="secondary"
          disabled={!canAddCourse(draft)}
          onClick={() =>
            change({ ...draft, courses: [...draft.courses, { label: '', dishes: [''] }] })
          }
        >
          {t.admin.tableMenuAddCourse}
        </Button>
        {formMeals.length === 0 ? null : (
          <Button
            size="sm"
            variant="secondary"
            disabled={fromForm === null}
            onClick={() => {
              if (fromForm !== null) change(fromForm)
            }}
          >
            {t.admin.tableMenuFromForm}
          </Button>
        )}
      </div>
      <p className={styles['help']}>{t.admin.tableMenuLimits}</p>
      <CheckboxField
        label={t.admin.tableMenuShowOnInvite}
        checked={draft.showOnInvite}
        onChange={(checked) => change({ ...draft, showOnInvite: checked })}
        hint={inviteEnabled === true ? t.admin.tableMenuInviteOn : t.admin.tableMenuInviteOff}
      />
      {inviteEnabled === false ? (
        <Link className={styles['link']} to={`/admin/events/${slug}/invitations`}>
          {t.admin.tableMenuInviteLink}
        </Link>
      ) : null}
      {failure === null ? null : (
        <Notice tone="danger" role="alert" variant="boxed">
          {failure}
        </Notice>
      )}
      <div className={styles['row']}>
        <Button variant="primary" onClick={() => void save()} disabled={!dirty || saving}>
          {saving ? t.admin.tableMenuSaving : t.admin.tableMenuSave}
        </Button>
        <span className={styles['status']} role="status">
          {dirty ? t.admin.tableMenuUnsaved : justSaved ? t.admin.tableMenuSaved : ''}
        </span>
      </div>
    </div>
  )
}
