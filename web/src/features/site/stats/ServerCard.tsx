import { Badge, type BadgeTone } from '../../../design-system/components/Badge'
import { Card } from '../../../design-system/components/Card'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import type { SiteServerDto } from '../../../lib/api/dto'
import { formatBytes, formatDateTime } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { DiagnosticCard } from '../components/DiagnosticCard'
import { LineChart, Meter, StatTile, StatTiles, niceCeiling, type LinePoint } from './charts'
import {
  dayText,
  durationText,
  loadText,
  loopPeak,
  millisecondsText,
  momentText,
  NBSP,
  percentOf,
} from './serverFigures'
import { OpenWalls } from './OpenWalls'
import { StartedAgo } from './Ticking'
import type { ServerReading } from './useServerReading'
import styles from './ServerCard.module.css'

const HEALTH_TONE: Readonly<Record<SiteServerDto['health'], BadgeTone>> = {
  ok: 'success',
  watch: 'warning',
  alert: 'danger',
}

/**
 * The server part of the Statistics page (spec 44): one word for the box, the room on the disks, the
 * memory, the load, what is busy right now, the services and two 24-hour curves.
 *
 * Surface: the operator's laptop. **Sizes, counts and durations only**: the answer holds no path, host
 * name or address (the only free text is the two version strings and the client of an open wall), so none
 * can be on screen. A box
 * cannot see its backups, its reverse proxy or its certificates; the host's own alerts cover them.
 */
export function ServerCard({ reading }: { readonly reading: ServerReading }) {
  const t = useTranslations()
  const { server, paused } = reading
  const text = t.siteStats.server

  return (
    <>
      <Card as="h2" title={text.title} subtitle={text.intro}>
        {server.loading && server.data === null ? <Pending label={t.app.loading} /> : null}
        {server.data === null && server.error !== null ? (
          <LoadFailure message={server.error} onRetry={server.reload} as="h3" />
        ) : null}
        {server.data === null ? null : (
          <div className={styles['body']}>
            {server.error === null ? null : <p role="alert">{text.refreshFailed}</p>}
            {paused ? <p role="status">{text.paused}</p> : null}
            <Overview server={server.data} />
            <Gauges server={server.data} />
            <Details server={server.data} />
            <Now server={server.data} />
            <Services server={server.data} />
            <p className={styles['note']}>{text.resetNote}</p>
          </div>
        )}
      </Card>
      {server.data === null ? null : (
        <div className={styles['charts']}>
          <MemoryChart server={server.data} />
          <LoadChart server={server.data} />
        </div>
      )}
      {/* The box's checks, with what each missing one breaks and what to set. */}
      <DiagnosticCard />
    </>
  )
}

function Overview({ server }: { readonly server: SiteServerDto }) {
  const t = useTranslations()
  const text = t.siteStats.server
  const { locale } = useLocale()
  const started = formatDateTime(server.identity.appStartedAt, locale)
  return (
    <div className={styles['overview']}>
      <Badge tone={HEALTH_TONE[server.health]}>{text.health[server.health]}</Badge>
      <dl className={styles['facts']}>
        <div>
          <dt>{text.version}</dt>
          <dd>EventSlide {server.identity.appVersion}</dd>
        </div>
        <div>
          <dt>{text.node}</dt>
          <dd>{server.identity.nodeVersion}</dd>
        </div>
        <div>
          <dt>{text.started}</dt>
          <dd>
            <StartedAgo startedAt={server.identity.appStartedAt} />
            {started === null ? null : <span className={styles['muted']}> ({started})</span>}
          </dd>
        </div>
        <div>
          <dt>{text.machineUp}</dt>
          <dd>{text.machineUpSince(durationText(server.identity.machineUptimeSeconds, text))}</dd>
        </div>
        <div>
          <dt>{text.cores}</dt>
          <dd>{server.identity.cores}</dd>
        </div>
      </dl>
    </div>
  )
}

function Gauges({ server }: { readonly server: SiteServerDto }) {
  const t = useTranslations()
  const text = t.siteStats.server
  const { locale } = useLocale()
  const media = server.disk.media
  const trend: readonly LinePoint[] = server.diskTrend.days.map((day) => ({
    x: Date.parse(day.at),
    y: day.usedBytes,
  }))
  const memoryPoints = memoryOf(server)
  const loadPoints = loadOf(server)
  const limit = server.memory.appLimitBytes

  return (
    <StatTiles wide>
      <StatTile
        label={text.disk.title}
        value={media === null ? text.unreadable : formatBytes(media.freeBytes, locale)}
        unit={media === null ? undefined : text.disk.free}
        hint={
          media === null
            ? undefined
            : [
                text.disk.used(
                  formatBytes(media.totalBytes - media.freeBytes, locale),
                  formatBytes(media.totalBytes, locale),
                ),
                server.diskTrend.growthBytesPerDay > 0
                  ? text.disk.growth(formatBytes(server.diskTrend.growthBytesPerDay, locale))
                  : null,
                server.diskTrend.daysToFull === null
                  ? null
                  : text.disk.full(server.diskTrend.daysToFull),
              ]
                .filter((part) => part !== null)
                .join(' · ')
        }
      >
        {media === null ? null : (
          <Meter
            used={media.totalBytes - media.freeBytes}
            total={media.totalBytes}
            label={text.disk.title}
            valueText={text.disk.used(
              formatBytes(media.totalBytes - media.freeBytes, locale),
              formatBytes(media.totalBytes, locale),
            )}
            title={`${percentOf(media.totalBytes - media.freeBytes, media.totalBytes)}${NBSP}%`}
          />
        )}
        {trend.length > 1 ? (
          <LineChart
            compact
            points={trend}
            label={text.disk.trendLabel}
            formatY={(value) => formatBytes(value, locale)}
            formatX={(x) => dayText(x, locale)}
          />
        ) : (
          <span className={styles['note']}>{text.disk.noTrend}</span>
        )}
      </StatTile>

      <StatTile
        label={text.memory.title}
        value={formatBytes(server.memory.appBytes, locale)}
        unit={limit === null ? text.memory.noLimit : text.memory.of(formatBytes(limit, locale))}
        hint={`${limit === null ? text.memory.process : text.memory.container} · ${text.memory.detail(formatBytes(server.memory.heapBytes, locale))}`}
      >
        {limit === null ? null : (
          <Meter
            used={server.memory.appBytes}
            total={limit}
            label={text.memory.title}
            valueText={`${formatBytes(server.memory.appBytes, locale)} ${text.memory.of(formatBytes(limit, locale))}`}
          />
        )}
        <LineChart
          compact
          points={memoryPoints}
          label={text.memory.curveLabel}
          {...(limit === null ? {} : { max: limit })}
          color="chart-1"
          formatY={(value) => formatBytes(value, locale)}
          formatX={(x) => momentText(x, locale)}
        />
      </StatTile>

      <StatTile
        label={text.cpu.title}
        value={loadText(server.cpu.load1x100, locale)}
        unit={text.cpu.unit(server.identity.cores)}
        hint={text.cpu.averages(
          loadText(server.cpu.load5x100, locale),
          loadText(server.cpu.load15x100, locale),
        )}
      >
        <Meter
          used={server.cpu.load1x100}
          total={server.identity.cores * 100}
          label={text.cpu.title}
          valueText={`${loadText(server.cpu.load1x100, locale)} ${text.cpu.unit(server.identity.cores)}`}
        />
        <LineChart
          compact
          points={loadPoints}
          label={text.cpu.curveLabel}
          max={Math.max(
            server.identity.cores,
            niceCeiling(Math.max(0, ...loadPoints.map((p) => p.y))),
          )}
          color="chart-2"
          formatY={(value) => loadText(value * 100, locale)}
          formatX={(x) => momentText(x, locale)}
        />
      </StatTile>

      <StatTile
        label={text.machine.title}
        value={formatBytes(server.memory.machineFreeBytes, locale)}
        unit={text.machine.free(formatBytes(server.memory.machineTotalBytes, locale))}
        hint={text.machine.hint}
      >
        <Meter
          used={server.memory.machineTotalBytes - server.memory.machineFreeBytes}
          total={server.memory.machineTotalBytes}
          label={text.machine.title}
          valueText={`${formatBytes(server.memory.machineFreeBytes, locale)} ${text.machine.free(formatBytes(server.memory.machineTotalBytes, locale))}`}
        />
      </StatTile>
    </StatTiles>
  )
}

function Details({ server }: { readonly server: SiteServerDto }) {
  const t = useTranslations()
  const text = t.siteStats.server
  const { locale } = useLocale()
  const last =
    server.http.lastServerErrorAt === null
      ? null
      : formatDateTime(server.http.lastServerErrorAt, locale)
  const loopPoints: readonly LinePoint[] = server.history.map((point) => ({
    x: Date.parse(point.at),
    y: point.loopP99Ms,
  }))

  return (
    <StatTiles>
      <StatTile
        label={text.loop.title}
        value={millisecondsText(server.loop.p99Ms, locale)}
        hint={text.loop.hint(millisecondsText(loopPeak(server), locale))}
      >
        {loopPoints.length > 1 ? (
          <LineChart
            compact
            points={loopPoints}
            label={text.loop.curveLabel}
            formatY={(value) => millisecondsText(value, locale)}
            formatX={(x) => momentText(x, locale)}
          />
        ) : null}
      </StatTile>
      <StatTile
        label={text.database.title}
        value={
          server.database === null
            ? text.unreadable
            : formatBytes(server.database.fileBytes, locale)
        }
        hint={
          server.database === null
            ? undefined
            : `${text.database.hint(formatBytes(server.database.walBytes, locale))} · ${
                server.disk.database?.sameDiskAsMedia === false
                  ? text.database.otherDisk
                  : text.database.sameDisk
              }`
        }
      />
      <StatTile
        label={text.temp.title}
        value={server.temp === null ? text.temp.shared : formatBytes(server.temp.usedBytes, locale)}
        hint={
          server.temp === null
            ? text.temp.sharedHint
            : text.temp.hint(formatBytes(server.temp.totalBytes, locale))
        }
      />
      <StatTile
        label={text.errors.title}
        value={server.http.serverErrors24h.toLocaleString(locale)}
        hint={text.errors.hint(last)}
      />
      <StatTile
        label={text.response.title}
        value={millisecondsText(server.http.medianMs, locale)}
        hint={text.response.hint(millisecondsText(server.http.p95Ms, locale))}
      />
      <StatTile
        label={text.reserve.title}
        value={server.signupReserve.allows ? '✓' : '!'}
        hint={(server.signupReserve.allows ? text.reserve.allows : text.reserve.blocks)(
          formatBytes(server.signupReserve.requiredBytes, locale),
          server.disk.media === null
            ? text.unreadable
            : formatBytes(server.disk.media.freeBytes, locale),
        )}
      />
    </StatTiles>
  )
}

function Now({ server }: { readonly server: SiteServerDto }) {
  const t = useTranslations()
  const text = t.siteStats.server
  const { locale } = useLocale()
  const now = server.now
  const averageClip =
    now.clips.averageSeconds === null ? null : durationText(now.clips.averageSeconds, text)
  return (
    <>
      <h3 className={styles['heading']}>{text.nowTitle}</h3>
      <StatTiles>
        <StatTile
          label={text.uploads.title}
          value={(now.uploads.photosInFlight + now.uploads.clipsInFlight).toLocaleString(locale)}
          unit={text.uploads.places(now.uploads.photosMax)}
          hint={text.uploads.hint(now.uploads.clipsInFlight, now.uploads.clipsMax)}
        >
          <Meter
            used={now.uploads.photosInFlight}
            total={now.uploads.photosMax}
            label={text.uploads.title}
            valueText={`${now.uploads.photosInFlight} ${text.uploads.places(now.uploads.photosMax)}`}
          />
        </StatTile>
        <StatTile
          label={text.processing.title}
          value={now.photoProcessing.running.toLocaleString(locale)}
          unit={`/ ${now.photoProcessing.limit}`}
          hint={text.processing.hint(now.photoProcessing.waiting)}
        >
          <Meter
            used={now.photoProcessing.running}
            total={now.photoProcessing.limit}
            label={text.processing.title}
            valueText={`${now.photoProcessing.running} / ${now.photoProcessing.limit}`}
            warnAt={1.1}
          />
        </StatTile>
        <StatTile
          label={text.clips.title}
          value={now.clips.converting.toLocaleString(locale)}
          unit={now.clips.converting === 0 && now.clips.queued === 0 ? text.clips.idle : undefined}
          hint={text.clips.hint(now.clips.queued, averageClip, now.clips.failed24h)}
        />
        <StatTile
          label={text.walls.title}
          value={now.streams.wallScreens.toLocaleString(locale)}
          hint={text.walls.hint}
        />
        <StatTile
          label={text.phones.title}
          value={Math.max(0, now.streams.open - now.streams.wallScreens).toLocaleString(locale)}
          hint={text.phones.hint}
        />
        <StatTile
          label={text.live.title}
          value={now.liveEvents.toLocaleString(locale)}
          hint={text.live.hint}
        />
      </StatTiles>
      <OpenWalls walls={now.walls} />
    </>
  )
}

function Services({ server }: { readonly server: SiteServerDto }) {
  const t = useTranslations()
  const text = t.siteStats.server
  const { locale } = useLocale()
  const services = server.services
  return (
    <>
      <h3 className={styles['heading']}>{text.servicesTitle}</h3>
      <StatTiles>
        <StatTile
          label={text.mails.title}
          value={services.mailsToday.toLocaleString(locale)}
          unit={services.mailDailyCap === null ? undefined : text.mails.cap(services.mailDailyCap)}
          hint={text.mails.hint}
        >
          {services.mailDailyCap === null ? null : (
            <Meter
              used={services.mailsToday}
              total={services.mailDailyCap}
              label={text.mails.title}
              valueText={`${services.mailsToday} ${text.mails.cap(services.mailDailyCap)}`}
            />
          )}
        </StatTile>
        <StatTile
          label={text.push.title}
          value={services.pushSubscriptions.toLocaleString(locale)}
          hint={text.push.hint}
        />
        <StatTile
          label={text.telegram.title}
          value={services.telegramGroups.toLocaleString(locale)}
          hint={text.telegram.hint(services.telegramLate)}
        />
        <StatTile label={text.backups.title} value={text.backups.value} hint={text.backups.hint} />
      </StatTiles>
    </>
  )
}

/** The memory points of the last 24 hours. */
const memoryOf = (server: SiteServerDto): readonly LinePoint[] =>
  server.history.map((point) => ({ x: Date.parse(point.at), y: point.memoryBytes }))

/** The 1-minute load points of the last 24 hours, as a load (not times 100). */
const loadOf = (server: SiteServerDto): readonly LinePoint[] =>
  server.history.map((point) => ({ x: Date.parse(point.at), y: point.load1x100 / 100 }))

function MemoryChart({ server }: { readonly server: SiteServerDto }) {
  const t = useTranslations()
  const text = t.siteStats.server.memoryChart
  const { locale } = useLocale()
  const limit = server.memory.appLimitBytes
  return (
    <Card as="h2" title={text.title} subtitle={text.hint}>
      <LineChart
        points={memoryOf(server)}
        label={text.title}
        {...(limit === null ? {} : { max: limit })}
        color="chart-1"
        formatY={(value) => formatBytes(value, locale)}
        formatX={(x) => momentText(x, locale)}
      />
    </Card>
  )
}

function LoadChart({ server }: { readonly server: SiteServerDto }) {
  const t = useTranslations()
  const text = t.siteStats.server.loadChart
  const { locale } = useLocale()
  const points = loadOf(server)
  const ceiling = Math.max(
    server.identity.cores,
    niceCeiling(Math.max(0, ...points.map((p) => p.y))),
  )
  return (
    <Card as="h2" title={text.title} subtitle={text.hint}>
      <LineChart
        points={points}
        label={text.title}
        max={ceiling}
        color="chart-2"
        formatY={(value) => loadText(value * 100, locale)}
        formatX={(x) => momentText(x, locale)}
      />
    </Card>
  )
}
