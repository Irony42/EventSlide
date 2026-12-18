import type { SiteClientStats } from '../../../domain/site/clientStats'
import type { SiteClientStatsDto, SiteEventStatsDto } from './dto'

export const toSiteClientStatsDto = (stats: SiteClientStats): SiteClientStatsDto => ({
  totals: {
    photos: stats.totals.photos,
    hostPhotos: stats.totals.hostPhotos,
    clips: stats.totals.clips,
    hostClips: stats.totals.hostClips,
    clipDurationMs: stats.totals.clipDurationMs,
    guests: stats.totals.guests,
    telegramGuests: stats.totals.telegramGuests,
    senders: stats.totals.senders,
    reactions: stats.totals.reactions,
    guestLocales: stats.totals.guestLocales === null ? null : { ...stats.totals.guestLocales },
  },
  events: stats.events.map((row): SiteEventStatsDto => ({
    eventId: row.eventId,
    clips: row.clips,
    guests: row.guests,
    senders: row.senders,
    reactions: row.reactions,
    peakPerMinute: row.peakPerMinute,
    invitationLanguage: row.invitationLanguage,
    rhythmStart: row.rhythmStart === null ? null : row.rhythmStart.toISOString(),
    rhythm: [...row.rhythm],
  })),
})
