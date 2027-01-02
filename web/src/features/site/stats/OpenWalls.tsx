import { Link } from 'react-router-dom'
import type { SiteServerDto } from '../../../lib/api/dto'
import { formatDay } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import tables from '../components/Table.module.css'
import { shortId } from '../siteLabels'
import styles from './ServerCard.module.css'

/**
 * Which events the open walls belong to, under the "Right now" tiles of the server monitor.
 *
 * Surface: the operator's laptop. **An event is its client, its date and the first characters of its
 * id**, as on the client's own page, because the server sends neither its name nor its address (D-06).
 * With no wall open there is nothing to list: the tile above already says zero.
 */
export function OpenWalls({ walls }: { readonly walls: SiteServerDto['now']['walls'] }) {
  const t = useTranslations()
  const { locale } = useLocale()
  const text = t.siteStats.server.walls
  if (walls.length === 0) return null

  return (
    <>
      <h4 className={styles['heading']}>{text.byEvent}</h4>
      <div className={tables['wrap']}>
        <table className={tables['table']}>
          <caption className="visually-hidden">{text.byEvent}</caption>
          <thead>
            <tr>
              <th scope="col">{t.site.clientColumn}</th>
              <th scope="col">{t.site.eventColumn}</th>
              <th scope="col">{t.site.startsColumn}</th>
              <th scope="col">{text.screensColumn}</th>
            </tr>
          </thead>
          <tbody>
            {walls.map((wall) => (
              <tr key={wall.eventId}>
                <th scope="row" className={tables['name']}>
                  {wall.clientId === null ? (
                    text.noClient
                  ) : (
                    <Link to={`/admin/site/clients/${wall.clientId}`}>{wall.clientName}</Link>
                  )}
                </th>
                <td>{t.site.eventLabel(shortId(wall.eventId))}</td>
                <td className={tables['muted']}>
                  {wall.startsAt === null
                    ? '—'
                    : // The day alone, in UTC, as on the client's page (spec 54).
                      (formatDay(wall.startsAt, locale, 'UTC') ?? wall.startsAt)}
                </td>
                <td>{wall.screens.toLocaleString(locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
