import { beforeEach, describe, expect, it } from 'vitest'
import { ShareLink } from '../../../domain/gallery/shareLink'
import { asShareLinkId } from '../../../domain/shared/ids'
import { AT, aClip, aPhoto, atPlus } from '../../testing/builders'
import {
  buildGalleryWorld,
  WEDDING,
  WEDDING_SLUG,
  type GalleryWorld,
} from '../../testing/galleryWorld'
import type { ArchiveEntry, ArchiveWriter } from '../../ports/archiveWriter'
import type { MediaStore } from '../../ports/mediaStore'
import { grantArchive } from './galleryAccess'
import {
  makeCheckGalleryArchive,
  makeDownloadGalleryArchive,
  ShareLinkWithdrawnError,
  type DownloadGalleryArchiveInput,
} from './downloadGalleryArchive'

const HOUR = 60 * 60 * 1000

describe('downloadGalleryArchive', () => {
  let world: GalleryWorld
  let link: ShareLink

  const download = (input: DownloadGalleryArchiveInput) => makeDownloadGalleryArchive(world)(input)

  const signed = (
    expiresAt = atPlus(HOUR),
    under: ShareLink = link,
  ): DownloadGalleryArchiveInput => {
    const grant = grantArchive(world.signer, under.id, expiresAt)
    return {
      linkId: grant.linkId,
      expiresAtMs: grant.expiresAt.getTime(),
      signature: grant.signature,
    }
  }

  const drain = async (chunks: AsyncIterable<Uint8Array>): Promise<number> => {
    let count = 0
    for await (const chunk of chunks) count += chunk.length
    return count
  }

  beforeEach(async () => {
    world = buildGalleryWorld()
    link = world.seedLink().link
    for (const photo of [
      aPhoto({ id: 'p1', eventId: WEDDING, status: 'published', createdAt: atPlus(1) }),
      aClip({ id: 'c1', eventId: WEDDING, status: 'published', createdAt: atPlus(2) }),
      aPhoto({ id: 'hidden', eventId: WEDDING, status: 'hidden' }),
      aPhoto({ id: 'pending', eventId: WEDDING, status: 'pending' }),
    ]) {
      world.photos.seed(photo)
      await world.storeMedia(photo)
    }
  })

  it('archives the published photographs and clips, as their downloads, and nothing else', async () => {
    const result = await download(signed())
    if (!result.ok) throw new Error(`expected an archive, got ${result.error.code}`)
    await drain(result.value.chunks)

    expect(result.value.event.id).toBe(WEDDING)
    expect(world.archive.names).toHaveLength(2)
    expect(world.archive.names[0]).toMatch(new RegExp(`^${WEDDING_SLUG}/0001-[0-9a-f]+[.]mp4$`))
    expect(world.archive.names[1]).toMatch(new RegExp(`^${WEDDING_SLUG}/0002-[0-9a-f]+[.]jpg$`))
  })

  it('counts one ZIP launched, when the link has granted and before a byte is read', async () => {
    const result = await download(signed())
    expect(result.ok).toBe(true)

    // Nobody has pulled a chunk yet: the launch is the count, not the download's end.
    expect(await world.stats.readCounters(WEDDING)).toEqual([
      { metric: 'galleryArchiveDownloads', day: '2026-06-20', value: 1 },
    ])
  })

  it('aborts, rather than ends cleanly, when the link is revoked mid-download', async () => {
    // A ZIP that stops early but well-formed looks exactly like a complete album.
    const result = await download(signed())
    if (!result.ok) throw new Error('expected an archive')
    const chunks = result.value.chunks[Symbol.asyncIterator]()

    await chunks.next()
    await world.shareLinks.revokeCurrent(WEDDING, world.clock.now())

    await expect(chunks.next()).rejects.toBeInstanceOf(ShareLinkWithdrawnError)
    expect(world.archive.names).toHaveLength(1)
  })

  it('skips a photograph whose bytes are gone, and says so to the operator', async () => {
    world.photos.seed(
      aPhoto({ id: 'orphan', eventId: WEDDING, status: 'published', createdAt: atPlus(3) }),
    )

    const result = await download(signed())
    if (!result.ok) throw new Error('expected an archive')
    await drain(result.value.chunks)

    expect(world.archive.names).toHaveLength(2)
    expect(world.logger.lines.map((line) => line.level)).toEqual(['warn'])
    expect(world.logger.lines.map((line) => line.context)).toEqual([
      { eventId: WEDDING, photoId: 'orphan' },
    ])
  })

  it('aborts, rather than archive an empty photograph, when bytes vanish before they are read', async () => {
    // The retention purge is allowed to run while somebody is downloading. By the time
    // an entry's bytes are read its name is already in the archive, so the only honest
    // answer left is to abort: a zero-byte photograph in a ZIP that otherwise looks
    // complete is exactly the album a family would believe they had.
    const vanishing: MediaStore = Object.assign(Object.create(world.media) as MediaStore, {
      openRead: async () => null,
    })

    const result = await makeDownloadGalleryArchive({ ...world, media: vanishing })(signed())
    if (!result.ok) throw new Error('expected an archive')

    await expect(drain(result.value.chunks)).rejects.toThrow(/vanished/)
    expect(world.archive.names).toEqual([])
  })

  it('opens an entry’s bytes only when the writer reads them, not while listing', async () => {
    // What makes the revocation check mean anything against a writer that queues
    // entries as fast as it is handed them: nothing is opened, and the link is not
    // asked about, until the bytes are actually wanted.
    const opened: string[] = []
    const counting: MediaStore = Object.assign(Object.create(world.media) as MediaStore, {
      openRead: async (...args: Parameters<MediaStore['openRead']>) => {
        opened.push(args[2])
        return world.media.openRead(...args)
      },
    })
    const listed: ArchiveEntry[] = []
    const lister: ArchiveWriter = {
      stream: (entries) =>
        (async function* () {
          for await (const entry of entries) listed.push(entry)
          yield Uint8Array.of(listed.length)
        })(),
    }
    const listOnly = await makeDownloadGalleryArchive({
      ...world,
      media: counting,
      archive: lister,
    })(signed())
    if (!listOnly.ok) throw new Error('expected an archive')
    await drain(listOnly.value.chunks)

    expect(listed).toHaveLength(2)
    expect(opened).toEqual([])
  })

  it('archives an album longer than one page of the listing', async () => {
    for (let index = 0; index < 205; index += 1) {
      const photo = aPhoto({
        id: `bulk-${index}`,
        eventId: WEDDING,
        status: 'published',
        createdAt: atPlus(10 + index),
      })
      world.photos.seed(photo)
      await world.storeMedia(photo)
    }

    const result = await download(signed())
    if (!result.ok) throw new Error('expected an archive')
    await drain(result.value.chunks)

    expect(world.archive.names).toHaveLength(207)
    expect(new Set(world.archive.names).size).toBe(207)
  })

  it.each<[string, (input: DownloadGalleryArchiveInput) => DownloadGalleryArchiveInput]>([
    ['a later expiry', (input) => ({ ...input, expiresAtMs: input.expiresAtMs + HOUR })],
    ['no signature', (input) => ({ ...input, signature: '' })],
  ])('refuses a URL with %s', async (_label, tamper) => {
    const result = await download(tamper(signed()))

    expect(!result.ok && result.error.code).toBe('gallery.notAvailable')
  })

  it('refuses a URL whose hour has run out', async () => {
    const input = signed()
    world.clock.advance(HOUR)

    const result = await download(input)

    expect(!result.ok && result.error.code).toBe('gallery.notAvailable')
    expect(await world.stats.readCounters(WEDDING)).toEqual([])
  })

  it('refuses a URL for a link that has been revoked', async () => {
    const input = signed()
    await world.shareLinks.revokeCurrent(WEDDING, AT)

    const result = await download(input)

    expect(!result.ok && result.error.code).toBe('gallery.notAvailable')
    expect(await world.stats.readCounters(WEDDING)).toEqual([])
  })

  it('refuses a correctly signed URL for a link that does not exist', async () => {
    const ghost = ShareLink.restore({ ...link.toProps(), id: asShareLinkId('link-ghost') })

    const result = await download(signed(atPlus(HOUR), ghost))

    expect(!result.ok && result.error.code).toBe('gallery.notAvailable')
  })

  describe('asked whether it would be sent', () => {
    const check = (input: DownloadGalleryArchiveInput) => makeCheckGalleryArchive(world)(input)

    it('agrees to a link that grants', async () => {
      expect((await check(signed())).ok).toBe(true)
    })

    it.each([
      ['a forged signature', () => ({ ...signed(), signature: 'forged' })],
      ['an expired address', () => signed(atPlus(-HOUR))],
    ])('refuses %s as the download does', async (_case, input) => {
      const answer = await check(input())

      expect(answer).toEqual(await download(input()))
      expect(answer.ok).toBe(false)
    })

    it('refuses a link revoked since the address was signed', async () => {
      const input = signed()
      await world.shareLinks.revokeCurrent(WEDDING, world.clock.now())

      expect(await check(input)).toEqual(await download(input))
      expect((await check(input)).ok).toBe(false)
    })
  })
})
