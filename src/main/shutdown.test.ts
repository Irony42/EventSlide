import { afterEach, describe, expect, it, vi } from 'vitest'
import { CallLog } from '../application/testing/callLog'
import { CapturingLogger, silentLogger } from '../application/testing/capturingLogger'
import type { Logger } from '../application/ports/logger'
import type { Container } from './container'
import {
  createProcessFaultHandlers,
  createShutdownHandler,
  installShutdown,
  type ShutdownServer,
} from './shutdown'

/**
 * `src/main` is excluded from the coverage gates — it is wiring, and `index.ts` itself
 * cannot be imported at all without starting the real server (it calls `bootstrap()` at
 * module load). That is exactly why this file exists: the ordering P4-06 actually
 * promises — readiness flips, SSE drains, *then* the server stops accepting connections
 * (docs/ARCHITECTURE.md "Graceful shutdown") — was, before `shutdown.ts` was split out,
 * a rule stated only in a comment inside an unexported closure. Deleting the
 * `readiness.markShuttingDown()` call left every other test green; see the mutation
 * table in the PR body.
 *
 * Fakes rather than mocks, and `CallLog` (src/application/testing/callLog.ts) rather
 * than a bespoke spy per call, because the thing under test here **is** an ordering
 * rule — the committed state is identical whichever order the calls happen in, which
 * is exactly why only a recorded sequence, not an end-state assertion, can see it.
 */

type FakeContainer = Pick<Container, 'logger' | 'readiness' | 'dispose'>

interface Rig {
  readonly handler: (signal: string) => void
  readonly calls: CallLog
  readonly exitCodes: number[]
  /** Resolves (or rejects) the `dispose()` promise `server.close`'s callback awaits. */
  readonly settleDispose: (outcome: 'resolve' | 'reject') => void
  /** Invokes `server.close`'s callback. Not called automatically, so a test can decide when. */
  readonly finishClose: () => void
  /**
   * Resolves the first time `exit()` is called. Driven by the real microtask queue
   * (never by a timer), so it is safe to await under `vi.useFakeTimers()` — unlike
   * `vi.waitFor`, which polls with `setTimeout` and would need the fake clock advanced
   * to ever settle.
   */
  readonly waitForExit: () => Promise<void>
}

const build = (grace = 15_000): Rig => {
  const calls = new CallLog()
  const exitCodes: number[] = []
  let resolveExit: (() => void) | null = null
  const exited = new Promise<void>((resolve) => {
    resolveExit = resolve
  })

  const readiness = calls.watch('readiness', { markShuttingDown: (): void => {} })
  const drain = calls.watch('drain', { run: (): void => {} })

  let closeCallback: (() => void) | null = null
  const server = calls.watch('server', {
    close: (callback: () => void): void => {
      closeCallback = callback
    },
  }) as unknown as ShutdownServer

  let settle: ((outcome: 'resolve' | 'reject') => void) | null = null
  const containerBase = {
    logger: silentLogger(),
    readiness,
    dispose: (): Promise<void> =>
      new Promise<void>((resolve, reject) => {
        settle = (outcome): void =>
          outcome === 'resolve' ? resolve() : reject(new Error('dispose failed'))
      }),
  }
  const container = calls.watch('container', containerBase) as unknown as FakeContainer

  const handler = createShutdownHandler({
    server,
    container,
    grace,
    exit: (code: number): void => {
      exitCodes.push(code)
      resolveExit?.()
    },
    drainStreams: drain.run,
  })

  return {
    handler,
    calls,
    exitCodes,
    settleDispose: (outcome) => settle?.(outcome),
    finishClose: () => closeCallback?.(),
    waitForExit: () => exited,
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createShutdownHandler: the guests’ receipts in flight (spec 45)', () => {
  const rig = (mailIdle: () => Promise<void>, mailGrace = 5_000) => {
    const calls = new CallLog()
    const exitCodes: number[] = []
    let finishClose: () => void = () => {}
    let exited: () => void = () => {}
    const done = new Promise<void>((resolve) => {
      exited = resolve
    })
    const container = calls.watch('container', {
      logger: silentLogger(),
      readiness: { markShuttingDown: (): void => {} },
      dispose: async (): Promise<void> => {},
      mailIdle,
    }) as unknown as FakeContainer & { mailIdle: () => Promise<void> }
    const handler = createShutdownHandler({
      server: {
        close: (callback) => {
          finishClose = callback as () => void
        },
      },
      container,
      mailGrace,
      exit: (code) => {
        exitCodes.push(code)
        exited()
      },
      drainStreams: () => {},
    })
    return { handler, calls, exitCodes, finishClose: () => finishClose(), done }
  }

  it('waits for the receipts in flight before the database closes', async () => {
    let release: () => void = () => {}
    const { handler, calls, finishClose, done } = rig(
      () => new Promise<void>((resolve) => (release = resolve)),
    )

    handler('SIGTERM')
    finishClose()
    await Promise.resolve()
    expect(calls.sequenceOf('container.dispose')).toEqual([])
    release()
    await done

    expect(calls.sequenceOf('container.mailIdle', 'container.dispose')).toEqual([
      'container.mailIdle',
      'container.dispose',
    ])
  })

  it('does not wait longer than its grace on a relay that never answers', async () => {
    vi.useFakeTimers()
    const { handler, exitCodes, finishClose, done } = rig(() => new Promise<void>(() => {}), 5_000)

    handler('SIGTERM')
    finishClose()
    await vi.advanceTimersByTimeAsync(5_000)
    await done

    expect(exitCodes).toEqual([0])
  })
})

describe('createShutdownHandler: ordering (P4-06)', () => {
  it('flips readiness, drains SSE, then stops accepting connections, in that order', () => {
    const { handler, calls } = build()

    handler('SIGTERM')

    expect(calls.sequenceOf('readiness.markShuttingDown', 'drain.run', 'server.close')).toEqual([
      'readiness.markShuttingDown',
      'drain.run',
      'server.close',
    ])
  })

  it('disposes the container and exits 0 once the server finishes closing', async () => {
    const { handler, calls, exitCodes, settleDispose, finishClose, waitForExit } = build()

    handler('SIGTERM')
    finishClose()
    settleDispose('resolve')
    await waitForExit()

    expect(exitCodes).toEqual([0])
    expect(calls.sequenceOf('server.close', 'container.dispose')).toEqual([
      'server.close',
      'container.dispose',
    ])
  })

  it('logs and exits 1 when dispose fails while the server is closing', async () => {
    const { handler, exitCodes, settleDispose, finishClose, waitForExit } = build()

    handler('SIGTERM')
    finishClose()
    settleDispose('reject')
    await waitForExit()

    expect(exitCodes).toEqual([1])
  })

  it('exits 1 immediately on a second signal, without draining or closing again', () => {
    const { handler, calls, exitCodes } = build()

    handler('SIGTERM')
    handler('SIGTERM')

    expect(exitCodes).toEqual([1])
    expect(calls.names.filter((name) => name === 'drain.run')).toHaveLength(1)
    expect(calls.names.filter((name) => name === 'server.close')).toHaveLength(1)
  })

  it('forces an exit once the grace period elapses, even if the server never finishes closing', async () => {
    vi.useFakeTimers()
    const { handler, exitCodes, settleDispose, waitForExit } = build(15_000)

    handler('SIGTERM')
    // `server.close`'s callback is never invoked — the stand-in for a client that never
    // disconnects, which is the whole reason the backstop exists.
    await vi.advanceTimersByTimeAsync(15_000)
    settleDispose('resolve')
    await waitForExit()

    expect(exitCodes).toEqual([0])
  })
})

/**
 * What the process does with a fault nobody caught (review finding S4).
 *
 * An unhandled rejection used to exit the process, which cut every live wall and lost the
 * uploads in flight over a rejected promise nobody awaited. It is now logged at error level
 * (the box's alert script counts `"level":"error"` lines) and the process keeps running. An
 * uncaught exception is a different animal: a bug in an unknown state, still logged and exited.
 */
const brokenLogger = (): Logger => {
  const broken: Logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => {
      throw new Error('stdout is gone')
    },
    child: () => broken,
  }
  return broken
}

describe('createProcessFaultHandlers', () => {
  const build = (logger: Logger = new CapturingLogger()) => {
    const exitCodes: number[] = []
    const stderr: string[] = []
    const handlers = createProcessFaultHandlers({
      logger,
      exit: (code) => {
        exitCodes.push(code)
      },
      fallback: (line) => {
        stderr.push(line)
      },
    })
    return { handlers, exitCodes, stderr }
  }

  it('logs an unhandled rejection at error level, with its stack, and does not exit', () => {
    const logger = new CapturingLogger()
    const { handlers, exitCodes } = build(logger)
    const reason = new Error('smtp went away')

    handlers.unhandledRejection(reason)

    expect(exitCodes).toEqual([])
    expect(logger.lines).toHaveLength(1)
    expect(logger.lines[0]).toMatchObject({
      level: 'error',
      message: 'unhandled rejection',
      context: { error: 'smtp went away', stack: reason.stack, count: 1 },
    })
  })

  it('counts the rejections it has seen, in the line it logs', () => {
    const logger = new CapturingLogger()
    const { handlers } = build(logger)

    handlers.unhandledRejection(new Error('a'))
    handlers.unhandledRejection(new Error('b'))
    handlers.unhandledRejection(new Error('c'))

    expect(logger.lines.map((line) => line.context?.['count'])).toEqual([1, 2, 3])
    expect(handlers.rejections).toBe(3)
  })

  it('keeps one count per set of handlers: none is shared across tests', () => {
    const first = build()
    const second = build()

    first.handlers.unhandledRejection('x')

    expect(second.handlers.rejections).toBe(0)
    expect(first.handlers.rejections).toBe(1)
  })

  it.each([
    ['a string', 'plain text', 'plain text'],
    ['undefined', undefined, 'undefined'],
    ['null', null, 'null'],
    ['a number', 42, '42'],
    ['a plain object', { code: 'E_BAD' }, '[object Object]'],
  ])('logs %s as a reason without throwing and without a stack', (_label, reason, text) => {
    const logger = new CapturingLogger()
    const { handlers, exitCodes } = build(logger)

    expect(() => handlers.unhandledRejection(reason)).not.toThrow()

    expect(exitCodes).toEqual([])
    expect(logger.lines[0]?.context).toEqual({ error: text, stack: undefined, count: 1 })
  })

  it('logs a reason whose own toString throws, rather than throwing from the handler', () => {
    const logger = new CapturingLogger()
    const { handlers } = build(logger)
    const hostile = {
      toString: (): string => {
        throw new Error('no string for you')
      },
    }

    expect(() => handlers.unhandledRejection(hostile)).not.toThrow()

    expect(logger.lines).toHaveLength(1)
    expect(logger.lines[0]?.level).toBe('error')
  })

  it('logs an Error whose message getter throws, rather than throwing from the handler', () => {
    const logger = new CapturingLogger()
    const { handlers } = build(logger)
    const hostile = new Error('x')
    Object.defineProperty(hostile, 'message', {
      get: (): string => {
        throw new Error('no message for you')
      },
    })

    expect(() => handlers.unhandledRejection(hostile)).not.toThrow()

    expect(logger.lines[0]?.context).toMatchObject({ error: '[unprintable value]', count: 1 })
  })

  it('never throws when the logger does, so a failing log cannot become an uncaught exception loop', () => {
    const { handlers, exitCodes, stderr } = build(brokenLogger())

    expect(() => handlers.unhandledRejection(new Error('late'))).not.toThrow()

    expect(exitCodes).toEqual([])
    // The line is not lost: it goes to the fallback.
    expect(stderr.join('\n')).toContain('unhandled rejection')
    expect(stderr.join('\n')).toContain('late')
  })

  it('never throws when the logger and the fallback both do', () => {
    const handlers = createProcessFaultHandlers({
      logger: brokenLogger(),
      exit: () => undefined,
      fallback: () => {
        throw new Error('stderr is gone')
      },
    })

    expect(() => handlers.unhandledRejection(new Error('x'))).not.toThrow()
    expect(() => handlers.uncaughtException(new Error('y'))).not.toThrow()
  })

  it('still logs an uncaught exception, with its stack, and exits 1', () => {
    const logger = new CapturingLogger()
    const { handlers, exitCodes } = build(logger)
    const error = new Error('a real bug')

    handlers.uncaughtException(error)

    expect(exitCodes).toEqual([1])
    expect(logger.lines).toEqual([
      {
        level: 'error',
        message: 'uncaught exception',
        context: { error: 'a real bug', stack: error.stack },
      },
    ])
  })

  it('exits 1 on an uncaught exception even when the logger throws', () => {
    const { handlers, exitCodes } = build(brokenLogger())

    expect(() => handlers.uncaughtException(new Error('bug'))).not.toThrow()

    expect(exitCodes).toEqual([1])
  })

  it('treats an uncaught exception that is not an Error as a bug too, and exits 1', () => {
    const logger = new CapturingLogger()
    const { handlers, exitCodes } = build(logger)

    handlers.uncaughtException('thrown a string')

    expect(exitCodes).toEqual([1])
    expect(logger.lines[0]?.context).toMatchObject({ error: 'thrown a string' })
  })
})

describe('installShutdown: the process-level handlers', () => {
  type Listener = (...args: unknown[]) => void
  // `process` through its generic emitter surface: its typed overloads take one event at a time.
  const emitter: NodeJS.EventEmitter = process
  const EVENTS = ['SIGTERM', 'SIGINT', 'uncaughtException', 'unhandledRejection'] as const
  const before = new Map<string, Listener[]>()

  afterEach(() => {
    // Take away what installShutdown added, leaving the runner's own listeners alone.
    for (const name of EVENTS) {
      const kept = before.get(name) ?? []
      for (const listener of emitter.listeners(name) as Listener[]) {
        if (!kept.includes(listener)) emitter.removeListener(name, listener)
      }
    }
    before.clear()
    vi.restoreAllMocks()
  })

  const install = (logger: Logger) => {
    for (const name of EVENTS) before.set(name, emitter.listeners(name) as Listener[])
    const container = {
      logger,
      readiness: { markShuttingDown: (): void => undefined },
      dispose: async (): Promise<void> => undefined,
      streamHub: { drain: (): void => undefined },
    } as unknown as Container
    installShutdown({ close: () => undefined }, container)
    return (name: (typeof EVENTS)[number]): Listener[] =>
      (emitter.listeners(name) as Listener[]).filter(
        (listener) => !(before.get(name) ?? []).includes(listener),
      )
  }

  it('keeps the process alive on an unhandled rejection, after logging it', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    const logger = new CapturingLogger()
    const added = install(logger)
    const listeners = added('unhandledRejection')
    expect(listeners).toHaveLength(1)

    ;(listeners[0] as unknown as (reason: unknown) => void)(new Error('nobody awaited me'))

    expect(exit).not.toHaveBeenCalled()
    expect(logger.messages('error')).toEqual(['unhandled rejection'])
  })

  it('still exits 1 on an uncaught exception', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    const logger = new CapturingLogger()
    const added = install(logger)
    const listeners = added('uncaughtException')
    expect(listeners).toHaveLength(1)

    ;(listeners[0] as unknown as (error: Error) => void)(new Error('bug'))

    expect(exit).toHaveBeenCalledExactlyOnceWith(1)
    expect(logger.messages('error')).toEqual(['uncaught exception'])
  })
})
