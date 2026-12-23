import { describe, expect, it } from 'vitest'
import { can, EVENT_ROLES, type EventCapability } from '../domain/events/eventRole'
import { mountedRoutes } from '../interface/http/testing/routeTable'
import { buildServerHarness } from '../interface/http/testing/serverHarness'

/**
 * The sweep of the event roles (ADR 0028): every route mounted under an event is read off the real
 * routers, with the capability its guard declares (`requireCapability` tags its handler), and put
 * against a table written here by hand. A new host route without a guard, or with a different one,
 * turns this red until somebody has decided what a co-host and a moderator may do there.
 */

const UNDER_EVENT = '/api/events/:eventSlug'

const routeName = (route: { method: string; path: string; mount: string }): string => {
  const full = route.path.startsWith('/api')
    ? route.path
    : route.mount.replace(/\/$/, '') + route.path
  return `${route.method.toUpperCase()} ${full}`
}

const swept = mountedRoutes(buildServerHarness().app)
  .map((route) => ({ name: routeName(route), capability: route.capability }))
  .filter((route) => route.name.includes(UNDER_EVENT))

/** Guest, device-cookie and public routes: they never meet a host's role, so they carry no capability. */
const NOT_A_HOST_ROUTE: readonly string[] = [
  'GET /api/events/:eventSlug/feed/stream',
  'GET /api/events/:eventSlug/wall',
  'POST /api/events/:eventSlug/photos',
  'GET /api/events/:eventSlug/photos/mine',
  'GET /api/events/:eventSlug/missions/mine',
  'DELETE /api/events/:eventSlug/photos/:photoId',
  'PATCH /api/events/:eventSlug/photos/:photoId/caption',
  'PATCH /api/events/:eventSlug/guests/:guestId',
  'DELETE /api/events/:eventSlug/guests/me',
  'GET /api/events/:eventSlug/photos/:photoId/save',
  'POST /api/events/:eventSlug/photos/:photoId/reactions',
  'DELETE /api/events/:eventSlug/photos/:photoId/reactions/:kind',
  'GET /api/events/:eventSlug/photos/:photoId/reactions',
  'POST /api/events/:eventSlug/clips',
  'GET /api/events/:eventSlug/clips/:clipJobId',
  'GET /api/events/:eventSlug/privacy-notice',
  'POST /api/events/:eventSlug/privacy-notice/acknowledgement',
  'POST /api/events/:eventSlug/guestbook',
  'GET /api/events/:eventSlug/guestbook/mine',
  'DELETE /api/events/:eventSlug/guestbook/:entryId',
  'POST /api/events/:eventSlug/guestbook/voice',
  'GET /api/events/:eventSlug/photos/:photoId/:variant',
  'GET /api/events/:eventSlug/venue-photo/:hash',
  'GET /api/events/:eventSlug/logo/:hash',
  'GET /api/events/:eventSlug/stream',
]

/** Every host route that asks for something other than `moderate` or `manageEvent`: the owner-only doors, and the shared ones. */
const SPECIAL: Readonly<Record<string, EventCapability>> = {
  'POST /api/events/:eventSlug/join-code': 'rotateJoinCode',
  'DELETE /api/events/:eventSlug': 'deleteEvent',
  'POST /api/events/:eventSlug/duplicate': 'duplicateEvent',
  'GET /api/events/:eventSlug/moderators': 'inviteModerators',
  'POST /api/events/:eventSlug/moderators': 'inviteModerators',
  'GET /api/events/:eventSlug/moderators/invitations': 'inviteModerators',
  'DELETE /api/events/:eventSlug/moderators/invitations/:invitationId': 'inviteModerators',
  'DELETE /api/events/:eventSlug/moderators/:userId': 'inviteModerators',
  'PATCH /api/events/:eventSlug/moderators/:userId': 'manageCohosts',
}

/** Routes a moderator may use (`moderate`); everything else tagged `manageEvent` is for hosts. */
const MODERATE: readonly string[] = [
  'GET /api/events/:eventSlug/guestbook',
  'PATCH /api/events/:eventSlug/guestbook/:entryId/status',
  'GET /api/events/:eventSlug/guestbook/:entryId/voice',
  'POST /api/events/:eventSlug/guestbook/voice/keep-pending',
  'GET /api/events/:eventSlug/album.zip',
  'GET /api/events/:eventSlug/moderation',
  'GET /api/events/:eventSlug/photos',
  'PATCH /api/events/:eventSlug/photos/:photoId/status',
  'POST /api/events/:eventSlug/moderation/bulk',
  'DELETE /api/events/:eventSlug/photos/:photoId',
  'GET /api/events/:eventSlug/top-photos',
  'PUT /api/events/:eventSlug/photos/:photoId/highlight',
  'DELETE /api/events/:eventSlug/photos/:photoId/highlight',
  'POST /api/events/:eventSlug/highlights/preselect',
  'GET /api/events/:eventSlug/highlights',
  'POST /api/events/:eventSlug/highlights/reel',
  'GET /api/events/:eventSlug/highlights/reel.mp4',
  'GET /api/events/:eventSlug/best-of.zip',
  'POST /api/events/:eventSlug/book',
  'GET /api/events/:eventSlug/book',
  'GET /api/events/:eventSlug/book/preview',
  'GET /api/events/:eventSlug/book.pdf',
  'GET /api/events/:eventSlug/book-print.pdf',
  'GET /api/events/:eventSlug/book-cover.pdf',
  'DELETE /api/events/:eventSlug/book',
  'POST /api/events/:eventSlug/book/draft',
  'GET /api/events/:eventSlug/book/draft',
  'GET /api/events/:eventSlug/book/draft/preview',
  'POST /api/events/:eventSlug/book/draft/edits',
  'PUT /api/events/:eventSlug/book/draft/options',
  'DELETE /api/events/:eventSlug/book/draft',
  'POST /api/events/:eventSlug/export',
  'GET /api/events/:eventSlug/export',
  'GET /api/events/:eventSlug/export.zip',
  'GET /api/events/:eventSlug/missions',
  'GET /api/events/:eventSlug/challenge',
  'POST /api/events/:eventSlug/challenge',
  'DELETE /api/events/:eventSlug/challenge',
  'GET /api/events/:eventSlug/announcements',
  'POST /api/events/:eventSlug/announcements',
  'PATCH /api/events/:eventSlug/announcements/:announcementId',
  'POST /api/events/:eventSlug/announcements/:announcementId/launch',
  'POST /api/events/:eventSlug/announcements/:announcementId/end',
  'DELETE /api/events/:eventSlug/announcements/:announcementId',
  'GET /api/events/:eventSlug/wall-remote',
  'PUT /api/events/:eventSlug/wall-remote/pause',
  'DELETE /api/events/:eventSlug/wall-remote/pause',
  'DELETE /api/events/:eventSlug/wall-remote/featured',
  'PUT /api/events/:eventSlug/wall-remote/qr',
  'DELETE /api/events/:eventSlug/wall-remote/qr',
  'PUT /api/events/:eventSlug/wall-remote/moment',
  'DELETE /api/events/:eventSlug/wall-remote/moment',
  'PUT /api/events/:eventSlug/wall-remote/featured',
  'GET /api/events/:eventSlug/preparation',
  'POST /api/events/:eventSlug/preparation/ack',
  'DELETE /api/events/:eventSlug/preparation/ack/:key',
  'PUT /api/events/:eventSlug/preparation/dismiss',
  'DELETE /api/events/:eventSlug/preparation/dismiss',
  'POST /api/events/:eventSlug/preparation/test',
  'DELETE /api/events/:eventSlug/preparation/test',
  'DELETE /api/events/:eventSlug/push-subscription',
  'GET /api/events/:eventSlug/channels',
  'GET /api/events/:eventSlug',
  'POST /api/events/:eventSlug/reveal',
  'GET /api/events/:eventSlug/guests',
  'GET /api/events/:eventSlug/stats',
  'POST /api/events/:eventSlug/guests/:guestId/revoke',
  'GET /api/events/:eventSlug/moderation/stream',
]

const MANAGE: readonly string[] = [
  'POST /api/events/:eventSlug/guestbook/voice/open',
  'GET /api/events/:eventSlug/share-link',
  'GET /api/events/:eventSlug/share-link/mail',
  'POST /api/events/:eventSlug/share-link',
  'DELETE /api/events/:eventSlug/share-link',
  'POST /api/events/:eventSlug/missions',
  'PATCH /api/events/:eventSlug/missions/:missionId',
  'DELETE /api/events/:eventSlug/missions/:missionId',
  'GET /api/events/:eventSlug/menu',
  'PUT /api/events/:eventSlug/menu',
  'GET /api/events/:eventSlug/guest-invite',
  'PUT /api/events/:eventSlug/guest-invite',
  'POST /api/events/:eventSlug/guest-invite/enable',
  'POST /api/events/:eventSlug/guest-invite/disable',
  'POST /api/events/:eventSlug/guest-invite/rotate',
  'GET /api/events/:eventSlug/guest-invite/cancellation',
  'POST /api/events/:eventSlug/guest-invite/cancel',
  'POST /api/events/:eventSlug/guest-invite/restore',
  'GET /api/events/:eventSlug/rsvp-form',
  'PUT /api/events/:eventSlug/rsvp-form',
  'PUT /api/events/:eventSlug/rsvp-digest',
  'POST /api/events/:eventSlug/rsvp-form/close',
  'POST /api/events/:eventSlug/rsvp-form/reopen',
  'GET /api/events/:eventSlug/rsvps',
  'POST /api/events/:eventSlug/rsvps',
  'POST /api/events/:eventSlug/rsvps/seen',
  'GET /api/events/:eventSlug/rsvps/export',
  'GET /api/events/:eventSlug/households',
  'POST /api/events/:eventSlug/households',
  'POST /api/events/:eventSlug/households/import',
  'PUT /api/events/:eventSlug/households/:householdId',
  'DELETE /api/events/:eventSlug/households/:householdId',
  'POST /api/events/:eventSlug/households/:householdId/rotate',
  'POST /api/events/:eventSlug/households/:householdId/reminded',
  'POST /api/events/:eventSlug/rsvps/:rsvpId/household',
  'PUT /api/events/:eventSlug/rsvps/:rsvpId',
  'DELETE /api/events/:eventSlug/rsvps/:rsvpId',
  'POST /api/events/:eventSlug/push-subscription',
  'DELETE /api/events/:eventSlug/channels/:bindingId',
  'PATCH /api/events/:eventSlug',
  'PATCH /api/events/:eventSlug/settings',
  'PATCH /api/events/:eventSlug/date',
  'GET /api/events/:eventSlug/date/notice',
  'POST /api/events/:eventSlug/status',
  'PATCH /api/events/:eventSlug/schedule',
  'PUT /api/events/:eventSlug/venue-photo',
  'DELETE /api/events/:eventSlug/venue-photo',
  'PUT /api/events/:eventSlug/logo',
  'DELETE /api/events/:eventSlug/logo',
]

const namesOf = (capability: EventCapability): string[] =>
  swept
    .filter((route) => route.capability === capability)
    .map((route) => route.name)
    .sort()

describe('the event roles, swept over every mounted route', () => {
  it('finds the routes it is meant to sweep', () => {
    expect(swept.length).toBeGreaterThan(100)
  })

  it('leaves untagged only the guest and public routes written down above', () => {
    const untagged = swept.filter((route) => route.capability === null).map((route) => route.name)

    expect(untagged.sort()).toEqual([...NOT_A_HOST_ROUTE].sort())
  })

  it('gives every capability other than moderate and manageEvent to the route written for it', () => {
    const special = Object.fromEntries(
      swept
        .filter((route) => route.capability !== null)
        .filter((route) => route.capability !== 'moderate' && route.capability !== 'manageEvent')
        .map((route) => [route.name, route.capability]),
    )

    expect(special).toEqual(SPECIAL)
  })

  it('lets a moderator reach exactly the moderate routes', () => {
    expect(namesOf('moderate')).toEqual([...MODERATE].sort())
  })

  it('keeps the routes of the host console to owner and co-host', () => {
    expect(namesOf('manageEvent')).toEqual([...MANAGE].sort())
  })

  it('refuses a co-host exactly the owner-only routes, and a moderator every route but moderate', () => {
    const tagged = swept.filter((route) => route.capability !== null)
    const refusedToCohost = tagged
      .filter((route) => !can('cohost', route.capability as EventCapability))
      .map((route) => route.name)
    const refusedToModerator = tagged
      .filter((route) => !can('moderator', route.capability as EventCapability))
      .map((route) => route.name)

    expect(refusedToCohost.sort()).toEqual(
      [
        'POST /api/events/:eventSlug/join-code',
        'DELETE /api/events/:eventSlug',
        'POST /api/events/:eventSlug/duplicate',
        'PATCH /api/events/:eventSlug/moderators/:userId',
      ].sort(),
    )
    expect(refusedToModerator.sort()).toEqual([...MANAGE, ...Object.keys(SPECIAL)].sort())
    expect(EVENT_ROLES).toEqual(['owner', 'cohost', 'moderator'])
  })
})
