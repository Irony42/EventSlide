import { describe, expect, it } from 'vitest'
import { screenPick, sortPick } from './pickRouting'

const file = (name: string, type: string): File => new File(['x'], name, { type })

describe('sortPick', () => {
  const photo = file('a.jpg', 'image/jpeg')
  const heic = file('b.heic', 'image/heic')
  const video = file('c.mp4', 'video/mp4')
  const other = file('d.mov', 'video/quicktime')

  it('sends photographs to the queue and the video to the clip', () => {
    expect(sortPick([photo, video, heic], true)).toEqual({
      photos: [photo, heic],
      clip: video,
      extraClips: 0,
    })
  })

  it('keeps the first video and counts the others left out', () => {
    expect(sortPick([video, photo, other], true)).toEqual({
      photos: [photo],
      clip: video,
      extraClips: 1,
    })
  })

  it('treats a file with no type as a photograph, which the server then judges', () => {
    const untyped = file('e', '')
    expect(sortPick([untyped], true)).toEqual({ photos: [untyped], clip: null, extraClips: 0 })
  })

  it('reads the type case-insensitively', () => {
    const shouting = file('f.MP4', 'VIDEO/MP4')
    expect(sortPick([shouting], true).clip).toBe(shouting)
  })

  it('leaves everything to the queue when the host has video off', () => {
    expect(sortPick([photo, video], false)).toEqual({
      photos: [photo, video],
      clip: null,
      extraClips: 0,
    })
  })
})

describe('screenPick (UX pass 07/12, G5)', () => {
  const bytes = (...values: number[]): BlobPart => new Uint8Array(values)
  const jpeg = new File([bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16)], 'a.jpg', { type: 'image/jpeg' })
  const options = { clipsAllowed: true, maxBytes: 1_000 }

  it('keeps a real picture and a video', async () => {
    const video = new File([bytes(0, 0, 0, 24)], 'c.mp4', { type: 'video/mp4' })
    const result = await screenPick([jpeg, video], options)
    expect(result).toEqual({ accepted: [jpeg, video], refused: [], heavy: [] })
  })

  it('refuses a text file and a pdf by their declared type, naming them', async () => {
    const txt = new File(['hello'], 'note.txt', { type: 'text/plain' })
    const pdf = new File([bytes(0x25, 0x50, 0x44, 0x46, 0)], 'a.pdf', { type: 'application/pdf' })
    const result = await screenPick([txt, jpeg, pdf], options)
    expect(result.accepted).toEqual([jpeg])
    expect(result.refused).toEqual(['note.txt', 'a.pdf'])
  })

  it('refuses a text file renamed .jpg, by its first bytes', async () => {
    const fake = new File(['this is not a picture\n'], 'fake.jpg', { type: 'image/jpeg' })
    expect((await screenPick([fake], options)).refused).toEqual(['fake.jpg'])
  })

  it('refuses an empty file', async () => {
    const empty = new File([], 'empty.jpg', { type: 'image/jpeg' })
    expect((await screenPick([empty], options)).refused).toEqual(['empty.jpg'])
  })

  it('leaves a file with no type, and a binary header, to the server', async () => {
    const heic = new File([bytes(0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70)], 'b.heic', { type: '' })
    expect((await screenPick([heic], options)).accepted).toEqual([heic])
  })

  it('leaves a generic octet-stream file, as a document provider reports it, to the bytes', async () => {
    const heic = new File([bytes(0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70)], 'b.heic', {
      type: 'application/octet-stream',
    })
    expect((await screenPick([heic], options)).accepted).toEqual([heic])
  })

  it('names two files of the same name once', async () => {
    const a = new File(['x'], 'image.txt', { type: 'text/plain' })
    const b = new File(['y'], 'image.txt', { type: 'text/plain' })
    expect((await screenPick([a, b], options)).refused).toEqual(['image.txt'])
  })

  it('does not take a video when the host did not allow them', async () => {
    const video = new File([bytes(0, 0, 0, 24)], 'c.mp4', { type: 'video/mp4' })
    const result = await screenPick([video], { ...options, clipsAllowed: false })
    expect(result.refused).toEqual(['c.mp4'])
  })

  it('warns, without refusing, about a photograph heavier than the box takes', async () => {
    const big = new File([bytes(0xff, 0xd8, ...new Array<number>(2_000).fill(0))], 'big.jpg', {
      type: 'image/jpeg',
    })
    const result = await screenPick([big], options)
    expect(result.accepted).toEqual([big])
    expect(result.heavy).toEqual(['big.jpg'])
  })
})
