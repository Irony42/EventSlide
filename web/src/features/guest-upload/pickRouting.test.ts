import { describe, expect, it } from 'vitest'
import { sortPick } from './pickRouting'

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
