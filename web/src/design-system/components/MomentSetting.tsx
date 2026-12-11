import { useId } from 'react'
import { Link } from 'react-router-dom'
import { CheckboxField } from './CheckboxField'
import { VisuallyHidden } from './VisuallyHidden'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { MOMENTS, wallMomentOf } from '../../lib/wallMoments'
import styles from './MomentSetting.module.css'

export interface MomentSettingProps {
  readonly slug: string
  /** The event's ambiance: the setting exists only for one that has a moment. */
  readonly ambiance: string
  readonly enabled: boolean
  readonly disabled?: boolean
  readonly onChange: (enabled: boolean) => void
}

/**
 * « Moment spécial »: the one switch of an ambiance's moment (a short full-wall greeting), right under the
 * ambiances. Its sentence changes with the ambiance and says exactly what happens, when and for how long
 * (and, for the host's moments, where the button is: on the screen remote). « Voir un essai » opens the
 * wall in a new tab on `?moment=essai`, which plays the moment once, now, whatever the switch says.
 *
 * Shown only when the chosen ambiance has a moment (EventSlide, Champs d'or and the host's own ambiance
 * have none). Shared by the Appearance page and the wall's panel: one component, one sentence.
 */
export function MomentSetting({
  slug,
  ambiance,
  enabled,
  disabled = false,
  onChange,
}: MomentSettingProps) {
  const text = useTranslations()
  const t = text.admin.appearance.moment
  const newTabId = useId()
  const aboutNewTab = text.about.opensInNewTab
  const kind = wallMomentOf(ambiance)
  if (kind === null) return null
  return (
    <div className={styles['setting']} data-moment-setting={kind}>
      <CheckboxField
        label={t.title}
        hint={t.sentences[kind](MOMENTS[kind].shownSeconds)}
        checked={enabled}
        disabled={disabled}
        onChange={onChange}
      />
      <Link
        className={styles['try']}
        to={`/e/${encodeURIComponent(slug)}/display?moment=essai`}
        target="_blank"
        rel="noopener"
        aria-describedby={newTabId}
      >
        {t.tryLink}
      </Link>
      <VisuallyHidden id={newTabId}>{aboutNewTab}</VisuallyHidden>
    </div>
  )
}
