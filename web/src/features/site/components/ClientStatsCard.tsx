import type { ReactNode } from 'react'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Card } from '../../../design-system/components/Card'
import type { SiteClientStatsDto } from '../../../lib/api/dto'
import { formattersFor } from '../../../lib/i18n/formatters'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import type { LoaderState } from '../../../lib/useLoader'
import {
  clipLength,
  localeShares,
  reactionsPerPhoto,
  senderShare,
  sendsPerSender,
} from '../clientStatsFigures'
import styles from './ClientStatsCard.module.css'

/**
 * "Les chiffres de ce client" (`GET /api/site/clients/:clientId/stats`, spec 44): what the guests of
 * every evening of the client did, as six tiles of counts.
 *
 * Surface: the operator's laptop. **Counts only**, never a photograph, a name or a caption: the
 * answer has no field for any. The guest languages are counted from the release that added the
 * counter, so an older client has none and its tile says so, hatched, instead of printing zeros.
 */
export function ClientStatsCard({ stats }: { readonly stats: LoaderState<SiteClientStatsDto> }) {
  const t = useTranslations()
  const c = t.site.clientStats

  return (
    <Card as="h2" title={c.title} subtitle={c.intro}>
      {stats.loading && stats.data === null ? <Pending label={t.app.loading} /> : null}
      {!stats.loading && stats.error !== null ? (
        <LoadFailure message={stats.error} onRetry={stats.reload} as="h3" />
      ) : null}
      {stats.data === null ? null : <Tiles totals={stats.data.totals} />}
    </Card>
  )
}

function Tiles({ totals }: { readonly totals: SiteClientStatsDto['totals'] }) {
  const t = useTranslations()
  const c = t.site.clientStats
  const { locale } = useLocale()
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const whole = new Intl.NumberFormat(locale)
  const format = formattersFor(locale)
  const shares = localeShares(totals.guestLocales)
  const share = senderShare(totals)
  const perSender = sendsPerSender(totals)
  const perPhoto = reactionsPerPhoto(totals)
  const length = clipLength(totals.clipDurationMs)

  const tile = (key: string, label: string, value: ReactNode, sub: React.ReactNode) => (
    <div className={styles['tile']} key={key}>
      <dt className={styles['key']}>{label}</dt>
      <dd className={styles['value']}>{value}</dd>
      {sub === null ? null : <dd className={styles['sub']}>{sub}</dd>}
    </div>
  )

  return (
    <dl className={styles['tiles']}>
      {tile('photos', c.photos, whole.format(totals.photos), c.photosOfHost(totals.hostPhotos))}
      {tile(
        'clips',
        c.clips,
        whole.format(totals.clips),
        totals.clips === 0
          ? null
          : length.unit === 'minutes'
            ? c.clipMinutes(length.value)
            : c.clipSeconds(length.value),
      )}
      {tile(
        'guests',
        c.guests,
        whole.format(totals.guests),
        c.guestsOfTelegram(totals.telegramGuests),
      )}
      {tile(
        'senders',
        c.senders,
        share === null ? c.none : format.percent(share),
        perSender === null ? null : c.sendsEach(decimal.format(perSender)),
      )}
      {tile(
        'reactions',
        c.reactions,
        whole.format(totals.reactions),
        perPhoto === null ? null : c.reactionsPerPhoto(decimal.format(perPhoto)),
      )}
      {tile(
        'languages',
        c.languages,
        shares === null ? (
          <span className={styles['hatched']} aria-hidden="true" />
        ) : shares.length === 0 ? (
          c.none
        ) : (
          <span className={styles['languages']}>
            {shares.map((row) => (
              <span key={row.locale}>
                {row.locale.toUpperCase()} {format.percent(row.percent)}
              </span>
            ))}
          </span>
        ),
        shares === null ? <span className={styles['notCounted']}>{c.notCounted}</span> : null,
      )}
    </dl>
  )
}
