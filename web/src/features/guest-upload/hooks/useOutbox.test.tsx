import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { ApiProvider } from '../../../lib/ApiProvider'
import { ApiError } from '../../../lib/http'
import { MemoryOutbox } from '../../../lib/offline/memoryOutbox'
import { fakeApi } from '../../../testing/renderWithProviders'
import { useOutbox } from './useOutbox'
import type { ReactNode } from 'react'
import type { Api } from '../../../lib/api/client'
import type { DrainReport } from '../../../lib/offline/drainOutbox'
import type { OutboxStore } from '../../../lib/offline/outbox'
import { flushPromises } from '../../../testing/flushPromises'

/**
 * The photos the device is holding, and the moments it is worth trying again.
 *
 * Driven by the behaving in-memory store rather than by a stub: what matters here is
 * that the hook and the store agree about claims, counts and event scoping, and a stub
 * would agree with whatever the hook happened to do.
 */

const SLUG = 'camille-et-sacha'

const aPhotoFile = (name = 'confettis.jpg'): File =>
  new File([new Uint8Array([0xff, 0xd8, 0xff])], name, { type: 'image/jpeg' })

const accepted = () => ({
  results: [{ index: 0, status: 'accepted' as const, photoId: 'photo-1' }],
})

/** A photo left behind by an earlier visit, written straight into the store. */
const seed = (store: OutboxStore, fileName = 'hier.jpg') =>
  store.add(
    {
      slug: SLUG,
      bytes: new ArrayBuffer(3),
      fileName,
      fileType: 'image/jpeg',
      caption: null,
      missionId: null,
    },
    // Stamped now, not at a fixed instant: the outbox drops a photo whose event is
    // over, and a hard-coded epoch would make every one of these cases expired.
    Date.now(),
  )

interface MountOptions {
  readonly store?: OutboxStore
  readonly onDrained?: (report: DrainReport) => void
}

const wrapperFor = (api: Api) =>
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return <ApiProvider api={api}>{children}</ApiProvider>
  }

const mount = (api: Api, options: MountOptions = {}) => {
  const store = options.store ?? new MemoryOutbox()
  const rendered = renderHook(
    () =>
      useOutbox({
        slug: SLUG,
        open: () => Promise.resolve(store),
        ...(options.onDrained ? { onDrained: options.onDrained } : {}),
      }),
    { wrapper: wrapperFor(api) },
  )
  return { ...rendered, store }
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useOutbox', () => {
  it('opens a store and reports itself ready', async () => {
    const { result } = mount(fakeApi())

    await waitFor(() => expect(result.current.ready).toBe(true))
    expect(result.current.waiting).toBe(0)
  })

  describe('saying that it is sending', () => {
    /**
     * A store whose reads after the first (the opening count) each wait for the test, one at a time,
     * so what the screen is told while the drain is deciding what to send can be looked at at every
     * step rather than raced.
     */
    class HeldReads extends MemoryOutbox {
      reads = 0
      private readonly held: (() => void)[] = []

      releaseNext(): void {
        this.held.shift()?.()
      }

      override async list(slug: string) {
        this.reads += 1
        if (this.reads > 1) await new Promise<void>((resolve) => this.held.push(resolve))
        return super.list(slug)
      }
    }

    it('does not say it is sending when the outbox is empty, which every visit to the screen is', async () => {
      // Opening the screen, and coming back to its tab, drain. A guest with nothing waiting was shown
      // "Patientez, envoi en cours…" and had the feed link held, for as long as the store took to
      // answer that it was empty.
      const store = new HeldReads()
      const { result } = mount(fakeApi(), { store })
      await waitFor(() => expect(store.reads).toBeGreaterThan(1))

      for (let step = 0; step < 4; step += 1) {
        await act(async () => {})
        expect(result.current.draining).toBe(false)
        store.releaseNext()
      }
      await act(async () => {})
      expect(result.current.draining).toBe(false)
      expect(result.current.waiting).toBe(0)
    })

    it('says it is sending while a photo that was left behind goes up', async () => {
      const store = new MemoryOutbox()
      await seed(store)
      let finish: () => void = () => {}
      const uploadPhotos = vi.fn(
        () =>
          new Promise<ReturnType<typeof accepted>>((resolve) => {
            finish = () => resolve(accepted())
          }),
      )
      const { result } = mount(fakeApi({ uploadPhotos }), { store })

      await waitFor(() => expect(result.current.draining).toBe(true))
      await act(async () => finish())
      await waitFor(() => expect(result.current.draining).toBe(false))
      expect(result.current.waiting).toBe(0)
    })
  })

  it('keeps a photo, its caption and its name', async () => {
    const { result, store } = mount(fakeApi())
    await waitFor(() => expect(result.current.ready).toBe(true))

    await act(async () => {
      await result.current.enqueue(aPhotoFile(), 'Les confettis', null)
    })

    expect(result.current.waiting).toBe(1)
    const [held] = await store.list(SLUG)
    expect(held?.fileName).toBe('confettis.jpg')
    expect(held?.caption).toBe('Les confettis')
  })

  it('refuses a video rather than holding bytes it can never drain', async () => {
    // Not a size check and not an accident: the drain posts to the photo route, which
    // would refuse a clip for ever, and entries drain oldest first — so eighty
    // megabytes that can never leave sit in front of every photograph behind them. A
    // phone holding a clip it cannot send is a phone that never sends anything else.
    const { result, store } = mount(fakeApi())
    await waitFor(() => expect(result.current.ready).toBe(true))

    let entryId: string | null = 'not-yet'
    await act(async () => {
      entryId = await result.current.enqueue(
        new File([new Uint8Array([0, 0, 0, 0x18])], 'danse.mp4', { type: 'video/mp4' }),
        null,
        null,
      )
    })

    // `null` is the contract for "the outbox could not take it", which is what makes the
    // caller report the failure instead of promising a delivery nobody is left to make.
    expect(entryId).toBeNull()
    expect(await store.list(SLUG)).toEqual([])
    expect(result.current.waiting).toBe(0)
  })

  it('keeps the bytes, so the photo can actually be sent later', async () => {
    const { result, store } = mount(fakeApi())
    await waitFor(() => expect(result.current.ready).toBe(true))

    await act(async () => {
      await result.current.enqueue(aPhotoFile(), null, null)
    })

    const [held] = await store.list(SLUG)
    expect(new Uint8Array(held?.bytes ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([0xff, 0xd8, 0xff]),
    )
  })

  it('sends what a previous visit left behind, as soon as the screen opens', async () => {
    // The whole feature in one case: the guest closed the tab in the car park, and the
    // photos go up when they walk back into range.
    const store = new MemoryOutbox()
    await seed(store)
    const uploadPhotos = vi.fn(async () => accepted())

    const { result } = mount(fakeApi({ uploadPhotos }), { store })

    await waitFor(() => expect(uploadPhotos).toHaveBeenCalled())
    await waitFor(() => expect(result.current.waiting).toBe(0))
  })

  it('tells the screen which photos arrived, by id', async () => {
    const store = new MemoryOutbox()
    const stored = await seed(store)
    const onDrained = vi.fn()

    mount(fakeApi({ uploadPhotos: vi.fn(async () => accepted()) }), { store, onDrained })

    await waitFor(() => expect(onDrained).toHaveBeenCalled())
    expect(onDrained.mock.calls[0]?.[0]?.sent).toEqual([stored.entry.id])
  })

  it('keeps a photo the network refused, and says how many are waiting', async () => {
    const { result } = mount(
      fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw ApiError.network()
        }),
      }),
    )
    await waitFor(() => expect(result.current.ready).toBe(true))

    await act(async () => {
      await result.current.enqueue(aPhotoFile(), null, null)
    })
    await act(async () => {
      result.current.drain()
    })

    await waitFor(() => expect(result.current.waiting).toBe(1))
  })

  it('tries again when the connection comes back', async () => {
    // `online` and a tab becoming visible are the two events that correlate with a
    // connection existing. A poll would wake a phone in a pocket all evening.
    const uploadPhotos = vi.fn(async () => accepted())
    const { result } = mount(fakeApi({ uploadPhotos }))
    await waitFor(() => expect(result.current.ready).toBe(true))
    await act(async () => {
      await result.current.enqueue(aPhotoFile(), null, null)
    })
    uploadPhotos.mockClear()

    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    await waitFor(() => expect(uploadPhotos).toHaveBeenCalled())
  })

  it('does not try while the browser says it is offline', async () => {
    const uploadPhotos = vi.fn(async () => accepted())
    const { result } = mount(fakeApi({ uploadPhotos }))
    await waitFor(() => expect(result.current.ready).toBe(true))
    await act(async () => {
      await result.current.enqueue(aPhotoFile(), null, null)
    })
    uploadPhotos.mockClear()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    expect(uploadPhotos).not.toHaveBeenCalled()
  })

  it('forgets a photo the guest took back', async () => {
    // Without this, removing the row would hide the photo and upload it anyway ten
    // minutes later, with nothing on screen to explain where it came from.
    const { result, store } = mount(
      fakeApi({
        uploadPhotos: vi.fn(async () => {
          throw ApiError.network()
        }),
      }),
    )
    await waitFor(() => expect(result.current.ready).toBe(true))
    let id: string | null = null
    await act(async () => {
      id = await result.current.enqueue(aPhotoFile(), null, null)
    })

    await act(async () => {
      await result.current.discard(id ?? '')
    })

    expect(await store.list(SLUG)).toHaveLength(0)
    expect(result.current.waiting).toBe(0)
  })

  it('opens the store but takes no new photo when the kill switch is off and it is empty', async () => {
    // With nothing waiting the switch behaves as it always did: `enqueue` refuses and the upload
    // screen reports failures exactly as it did before this feature existed. The store is opened
    // only to find it empty, and closed again at once.
    localStorage.setItem('eventslide.offline', 'off')
    const store = new MemoryOutbox()
    const close = vi.spyOn(store, 'close')

    const { result } = renderHook(
      () => useOutbox({ slug: SLUG, open: () => Promise.resolve(store) }),
      {
        wrapper: wrapperFor(fakeApi()),
      },
    )

    await waitFor(() => expect(close).toHaveBeenCalled())
    expect(result.current.ready).toBe(false)
    expect(await result.current.enqueue(aPhotoFile(), null, null)).toBeNull()
    expect(await store.list(SLUG)).toHaveLength(0)
  })

  it('sends them when the upload screen is next open although the layer is off', async () => {
    // SEC-06: the switch no longer deletes photos still waiting, so something has to send them.
    // With no worker, that is this screen's own drain.
    localStorage.setItem('eventslide.offline', 'off')
    const store = new MemoryOutbox()
    await seed(store)
    const uploadPhotos = vi.fn<Api['uploadPhotos']>().mockResolvedValue(accepted())
    const onDrained = vi.fn()

    const { result } = mount(fakeApi({ uploadPhotos }), { store, onDrained })

    await waitFor(() => expect(uploadPhotos).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(onDrained).toHaveBeenCalled())
    expect(await store.list(SLUG)).toHaveLength(0)
    // Still off: sending what was there is not turning the queue back on.
    expect(result.current.ready).toBe(false)
  })

  it('accepts no new photo while the layer is off, even with photos still waiting', async () => {
    localStorage.setItem('eventslide.offline', 'off')
    const store = new MemoryOutbox()
    await seed(store)
    const uploadPhotos = vi.fn<Api['uploadPhotos']>().mockRejectedValue(ApiError.network())

    const { result } = mount(fakeApi({ uploadPhotos }), { store })
    await waitFor(() => expect(result.current.waiting).toBe(1))

    expect(await result.current.enqueue(aPhotoFile(), null, null)).toBeNull()
    expect(await store.list(SLUG)).toHaveLength(1)
  })

  it('writes nothing on leaving while the layer is off', async () => {
    localStorage.setItem('eventslide.offline', 'off')
    const store = new MemoryOutbox()
    await seed(store)
    const uploadPhotos = vi.fn<Api['uploadPhotos']>().mockRejectedValue(ApiError.network())

    const { result, unmount } = mount(fakeApi({ uploadPhotos }), { store })
    await waitFor(() => expect(result.current.waiting).toBe(1))
    result.current.keepOnLeave(() => [
      { file: async () => aPhotoFile('ce-soir.jpg'), caption: null, missionId: null },
    ])

    unmount()
    await flushPromises()

    expect(await store.list(SLUG)).toHaveLength(1)
  })

  it('comes back on its own after a photo the network would not take', async () => {
    // `online` fires once. Without a follow-up drain, a photo whose backoff had not
    // elapsed when that event arrived sat on the device for the rest of the evening,
    // reported as waiting and sent by nothing.
    const store = new MemoryOutbox()
    await seed(store)
    const uploadPhotos = vi
      .fn<Api['uploadPhotos']>()
      .mockRejectedValueOnce(ApiError.network())
      .mockResolvedValue(accepted())

    vi.useFakeTimers()
    try {
      const { result } = mount(fakeApi({ uploadPhotos }), { store })

      // Short of the shortest backoff, so this only lets the first drain finish and arm
      // its timer. Advancing the clock rather than waiting on a count keeps the two
      // steps from racing each other.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100)
      })
      expect(uploadPhotos).toHaveBeenCalledTimes(1)
      expect(result.current.waiting).toBe(1)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
      })

      expect(uploadPhotos.mock.calls.length).toBeGreaterThan(1)
      expect(result.current.waiting).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says which photos the per-event cap had to drop', async () => {
    // Reported through the same channel a drain uses, because the screen's response is
    // the same: those rows must stop claiming to be waiting for the network.
    const store = new MemoryOutbox()
    const onDrained = vi.fn()
    const { result } = mount(fakeApi(), { store, onDrained })
    await waitFor(() => expect(result.current.ready).toBe(true))
    vi.spyOn(store, 'add').mockResolvedValue({
      entry: { ...(await seed(store)).entry, id: 'kept' },
      evicted: ['trop-vieille'],
    })

    await act(async () => {
      await result.current.enqueue(aPhotoFile(), null, null)
    })

    expect(onDrained).toHaveBeenCalledWith(
      expect.objectContaining({ sent: [], discarded: ['trop-vieille'] }),
    )
  })

  it('arms another attempt when the drain itself failed', async () => {
    // Only the store can throw here, and before this the timer was simply never
    // re-armed: the queue froze for the rest of the visit and the badge kept a stale
    // count, which is a far worse answer than trying again in a minute.
    const store = new MemoryOutbox()
    await seed(store)
    const list = vi.spyOn(store, 'list')
    list.mockRejectedValueOnce(new Error('the database went away'))

    vi.useFakeTimers()
    try {
      const uploadPhotos = vi.fn(async () => accepted())
      const { result } = mount(fakeApi({ uploadPhotos }), { store })

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100)
      })
      expect(uploadPhotos).not.toHaveBeenCalled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(61_000)
      })

      expect(uploadPhotos).toHaveBeenCalled()
      expect(result.current.waiting).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('refuses a photo the store will not take, rather than promising to send it', async () => {
    const store = new MemoryOutbox()
    vi.spyOn(store, 'add').mockRejectedValue(new Error('quota exceeded'))
    const { result } = mount(fakeApi(), { store })
    await waitFor(() => expect(result.current.ready).toBe(true))

    let outcome: string | null = 'not-set'
    await act(async () => {
      outcome = await result.current.enqueue(aPhotoFile(), null, null)
    })

    expect(outcome).toBeNull()
  })
})
