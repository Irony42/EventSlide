import { useCallback, useId } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Pending } from '../../../design-system/components/Async'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import tables from '../components/Table.module.css'
import styles from './SignupsPage.module.css'

/**
 * Which pages of the showcase site the requests start from: the busiest twenty, over the last 30 days and since
 * the start, requests and opened accounts. Numbers only, from counters kept apart from the requests. A page is
 * named by its key (`accueil`, `guides-mur-photo-mariage`), which the site builds from its own addresses.
 *
 * Like the origins card it has its own failure line and retry, and shows nothing until a request carried a page.
 */
export function SignupSitePagesCard() {
  const t = useTranslations()
  const api = useApi()
  const titleId = useId()
  const pages = useLoader(useCallback((signal: AbortSignal) => api.siteSignupPages(signal), [api]))
  const text = t.siteSignups

  return (
    <section className={styles['section']} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles['heading']}>
        {text.pagesTitle}
      </h2>
      <p className={styles['hint']}>{text.pagesHint}</p>
      {pages.loading && pages.data === null ? <Pending label={t.app.loading} /> : null}
      {!pages.loading && pages.error !== null ? (
        <div role="alert" className={styles['actions']}>
          <span>{text.pagesError}</span>
          <Button variant="secondary" onClick={pages.reload}>
            {text.pagesRetry}
          </Button>
        </div>
      ) : null}
      {pages.data === null ? null : pages.data.pages.length === 0 ? (
        <p className={styles['hint']}>{text.pagesEmpty}</p>
      ) : (
        <div className={tables['wrap']}>
          <table className={tables['table']}>
            <caption className="visually-hidden">{text.pagesTitle}</caption>
            <thead>
              <tr>
                <th scope="col" rowSpan={2}>
                  {text.pageColumn}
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
              {pages.data.pages.map((row) => (
                <tr key={row.page} data-page={row.page}>
                  <th scope="row" style={{ overflowWrap: 'anywhere' }}>
                    {row.page}
                  </th>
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
