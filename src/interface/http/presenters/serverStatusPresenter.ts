import type { ServerStatus } from '../../../domain/site/serverStatus'
import type { SiteServerDto } from './dto'

/** Field by field, so a property added to the status never reaches the wire without being named here. */
export const toSiteServerDto = (status: ServerStatus): SiteServerDto => ({
  health: status.health,
  identity: {
    appVersion: status.identity.appVersion,
    nodeVersion: status.identity.nodeVersion,
    appStartedAt: status.identity.appStartedAt.toISOString(),
    machineUptimeSeconds: status.identity.machineUptimeSeconds,
    cores: status.identity.cores,
  },
  disk: {
    media:
      status.disk.media === null
        ? null
        : { freeBytes: status.disk.media.freeBytes, totalBytes: status.disk.media.totalBytes },
    database:
      status.disk.database === null
        ? null
        : {
            freeBytes: status.disk.database.freeBytes,
            totalBytes: status.disk.database.totalBytes,
            sameDiskAsMedia: status.disk.database.sameDiskAsMedia,
          },
  },
  memory: {
    appBytes: status.memory.appBytes,
    appLimitBytes: status.memory.appLimitBytes,
    heapBytes: status.memory.heapBytes,
    rssBytes: status.memory.rssBytes,
    machineTotalBytes: status.memory.machineTotalBytes,
    machineFreeBytes: status.memory.machineFreeBytes,
  },
  cpu: {
    load1x100: status.cpu.load1x100,
    load5x100: status.cpu.load5x100,
    load15x100: status.cpu.load15x100,
  },
  loop: { p99Ms: status.loop.p99Ms, maxMs: status.loop.maxMs },
  database:
    status.database === null
      ? null
      : { fileBytes: status.database.fileBytes, walBytes: status.database.walBytes },
  temp:
    status.temp === null
      ? null
      : { usedBytes: status.temp.usedBytes, totalBytes: status.temp.totalBytes },
  http: {
    serverErrors24h: status.http.serverErrors24h,
    lastServerErrorAt: status.http.lastServerErrorAt?.toISOString() ?? null,
    medianMs: status.http.medianMs,
    p95Ms: status.http.p95Ms,
  },
  signupReserve: {
    requiredBytes: status.signupReserve.requiredBytes,
    allows: status.signupReserve.allows,
  },
  now: {
    uploads: { ...status.now.uploads },
    photoProcessing: { ...status.now.photoProcessing },
    clips: { ...status.now.clips },
    streams: { ...status.now.streams },
    walls: status.now.walls.map((wall) => ({
      eventId: wall.eventId,
      clientId: wall.clientId,
      clientName: wall.clientName,
      startsAt: wall.startsAt?.toISOString() ?? null,
      screens: wall.screens,
    })),
    liveEvents: status.now.liveEvents,
  },
  services: {
    mailsToday: status.services.mailsToday,
    mailDailyCap: status.services.mailDailyCap,
    pushSubscriptions: status.services.pushSubscriptions,
    telegramGroups: status.services.telegramGroups,
    telegramLate: status.services.telegramLate,
    checks: status.services.checks.map((check) => ({ id: check.id, state: check.state })),
  },
  history: status.history.map((point) => ({
    at: point.at.toISOString(),
    memoryBytes: point.memoryBytes,
    load1x100: point.load1x100,
    loopP99Ms: point.loopP99Ms,
  })),
  diskTrend: {
    days: status.diskTrend.days.map((day) => ({
      at: day.at.toISOString(),
      usedBytes: day.usedBytes,
      freeBytes: day.freeBytes,
    })),
    growthBytesPerDay: status.diskTrend.growthBytesPerDay,
    daysToFull: status.diskTrend.daysToFull,
  },
})
