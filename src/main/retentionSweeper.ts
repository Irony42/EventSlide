import type { Clock } from '../application/ports/clock'
import type { Logger } from '../application/ports/logger'
import type {
  PurgeExpiredEvents,
  PurgeExpiredEventsReport,
} from '../application/usecases/events/purgeExpiredEvents'
import type { PruneAuditLog } from '../application/usecases/audit/pruneAuditLog'
import type { FinalizeOffboardedClients } from '../application/usecases/clients/finalizeOffboardedClients'
import type { PurgeExpiredRsvps } from '../application/usecases/guestRsvps/purgeExpiredRsvps'
import type { SweepRsvpDigests } from '../application/usecases/notices/sweepRsvpDigests'
import type { PruneHostAnnouncements } from '../application/usecases/notices/pruneHostAnnouncements'
import type { SweepHostAnnouncements } from '../application/usecases/notices/sweepHostAnnouncements'
import type { SweepFeedbackAsks } from '../application/usecases/feedback/sweepFeedbackAsks'
import type { SweepEventNotices } from '../application/usecases/notices/sweepEventNotices'
import type { SweepGuestMails } from '../application/usecases/guestMail/sweepGuestMails'
import type { SweepRsvpNotices } from '../application/usecases/notices/sweepRsvpNotices'
import type { PruneMailBudget } from '../application/usecases/notices/pruneMailBudget'
import type { SweepSignups } from '../application/usecases/signups/sweepSignups'
import type { SweepPurgeNotices } from '../application/usecases/events/sweepPurgeNotices'
import { leftWithArchive } from '../domain/clients/archiveState'
import { createGuardedJob, type JobOutcome } from './guardedJob'
import { createRepeater } from './repeater'

/**
 * The trigger the retention setting never had.
 *
 * `purgeExpiredEvents` has been complete and tested since the use case was written, and
 * nothing called it: a host who set "delete after 30 days" was told their guests' photos
 * would go away, and they did not. This is the timer, and `scripts/purge.ts` is the same
 * sweep on demand.
 *
 * It lives in `src/main` because the composition root is the only layer allowed to own a
 * timer — but it is a separate module, not four lines inside `container.ts`, because
 * everything below is a decision that can be wrong in a way an operator only discovers
 * after an album is gone. A `setInterval` in the composition root would be untestable by
 * construction; this takes a clock and a sweep function and is driven entirely from a
 * test.
 *
 * What it deliberately does **not** do is decide anything about retention. Which events
 * are due, what order they are deleted in, and what a failure means are the use case's
 * and the entity's business. This schedules, guards and reports.
 *
 * **The audit log's retention (roadmap §10.8) rides this same tick.** Pruning it is a
 * second step after the events, with its own failure handling: an audit prune that fails
 * is logged and never changes the outcome of the purge it follows, and an event purge that
 * throws never stops the audit prune, because neither depends on the other. Which rows are
 * old enough is `pruneAuditLog`'s business; this only calls it. The consequence an
 * operator has to know: with `RETENTION_SWEEP_INTERVAL_MINUTES=off` this timer never runs;
 * `npm run purge` then runs the same follow-up steps (`makeRetentionFollowUp`) itself.
 */

export interface RetentionSweeperDeps {
  /** The use case. Injected as a function so a test needs no repository at all. */
  readonly purge: PurgeExpiredEvents
  /** The audit log's own retention (roadmap §10.8). Required, so the wiring cannot forget it. */
  readonly pruneAuditLog: PruneAuditLog
  /**
   * The end of an offboarding (G2-14 part 3): the accounts and the client row of every client whose
   * albums this very sweep has just purged. Required, so the wiring cannot forget it, and run
   * **after** the purge, because a client is finalised only once it has no event left.
   */
  readonly finalizeOffboardedClients: FinalizeOffboardedClients
  /** The warning to the owners of albums about to be deleted (spec 22). Required, like the others. */
  readonly sweepPurgeNotices: SweepPurgeNotices
  /** The guests' replies whose time has come (spec 30). Required, like the others. */
  readonly purgeExpiredRsvps: PurgeExpiredRsvps
  /** The signup requests whose time has come (spec 31). Required, like the others. */
  readonly sweepSignups: SweepSignups
  /** The daily mail counts older than a week (spec 32). Required, like the others. */
  readonly pruneMailBudget: PruneMailBudget
  /** The guests' mails noted "to send" in a request, replayed while valid (spec 45, G3). Required, like the others. */
  readonly sweepGuestMails: SweepGuestMails
  /** The warning before the guests' replies are erased (spec 32, R1). Required, like the others. */
  readonly sweepRsvpNotices: SweepRsvpNotices
  /** The daily summary of the replies (spec 32, R2). Required, like the others. */
  readonly sweepRsvpDigests: SweepRsvpDigests
  /** The notices of the life of an event (spec 32, A3, A5). Required, like the others. */
  readonly sweepEventNotices: SweepEventNotices
  /** The one mail that asks a host for their opinion (spec 43). Required, like the others. */
  readonly sweepFeedbackAsks: SweepFeedbackAsks
  /** The announcements to the hosts, by batches (spec 32, A8). Required, like the others. */
  readonly sweepHostAnnouncements: SweepHostAnnouncements
  /** The retention of the announcements: deliveries 30 days after the end, texts 365 days (spec 32, A8). */
  readonly pruneHostAnnouncements: PruneHostAnnouncements
  readonly logger: Logger
  /** For the duration in the log line. Injected so that duration is assertable. */
  readonly clock: Clock
  readonly intervalMs: number
}

export type SweepOutcome = JobOutcome<PurgeExpiredEventsReport>

export interface RetentionSweeper {
  /** Idempotent. The first sweep happens one interval from now, never at startup. */
  start(): void
  /** Idempotent. Stops the timer; does not wait for a sweep already in flight. */
  stop(): void
  /** One sweep, now. Never rejects. */
  runOnce(): Promise<SweepOutcome>
}

export interface RetentionFollowUpDeps {
  readonly purgeExpiredRsvps: PurgeExpiredRsvps
  readonly sweepSignups: SweepSignups
  readonly pruneMailBudget: PruneMailBudget
  readonly sweepGuestMails: SweepGuestMails
  readonly sweepRsvpNotices: SweepRsvpNotices
  readonly sweepRsvpDigests: SweepRsvpDigests
  readonly sweepEventNotices: SweepEventNotices
  readonly sweepFeedbackAsks: SweepFeedbackAsks
  readonly sweepHostAnnouncements: SweepHostAnnouncements
  readonly pruneHostAnnouncements: PruneHostAnnouncements
  readonly finalizeOffboardedClients: FinalizeOffboardedClients
  readonly sweepPurgeNotices: SweepPurgeNotices
  readonly pruneAuditLog: PruneAuditLog
  readonly logger: Logger
}

/**
 * **The steps that follow a purge, in one place for the timer and for `npm run purge`.**
 *
 * The owners of albums about to be deleted are warned (spec 22), the offboarded clients are
 * finalised, then the audit log is pruned. The timer
 * (`createRetentionSweeper`) and the command (`scripts/purge.ts`) both call exactly this, so the
 * CLI documented for `RETENTION_SWEEP_INTERVAL_MINUTES=off` cannot do less than the timer. Never
 * rejects: each step catches its own failure.
 */
export const makeRetentionFollowUp = ({
  purgeExpiredRsvps,
  sweepSignups,
  pruneMailBudget,
  sweepGuestMails,
  sweepRsvpNotices,
  sweepRsvpDigests,
  sweepEventNotices,
  sweepFeedbackAsks,
  sweepHostAnnouncements,
  pruneHostAnnouncements,
  finalizeOffboardedClients,
  sweepPurgeNotices,
  pruneAuditLog,
  logger,
}: RetentionFollowUpDeps): (() => Promise<void>) => {
  /**
   * The warning before the guests' replies are erased (spec 32, R1): 7 days and 1 day before, to the owners.
   * Run **first, before `purgeRsvps`**: after the erasure the replies are gone and there is nothing to warn
   * about. Never throws, for the reason `pruneAudit` gives; a refused message is not an error (the page shows the date).
   */
  const warnAboutReplies = async (): Promise<void> => {
    try {
      const report = await sweepRsvpNotices()
      if (report.noticed.length > 0) {
        logger.info('retention sweep sent replies notices', {
          events: report.noticed.length,
          levels: report.noticed
            .map(({ eventId, kind, level }) => `${eventId}:${level ?? kind}`)
            .join(' '),
          sent: report.sent,
          unsent: report.unsent,
          skippedBudget: report.skippedBudget,
          stale: report.stale,
        })
      }
      if (report.failed.length > 0) {
        logger.error('replies notices could not examine every event', {
          failed: report.failed.length,
          failedIds: report.failed.join(' '),
        })
      }
    } catch (error) {
      logger.error('replies notices failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /**
   * The guests' mails that wait in the queue (spec 45, G3): replayed while they are valid. Run **before** `purgeRsvps`: a mail is about
   * a reply, and the reply's erasure takes its queue with it. Never throws; the logs say counts, never an address.
   */
  const sendQueuedGuestMails = async (): Promise<void> => {
    try {
      const report = await sweepGuestMails()
      if (report.noticed > 0 || report.skippedBudget > 0 || report.stale > 0) {
        logger.info("retention sweep replayed the guests' mails", {
          noticed: report.noticed,
          sent: report.sent,
          unsent: report.unsent,
          skippedBudget: report.skippedBudget,
          stale: report.stale,
        })
      }
      if (report.failed > 0) {
        logger.error('guest mails could not all be examined', { failed: report.failed })
      }
    } catch (error) {
      logger.error('guest mails failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
  }

  /**
   * The guests' replies whose time has come (spec 30): names and diets, erased 30 days after the
   * event closed or 60 after the evening's start (or the last save of its date, if later). Run
   * **first**, before anything else of the follow-up can fail, and it ignores the purge hold. Never throws, for the reason `pruneAudit` gives.
   */
  const purgeRsvps = async (): Promise<void> => {
    try {
      const { deleted } = await purgeExpiredRsvps()
      if (deleted > 0) logger.info('retention sweep erased expired guest replies', { deleted })
    } catch (error) {
      logger.error('expired guest replies could not be erased', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /**
   * The signup requests whose time has come (spec 31, section 4.3): unconfirmed ones after 48 hours, pending
   * ones after 30 days (with their `signup.expired` line), refused ones after 30 days, and approved ones 30
   * days after the account opened. They hold an address, so they are erased on time and the box keeps
   * no stranger's address past 60 days. Never throws, for the reason `pruneAudit` gives.
   */
  const sweepSignupRequests = async (): Promise<void> => {
    try {
      const { expired, released, erased } = await sweepSignups()
      if (erased > 0 || released > 0) {
        logger.info('retention sweep erased signup requests', { erased, expired, released })
      }
    } catch (error) {
      logger.error('signup requests could not be swept', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /**
   * The mail budget's housekeeping (spec 32): the daily counts older than a week are erased. The rows hold a
   * day and a number and nothing else, so this is tidiness and not erasure of personal data; it still runs on
   * every sweep and, for a box whose timer is off, from `npm run purge`. Never throws, for the reason
   * `pruneAudit` gives.
   */
  const pruneMailCounts = async (): Promise<void> => {
    try {
      const { erased } = await pruneMailBudget()
      if (erased > 0) logger.info('retention sweep erased old mail counts', { days: erased })
    } catch (error) {
      logger.error('mail counts could not be pruned', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /**
   * The warning before a purge: the owners of albums whose deletion is 14, 3 or 1 day away are
   * written to, once per threshold. Never throws, for the reason `pruneAudit` gives, and it never
   * changes what the purge it follows did: it runs after it, and an album the purge has just
   * deleted is no longer listed. A message the relay refused is not an error, the page still shows
   * the date; the use case has logged it.
   */
  const warnOwners = async (): Promise<void> => {
    try {
      const report = await sweepPurgeNotices()
      if (report.noticed.length > 0) {
        logger.info('retention sweep warned the owners of albums about to be deleted', {
          albums: report.noticed.length,
          levels: report.noticed.map(({ eventId, level }) => `${eventId}:${level}`).join(' '),
          sent: report.sent,
          unsent: report.unsent,
        })
      }
      if (report.failed.length > 0) {
        logger.error('purge notices could not examine every album', {
          failed: report.failed.length,
          failedIds: report.failed.join(' '),
        })
      }
    } catch (error) {
      logger.error('purge notices failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /**
   * The notices of the life of an event (spec 32, A3 after the party, A5 the wall closes): after the purge and its warnings.
   * Never throws, for the reason `pruneAudit` gives; a message the relay refused is not an error.
   */
  const sendEventNotices = async (): Promise<void> => {
    try {
      const report = await sweepEventNotices()
      if (report.noticed.length > 0 || report.skippedBudget > 0) {
        logger.info('retention sweep wrote event notices', {
          events: report.noticed.length,
          kinds: report.noticed.map(({ eventId, kind }) => `${eventId}:${kind}`).join(' '),
          sent: report.sent,
          unsent: report.unsent,
          skippedBudget: report.skippedBudget,
        })
      }
      if (report.failed.length > 0) {
        logger.error('event notices could not examine every event', {
          failed: report.failed.length,
          failedIds: report.failed.join(' '),
        })
      }
    } catch (error) {
      logger.error('event notices failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
  }

  /**
   * The one mail that asks a host for their opinion (spec 43): after the event notices, in the same spirit. Never throws;
   * the logs say counts, never an address.
   */
  const askForFeedback = async (): Promise<void> => {
    try {
      const report = await sweepFeedbackAsks()
      if (report.noticed > 0 || report.skippedBudget > 0) {
        logger.info('retention sweep asked hosts for feedback', {
          noticed: report.noticed,
          sent: report.sent,
          unsent: report.unsent,
          skippedBudget: report.skippedBudget,
        })
      }
      if (report.failed.length > 0) {
        logger.error('feedback asks could not examine every account', {
          failed: report.failed.length,
        })
      }
    } catch (error) {
      logger.error('feedback asks failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
  }

  /**
   * The announcements to the hosts (spec 32, A8): the next batch, within the day's budget, then the retention of the old ones (the
   * record of who was reached 30 days after the end, the text after 365). Never throws, for the reason `pruneAudit` gives;
   * the logs say counts, never an address.
   */
  const sendAnnouncements = async (): Promise<void> => {
    try {
      const report = await sweepHostAnnouncements()
      if (report.sent > 0 || report.unsent > 0 || report.finished > 0) {
        logger.info('retention sweep sent host announcements', {
          sent: report.sent,
          unsent: report.unsent,
          finished: report.finished,
          heldByBudget: report.heldByBudget,
        })
      }
      if (report.failed.length > 0) {
        logger.error('host announcements could not all be examined', {
          failed: report.failed.length,
          failedIds: report.failed.join(' '),
        })
      }
    } catch (error) {
      logger.error('host announcements failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
    try {
      const erased = await pruneHostAnnouncements()
      if (erased.deliveries > 0 || erased.announcements > 0) {
        logger.info('retention sweep erased old host announcements', { ...erased })
      }
    } catch (error) {
      logger.error('host announcements could not be pruned', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
  }

  /**
   * The daily summary of the replies (spec 32, R2): after the purge and its warnings, to the owners who ticked it. Never throws,
   * for the reason `pruneAudit` gives; a message the relay refused is not an error.
   */
  const sendDigests = async (): Promise<void> => {
    try {
      const report = await sweepRsvpDigests()
      if (report.claimed > 0 || report.skippedBudget > 0) {
        logger.info('retention sweep wrote the daily summaries of the replies', {
          claimed: report.claimed,
          sent: report.sent,
          unsent: report.unsent,
          skippedBudget: report.skippedBudget,
        })
      }
      if (report.failed.length > 0) {
        logger.error('replies digests could not examine every candidate', {
          failed: report.failed.length,
          failedIds: report.failed.join(' '),
        })
      }
    } catch (error) {
      logger.error('replies digests failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
  }

  /**
   * The offboarded clients' half of a sweep. Never throws, for the reason `pruneAudit` gives, and
   * run before it: a finalisation writes audit lines, and those should be in the log the prune reads.
   * A client that could not be finished is an error, not a warning: its accounts and its client row
   * are still there, and the ids are what an operator needs. The next sweep tries again.
   */
  const finalizeClients = async (): Promise<void> => {
    try {
      const report = await finalizeOffboardedClients()
      if (report.finalized.length > 0) {
        logger.info('retention sweep finalised offboarded clients', {
          finalized: report.finalized.length,
          finalizedIds: report.finalized.join(' '),
          accountsDeleted: report.accountsDeleted,
        })
      }
      if (report.failed.length > 0) {
        logger.error('retention sweep could not finalise every offboarded client', {
          failed: report.failed.length,
          failedIds: report.failed.join(' '),
          // The reason is the point: an id alone does not say what is stuck.
          reasons: report.reasons
            .map(({ clientId, reason }) => `${clientId}: ${reason}`)
            .join('; '),
        })
      }
    } catch (error) {
      logger.error('offboarded clients could not be finalised', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /**
   * The audit log's half of a sweep. Never throws: it runs after the purge inside the
   * guard, in a `finally`, where a throw would replace the purge's own outcome, and from a
   * timer callback an unhandled rejection is an anonymous error line in `shutdown.ts`.
   */
  const pruneAudit = async (): Promise<void> => {
    try {
      const { pruned, cutoff } = await pruneAuditLog()
      // Silent when nothing was old enough: at an hourly interval that is nearly every
      // tick, and "nothing to do" is not news. The purge's own debug line is the heartbeat.
      if (pruned > 0) {
        logger.info('audit log pruned', { pruned, olderThan: cutoff.toISOString() })
      }
    } catch (error) {
      logger.error('audit log prune failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return async () => {
    await warnAboutReplies()
    await sendQueuedGuestMails()
    await purgeRsvps()
    await sweepSignupRequests()
    await pruneMailCounts()
    await warnOwners()
    await sendDigests()
    await sendEventNotices()
    await askForFeedback()
    await sendAnnouncements()
    // The offboarded clients first, whose audit lines the prune should then see.
    await finalizeClients()
    await pruneAudit()
  }
}

export const createRetentionSweeper = ({
  purge,
  pruneAuditLog,
  finalizeOffboardedClients,
  sweepPurgeNotices,
  purgeExpiredRsvps,
  sweepSignups,
  pruneMailBudget,
  sweepGuestMails,
  sweepRsvpNotices,
  sweepRsvpDigests,
  sweepEventNotices,
  sweepFeedbackAsks,
  sweepHostAnnouncements,
  pruneHostAnnouncements,
  logger,
  clock,
  intervalMs,
}: RetentionSweeperDeps): RetentionSweeper => {
  const followUp = makeRetentionFollowUp({
    finalizeOffboardedClients,
    sweepPurgeNotices,
    pruneAuditLog,
    purgeExpiredRsvps,
    sweepSignups,
    pruneMailBudget,
    sweepGuestMails,
    sweepRsvpNotices,
    sweepRsvpDigests,
    sweepEventNotices,
    sweepFeedbackAsks,
    sweepHostAnnouncements,
    pruneHostAnnouncements,
    logger,
  })

  /**
   * A sweep is a series of recursive directory removals. Two of them over the same event
   * is how you get half a media root and a report that contradicts itself — one run
   * deleting the tree out from under the other, both then failing to delete the row, and
   * an operator reading two `failed` lists for an event that is in fact half gone. A slow
   * sweep is the normal case, not the exceptional one: forty albums on a spinning disk on a
   * machine that is also serving a live event can easily outlast an hour.
   *
   * The guard is raised before the first thing that can throw or await and lowered only
   * once the audit prune that follows the purge has finished (`afterwards`): a guard set
   * from the purge's own return value is down for the whole of that prune whenever the
   * purge throws, and a second tick must not start a sweep while this one is still pruning.
   */
  const job = createGuardedJob({
    logger,
    clock,
    run: purge,
    afterwards: followUp,
    // Worth a warning rather than silence: it means the sweep no longer fits in its
    // interval, which an operator can fix by lengthening it.
    onSkipped: () => logger.warn('retention sweep skipped, the previous one is still running'),
    // The use case swallows a per-event failure by design, so reaching the catch means the
    // listing itself failed — the database is closed, locked or gone — and losing the
    // whole server because a purge could not read it would be a far worse outcome than one
    // skipped sweep.
    failedMessage: 'retention sweep failed',
    describe: (report, durationMs) => {
      // Three independent lines, because the mixed case is real: a run that purged
      // thirty-nine albums and could not purge the fortieth has to report both.
      if (report.purged.length > 0) {
        logger.info('retention sweep purged expired events', {
          purged: report.purged.length,
          // The ids, not just the count: this is the only record that these albums
          // existed, and after this line there is nothing left to look them up in.
          purgedIds: report.purged.join(' '),
          archives: report.purged
            .map((id) => `${id} archive=${report.archives[id] ?? 'none'}`)
            .join('; '),
          durationMs,
        })
        // What the box held for each album when it left (spec 22). An album that went with no
        // archive sent in full is a warning with its id, the same care as a failure: it is the only
        // trace that "the album left and nobody had taken it".
        const unarchived = report.purged.filter(
          (id) => !leftWithArchive(report.archives[id] ?? 'none'),
        )
        if (unarchived.length > 0) {
          logger.warn('retention sweep purged albums that had no archive sent to their host', {
            purged: unarchived.length,
            archives: unarchived
              .map((id) => `${id} archive=${report.archives[id] ?? 'none'}`)
              .join('; '),
          })
        }
      }
      if (report.failed.length > 0) {
        // An error, not a warning. Photos a host promised to delete are still on disk,
        // and these ids are the only signal an operator gets that a disk is wedged. The rows
        // are already deleted (row first, bytes second), so the next sweep does not list them
        // again: their files are collected by the media reconciliation, or by `npm run purge`.
        logger.error('retention sweep could not purge every expired event', {
          failed: report.failed.length,
          failedIds: report.failed.join(' '),
          durationMs,
        })
      }
      if (report.purged.length === 0 && report.failed.length === 0) {
        // Debug: at an hourly interval this is most lines in the file, and "nothing was
        // due" is not news. The scheduling line at startup is the proof of life.
        logger.debug('retention sweep found nothing to purge', { durationMs })
      }
    },
  })

  const repeater = createRepeater({ everyMs: intervalMs, tick: () => void job.runOnce() })

  return {
    runOnce: job.runOnce,

    start: () => {
      if (repeater.active) return

      repeater.start()

      // Proof of life at boot, and the value an operator has to change if the skip
      // warning above ever appears.
      logger.info('retention sweep scheduled', { intervalMs })
    },

    stop: () => {
      repeater.stop()

      /**
       * A sweep already running is abandoned, not awaited.
       *
       * It is safe to abandon because nothing is lost that was not already promised to be
       * deleted, and what is left is collected rather than retried: the sweep deletes, one
       * event at a time, the row first and the bytes second (`purgeExpiredEvents`), so an
       * interrupted event is one whose row is already gone — `listDueForPurge` will not return
       * it again. Its leftover files are collected by the media reconciliation
       * (`sweepOrphanedMedia`) once they are old enough: by the timer built beside this one,
       * or, on a box where that timer is off (`RETENTION_SWEEP_INTERVAL_MINUTES=off`, or a
       * `MEDIA_ROOT` too shared to sweep), by `npm run purge`, which reconciles on every run.
       *
       * Waiting, by contrast, would hold the process open past `docker stop`'s ten
       * second default while forty recursive deletions finish, and the container would
       * then be SIGKILLed mid-sweep anyway — the same interruption, minus the graceful
       * shutdown, minus the WAL checkpoint that makes the database file copyable. So the
       * choice is not "finish or abandon", it is "abandon now, in a controlled place, or
       * abandon later at an arbitrary one".
       */
      if (job.running) {
        logger.warn('shutting down during a retention sweep, the rest is left to the next run')
      }
    },
  }
}
