import { describe, expect, it } from 'vitest'
import {
  joinUrl,
  mediaUrl,
  toClientAuditPageDto,
  toEventDto,
  toEventSummaryDto,
  toEventBrandDto,
  toCreatedGuestbookEntryDto,
  toCreatedGuestbookVoiceDto,
  toEventSettingsDto,
  toGuestbookEntryDto,
  toGuestbookQueueItemDto,
  toGuestDto,
  toGuestPhotoDto,
  toInvitationAcceptedDto,
  toInvitationIssuedDto,
  toInvitationPreviewDto,
  toModerationPhotoDto,
  toPublicEventDto,
  toBookPreviewDto,
  toSignedInUserDto,
  toUploadOutcomeDto,
  type PresenterContext,
  toEventThemeDto,
  venueGroundUrl,
} from './presenters'
import type { AuditRecord } from '../../../application/ports/auditLog'
import {
  AT,
  aGuest,
  aGuestbookEntry,
  aPhoto,
  aVoiceEntry,
  anEvent,
} from '../../../application/testing/builders'
import type { AuthenticatedUser } from '../../../application/usecases/auth/authenticateUser'
import { Event } from '../../../domain/events/event'
import { DEFAULT_EVENT_THEME } from '../../../domain/events/eventTheme'
import { ContentHash } from '../../../domain/photos/contentHash'
import { DomainError } from '../../../domain/shared/errors'
import { asClientId, asEventId, asUserId } from '../../../domain/shared/ids'

const context: PresenterContext = {
  publicUrl: 'https://photos.example.com',
  uploadLimits: { maxBytes: 25_000_000, maxFiles: 20 },
  clipLimits: { maxBytes: 80_000_000, maxSeconds: 15, supported: true },
}

describe('the invitation DTOs', () => {
  const NOW = new Date('2026-06-27T21:00:00.000Z')

  it('shows a link only when no mail went out', () => {
    const base = { invitationId: 'inv-1' as never, expiresAt: NOW }

    expect(toInvitationIssuedDto({ ...base, delivery: 'mail' })).toEqual({
      status: 'invited',
      expiresAt: NOW.toISOString(),
    })
    expect(
      toInvitationIssuedDto({ ...base, delivery: 'link', link: 'https://x.test/invite/t' }),
    ).toEqual({
      status: 'invited',
      expiresAt: NOW.toISOString(),
      link: 'https://x.test/invite/t',
    })
  })

  it('names the slug of an event and nothing of a client', () => {
    const event = {
      userId: 'user-1' as never,
      email: 'a@b.test',
      target: { kind: 'event', eventId: 'event-1' as never, role: 'moderator' },
      place: { kind: 'event', slug: 'camille', name: 'Camille' },
    } as const
    const client = {
      userId: 'user-1' as never,
      email: 'a@b.test',
      target: { kind: 'client', clientId: 'client-1' as never, role: 'owner' },
      place: { kind: 'client', name: 'Atelier' },
    } as const

    expect(toInvitationAcceptedDto(event)).toEqual({
      status: 'accepted',
      kind: 'event',
      role: 'moderator',
      targetName: 'Camille',
      eventSlug: 'camille',
    })
    expect(toInvitationAcceptedDto(client)).toEqual({
      status: 'accepted',
      kind: 'client',
      role: 'owner',
      targetName: 'Atelier',
      eventSlug: null,
    })
  })

  it('previews the purpose, the target and the end, as strings', () => {
    expect(
      toInvitationPreviewDto({
        kind: 'client',
        role: 'member',
        targetName: 'Atelier',
        expiresAt: NOW,
        terms: null,
      }),
    ).toEqual({
      kind: 'client',
      role: 'member',
      targetName: 'Atelier',
      expiresAt: NOW.toISOString(),
    })
  })

  it('adds the terms to the preview only when the box asks for them, so a self-hosted body is unchanged', () => {
    const preview = {
      kind: 'event' as const,
      role: 'moderator' as const,
      targetName: 'Camille',
      expiresAt: NOW,
    }

    expect(toInvitationPreviewDto({ ...preview, terms: null })).not.toHaveProperty('terms')
    expect(
      toInvitationPreviewDto({
        ...preview,
        terms: { url: 'https://hosted.example.org/legal/cgu', version: '2027-01' },
      }).terms,
    ).toEqual({ url: 'https://hosted.example.org/legal/cgu', version: '2027-01' })
  })
})

describe('joinUrl', () => {
  it('puts the code in the path, not a query parameter', () => {
    // 1.0 emitted `?partyname=` on the QR page and read `?party` on the upload page,
    // so every guest silently uploaded to the default event. A path segment cannot be
    // misspelled by one side without the route failing loudly.
    expect(joinUrl(context.publicUrl, 'H7K2QM')).toBe('https://photos.example.com/join/H7K2QM')
  })

  it('encodes a code that would otherwise change the path', () => {
    expect(joinUrl(context.publicUrl, 'A/B?C')).toBe('https://photos.example.com/join/A%2FB%3FC')
  })
})

describe('mediaUrl', () => {
  it('builds an event-scoped, variant-specific path', () => {
    expect(mediaUrl('mariage', 'photo-1', 'thumb')).toBe('/api/events/mariage/photos/photo-1/thumb')
  })

  it('encodes both the slug and the photo id', () => {
    expect(mediaUrl('a b', 'c/d', 'display')).toBe('/api/events/a%20b/photos/c%2Fd/display')
  })
})

describe('toPublicEventDto', () => {
  const event = anEvent({
    slug: 'mariage',
    name: 'Camille & Sacha',
    joinCode: 'H7K2QM',
    quotaBytes: 5_000_000_000,
    ownerId: 'host-1',
    settings: { allowCaptions: true, allowReactions: false, maxPhotosPerGuest: 30 },
  })

  it('tells a guest the name and what they are allowed to do', () => {
    expect(toPublicEventDto(event, context, true)).toEqual({
      slug: 'mariage',
      name: 'Camille & Sacha',
      allowCaptions: true,
      allowReactions: false,
      maxUploadBytes: 25_000_000,
      maxFilesPerUpload: 20,
      allowClips: true,
      allowGuestbook: true,
      guestbookMaxLength: 500,
      maxClipBytes: 80_000_000,
      maxClipSeconds: 15,
      // Not a permission like the two above: it is what the host's event looks like, and
      // the guest's phone is one of the three screens it looks like it on.
      theme: {
        accentHue: 305,
        fonts: 'sans',
        frame: 'soft',
        ambiance: 'eventslide',
        groundUrl: null,
      },
      brand: { welcomeMessage: null, logoUrl: null },
    })
  })

  it('puts the host’s own ambiance on the wire when the event wears it, and nothing otherwise', () => {
    const custom = { ground: 'dark', groundHue: 200, faces: 'cabaret' } as const
    const worn = anEvent({
      settings: {
        theme: {
          accentHue: 305,
          fonts: 'sans',
          frame: 'soft',
          ambiance: 'custom',
          custom,
        },
      },
    })

    expect(toPublicEventDto(worn, context, true).theme.custom).toEqual(custom)
    expect(toPublicEventDto(event, context, true).theme).not.toHaveProperty('custom')
  })

  it('carries the clip limits the upload will actually be judged against', () => {
    // Not decoration and not a duplicate of the assertion above: these are the numbers
    // the guest's picker refuses on, and a refusal that arrives *before* eighty
    // megabytes go up a venue's Wi-Fi is the whole reason they are on the wire. A
    // constant in the bundle would be a second copy of `MAX_CLIP_BYTES` that no
    // deployment's `.env` could move.
    const strict = toPublicEventDto(
      event,
      { ...context, clipLimits: { maxBytes: 40_000_000, maxSeconds: 8, supported: true } },
      true,
    )

    expect(strict.maxClipBytes).toBe(40_000_000)
    expect(strict.maxClipSeconds).toBe(8)
  })

  it('tells a guest there is no video when the box has no encoder, whatever the host ticked', () => {
    // The host's switch and the box's capability are two different facts, and the guest
    // needs the conjunction. `uploadClip` refuses with `clip.transcoderUnavailable` —
    // **after** multer has written the upload to disk — so a deployment with no ffmpeg
    // and a ticked checkbox charges every guest a full eighty-megabyte upload to be told
    // `500`, and nothing about the answer improves by repeating it.
    const noEncoder = toPublicEventDto(
      event,
      { ...context, clipLimits: { ...context.clipLimits, supported: false } },
      true,
    )

    expect(noEncoder.allowClips).toBe(false)
  })

  it('tells a guest there is no video when the join says the event does not accept clips', () => {
    // The host's switch and the client's plan are the use case's conjunction
    // (`Event.acceptsClips`, held at ring 1 and in `joinEvent`); the presenter reads the answer
    // and not the host's setting, so a plan that lost video is not offered to a guest as one.
    // Without it the picker offers a control that answers `403 event.clipsNotAllowed` after the
    // upload.
    expect(toPublicEventDto(event, context, false).allowClips).toBe(false)
  })

  it.each(['joinCode', 'quotaBytes', 'ownerId', 'photoCount', 'settings', 'retentionDays'])(
    'never exposes %s to a guest',
    (field) => {
      // A guest holding the join code learns the event's name and its two guest-facing
      // toggles. Everything else — who owns it, how full it is, how long it is kept —
      // is none of their business, and a leak here would be permanent once printed on
      // a card.
      expect(Object.keys(toPublicEventDto(event, context, true))).not.toContain(field)
    },
  )
})

describe('toEventSummaryDto', () => {
  const row = {
    id: asEventId('event-1'),
    slug: 'mariage',
    name: 'Camille & Sacha',
    status: 'live' as const,
    photoCount: 0,
    pendingCount: 0,
    publishedCount: 0,
    guestCount: 0,
    usedBytes: 0,
    createdAt: AT,
    startsAt: null,
    timeZone: null,
    scheduledOpenAt: null,
    theme: DEFAULT_EVENT_THEME,
    role: 'owner' as const,
  }

  it('marks the dashboard row of a suspended client, and no other', () => {
    expect(toEventSummaryDto({ ...row, clientSuspended: true }).suspended).toBe(true)
    expect(toEventSummaryDto({ ...row, clientSuspended: false })).not.toHaveProperty('suspended')
  })
})

describe('toEventDto', () => {
  const input = {
    event: anEvent({
      id: 'event-1',
      slug: 'mariage',
      name: 'Camille & Sacha',
      joinCode: 'H7K2QM',
      status: 'live' as const,
      quotaBytes: 5_000_000_000,
      startsAt: AT,
    }),
    role: 'owner' as const,
    counts: {
      photoCount: 42,
      pendingCount: 7,
      publishedCount: 0,
      guestCount: 18,
      usedBytes: 900_000,
    },
    limits: { quotaBytes: 5_000_000_000, liveWindowEnd: null },
    now: AT,
    readyCount: null,
    purge: { at: null, notice: null, offboarding: false, voices: { secret: 0, pending: 0 } },
  }

  it('says an event of a suspended client is suspended, and says nothing of any other', () => {
    const suspended = Event.restore({ ...input.event.toProps(), clientSuspendedAt: AT })

    expect(toEventDto({ ...input, event: suspended }, context).suspended).toBe(true)
    expect(toEventDto(input, context)).not.toHaveProperty('suspended')
  })

  it('gives a host the join code and the link behind the QR code', () => {
    const dto = toEventDto(input, context)

    expect(dto.joinCode).toBe('H7K2QM')
    expect(dto.joinUrl).toBe('https://photos.example.com/join/H7K2QM')
  })

  it('carries the counts the dashboard shows', () => {
    const dto = toEventDto(input, context)

    expect(dto).toMatchObject({
      photoCount: 42,
      pendingCount: 7,
      publishedCount: 0,
      guestCount: 18,
      usedBytes: 900_000,
      quotaBytes: 5_000_000_000,
      role: 'owner',
      status: 'live',
    })
  })

  it('answers with the quota the event is judged against, not the one it was stored with', () => {
    // G2-05's review, finding 4: an operator lowered the client's ceiling after the event
    // was created, so the stored 5 GB is a promise the box no longer keeps.
    const dto = toEventDto(
      { ...input, limits: { quotaBytes: 2_000, liveWindowEnd: null } },
      context,
    )

    expect(dto.quotaBytes).toBe(2_000)
  })

  it('announces when the live window closes, and has no such key when there is none', () => {
    const closing = new Date('2026-06-23T18:00:00.000Z')

    const announced = toEventDto(
      { ...input, limits: { quotaBytes: 1, liveWindowEnd: closing } },
      context,
    )
    const silent = toEventDto(input, context)

    expect(announced.liveWindowEnd).toBe('2026-06-23T18:00:00.000Z')
    expect(Object.keys(silent)).not.toContain('liveWindowEnd')
  })

  it('carries the reveal gate at the server’s clock, with what it holds back (spec 23)', () => {
    const held = anEvent({
      slug: 'mariage',
      settings: { reveal: { enabled: true, at: new Date(AT.getTime() + 3_600_000), film: true } },
    })

    const dto = toEventDto({ ...input, event: held, readyCount: 128 }, context)

    expect(dto.reveal).toEqual({
      enabled: true,
      revealed: false,
      atMs: AT.getTime() + 3_600_000,
      serverNowMs: AT.getTime(),
      film: true,
      readyCount: 128,
    })
  })

  it('says an event with no mode is revealed, so the console draws no band for it', () => {
    expect(toEventDto(input, context).reveal).toMatchObject({ enabled: false, revealed: true })
  })

  it('says when the album will be deleted and which warning was last sent, for the host only', () => {
    const at = new Date('2026-12-12T10:00:00.000Z')

    const dto = toEventDto(
      { ...input, purge: { at, notice: 3, offboarding: true, voices: { secret: 0, pending: 0 } } },
      context,
    )

    expect(dto.purge).toEqual({
      at: '2026-12-12T10:00:00.000Z',
      notice: 3,
      offboarding: true,
      voices: { secret: 0, pending: 0 },
      serverNowMs: AT.getTime(),
    })
  })

  it('carries the voice messages the purge would take unheard or undecided, as plain numbers (spec 25)', () => {
    const at = new Date('2026-12-12T10:00:00.000Z')

    const dto = toEventDto(
      {
        ...input,
        purge: { at, notice: null, offboarding: false, voices: { secret: 2, pending: 37 } },
      },
      context,
    )

    expect(dto.purge?.voices).toEqual({ secret: 2, pending: 37 })
  })

  it('renders an album that is not on a clock as a null date, not as a missing key', () => {
    const dto = toEventDto(input, context)

    expect(dto.purge).toEqual({
      at: null,
      notice: null,
      offboarding: false,
      voices: { secret: 0, pending: 0 },
      serverNowMs: AT.getTime(),
    })
  })

  it('serialises timestamps as ISO strings', () => {
    const dto = toEventDto(input, context)

    expect(dto.createdAt).toBe(AT.toISOString())
    expect(dto.startsAt).toBe(AT.toISOString())
  })

  it('renders an absent timestamp as null rather than omitting the key', () => {
    // The client destructures these; an absent key and a null are different shapes to
    // handle, and one of them would be missed.
    const dto = toEventDto(
      { ...input, event: anEvent({ slug: 'mariage', status: 'live', startsAt: null }) },
      context,
    )

    expect(dto.startsAt).toBeNull()
    expect(dto.closedAt).toBeNull()
  })

  it('stamps closedAt for a closed event', () => {
    const dto = toEventDto(
      { ...input, event: anEvent({ slug: 'mariage', status: 'closed' }) },
      context,
    )

    expect(dto.closedAt).not.toBeNull()
  })
})

describe('toEventSettingsDto', () => {
  it('mirrors every setting the host can change', () => {
    const event = anEvent({
      settings: {
        moderation: 'auto',
        allowCaptions: false,
        allowReactions: true,
        allowClips: false,
        allowTelegram: true,
        allowGuestbook: true,
        allowGuestSave: false,
        guestbookOnWall: false,
        guestSignupInvite: false,
        guestbookVoice: { enabled: true, sealed: true, opensAtMs: 1_700_000_000_000 },
        allowGuestSelfDelete: false,
        guestSelfDeleteGraceSeconds: 60,
        retentionDays: 30,
        maxPhotosPerGuest: 10,
        theme: {
          accentHue: 250,
          fonts: 'serif',
          frame: 'square',
          ambiance: 'guinguette',
        },
        wallLanguage: 'es',
        wall: {
          layout: 'collage',
          slideIntervalMs: 20_000,
          qrVisible: false,
          freshLane: false,
          tilt: false,
          showTime: true,
          souvenirCounter: true,
          newPhotoSignal: true,
          qrScale: 1.3,
          qrPlacement: 'top-end',
          qrOnly: false,
          soundEnabled: true,
          soundTone: 'bell',
          soundVolume: 30,
          momentEnabled: false,
        },
        reveal: { enabled: true, at: new Date('2026-11-20T22:00:00.000Z'), film: true },
      },
    })

    expect(toEventSettingsDto(event.settings, 'camille-et-sacha')).toEqual({
      moderation: 'auto',
      allowCaptions: false,
      allowReactions: true,
      allowClips: false,
      allowTelegram: true,
      allowGuestbook: true,
      allowGuestSave: false,
      guestbookOnWall: false,
      guestSignupInvite: false,
      guestbookVoice: { enabled: true, sealed: true, opensAtMs: 1_700_000_000_000 },
      allowGuestSelfDelete: false,
      guestSelfDeleteGraceSeconds: 60,
      retentionDays: 30,
      maxPhotosPerGuest: 10,
      theme: {
        accentHue: 250,
        fonts: 'serif',
        frame: 'square',
        ambiance: 'guinguette',
        groundUrl: null,
      },
      wallLanguage: 'es',
      brand: { welcomeMessage: null, logoUrl: null },
      reveal: { enabled: true, at: '2026-11-20T22:00:00.000Z', film: true },
      wall: {
        layout: 'collage',
        slideIntervalMs: 20_000,
        mixedEnabled: false,
        mixedWallSeconds: 180,
        mixedSlideshowSeconds: 60,
        qrVisible: false,
        freshLane: false,
        tilt: false,
        showTime: true,
        souvenirCounter: true,
        newPhotoSignal: true,
        qrScale: 1.3,
        qrPlacement: 'top-end',
        qrOnly: false,
        soundEnabled: true,
        soundTone: 'bell',
        soundVolume: 30,
        momentEnabled: false,
      },
    })
  })

  it('renders "keep forever" and "no limit" as null', () => {
    const event = anEvent({ settings: { retentionDays: null, maxPhotosPerGuest: null } })

    const dto = toEventSettingsDto(event.settings, 'camille-et-sacha')

    expect(dto.retentionDays).toBeNull()
    expect(dto.maxPhotosPerGuest).toBeNull()
  })
})

describe('toGuestPhotoDto', () => {
  it('trusts the domain for canDelete rather than re-deriving it', () => {
    // Two implementations of the grace-window rule would drift, and the button would
    // then be enabled for an action the server refuses.
    const photo = aPhoto({ id: 'photo-1', status: 'pending' })

    expect(toGuestPhotoDto({ photo, slug: 'mariage', canDelete: false }).canDelete).toBe(false)
    expect(toGuestPhotoDto({ photo, slug: 'mariage', canDelete: true }).canDelete).toBe(true)
  })

  it('gives a guest only a thumbnail, not the full-size link', () => {
    const dto = toGuestPhotoDto({
      photo: aPhoto({ id: 'photo-1' }),
      slug: 'mariage',
      canDelete: true,
    })

    expect(dto.thumbUrl).toBe('/api/events/mariage/photos/photo-1/thumb')
    expect(Object.keys(dto)).not.toContain('displayUrl')
  })

  it('renders a missing caption as null', () => {
    const dto = toGuestPhotoDto({
      photo: aPhoto({ caption: null }),
      slug: 'mariage',
      canDelete: false,
    })

    expect(dto.caption).toBeNull()
  })

  it('carries the mission prompt it is given, and null when it has none', () => {
    const photo = aPhoto({ missionId: 'm1' })

    expect(
      toGuestPhotoDto({ photo, slug: 'mariage', canDelete: false, missionPrompt: 'un selfie' })
        .missionPrompt,
    ).toBe('un selfie')
    expect(toGuestPhotoDto({ photo, slug: 'mariage', canDelete: false }).missionPrompt).toBeNull()
  })

  it('says whether the photo answers a challenge', () => {
    const answering = toGuestPhotoDto({
      photo: aPhoto({ challengeId: 'c1' }),
      slug: 'mariage',
      canDelete: false,
    })
    const plain = toGuestPhotoDto({ photo: aPhoto(), slug: 'mariage', canDelete: false })

    expect(answering.answeredChallenge).toBe(true)
    expect(plain.answeredChallenge).toBe(false)
  })

  it('carries the caption when there is one', () => {
    const dto = toGuestPhotoDto({
      photo: aPhoto({ caption: 'Les confettis' }),
      slug: 'mariage',
      canDelete: false,
    })

    expect(dto.caption).toBe('Les confettis')
  })
})

describe('toModerationPhotoDto', () => {
  it('gives a moderator the dimensions, so the grid does not reflow as thumbs arrive', () => {
    const dto = toModerationPhotoDto({
      photo: aPhoto({ id: 'photo-1', width: 2560, height: 1707, byteSize: 812_345 }),
      slug: 'mariage',
      authorName: 'Léa',
    })

    expect(dto).toMatchObject({
      width: 2560,
      height: 1707,
      byteSize: 812_345,
      authorName: 'Léa',
      thumbUrl: '/api/events/mariage/photos/photo-1/thumb',
      displayUrl: '/api/events/mariage/photos/photo-1/display',
    })
  })

  it('accepts an anonymous author without inventing a label', () => {
    // The French fallback is the client's choice, from web/src/lib/i18n.
    const dto = toModerationPhotoDto({
      photo: aPhoto({}),
      slug: 'mariage',
      authorName: null,
    })

    expect(dto.authorName).toBeNull()
  })

  it.each(['contentHash', 'author', 'review', 'eventId'])(
    'never exposes %s on the wire',
    (field) => {
      const dto = toModerationPhotoDto({ photo: aPhoto({}), slug: 'mariage', authorName: null })

      expect(Object.keys(dto)).not.toContain(field)
    },
  )
})

describe('toGuestDto', () => {
  it('reports the display name, the counts and whether the guest was removed', () => {
    const guest = aGuest({ id: 'guest-1', displayName: 'Léa', photoCount: 4 })

    expect(toGuestDto(guest)).toMatchObject({
      id: 'guest-1',
      displayName: 'Léa',
      photoCount: 4,
      revoked: false,
      joinedAt: AT.toISOString(),
    })
  })

  it('reports an anonymous guest as null, not as an empty string', () => {
    expect(toGuestDto(aGuest({ displayName: null })).displayName).toBeNull()
  })

  it('reports a revoked guest as revoked', () => {
    expect(toGuestDto(aGuest({ revokedAt: AT })).revoked).toBe(true)
  })
})

describe('toSignedInUserDto', () => {
  const identity = (over: Partial<AuthenticatedUser> = {}): AuthenticatedUser => ({
    userId: asUserId('user-1'),
    email: 'host@example.com',
    displayName: 'Camille',
    mustChangePassword: false,
    secondFactorRequired: false,
    ...over,
  })

  it('carries the identity and the forced-change flag, nothing else', () => {
    const user = identity()

    expect(toSignedInUserDto(user)).toEqual({
      userId: asUserId('user-1'),
      email: 'host@example.com',
      displayName: 'Camille',
      mustChangePassword: false,
    })
  })

  it('surfaces mustChangePassword so the client can gate the admin surface', () => {
    expect(toSignedInUserDto(identity({ mustChangePassword: true })).mustChangePassword).toBe(true)
  })
})

describe('toClientAuditPageDto', () => {
  const record = (over: Partial<AuditRecord> = {}): AuditRecord => ({
    seq: 7,
    at: AT,
    actor: { kind: 'operator', userId: asUserId('user-operator'), label: null },
    action: 'invitation.issued',
    subject: { type: 'invitation', id: 'inv-1' },
    clientId: asClientId('client-1'),
    details: { pendingApproval: true },
    ...over,
  })

  it('names the kind of actor and never the account behind it', () => {
    const dto = toClientAuditPageDto({ items: [record()], next: null })

    expect(dto.items[0]?.actor).toEqual({ kind: 'operator', label: null })
    expect(JSON.stringify(dto)).not.toContain('user-operator')
  })

  it('keeps the server’s own name for one of its processes out of what an owner reads', () => {
    const dto = toClientAuditPageDto({
      items: [record({ actor: { kind: 'system', userId: null, label: 'provision-client-owner' } })],
      next: null,
    })

    expect(dto.items[0]?.actor).toEqual({ kind: 'system', label: null })
  })

  it('keeps the label of an integration, which is a constant and not a person', () => {
    const dto = toClientAuditPageDto({
      items: [
        record({ actor: { kind: 'integration', userId: null, label: 'cloud:stripe-webhook' } }),
      ],
      next: null,
    })

    expect(dto.items[0]?.actor).toEqual({ kind: 'integration', label: 'cloud:stripe-webhook' })
  })

  it('keeps the id of an invitation, which the owner matches against their own list', () => {
    const dto = toClientAuditPageDto({ items: [record()], next: null })

    expect(dto.items[0]?.subject).toEqual({ type: 'invitation', id: 'inv-1' })
  })

  it('lets the owner read that a person accepted the terms, and shows neither who nor the version', () => {
    // The entry names the account twice (as the actor and as the subject) and carries the box's
    // version. The owner's door passes numbers, switches and instants only, so it reads the line
    // and not the string: the version stays in the log, where the operator can say it.
    const dto = toClientAuditPageDto({
      items: [
        record({
          actor: { kind: 'member', userId: asUserId('user-camille'), label: null },
          action: 'account.termsAccepted',
          subject: { type: 'account', id: 'user-camille' },
          details: { version: '2027-01' },
        }),
      ],
      next: null,
    })

    expect(dto.items[0]).toMatchObject({
      action: 'account.termsAccepted',
      actor: { kind: 'member', label: null },
      subject: { type: 'account' },
      details: {},
    })
    expect(JSON.stringify(dto)).not.toContain('user-camille')
    expect(JSON.stringify(dto)).not.toContain('2027-01')
  })

  it('drops the id of an account, which identifies a person and means nothing to its reader', () => {
    const dto = toClientAuditPageDto({
      items: [
        record({ action: 'account.resetIssued', subject: { type: 'account', id: 'user-member' } }),
      ],
      next: null,
    })

    expect(dto.items[0]?.subject).toEqual({ type: 'account' })
    expect(JSON.stringify(dto)).not.toContain('user-member')
  })

  it('lets through only numbers, switches and instants of an entry’s details, whatever the row holds', () => {
    // A row is read back as stored, so an older allow-list, or a future one with an id kind, could
    // have put a string in it. The owner's door checks again.
    const dto = toClientAuditPageDto({
      items: [
        record({
          details: {
            pendingApproval: true,
            count: 3,
            gone: null,
            at: '2026-06-21T10:00:00.000Z',
            note: 'jean.dupont@example.org',
            list: ['x'] as never,
            nested: { max: 5, label: 'Mariage Secret', since: '2026-06-21T10:00:00.000Z' },
          },
        }),
      ],
      next: null,
    })

    expect(dto.items[0]?.details).toEqual({
      pendingApproval: true,
      count: 3,
      gone: null,
      at: '2026-06-21T10:00:00.000Z',
      nested: { max: 5, since: '2026-06-21T10:00:00.000Z' },
    })
    expect(JSON.stringify(dto)).not.toMatch(/dupont|Secret/)
  })

  it('carries the instant, the sequence, the details and the cursor as they are', () => {
    const dto = toClientAuditPageDto({ items: [record()], next: 6 })

    expect(dto).toMatchObject({
      items: [
        {
          seq: 7,
          at: AT.toISOString(),
          action: 'invitation.issued',
          details: { pendingApproval: true },
        },
      ],
      next: 6,
    })
  })

  it('does not carry the client the entry belongs to, which the caller named or is the only one of', () => {
    const dto = toClientAuditPageDto({ items: [record()], next: null })

    expect(Object.keys(dto.items[0] ?? {})).not.toContain('clientId')
  })
})

describe('the host’s venue photograph on the wire (ADR 0010)', () => {
  const digest = ContentHash.create('ab'.repeat(32))
  if (!digest.ok) throw new Error('fixture digest')

  const guinguette = { ...DEFAULT_EVENT_THEME, ambiance: 'guinguette' } as const

  it('is a path under the event, naming the digest, so it changes when the photograph does', () => {
    const { settings } = anEvent({ settings: { theme: guinguette, venuePhoto: digest.value } })

    expect(venueGroundUrl(settings, 'camille-et-sacha')).toBe(
      `/api/events/camille-et-sacha/venue-photo/${'ab'.repeat(32)}`,
    )
    expect(toEventThemeDto(settings, 'camille-et-sacha').groundUrl).toBe(
      venueGroundUrl(settings, 'camille-et-sacha'),
    )
  })

  it('is null until the host uploads one', () => {
    const { settings } = anEvent({ settings: { theme: guinguette } })

    expect(toEventThemeDto(settings, 'camille-et-sacha').groundUrl).toBeNull()
  })

  it('is null for the shared gallery, which cannot read the wall’s route', () => {
    const { settings } = anEvent({ settings: { theme: guinguette, venuePhoto: digest.value } })

    expect(toEventThemeDto(settings, null).groundUrl).toBeNull()
  })
})

describe('toEventBrandDto', () => {
  const logo = ContentHash.create('ab'.repeat(32))
  if (!logo.ok) throw new Error('fixture digest')

  it('has exactly the message and the logo URL, so nothing of a guest can be added unnoticed', () => {
    const event = anEvent({ settings: { welcomeMessage: 'Bienvenue', logo: logo.value } })

    const brand = toEventBrandDto(event.settings, 'camille-et-sacha')

    expect(Object.keys(brand).sort()).toEqual(['logoUrl', 'welcomeMessage'])
    expect(brand).toEqual({
      welcomeMessage: 'Bienvenue',
      logoUrl: `/api/events/camille-et-sacha/logo/${'ab'.repeat(32)}`,
    })
  })

  it('has no logo URL without a logo, nor on a surface that cannot read the file', () => {
    const named = anEvent({ settings: { logo: logo.value } })

    expect(toEventBrandDto(anEvent().settings, 'camille-et-sacha').logoUrl).toBeNull()
    expect(toEventBrandDto(named.settings, null).logoUrl).toBeNull()
  })
})

describe('a per-file upload refusal', () => {
  it('crosses the wire as its code, so a server-side render failure keeps its own', () => {
    const refused = {
      index: 2,
      declaredName: 'x.jpg',
      kind: 'refused' as const,
      error: DomainError.unexpected('image.renderUnavailable', { reason: 'ENOSPC' }),
    }

    expect(toUploadOutcomeDto(refused)).toEqual({
      index: 2,
      status: 'rejected',
      code: 'image.renderUnavailable',
    })
  })
})

describe('the guestbook DTOs and a voice message (spec 25)', () => {
  const written = aGuestbookEntry({ id: 'w1', text: 'Merci pour tout', createdAt: AT })
  const voice = aVoiceEntry({ id: 'v1', state: 'ready', caption: 'Pour Camille', createdAt: AT })

  it('carries the words of a written message, as it always did', () => {
    expect(toGuestbookEntryDto(written, true)).toEqual({
      id: 'w1',
      text: 'Merci pour tout',
      status: 'pending',
      createdAt: AT.toISOString(),
      canDelete: true,
      voice: null,
    })
    expect(toGuestbookQueueItemDto(written, 'Léa').text).toBe('Merci pour tout')
    expect(toGuestbookQueueItemDto(written, 'Léa').voice).toBeNull()
    expect(toCreatedGuestbookEntryDto(written, false).voice).toBeNull()
    expect(toCreatedGuestbookEntryDto(written, false).text).toBe('Merci pour tout')
  })

  it('says null where a voice message has no words, on the guest’s row, the host’s and the answer', () => {
    expect(toGuestbookEntryDto(voice, false).text).toBeNull()
    expect(toGuestbookQueueItemDto(voice, null).text).toBeNull()
    expect(toCreatedGuestbookEntryDto(voice, true).text).toBeNull()
  })

  it('carries the state, the measured duration and the caption in the declared voice field, and nowhere else', () => {
    const mine = toGuestbookEntryDto(voice, false)
    const queued = toGuestbookQueueItemDto(voice, 'Léa')

    expect(mine.voice).toEqual({ state: 'ready', durationMs: 12_000, caption: 'Pour Camille' })
    expect(queued.voice).toEqual({
      state: 'ready',
      durationMs: 12_000,
      bytes: 240_000,
      caption: 'Pour Camille',
    })
    expect(toCreatedGuestbookEntryDto(voice, false).voice).toEqual(mine.voice)
    expect(JSON.stringify({ ...mine, voice: null })).not.toContain('Pour Camille')
  })

  it('never leaks a digest, a path or the file into the wire, whatever the audience', () => {
    const wire = JSON.stringify([
      toGuestbookEntryDto(voice, false),
      toGuestbookQueueItemDto(voice, 'Léa'),
      toCreatedGuestbookEntryDto(voice, false),
      toCreatedGuestbookVoiceDto(voice, false),
    ])

    expect(wire).not.toContain(voice.voice?.sourceHash.value ?? 'x')
    expect(wire).not.toContain(voice.voice?.audioHash?.value ?? 'x')
    expect(wire).not.toContain('Hash')
    expect(wire).not.toContain('audio')
  })

  it('wraps what a voice upload answers in an entry, the duplicate flag inside it', () => {
    expect(toCreatedGuestbookVoiceDto(voice, true)).toEqual({
      entry: toCreatedGuestbookEntryDto(voice, true),
    })
    expect(toCreatedGuestbookVoiceDto(voice, true).entry.duplicate).toBe(true)
  })

  it('offers a voice every decision but hide, and a written message the status machine’s', () => {
    expect(toGuestbookQueueItemDto(voice, 'Léa').allowedDecisions).toEqual(['publish', 'reject'])
    expect(toGuestbookQueueItemDto(written, 'Léa').allowedDecisions).toEqual(['publish', 'reject'])
    const published = aVoiceEntry({ id: 'v2', state: 'ready', moderation: 'auto' })
    expect(toGuestbookQueueItemDto(published, 'Léa').allowedDecisions).toEqual(['reject'])
  })
})

describe('toBookPreviewDto: the pictures and boxes of the book (spec 53)', () => {
  const photo = (id: string) => ({
    id,
    guestCaption: 'what the guest wrote',
    focal: null,
    autoFocal: { x: 0.5, y: 0.25 },
  })
  const box = { x: 1, y: 2, w: 3, h: 4, domainOnly: true }
  const lead = {
    headline: 'headline',
    dek: 'dek',
    frame: 'frame',
    photo: box,
    area: 'area',
    byline: box,
    caption: null,
    captionSize: 9,
    columns: 2,
    words: ['word'],
    domainOnly: true,
  }
  const preview = {
    gazette: null,
    riso: null,
    curve: null,
    endpapers: {
      kind: 'mosaic',
      variant: 'plain',
      flat: null,
      ink: null,
      tiles: ['tile'],
      tileCrops: [],
    },
    cover: {
      photo: photo('front'),
      front: null,
      roll: [photo('roll')],
      back: { photo: photo('back'), layout: { photo: box } },
    },
    closing: { photo: photo('last') },
    pages: [
      {
        id: 'p1',
        messagePhoto: photo('message'),
        lead,
        photos: [],
        folio: null,
        day: null,
        hourFoot: null,
      },
      { id: 'p2', guestbookPlain: { rows: [] }, lead: null, photos: [], folio: null, day: null },
      {
        id: 'p3',
        lead: null,
        photos: [],
        folio: null,
        hero: 'hero',
        opening: 'opening',
        day: {
          texts: [{ text: 'Dîner' }],
          rules: [{ x: 1 }],
          tiles: [{ box: 'box', photo: photo('tile-of-the-day') }],
          photo: photo('whole'),
        },
      },
      {
        id: 'p4',
        lead: null,
        photos: [],
        folio: null,
        day: { texts: [], rules: [], tiles: [], photo: null },
      },
    ],
  } as unknown as Parameters<typeof toBookPreviewDto>[1]

  const dto = toBookPreviewDto('party', preview)
  const thumb = (id: string) => mediaUrl('party', id as never, 'thumb')

  it('addresses every photograph it draws, and keeps the guest’s own words back', () => {
    const drawn = [
      dto.cover.photo,
      dto.cover.roll[0],
      dto.cover.back?.photo,
      dto.closing?.photo,
      dto.pages[0]?.messagePhoto,
    ]

    expect(drawn.map((p) => p?.thumbUrl)).toEqual(
      ['front', 'roll', 'back', 'last', 'message'].map(thumb),
    )
    expect(drawn.every((p) => p !== undefined && !('guestCaption' in p))).toBe(true)
    expect(dto.cover.back?.photo.autoFocal).toEqual({ x: 0.5, y: 0.25 })
    expect(dto.endpapers?.tileUrls).toEqual([thumb('tile')])
  })

  it('writes the section opening field by field, so the domain’s shape stays off the wire', () => {
    const { domainOnly: _, ...wireLead } = lead
    const wireBox = { x: 1, y: 2, w: 3, h: 4 }

    expect(dto.pages[0]?.lead).toEqual({ ...wireLead, photo: wireBox, byline: wireBox })
    expect(dto.pages[1]?.lead).toBeNull()
  })

  it('turns the photographs of the day’s page into the addresses of their files', () => {
    const day = dto.pages[2]?.day

    expect(day?.tiles[0]?.photo.url).toBe(thumb('tile-of-the-day'))
    expect(day?.photo?.url).toBe(mediaUrl('party', 'whole' as never, 'display'))
    expect(day?.texts).toEqual([{ text: 'Dîner' }])
    expect(dto.pages[3]?.day?.photo).toBeNull()
    expect(dto.pages[2]).toMatchObject({ hero: 'hero', opening: 'opening' })
  })

  it('sends no back cover and no last photograph where the book has none', () => {
    const bare = toBookPreviewDto('party', {
      ...(preview as object),
      closing: null,
      endpapers: null,
      cover: { photo: photo('front'), front: null, roll: [], back: null },
    } as unknown as Parameters<typeof toBookPreviewDto>[1])

    expect([bare.closing, bare.cover.back, bare.endpapers]).toEqual([null, null, null])
  })

  it('sends the plain guest book and the message photograph only on the pages that have one', () => {
    expect(dto.pages[1]?.guestbookPlain).toEqual({ rows: [] })
    expect(dto.pages[0]).not.toHaveProperty('guestbookPlain')
    expect(dto.pages[1]).not.toHaveProperty('messagePhoto')
  })
})
