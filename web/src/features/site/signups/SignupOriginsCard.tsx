import { useCallback, useId } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Pending } from '../../../design-system/components/Async'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import type { SiteSignupOriginKey } from '../../../lib/api/dto'
import tables from '../components/Table.module.css'
import styles from './SignupsPage.module.css'

/**
 * Where the requests come from: the four kinds of page a signup link sits on, and the requests that came from
 * none of them, over the last 30 days and since the start (spec "wall-link").
 *
 * Numbers only, from counters kept apart from the requests (those are erased after 60 days at most). The card has
 * its own failure line and retry: a failed read here never hides the requests list under it.
 */
export function SignupOriginsCard() {
  const t = useTranslations()
  const api = useApi()
  const titleId = useId()
  const origins = useLoader(
    useCallback((signal: AbortSignal) => api.siteSignupOrigins(signal), [api]),
  )
  const text = t.siteSignups

  const label: Readonly<Record<SiteSignupOriginKey, string>> = {
    gallery: text.originGallery,
    invitation: text.originInvitation,
    feed: text.originFeed,
    direct: text.originDirect,
  }

  return (
    <section className={styles['section']} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles['heading']}>
        {text.originsTitle}
      </h2>
      <p className={styles['hint']}>{text.originsHint}</p>
      {origins.loading && origins.data === null ? <Pending label={t.app.loading} /> : null}
      {!origins.loading && origins.error !== null ? (
        <div role="alert" className={styles['actions']}>
          <span>{text.originsError}</span>
          <Button variant="secondary" onClick={origins.reload}>
            {text.originsRetry}
          </Button>
        </div>
      ) : null}
      {origins.data === null ? null : (
        <div className={tables['wrap']}>
          <table className={tables['table']}>
            <caption className="visually-hidden">{text.originsTitle}</caption>
            <thead>
              <tr>
                <th scope="col" rowSpan={2}>
                  {text.originColumn}
                </th>
                <th scope="colgroup" colSpan={2}>
                  {text.last30Column}
                </th>
                <th scope="colgroup" colSpan={2}>
                  {text.allTimeColumn}
                </th>
              </tr>
              <tr>
                <th scope="col">{text.requestsColumn}</th>
                <th scope="col">{text.openedAccountsColumn}</th>
                <th scope="col">{text.requestsColumn}</th>
                <th scope="col">{text.openedAccountsColumn}</th>
              </tr>
            </thead>
            <tbody>
              {origins.data.origins.map((row) => (
                <tr key={row.origin} data-origin={row.origin}>
                  <th scope="row">{label[row.origin]}</th>
                  <td>{row.last30.requested}</td>
                  <td>{row.last30.opened}</td>
                  <td>{row.allTime.requested}</td>
                  <td>{row.allTime.opened}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
