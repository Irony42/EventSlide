import { NavLink } from 'react-router-dom'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { Icon } from '../../../design-system/components/Icon'
import { cx } from '../../../design-system/classNames'
import styles from './PrintNav.module.css'

/**
 * The two screens of the printing page (spec 52): the cards and the poster, and the table.
 * A plain `<nav>` of links with `aria-current="page"`, not ARIA tabs: the workshop's rail is already
 * the page's one `tablist`.
 *
 * Surface: the host and the moderator. Screen furniture: it never prints.
 */
export function PrintNav({ slug }: { readonly slug: string }) {
  const t = useTranslations()
  const link = cx(styles['link'])
  const badge = cx(styles['badge'])
  const base = `/admin/events/${slug}/print`
  return (
    <nav className={styles['nav']} aria-label={t.admin.printNavLabel}>
      <NavLink to={base} end className={link}>
        <Icon name="printer" />
        {t.admin.printKitTitle}
      </NavLink>
      <NavLink to={`${base}/table`} end className={link}>
        <Icon name="utensils" />
        {t.admin.printNavTable}
        <span className={badge}>{t.admin.printNavNew}</span>
      </NavLink>
    </nav>
  )
}
