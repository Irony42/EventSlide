import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { ApiProvider } from '../../../lib/ApiProvider'
import { ApiError } from '../../../lib/http'
import { fr } from '../../../lib/i18n/fr'
import { fakeApi } from '../../../testing/renderWithProviders'
import { useUploadQueue } from './useUploadQueue'
import type { SettledOutcome, UploadOutbox } from './useUploadQueue'
import type { ReactNode } from 'react'
import type { Api, UploadInput } from '../../../lib/api/client'
import type { UploadResponse } from '../../../lib/api/dto'
import { deferred } from '../../../testing/deferred'

/**
 * The queue is where a guest's photos are won or lost, so it is tested directly
 * rather than only through the screen: sequencing, retries and the object URLs are
 * hard to observe from rendered markup and easy to get wrong.
 */

const SLUG = 'camille-et-sacha'

const aPhotoFile = (name: string): File =>
  new File([new Uint8Array([0xff, 0xd8, 0xff])], name, { type: 'image/jpeg' })

const accepted = (photoId: string): UploadResponse => ({
  results: [{ index: 0, status: 'accepted', photoId }],
})

const duplicated = (photoId: string): UploadResponse => ({
  results: [{ index: 0, status: 'duplicate', photoId }],
})

const refused = (code: string): UploadResponse => ({
  results: [{ index: 0, status: 'rejected', code }],
})

interface MountOptions {
  readonly resize?: (file: File) => Promise<File>
  readonly onSettled?: (outcome: SettledOutcome) => void
  readonly outbox?: UploadOutbox
  readonly pause?: (ms: number, signal: AbortSignal) => Promise<void>
}

const mount = (api: Api, options: MountOptions = {}) => {
  // The resize step is injected: jsdom has no canvas, and the real one has its own
  // test. That injection point is the only reason this hook is testable at all.
  const resize = options.resize ?? ((file: File) => Promise.resolve(file))
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <ApiProvider api={api}>{children}</ApiProvider>
  )

  return renderHook(
    () =>
      useUploadQueue({
        slug: SLUG,
        resize,
        ...(options.onSettled ? { onSettled: options.onSettled } : {}),
        ...(options.outbox ? { outbox: options.outbox } : {}),
        ...(options.pause ? { pause: options.pause } : {}),
      }),
    { wrapper },
  )
}

describe('useUploadQueue', () => {
  it('sends the photos one after another, never side by side', async () => {
    // Four parallel uploads on a saturated venue Wi-Fi finish later than four in a
    // row, and they make the progress bars meaningless while they do it.
    const log: string[] = []
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        const name = input.files[0]?.name ?? 'inconnue'
        log.push(`début ${name}`)
        await Promise.resolve()
        await Promise.resolve()
        log.push(`fin ${name}`)
        return accepted(`photo-${name}`)
      }),
    })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() =>
      expect(result.current.items.map((item) => item.state)).toEqual(['done', 'done']),
    )
    expect(log).toEqual(['début un.jpg', 'fin un.jpg', 'début deux.jpg', 'fin deux.jpg'])
    expect(result.current.items[0]?.photoId).toBe('photo-un.jpg')
  })

  it('shrinks a photo before it goes up', async () => {
    const sent: string[] = []
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        sent.push(input.files[0]?.name ?? 'inconnue')
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api, { resize: () => Promise.resolve(aPhotoFile('reduite.jpg')) })

    act(() => result.current.add([aPhotoFile('originale.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))
    expect(sent).toEqual(['reduite.jpg'])
  })

  it('sends the original when shrinking fails, rather than losing the photo', async () => {
    const sent: string[] = []
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        sent.push(input.files[0]?.name ?? 'inconnue')
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api, { resize: () => Promise.reject(new Error('codec')) })

    act(() => result.current.add([aPhotoFile('originale.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))
    expect(sent).toEqual(['originale.jpg'])
  })

  it('reports the bytes actually leaving the phone', async () => {
    const gate = deferred()
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        input.onProgress?.({ loaded: 30, total: 100, percent: 30 })
        await gate.promise
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.progress).toBe(30))
    expect(result.current.items[0]?.state).toBe('uploading')

    await act(async () => {
      gate.resolve()
    })
    await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))
  })

  it('carries the batch caption to the server', async () => {
    const api = fakeApi({ uploadPhotos: vi.fn(async () => accepted('photo-1')) })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send('Les confettis', null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))
    expect(api.uploadPhotos).toHaveBeenCalledWith(
      SLUG,
      expect.objectContaining({ caption: 'Les confettis' }),
    )
  })

  it('offers a retry after a dropped connection, and keeps the file for it', async () => {
    let attempt = 0
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => {
        attempt += 1
        if (attempt === 1) throw ApiError.network()
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    expect(result.current.items[0]?.retryable).toBe(true)
    expect(result.current.items[0]?.error).toBe(fr.errors.network)
    // The file is still there, which is the whole point of retrying rather than
    // asking the guest to find the photo again.
    expect(result.current.items[0]?.file.name).toBe('confettis.jpg')

    act(() => result.current.retry(result.current.items[0]?.id ?? ''))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))
  })

  it('offers no retry for a request the server refused on its merits', async () => {
    // An unsupported format fails identically the second time, and a button that
    // cannot work is worse than no button.
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => {
        throw new ApiError(415, 'image.unsupportedFormat')
      }),
    })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('film.mov')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    expect(result.current.items[0]?.retryable).toBe(false)
    expect(result.current.items[0]?.error).toBe(fr.errors['image.unsupportedFormat'])
  })

  describe('when every upload slot of the event is held (429 upload.busy)', () => {
    const slotsFull = () => new ApiError(429, 'upload.busy', { retryAfterSeconds: 2 })
    /** A pause that takes no real time, and remembers what it was asked to wait. */
    const recordingPause = () => {
      const waits: number[] = []
      const pause = vi.fn(async (ms: number) => {
        waits.push(ms)
      })
      return { waits, pause }
    }

    it('waits its turn and sends the photo, without the guest pressing anything', async () => {
      // 08/12 in production: a clip leaving a phone held the event's only slot for five
      // minutes, and the photos sent beside it failed at once.
      let attempt = 0
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          attempt += 1
          if (attempt < 3) throw slotsFull()
          return accepted('photo-1')
        }),
      })
      const { waits, pause } = recordingPause()
      const { result } = mount(api, { pause })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))
      expect(api.uploadPhotos).toHaveBeenCalledTimes(3)
      // The server's own figure first, then longer: every ask spends the guest's allowance.
      expect(waits).toEqual([2_000, 4_000])
    })

    it('tells the guest, and offers the retry, when the box stays full past its patience', async () => {
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw slotsFull()
        }),
      })
      const { waits, pause } = recordingPause()
      const { result } = mount(api, { pause })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
      // Two minutes of doubling waits, eight requests in all, then the guest is told.
      expect(waits.reduce((sum, wait) => sum + wait, 0)).toBe(120_000)
      expect(api.uploadPhotos).toHaveBeenCalledTimes(8)
      expect(result.current.items[0]?.error).toBe(fr.errors['upload.busy'])
      // A full box is not the photo's fault: the same bytes may well go through next time.
      expect(result.current.items[0]?.retryable).toBe(true)
    })

    it('waits once for a whole batch: the photos after one that gave up try once, not two minutes each', async () => {
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw slotsFull()
        }),
      })
      const { waits, pause } = recordingPause()
      const { result } = mount(api, { pause })

      act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() =>
        expect(result.current.items.map((item) => item.state)).toEqual(['failed', 'failed']),
      )
      expect(waits.reduce((sum, wait) => sum + wait, 0)).toBe(120_000)
      expect(api.uploadPhotos).toHaveBeenCalledTimes(9)
      expect(result.current.items.every((item) => item.retryable)).toBe(true)
    })

    it('gives a press of “Réessayer” its own patience, rather than one try against the spent one', async () => {
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw slotsFull()
        }),
      })
      const { waits, pause } = recordingPause()
      const { result } = mount(api, { pause })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))
      await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
      expect(api.uploadPhotos).toHaveBeenCalledTimes(8)

      act(() => result.current.retry(result.current.items[0]?.id ?? ''))

      await waitFor(() => expect(api.uploadPhotos).toHaveBeenCalledTimes(16))
      await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
      expect(waits.reduce((sum, wait) => sum + wait, 0)).toBe(240_000)
    })

    it('starts from the shortest wait again once a photo got through', async () => {
      // un.jpg waits twice and goes; deux.jpg then meets a full box and waits two seconds,
      // not the eight the run had climbed to.
      const answers = ['busy', 'busy', 'ok', 'busy', 'ok']
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          if (answers.shift() === 'busy') throw slotsFull()
          return accepted('photo')
        }),
      })
      const { waits, pause } = recordingPause()
      const { result } = mount(api, { pause })

      act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() =>
        expect(result.current.items.map((item) => item.state)).toEqual(['done', 'done']),
      )
      expect(waits).toEqual([2_000, 4_000, 2_000])
    })

    it('stops waiting when the guest takes the photo back', async () => {
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw slotsFull()
        }),
      })
      const waiting = deferred()
      const pause = vi.fn(
        (_ms: number, signal: AbortSignal) =>
          new Promise<void>((_resolve, reject) => {
            waiting.resolve()
            signal.addEventListener('abort', () =>
              reject(new DOMException('cancelled', 'AbortError')),
            )
          }),
      )
      const { result } = mount(api, { pause })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))
      await act(async () => {
        await waiting.promise
      })

      act(() => result.current.remove(result.current.items[0]?.id ?? ''))

      await waitFor(() => expect(result.current.sending).toBe(false))
      expect(api.uploadPhotos).toHaveBeenCalledTimes(1)
      expect(result.current.items).toHaveLength(0)
    })
  })

  it('offers no retry for a photo the server judged one file at a time', async () => {
    const api = fakeApi({ uploadPhotos: vi.fn(async () => refused('photo.pixelBudgetExceeded')) })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('bombe.png')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    expect(result.current.items[0]?.retryable).toBe(false)
    expect(result.current.items[0]?.error).toBe(fr.errors['photo.pixelBudgetExceeded'])
  })

  it('treats a photo already in the event as reassurance, not as an error', async () => {
    const api = fakeApi({ uploadPhotos: vi.fn(async () => duplicated('photo-1')) })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('duplicate'))
    expect(result.current.items[0]?.error).toBeNull()
    expect(result.current.items[0]?.photoId).toBe('photo-1')
  })

  it('releases the preview of a photo the guest takes back', () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    const { result } = mount(fakeApi())

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    const preview = result.current.items[0]?.previewUrl ?? ''
    act(() => result.current.remove(result.current.items[0]?.id ?? ''))

    expect(result.current.items).toHaveLength(0)
    expect(revoke).toHaveBeenCalledWith(preview)
  })

  it('takes a row back only once, however many times the guest taps', () => {
    // A thumb on a phone double-taps, and the second tap can carry the id of a row
    // that is already gone. Revoking its preview again would be revoking a URL the
    // next selection may already have been handed.
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    const { result } = mount(fakeApi())
    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    const id = result.current.items[0]?.id ?? ''
    act(() => result.current.remove(id))

    act(() => result.current.remove(id))

    expect(result.current.items).toHaveLength(0)
    expect(revoke).toHaveBeenCalledTimes(1)
  })

  it('releases every preview when the screen goes away', () => {
    // Thirty photos selected is thirty full-resolution bitmaps pinned in memory.
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    const { result, unmount } = mount(fakeApi())

    act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
    const previews = result.current.items.map((item) => item.previewUrl)
    unmount()

    expect(revoke).toHaveBeenCalledWith(previews[0])
    expect(revoke).toHaveBeenCalledWith(previews[1])
  })

  it('stops an upload the guest takes back mid-flight', async () => {
    const signals: AbortSignal[] = []
    const gate = deferred()
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        if (input.signal) signals.push(input.signal)
        await gate.promise
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(signals).toHaveLength(1))

    act(() => result.current.remove(result.current.items[0]?.id ?? ''))

    // Left running, the request would spend the guest's remaining bandwidth on a
    // photo they have already taken back.
    expect(signals[0]?.aborted).toBe(true)
    expect(result.current.items).toHaveLength(0)
  })

  it('lets a photo that arrived leave the queue when the next selection arrives', async () => {
    // `upload-item-<n>` is positional, and it is the contract the e2e suite reads: a
    // photo that has arrived must not hold index 0 against the next selection.
    const api = fakeApi({ uploadPhotos: vi.fn(async () => accepted('photo-1')) })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('un.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))

    act(() => result.current.add([aPhotoFile('deux.jpg')]))

    expect(result.current.items.map((item) => item.file.name)).toEqual(['deux.jpg'])
    expect(result.current.sendableCount).toBe(1)
  })

  it('tells the screen when a batch has settled, so the guest’s own list refreshes', async () => {
    const onSettled = vi.fn()
    const api = fakeApi({ uploadPhotos: vi.fn(async () => accepted('photo-1')) })
    const { result } = mount(api, { onSettled })

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1))
  })

  describe('what a settled batch says about how it went (INV-5)', () => {
    it('says every photo is sent when they all arrived', async () => {
      const onSettled = vi.fn()
      const api = fakeApi({ uploadPhotos: vi.fn(async () => accepted('photo-1')) })
      const { result } = mount(api, { onSettled })

      act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
      act(() => result.current.send('Légende', null))

      await waitFor(() =>
        expect(onSettled).toHaveBeenCalledWith({ allSent: true, caption: 'Légende' }),
      )
    })

    it('says it is not when one photo failed, so the caption is kept for the retry', async () => {
      const onSettled = vi.fn()
      const api = fakeApi({
        uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) =>
          input.files[0]?.name === 'film.mov'
            ? refused('photo.unsupportedType')
            : accepted('photo-1'),
        ),
      })
      const { result } = mount(api, { onSettled })

      act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('film.mov')]))
      act(() => result.current.send('Légende', null))

      await waitFor(() =>
        expect(onSettled).toHaveBeenCalledWith({ allSent: false, caption: 'Légende' }),
      )
    })

    it('counts a photo held for the network as sent, since the caption went into its entry', async () => {
      const onSettled = vi.fn()
      const outbox: UploadOutbox = {
        ready: true,
        enqueue: vi.fn(async () => 'entry-1'),
        discard: vi.fn(async () => undefined),
      }
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw ApiError.network()
        }),
      })
      const { result } = mount(api, { onSettled, outbox })

      act(() => result.current.add([aPhotoFile('un.jpg')]))
      act(() => result.current.send('Légende', null))

      await waitFor(() =>
        expect(onSettled).toHaveBeenCalledWith({ allSent: true, caption: 'Légende' }),
      )
      expect(outbox.enqueue).toHaveBeenCalledWith(expect.anything(), 'Légende', null, null)
    })
  })

  it('reports each photo of a batch on its own, so one refusal does not take the rest', async () => {
    // Eight photos on venue Wi-Fi: partial success is the normal outcome here, not an
    // error. A batch that failed as a unit would make a guest re-send the seven that
    // arrived to get the eighth through.
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) =>
        input.files[0]?.name === 'film.mov'
          ? refused('image.unsupportedFormat')
          : accepted(`photo-${input.files[0]?.name ?? ''}`),
      ),
    })
    const { result } = mount(api)

    act(() =>
      result.current.add([aPhotoFile('un.jpg'), aPhotoFile('film.mov'), aPhotoFile('trois.jpg')]),
    )
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.sending).toBe(false))
    expect(result.current.items.map((item) => item.state)).toEqual(['done', 'failed', 'done'])
  })

  it('retries only the photo that failed', async () => {
    const sent: string[] = []
    let firstAttempt = true
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        const name = input.files[0]?.name ?? ''
        sent.push(name)
        if (name === 'deux.jpg' && firstAttempt) {
          firstAttempt = false
          throw ApiError.network()
        }
        return accepted(`photo-${name}`)
      }),
    })
    const { result } = mount(api)
    act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[1]?.state).toBe('failed'))

    act(() => result.current.retry(result.current.items[1]?.id ?? ''))

    await waitFor(() => expect(result.current.items[1]?.state).toBe('done'))
    // The photo that arrived is not sent a second time: the server would answer
    // `duplicate` and the guest would pay for the bytes twice.
    expect(sent).toEqual(['un.jpg', 'deux.jpg', 'deux.jpg'])
  })

  it('tells a guest what to do when the event has run out of room', async () => {
    // A quota is the one refusal a guest can act on, and only by telling somebody —
    // so the sentence names the organiser instead of suggesting a retry.
    const api = fakeApi({ uploadPhotos: vi.fn(async () => refused('event.quotaExceeded')) })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    expect(result.current.items[0]?.error).toBe(fr.errors['event.quotaExceeded'])
    expect(result.current.items[0]?.retryable).toBe(false)
  })

  it('keeps the photos still waiting to be sent when the guest picks more', async () => {
    // Only what has arrived is cleared. A pending photo dropped here is a photo the
    // guest selected and never sees again.
    const gate = deferred()
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => {
        await gate.promise
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api)
    act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('uploading'))

    act(() => result.current.add([aPhotoFile('trois.jpg')]))

    expect(result.current.items.map((item) => item.file.name)).toEqual([
      'un.jpg',
      'deux.jpg',
      'trois.jpg',
    ])
    act(() => gate.resolve())
    await waitFor(() => expect(result.current.sending).toBe(false))
  })

  it('does not send a photo the guest removed while it was queued behind another', async () => {
    const sent: string[] = []
    const gate = deferred()
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        sent.push(input.files[0]?.name ?? '')
        await gate.promise
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api)
    act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(sent).toEqual(['un.jpg']))

    act(() => result.current.remove(result.current.items[1]?.id ?? ''))
    act(() => gate.resolve())

    await waitFor(() => expect(result.current.sending).toBe(false))
    expect(sent).toEqual(['un.jpg'])
  })

  it('does not send a photo the guest removed while it was being shrunk', async () => {
    const sent: string[] = []
    const shrinking = deferred()
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        sent.push(input.files[0]?.name ?? '')
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api, {
      resize: async (file: File) => {
        await shrinking.promise
        return file
      },
    })
    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('preparing'))

    act(() => result.current.remove(result.current.items[0]?.id ?? ''))
    act(() => shrinking.resolve())

    await waitFor(() => expect(result.current.sending).toBe(false))
    expect(sent).toEqual([])
  })

  it('carries on with the batch when the guest cancels one upload mid-flight', async () => {
    // The abort is the queue's own doing, so it is not a failure — and above all it
    // must not stop the photos queued behind it.
    const api = fakeApi({
      uploadPhotos: vi.fn(
        async (_slug: string, input: UploadInput) =>
          new Promise<UploadResponse>((resolve, reject) => {
            if (input.files[0]?.name !== 'un.jpg') {
              resolve(accepted('photo-2'))
              return
            }
            // The real transport rethrows the browser's `AbortError` untouched.
            input.signal?.addEventListener('abort', () => {
              reject(new DOMException('The user aborted a request.', 'AbortError'))
            })
          }),
      ),
    })
    const { result } = mount(api)
    act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('uploading'))

    act(() => result.current.remove(result.current.items[0]?.id ?? ''))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))
    expect(result.current.items.map((item) => item.file.name)).toEqual(['deux.jpg'])
  })

  it('offers a retry when the server said nothing at all about the photo', async () => {
    // A 200 with an empty `results` is a server this build does not understand. The
    // photo is not lost: the row says so and the guest can press again.
    const api = fakeApi({
      uploadPhotos: vi.fn(async (): Promise<UploadResponse> => ({ results: [] })),
    })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    expect(result.current.items[0]?.error).toBe(fr.errors.unknown)
    expect(result.current.items[0]?.retryable).toBe(true)
  })

  it('says something in French when an upload fails for a reason with no error code', async () => {
    // Anything that is not an `ApiError` is a bug in this build, and its message is an
    // internal English string. A guest must never be shown one.
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => {
        throw new TypeError('Cannot read properties of undefined')
      }),
    })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('confettis.jpg')]))
    act(() => result.current.send(null, null))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    expect(result.current.items[0]?.error).toBe(fr.errors.unknown)
  })

  it('sends each photo once when a guest taps “Envoyer” twice', async () => {
    // A thumb on a phone double-taps. Two runs over the same queue would upload every
    // photo twice and make the server answer `duplicate` for half of them.
    const gate = deferred()
    const api = fakeApi({
      uploadPhotos: vi.fn(async () => {
        await gate.promise
        return accepted('photo-1')
      }),
    })
    const { result } = mount(api)
    act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))

    act(() => result.current.send(null, null))
    act(() => result.current.send(null, null))
    act(() => gate.resolve())

    await waitFor(() => expect(result.current.sending).toBe(false))
    expect(api.uploadPhotos).toHaveBeenCalledTimes(2)
  })

  /**
   * The offline outbox, from the queue's side.
   *
   * The queue's job here is narrow and worth stating: hand a photo over when the
   * network — not the server — refused it, and never claim a delivery the outbox did
   * not accept.
   */
  describe('with an outbox', () => {
    const anOutbox = (overrides: Partial<UploadOutbox> = {}): UploadOutbox => ({
      ready: true,
      enqueue: vi.fn(async () => 'entry-1'),
      discard: vi.fn(async () => undefined),
      ...overrides,
    })

    it('keeps a photo the connection dropped instead of reporting a failure', async () => {
      // The heart of it. A row saying "Échec" with a button only helps a guest who is
      // still looking at their phone, and at 21:30 at a wedding they are not.
      const outbox = anOutbox()
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw ApiError.network()
        }),
      })
      const { result } = mount(api, { outbox })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send('Les confettis', null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('queued'))
      expect(result.current.items[0]?.error).toBeNull()
      expect(result.current.items[0]?.outboxId).toBe('entry-1')
      expect(outbox.enqueue).toHaveBeenCalledWith(expect.any(File), 'Les confettis', null, null)
    })

    it('keeps a photo the box stopped waiting for (408), to send it again', async () => {
      const outbox = anOutbox()
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw new ApiError(408, 'upload.timedOut')
        }),
      })
      const { result } = mount(api, { outbox })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('queued'))
      expect(result.current.items[0]?.outboxId).toBe('entry-1')
    })

    it('does not store a photo the guest took back mid-flight, though its request ended in an abort', async () => {
      // To the outbox an abort looks like a dropped connection — the request ended without
      // an answer — so the filter on `AbortError` is all that stands between "the guest took
      // this photo back" and the photo going up ten minutes later, from a row nobody can see.
      const outbox = anOutbox()
      const api = fakeApi({
        uploadPhotos: vi.fn(
          async (_slug: string, input: UploadInput) =>
            new Promise<UploadResponse>((resolve, reject) => {
              if (input.files[0]?.name !== 'un.jpg') {
                resolve(accepted('photo-2'))
                return
              }
              input.signal?.addEventListener('abort', () => {
                reject(new DOMException('The user aborted a request.', 'AbortError'))
              })
            }),
        ),
      })
      const { result } = mount(api, { outbox })
      act(() => result.current.add([aPhotoFile('un.jpg'), aPhotoFile('deux.jpg')]))
      act(() => result.current.send(null, null))
      await waitFor(() => expect(result.current.items[0]?.state).toBe('uploading'))

      act(() => result.current.remove(result.current.items[0]?.id ?? ''))

      // The queue is sequential: the second photo settling means the first one's catch has run.
      await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))
      expect(outbox.enqueue).not.toHaveBeenCalled()
    })

    it('keeps a photo a server that could not answer would have taken', async () => {
      const outbox = anOutbox()
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw new ApiError(503, 'unknown')
        }),
      })
      const { result } = mount(api, { outbox })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('queued'))
    })

    it('keeps a photo whose body reached the server incomplete', async () => {
      const outbox = anOutbox()
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw new ApiError(400, 'upload.rejected')
        }),
      })
      const { result } = mount(api, { outbox })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('queued'))
    })

    it('offers to send it again when the phone cannot keep it', async () => {
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw new ApiError(400, 'upload.rejected')
        }),
      })
      const { result } = mount(api, {
        outbox: anOutbox({ enqueue: vi.fn(async () => null) }),
      })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
      expect(result.current.items[0]?.retryable).toBe(true)
    })

    it('reports a photo the server refused on its merits, and stores nothing', async () => {
      // An unsupported format fails identically on the tenth attempt. Queueing it would
      // spend the guest's battery proving that.
      const outbox = anOutbox()
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => refused('image.unsupportedFormat')),
      })
      const { result } = mount(api, { outbox })

      act(() => result.current.add([aPhotoFile('document.pdf')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
      expect(outbox.enqueue).not.toHaveBeenCalled()
    })

    it('does not even try the network when the browser knows it is offline', async () => {
      // Watching a progress bar fail is worse than being told the truth immediately.
      const outbox = anOutbox()
      const api = fakeApi()
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const { result } = mount(api, { outbox })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('queued'))
      expect(api.uploadPhotos).not.toHaveBeenCalled()
    })

    it('reports the failure when the outbox will not take the photo', async () => {
      // A browser at its storage quota. A row that says "en attente du réseau" when
      // nothing is holding the bytes is the one lie this surface must not tell.
      const outbox = anOutbox({ enqueue: vi.fn(async () => null) })
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw ApiError.network()
        }),
      })
      const { result } = mount(api, { outbox })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
      expect(result.current.items[0]?.retryable).toBe(true)
    })

    it('reports the failure when the kill switch left no outbox to use', async () => {
      const outbox = anOutbox({ ready: false })
      const api = fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw ApiError.network()
        }),
      })
      const { result } = mount(api, { outbox })

      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))

      await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
      expect(outbox.enqueue).not.toHaveBeenCalled()
    })
  })

  /**
   * Reconciling the rows with a drain that happened after the fact — possibly minutes
   * later, possibly while the guest was on another screen.
   */
  describe('settle', () => {
    const queueOne = async (result: { current: ReturnType<typeof useUploadQueue> }) => {
      act(() => result.current.add([aPhotoFile('confettis.jpg')]))
      act(() => result.current.send(null, null))
      await waitFor(() => expect(result.current.items[0]?.state).toBe('queued'))
    }

    const offlineApi = () =>
      fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw ApiError.network()
        }),
      })

    it('marks the rows a drain delivered as sent', async () => {
      const outbox: UploadOutbox = {
        ready: true,
        enqueue: vi.fn(async () => 'entry-1'),
        discard: vi.fn(async () => undefined),
      }
      const { result } = mount(offlineApi(), { outbox })
      await queueOne(result)

      act(() =>
        result.current.settle({
          sent: ['entry-1'],
          discarded: [],
          remaining: 0,
          refusals: [],
          retryAfterMs: null,
        }),
      )

      expect(result.current.items[0]?.state).toBe('done')
      expect(result.current.items[0]?.progress).toBe(100)
      expect(result.current.items[0]?.outboxId).toBeNull()
    })

    it('leaves alone a row the drain did not reach', async () => {
      // The outbox may hold photos from an earlier visit that no row here represents.
      // Settling by count instead of by id would mark the wrong one "Envoyée".
      const outbox: UploadOutbox = {
        ready: true,
        enqueue: vi.fn(async () => 'entry-1'),
        discard: vi.fn(async () => undefined),
      }
      const { result } = mount(offlineApi(), { outbox })
      await queueOne(result)

      act(() =>
        result.current.settle({
          sent: ['entry-from-yesterday'],
          discarded: [],
          remaining: 1,
          refusals: [],
          retryAfterMs: 1_000,
        }),
      )

      expect(result.current.items[0]?.state).toBe('queued')
    })

    it('says so, and offers no retry, when the outbox gave a photo up', async () => {
      // Expired, out of attempts, or refused on its merits. A retry button would be
      // dishonest for the third case and pointless for the first two.
      const outbox: UploadOutbox = {
        ready: true,
        enqueue: vi.fn(async () => 'entry-1'),
        discard: vi.fn(async () => undefined),
      }
      const { result } = mount(offlineApi(), { outbox })
      await queueOne(result)

      act(() =>
        result.current.settle({
          sent: [],
          discarded: ['entry-1'],
          remaining: 0,
          refusals: [],
          retryAfterMs: null,
        }),
      )

      expect(result.current.items[0]?.state).toBe('failed')
      expect(result.current.items[0]?.error).toBe(fr.upload.itemExpiredHint)
      expect(result.current.items[0]?.retryable).toBe(false)
    })

    it('forgets the stored bytes when a guest takes a queued row back', async () => {
      // Removing only the row would leave the photo on the device, and it would appear
      // on the wall ten minutes later with nothing on screen to explain it.
      const outbox: UploadOutbox = {
        ready: true,
        enqueue: vi.fn(async () => 'entry-1'),
        discard: vi.fn(async () => undefined),
      }
      const { result } = mount(offlineApi(), { outbox })
      await queueOne(result)

      act(() => result.current.remove(result.current.items[0]?.id ?? ''))

      expect(outbox.discard).toHaveBeenCalledWith('entry-1')
      expect(result.current.items).toHaveLength(0)
    })
  })
})

/**
 * What the pane folds its rows into one line on: whether the batch is finished and all of it
 * arrived, and the counts. The rule is `summarizeBatch` (tested alone in `queueBatch.test.ts`);
 * these are the same rule as the queue's own states drive it, including the retry that turns a
 * failure into an arrival.
 */
describe('useUploadQueue: the batch summary', () => {
  /** An upload that answers each photo from a list, in order, and repeats the last answer. */
  const answering = (...answers: readonly (UploadResponse | Error)[]): Api => {
    let call = 0
    return fakeApi({
      uploadPhotos: vi.fn(async () => {
        const answer = answers[Math.min(call, answers.length - 1)]
        call += 1
        if (answer instanceof Error) throw answer
        if (answer === undefined) throw new Error('no answer given')
        return answer
      }),
    })
  }

  const sendAll = async (result: { current: ReturnType<typeof useUploadQueue> }, count: number) => {
    act(() => result.current.add(Array.from({ length: count }, (_u, i) => aPhotoFile(`p${i}.jpg`))))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.sending).toBe(false))
  }

  it('is not finished before anything is picked, nor while photos are only waiting to be sent', () => {
    const { result } = mount(fakeApi())
    expect(result.current.batch.settledOk).toBe(false)

    act(() => result.current.add([aPhotoFile('un.jpg')]))

    expect(result.current.batch.settledOk).toBe(false)
  })

  it('is not finished while a photo is still being sent, and is once the last one has arrived', async () => {
    const hold = deferred()
    const api = fakeApi({
      uploadPhotos: vi.fn(async (_slug: string, input: UploadInput) => {
        if (input.files[0]?.name === 'p1.jpg') await hold.promise
        return accepted(`photo-${input.files[0]?.name}`)
      }),
    })
    const { result } = mount(api)

    act(() => result.current.add([aPhotoFile('p0.jpg'), aPhotoFile('p1.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('done'))

    // One has arrived and one is on its way: nothing folds yet.
    expect(result.current.batch.settledOk).toBe(false)

    hold.resolve()
    await waitFor(() => expect(result.current.batch.settledOk).toBe(true))
    expect(result.current.batch.arrived).toBe(2)
  })

  it('counts the photos the event already held apart from the new ones', async () => {
    const { result } = mount(answering(accepted('a'), duplicated('b'), duplicated('c')))

    await sendAll(result, 3)

    expect(result.current.batch).toMatchObject({
      settledOk: true,
      arrived: 3,
      alreadyThere: 2,
      photoIds: ['a', 'b', 'c'],
    })
  })

  it('never calls a batch with a failure finished, and keeps the failed row to be retried', async () => {
    const { result } = mount(answering(accepted('a'), ApiError.network()))

    await sendAll(result, 2)

    expect(result.current.items.map((item) => item.state)).toEqual(['done', 'failed'])
    expect(result.current.batch.settledOk).toBe(false)
    expect(result.current.batch.arrived).toBe(1)
  })

  it('is finished once the failed photo has been retried and has arrived', async () => {
    const { result } = mount(answering(accepted('a'), ApiError.network(), accepted('b')))
    await sendAll(result, 2)
    expect(result.current.batch.settledOk).toBe(false)

    act(() => result.current.retry(result.current.items[1]?.id ?? ''))
    await waitFor(() => expect(result.current.batch.settledOk).toBe(true))

    expect(result.current.batch).toMatchObject({ arrived: 2, alreadyThere: 0 })
  })

  it('is finished when the only failed photo is taken back, for what is left has arrived', async () => {
    const { result } = mount(answering(accepted('a'), ApiError.network()))
    await sendAll(result, 2)

    act(() => result.current.remove(result.current.items[1]?.id ?? ''))

    expect(result.current.batch).toMatchObject({ settledOk: true, arrived: 1 })
  })

  it('is not finished while a photo waits in the outbox, and is when the drain has delivered it', async () => {
    const outbox: UploadOutbox = {
      ready: true,
      enqueue: vi.fn(async () => 'entry-1'),
      discard: vi.fn(async () => undefined),
    }
    const { result } = mount(answering(ApiError.network()), { outbox })
    await sendAll(result, 1)
    expect(result.current.items[0]?.state).toBe('queued')
    expect(result.current.batch.settledOk).toBe(false)

    act(() =>
      result.current.settle({
        sent: ['entry-1'],
        discarded: [],
        refusals: [],
        remaining: 0,
        retryAfterMs: null,
      }),
    )

    // Arrived, but the drain does not say which photo the server made of it.
    expect(result.current.batch).toMatchObject({ settledOk: true, arrived: 1, photoIds: [] })
  })

  it('drops the arrived rows when asked, and never one still owed something', async () => {
    const { result } = mount(answering(accepted('a'), ApiError.network()))
    await sendAll(result, 2)

    act(() => result.current.clearSettled())

    expect(result.current.items.map((item) => item.file.name)).toEqual(['p1.jpg'])
    expect(result.current.batch.arrived).toBe(0)
  })

  it('releases the previews of the rows it drops', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    const { result } = mount(answering(accepted('a')))
    await sendAll(result, 1)
    const preview = result.current.items[0]?.previewUrl
    revoke.mockClear()

    act(() => result.current.clearSettled())

    expect(revoke).toHaveBeenCalledWith(preview)
  })

  it('starts a fresh batch when new photos are picked: the last one is gone and it is not finished', async () => {
    const { result } = mount(answering(accepted('a')))
    await sendAll(result, 1)
    expect(result.current.batch.settledOk).toBe(true)

    act(() => result.current.add([aPhotoFile('suite.jpg')]))

    expect(result.current.items.map((item) => item.file.name)).toEqual(['suite.jpg'])
    expect(result.current.batch).toMatchObject({ settledOk: false, arrived: 0, photoIds: [] })
  })
})

describe('useUploadQueue: the mission of each photo', () => {
  it('files each photo under the mission selected when it was picked, not the last one chosen', async () => {
    const uploadPhotos = vi.fn(async (_slug: string, input: UploadInput) =>
      accepted(`photo-${input.files[0]?.name ?? ''}`),
    )
    const { result } = mount(fakeApi({ uploadPhotos }))

    act(() => result.current.add([aPhotoFile('a.jpg')], 'mission-a'))
    act(() => result.current.add([aPhotoFile('b.jpg')], 'mission-b'))
    act(() => result.current.add([aPhotoFile('c.jpg')]))
    act(() => result.current.send(null))
    await waitFor(() => expect(result.current.sending).toBe(false))

    const sent = uploadPhotos.mock.calls.map(([, input]) => [input.files[0]?.name, input.missionId])
    expect(sent).toEqual([
      ['a.jpg', 'mission-a'],
      ['b.jpg', 'mission-b'],
      ['c.jpg', null],
    ])
  })

  it('keeps a photo’s own mission when it is retried', async () => {
    const uploadPhotos = vi
      .fn<(slug: string, input: UploadInput) => Promise<UploadResponse>>()
      .mockRejectedValueOnce(new ApiError(0, 'network'))
      .mockResolvedValue(accepted('photo-1'))
    const { result } = mount(fakeApi({ uploadPhotos }))

    act(() => result.current.add([aPhotoFile('a.jpg')], 'mission-a'))
    act(() => result.current.send(null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    act(() => result.current.add([aPhotoFile('b.jpg')], 'mission-b'))
    act(() => result.current.retry(result.current.items[0]?.id ?? ''))
    await waitFor(() => expect(uploadPhotos).toHaveBeenCalledTimes(2))

    expect(uploadPhotos.mock.calls[1]?.[1].missionId).toBe('mission-a')
  })
})

describe('useUploadQueue: what a row remembers of its own batch and of its own bytes', () => {
  it('retries a failed photo with the caption and challenge it was first sent with (BUG-21)', async () => {
    const uploadPhotos = vi
      .fn<(slug: string, input: UploadInput) => Promise<UploadResponse>>()
      .mockRejectedValueOnce(new ApiError(0, 'network'))
      .mockResolvedValue(accepted('photo-1'))
    const { result } = mount(fakeApi({ uploadPhotos }))

    act(() => result.current.add([aPhotoFile('a.jpg')]))
    act(() => result.current.send('Légende du premier lot', 'challenge-1'))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    act(() => result.current.add([aPhotoFile('b.jpg')]))
    act(() => result.current.send('Légende du second lot', 'challenge-2'))
    await waitFor(() => expect(result.current.items[1]?.state).toBe('done'))
    act(() => result.current.retry(result.current.items[0]?.id ?? ''))
    await waitFor(() => expect(uploadPhotos).toHaveBeenCalledTimes(3))

    const retried = uploadPhotos.mock.calls[2]?.[1]
    expect(retried?.files[0]?.name).toBe('a.jpg')
    expect(retried?.caption).toBe('Légende du premier lot')
    expect(retried?.challengeId).toBe('challenge-1')
  })

  it('stores a retried photo with its own caption and challenge, not the latest batch’s (BUG-21)', async () => {
    const enqueue = vi
      .fn<UploadOutbox['enqueue']>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue('entry-1')
    const outbox: UploadOutbox = { ready: true, enqueue, discard: vi.fn(async () => undefined) }
    const uploadPhotos = vi
      .fn<(slug: string, input: UploadInput) => Promise<UploadResponse>>()
      .mockRejectedValueOnce(new ApiError(0, 'network'))
      .mockResolvedValue(accepted('photo-b'))
    const { result } = mount(fakeApi({ uploadPhotos }), { outbox })

    act(() => result.current.add([aPhotoFile('a.jpg')]))
    act(() => result.current.send('Premier', 'challenge-1'))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    act(() => result.current.add([aPhotoFile('b.jpg')]))
    act(() => result.current.send('Second', 'challenge-2'))
    await waitFor(() => expect(result.current.items[1]?.state).toBe('done'))
    uploadPhotos.mockRejectedValueOnce(new ApiError(0, 'network'))
    act(() => result.current.retry(result.current.items[0]?.id ?? ''))

    await waitFor(() => expect(result.current.items[0]?.state).toBe('queued'))
    expect(enqueue).toHaveBeenLastCalledWith(expect.any(File), 'Premier', null, 'challenge-1')
  })

  it('sends a retry pressed during a send once the run ends (BUG-20)', async () => {
    const gate = deferred()
    const uploadPhotos = vi.fn(async (_slug: string, input: UploadInput) => {
      const name = input.files[0]?.name ?? ''
      if (name === 'a.jpg' && uploadPhotos.mock.calls.length === 1) throw new ApiError(0, 'network')
      if (name === 'b.jpg') await gate.promise
      return accepted(`photo-${name}`)
    })
    const { result } = mount(fakeApi({ uploadPhotos }))

    act(() => result.current.add([aPhotoFile('a.jpg'), aPhotoFile('b.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('failed'))
    await waitFor(() => expect(result.current.items[1]?.state).toBe('uploading'))

    act(() => result.current.retry(result.current.items[0]?.id ?? ''))
    gate.resolve()

    await waitFor(() =>
      expect(result.current.items.map((item) => item.state)).toEqual(['done', 'done']),
    )
    expect(uploadPhotos.mock.calls.map((call) => call[1].files[0]?.name)).toEqual([
      'a.jpg',
      'b.jpg',
      'a.jpg',
    ])
  })

  it('keeps a retry waiting for the run to end out of a batch sent meanwhile (BUG-21)', async () => {
    const gate = deferred()
    const uploadPhotos = vi.fn(async (_slug: string, input: UploadInput) => {
      const name = input.files[0]?.name ?? ''
      if (name === 'a.jpg' && uploadPhotos.mock.calls.length === 1) throw new ApiError(0, 'network')
      if (name === 'b.jpg') await gate.promise
      return accepted(`photo-${name}`)
    })
    const { result } = mount(fakeApi({ uploadPhotos }))
    act(() => result.current.add([aPhotoFile('a.jpg'), aPhotoFile('b.jpg')]))
    act(() => result.current.send('Premier', 'challenge-1'))
    await waitFor(() => expect(result.current.items[1]?.state).toBe('uploading'))
    act(() => result.current.retry(result.current.items[0]?.id ?? ''))

    act(() => result.current.send('Second', 'challenge-2'))
    gate.resolve()

    await waitFor(() => expect(uploadPhotos).toHaveBeenCalledTimes(3))
    expect(uploadPhotos.mock.calls[2]?.[1].caption).toBe('Premier')
  })

  it('does not keep the shrunk file of a row stored offline (BUG-19)', async () => {
    const shrunk = aPhotoFile('reduite.jpg')
    // Every Map that was handed the shrunk file, caught as it is written to: the hook's
    // `prepared` map is private, and what matters is whether it still holds the bytes.
    const holders = new Set<Map<unknown, unknown>>()
    const realSet = Map.prototype.set
    vi.spyOn(Map.prototype, 'set').mockImplementation(function (
      this: Map<unknown, unknown>,
      key: unknown,
      value: unknown,
    ) {
      if (value === shrunk) holders.add(this)
      return realSet.call(this, key, value)
    })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const outbox: UploadOutbox = {
      ready: true,
      enqueue: vi.fn(async () => 'entry-1'),
      discard: vi.fn(async () => undefined),
    }
    const { result } = mount(fakeApi(), { outbox, resize: () => Promise.resolve(shrunk) })

    act(() => result.current.add([aPhotoFile('originale.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('queued'))
    await waitFor(() => expect(result.current.sending).toBe(false))

    expect(holders.size).toBe(1)
    for (const holder of holders) expect([...holder.values()]).not.toContain(shrunk)
  })

  it('lets go of the shrunk file of a row the guest takes back (BUG-19)', async () => {
    const gate = deferred()
    const shrunk = aPhotoFile('reduite.jpg')
    const holders = new Set<Map<unknown, unknown>>()
    const realSet = Map.prototype.set
    vi.spyOn(Map.prototype, 'set').mockImplementation(function (
      this: Map<unknown, unknown>,
      key: unknown,
      value: unknown,
    ) {
      if (value === shrunk) holders.add(this)
      return realSet.call(this, key, value)
    })
    const uploadPhotos = vi.fn(async () => {
      await gate.promise
      return accepted('photo-1')
    })
    const { result } = mount(fakeApi({ uploadPhotos }), { resize: () => Promise.resolve(shrunk) })

    act(() => result.current.add([aPhotoFile('originale.jpg')]))
    act(() => result.current.send(null, null))
    await waitFor(() => expect(result.current.items[0]?.state).toBe('uploading'))
    act(() => result.current.remove(result.current.items[0]?.id ?? ''))

    for (const holder of holders) expect([...holder.values()]).not.toContain(shrunk)
    gate.resolve()
  })
})
