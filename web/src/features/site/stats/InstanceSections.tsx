import { useCallback, type ReactNode } from 'react'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Card } from '../../../design-system/components/Card'
import { ChoiceChips } from '../../../design-system/components/ChoiceChips'
import type {
  ActivationPeriod,
  SiteStatsDto,
  StatsChangeDto,
  StatsLocale,
  StatsLocaleCounts,
} from '../../../lib/api/dto'
import { formatBytes, formatDay, formatDateTime } from '../../../lib/format'
import type { Locale } from '../../../lib/i18n/locale'
import type { UiText } from '../../../lib/i18n/translations'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import {
  BarList,
  Heatmap,
  StackedColumns,
  StatTile,
  StatTiles,
  type BarListProps,
  type BarRow,
} from './charts'
import {
  SIGNUP_ORDER,
  STATS_LOCALES,
  bucketBounds,
  busiestDay,
  calloutLanguage,
  cappedRatio,
  capitalized,
  changeView,
  clipDuration,
  dailyColumns,
  guestsAgainstHosts,
  heatGrid,
  heatSummary,
  hourLabels,
  languageRows,
  ratingOf,
  roundedRatio,
  smallShare,
} from './instanceFigures'
import styles from './InstanceSections.module.css'
import page from './StatsPage.module.css'

const PERIODS: readonly ActivationPeriod[] = ['7d', '30d', '90d', 'all']

/** Ids of the anchors the sub-navigation jumps to; they keep the names the placeholders had. */
const anchorOf = (id: 'activity' | 'languages' | 'evenings' | 'albums' | 'accounts'): string =>
  `stats-${id}`

/** What the sections need to write a figure: the reader's language and its number formats. */
function useFormats() {
  const { locale } = useLocale()
  const numbers = new Intl.NumberFormat(locale)
  const percents = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
  const decimals = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  return {
    locale,
    number: (value: number): string => numbers.format(value),
    percent: (value: number): string => percents.format(value),
    decimal: (value: number): string => decimals.format(value),
    bytes: (value: number): string => formatBytes(value, locale),
  }
}
type Formats = ReturnType<typeof useFormats>

/**
 * The five parts of the Statistics page that describe what the instance is used for (spec 44): Activité,
 * Langues, Soirées, Albums, Clients et comptes. One answer (`GET /api/site/stats`) for one period chosen
 * once, at the top of the first part; every figure is worked out in `instanceFigures`.
 *
 * Surface: the operator's laptop. **Counts, sizes and instants only**: the answer has no name, id or
 * caption, so none can be on screen.
 */
export function InstanceSections({
  period,
  onPeriod,
}: {
  readonly period: ActivationPeriod
  readonly onPeriod: (period: ActivationPeriod) => void
}) {
  const t = useTranslations()
  const api = useApi()
  const load = useCallback((signal: AbortSignal) => api.siteStats(period, signal), [api, period])
  const stats = useLoader(load)
  const text = t.siteStats.instance
  // The figures on screen may belong to the period before the one chosen (a read in flight, or one that
  // failed): they are then dimmed and marked busy, and dropped when the new read failed.
  const failed = !stats.loading && stats.error !== null
  const behind = stats.data !== null && stats.data.period !== period
  const data = behind && failed ? null : stats.data
  const busy = stats.loading || behind
  const named = text.periodNamed(text.period[period])
  const shown = (content: ReactNode): ReactNode => (
    <div aria-busy={busy} className={busy ? styles['stale'] : undefined}>
      {content}
    </div>
  )

  return (
    <>
      <section id={anchorOf('activity')} className={page['section']}>
        <Card as="h2" title={text.activity.title} subtitle={`${text.activity.intro} ${named}`}>
          <div className={styles['stack']}>
            <div className={styles['toolbar']}>
              <ChoiceChips
                legend={text.periodLegend}
                options={PERIODS.map((value) => ({ value, label: text.period[value] }))}
                value={period}
                onChange={(value) => onPeriod(value as ActivationPeriod)}
              />
            </div>
            {busy ? <Pending label={t.app.loading} /> : null}
            {failed ? (
              <LoadFailure message={text.loadFailed} onRetry={stats.reload} as="h3" />
            ) : null}
            {data === null ? null : shown(<Activity stats={data} />)}
          </div>
        </Card>
        {data === null ? null : shown(<ActivityCharts stats={data} />)}
      </section>
      <section id={anchorOf('languages')} className={page['section']}>
        <Card as="h2" title={text.languages.title} subtitle={`${text.languages.intro} ${named}`}>
          {data === null ? <Waiting busy={busy} /> : shown(<Languages stats={data} />)}
        </Card>
      </section>
      <section id={anchorOf('evenings')} className={page['section']}>
        <Card as="h2" title={text.evenings.title} subtitle={`${text.evenings.intro} ${named}`}>
          {data === null ? <Waiting busy={busy} /> : shown(<Evenings stats={data} />)}
        </Card>
      </section>
      <section id={anchorOf('albums')} className={page['section']}>
        <Card as="h2" title={text.albums.title} subtitle={`${text.albums.intro} ${named}`}>
          {data === null ? <Waiting busy={busy} /> : shown(<Albums stats={data} />)}
        </Card>
      </section>
      <section id={anchorOf('accounts')} className={page['section']}>
        <Card as="h2" title={text.accounts.title} subtitle={`${text.accounts.intro} ${named}`}>
          {data === null ? <Waiting busy={busy} /> : shown(<Accounts stats={data} />)}
        </Card>
      </section>
    </>
  )
}

/** `BarList` with the tooltip in the reader's own punctuation (the colon is spaced in French only). */
function Bars(props: Omit<BarListProps, 'tooltip'>) {
  const text = useTranslationsStats()
  return <BarList {...props} tooltip={text.barTip} />
}

/** Under a part whose figures have not arrived: the wait is said once, where the figures will be. */
function Waiting({ busy }: { readonly busy: boolean }) {
  const t = useTranslations()
  return busy ? <Pending label={t.app.loading} /> : null
}

/** The move against the period before, as a sentence, or `null`. */
function changeText(
  change: StatsChangeDto | undefined | null,
  formats: Formats,
  text: InstanceText,
): string | null {
  const view = changeView(change)
  if (view === null) return null
  if (view.percent === null) return view.direction === 'up' ? text.changeNew : text.changeSame
  const percent = formats.percent(view.percent / 100)
  if (view.direction === 'same') return text.changeSame
  return view.direction === 'up' ? text.changeUp(percent) : text.changeDown(percent)
}

function useTranslationsStats(): InstanceText {
  return useTranslations().siteStats.instance
}

type InstanceText = UiText['siteStats']['instance']

/** A tile hint: the move first, in bold, then the rest. */
function hintOf(change: string | null, rest?: ReactNode): ReactNode {
  if (change === null) return rest
  return (
    <>
      <span className={styles['change']}>{change}</span>
      {rest === undefined || rest === null || rest === '' ? null : <> · {rest}</>}
    </>
  )
}

function Activity({ stats }: { readonly stats: SiteStatsDto }) {
  const text = useTranslationsStats()
  const formats = useFormats()
  const { activity: a, changes } = { activity: stats.activity, changes: stats.activity.changes }
  const duration = clipDuration(a.clipSeconds)
  // Senders and arrivals are counted over the same period but not the same people (a guest who came
  // before sends during it), so the share is held at 100 %.
  const senderShare = cappedRatio(a.senders, a.guestsArrived)
  const perSender = roundedRatio(a.photos, a.senders, 1)
  const perPhoto = roundedRatio(a.reactions, a.photos, 1)
  const to = formatDay(stats.asOf, formats.locale) ?? stats.asOf
  const from = stats.since === null ? null : formatDay(stats.since, formats.locale)

  return (
    <>
      <p className={styles['hint']}>
        {text.scope} {from === null ? text.rangeAll(to) : text.range(from, to)}
      </p>
      <StatTiles>
        <StatTile
          label={text.activity.photos}
          value={formats.number(a.photos)}
          hint={hintOf(changeText(changes?.photos, formats, text))}
        />
        <StatTile
          label={text.activity.clips}
          value={formats.number(a.clips)}
          hint={hintOf(
            changeText(changes?.clips, formats, text),
            text.activity.clipsHint(duration.hours, duration.minutes),
          )}
        />
        <StatTile
          label={text.activity.guests}
          value={formats.number(a.guestsArrived)}
          hint={hintOf(
            changeText(changes?.guestsArrived, formats, text),
            text.activity.guestsHint(formats.number(a.guestsChannel)),
          )}
        />
        <StatTile
          label={text.activity.senders}
          value={senderShare === null ? '–' : formats.percent(senderShare)}
          hint={hintOf(
            changeText(changes?.senders, formats, text),
            text.activity.sendersHint(
              a.senders,
              perSender === null ? null : formats.decimal(perSender),
            ),
          )}
        />
        <StatTile
          label={text.activity.reactions}
          value={formats.number(a.reactions)}
          hint={hintOf(
            changeText(changes?.reactions, formats, text),
            perPhoto === null ? undefined : text.activity.reactionsHint(formats.decimal(perPhoto)),
          )}
        />
        <StatTile
          label={text.activity.events}
          value={formats.number(a.eventsHeld)}
          hint={hintOf(
            changeText(changes?.eventsHeld, formats, text),
            text.activity.eventsHint(
              stats.finishedMinPhotos,
              a.medianPhotosPerEvent === null ? null : formats.number(a.medianPhotosPerEvent),
            ),
          )}
        />
        <StatTile
          label={text.activity.data}
          value={formats.bytes(a.bytesReceived)}
          hint={hintOf(
            changeText(changes?.bytesReceived, formats, text),
            text.activity.dataHint(
              a.averagePhotoBytes === null ? null : formats.bytes(a.averagePhotoBytes),
              a.averageClipBytes === null ? null : formats.bytes(a.averageClipBytes),
            ),
          )}
        />
        <StatTile
          label={text.activity.highlighted}
          value={formats.number(a.highlighted)}
          hint={text.activity.highlightedHint}
        />
      </StatTiles>
    </>
  )
}

/** The charts of the Activité part: the days, the hours, the load, where photos come from, how big evenings are. */
function ActivityCharts({ stats }: { readonly stats: SiteStatsDto }) {
  const text = useTranslationsStats()
  const formats = useFormats()
  const { locale } = formats
  const dayName = (iso: string): string => formatDay(iso, locale) ?? iso
  const busiest = busiestDay(stats.daily)

  const weekdays = weekdayNames(locale, 'short')
  const longWeekdays = weekdayNames(locale, 'long')
  const grid = heatGrid(stats.heatmap)
  const summary = heatSummary(grid)
  const heatLabel =
    summary === null
      ? `${text.heat.label}. ${text.heat.summaryNone}`
      : `${text.heat.label}. ${text.heat.summary(
          longWeekdays[summary.row] ?? '',
          summary.hour,
          formats.decimal(summary.peak),
          formats.decimal(summary.perWeek),
        )}`
  const peakAt = stats.load.peakAt === null ? null : formatDateTime(stats.load.peakAt, locale)
  const small = smallShare(stats.sizes.smallEvenings)

  return (
    <div className={styles['stack']}>
      <Card as="h3" title={text.daily.title} subtitle={text.daily.intro}>
        <StackedColumns
          columns={dailyColumns(stats.daily, dayName)}
          series={[
            { key: 'photos', label: text.daily.photos, color: 'chart-1' },
            { key: 'clips', label: text.daily.clips, color: 'chart-2' },
          ]}
          label={text.daily.label(
            stats.daily.length,
            formats.number(stats.activity.photos),
            formats.number(stats.activity.clips),
            busiest === null ? null : dayName(busiest.day),
          )}
          formatValue={formats.number}
        />
      </Card>
      <div className={styles['pair']}>
        <Card as="h3" title={text.heat.title} subtitle={text.heat.intro}>
          <Heatmap
            rowLabels={weekdays}
            columnLabels={hourLabels()}
            values={grid}
            label={heatLabel}
            lessLabel={text.heat.less}
            moreLabel={text.heat.more}
            tooltip={(row, column, value) =>
              text.heat.tip(longWeekdays[row] ?? '', column, formats.decimal(value))
            }
          />
        </Card>
        <Card as="h3" title={text.load.title} subtitle={text.load.intro}>
          <StatTiles>
            <StatTile
              label={text.load.peak}
              value={formats.number(stats.load.peakPerMinute)}
              unit={text.load.peakUnit}
              hint={peakAt ?? text.load.peakNone}
            />
            <StatTile
              label={text.load.busy}
              value={formats.number(stats.load.busy)}
              hint={text.load.busyHint}
            />
            <StatTile
              label={text.load.tooLarge}
              value={formats.number(stats.load.tooLarge)}
              hint={text.load.tooLargeHint}
            />
            <StatTile
              label={text.load.quota}
              value={formats.number(stats.load.quotaReached)}
              hint={text.load.quotaHint}
            />
          </StatTiles>
        </Card>
      </div>
      <div className={styles['pair']}>
        <Card as="h3" title={text.origin.title} subtitle={text.origin.intro}>
          <div className={styles['stack']}>
            <Bars
              rows={[
                { key: 'app', label: text.origin.app, value: stats.origin.app },
                { key: 'channel', label: text.origin.channel, value: stats.origin.channel },
                { key: 'host', label: text.origin.host, value: stats.origin.host },
              ]}
            />
            <div className={styles['panel']}>
              <h4 className={styles['panelTitle']}>{text.fate.title}</h4>
              <Bars
                rows={[
                  { key: 'published', label: text.fate.published, value: stats.fate.published },
                  { key: 'pending', label: text.fate.pending, value: stats.fate.pending },
                  { key: 'rejected', label: text.fate.rejected, value: stats.fate.rejected },
                  { key: 'hidden', label: text.fate.hidden, value: stats.fate.hidden },
                  { key: 'takenDown', label: text.fate.takenDown, value: stats.fate.takenDown },
                ]}
              />
              <p className={styles['note']}>
                {text.fate.moderation(
                  formats.number(stats.moderation.manual),
                  formats.number(stats.moderation.auto),
                )}
              </p>
            </div>
          </div>
        </Card>
        <Card as="h3" title={text.sizes.title} subtitle={text.sizes.intro}>
          <div className={styles['stack']}>
            <Bars hideShare rows={sizeRows(stats.sizes.photos, formats, text.sizes)} />
            <div className={styles['panel']}>
              <h4 className={styles['panelTitle']}>{text.sizes.byGuests}</h4>
              <Bars hideShare rows={sizeRows(stats.sizes.guests, formats, text.sizes)} />
              {small === null ? null : (
                <p className={styles['note']}>{text.sizes.small(formats.percent(small))}</p>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}

const sizeRows = (
  buckets: readonly { readonly bucket: string; readonly events: number }[],
  formats: Formats,
  text: InstanceText['sizes'],
): BarRow[] => {
  return buckets.map(({ bucket, events }) => {
    const bounds = bucketBounds(bucket)
    const label =
      bounds === null
        ? bucket
        : bounds.to === null
          ? text.atLeast(formats.number(bounds.from))
          : text.range(formats.number(bounds.from), formats.number(bounds.to))
    return { key: bucket, label, value: events }
  })
}

/** Monday first, as the heatmap's rows are. 14 December 2026 is a Monday. */
const weekdayNames = (locale: Locale, width: 'short' | 'long'): string[] =>
  Array.from({ length: 7 }, (_, day) =>
    capitalized(
      new Date(Date.UTC(2026, 11, 14 + day)).toLocaleDateString(locale, {
        weekday: width,
        timeZone: 'UTC',
      }),
      locale,
    ),
  )

const languageBars = (counts: StatsLocaleCounts, locale: Locale): BarRow[] => {
  const names = new Intl.DisplayNames([locale], { type: 'language' })
  return languageRows(counts).map((row) => ({
    key: row.key,
    label: capitalized(names.of(row.key) ?? row.key, locale),
    value: row.value,
  }))
}

/** The bars of one language count, or the sentence that there is nothing to count. */
function LanguageList({ counts }: { readonly counts: StatsLocaleCounts }) {
  const text = useTranslationsStats()
  const { locale } = useFormats()
  const rows = languageBars(counts, locale)
  return rows.length === 0 ? <p className={styles['note']}>{text.noData}</p> : <Bars rows={rows} />
}

function Languages({ stats }: { readonly stats: SiteStatsDto }) {
  const text = useTranslationsStats().languages
  const formats = useFormats()
  const { locale } = formats
  const names = new Intl.DisplayNames([locale], { type: 'language' })
  const { languages } = stats
  const callout = calloutLanguage(languages)
  const pair = callout === null ? null : guestsAgainstHosts(languages, callout)

  const placeholder: BarRow[] = STATS_LOCALES.map((key: StatsLocale) => ({
    key,
    label: capitalized(names.of(key) ?? key, locale),
    value: 1,
  }))

  return (
    <div className={styles['stack']}>
      <div className={styles['pair']}>
        <div className={styles['panel']}>
          <h3 className={styles['panelTitle']}>{text.hosts.title}</h3>
          <LanguageList counts={languages.hosts} />
          <p className={styles['note']}>{text.hosts.hint}</p>
        </div>
        <div className={styles['panel']}>
          <h3 className={styles['panelTitle']}>{text.invitations.title}</h3>
          <LanguageList counts={languages.invitations} />
          <p className={styles['note']}>{text.invitations.hint}</p>
        </div>
        <div className={styles['panel']}>
          <h3 className={styles['panelTitle']}>{text.guests.title}</h3>
          {languages.guests === null ? (
            <>
              <div aria-hidden="true">
                <Bars hatched hideShare rows={placeholder} formatValue={() => '–'} />
              </div>
              <p className={styles['note']} role="status">
                {text.guests.notCounted}
              </p>
            </>
          ) : (
            <>
              <LanguageList counts={languages.guests} />
              <p className={styles['note']}>{text.guests.hint}</p>
            </>
          )}
        </div>
      </div>
      {callout === null || pair === null ? null : (
        <p className={styles['callout']}>
          {text.callout(
            formats.percent(pair.guestShare),
            names.of(callout) ?? callout,
            pair.hosts,
            pair.hostsTotal,
          )}
        </p>
      )}
    </div>
  )
}

function Evenings({ stats }: { readonly stats: SiteStatsDto }) {
  const text = useTranslationsStats().evenings
  const kinds = useTranslations().upload.reactionKinds
  const formats = useFormats()
  const e = stats.evenings
  const reactionRows: BarRow[] = (['love', 'laugh', 'cheers', 'wow', 'clap'] as const).map(
    (kind) => ({
      key: kind,
      label: kinds[kind],
      value: e.reactionsByKind[kind],
    }),
  )

  return (
    <div className={styles['stack']}>
      <div className={styles['pair']}>
        <div className={styles['panel']}>
          <h3 className={styles['panelTitle']}>{text.reactions}</h3>
          <Bars rows={reactionRows} />
        </div>
        <div className={styles['panel']}>
          <h3 className={styles['panelTitle']}>{text.missions}</h3>
          <Bars
            hideShare
            rows={[
              { key: 'with', label: text.withMissions, value: e.withMissions },
              { key: 'without', label: text.withoutMissions, value: e.withoutMissions },
            ]}
          />
          <p className={styles['note']}>{text.missionsHint(e.missionPhotos)}</p>
        </div>
        <div className={styles['panel']}>
          <h3 className={styles['panelTitle']}>{text.guestbook}</h3>
          <Bars
            hideShare
            rows={[
              { key: 'words', label: text.words, value: e.guestbookWords },
              { key: 'voices', label: text.voices, value: e.guestbookVoices },
            ]}
          />
          <p className={styles['note']}>{text.guestbookHint(e.eventsWithWords)}</p>
        </div>
      </div>
      <StatTiles>
        <StatTile
          label={text.invitations}
          value={formats.number(e.invitationsOpen)}
          hint={text.invitationsHint}
        />
        <StatTile
          label={text.replies}
          value={formats.number(e.rsvpYes + e.rsvpNo)}
          hint={text.repliesHint(formats.number(e.rsvpYes), formats.number(e.rsvpNo), e.households)}
        />
        <StatTile
          label={text.announcements}
          value={formats.number(e.announcements)}
          hint={text.announcementsHint}
        />
        <StatTile
          label={text.remote}
          value={formats.number(e.remoteEvents)}
          hint={text.remoteHint}
        />
      </StatTiles>
    </div>
  )
}

function Albums({ stats }: { readonly stats: SiteStatsDto }) {
  const text = useTranslationsStats().albums
  const formats = useFormats()
  const a = stats.albums
  return (
    <StatTiles>
      <StatTile
        label={text.shared}
        value={formats.number(a.activeShareLinks)}
        hint={text.sharedHint(formats.number(a.linkOpens))}
      />
      <StatTile
        label={text.archives}
        value={formats.number(a.archiveDownloads)}
        hint={text.archivesHint}
      />
      <StatTile
        label={text.books}
        value={formats.number(a.booksRequested)}
        hint={text.booksHint(formats.number(a.booksReady))}
      />
      <StatTile label={text.reels} value={formats.number(a.reelsReady)} hint={text.reelsHint} />
      <StatTile
        label={text.purgeHeld}
        value={formats.number(a.purgeHeld)}
        hint={text.purgeHeldHint}
      />
    </StatTiles>
  )
}

function Accounts({ stats }: { readonly stats: SiteStatsDto }) {
  const text = useTranslationsStats().accounts
  const formats = useFormats()
  const a = stats.accounts
  const rating = ratingOf(a.averageRating10)
  const signupRows: BarRow[] = SIGNUP_ORDER.map((status) => ({
    key: status,
    label: text.signupStatus[status],
    value: a.signups[status],
  }))

  return (
    <div className={styles['stack']}>
      <StatTiles>
        <StatTile
          label={text.clients}
          value={formats.number(a.clients)}
          hint={text.clientsHint(
            formats.number(a.clientsCreated),
            formats.number(a.clientsSuspended),
          )}
        />
        <StatTile
          label={text.accounts}
          value={formats.number(a.accounts)}
          hint={text.accountsHint(formats.number(a.accountsSeen))}
        />
        <StatTile
          label={text.events}
          value={formats.number(a.events)}
          hint={text.eventsHint(formats.number(a.eventsCreated), formats.number(a.eventsLive))}
        />
        <StatTile
          label={text.rating}
          value={rating === null ? '–' : formats.decimal(rating)}
          {...(rating === null ? {} : { unit: text.ratingOutOf })}
          hint={
            rating === null
              ? text.ratingNone
              : text.ratingHint(a.ratings, formats.number(a.feedbackNew))
          }
        />
        <StatTile
          label={text.secondFactor}
          value={formats.number(a.withSecondFactor)}
          hint={text.secondFactorHint}
        />
        <StatTile
          label={text.storage}
          value={formats.bytes(a.promisedBytes)}
          hint={text.storageHint(formats.bytes(a.usedBytes))}
        />
      </StatTiles>
      <div className={styles['pair']}>
        <div className={styles['panel']}>
          <h3 className={styles['panelTitle']}>{text.signups}</h3>
          <Bars rows={signupRows} />
        </div>
        <div className={styles['panel']}>
          <h3 className={styles['panelTitle']}>{text.signupLanguages}</h3>
          <LanguageList counts={stats.languages.signups} />
        </div>
      </div>
    </div>
  )
}
