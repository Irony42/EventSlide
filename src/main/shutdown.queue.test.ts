import { afterEach, describe, expect, it, vi } from 'vitest'
import { CapturingLogger } from '../application/testing/capturingLogger'
import { createShutdownHandler, type ShutdownDeps } from './shutdown'

/**
 * **What the forced exit says it cut.** Photographs waiting for their turn at the processing gate have
 * their files staged on disk and are lost with the process: when the grace period runs out with some
 * still waiting, the warning of the forced exit is followed by one that counts them, so the log tells an
 * operator that a stop cost uploads. When nothing waits there is no second line.
 */

afterEach(() => {
  vi.useRealTimers()
})

const forceExit = async (photoQueueDepth: (() => number) | undefined) => {
  vi.useFakeTimers()
  const logger = new CapturingLogger()
  let exited: (() => void) | null = null
  const done = new Promise<void>((resolve) => {
    exited = resolve
  })
  const container: ShutdownDeps['container'] = {
    logger,
    readiness: { markShuttingDown: () => undefined } as ShutdownDeps['container']['readiness'],
    dispose: () => Promise.resolve(),
    ...(photoQueueDepth === undefined ? {} : { photoQueueDepth }),
  }
  const handler = createShutdownHandler({
    // `close`'s callback is never called: a client that never disconnects.
    server: { close: () => undefined },
    container,
    grace: 1_000,
    exit: () => exited?.(),
    drainStreams: () => undefined,
  })

  handler('SIGTERM')
  await vi.advanceTimersByTimeAsync(1_000)
  await done
  return logger
}

describe('the forced exit of a shutdown', () => {
  it('says how many photograph requests were still waiting at the gate', async () => {
    const logger = await forceExit(() => 3)

    expect(logger.lines.filter((line) => line.level === 'warn')).toEqual([
      expect.objectContaining({ message: 'shutdown grace elapsed, forcing exit' }),
      expect.objectContaining({
        message: 'photo requests were still waiting at the gate, cut by the forced exit',
        context: { waiting: 3 },
      }),
    ])
  })

  it('reads the count when the grace has elapsed, not when the shutdown starts', async () => {
    let waiting = 0
    vi.useFakeTimers()
    const logger = new CapturingLogger()
    const done = new Promise<void>((resolve) => {
      const handler = createShutdownHandler({
        server: { close: () => undefined },
        container: {
          logger,
          readiness: {
            markShuttingDown: () => undefined,
          } as ShutdownDeps['container']['readiness'],
          dispose: () => Promise.resolve(),
          photoQueueDepth: () => waiting,
        },
        grace: 1_000,
        exit: () => resolve(),
        drainStreams: () => undefined,
      })
      handler('SIGTERM')
    })
    waiting = 5
    await vi.advanceTimersByTimeAsync(1_000)
    await done

    expect(logger.lines.at(-1)?.context).toEqual({ waiting: 5 })
  })

  it('says nothing more when no photograph request was waiting', async () => {
    const logger = await forceExit(() => 0)

    expect(logger.messages('warn')).toEqual(['shutdown grace elapsed, forcing exit'])
  })

  it('says nothing more when the container does not report a queue', async () => {
    const logger = await forceExit(undefined)

    expect(logger.messages('warn')).toEqual(['shutdown grace elapsed, forcing exit'])
  })
})
