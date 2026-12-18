import { beforeEach, describe, expect, it } from 'vitest'
import type { AlbumMailRound, GuestAlbumMails } from '../guestMail/albumGuestMails'
import { FakeAuditLog } from '../../testing/fakeAuditLog'
import { albumMailDeps } from '../../testing/albumMailsStub'
import { anEvent, AT } from '../../testing/builders'
import {
  buildGalleryWorld,
  CO_OWNER,
  GALA,
  MODERATOR,
  OWNER,
  STRANGER,
  WEDDING,
  type GalleryWorld,
} from '../../testing/galleryWorld'
import type { GallerySigner } from '../../ports/gallerySigner'
import { asEventId, asShareLinkId } from '../../../domain/shared/ids'
import { makeCreateShareLink, type CreateShareLinkInput } from './createShareLink'

const DAY = 24 * 60 * 60 * 1000

describe('createShareLink', () => {
  let world: GalleryWorld
  const deps = albumMailDeps()

  const create = (
    input: Partial<CreateShareLinkInput> = {},
    signer: GallerySigner = world.signer,
  ) =>
    makeCreateShareLink({ ...world, signer, ...deps })({
      eventId: WEDDING,
      actorId: OWNER,
      ...input,
    })

  beforeEach(() => {
    world = buildGalleryWorld()
  })

  it('gives the owner an open link for a month, and the token that opens it', async () => {
    const result = await create()

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.token).toBe('token-1')
    expect(result.value.link.eventId).toBe(WEDDING)
    expect(result.value.link.createdBy).toBe(OWNER)
    expect(result.value.link.expiresAt).toEqual(new Date(AT.getTime() + 30 * DAY))
    expect(result.value.link.isOpenAt(AT)).toBe(true)
    expect((await world.shareLinks.findCurrent(WEDDING))?.id).toBe(result.value.link.id)
  })

  it('stores the digest of the token and never the token itself', async () => {
    const result = await create()
    if (!result.ok) throw new Error('expected a link')

    const stored = world.shareLinks.all()

    expect(stored.map((link) => link.tokenDigest)).toEqual([world.signer.digestOf('token-1')])
    expect(JSON.stringify(stored.map((link) => link.toProps()))).not.toContain('token-1')
  })

  it('honours the lifetime the host chose', async () => {
    const result = await create({ lifetimeDays: 7 })

    expect(result.ok && result.value.link.expiresAt).toEqual(new Date(AT.getTime() + 7 * DAY))
  })

  it('refuses a lifetime past the ceiling and stores nothing', async () => {
    const result = await create({ lifetimeDays: 365 })

    expect(!result.ok && result.error.code).toBe('shareLink.lifetimeInvalid')
    expect(world.shareLinks.all()).toEqual([])
  })

  it('hashes a password with the account hasher, so the link asks for it', async () => {
    const result = await create({ password: 'les mariés de juin' })

    expect(result.ok && result.value.link.passwordHash).toBe('hash:les mariés de juin')
    expect(result.ok && result.value.link.requiresPassword).toBe(true)
  })

  it.each([
    ['absent', undefined],
    ['null', null],
    ['an empty field', ''],
  ])('makes a link with no password when the password is %s', async (_label, password) => {
    const result = await create(password === undefined ? {} : { password })

    expect(result.ok && result.value.link.requiresPassword).toBe(false)
  })

  it('refuses a password the account policy would refuse, and stores nothing', async () => {
    const result = await create({ password: 'court' })

    expect(!result.ok && result.error.code).toBe('password.tooShort')
    expect(world.shareLinks.all()).toEqual([])
  })

  it('refuses the event’s own name as its password', async () => {
    const result = await create({ password: 'Camille & Sacha' })

    expect(!result.ok && result.error.code).toBe('password.sameAsName')
  })

  it('revokes the previous link in the same act, so a leaked link stops opening', async () => {
    const first = await create()
    if (!first.ok) throw new Error('expected a link')
    world.clock.advance(DAY)

    const second = await create()

    expect(second.ok && second.value.token).toBe('token-2')
    const old = world.shareLinks.all().find((link) => link.id === first.value.link.id)
    expect(old?.revokedAt).toEqual(new Date(AT.getTime() + DAY))
    expect((await world.shareLinks.findCurrent(WEDDING))?.id).not.toBe(first.value.link.id)
  })

  it('makes a link for an archived event, because that is when an album is sent', async () => {
    world.events.seed(
      anEvent({
        id: 'evt-archived',
        ownerId: OWNER,
        slug: 'archive',
        joinCode: 'A2B3C4',
        status: 'archived',
      }),
    )
    world.memberships.seed({
      eventId: asEventId('evt-archived'),
      userId: OWNER,
      role: 'owner',
      grantedAt: AT,
    })

    const result = await create({ eventId: asEventId('evt-archived') })

    expect(result.ok).toBe(true)
  })

  it('lets a co-host publish the album, which is a host decision and not the owner’s alone', async () => {
    await world.memberships.grant({
      eventId: WEDDING,
      userId: CO_OWNER,
      role: 'cohost',
      grantedAt: AT,
    })

    const result = await create({ actorId: CO_OWNER })

    expect(result.ok).toBe(true)
  })

  it('refuses a moderator, who may not publish the album to the outside', async () => {
    const result = await create({ actorId: MODERATOR })

    expect(!result.ok && result.error.code).toBe('auth.forbidden')
    expect(world.shareLinks.all()).toEqual([])
  })

  it('answers a stranger as though the event did not exist', async () => {
    const result = await create({ actorId: STRANGER })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('answers the owner of another event as though this one did not exist', async () => {
    // The wrong-tenant case: the gala's owner reaching for the wedding.
    const result = await create({ eventId: WEDDING, actorId: STRANGER })
    const theirOwn = await create({ eventId: GALA, actorId: STRANGER })

    expect(!result.ok && result.error.code).toBe('event.notFound')
    expect(theirOwn.ok).toBe(true)
    expect(await world.shareLinks.findCurrent(WEDDING)).toBeNull()
  })

  it('answers an unknown event with event.notFound', async () => {
    const result = await create({ eventId: asEventId('evt-nope') })

    expect(!result.ok && result.error.code).toBe('event.notFound')
  })

  it('refuses to store a link whose digest is not a digest, rather than write the token down', async () => {
    // A signer that "stored" the token itself is the mistake the entity's check exists
    // for; the use case must surface it rather than persist it.
    const leaky: GallerySigner = {
      mintToken: () => ({ token: 'secret-token', digest: 'secret-token' }),
      digestOf: (token) => token,
      sign: () => 'x',
      verify: () => false,
    }

    const result = await create({}, leaky)

    expect(!result.ok && result.error.code).toBe('shareLink.digestInvalid')
    expect(world.shareLinks.all()).toEqual([])
  })

  describe('mailGuests (spec 45, G7)', () => {
    const planning = (count: number) => {
      const planned: { event: string; round: AlbumMailRound }[] = []
      const started: number[] = []
      const released: number[] = []
      const linksWhenStarted: number[] = []
      const albumMails = {
        plan: async (event: { id: string }, round: AlbumMailRound) => {
          planned.push({ event: event.id, round })
          return {
            count,
            busy: false,
            degraded: false,
            start: () => {
              started.push(count)
              linksWhenStarted.push(world.shareLinks.all().length)
            },
            release: () => {
              released.push(count)
            },
          }
        },
        busy: () => false,
      }
      return { planned, started, released, linksWhenStarted, albumMails }
    }
    const createWith = (
      albumMails: Pick<GuestAlbumMails, 'plan' | 'busy'>,
      input: Partial<CreateShareLinkInput> = {},
    ) =>
      makeCreateShareLink({ ...world, ...deps, albumMails })({
        eventId: WEDDING,
        actorId: OWNER,
        ...input,
      })

    it('plans the mail with the plain link, its closing instant and whether a password protects it, then starts it', async () => {
      const { planned, started, albumMails } = planning(3)

      const result = await createWith(albumMails, {
        mailGuests: true,
        password: 'un mot de passe long',
      })

      expect(result.ok && result.value.guestMail).toEqual({ sending: 3, degraded: false })
      expect(planned).toEqual([
        {
          event: WEDDING,
          round: {
            linkId: result.ok ? result.value.link.id : asShareLinkId('none'),
            galleryUrl: 'https://app.example.test/g/token-1',
            expiresAt: new Date(AT.getTime() + 30 * DAY),
            protectedByPassword: true,
            at: AT,
          },
        },
      ])
      expect(started).toEqual([3])
    })

    it('starts the mails only once the link exists, so a link that was not made is never mailed', async () => {
      const { linksWhenStarted, albumMails } = planning(1)

      await createWith(albumMails, { mailGuests: true })

      expect(linksWhenStarted).toEqual([1])
    })

    it('writes one audit line with the number and nothing else, before the mails start', async () => {
      const { albumMails } = planning(2)
      const audit = new FakeAuditLog().withAccounts(OWNER)

      await makeCreateShareLink({ ...world, ...deps, audit, albumMails })({
        eventId: WEDDING,
        actorId: OWNER,
        mailGuests: true,
      })

      const lines = audit.all()
      expect(lines.map((line) => [line.action, line.details])).toEqual([
        ['event.albumMailed', { planned: 2 }],
      ])
    })

    it('does not ask, audit or start anything when the host did not tick the box', async () => {
      const { planned, started, albumMails } = planning(3)

      const result = await createWith(albumMails, {})

      expect(result.ok && result.value.guestMail).toBeNull()
      expect(planned).toEqual([])
      expect(started).toEqual([])
    })

    it('says nobody, audits nothing and starts nothing when no guest can be written to', async () => {
      const { started, albumMails } = planning(0)

      const result = await createWith(albumMails, { mailGuests: true })

      expect(result.ok && result.value.guestMail).toEqual({ sending: 0, degraded: false })
      expect(started).toEqual([])
    })

    it('starts nothing, and keeps the old link, when the audit line cannot be made', async () => {
      const { started, albumMails } = planning(2)
      world.events.seed(
        anEvent({
          id: 'bad id!',
          ownerId: OWNER,
          slug: 'odd',
          joinCode: 'A2B3C4',
        }),
      )
      world.memberships.seed({
        eventId: asEventId('bad id!'),
        userId: OWNER,
        role: 'owner',
        grantedAt: AT,
      })

      const result = await createWith(albumMails, {
        eventId: asEventId('bad id!'),
        mailGuests: true,
      })

      expect(result.ok).toBe(false)
      expect(started).toEqual([])
      expect(world.shareLinks.all()).toEqual([])
    })

    it('gives the place back and keeps the old link when the audit line cannot be made', async () => {
      const { released, albumMails } = planning(2)
      world.events.seed(anEvent({ id: 'bad id!', ownerId: OWNER, slug: 'odd', joinCode: 'A2B3C4' }))
      world.memberships.seed({
        eventId: asEventId('bad id!'),
        userId: OWNER,
        role: 'owner',
        grantedAt: AT,
      })

      await createWith(albumMails, { eventId: asEventId('bad id!'), mailGuests: true })

      expect(released).toEqual([2])
    })

    it('gives the place back when the audit log or the link store throws', async () => {
      const { released, started, albumMails } = planning(2)
      const failing = { record: async () => Promise.reject(new Error('audit down')) }

      await expect(
        makeCreateShareLink({ ...world, ...deps, audit: failing, albumMails })({
          eventId: WEDDING,
          actorId: OWNER,
          mailGuests: true,
        }),
      ).rejects.toThrow('audit down')
      expect(released).toEqual([2])

      const shareLinks = Object.assign(Object.create(world.shareLinks) as typeof world.shareLinks, {
        replaceCurrent: async () => Promise.reject(new Error('store down')),
      })
      await expect(
        makeCreateShareLink({ ...world, ...deps, shareLinks, albumMails })({
          eventId: WEDDING,
          actorId: OWNER,
          mailGuests: true,
        }),
      ).rejects.toThrow('store down')
      expect(released).toEqual([2, 2])
      expect(started).toEqual([])
    })

    it('is 409 shareLink.mailing while a round of the event is in flight, with or without the box ticked', async () => {
      const busy = { ...planning(1).albumMails, busy: () => true }

      const plain = await createWith(busy, {})
      const ticked = await createWith(busy, { mailGuests: true })

      expect(!plain.ok && plain.error.code).toBe('shareLink.mailing')
      expect(!plain.ok && plain.error.kind).toBe('conflict')
      expect(!ticked.ok && ticked.error.code).toBe('shareLink.mailing')
      expect(world.shareLinks.all()).toEqual([])
    })

    it('is 409 shareLink.mailing when the round was taken between the check and the plan', async () => {
      const taken = {
        busy: () => false,
        plan: async () => ({
          count: 0,
          busy: true,
          degraded: false,
          start: () => undefined,
          release: () => undefined,
        }),
      }

      const result = await createWith(taken, { mailGuests: true })

      expect(!result.ok && result.error.code).toBe('shareLink.mailing')
      expect(world.shareLinks.all()).toEqual([])
    })

    it('makes the link and says the mails could not be planned when planning failed', async () => {
      const degraded = {
        busy: () => false,
        plan: async () => ({
          count: 0,
          busy: false,
          degraded: true,
          start: () => undefined,
          release: () => undefined,
        }),
      }

      const result = await createWith(degraded, { mailGuests: true })

      expect(result.ok && result.value.guestMail).toEqual({ sending: 0, degraded: true })
      expect(world.shareLinks.all()).toHaveLength(1)
    })

    it('does not plan anything for a refused act', async () => {
      const { planned, albumMails } = planning(2)

      const result = await createWith(albumMails, { actorId: STRANGER, mailGuests: true })

      expect(result.ok).toBe(false)
      expect(planned).toEqual([])
    })
  })
})
