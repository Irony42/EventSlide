import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import styles from './InvitationsPage.module.css'

/**
 * « Menu : N moments » and a way to change it (spec 52): the menu is written in the table workshop
 * (`/print/table`, object Menu), and the invitation shows it to the guests when the host leaves it
 * on, so the invitation editor says what it holds and points to the one place it is edited.
 *
 * Surface: the host (the owner). A menu that cannot be read says nothing: the line is a pointer,
 * not a screen of its own.
 */
export function MenuLine({ slug }: { readonly slug: string }) {
  const text = useTranslations()
  const api = useApi()
  const load = useCallback((signal?: AbortSignal) => api.getEventMenu(slug, signal), [api, slug])
  const { data } = useLoader(load)
  if (data === null) return null
  return (
    <p className={styles['note']} data-testid="menu-line">
      {text.admin.tableMenuLine(data.menu.courses.length)}{' '}
      <Link to={`/admin/events/${slug}/print/table?object=menu`}>
        {text.admin.tableMenuLineEdit}
      </Link>
    </p>
  )
}
