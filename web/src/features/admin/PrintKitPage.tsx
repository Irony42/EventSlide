import { useLocation, useParams } from 'react-router-dom'
import { CardsWorkshop } from './print/CardsWorkshop'
import { PrintNav } from './print/PrintNav'
import { TableWorkshop } from './table/TableWorkshop'

/**
 * The printing page of an event (spec 52): a top navigation between « Cartes et affiche » (the
 * workshop, `print/CardsWorkshop.tsx`, exactly as it was) and « Table » (`/print/table`, the
 * Table workshop, `table/TableWorkshop.tsx`).
 *
 * Surface: the host and the moderator. This is the page frame: it reads the event's slug from the
 * address, draws the navigation and chooses the screen.
 */
export function PrintKitPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const { pathname } = useLocation()
  const nav = <PrintNav slug={slug} />
  if (pathname.replace(/\/+$/, '').endsWith('/print/table')) {
    return <TableWorkshop slug={slug} nav={nav} />
  }
  return <CardsWorkshop slug={slug} nav={nav} />
}
