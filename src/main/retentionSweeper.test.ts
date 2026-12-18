import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createRetentionSweeper,
  makeRetentionFollowUp,
  type RetentionSweeperDeps,
} from './retentionSweeper'
import { FakeClock } from '../application/testing/fakeClock'
import { asClientId, asEventId, asUserId, type UserId } from '../domain/shared/ids'
import { CapturingLogger, type LoggedLine } from '../application/testing/capturingLogger'
import type { SweepPurgeNoticesReport } from '../application/usecases/events/sweepPurgeNotices'
import type {
  PurgeExpiredEvents,
  PurgeExpiredEventsReport,
} from '../application/usecases/events/purgeExpiredEvents'
import type {
  PruneAuditLog,
  PruneAuditLogReport,
} from '../application/usecases/audit/pruneAuditLog'

/**
 * The scheduling half of retention, driven from a test.
 *
 * `src/main` is excluded from the coverage gates — it is wiring, and the gate would only
 * measure how much of `container.ts` a test happened to execute. That exclusion is
 * exactly why this file is explicit: nothing else fails if the sweep stops firing,
 * overlaps itself, or holds the process open at `docker stop`, and the symptom of the
 * first of those is that photographs a host promised to delete quietly stay on disk.
 *
 * The sweep itself is a function here. What `purgeExpiredEvents` deletes, in what order,
 * and what a per-event failure means are its own tests' business
 * (`src/application/usecases/events/purgeExpiredEvents.test.ts`); this asserts only what
 * the composition root adds around it.
 */

const INTERVAL_MS = 3_600_000
const AT = new Date('2026-09-11T20:00:00.000Z')

const WEDDING = asEventId('evt-wedding')
const GALA = asEventId('evt-gala')

const nothingPurged: PurgeExpiredEventsReport = { purged: [], failed: [], archives: {} }
const nothingPruned: PruneAuditLogReport = { pruned: 0, cutoff: AT }

const at = (lines: readonly LoggedLine[], level: LoggedLine['level']): readonly LoggedLine[] =>
  lines.filter((line) => line.level === level)

/** A sweep whose completion the test decides, for everything about overlap. */
const controllableSweep = (): {
  purge: PurgeExpiredEvents
  started: number
  finish: (report?: PurgeExpiredEventsReport) => Promise<void>
} => {
  let release: ((report: PurgeExpiredEventsReport) => void) | null = null
  const state = {
    purge: (): Promise<PurgeExpiredEventsReport> => {
      state.started += 1
      return new Promise<PurgeExpiredEventsReport>((resolve) => {
        release = resolve
      })
    },
    started: 0,
    finish: async (report: PurgeExpiredEventsReport = nothingPurged): Promise<void> => {
      if (release === null) throw new Error('no sweep is in flight to finish')
      release(report)
      release = null
      // Let the sweeper's own continuation run before the test asserts on it.
      await vi.advanceTimersByTimeAsync(0)
    },
  }
  return state
}

const nothingFinalized = { finalized: [], accountsDeleted: 0, failed: [], reasons: [] }
const nobodyWarned: SweepPurgeNoticesReport = { noticed: [], sent: 0, unsent: 0, failed: [] }

const nobodyToldAboutReplies = {
  noticed: [],
  sent: 0,
  unsent: 0,
  skippedBudget: 0,
  stale: 0,
  failed: [],
}

const noEventNotices = nobodyToldAboutReplies
const noFeedbackAsks = { noticed: 0, sent: 0, unsent: 0, skippedBudget: 0, failed: [] as UserId[] }

const noAnnouncements = {
  sent: 0,
  unsent: 0,
  heldByBudget: false,
  timedOut: false,
  finished: 0,
  failed: [] as string[],
}
const nothingPruned2 = { deliveries: 0, announcements: 0 }

const noGuestMails = { noticed: 0, sent: 0, unsent: 0, skippedBudget: 0, stale: 0, failed: 0 }

const noDigests = { claimed: 0, sent: 0, unsent: 0, skippedBudget: 0, failed: [] }

const nothingSignups = { expired: 0, released: 0, erased: 0 }

const build = (overrides: Partial<RetentionSweeperDeps> = {}) => {
  const logger = new CapturingLogger()
  const { lines } = logger
  const clock = new FakeClock(AT)
  const sweeper = createRetentionSweeper({
    purge: async () => nothingPurged,
    pruneAuditLog: async () => nothingPruned,
    finalizeOffboardedClients: async () => nothingFinalized,
    sweepPurgeNotices: async () => nobodyWarned,
    purgeExpiredRsvps: async () => ({ deleted: 0 }),
    sweepSignups: async () => nothingSignups,
    pruneMailBudget: async () => ({ erased: 0 }),
    sweepGuestMails: async () => noGuestMails,
    sweepRsvpNotices: async () => nobodyToldAboutReplies,
    sweepRsvpDigests: async () => noDigests,
    sweepEventNotices: async () => noEventNotices,
    sweepFeedbackAsks: async () => noFeedbackAsks,
    sweepHostAnnouncements: async () => noAnnouncements,
    pruneHostAnnouncements: async () => nothingPruned2,
    logger,
    clock,
    intervalMs: INTERVAL_MS,
    ...overrides,
  })
  return { sweeper, lines, clock }
}

describe('createRetentionSweeper', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('the schedule', () => {
    it('does not sweep at startup, so a restart mid-event does not begin deleting albums', async () => {
      // Restarts cluster around the busiest moments — a crash during the party, a
      // redeploy. Retention is measured in days, so an hour of lag costs nothing and
      // `npm run purge` is there for an operator who wants it now.
      let swept = 0
      const { sweeper } = build({
        purge: async () => {
          swept += 1
          return nothingPurged
        },
      })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1)

      expect(swept).toBe(0)
    })

    it('sweeps once per interval', async () => {
      let swept = 0
      const { sweeper } = build({
        purge: async () => {
          swept += 1
          return nothingPurged
        },
      })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3)

      expect(swept).toBe(3)
      sweeper.stop()
    })

    it('starts one timer however many times it is started, and says it is scheduled once', async () => {
      let swept = 0
      const { sweeper, lines } = build({
        purge: async () => {
          swept += 1
          return nothingPurged
        },
      })

      sweeper.start()
      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)

      expect(swept).toBe(1)
      expect(lines.filter((line) => line.message === 'retention sweep scheduled')).toHaveLength(1)
      sweeper.stop()
    })

    it('stops sweeping once stopped', async () => {
      let swept = 0
      const { sweeper } = build({
        purge: async () => {
          swept += 1
          return nothingPurged
        },
      })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      sweeper.stop()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 5)

      expect(swept).toBe(1)
    })

    it('survives being stopped before it was ever started', () => {
      const { sweeper } = build()

      expect(() => sweeper.stop()).not.toThrow()
    })
  })

  describe('never two sweeps at once', () => {
    it('skips a tick that arrives while the previous sweep is still running', async () => {
      // Two concurrent recursive directory removals over the same event is how a media
      // root ends up half deleted with both runs reporting failure.
      const sweep = controllableSweep()
      const { sweeper, lines } = build({ purge: sweep.purge })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      expect(sweep.started).toBe(1)

      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 4)

      expect(sweep.started).toBe(1)
      expect(at(lines, 'warn')).toHaveLength(4)
      expect(at(lines, 'warn')[0]?.message).toContain('skipped')

      sweeper.stop()
      await sweep.finish()
    })

    it('sweeps again on the next tick once the slow one has finished', async () => {
      const sweep = controllableSweep()
      const { sweeper } = build({ purge: sweep.purge })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      expect(sweep.started).toBe(1)

      await sweep.finish()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)

      expect(sweep.started).toBe(2)
      sweeper.stop()
      await sweep.finish()
    })

    it('reports the skip to its caller rather than pretending a sweep happened', async () => {
      const sweep = controllableSweep()
      const { sweeper } = build({ purge: sweep.purge })

      const first = sweeper.runOnce()
      const second = await sweeper.runOnce()

      expect(second).toEqual({ status: 'skipped' })
      await sweep.finish()
      expect(await first).toEqual({ status: 'completed', report: nothingPurged })
    })

    it('releases the guard after a sweep that threw, so one bad run does not wedge it forever', async () => {
      let swept = 0
      const { sweeper } = build({
        purge: async () => {
          swept += 1
          throw new Error('database is closed')
        },
      })

      expect((await sweeper.runOnce()).status).toBe('failed')
      expect((await sweeper.runOnce()).status).toBe('failed')
      expect(swept).toBe(2)
    })
  })

  describe('the report reaches the operator', () => {
    it('logs the purged ids, which are the last record those albums existed', async () => {
      const { sweeper, lines } = build({
        purge: async () => ({ purged: [WEDDING, GALA], failed: [], archives: {} }),
      })

      await sweeper.runOnce()

      const info = at(lines, 'info')
      expect(info).toHaveLength(1)
      expect(info[0]?.context).toMatchObject({
        purged: 2,
        purgedIds: 'evt-wedding evt-gala',
      })
    })

    it('logs failed ids at error level, the only signal an operator gets that a disk is wedged', async () => {
      const { sweeper, lines } = build({
        purge: async () => ({ purged: [], failed: [GALA], archives: {} }),
      })

      await sweeper.runOnce()

      const errors = at(lines, 'error')
      expect(errors).toHaveLength(1)
      expect(errors[0]?.context).toMatchObject({ failed: 1, failedIds: 'evt-gala' })
    })

    it('reports both halves of a mixed run', async () => {
      const { sweeper, lines } = build({
        purge: async () => ({ purged: [WEDDING], failed: [GALA], archives: {} }),
      })

      await sweeper.runOnce()

      expect(at(lines, 'info')).toHaveLength(1)
      expect(at(lines, 'error')).toHaveLength(1)
    })

    it('keeps an empty sweep at debug, so an hourly timer does not become the log file', async () => {
      const { sweeper, lines } = build()

      await sweeper.runOnce()

      expect(at(lines, 'debug')).toHaveLength(1)
      expect(at(lines, 'info')).toHaveLength(0)
      expect(at(lines, 'error')).toHaveLength(0)
    })

    it('times the sweep with the injected clock', async () => {
      const clock = new FakeClock(AT)
      const { sweeper, lines } = build({
        clock,
        purge: async () => {
          clock.advance(4_000)
          return { purged: [WEDDING], failed: [], archives: {} }
        },
      })

      await sweeper.runOnce()

      expect(at(lines, 'info')[0]?.context).toMatchObject({ durationMs: 4_000 })
    })

    it('announces the schedule when it starts, so a boot log proves retention is armed', () => {
      const { sweeper, lines } = build()

      sweeper.start()

      expect(at(lines, 'info')[0]).toMatchObject({
        message: 'retention sweep scheduled',
        context: { intervalMs: INTERVAL_MS },
      })
      sweeper.stop()
    })
  })

  describe('a sweep that throws', () => {
    it('never rejects, because an unhandled rejection from a timer is only an anonymous error line', async () => {
      // shutdown.ts logs an unhandledRejection and keeps running. A purge that cannot read
      // the database must cost one sweep and say so by name.
      const { sweeper } = build({
        purge: () => Promise.reject(new Error('SQLITE_BUSY')),
      })

      const outcome = await sweeper.runOnce()

      expect(outcome).toMatchObject({ status: 'failed' })
    })

    it('catches a synchronous throw too, not only a rejected promise', async () => {
      // A `purge` that threw before returning its promise would escape a try block
      // opened after the call, and the timer's `void runOnce()` would become the
      // unhandled rejection that takes the process down.
      const { sweeper } = build({
        purge: () => {
          throw new Error('the media root is gone')
        },
      })

      const outcome = await sweeper.runOnce()

      expect(outcome).toMatchObject({ status: 'failed' })
      // And the guard is released, so the next tick still sweeps.
      expect((await sweeper.runOnce()).status).toBe('failed')
    })

    it('logs why', async () => {
      const { sweeper, lines } = build({
        purge: () => Promise.reject(new Error('SQLITE_BUSY')),
      })

      await sweeper.runOnce()

      expect(at(lines, 'error')[0]?.context).toMatchObject({ error: 'SQLITE_BUSY' })
    })

    it('does not take the process down when the timer is what called it', async () => {
      const rejections: unknown[] = []
      const onRejection = (reason: unknown): void => void rejections.push(reason)
      process.on('unhandledRejection', onRejection)

      const { sweeper } = build({ purge: () => Promise.reject(new Error('SQLITE_BUSY')) })
      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      sweeper.stop()

      process.off('unhandledRejection', onRejection)
      expect(rejections).toEqual([])
    })
  })

  describe('the audit log, pruned on the same dial', () => {
    const pruningTo = (report: PruneAuditLogReport) => {
      const state = { ran: 0, prune: null as unknown as PruneAuditLog }
      state.prune = async () => {
        state.ran += 1
        return report
      }
      return state
    }

    it('prunes once per sweep, so the one setting that honours retention honours the audit log’s too', async () => {
      const audit = pruningTo(nothingPruned)
      const { sweeper } = build({ pruneAuditLog: audit.prune })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3)

      expect(audit.ran).toBe(3)
      sweeper.stop()
    })

    it('does not prune at startup, any more than it purges', async () => {
      const audit = pruningTo(nothingPruned)
      const { sweeper } = build({ pruneAuditLog: audit.prune })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1)

      expect(audit.ran).toBe(0)
      sweeper.stop()
    })

    it('prunes after the events are purged, not before', async () => {
      const order: string[] = []
      const { sweeper } = build({
        purge: async () => {
          order.push('purge')
          return nothingPurged
        },
        pruneAuditLog: async () => {
          order.push('prune')
          return nothingPruned
        },
      })

      await sweeper.runOnce()

      expect(order).toEqual(['purge', 'prune'])
    })

    it('logs how many rows went and the cutoff, at info, when some did', async () => {
      const cutoff = new Date('2025-09-11T20:00:00.000Z')
      const { sweeper, lines } = build({ pruneAuditLog: pruningTo({ pruned: 7, cutoff }).prune })

      await sweeper.runOnce()

      expect(at(lines, 'info')).toEqual([
        expect.objectContaining({
          message: 'audit log pruned',
          context: { pruned: 7, olderThan: '2025-09-11T20:00:00.000Z' },
        }),
      ])
    })

    it('says nothing when nothing was old enough, so an hourly timer does not become the log file', async () => {
      const { sweeper, lines } = build({ pruneAuditLog: pruningTo(nothingPruned).prune })

      await sweeper.runOnce()

      expect(lines.filter((line) => line.message.startsWith('audit log'))).toEqual([])
    })

    it('does not turn a failed prune into a failed event purge: the outcome is still the purge’s own', async () => {
      const report: PurgeExpiredEventsReport = { purged: [WEDDING], failed: [], archives: {} }
      const { sweeper } = build({
        purge: async () => report,
        pruneAuditLog: async () => {
          throw new Error('database is locked')
        },
      })

      expect(await sweeper.runOnce()).toEqual({ status: 'completed', report })
    })

    it('logs a failed prune at error level, with why, and never rejects', async () => {
      const { sweeper, lines } = build({
        pruneAuditLog: async () => {
          throw new Error('database is locked')
        },
      })

      await expect(sweeper.runOnce()).resolves.toBeDefined()

      expect(at(lines, 'error')).toEqual([
        expect.objectContaining({
          message: 'audit log prune failed',
          context: { error: 'database is locked' },
        }),
      ])
    })

    it('catches a synchronous throw from the prune too, since a timer callback must never reject', async () => {
      const { sweeper, lines } = build({
        pruneAuditLog: () => {
          throw new Error('boom')
        },
      })

      await expect(sweeper.runOnce()).resolves.toBeDefined()

      expect(at(lines, 'error')[0]?.message).toBe('audit log prune failed')
    })

    it('still prunes when the event purge itself threw, because the two are independent', async () => {
      const audit = pruningTo(nothingPruned)
      const { sweeper } = build({
        purge: async () => {
          throw new Error('database is closed')
        },
        pruneAuditLog: audit.prune,
      })

      const outcome = await sweeper.runOnce()

      expect(outcome.status).toBe('failed')
      expect(audit.ran).toBe(1)
    })

    it('does not prune on a tick that is skipped because the previous sweep is still running', async () => {
      const sweep = controllableSweep()
      const audit = pruningTo(nothingPruned)
      const { sweeper } = build({ purge: sweep.purge, pruneAuditLog: audit.prune })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3)
      expect(audit.ran).toBe(0)

      await sweep.finish()

      expect(audit.ran).toBe(1)
      sweeper.stop()
    })

    it('keeps the overlap guard up during the prune even when the purge threw synchronously', async () => {
      let release: (report: PruneAuditLogReport) => void = () => {}
      let purges = 0
      let prunes = 0
      const { sweeper } = build({
        purge: () => {
          purges += 1
          throw new Error('database is closed')
        },
        pruneAuditLog: () => {
          prunes += 1
          if (prunes > 1) return Promise.resolve(nothingPruned)
          return new Promise<PruneAuditLogReport>((resolve) => {
            release = resolve
          })
        },
      })

      const first = sweeper.runOnce()
      await vi.advanceTimersByTimeAsync(0)
      const second = await sweeper.runOnce()
      release(nothingPruned)
      await first

      expect(second).toEqual({ status: 'skipped' })
      expect(purges).toBe(1)
      expect(prunes).toBe(1)
    })

    it('keeps the overlap guard up while the prune runs, so two sweeps never prune at once', async () => {
      let release: (report: PruneAuditLogReport) => void = () => {}
      let started = 0
      const { sweeper } = build({
        pruneAuditLog: () => {
          started += 1
          // Only the first prune hangs: a second one, which is the failure under test, must
          // end the test red and quickly, not by timing out.
          if (started > 1) return Promise.resolve(nothingPruned)
          return new Promise<PruneAuditLogReport>((resolve) => {
            release = resolve
          })
        },
      })

      const first = sweeper.runOnce()
      await vi.advanceTimersByTimeAsync(0)
      const second = await sweeper.runOnce()
      release(nothingPruned)
      await first

      expect(second).toEqual({ status: 'skipped' })
      expect(started).toBe(1)
    })
  })

  describe('shutdown', () => {
    it('returns immediately rather than waiting out an in-flight sweep', async () => {
      // `docker stop` gives ten seconds. Forty recursive deletions do not fit in it, and
      // the sweep is resumable — an interrupted event still has its row, so the next run
      // picks it up and the idempotent deleteEvent finishes the directory.
      const sweep = controllableSweep()
      const { sweeper, lines } = build({ purge: sweep.purge })

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      sweeper.stop()

      expect(at(lines, 'warn')[0]?.message).toContain('shutting down during a retention sweep')
      await sweep.finish()
    })

    it('says nothing about an in-flight sweep when none is running', async () => {
      const { sweeper, lines } = build()

      sweeper.start()
      await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      sweeper.stop()

      expect(at(lines, 'warn')).toHaveLength(0)
    })
  })
})

describe('createRetentionSweeper: the end of an offboarding (G2-14 part 3)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('finalises after it purged, in that order, once per sweep and never at startup', async () => {
    const order: string[] = []
    const { sweeper } = build({
      purge: async () => {
        order.push('purge')
        return nothingPurged
      },
      finalizeOffboardedClients: async () => {
        order.push('finalize')
        return nothingFinalized
      },
    })

    sweeper.start()
    await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1)
    expect(order).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(order).toEqual(['purge', 'finalize'])
    sweeper.stop()
  })

  it('says what it finalised, with the ids and the number of accounts that went', async () => {
    const { sweeper, lines } = build({
      finalizeOffboardedClients: async () => ({
        finalized: [asClientId('client-1'), asClientId('client-2')],
        accountsDeleted: 3,
        failed: [],
        reasons: [],
      }),
    })

    await sweeper.runOnce()

    expect(at(lines, 'info')).toContainEqual(
      expect.objectContaining({
        message: 'retention sweep finalised offboarded clients',
        context: expect.objectContaining({
          finalized: 2,
          finalizedIds: 'client-1 client-2',
          accountsDeleted: 3,
        }),
      }),
    )
  })

  it('reports a client it could not finish as an error, with its id', async () => {
    const { sweeper, lines } = build({
      finalizeOffboardedClients: async () => ({
        finalized: [],
        accountsDeleted: 0,
        failed: [asClientId('client-3')],
        reasons: [{ clientId: asClientId('client-3'), reason: 'database is locked' }],
      }),
    })

    await sweeper.runOnce()

    expect(at(lines, 'error')).toContainEqual(
      expect.objectContaining({
        message: 'retention sweep could not finalise every offboarded client',
        context: expect.objectContaining({
          failed: 1,
          failedIds: 'client-3',
          reasons: 'client-3: database is locked',
        }),
      }),
    )
  })

  it('survives a finalisation that throws, and still prunes the audit log and releases the guard', async () => {
    let pruned = 0
    const { sweeper, lines } = build({
      pruneAuditLog: async () => {
        pruned += 1
        return nothingPruned
      },
      finalizeOffboardedClients: async () => {
        throw new Error('database is locked')
      },
    })

    const first = await sweeper.runOnce()
    const second = await sweeper.runOnce()

    expect(first.status).toBe('completed')
    expect(second.status).toBe('completed')
    expect(pruned).toBe(2)
    expect(at(lines, 'error')).toContainEqual(
      expect.objectContaining({ message: 'offboarded clients could not be finalised' }),
    )
  })

  it('finalises even when the purge itself failed: the two are independent halves of a sweep', async () => {
    let finalized = 0
    const { sweeper } = build({
      purge: async () => {
        throw new Error('database is locked')
      },
      finalizeOffboardedClients: async () => {
        finalized += 1
        return nothingFinalized
      },
    })

    const outcome = await sweeper.runOnce()

    expect(outcome.status).toBe('failed')
    expect(finalized).toBe(1)
  })
})

describe('makeRetentionFollowUp: the steps after a purge, shared with `npm run purge`', () => {
  it('finalises the offboarded clients before it prunes the audit log', async () => {
    // A finalisation writes audit lines, and the prune that follows should read them.
    const order: string[] = []
    const followUp = makeRetentionFollowUp({
      purgeExpiredRsvps: async () => {
        order.push('rsvps')
        return { deleted: 0 }
      },
      sweepSignups: async () => {
        order.push('signups')
        return nothingSignups
      },
      pruneMailBudget: async () => {
        order.push('mailCounts')
        return { erased: 0 }
      },
      sweepGuestMails: async () => {
        order.push('guestMails')
        return noGuestMails
      },
      sweepRsvpNotices: async () => {
        order.push('rsvpNotices')
        return nobodyToldAboutReplies
      },
      sweepRsvpDigests: async () => {
        order.push('digests')
        return noDigests
      },
      sweepEventNotices: async () => {
        order.push('eventNotices')
        return noEventNotices
      },
      sweepFeedbackAsks: async () => {
        order.push('feedbackAsks')
        return noFeedbackAsks
      },
      sweepHostAnnouncements: async () => {
        order.push('announcements')
        return noAnnouncements
      },
      pruneHostAnnouncements: async () => {
        order.push('announcementsPruned')
        return nothingPruned2
      },
      finalizeOffboardedClients: async () => {
        order.push('finalize')
        return nothingFinalized
      },
      sweepPurgeNotices: async () => {
        order.push('warn')
        return nobodyWarned
      },
      pruneAuditLog: async () => {
        order.push('prune')
        return nothingPruned
      },
      logger: new CapturingLogger(),
    })

    await followUp()

    expect(order).toEqual([
      'rsvpNotices',
      'guestMails',
      'rsvps',
      'signups',
      'mailCounts',
      'warn',
      'digests',
      'eventNotices',
      'feedbackAsks',
      'announcements',
      'announcementsPruned',
      'finalize',
      'prune',
    ])
  })

  it('still prunes when finalising throws, and never rejects', async () => {
    const logger = new CapturingLogger()
    let pruned = false
    const followUp = makeRetentionFollowUp({
      purgeExpiredRsvps: async () => ({ deleted: 0 }),
      sweepSignups: async () => nothingSignups,
      pruneMailBudget: async () => ({ erased: 0 }),
      sweepGuestMails: async () => noGuestMails,
      sweepRsvpNotices: async () => nobodyToldAboutReplies,
      sweepRsvpDigests: async () => noDigests,
      sweepEventNotices: async () => noEventNotices,
      sweepFeedbackAsks: async () => noFeedbackAsks,
      sweepHostAnnouncements: async () => noAnnouncements,
      pruneHostAnnouncements: async () => nothingPruned2,
      finalizeOffboardedClients: async () => {
        throw new Error('database is locked')
      },
      sweepPurgeNotices: async () => nobodyWarned,
      pruneAuditLog: async () => {
        pruned = true
        return nothingPruned
      },
      logger,
    })

    await expect(followUp()).resolves.toBeUndefined()

    expect(pruned).toBe(true)
    expect(at(logger.lines, 'error').map((line) => line.message)).toEqual([
      'offboarded clients could not be finalised',
    ])
  })
})

describe('the warning before the replies are erased rides the follow-up (spec 32, R1)', () => {
  it('runs before the replies are erased, so the count is still there', async () => {
    const order: string[] = []
    const { sweeper } = build({
      sweepRsvpNotices: async () => {
        order.push('notice')
        return nobodyToldAboutReplies
      },
      purgeExpiredRsvps: async () => {
        order.push('erase')
        return { deleted: 0 }
      },
    })

    await sweeper.runOnce()

    expect(order).toEqual(['notice', 'erase'])
  })

  it('says which events were warned and how many mails went', async () => {
    const { sweeper, lines } = build({
      sweepRsvpNotices: async () => ({
        noticed: [{ eventId: asEventId('evt-1'), kind: 'rsvpErasure' as const, level: 7 as const }],
        sent: 2,
        unsent: 1,
        skippedBudget: 0,
        stale: 0,
        failed: [],
      }),
    })

    await sweeper.runOnce()

    const line = lines.find((entry) => entry.message === 'retention sweep sent replies notices')
    expect(line?.context).toMatchObject({ events: 1, levels: 'evt-1:7', sent: 2, unsent: 1 })
  })

  it('stays silent when nobody was due', async () => {
    const { sweeper, lines } = build()
    await sweeper.runOnce()
    expect(lines.map((entry) => entry.message)).not.toContain(
      'retention sweep sent replies notices',
    )
  })

  it('logs the events it could not examine as an error, ids included', async () => {
    const { sweeper, lines } = build({
      sweepRsvpNotices: async () => ({
        noticed: [],
        sent: 0,
        unsent: 0,
        skippedBudget: 0,
        stale: 0,
        failed: [asEventId('evt-1'), asEventId('evt-2')],
      }),
    })

    await sweeper.runOnce()

    expect(
      lines.find((entry) => entry.message === 'replies notices could not examine every event')
        ?.context,
    ).toMatchObject({ failed: 2, failedIds: 'evt-1 evt-2' })
  })

  it('never stops the erasure when it throws, and logs an Error or plain text', async () => {
    for (const thrown of [new Error('database is locked'), 'plain']) {
      let erased = false
      const { sweeper, lines } = build({
        sweepRsvpNotices: async () => {
          throw thrown
        },
        purgeExpiredRsvps: async () => {
          erased = true
          return { deleted: 0 }
        },
      })

      await sweeper.runOnce()

      expect(erased).toBe(true)
      expect(lines.find((entry) => entry.message === 'replies notices failed')?.context).toEqual({
        error: thrown instanceof Error ? thrown.message : thrown,
      })
    }
  })
})

describe("the guests' mail queue rides the follow-up (spec 45, G3)", () => {
  it('replays the queue before the replies are erased, so a queued mail still has its reply', async () => {
    const order: string[] = []
    const { sweeper } = build({
      sweepGuestMails: async () => {
        order.push('queue')
        return noGuestMails
      },
      purgeExpiredRsvps: async () => {
        order.push('erase')
        return { deleted: 0 }
      },
    })

    await sweeper.runOnce()

    expect(order).toEqual(['queue', 'erase'])
  })

  it('says what it replayed, by counts, and what it could not examine', async () => {
    const { sweeper, lines } = build({
      sweepGuestMails: async () => ({
        noticed: 2,
        sent: 1,
        unsent: 1,
        skippedBudget: 3,
        stale: 1,
        failed: 2,
      }),
    })

    await sweeper.runOnce()

    expect(
      lines.find((entry) => entry.message === "retention sweep replayed the guests' mails")
        ?.context,
    ).toEqual({ noticed: 2, sent: 1, unsent: 1, skippedBudget: 3, stale: 1 })
    expect(
      lines.find((entry) => entry.message === 'guest mails could not all be examined')?.context,
    ).toEqual({ failed: 2 })
  })

  it('stays silent when the queue was empty', async () => {
    const { sweeper, lines } = build()
    await sweeper.runOnce()
    expect(lines.map((entry) => entry.message)).not.toContain(
      "retention sweep replayed the guests' mails",
    )
  })

  it('never stops the erasure when it throws, and logs the error name only', async () => {
    let erased = false
    const { sweeper, lines } = build({
      sweepGuestMails: async () => {
        throw new TypeError('secret hote@example.test')
      },
      purgeExpiredRsvps: async () => {
        erased = true
        return { deleted: 0 }
      },
    })

    await sweeper.runOnce()

    expect(erased).toBe(true)
    expect(lines.find((entry) => entry.message === 'guest mails failed')?.context).toEqual({
      error: 'TypeError',
    })
  })
})

describe('the daily summaries ride the follow-up (spec 32, R2)', () => {
  it('says how many were claimed and sent', async () => {
    const { sweeper, lines } = build({
      sweepRsvpDigests: async () => ({
        claimed: 2,
        sent: 1,
        unsent: 1,
        skippedBudget: 0,
        failed: [],
      }),
    })

    await sweeper.runOnce()

    const line = lines.find(
      (entry) => entry.message === 'retention sweep wrote the daily summaries of the replies',
    )
    expect(line?.context).toMatchObject({ claimed: 2, sent: 1, unsent: 1 })
  })

  it('says something when only the budget held them back, and stays silent when nothing was due', async () => {
    const held = build({
      sweepRsvpDigests: async () => ({
        claimed: 0,
        sent: 0,
        unsent: 0,
        skippedBudget: 3,
        failed: [],
      }),
    })
    await held.sweeper.runOnce()
    expect(held.lines.map((entry) => entry.message)).toContain(
      'retention sweep wrote the daily summaries of the replies',
    )

    const quiet = build()
    await quiet.sweeper.runOnce()
    expect(quiet.lines.map((entry) => entry.message)).not.toContain(
      'retention sweep wrote the daily summaries of the replies',
    )
  })

  it('lists the candidates it could not examine, and never stops the rest when it throws', async () => {
    const failing = build({
      sweepRsvpDigests: async () => ({
        claimed: 0,
        sent: 0,
        unsent: 0,
        skippedBudget: 0,
        failed: ['evt-1:user-1'],
      }),
    })
    await failing.sweeper.runOnce()
    expect(
      failing.lines.find((e) => e.message === 'replies digests could not examine every candidate')
        ?.context,
    ).toMatchObject({ failed: 1, failedIds: 'evt-1:user-1' })

    for (const thrown of [new Error('x'), 'plain']) {
      let pruned = false
      const { sweeper, lines } = build({
        sweepRsvpDigests: async () => {
          throw thrown
        },
        pruneAuditLog: async () => {
          pruned = true
          return nothingPruned
        },
      })
      await sweeper.runOnce()
      expect(pruned).toBe(true)
      expect(lines.find((e) => e.message === 'replies digests failed')?.context).toEqual({
        error: thrown instanceof Error ? 'Error' : 'unknown',
      })
    }
  })
})

describe('the notices of the life of an event ride the follow-up (spec 32, A3, A5)', () => {
  it('says which notices were written and how many mails left', async () => {
    const { sweeper, lines } = build({
      sweepEventNotices: async () => ({
        noticed: [{ eventId: asEventId('evt-1'), kind: 'eventClosed' }],
        sent: 2,
        unsent: 1,
        skippedBudget: 0,
        stale: 0,
        failed: [],
      }),
    })

    await sweeper.runOnce()

    const line = lines.find((entry) => entry.message === 'retention sweep wrote event notices')
    expect(line?.context).toMatchObject({
      events: 1,
      kinds: 'evt-1:eventClosed',
      sent: 2,
      unsent: 1,
    })
  })

  it('says something when only the budget held them back, and stays silent when nothing was due', async () => {
    const held = build({
      sweepEventNotices: async () => ({ ...noEventNotices, skippedBudget: 2 }),
    })
    await held.sweeper.runOnce()
    expect(held.lines.map((entry) => entry.message)).toContain(
      'retention sweep wrote event notices',
    )

    const quiet = build()
    await quiet.sweeper.runOnce()
    expect(quiet.lines.map((entry) => entry.message)).not.toContain(
      'retention sweep wrote event notices',
    )
  })

  it('lists the events it could not examine, and never stops the rest when it throws', async () => {
    const failing = build({
      sweepEventNotices: async () => ({ ...noEventNotices, failed: [asEventId('evt-9')] }),
    })
    await failing.sweeper.runOnce()
    expect(
      failing.lines.find((e) => e.message === 'event notices could not examine every event')
        ?.context,
    ).toMatchObject({ failed: 1, failedIds: 'evt-9' })

    for (const thrown of [new Error('x'), 'plain']) {
      let pruned = false
      const { sweeper, lines } = build({
        sweepEventNotices: async () => {
          throw thrown
        },
        pruneAuditLog: async () => {
          pruned = true
          return nothingPruned
        },
      })
      await sweeper.runOnce()
      expect(pruned).toBe(true)
      expect(lines.find((e) => e.message === 'event notices failed')?.context).toEqual({
        error: thrown instanceof Error ? 'Error' : 'unknown',
      })
    }
  })
})

describe('the announcements to the hosts ride the follow-up (spec 32, A8)', () => {
  it('says how many mails left and how many announcements finished, with the budget that held it back', async () => {
    const { sweeper, lines } = build({
      sweepHostAnnouncements: async () => ({
        sent: 40,
        unsent: 1,
        heldByBudget: true,
        timedOut: false,
        finished: 0,
        failed: [],
      }),
    })

    await sweeper.runOnce()

    const line = lines.find((entry) => entry.message === 'retention sweep sent host announcements')
    expect(line?.context).toEqual({ sent: 40, unsent: 1, finished: 0, heldByBudget: true })
  })

  it('stays silent when nothing was due, and lists what it could not examine', async () => {
    const quiet = build()
    await quiet.sweeper.runOnce()
    expect(quiet.lines.map((entry) => entry.message)).not.toContain(
      'retention sweep sent host announcements',
    )

    const failing = build({
      sweepHostAnnouncements: async () => ({ ...noAnnouncements, failed: ['a-1', 'a-2'] }),
    })
    await failing.sweeper.runOnce()
    expect(
      failing.lines.find(
        (entry) => entry.message === 'host announcements could not all be examined',
      )?.context,
    ).toEqual({ failed: 2, failedIds: 'a-1 a-2' })
  })

  it('says what the retention erased, and nothing when nothing was old enough', async () => {
    const { sweeper, lines } = build({
      pruneHostAnnouncements: async () => ({ deliveries: 12, announcements: 1 }),
    })

    await sweeper.runOnce()

    expect(
      lines.find((entry) => entry.message === 'retention sweep erased old host announcements')
        ?.context,
    ).toEqual({ deliveries: 12, announcements: 1 })
    const quiet = build()
    await quiet.sweeper.runOnce()
    expect(quiet.lines.map((entry) => entry.message)).not.toContain(
      'retention sweep erased old host announcements',
    )
  })

  it('never stops the rest when either throws, and names the error, not its message', async () => {
    for (const thrown of [new Error('secret'), 'plain']) {
      let pruned = false
      const { sweeper, lines } = build({
        sweepHostAnnouncements: async () => {
          throw thrown
        },
        pruneHostAnnouncements: async () => {
          throw thrown
        },
        pruneAuditLog: async () => {
          pruned = true
          return nothingPruned
        },
      })

      await sweeper.runOnce()

      expect(pruned).toBe(true)
      const expected = { error: thrown instanceof Error ? 'Error' : 'unknown' }
      expect(lines.find((e) => e.message === 'host announcements failed')?.context).toEqual(
        expected,
      )
      expect(
        lines.find((e) => e.message === 'host announcements could not be pruned')?.context,
      ).toEqual(expected)
    }
  })
})

describe('the mail counts ride the follow-up (spec 32)', () => {
  it('says how many days of counts were erased', async () => {
    const { sweeper, lines } = build({ pruneMailBudget: async () => ({ erased: 3 }) })

    await sweeper.runOnce()

    const line = lines.find((entry) => entry.message === 'retention sweep erased old mail counts')
    expect(line?.level).toBe('info')
    expect(line?.context).toMatchObject({ days: 3 })
  })

  it('stays silent when nothing was old enough', async () => {
    const { sweeper, lines } = build()

    await sweeper.runOnce()

    expect(lines.map((entry) => entry.message)).not.toContain(
      'retention sweep erased old mail counts',
    )
  })

  it('logs an error, and still warns, finalises and prunes, when the step throws', async () => {
    const order: string[] = []
    const { sweeper, lines } = build({
      pruneMailBudget: async () => {
        throw new Error('database is locked')
      },
      sweepPurgeNotices: async () => {
        order.push('warn')
        return nobodyWarned
      },
      pruneAuditLog: async () => {
        order.push('prune')
        return nothingPruned
      },
    })

    await sweeper.runOnce()

    expect(order).toEqual(['warn', 'prune'])
    expect(at(lines, 'error').map((entry) => entry.message)).toContain(
      'mail counts could not be pruned',
    )
  })

  it('logs a failure that is not an Error as text', async () => {
    const { sweeper, lines } = build({
      pruneMailBudget: async () => {
        throw 'plain'
      },
    })

    await sweeper.runOnce()

    expect(
      lines.find((entry) => entry.message === 'mail counts could not be pruned')?.context,
    ).toEqual({ error: 'plain' })
  })
})

describe('the signup requests ride the follow-up (spec 31)', () => {
  it('says how many were erased, expired and released', async () => {
    const { sweeper, lines } = build({
      sweepSignups: async () => ({ expired: 1, released: 2, erased: 3 }),
    })

    await sweeper.runOnce()

    const line = lines.find((entry) => entry.message === 'retention sweep erased signup requests')
    expect(line?.level).toBe('info')
    expect(line?.context).toMatchObject({ erased: 3, expired: 1, released: 2 })
  })

  it('says something when only a claim was released', async () => {
    const { sweeper, lines } = build({
      sweepSignups: async () => ({ expired: 0, released: 1, erased: 0 }),
    })
    await sweeper.runOnce()
    expect(lines.map((entry) => entry.message)).toContain('retention sweep erased signup requests')
  })

  it('stays silent when nothing was due', async () => {
    const { sweeper, lines } = build()
    await sweeper.runOnce()
    expect(lines.map((entry) => entry.message)).not.toContain(
      'retention sweep erased signup requests',
    )
  })

  it('logs an error, and still warns, finalises and prunes, when the sweep throws', async () => {
    const order: string[] = []
    const { sweeper, lines } = build({
      sweepSignups: async () => {
        throw new Error('database is locked')
      },
      sweepPurgeNotices: async () => {
        order.push('warn')
        return nobodyWarned
      },
      pruneAuditLog: async () => {
        order.push('prune')
        return nothingPruned
      },
    })

    await sweeper.runOnce()

    expect(order).toEqual(['warn', 'prune'])
    expect(at(lines, 'error').map((entry) => entry.message)).toContain(
      'signup requests could not be swept',
    )
  })

  it('logs a failure that is not an Error as text', async () => {
    const { sweeper, lines } = build({
      sweepSignups: async () => {
        throw 'plain'
      },
    })
    await sweeper.runOnce()
    expect(
      lines.find((entry) => entry.message === 'signup requests could not be swept')?.context,
    ).toEqual({ error: 'plain' })
  })
})

describe('the guest replies ride the follow-up (spec 30)', () => {
  it('erases the expired replies and says how many went', async () => {
    const { sweeper, lines } = build({ purgeExpiredRsvps: async () => ({ deleted: 4 }) })

    await sweeper.runOnce()

    const line = lines.find(
      (entry) => entry.message === 'retention sweep erased expired guest replies',
    )
    expect(line?.level).toBe('info')
    expect(line?.context).toMatchObject({ deleted: 4 })
  })

  it('stays silent when no reply was due', async () => {
    const { sweeper, lines } = build()

    await sweeper.runOnce()

    expect(lines.map((entry) => entry.message)).not.toContain(
      'retention sweep erased expired guest replies',
    )
  })

  it('logs an error, and still warns, finalises and prunes, when erasing throws', async () => {
    const order: string[] = []
    const { sweeper, lines } = build({
      purgeExpiredRsvps: async () => {
        throw new Error('database is locked')
      },
      sweepPurgeNotices: async () => {
        order.push('warn')
        return nobodyWarned
      },
      finalizeOffboardedClients: async () => {
        order.push('finalize')
        return nothingFinalized
      },
      pruneAuditLog: async () => {
        order.push('prune')
        return nothingPruned
      },
    })

    await expect(sweeper.runOnce()).resolves.toBeDefined()

    expect(order).toEqual(['warn', 'finalize', 'prune'])
    const failure = lines.find(
      (entry) => entry.message === 'expired guest replies could not be erased',
    )
    expect(failure?.level).toBe('error')
    expect(failure?.context).toMatchObject({ error: 'database is locked' })
  })

  it('erases the replies and says so even when the events purge threw: its failure stops nothing after it', async () => {
    const order: string[] = []
    const { sweeper, lines } = build({
      purge: () => Promise.reject(new Error('SQLITE_BUSY')),
      purgeExpiredRsvps: async () => {
        order.push('rsvps')
        return { deleted: 2 }
      },
      sweepPurgeNotices: async () => {
        order.push('warn')
        return nobodyWarned
      },
    })

    const outcome = await sweeper.runOnce()

    expect(outcome).toMatchObject({ status: 'failed' })
    expect(order).toEqual(['rsvps', 'warn'])
    expect(
      lines.find((entry) => entry.message === 'retention sweep erased expired guest replies')
        ?.context,
    ).toMatchObject({ deleted: 2 })
  })

  it('erases a reply that is not an Error with its text', async () => {
    const { sweeper, lines } = build({
      purgeExpiredRsvps: async () => Promise.reject('disk full'),
    })

    await sweeper.runOnce()

    expect(
      lines.find((entry) => entry.message === 'expired guest replies could not be erased')?.context,
    ).toMatchObject({ error: 'disk full' })
  })
})

describe('the purge notices ride the follow-up (spec 22)', () => {
  const warned: SweepPurgeNoticesReport = {
    noticed: [
      { eventId: WEDDING, level: 14 },
      { eventId: GALA, level: 1 },
    ],
    sent: 3,
    unsent: 1,
    failed: [],
  }

  it('tells the log which albums were warned, at which threshold, and how many messages left', async () => {
    const { sweeper, lines } = build({ sweepPurgeNotices: async () => warned })

    await sweeper.runOnce()

    const line = lines.find((entry) => entry.message.startsWith('retention sweep warned'))
    expect(line?.level).toBe('info')
    expect(line?.context).toMatchObject({
      albums: 2,
      levels: 'evt-wedding:14 evt-gala:1',
      sent: 3,
      unsent: 1,
    })
  })

  it('stays silent when nobody was warned, so an hourly timer does not become the log file', async () => {
    const { sweeper, lines } = build()

    await sweeper.runOnce()

    expect(lines.filter((entry) => entry.message.includes('warned'))).toEqual([])
  })

  it('reports an album it could not examine as an error with its id', async () => {
    const { sweeper, lines } = build({
      sweepPurgeNotices: async () => ({ ...nobodyWarned, failed: [GALA] }),
    })

    await sweeper.runOnce()

    const line = lines.find((entry) => entry.message.startsWith('purge notices could not examine'))
    expect(line?.level).toBe('error')
    expect(line?.context).toMatchObject({ failed: 1, failedIds: 'evt-gala' })
  })

  it('never lets a failure of the warning change the purge outcome nor stop the steps after it', async () => {
    let finalized = 0
    let pruned = 0
    const { sweeper, lines } = build({
      purge: async () => ({ purged: [WEDDING], failed: [], archives: { [WEDDING]: 'served' } }),
      sweepPurgeNotices: async () => {
        throw new Error('database is locked')
      },
      finalizeOffboardedClients: async () => {
        finalized += 1
        return nothingFinalized
      },
      pruneAuditLog: async () => {
        pruned += 1
        return nothingPruned
      },
    })

    const outcome = await sweeper.runOnce()

    expect(outcome.status).toBe('completed')
    expect([finalized, pruned]).toEqual([1, 1])
    expect(lines.find((entry) => entry.message === 'purge notices failed')?.level).toBe('error')
  })

  it('does not flatten a thrown value that is not an Error into nothing', async () => {
    const { sweeper, lines } = build({
      sweepPurgeNotices: async () => {
        throw 'plain string'
      },
    })

    await sweeper.runOnce()

    expect(lines.find((entry) => entry.message === 'purge notices failed')?.context).toMatchObject({
      error: 'plain string',
    })
  })
})

describe('what the purge says of the archive an album left with (spec 22)', () => {
  it('names the archive state of every purged album in the info line', async () => {
    const { sweeper, lines } = build({
      purge: async () => ({
        purged: [WEDDING, GALA],
        failed: [],
        archives: { [WEDDING]: 'served', [GALA]: 'sealed' },
      }),
    })

    await sweeper.runOnce()

    const info = at(lines, 'info').find((entry) => entry.message.includes('purged expired events'))
    expect(info?.context).toMatchObject({
      archives: 'evt-wedding archive=served; evt-gala archive=sealed',
    })
  })

  it('warns, with the ids, about an album that left with no archive sent in full', async () => {
    const { sweeper, lines } = build({
      purge: async () => ({
        purged: [WEDDING, GALA],
        failed: [],
        archives: { [WEDDING]: 'served', [GALA]: 'incomplete' },
      }),
    })

    await sweeper.runOnce()

    const warnings = at(lines, 'warn')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]?.context).toMatchObject({
      purged: 1,
      archives: 'evt-gala archive=incomplete',
    })
  })

  it('treats an album the box knows no archive for as none, and warns', async () => {
    const { sweeper, lines } = build({
      purge: async () => ({ purged: [WEDDING], failed: [], archives: {} }),
    })

    await sweeper.runOnce()

    expect(at(lines, 'warn')[0]?.context).toMatchObject({ archives: 'evt-wedding archive=none' })
  })

  it('does not warn when every purged album left with an archive that was sent', async () => {
    const { sweeper, lines } = build({
      purge: async () => ({
        purged: [WEDDING],
        failed: [],
        archives: { [WEDDING]: 'served' },
      }),
    })

    await sweeper.runOnce()

    expect(at(lines, 'warn')).toEqual([])
  })
})

describe('the feedback ask rides the follow-up (spec 43)', () => {
  it('says how many hosts were written to, and names a failure of the step without stopping the pass', async () => {
    const counted = build({
      sweepFeedbackAsks: async () => ({ ...noFeedbackAsks, noticed: 2, sent: 2 }),
    })
    await counted.sweeper.runOnce()
    expect(
      counted.lines.find((e) => e.message === 'retention sweep asked hosts for feedback')?.context,
    ).toEqual({ noticed: 2, sent: 2, unsent: 0, skippedBudget: 0 })

    const held = build({
      sweepFeedbackAsks: async () => ({ ...noFeedbackAsks, skippedBudget: 3 }),
    })
    await held.sweeper.runOnce()
    expect(
      held.lines.find((e) => e.message === 'retention sweep asked hosts for feedback'),
    ).toBeDefined()

    const failing = build({
      sweepFeedbackAsks: async () => ({ ...noFeedbackAsks, failed: [asUserId('user-9')] }),
    })
    await failing.sweeper.runOnce()
    expect(
      failing.lines.find((e) => e.message === 'feedback asks could not examine every account')
        ?.context,
    ).toEqual({ failed: 1 })

    for (const thrown of [new Error('x'), 'plain']) {
      let pruned = false
      const { sweeper, lines } = build({
        sweepFeedbackAsks: async () => {
          throw thrown
        },
        pruneAuditLog: async () => {
          pruned = true
          return nothingPruned
        },
      })
      await sweeper.runOnce()
      expect(pruned).toBe(true)
      expect(lines.find((e) => e.message === 'feedback asks failed')?.context).toEqual({
        error: thrown instanceof Error ? 'Error' : 'unknown',
      })
    }
  })

  it('stays silent when nobody was asked', async () => {
    const { sweeper, lines } = build()
    await sweeper.runOnce()
    expect(
      lines.find((e) => e.message === 'retention sweep asked hosts for feedback'),
    ).toBeUndefined()
  })
})
