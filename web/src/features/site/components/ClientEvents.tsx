import { useCallback } from 'react'
import { useApi } from '../../../lib/useApi'
import { Badge } from '../../../design-system/components/Badge'
import { Button } from '../../../design-system/components/Button'
import { Card } from '../../../design-system/components/Card'
import { formatBytes, formatDay } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { usePagedList } from '../../../lib/usePagedList'
import type { SiteClientStatsDto } from '../../../lib/api/dto'
import { formattersFor } from '../../../lib/i18n/formatters'
import { eventSenderShare, invitationCode, rhythmPeak } from '../clientStatsFigures'
import { useEventFigures } from '../hooks/useSiteClientStats'
import { RhythmSparkline } from './RhythmSparkline'
import { eventStatusLabel, eventStatusTone, shortId } from '../siteLabels'
import tables from './Table.module.css'

/**
 * One client's events as **shapes and sizes** (`GET /api/site/clients/:clientId/events`): an id, a
 * status, instants, a quota and what is used.
 *
 * Surface: the operator's laptop. There is no event name, address, join code or photograph here
 * because the server sends none (roadmap D-06: the name is the client's data, and the address
 * leads to the public wall). A row is told apart by the first characters of its id, which is all
 * an operator needs to say "the second one" to its owner, and no more than the API gave.
 */
export function ClientEvents({
  clientId,
  stats,
}: {
  readonly clientId: string
  /** The client's figures, read once by the page for the card above; `null` while they are read or if they failed. */
  readonly stats: SiteClientStatsDto | null
}) {
  const t = useTranslations()
  const { locale } = useLocale()
  const api = useApi()
  const fetchPage = useCallback(
    (after: string | undefined, signal?: AbortSignal) =>
      api.siteClientEvents(clientId, after === undefined ? {} : { after }, signal),
    [api, clientId],
  )
  const list = usePagedList(fetchPage)
  const figures = useEventFigures(
    clientId,
    list.items.map((event) => event.id),
    stats,
  )
  const format = formattersFor(locale)
  const c = t.site.clientStats

  return (
    <Card as="h2" title={t.site.eventsTitle} subtitle={t.site.eventsHint}>
      {list.loading && list.items.length === 0 ? <Pending label={t.app.loading} /> : null}
      {!list.loading && list.error !== null ? (
        <LoadFailure message={list.error} onRetry={list.reload} as="h3" />
      ) : null}
      {!list.loading && list.error === null && list.items.length === 0 ? (
        <p>{t.site.eventsEmpty}</p>
      ) : null}
      {list.items.length > 0 ? (
        <div className={tables['wrap']}>
          <table className={tables['table']}>
            <caption className="visually-hidden">{t.site.eventsTableLabel}</caption>
            <thead>
              <tr>
                <th scope="col">{t.site.eventColumn}</th>
                <th scope="col">{t.site.eventStatusColumn}</th>
                <th scope="col">{t.site.photosColumn}</th>
                <th scope="col">{t.site.usedColumn}</th>
                <th scope="col">{t.site.startsColumn}</th>
                <th scope="col">{c.clipsColumn}</th>
                <th scope="col">{c.guestsColumn}</th>
                <th scope="col">{c.sendersColumn}</th>
                <th scope="col">{c.reactionsColumn}</th>
                <th scope="col">{c.peakColumn}</th>
                <th scope="col">{c.invitationColumn}</th>
                <th scope="col">{c.rhythmColumn}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((event) => (
                <tr key={event.id}>
                  <th scope="row">{t.site.eventLabel(shortId(event.id))}</th>
                  <td>
                    <Badge tone={eventStatusTone(event.status)}>
                      {eventStatusLabel(event.status, t)}
                    </Badge>
                  </td>
                  <td>{t.site.photoCount(event.photoCount)}</td>
                  <td>
                    {t.site.storageOf(
                      formatBytes(event.usedBytes, locale),
                      formatBytes(event.quotaBytes, locale),
                    )}
                  </td>
                  <td className={tables['muted']}>
                    {event.startsAt === null
                      ? '—'
                      : // The day alone, in UTC: the operator is not told whether an hour was given (spec 54).
                        (formatDay(event.startsAt, locale, 'UTC') ?? event.startsAt)}
                  </td>
                  <FigureCells figures={figures.get(event.id)} format={format} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {list.moreError === null ? null : <p role="alert">{list.moreError}</p>}
      {list.hasMore ? (
        <Button variant="secondary" size="sm" loading={list.loadingMore} onClick={list.more}>
          {t.site.more}
        </Button>
      ) : null}
    </Card>
  )
}

/**
 * The seven cells of an event's figures. An event the figures do not cover (they were not read, or
 * the event is past the first two hundred) shows a dash in each, which says "not known" and not zero.
 */
function FigureCells({
  figures,
  format,
}: {
  readonly figures: SiteClientStatsDto['events'][number] | undefined
  readonly format: ReturnType<typeof formattersFor>
}) {
  const t = useTranslations()
  const c = t.site.clientStats
  if (figures === undefined) {
    return (
      <>
        {[0, 1, 2, 3, 4, 5, 6].map((index) => (
          <td key={index} className={tables['muted']}>
            —
          </td>
        ))}
      </>
    )
  }

  const share = eventSenderShare(figures)
  const language = invitationCode(figures)
  const peak = rhythmPeak(figures.rhythm)
  return (
    <>
      <td>{format.number(figures.clips)}</td>
      <td>{format.number(figures.guests)}</td>
      <td>{share === null ? <span className={tables['muted']}>—</span> : format.percent(share)}</td>
      <td>{format.number(figures.reactions)}</td>
      <td>
        {figures.peakPerMinute === 0 ? (
          <span className={tables['muted']}>—</span>
        ) : (
          c.peakValue(figures.peakPerMinute)
        )}
      </td>
      <td>
        {language === null ? <span className={tables['muted']}>{c.invitationNone}</span> : language}
      </td>
      <td>
        {figures.rhythm.length === 0 ? (
          <span className={tables['muted']}>—</span>
        ) : (
          <RhythmSparkline rhythm={figures.rhythm} label={c.rhythmPeak(peak)} />
        )}
      </td>
    </>
  )
}
