import { createServer } from 'node:http'
import { loadConfig, ConfigError } from '../infrastructure/config/env'
import { createContainer } from './container'
import { configureServer, SERVER_OPTIONS } from './serverTimeouts'
import { installShutdown } from './shutdown'

/**
 * The bootstrap. The only file that listens on a port.
 *
 * Order matters and is deliberate:
 *  1. Parse configuration. A misconfigured deployment must fail here, loudly, before
 *     anything is open — 1.0 read the environment inline at module load, so a missing
 *     secret surfaced at the first request instead of at startup.
 *  2. Open the database and migrate. A schema change is applied before the port opens,
 *     so no request can arrive against a half-migrated database.
 *  3. Bootstrap the first owner if the database is empty. This is what replaces 1.0's
 *     hardcoded admin/password account, which `initDatabase()` recreated on every boot.
 *  4. Build the HTTP app, then listen.
 *  5. Install the shutdown handlers.
 *  6. Start the background jobs, each behind its own switch: retention (the only thing that
 *     acts on an event's `retentionDays` on its own), the media reconciliation, scheduling
 *     (the only thing that acts on a scheduled opening or closing), the clip and album-book
 *     workers, and the upload-reservation reaper.
 */

const bootstrap = async (): Promise<void> => {
  let config
  try {
    config = loadConfig()
  } catch (error) {
    if (error instanceof ConfigError) {
      // Every problem at once. Discovering misconfiguration one variable per restart is
      // miserable when you are setting up in a venue an hour before the guests arrive.
      console.error(error.message)
      process.exit(78) // EX_CONFIG
    }
    throw error
  }

  const container = await createContainer(config)
  const { logger } = container

  const server = createServer(SERVER_OPTIONS, container.app)

  // Derived from the upload body deadline, see serverTimeouts.ts: `requestTimeout` bounds
  // only how long a request takes to arrive, never a response, so the SSE streams and the
  // ZIP export are unaffected.
  configureServer(server, config.uploads.bodyTimeoutMs)

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(config.port, () => {
      server.removeListener('error', reject)
      resolve()
    })
  })

  logger.info('EventSlide is listening', {
    port: config.port,
    publicUrl: config.publicUrl,
    env: config.env,
    // Said once, where the operator reads the boot: off, every /api/site path is a 404
    // by design, and this line is how that 404 is told apart from a misconfiguration.
    siteAdmin: config.siteAdmin ? 'on' : 'off',
  })
  // Which arrangement is in force, said once, where somebody can read it. Production
  // cannot reach this branch — the boot refuses without both secrets — so this is a
  // development or test boot being told what its generated secrets cost and which
  // variables end that. The two are named rather than lumped together: setting one and
  // not the other is a real state, and it loses one of the two things and not both.
  if (config.secrets.generated.length > 0) {
    const losing = config.secrets.generated.includes('SESSION_SECRET')
      ? config.secrets.generated.includes('GUEST_TOKEN_SECRET')
        ? 'every host session and every guest token'
        : 'every host session'
      : 'every guest token'
    logger.warn(
      `signing with a secret generated for this boot: ${losing} is invalidated on restart. Set ${config.secrets.generated.join(' and ')} to keep them.`,
      { env: config.env, generated: config.secrets.generated },
    )
  }
  // Configuration problems real enough to name but not real enough to refuse — see
  // `computeWarnings` in config/load.ts. Said once, here, beside the other boot-time notices,
  // rather than discovered later as a host who cannot sign in or a guest whose QR code
  // points nowhere.
  for (const warning of config.warnings) {
    logger.warn(warning)
  }
  if (!config.isProduction) {
    // The one place a banner on stdout is the right thing to do: a developer needs the
    // URL, and a guest's phone needs it to be the LAN address rather than localhost.
    console.log(`\n  EventSlide  ->  ${config.publicUrl}\n`)
  }

  installShutdown(server, container)

  // Last, and deliberately after the shutdown handlers: the timer is unref'd and is
  // stopped by `dispose()`, so by starting it here a signal arriving in the same tick
  // already has somewhere to land. The first sweep is one interval away, never now —
  // a restart mid-event must not begin deleting albums while the party is uploading.
  container.retention?.start()
  // The collector for objects nothing names — a refused clip upload, a staging attempt
  // that lost a race, a job the box abandoned. On a schedule and not only at boot,
  // because an evening is longer than a boot and those leaks happen during the party.
  // One interval away for the same reason as the others, and it is doubly right here: a
  // sweep at boot would walk every shard directory on the disk at the moment a
  // projector is waiting for the server to come back.
  container.mediaReconciliation?.start()
  // Same reasoning, and the first sweep is likewise one interval away: a restart at
  // 18:02 must not decide the state of the evening before the shutdown handlers exist.
  container.schedule?.start()
  // The exception to "one interval away", for the reason below it: a rehearsal's photograph is never
  // kept, and a restart or a restore must not leave one standing (spec 38).
  container.testSessions.start()
  // Half a minute later: the photographs that have no point of interest yet (spec 53, P2), one at a time.
  container.autoFocals.start()
  // The exception to "one interval away", and deliberately so: this one's first pass is
  // **immediate**, because it is also crash recovery. A clip left mid-transcode by a
  // restart is invisible to everything until this puts it back, and a guest who is
  // standing in the room has already waited once.
  container.clipWorker.start()
  // Only with a bot (spec 27): the long poll that brings a group's messages in, and the worker that stores them.
  // The worker first, so a crash's `running` jobs are back on the queue before the first message arrives.
  container.telegram?.start()
  container.albumBookWorker?.start()
  // Same first pass, same reason: an archive left `running` by a crash goes back to the queue.
  container.albumExportWorker?.start()
  // Only with VAPID keys: the host's browsers are told when replies come in. One signal, no polling.
  container.pushNotifier?.start()
  // Its first pass is immediate too, and for the same reason: whatever killed the last
  // process may have left a reservation charging an event for bytes that never arrived.
  container.reservationReaper.start()
  // One interval away, like the sweeps: the statistics the last close wrote are fresh.
  container.dbOptimizer.start()
  // The first sample is taken now, then one a minute: the curves of the operator's server monitor.
  container.serverSampler.start()
}

void bootstrap().catch((error: unknown) => {
  // Before the logger exists there is nowhere else to put this.
  console.error('EventSlide failed to start:', error)
  process.exit(1)
})
