import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { ApiProvider } from '../../../lib/ApiProvider'
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { fakeApi } from '../../../testing/renderWithProviders'
import {
  DEGRADED_AFTER_MS,
  HIDDEN_CLOSE_MS,
  POLL_EVERY_MS,
  SIGNAL_DEBOUNCE_MS,
  useFeedSignals,
} from './useFeedSignals'

/**
 * The guests' feed stream, driven by a fake `EventSource` and fake timers: what a phone does with
 * `feed.changed`, a hidden tab, a lost connection and a refused one (ADR 0026).
 */

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('EventSource', FakeEventSource)
  FakeEventSource.reset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const mount = (read: () => void, random = () => 0.5) =>
  renderHook(
    ({ visible }: { visible: boolean }) =>
      useFeedSignals({ slug: 'mariage', visible, read, random }),
    {
      initialProps: { visible: true },
      wrapper: ({ children }: { readonly children: ReactNode }) => (
        <LocaleProvider initialLocale="fr">
          <ApiProvider api={fakeApi()}>{children}</ApiProvider>
        </LocaleProvider>
      ),
    },
  )

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/** Time passing on a healthy pipe: the server's heartbeat arrives every fifteen seconds. */
const quiet = async (ms: number): Promise<void> => {
  for (let left = ms; left > 0; left -= 15_000) {
    await advance(Math.min(left, 15_000))
    const stream = FakeEventSource.instances[FakeEventSource.instances.length - 1]
    if (stream !== undefined && !stream.closed) act(() => stream.emitHeartbeat())
  }
}

describe('useFeedSignals', () => {
  it('opens the guests’ channel, not the wall’s', () => {
    mount(vi.fn())

    expect(FakeEventSource.latest().url).toBe('/api/events/mariage/feed/stream')
  })

  it('a burst of frames makes one wall read', async () => {
    const read = vi.fn()
    mount(read)
    const stream = FakeEventSource.latest()
    act(() => stream.emitOpen())

    act(() => {
      for (let i = 0; i < 12; i += 1) stream.emitSignal('feed.changed')
    })
    await advance(SIGNAL_DEBOUNCE_MS - 1)
    expect(read).not.toHaveBeenCalled()
    await advance(1)

    expect(read).toHaveBeenCalledTimes(1)
  })

  it('onFirstOpen does not read: opening the stream costs the phone no extra wall read', async () => {
    const read = vi.fn()
    mount(read)

    act(() => FakeEventSource.latest().emitOpen())
    await advance(10_000)

    expect(read).not.toHaveBeenCalled()
  })

  it('a hidden page marks dirty and does not read', async () => {
    const read = vi.fn()
    const view = mount(read)
    const stream = FakeEventSource.latest()
    act(() => stream.emitOpen())
    view.rerender({ visible: false })

    act(() => stream.emitSignal('feed.changed'))
    await advance(5_000)

    expect(read).not.toHaveBeenCalled()
  })

  it('coming back reads once if dirty, not if clean', async () => {
    const read = vi.fn()
    const view = mount(read)
    const stream = FakeEventSource.latest()
    act(() => stream.emitOpen())

    view.rerender({ visible: false })
    view.rerender({ visible: true })
    await advance(1_000)
    expect(read).not.toHaveBeenCalled()

    view.rerender({ visible: false })
    act(() => stream.emitSignal('feed.changed'))
    act(() => stream.emitSignal('feed.changed'))
    view.rerender({ visible: true })
    expect(read).toHaveBeenCalledTimes(1)
    await advance(2_000)
    expect(read).toHaveBeenCalledTimes(1)

    view.rerender({ visible: false })
    view.rerender({ visible: true })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('the stream closes after 60 s hidden and a read follows the return', async () => {
    const read = vi.fn()
    const view = mount(read)
    const stream = FakeEventSource.latest()
    act(() => stream.emitOpen())

    view.rerender({ visible: false })
    await quiet(HIDDEN_CLOSE_MS - 1_000)
    expect(stream.closed).toBe(false)
    await advance(1_000)
    expect(stream.closed).toBe(true)

    view.rerender({ visible: true })
    expect(read).toHaveBeenCalledTimes(1)
    // and a new socket was opened for the return
    expect(FakeEventSource.instances.length).toBe(2)
  })

  it('reconnect reads after a jittered delay', async () => {
    const read = vi.fn()
    mount(read, () => 0.5)
    const stream = FakeEventSource.latest()
    act(() => stream.emitOpen())
    act(() => stream.emitDrop())
    act(() => stream.emitOpen())

    await advance(1_400)
    expect(read).not.toHaveBeenCalled()
    await advance(200)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('a stream down for 20 s starts the slow poll and the poll stops when it returns', async () => {
    const read = vi.fn()
    mount(read, () => 0.5)
    const stream = FakeEventSource.latest()

    await advance(DEGRADED_AFTER_MS - 1)
    expect(read).not.toHaveBeenCalled()
    await advance(1)
    expect(read).toHaveBeenCalledTimes(1)
    await advance(POLL_EVERY_MS)
    expect(read).toHaveBeenCalledTimes(2)

    act(() => stream.emitOpen())
    await quiet(POLL_EVERY_MS * 3)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('a connected stream never polls', async () => {
    const read = vi.fn()
    mount(read)
    act(() => FakeEventSource.latest().emitOpen())

    await quiet(DEGRADED_AFTER_MS * 5)

    expect(read).not.toHaveBeenCalled()
  })

  it('a hidden page does not poll while the stream is down', async () => {
    const read = vi.fn()
    const view = mount(read)
    view.rerender({ visible: false })

    await advance(HIDDEN_CLOSE_MS - 1_000)

    expect(read).not.toHaveBeenCalled()
  })
})
