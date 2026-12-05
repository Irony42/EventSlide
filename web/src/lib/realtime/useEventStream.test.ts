import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useEventStream, type StreamSignal } from './useEventStream'
import { FakeEventSource } from '../../testing/fakeEventSource'

/** The shared `EventSource` stand-in; what is under test here is one connection, backoff, cleanup, frame parsing. */
const latest = (): FakeEventSource => FakeEventSource.latest('the hook')

const URL_A = '/api/events/camille-et-sacha/stream'
const URL_B = '/api/events/gala/stream'

describe('useEventStream', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
    // Dead centre of the jitter band: the backoff tests below name exact delays.
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('opens exactly one connection for the page', () => {
    renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(latest().url).toBe(URL_A)
    expect(latest().init).toEqual({ withCredentials: true })
  })

  it('reports the connection as open once the server answers', () => {
    const { result } = renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))

    expect(result.current.connected).toBe(false)

    act(() => latest().emitOpen())

    expect(result.current.connected).toBe(true)
  })

  it('hands each frame to the callback as an invalidation signal', () => {
    const onSignal = vi.fn()
    renderHook(() => useEventStream({ url: URL_A, onSignal }))

    act(() => latest().emitSignal('photo.moderated'))

    expect(onSignal).toHaveBeenCalledWith<[StreamSignal]>({ type: 'photo.moderated' })
  })

  it('delivers a signal type this build has never heard of, rather than dropping it', () => {
    // A newer server is expected to grow signals. An invalidation nobody acts on shows
    // up as a stale queue, which is worse than one redundant refetch.
    const onSignal = vi.fn()
    renderHook(() => useEventStream({ url: URL_A, onSignal }))

    act(() => latest().emitSignal('photo.somethingNew'))

    expect(onSignal).toHaveBeenCalledWith<[StreamSignal]>({ type: 'photo.somethingNew' })
  })

  it.each([
    ['a truncated frame', '{"type":'],
    ['a proxy error page', '<html>502</html>'],
    ['a JSON value that is not an object', '"photo.uploaded"'],
    ['an object with no type', '{"photoId":"photo-1"}'],
    ['an object whose type is not a string', '{"type":7}'],
  ])('ignores %s instead of throwing inside a listener', (_case, data) => {
    const onSignal = vi.fn()
    renderHook(() => useEventStream({ url: URL_A, onSignal }))

    act(() => latest().emitFrame(data))

    expect(onSignal).not.toHaveBeenCalled()
  })

  it('ignores a frame that carries no message at all', () => {
    // A listener can be woken by a plain `Event` — a synthetic dispatch, or a frame
    // shape a later browser introduces. There is no payload to act on, so there is no
    // signal to deliver.
    const onSignal = vi.fn()
    renderHook(() => useEventStream({ url: URL_A, onSignal }))

    act(() => void latest().dispatchEvent(new Event('change')))

    expect(onSignal).not.toHaveBeenCalled()
  })

  it('ignores a frame whose data is not text, even when its text form would parse', () => {
    // `JSON.parse` stringifies whatever it is handed, so a `data` that is not a string
    // but whose text form happens to be a valid frame would otherwise be delivered as
    // a signal. The frame contract is text; anything else is not a frame this build can
    // read, and guessing at one is how a wall acts on a payload nobody sent.
    const onSignal = vi.fn()
    renderHook(() => useEventStream({ url: URL_A, onSignal }))

    act(
      () =>
        void latest().dispatchEvent(
          new MessageEvent('change', { data: [JSON.stringify({ type: 'photo.uploaded' })] }),
        ),
    )

    expect(onSignal).not.toHaveBeenCalled()
  })

  it('leaves a browser-managed retry alone, so Last-Event-ID is resent', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))
    act(() => latest().emitOpen())

    act(() => latest().emitDrop())

    expect(result.current.connected).toBe(false)
    // A second connection here would be a fresh request with no Last-Event-ID, so the
    // photos published during the drop would never be replayed.
    act(() => void vi.advanceTimersByTime(60_000))
    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it('reconnects itself when the browser gives up on the stream', () => {
    vi.useFakeTimers()
    renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))

    act(() => latest().emitRefusal())

    expect(FakeEventSource.instances).toHaveLength(1)
    act(() => void vi.advanceTimersByTime(999))
    expect(FakeEventSource.instances).toHaveLength(1)

    act(() => void vi.advanceTimersByTime(1))
    expect(FakeEventSource.instances).toHaveLength(2)
    expect(latest().url).toBe(URL_A)
  })

  it('waits longer after each failed attempt', () => {
    vi.useFakeTimers()
    renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))

    act(() => latest().emitRefusal())
    act(() => void vi.advanceTimersByTime(1_000))
    act(() => latest().emitRefusal())

    // The second wait is two seconds, so the delay that was enough last time is not.
    act(() => void vi.advanceTimersByTime(1_000))
    expect(FakeEventSource.instances).toHaveLength(2)

    act(() => void vi.advanceTimersByTime(1_000))
    expect(FakeEventSource.instances).toHaveLength(3)
  })

  it('caps the wait, so a projector rejoins a recovered server promptly', () => {
    vi.useFakeTimers()
    renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))

    // Eight failures: uncapped doubling from one second would already ask for over two
    // minutes, and an unattended wall would sit stale for the rest of the evening.
    for (let failure = 0; failure < 8; failure += 1) {
      act(() => latest().emitRefusal())
      act(() => void vi.advanceTimersByTime(30_000))
    }

    expect(FakeEventSource.instances).toHaveLength(9)
  })

  it('resets the backoff once a connection succeeds', () => {
    vi.useFakeTimers()
    renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))

    act(() => latest().emitRefusal())
    act(() => void vi.advanceTimersByTime(1_000))
    act(() => latest().emitOpen())
    act(() => latest().emitRefusal())

    // Back to the first delay: a flaky evening must not leave the wall waiting half a
    // minute for a drop it recovers from in one second.
    act(() => void vi.advanceTimersByTime(1_000))
    expect(FakeEventSource.instances).toHaveLength(3)
  })

  it('closes and reopens a connection that has gone silent', () => {
    // The failure this exists for: a connection that is open and carrying nothing looks
    // exactly like a quiet evening. Server-side it was the subscriber cap answering 200
    // and then never a frame; it is also what a proxy does when it stops forwarding
    // without closing the socket, which CLAUDE.md section 9.3 records as a trap of its
    // own. Either way the wall says "connected" and stops updating.
    vi.useFakeTimers()
    const { result } = renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))
    act(() => latest().emitOpen())
    const silent = latest()

    act(() => void vi.advanceTimersByTime(45_000))

    expect(silent.closeCount).toBe(1)
    expect(result.current.connected).toBe(false)
    act(() => void vi.advanceTimersByTime(1_000))
    expect(FakeEventSource.instances).toHaveLength(2)
  })

  it('treats the heartbeat as a sign of life, so a quiet event is left alone', () => {
    // Three quarters of an hour can pass between two photos at a wedding. The heartbeat
    // is what says the silence is the room's and not the network's — a comment frame
    // alone reaches no handler, so the client could not tell the difference.
    vi.useFakeTimers()
    renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))
    act(() => latest().emitOpen())
    const stream = latest()

    for (let beat = 0; beat < 12; beat += 1) {
      act(() => void vi.advanceTimersByTime(15_000))
      act(() => stream.emitHeartbeat())
    }

    expect(stream.closeCount).toBe(0)
    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it('treats a signal as a sign of life too', () => {
    vi.useFakeTimers()
    const onSignal = vi.fn()
    renderHook(() => useEventStream({ url: URL_A, onSignal }))
    act(() => latest().emitOpen())
    const stream = latest()

    act(() => void vi.advanceTimersByTime(40_000))
    act(() => stream.emitSignal('photo.uploaded'))
    act(() => void vi.advanceTimersByTime(40_000))

    expect(stream.closeCount).toBe(0)
    expect(onSignal).toHaveBeenCalledTimes(1)
  })

  it('delivers no signal for a heartbeat', () => {
    // A refetch every fifteen seconds from every screen in the venue is a poll wearing
    // a stream's clothes.
    const onSignal = vi.fn()
    renderHook(() => useEventStream({ url: URL_A, onSignal }))
    act(() => latest().emitOpen())

    act(() => latest().emitHeartbeat())

    expect(onSignal).not.toHaveBeenCalled()
  })

  it('stops watching for silence once the page has gone', () => {
    // The watchdog outliving the screen would reopen a connection against an unmounted
    // console for the rest of the evening.
    vi.useFakeTimers()
    const { unmount } = renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))
    act(() => latest().emitOpen())

    unmount()
    act(() => void vi.advanceTimersByTime(120_000))

    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it('closes the connection when the page unmounts', () => {
    const { unmount } = renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))
    const stream = latest()

    unmount()

    expect(stream.closeCount).toBe(1)
  })

  it('drops a pending reconnect when the page unmounts', () => {
    vi.useFakeTimers()
    const { unmount } = renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))
    act(() => latest().emitRefusal())

    unmount()
    act(() => void vi.advanceTimersByTime(60_000))

    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it('does not reconnect on a refusal that arrives after the page has gone', () => {
    // The console closes its stream as the host navigates away, and the pending error
    // callback can still run afterwards. Scheduling a reconnect from it would leave a
    // connection reopening against an unmounted screen for the rest of the evening.
    vi.useFakeTimers()
    const { unmount } = renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))
    const stream = latest()

    unmount()
    act(() => stream.emitRefusal())
    act(() => void vi.advanceTimersByTime(60_000))

    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it('opens nothing while it has no event to subscribe to', () => {
    const { result } = renderHook(() => useEventStream({ url: null, onSignal: vi.fn() }))

    expect(FakeEventSource.instances).toHaveLength(0)
    expect(result.current.connected).toBe(false)
  })

  it('opens nothing while disabled', () => {
    const { result } = renderHook(() =>
      useEventStream({ url: URL_A, onSignal: vi.fn(), enabled: false }),
    )

    expect(FakeEventSource.instances).toHaveLength(0)
    expect(result.current.connected).toBe(false)
  })

  it('moves to the new event when the page changes event', () => {
    const { rerender } = renderHook((url: string) => useEventStream({ url, onSignal: vi.fn() }), {
      initialProps: URL_A,
    })
    const first = latest()

    rerender(URL_B)

    expect(first.closeCount).toBe(1)
    expect(FakeEventSource.instances).toHaveLength(2)
    expect(latest().url).toBe(URL_B)
  })

  it('keeps the connection when only the callback changes identity', () => {
    // The moderation console refetches on a signal, so it re-renders on every signal
    // and hands over a fresh closure each time. Reconnecting there would drop
    // Last-Event-ID once per photo.
    const second = vi.fn()
    const { rerender } = renderHook(
      (onSignal: (signal: StreamSignal) => void) => useEventStream({ url: URL_A, onSignal }),
      { initialProps: vi.fn() },
    )
    const stream = latest()

    rerender(second)
    act(() => stream.emitSignal('photo.uploaded'))

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(second).toHaveBeenCalledWith<[StreamSignal]>({ type: 'photo.uploaded' })
  })

  it('keeps the connection when only onDrop changes identity, and calls the newest one', () => {
    // A page that passes an inline arrow gets a new one every render. Rebuilding the stream
    // for it would lose Last-Event-ID, and calling the first one would act on stale state.
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(
      (onDrop: () => void) => useEventStream({ url: URL_A, onSignal: vi.fn(), onDrop }),
      { initialProps: first },
    )
    const stream = latest()
    act(() => stream.emitOpen())

    rerender(second)
    act(() => stream.emitDrop())

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  describe('a browser retry that never answers', () => {
    // The hook leaves a CONNECTING stream to the browser so `Last-Event-ID` survives. If that
    // retry then stalls (a proxy that accepts and never answers) neither `open` nor `error`
    // comes again and, with nothing armed, an unattended wall stays "not connected" all evening.
    const RECONNECT_STALL_MS = 90_000

    it('is replaced by a fresh connection once the long watchdog runs out', () => {
      vi.useFakeTimers()
      const onDrop = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onDrop }))
      act(() => latest().emitOpen())
      const stalled = latest()
      act(() => stalled.emitDrop())

      act(() => void vi.advanceTimersByTime(RECONNECT_STALL_MS - 1))
      expect(stalled.closeCount).toBe(0)

      act(() => void vi.advanceTimersByTime(1))
      expect(stalled.closeCount).toBe(1)
      act(() => void vi.advanceTimersByTime(1_000))
      expect(FakeEventSource.instances).toHaveLength(2)
      expect(onDrop).toHaveBeenCalledTimes(1)
    })

    it('stands down when the browser’s own retry opens', () => {
      vi.useFakeTimers()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn() }))
      act(() => latest().emitOpen())
      const stream = latest()
      act(() => stream.emitDrop())

      act(() => void vi.advanceTimersByTime(RECONNECT_STALL_MS - 1))
      act(() => stream.emitOpen())
      // The open re-arms the ordinary silence watchdog (45 s) and cancels the long one.
      for (let beat = 0; beat < 8; beat += 1) {
        act(() => void vi.advanceTimersByTime(15_000))
        act(() => stream.emitHeartbeat())
      }

      expect(stream.closeCount).toBe(0)
      expect(FakeEventSource.instances).toHaveLength(1)
    })
  })

  describe('telling the page that a connection it had was lost', () => {
    it('says so once when an open connection drops', () => {
      // The page cannot see why: an `EventSource` reports no status, so a stream the
      // server ended because the event is no longer served looks exactly like a venue
      // network dropping. What it can do is ask, and this is the moment it is asked.
      const onDrop = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onDrop }))
      act(() => latest().emitOpen())

      act(() => latest().emitDrop())

      expect(onDrop).toHaveBeenCalledTimes(1)
    })

    it('does not say it again for every failed retry of the same outage', () => {
      // The browser retries by itself, and each failed retry is one more `error`. One
      // read of the wall per outage is a question; one per retry is a flood against a
      // server that is the thing that is down.
      const onDrop = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onDrop }))
      act(() => latest().emitOpen())

      act(() => latest().emitDrop())
      act(() => latest().emitDrop())
      act(() => latest().emitRefusal())

      expect(onDrop).toHaveBeenCalledTimes(1)
    })

    it('says nothing for a connection that never opened', () => {
      // A refused first attempt is not a loss: the page has not had the stream, and its
      // own first read already asks the question.
      const onDrop = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onDrop }))

      act(() => latest().emitRefusal())

      expect(onDrop).not.toHaveBeenCalled()
    })

    it('says so again for a second outage after the connection came back', () => {
      const onDrop = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onDrop }))
      act(() => latest().emitOpen())
      act(() => latest().emitDrop())

      act(() => latest().emitOpen())
      act(() => latest().emitDrop())

      expect(onDrop).toHaveBeenCalledTimes(2)
    })

    it('says so when the watchdog closes a connection that went silent', () => {
      vi.useFakeTimers()
      const onDrop = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onDrop }))
      act(() => latest().emitOpen())

      act(() => void vi.advanceTimersByTime(45_000))

      expect(onDrop).toHaveBeenCalledTimes(1)
    })
  })

  describe('telling the page that the stream came back', () => {
    it('tells the consumer when it reopens after a loss', () => {
      const onReconnect = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onReconnect }))
      act(() => latest().emitOpen())
      expect(onReconnect).not.toHaveBeenCalled()

      act(() => latest().emitDrop())
      expect(onReconnect).not.toHaveBeenCalled()
      act(() => latest().emitOpen())

      expect(onReconnect).toHaveBeenCalledTimes(1)
    })

    it('tells the consumer once the hook has reopened by hand after a refusal', () => {
      vi.useFakeTimers()
      const onReconnect = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onReconnect }))
      act(() => latest().emitOpen())
      act(() => latest().emitRefusal())
      act(() => void vi.advanceTimersByTime(1_000))

      act(() => latest().emitOpen())

      expect(onReconnect).toHaveBeenCalledTimes(1)
    })

    it('tells the consumer when a first connection that failed finally opens', () => {
      // Whatever happened between the page's first read and this open was never signalled.
      const onReconnect = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onReconnect }))
      act(() => latest().emitDrop())

      act(() => latest().emitOpen())

      expect(onReconnect).toHaveBeenCalledTimes(1)
    })

    it('tells the consumer once when the first connection opens, for what came before it', () => {
      // A fresh EventSource carries no Last-Event-ID: whatever was published between the
      // page's first read and this open is never replayed.
      const onFirstOpen = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onFirstOpen }))
      expect(onFirstOpen).not.toHaveBeenCalled()

      act(() => latest().emitOpen())
      expect(onFirstOpen).toHaveBeenCalledTimes(1)

      act(() => latest().emitDrop())
      act(() => latest().emitOpen())
      expect(onFirstOpen).toHaveBeenCalledTimes(1)
    })

    it('does not repeat the first open when the same connection says open again', () => {
      const onFirstOpen = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onFirstOpen }))

      act(() => latest().emitOpen())
      act(() => latest().emitOpen())

      expect(onFirstOpen).toHaveBeenCalledTimes(1)
    })

    it('leaves a first open that follows a failed attempt to onReconnect, not both', () => {
      const onFirstOpen = vi.fn()
      const onReconnect = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onFirstOpen, onReconnect }))
      act(() => latest().emitDrop())

      act(() => latest().emitOpen())

      expect(onReconnect).toHaveBeenCalledTimes(1)
      expect(onFirstOpen).not.toHaveBeenCalled()
    })

    it('counts the first open again for another event', () => {
      const onFirstOpen = vi.fn()
      const { rerender } = renderHook(
        ({ url }) => useEventStream({ url, onSignal: vi.fn(), onFirstOpen }),
        { initialProps: { url: URL_A } },
      )
      act(() => latest().emitOpen())
      rerender({ url: URL_B })

      act(() => latest().emitOpen())

      expect(onFirstOpen).toHaveBeenCalledTimes(2)
    })

    it('says nothing for a connection that opened cleanly the first time', () => {
      const onReconnect = vi.fn()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), onReconnect }))

      act(() => latest().emitOpen())

      expect(onReconnect).not.toHaveBeenCalled()
    })

    it('calls the newest callback without reopening the connection', () => {
      const first = vi.fn()
      const second = vi.fn()
      const { rerender } = renderHook(
        ({ onReconnect }) => useEventStream({ url: URL_A, onSignal: vi.fn(), onReconnect }),
        { initialProps: { onReconnect: first } },
      )
      act(() => latest().emitOpen())
      act(() => latest().emitDrop())
      rerender({ onReconnect: second })

      act(() => latest().emitOpen())

      expect(first).not.toHaveBeenCalled()
      expect(second).toHaveBeenCalledTimes(1)
      expect(FakeEventSource.instances).toHaveLength(1)
    })
  })

  describe('spreading the reconnects', () => {
    const refuseThenWait = (random: () => number, waitMs: number): number => {
      vi.useFakeTimers()
      renderHook(() => useEventStream({ url: URL_A, onSignal: vi.fn(), random }))
      act(() => latest().emitRefusal())
      act(() => void vi.advanceTimersByTime(waitMs))
      return FakeEventSource.instances.length
    }

    it('does not reconnect sooner than a fifth under the backoff', () => {
      expect(refuseThenWait(() => 0, 799)).toBe(1)
    })

    it('reconnects after a fifth less than the backoff when the draw is lowest', () => {
      expect(refuseThenWait(() => 0, 800)).toBe(2)
    })

    it('does not reconnect before a fifth more than the backoff when the draw is highest', () => {
      expect(refuseThenWait(() => 0.999999, 1_199)).toBe(1)
    })

    it('reconnects after a fifth more than the backoff when the draw is highest', () => {
      expect(refuseThenWait(() => 0.999999, 1_200)).toBe(2)
    })
  })
})
