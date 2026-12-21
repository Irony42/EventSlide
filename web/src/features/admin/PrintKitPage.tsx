import type { ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { HostBreadcrumb } from '../../app/HostBreadcrumb'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { CardsWorkshop } from './print/CardsWorkshop'
import { PrintNav } from './print/PrintNav'
import styles from './PrintKitPage.module.css'

/**
 * The printing page of an event (spec 52): a top navigation between « Cartes et affiche » (the
 * workshop, `print/CardsWorkshop.tsx`, exactly as it was) and « Table » (`/print/table`, a
 * placeholder until its own screen lands).
 *
 * Surface: the host and the moderator. This is the page frame: it reads the event's slug from the
 * address, draws the navigation and chooses the screen.
 */
export function PrintKitPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const { pathname } = useLocation()
  const nav = <PrintNav slug={slug} />
  if (pathname.replace(/\/+$/, '').endsWith('/print/table')) {
    return <TableSoon slug={slug} nav={nav} />
  }
  return <CardsWorkshop slug={slug} nav={nav} />
}

/** The Table screen, announced: a short word instead of an empty page. */
function TableSoon({ slug, nav }: { readonly slug: string; readonly nav: ReactNode }) {
  const t = useTranslations()
  return (
    <div className={styles['page']}>
      <div className={styles['screenOnly']}>
        <HostBreadcrumb slug={slug} page="print" />
      </div>
      {nav}
      <div className={styles['head']}>
        <h1 className={styles['title']}>{t.admin.printNavTable}</h1>
      </div>
      <p className={styles['help']}>{t.admin.tableKitSoon}</p>
      <Link className={styles['back']} to={`/admin/events/${slug}/print`}>
        {t.admin.printKitTitle}
      </Link>
    </div>
  )
}
