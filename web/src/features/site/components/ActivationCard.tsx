import { useCallback, useState } from 'react'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Card } from '../../../design-system/components/Card'
import { ChoiceChips } from '../../../design-system/components/ChoiceChips'
import type { SiteActivationDto, ActivationPeriod } from '../../../lib/api/dto'
import { formattersFor } from '../../../lib/i18n/formatters'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { funnelBlocks, type FunnelLine } from '../activationFigures'
import tables from './Table.module.css'
import styles from './ActivationCard.module.css'

/**
 * Where people who sign up stop (`GET /api/site/activation`): accounts created, accounts that created
 * an event, events that received a guest photograph, reached the "finished" threshold and were shared.
 *
 * Surface: the operator's laptop, the top of the console's front page. **Counts and percentages of
 * what the database already holds** (no analytics tool, no cookie): the answer has no id, name or
 * address, so there is none on screen. The two blocks count different things (accounts, events), so
 * each line is a share of its own block's first line and never of the other's.
 */
export function ActivationCard({ period: chosen }: { readonly period?: ActivationPeriod } = {}) {
  const t = useTranslations()
  const api = useApi()
  const [own, setPeriod] = useState<ActivationPeriod>('30d')
  // On the Statistics page the period is the page's: one choice for every part, so no chips of its own.
  const period = chosen ?? own
  const load = useCallback(
    (signal: AbortSignal) => api.siteActivation(period, signal),
    [api, period],
  )
  const funnel = useLoader(load)
  const a = t.site.activation

  const options = [
    { value: '7d', label: a.period7d },
    { value: '30d', label: a.period30d },
    { value: '90d', label: a.period90d },
    { value: 'all', label: a.periodAll },
  ]

  return (
    <Card as="h2" title={a.title} subtitle={a.intro}>
      <div className={styles['body']}>
        {chosen !== undefined ? null : (
          <ChoiceChips
            legend={a.periodLegend}
            options={options}
            value={period}
            onChange={(value) => setPeriod(value as ActivationPeriod)}
          />
        )}
        {funnel.loading && funnel.data === null ? <Pending label={t.app.loading} /> : null}
        {!funnel.loading && funnel.error !== null ? (
          <LoadFailure message={funnel.error} onRetry={funnel.reload} as="h3" />
        ) : null}
        {funnel.data === null || funnel.error !== null ? null : <Funnel funnel={funnel.data} />}
      </div>
    </Card>
  )
}

function Funnel({ funnel }: { readonly funnel: SiteActivationDto }) {
  const t = useTranslations()
  const a = t.site.activation
  const { locale } = useLocale()
  const format = formattersFor(locale)
  const { accounts, events } = funnelBlocks(funnel)

  const label = (line: FunnelLine): string =>
    line.key === 'eventsFinished' ? a.eventsFinished(funnel.finishedMinPhotos) : a[line.key]

  const block = (heading: string, rows: readonly FunnelLine[]) => (
    <div className={tables['wrap']}>
      <table className={tables['table']}>
        <caption className={styles['caption']}>{heading}</caption>
        <thead>
          <tr>
            <th scope="col">{a.stepColumn}</th>
            <th scope="col">{a.countColumn}</th>
            <th scope="col">{a.shareColumn}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((line) => (
            <tr key={line.key}>
              <th scope="row">{label(line)}</th>
              <td>{format.number(line.count)}</td>
              <td className={tables['muted']}>
                {line.share === null ? '–' : format.percent(line.share)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <>
      {block(a.accountsHeading, accounts)}
      {block(a.eventsHeading, events)}
      <p className={styles['note']}>{a.note}</p>
    </>
  )
}
