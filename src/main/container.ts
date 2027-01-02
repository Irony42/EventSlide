import { dirname, join, resolve } from 'node:path'
import { access, constants, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import type { Express } from 'express'
import { resolveSourceUrl, type AppConfig } from '../infrastructure/config/env'
import {
  closeDatabase,
  openDatabase,
  optimizeDatabase,
  type Db,
} from '../infrastructure/db/connection'
import { migrate } from '../infrastructure/db/migrator'
import { migrations } from '../infrastructure/db/migrations'
import { SqliteSessionStore } from '../infrastructure/db/sqliteSessionStore'
import { SqliteEventStatsRepository } from '../infrastructure/db/sqliteEventStatsRepository'
import { SqliteEventRepository } from '../infrastructure/db/sqliteEventRepository'
import { SqlitePhotoRepository } from '../infrastructure/db/sqlitePhotoRepository'
import { SqliteGuestRepository } from '../infrastructure/db/sqliteGuestRepository'
import { SqliteReactionRepository } from '../infrastructure/db/sqliteReactionRepository'
import { SqliteUserRepository } from '../infrastructure/db/sqliteUserRepository'
import { SqliteMembershipRepository } from '../infrastructure/db/sqliteMembershipRepository'
import { SqliteClipJobRepository } from '../infrastructure/db/sqliteClipJobRepository'
import { SqliteGuestbookRepository } from '../infrastructure/db/sqliteGuestbookRepository'
import { SqliteGuestbookVoiceRepository } from '../infrastructure/db/sqliteGuestbookVoiceRepository'
import { SqliteAnnouncementRepository } from '../infrastructure/db/sqliteAnnouncementRepository'
import { SqliteWallRemoteRepository } from '../infrastructure/db/sqliteWallRemoteRepository'
import { SqliteGuestInviteRepository } from '../infrastructure/db/sqliteGuestInviteRepository'
import { SqlitePushSubscriptionRepository } from '../infrastructure/db/sqlitePushSubscriptionRepository'
import { SqliteGuestHouseholdRepository } from '../infrastructure/db/sqliteGuestHouseholdRepository'
import { SqliteGuestRsvpRepository } from '../infrastructure/db/sqliteGuestRsvpRepository'
import { SqliteChallengeRepository } from '../infrastructure/db/sqliteChallengeRepository'
import { SqliteMissionRepository } from '../infrastructure/db/sqliteMissionRepository'
import { SqliteShareLinkRepository } from '../infrastructure/db/sqliteShareLinkRepository'
import { SqliteClientRepository } from '../infrastructure/db/sqliteClientRepository'
import { SqliteAccountHoldings } from '../infrastructure/db/sqliteAccountHoldings'
import { SqliteActivationFunnel } from '../infrastructure/db/sqliteActivationFunnel'
import { SqliteSiteClientStats } from '../infrastructure/db/sqliteSiteClientStats'
import { staticBoxFacts } from '../infrastructure/diagnostic/staticBoxFacts'
import { microphoneOpenOn } from '../interface/http/middleware/securityHeaders'
import { SqliteSiteStatsReader } from '../infrastructure/db/sqliteSiteStatsReader'
import { SqliteSiteOverview } from '../infrastructure/db/sqliteSiteOverview'
import { SqliteAccountTokenRepository } from '../infrastructure/db/sqliteAccountTokenRepository'
import { SqliteSecondFactorRepository } from '../infrastructure/db/sqliteSecondFactorRepository'
import { sha256StreamHasher } from '../infrastructure/crypto/sha256StreamHasher'
import { SqlitePurgeNoticeLedger } from '../infrastructure/db/sqlitePurgeNoticeLedger'
import { SqliteEventMailNoticeLedger } from '../infrastructure/db/sqliteEventMailNoticeLedger'
import { SqliteHostFeedbackRepository } from '../infrastructure/db/sqliteHostFeedbackRepository'
import { SqliteHostAnnouncementRepository } from '../infrastructure/db/sqliteHostAnnouncementRepository'
import { SqliteGuestContactRepository } from '../infrastructure/db/sqliteGuestContactRepository'
import { SqliteGuestMailLedger } from '../infrastructure/db/sqliteGuestMailLedger'
import { SqliteGuestMailThrottle } from '../infrastructure/db/sqliteGuestMailThrottle'
import { SqliteMailBudget } from '../infrastructure/db/sqliteMailBudget'
import { SqliteMailPreferenceRepository } from '../infrastructure/db/sqliteMailPreferenceRepository'
import { SqliteTourLedger } from '../infrastructure/db/sqliteTourLedger'
import { SqliteEventMenuRepository } from '../infrastructure/db/sqliteEventMenuRepository'
import { SqlitePreparationRepository } from '../infrastructure/db/sqlitePreparationRepository'
import { createAesGcmMfaVault } from '../infrastructure/crypto/aesGcmMfaVault'
import { nodeTotpEngine } from '../infrastructure/crypto/nodeTotpEngine'
import { SqliteInvitationAcceptance } from '../infrastructure/db/sqliteInvitationAcceptance'
import { SqliteSignupRepository } from '../infrastructure/db/sqliteSignupRepository'
import { SqliteAuditLog } from '../infrastructure/db/sqliteAuditLog'
import { createFsMediaStore } from '../infrastructure/media/fsMediaStore'
import { createFifoPhotoProcessingGate } from '../infrastructure/media/fifoPhotoProcessingGate'
import { createSharpInterestPointFinder } from '../infrastructure/media/sharpInterestPointFinder'
import { createSharpImageProcessor } from '../infrastructure/media/sharpImageProcessor'
import { probeFfmpegCapability } from '../infrastructure/media/ffmpegBinaries'
import {
  createFfmpegReelRenderer,
  type FfmpegReelRenderer,
} from '../infrastructure/media/ffmpegReelRenderer'
import { nullReelRenderer } from '../infrastructure/media/nullReelRenderer'
import { SqliteReelRepository } from '../infrastructure/db/sqliteReelRepository'
import {
  createFfmpegVideoTranscoder,
  type FfmpegVideoTranscoder,
} from '../infrastructure/media/ffmpegVideoTranscoder'
import { minimalChildEnv } from '../infrastructure/media/runProcess'
import {
  createFfmpegAudioTranscoder,
  type FfmpegAudioTranscoder,
} from '../infrastructure/media/ffmpegAudioTranscoder'
import { nullAudioTranscoder } from '../infrastructure/media/nullAudioTranscoder'
import { nullVideoTranscoder } from '../infrastructure/media/nullVideoTranscoder'
import { detectAudioContainer, detectVideoContainer } from '../infrastructure/media/magicBytes'
import { archiverWriter } from '../infrastructure/media/archiverWriter'
import { createBcryptPasswordHasher } from '../infrastructure/crypto/bcryptPasswordHasher'
import { createHmacChannelSenderKeyer } from '../infrastructure/crypto/hmacChannelSenderKeyer'
import { createHmacGuestTokenService } from '../infrastructure/crypto/hmacGuestTokenService'
import { SqliteChannelBindingRepository } from '../infrastructure/db/sqliteChannelBindingRepository'
import { SqliteChannelCursorStore } from '../infrastructure/db/sqliteChannelCursorStore'
import { SqliteChannelMediaJobRepository } from '../infrastructure/db/sqliteChannelMediaJobRepository'
import { TelegramBotApi } from '../infrastructure/channels/telegram/telegramBotApi'
import type { MessagingChannel } from '../application/ports/messagingChannel'
import type { ChannelKind } from '../domain/channels/channelKind'
import { createChannelPoller } from './channelPoller'
import { createTelegramBringUp, type TelegramBringUp } from './telegramBringUp'
import { createChannelWorker } from './channelWorker'
import { welcomeLinks, welcomeMissing } from './welcomePolicy'
import { channelWorkerUseCases } from './usecases.channels'
import { sha256SecretTokens } from '../infrastructure/crypto/sha256SecretTokens'
import { createHmacGallerySigner } from '../infrastructure/crypto/hmacGallerySigner'
import { createTrustedDeviceSigner } from '../infrastructure/crypto/hmacStatementSigner'
import { randomIdGenerator } from '../infrastructure/crypto/randomIdGenerator'
import { createSequentialIdGenerator } from '../infrastructure/crypto/sequentialIdGenerator'
import { sha256ContentHasher } from '../infrastructure/crypto/sha256ContentHasher'
import { createInMemoryEventBus } from '../infrastructure/realtime/inMemoryEventBus'
import { createInMemorySignInAttempts } from '../infrastructure/security/inMemorySignInAttempts'
import { createPinoLogger } from '../infrastructure/logging/pinoLogger'
import { nullMailer } from '../infrastructure/mail/nullMailer'
import { createSmtpMailer } from '../infrastructure/mail/smtpMailer'
import type { Clock } from '../application/ports/clock'
import type { BookDraftRepairer } from '../application/ports/bookDraftRepairer'
import type { ImageProcessor } from '../application/ports/imageProcessor'
import { makeBookDraftRepairer } from '../application/usecases/book/repairBookDraft'
import { makeReadBookFacts } from '../application/usecases/book/readBookFacts'
import type { PhotoProcessingGate } from '../application/ports/photoProcessingGate'
import { systemClock } from '../infrastructure/time/systemClock'
import { fsStagedUploadStore } from '../infrastructure/system/fsStagedUploadStore'
import { statfsDiskSpaceChecker } from '../infrastructure/system/statfsDiskSpaceChecker'
import { voiceOutputCeilingBytes } from '../domain/guestbook/guestbookVoiceLimits'
import { evaluateDiskSpace, type DiskSpaceStatus } from '../domain/shared/diskSpaceGuard'
import type { Logger } from '../application/ports/logger'
import type { Mailer } from '../application/ports/mailer'
import { buildServer } from '../interface/http/server'
import { createStreamHub, type StreamHub } from '../interface/http/routes/streamRoutes'
import type { HttpConfig, HttpDeps } from '../interface/http/types'
import type { PresenterContext } from '../interface/http/presenters/presenters'
import { buildUseCases, type Adapters, type ServerMonitorAdapters, type UseCases } from './usecases'
import { createClipWorker, type ClipWorker } from './clipWorker'
import { createAlbumBookWorker, type AlbumBookWorker } from './albumBookWorker'
import { createAlbumExportWorker, type AlbumExportWorker } from './exportWorker'
import { exportWorkerUseCases } from './usecases.exportWorker'
import { SqliteAlbumBookRepository } from '../infrastructure/db/sqliteAlbumBookRepository'
import { SqliteAlbumBookDraftRepository } from '../infrastructure/db/sqliteAlbumBookDraftRepository'
import { SqliteAlbumExportRepository } from '../infrastructure/db/sqliteAlbumExportRepository'
import { createPdfkitTextMeasurer } from '../infrastructure/media/book/bookTextMeasurer'
import { createFsBookFileStore } from '../infrastructure/media/fsBookFileStore'
import { createFsExportFileStore } from '../infrastructure/media/fsExportFileStore'
import { createPdfBookRenderer } from '../infrastructure/media/pdfBookRenderer'
import { bookWorkerUseCases } from './usecases.bookWorker'
import {
  createMediaSweeper,
  isTooDangerousToSweep,
  MEDIA_SWEEP_MIN_AGE_MS,
  type MediaSweeper,
} from './mediaSweeper'
import { createDbOptimizer, type DbOptimizer } from './dbOptimizer'
import { createServerSampler, type ServerSampler } from './serverSampler'
import { createHistoryBuffer } from '../domain/site/serverHistory'
import { SqliteServerFacts } from '../infrastructure/db/sqliteServerFacts'
import { SqliteWallOwners } from '../infrastructure/db/sqliteWallOwners'
import { SqliteSiteMetricsDaily } from '../infrastructure/db/sqliteSiteMetricsDaily'
import { createInMemoryHttpMetrics } from '../infrastructure/system/inMemoryHttpMetrics'
import { createLiveLoadRegistry } from '../infrastructure/system/liveLoadRegistry'
import { serverProbeFor } from '../infrastructure/system/pinnedLoadServerProbe'
import { createSystemServerProbe } from '../infrastructure/system/systemServerProbe'
import { createReservationReaper, type ReservationReaper } from './reservationReaper'
import { makeWarnAuditRetentionDefault } from '../application/usecases/audit/warnAuditRetentionDefault'
import { createHttpPushSender } from '../infrastructure/push/httpPushSender'
import { createPushNotifier, type PushNotifier } from './pushNotifier'
import { createRetentionSweeper, type RetentionSweeper } from './retentionSweeper'
import { createScheduleSweeper, type ScheduleSweeper } from './scheduleSweeper'
import { createAutoFocalBackfill, type AutoFocalBackfill } from './autoFocalBackfill'
import { createTestSessionSweeper, type TestSessionSweeper } from './testSessionSweeper'
import { appVersion } from './version'

/**
 * The composition root. **The only file in the codebase that constructs an adapter.**
 *
 * Everything else receives its dependencies as ports, which is what the eslint
 * boundary rules enforce and what makes every layer testable with fakes. 1.0 had no
 * equivalent: `src/database.ts` exported a mutable `db` that every route imported
 * directly, so import order decided whether the handle was defined and no test could
 * substitute a database.
 */

export interface Container {
  readonly app: Express
  readonly logger: Logger
  readonly usecases: UseCases
  /**
   * Outgoing mail (G2-07 / P3-08): the SMTP adapter when `SMTP_URL` is set, `NullMailer`
   * otherwise — which is what a self-hosted box with no mail server gets, and the caller's
   * cue to show a link to copy. Exposed so a test can read which mailer a configuration
   * chose; the use cases that send mail (invitations, password reset) take it as an adapter.
   */
  readonly mailer: Mailer
  readonly db: Db
  /**
   * The retention timer, built but never started here — `index.ts` starts it once the
   * port is open and the shutdown handlers are installed. `null` when the operator has
   * turned the automatic sweep off and a cron running `npm run purge` owns the schedule.
   */
  readonly retention: RetentionSweeper | null
  /**
   * The media reconciliation timer, built here and started by `index.ts` like the other
   * two. It collects stored objects nothing names, which is what makes it safe for the
   * clip upload never to delete media itself. `null` on the same dial as `retention`.
   */
  readonly mediaReconciliation: MediaSweeper | null
  /**
   * The timer that opens and closes events on their schedule. Built here and started by
   * `index.ts`, exactly like `retention` above. `null` when an operator has turned the
   * automatic sweep off, in which case the two fields stay settable and visible and
   * nothing ever acts on them.
   */
  readonly schedule: ScheduleSweeper | null
  /**
   * The rehearsal's erasure (spec 38): once at start-up, then every minute. Always on: a rehearsal's
   * photograph is never kept, and there is no setting to leave it.
   */
  readonly testSessions: TestSessionSweeper
  /** The points of interest of the photographs that have none (spec 53, P2). */
  readonly autoFocals: AutoFocalBackfill
  /**
   * The transcode queue's drain loop, built here and started by `index.ts` like the two
   * sweeps — except that this one's first pass is immediate, because it is also crash
   * recovery. Never `null`: with no encoder on the box the worker still runs and every
   * job it takes is refused with `clip.transcoderUnavailable`, which is what turns a
   * queue of clips nobody can process into a queue that empties and tells the guests why.
   */
  readonly clipWorker: ClipWorker
  /**
   * Telegram (spec 27): the bot's identification, the long poll and the queue it feeds, brought up in the background by
   * `index.ts` (`start()` returns at once, the server never waits for Telegram). `null` on a box with no
   * `TELEGRAM_BOT_TOKEN`, which then opens no connection at all.
   */
  readonly telegram: TelegramBringUp | null
  /**
   * Whether this box offers voice messages: an audio encoder is on it **and** the operator left
   * `GUESTBOOK_VOICE_ENABLED` on. Decided once at boot, like the encoder it reports; the guest's
   * `guestbookVoice.available` is this, and it is false (never an error) on a box with no ffmpeg.
   */
  readonly voiceAvailable: boolean
  /** The photo book's renderer (spec 04); `null` when `BOOK_ENABLED` is off. */
  readonly albumBookWorker: AlbumBookWorker | null
  /** The verified archive's writer (spec 22); `null` when `EXPORT_ENABLED` is off. */
  readonly albumExportWorker: AlbumExportWorker | null
  /**
   * Browser notifications for the host (spec 30, lot 4, Web Push): tells the owners' subscribed browsers that replies came in,
   * started by `index.ts`. `null` on a box with no `VAPID_*` keys, which then makes no request to any push service.
   */
  readonly pushNotifier: PushNotifier | null
  /**
   * The reservation reaper, built here and started by `index.ts` like the rest.
   *
   * Never `null`: a reservation nothing reaps charges its event for bytes that do not
   * exist, holds a global queue slot and locks its digest, so there is no configuration
   * under which not running it is the right answer.
   */
  readonly reservationReaper: ReservationReaper
  /**
   * The daily `PRAGMA optimize` of the connection (`optimizeDatabase` runs it again on close). Never
   * `null` and with no switch: it is a no-op unless the data changed, and costs milliseconds.
   */
  readonly dbOptimizer: DbOptimizer
  /** The operator's server monitor: one sample a minute into the 24-hour ring, and the day's disk reading (spec 44). */
  readonly serverSampler: ServerSampler
  /**
   * The one way `/api/ready` learns a shutdown is under way (docs/ARCHITECTURE.md
   * "Graceful shutdown"). `main/index.ts` calls `markShuttingDown()` as the very first
   * step of its SIGTERM/SIGINT handler, before anything else changes, so an
   * orchestrator stops sending new traffic ahead of the connections it is about to
   * lose.
   */
  readonly readiness: { markShuttingDown(): void }
  /**
   * The box's SSE streams (ARCH-01): built here, handed to the server that opens them and to the
   * shutdown that ends them, so no two containers in one process share a replay log.
   */
  readonly streamHub: StreamHub
  /** How many photograph requests wait for their turn at the processing gate now (read only). */
  readonly photoQueueDepth: () => number
  /** Resolves once the guests' receipts in flight are settled (spec 45): the shutdown waits on it, briefly. */
  readonly mailIdle: () => Promise<void>
  dispose(): Promise<void>
}

/**
 * How often the worker looks for a clip nobody announced.
 *
 * A drain normally starts from the bus, within milliseconds of the upload. This is the
 * backstop for the announcement that was missed — a publish with no subscriber at that
 * instant, a job put back by a retry's backoff — so it is measured in seconds rather
 * than the minutes the sweeps use: a guest is watching.
 */
const CLIP_WORKER_INTERVAL_MS = 15_000
/** The channel worker's backstop tick: a drain starts from the bus long before it fires. */
const CHANNEL_WORKER_INTERVAL_MS = 30_000

/**
 * The ceiling on one clip's output.
 *
 * Passed to the encoder as `-fs`, so a pathological source cannot fill a disk however
 * long it claims to be. Generous against what 720p H.264 actually produces for fifteen
 * seconds (two to four megabytes) because the bound is a backstop, not a target.
 */
const CLIP_MAX_OUTPUT_BYTES = 40_000_000

/**
 * How long a clip reservation may sit before the reaper treats it as wreckage.
 *
 * Doubles as that reaper interval, so the worst case is two windows rather than an
 * evening: it ran only inside crash recovery once, and a row stranded ten seconds before
 * a restart was then correctly spared and never asked about again.
 *
 * The window it covers is a single `media.put` — milliseconds for anything a phone
 * uploads. Five minutes is generous on purpose: the one case where a reservation is
 * legitimately still being filled is a `--force-recreate` overlapping two containers,
 * and deleting the old one's upload would cost that guest their clip for nothing.
 */
const CLIP_RESERVATION_TIMEOUT_MS = 5 * 60 * 1000

/** The longest edge of the still frame the grid, the album and the wall render. */
const CLIP_POSTER_MAX_EDGE = 640

/**
 * The most digests one reconciliation pass considers, across every event.
 *
 * A pass walks the disk and holds the database connection that is also serving uploads
 * and the projector. Fifty thousand is several times a full venue and still a bounded
 * amount of work; an installation larger than that gets through it over successive
 * passes, and the skipped count says so.
 *
 * **It must stay well above any single event's digest count, and that is a real
 * constraint rather than a comfortable margin.** The cursor advances only past an event
 * the pass *finished*, so an event whose digests alone meet this budget is never
 * finished — and everything behind it is then starved for ever, which is the exact
 * failure the cursor exists to prevent, one level down. At `DEFAULT_EVENT_QUOTA_BYTES`
 * (5 GB) an event cannot hold fifty thousand distinct digests without averaging 100 kB
 * each across photographs and clips, so the default is safe by a wide margin. An operator
 * who raises the quota substantially should raise this with it; the alternative — a
 * cursor *inside* an event — is real work and buys nothing at any size this product is
 * deployed at.
 */
const MEDIA_SWEEP_MAX_DIGESTS = 50_000

/** A minute is plenty for a reaction: the domain owns the arithmetic, this is the window. */
const REACTION_WINDOW_MS = 60_000
const REACTION_MAX_PER_WINDOW = 20

/**
 * An empty directory, whatever was there before.
 *
 * Only ever pointed at the two scratch directories, which hold work in progress and
 * never anything addressable — so "delete it and make it again" is the whole of the
 * sweep. Deliberately not a filter over file ages, because age is not the question: what
 * is in there was being written by a process that is no longer writing it.
 *
 * That premise is per-process, and it is worth being exact about the one case where it
 * is not quite true. A `docker compose up --force-recreate` can overlap containers, so a
 * new one may sweep while an old one is still finishing a request. The consequence is
 * bounded to that overlap — the losing request answers `clip.stageFailed`, or a transcode
 * answers `clip.transcodeFailed`, both transient, both retried — and the alternative is
 * leaking up to `MAX_CLIP_BYTES` per interrupted upload forever, because nothing else
 * collects these: the retention sweep deletes an event's media by content hash and
 * neither of these files has one.
 */
const recreateDirectory = async (path: string): Promise<void> => {
  await rm(path, { recursive: true, force: true })
  await mkdir(path, { recursive: true })
}

/** What a test may choose about the composition. Nothing in the product passes one. */
export interface ContainerOptions {
  /**
   * The clock the **use cases** read (sweeps, notices, expiries of their own making), so a test can stand where a sweep's rule
   * applies (08:00 to 21:00 in a zone, weeks before a deletion). The session store and the sign-in counter keep the system clock:
   * a session that expires in the test's imagined year would never be one.
   */
  readonly clock?: Clock
  /**
   * A look at the two ends of the photograph pipeline, handed the real adapter and returning what the
   * use cases are given instead (a decorator: it must delegate). A container test of the processing
   * gate holds the image processor open to count how many photographs are in it at once, and reads
   * the real gate's `waiting()` to know when the others are parked behind it.
   */
  readonly decorate?: {
    readonly imageProcessor?: (real: ImageProcessor) => ImageProcessor
    readonly photoProcessingGate?: (real: PhotoProcessingGate) => PhotoProcessingGate
    /** Spec 47: a look at the draft repairs the removal paths ask for (a decorator: it must delegate). */
    readonly bookDraftRepairer?: (real: BookDraftRepairer) => BookDraftRepairer
  }
}

export const createContainer = async (
  config: AppConfig,
  options: ContainerOptions = {},
): Promise<Container> => {
  // Minted once per process, never read from the environment: it exists so a log
  // shipper aggregating several boxes can tell one instance's lines from another's, not
  // to be chosen or repeated by an operator.
  const instanceId = randomUUID()
  const version = appVersion()
  const instanceBindings = { service: 'eventslide', version, instance: instanceId }

  const logger = createPinoLogger({
    level: config.logLevel,
    // Pretty output is for a person watching a terminal; production ships JSON a log
    // shipper can index.
    pretty: !config.isProduction,
    bindings: instanceBindings,
  })

  // ---------------------------------------------------------------- storage --

  const mediaRoot = resolve(config.storage.mediaRoot)
  /** Where a clip stages while it uploads: multer writes here and the staged-upload store reads it back. */
  const clipUploadTempDir = (root: string): string => join(root, '.uploads')
  await mkdir(mediaRoot, { recursive: true })

  /**
   * The free-disk-space guard's two paths (G3-06 / P4-10). `openDatabase` below
   * creates the first with `mkdirSync`, same as `mediaRoot` just above — both exist by
   * the time a request can reach either guard.
   *
   * **G3-06's delta from P4-10**: without a separate `SCRATCH_ROOT` (P4-04),
   * `mediaRoot` is also where a clip stages while it uploads (`clipUploadTempDir`,
   * `.scratch` above), so checking it already covers that scratch directory too —
   * there is no third path to add once P4-04 lands.
   */
  const databaseDir = dirname(resolve(config.storage.databasePath))
  const diskSpacePaths = [databaseDir, mediaRoot]
  /** The one free-space reading: the readiness detail and the book worker's pre-flight share it. */
  const diskSpaceReport = async (): Promise<DiskSpaceStatus> =>
    evaluateDiskSpace(
      await Promise.all(diskSpacePaths.map((path) => statfsDiskSpaceChecker.freeBytes(path))),
      config.storage.minFreeDiskBytes,
    )
  /**
   * Free bytes where an archive is written: the tightest of the two paths, or `null` when one of
   * them cannot be read, which the archive treats as a refusal (spec 22, section 9).
   */
  const freeDiskBytes = async (): Promise<number | null> => (await diskSpaceReport()).freeBytes
  // multer writes a clip here before it is staged, and the encoder writes its scratch
  // files beside it. Both are under MEDIA_ROOT rather than os.tmpdir(), because the
  // container runs read-only with a tmpfs charged to the same memory cgroup.
  //
  // **Emptied, not merely created.** Both hold work in progress and nothing else: what
  // survives a restart is what a `SIGKILL`, an OOM kill or a power cut left — up to
  // `MAX_CLIP_BYTES` per interrupted upload, on the disk the byte quota exists to
  // protect, charged to no event and invisible to `MediaStore.list`. Nothing else
  // would ever collect them: the retention sweep deletes an event's media by content
  // hash, and neither of these files has one.
  //
  // Skipped — loudly — when `MEDIA_ROOT` resolves somewhere shared, where a `.uploads`
  // is far more likely to be somebody else's than ours. Starting without the sweep is a
  // deliberate leak; starting with it there would be a deletion.
  //
  // **`realpath` first, because `resolve` does not follow symlinks.** A media root that
  // is a link to `$HOME` would walk straight past a comparison of resolved strings. It
  // falls back to the resolved path when the directory cannot be read, which is the
  // conservative direction: an unreadable root sweeps nothing either way.
  const realMediaRoot = await realpath(mediaRoot).catch(() => mediaRoot)
  if (isTooDangerousToSweep(realMediaRoot)) {
    logger.warn('not sweeping the scratch directories: MEDIA_ROOT is not a directory of its own', {
      mediaRoot,
    })
    await mkdir(clipUploadTempDir(mediaRoot), { recursive: true })
    await mkdir(resolve(mediaRoot, '.scratch'), { recursive: true })
  } else {
    await recreateDirectory(clipUploadTempDir(mediaRoot))
    await recreateDirectory(resolve(mediaRoot, '.scratch'))
  }

  const db = openDatabase({ path: config.storage.databasePath })

  // Migrations run before the port opens, so no request can arrive against a
  // half-migrated database. A checksum mismatch or an unknown recorded migration
  // throws here, which is the intended hard failure.
  const applied = migrate(db, migrations)
  if (applied.length > 0) {
    logger.info('applied migrations', { ids: applied.join(', ') })
  }

  const sessionStore = new SqliteSessionStore({ db, logger, clock: systemClock })

  // ----------------------------------------------------------------- ports --

  // Held as the concrete type, not the port: shutdown needs `close()`, which is the
  // adapter's own affordance and deliberately absent from `EventBus` — a use case has
  // no business tearing the bus down.
  const bus = createInMemoryEventBus({
    logger,
    maxSubscribersPerEvent: config.realtime.maxSubscribersPerEvent,
  })

  // -------------------------------------------------------------------- mail --

  /**
   * Chosen once, from configuration, and never by asking the relay anything at boot.
   *
   * **No connection is opened here and none is checked.** An SMTP relay that is down when the
   * box starts must not stop a photo wall from serving a room, so a bad address surfaces on
   * the first send, as `mail.transient`, and not as a boot that refuses to finish.
   * `NullMailer` is the default and logs nothing: a box with no relay is not misconfigured,
   * it is working as designed. When there is one, the line below names the relay's host and
   * port — never the URL, which carries the password.
   */
  const mailer: Mailer =
    config.mail.smtp === null
      ? nullMailer
      : createSmtpMailer({ settings: config.mail.smtp, logger })
  if (config.mail.smtp !== null) {
    logger.info('outgoing mail goes through an SMTP relay', {
      host: config.mail.smtp.endpoint.host,
      port: config.mail.smtp.endpoint.port,
    })
  }

  // ------------------------------------------------------------------- video --

  /**
   * Asked once, at boot, and never again.
   *
   * **It does not fail the boot and it does not fail `/api/ready`.** A photo wall with no
   * video still serves the room, and taking a venue's wall out of service over a missing
   * codec would be a far worse outage than the one it reports — so the answer is a
   * readiness *detail* beside `mediaWritable`, one log line, and a Null Object in place
   * of the encoder. Photo ingest never learns that any of this happened.
   *
   * The check is the encoder list, never a version string: a distribution's patched build
   * reports its own version, and one compiled without the non-free encoders reports a
   * perfectly modern one right up until the first transcode fails.
   */
  // Built once, from configuration rather than from `process.env` directly (menace T9,
  // `docs/SECURITY.md` §4.1), and handed to every ffmpeg or ffprobe child this process
  // ever starts — the boot-time capability probe below and every transcode after it.
  const ffmpegChildEnv = minimalChildEnv(config.clips.childEnvSource)

  const capability = await probeFfmpegCapability({
    ffmpegPath: config.clips.ffmpegPath ?? undefined,
    ffprobePath: config.clips.ffprobePath ?? undefined,
    search: config.clips.executableSearch,
    env: ffmpegChildEnv,
  })

  const ffmpeg: FfmpegVideoTranscoder | null = capability.available
    ? createFfmpegVideoTranscoder({
        paths: capability.paths,
        // Under MEDIA_ROOT, never os.tmpdir(): the container is read-only with a small
        // tmpfs charged to the same memory cgroup as the process.
        scratchRoot: resolve(mediaRoot, '.scratch'),
        env: ffmpegChildEnv,
      })
    : null

  if (ffmpeg === null) {
    // Once, at `warn`: it is a degraded capability rather than a misconfiguration, and an
    // operator who wanted video needs to be able to find out why they have none.
    logger.warn('no usable video encoder; clip uploads will be refused', {
      reason: capability.available ? '' : capability.reason,
      detail: 'photo uploads are unaffected; install ffmpeg or set FFMPEG_PATH',
    })
  }

  const videoTranscoder = ffmpeg ?? nullVideoTranscoder(detectVideoContainer)

  // The voice messages' encoder (spec 25): the same binary and the same environment, its own
  // scratch directories. **Off by configuration or absent from the box, it is the Null Object**, whose
  // `available()` is false: the button is not offered and a request that arrives anyway is refused
  // before any byte is written. Neither fails the boot or `/api/ready`: a photo wall with no voice
  // still serves the room.
  const audioFfmpeg: FfmpegAudioTranscoder | null =
    capability.available && config.voice.enabled
      ? createFfmpegAudioTranscoder({
          paths: capability.paths,
          scratchRoot: resolve(mediaRoot, '.scratch'),
          env: ffmpegChildEnv,
        })
      : null
  const audioTranscoder = audioFfmpeg ?? nullAudioTranscoder(detectAudioContainer)
  if (audioFfmpeg === null && config.voice.enabled) {
    logger.warn('no usable audio encoder; voice messages will not be offered', {
      reason: capability.available ? '' : capability.reason,
      detail: 'photo uploads are unaffected; install ffmpeg or set FFMPEG_PATH',
    })
  }

  // The highlight reel's encoder (spec 08): the same binary, its own scratch directories, and the
  // Null Object when the box has none.
  const reelFfmpeg: FfmpegReelRenderer | null = capability.available
    ? createFfmpegReelRenderer({
        paths: capability.paths,
        scratchRoot: resolve(mediaRoot, '.scratch'),
        env: ffmpegChildEnv,
      })
    : null
  const reelRenderer = reelFfmpeg ?? nullReelRenderer()

  // ---------------------------------------------------------------- channels --

  // Spec 27. **The one outbound connection a messaging channel makes**, and only when the operator set a bot token:
  // the bot is asked who it is (`getMe`) once, here. A token Telegram refuses, or a Telegram that cannot be reached right
  // now, is retried in the background, and a refused token turns the function off with an error line; the server never waits for it.
  // The token is in every URL, so nothing about the failure is logged but a code.
  const messagingChannels = new Map<ChannelKind, MessagingChannel>()
  const telegramApi =
    config.channels.telegram === null
      ? null
      : new TelegramBotApi({
          token: config.channels.telegram.botToken,
          baseUrl: config.channels.telegram.apiBaseUrl,
        })

  // Built with the adapters: the remote control page reads how many walls it holds open (spec 40, 2.8).
  const streamHub = createStreamHub()
  const decorateImageProcessor =
    options.decorate?.imageProcessor ?? ((real: ImageProcessor) => real)
  const decorateGate =
    options.decorate?.photoProcessingGate ?? ((real: PhotoProcessingGate) => real)

  // One gate for the whole process, so the HTTP route and the Telegram drain, which reach
  // `uploadPhotos` through the same bag, never add up to more than the setting says.
  const photoProcessingGate = decorateGate(
    createFifoPhotoProcessingGate({ limit: config.uploads.maxConcurrentPhotoProcessing }),
  )

  // The operator's server monitor (spec 44): in-memory counters and the probe of the box, read by one
  // use case. The upload limiters are built by `buildServer`, which binds their gauges below.
  const systemProbe = createSystemServerProbe({
    mediaRoot,
    databasePath: resolve(config.storage.databasePath),
  })
  // Under `E2E_HOOKS` the load, the loop delay and the memory ceiling are the CI runner's, not the
  // application's: they are pinned at rest so the operator journey reads the health of the server it
  // drives (`pinnedLoadServerProbe.ts`). The disks stay real.
  const serverProbe = serverProbeFor(config.e2eHooks, systemProbe)
  const serverMonitor: ServerMonitorAdapters = {
    probe: serverProbe,
    http: createInMemoryHttpMetrics(options.clock ?? systemClock),
    load: { read: () => liveLoad.reader.read() },
    facts: new SqliteServerFacts(db),
    wallOwners: new SqliteWallOwners(db),
    history: createHistoryBuffer(),
    daily: new SqliteSiteMetricsDaily(db),
  }
  const liveLoad = createLiveLoadRegistry({
    photoProcessing: {
      inUse: () => photoProcessingGate.inUse(),
      waiting: () => photoProcessingGate.waiting(),
      limit: config.uploads.maxConcurrentPhotoProcessing,
    },
    streams: () => streamHub.inUse(),
  })

  // The repository instances the draft repairer reads and writes through are the adapters' own.
  const photoRepository = new SqlitePhotoRepository(db)
  const reactionRepository = new SqliteReactionRepository(db)
  const guestbookRepository = new SqliteGuestbookRepository(db)
  const bookDraftRepository = new SqliteAlbumBookDraftRepository(db)

  const adapters: Adapters = {
    clock: options.clock ?? systemClock,
    /**
     * Random in production, counted under `E2E_HOOKS` — the same gate the wall's
     * timing hooks use, and one the config module refuses to accept in production.
     *
     * A visual baseline cannot be stable while the pixels depend on a random id: the
     * polaroid tilts each print by a hash of its photo id, so fresh ids meant fresh
     * angles and a snapshot that failed on tens of thousands of pixels of nothing. The
     * join code printed on the wall comes from the same port and was doing the same to
     * every full-page shot.
     */
    ids: config.e2eHooks ? createSequentialIdGenerator() : randomIdGenerator,
    logger,
    bus,
    events: new SqliteEventRepository(db),
    photos: photoRepository,
    clips: new SqliteClipJobRepository(db),
    reels: new SqliteReelRepository(db),
    books: new SqliteAlbumBookRepository(db),
    bookDrafts: bookDraftRepository,
    bookText: createPdfkitTextMeasurer(),
    bookFiles: createFsBookFileStore(mediaRoot),
    // Spec 47, 4.5: what a removal takes out of the evening leaves the host's draft too.
    bookDraftRepairer: (options.decorate?.bookDraftRepairer ?? ((real) => real))(
      makeBookDraftRepairer({
        drafts: bookDraftRepository,
        readFacts: makeReadBookFacts({
          photos: photoRepository,
          reactions: reactionRepository,
          guests: new SqliteGuestRepository(db),
          missions: new SqliteMissionRepository(db),
          guestbook: guestbookRepository,
          invites: new SqliteGuestInviteRepository(db),
        }),
        bus,
        clock: options.clock ?? systemClock,
        logger,
        maxMessages: config.books.maxMessages,
      }),
    ),
    exports: new SqliteAlbumExportRepository(db),
    exportFiles: createFsExportFileStore(mediaRoot),
    reelRenderer,
    guests: new SqliteGuestRepository(db),
    channelBindings: new SqliteChannelBindingRepository(db),
    channelJobs: new SqliteChannelMediaJobRepository(db),
    channelCursors: new SqliteChannelCursorStore(db),
    // HKDF-derived from the guest-token secret under its own label: no new secret to require.
    channelSenderKeyer: createHmacChannelSenderKeyer(config.secrets.guestToken),
    messagingChannels,
    reactions: reactionRepository,
    eventStats: new SqliteEventStatsRepository(db),
    missions: new SqliteMissionRepository(db),
    challenges: new SqliteChallengeRepository(db),
    announcements: new SqliteAnnouncementRepository(db),
    wallRemote: new SqliteWallRemoteRepository(db),
    wallScreens: streamHub,
    guestInvites: new SqliteGuestInviteRepository(db),
    eventMenus: new SqliteEventMenuRepository(db),
    guestRsvps: new SqliteGuestRsvpRepository(db),
    guestHouseholds: new SqliteGuestHouseholdRepository(db),
    pushSubscriptions: new SqlitePushSubscriptionRepository(db),
    guestbook: guestbookRepository,
    voices: new SqliteGuestbookVoiceRepository(db),
    users: new SqliteUserRepository(db),
    memberships: new SqliteMembershipRepository(db),
    media: createFsMediaStore({ root: mediaRoot }),
    interestPoints: createSharpInterestPointFinder(),
    imageProcessor: decorateImageProcessor(
      createSharpImageProcessor({ maxPixels: config.uploads.maxPixels }),
    ),
    photoProcessingGate,
    videoTranscoder,
    audioTranscoder,
    contentHasher: sha256ContentHasher,
    archive: archiverWriter,
    passwordHasher: createBcryptPasswordHasher({ cost: config.crypto.bcryptCost }),
    guestTokens: createHmacGuestTokenService({ secret: config.secrets.guestToken }),
    shareLinks: new SqliteShareLinkRepository(db),
    clients: new SqliteClientRepository(db),
    audit: new SqliteAuditLog(db),
    siteOverview: new SqliteSiteOverview(db),
    activationFunnel: new SqliteActivationFunnel(db),
    siteClientStats: new SqliteSiteClientStats(db),
    serverMonitor,
    siteStats: new SqliteSiteStatsReader(db),
    boxFacts: staticBoxFacts({
      ffmpeg: capability.available,
      voiceEnabled: config.voice.enabled,
      voiceAvailable: audioTranscoder.available(),
      publicUrlHttps: config.publicUrl.startsWith('https://'),
      // A guest page's own header, read from the function that builds it rather than from a request to ourselves.
      microphoneAllowed: microphoneOpenOn('/join'),
      vapid: config.push !== null,
      smtp: config.mail.smtp !== null,
      telegram: config.channels.telegram !== null,
    }),
    accountHoldings: new SqliteAccountHoldings(db),
    accountTokens: new SqliteAccountTokenRepository(db),
    secretTokens: sha256SecretTokens,
    mailer,
    secondFactors: new SqliteSecondFactorRepository(db),
    tours: new SqliteTourLedger(db),
    preparation: new SqlitePreparationRepository(db),
    purgeNotices: new SqlitePurgeNoticeLedger(db),
    eventMailNotices: new SqliteEventMailNoticeLedger(db),
    mailBudget: new SqliteMailBudget(
      db,
      config.hostMail.followUpMaxPerDay,
      config.guestMail.maxPerDay,
    ),
    guestContacts: new SqliteGuestContactRepository(db),
    guestMailLedger: new SqliteGuestMailLedger(db),
    guestMailThrottle: new SqliteGuestMailThrottle(db),
    hostAnnouncements: new SqliteHostAnnouncementRepository(db),
    hostFeedback: new SqliteHostFeedbackRepository(db),
    mailPreferences: new SqliteMailPreferenceRepository(db),
    streamHasher: sha256StreamHasher,
    totpEngine: nodeTotpEngine,
    // Chosen once, from configuration: no key, no vault, and the enrolment routes answer
    // `404 feature.unavailable`. A recovery code still opens an enrolled account on such a box,
    // because it never needed the key.
    mfaVault:
      config.mfa.encryptionKey === null
        ? null
        : createAesGcmMfaVault({ keyMaterial: config.mfa.encryptionKey }),
    // One counter for the box, so every request of a sign-in meets the same number.
    signInAttempts: createInMemorySignInAttempts({ clock: systemClock }),
    invitationAcceptance: new SqliteInvitationAcceptance(db),
    signups: new SqliteSignupRepository(db),
    diskSpace: statfsDiskSpaceChecker,
    // HKDF-derived from the session secret under its own label — see the adapter for why
    // that parent, and why not a new variable a running installation would lack.
    gallerySigner: createHmacGallerySigner({ rootSecret: config.secrets.session }),
  }

  if (config.signup.mode !== 'off' && welcomeLinks(config) === null) {
    logger.warn('signup is on but the welcome mail will not be sent: set the missing variables', {
      missing: welcomeMissing(config).join(', ') || 'OPERATOR_CONTACT_EMAIL',
    })
  }

  const usecases = buildUseCases(adapters, {
    publicUrl: config.publicUrl,
    push:
      config.push === null
        ? null
        : { publicKey: config.push.publicKey, allowedHosts: config.push.allowedHosts },
    operatorResetLinks: config.operatorResetLinks,
    hostMailNotices: config.hostMail.notices === 'on',
    guestMails: config.guestMail.mails === 'on',
    hostFeedback: config.hostFeedback,
    defaultEventQuotaBytes: config.uploads.defaultEventQuotaBytes,
    maxEventQuotaBytes: config.uploads.maxEventQuotaBytes,
    maxImagePixels: config.uploads.maxPixels,
    events: config.events,
    retention: { capNoticeDays: config.retention.capNoticeDays },
    reactionBudget: { windowMs: REACTION_WINDOW_MS, maxPerWindow: REACTION_MAX_PER_WINDOW },
    mediaSweepMinimumAgeMs: MEDIA_SWEEP_MIN_AGE_MS,
    mediaSweepMaxDigestsPerPass: MEDIA_SWEEP_MAX_DIGESTS,
    auditRetentionDays: config.audit.retentionDays,
    newClientDefaults: config.newClientCeilings,
    reel: config.reel,
    book: {
      enabled: config.books.enabled,
      maxPerEventPerDay: config.books.maxPerEventPerDay,
      printEnabled: config.books.printEnabled,
      maxPhotos: config.books.maxPhotos,
      maxMessages: config.books.maxMessages,
    },
    export: {
      enabled: config.exports.enabled,
      maxBytes: config.exports.maxBytes,
      maxTotalBytes: config.exports.maxTotalBytes,
      maxPerEventPerDay: config.exports.maxPerEventPerDay,
      ttlDays: config.exports.ttlDays,
      minFreeDiskBytes: config.storage.minFreeDiskBytes,
      freeDiskBytes,
    },
    operatorName: config.operator.name,
    operatorContactEmail: config.operator.contactEmail,
    termsOfUse: config.termsOfUse,
    mfaIssuer: config.operator.name ?? 'EventSlide',
    serverMonitor: { appVersion: version, mailDailyCap: config.hostMail.followUpMaxPerDay },
    signup: {
      mode: config.signup.mode,
      maxPerDay: config.signup.maxPerDay,
      notifyEmail: config.signup.notifyEmail,
      minFreeDiskBytes: config.storage.minFreeDiskBytes,
      diskHeadroomClients: config.signup.diskHeadroomClients,
      mediaDiskPath: mediaRoot,
      otherDiskPaths: [databaseDir],
      welcome: welcomeLinks(config),
    },
    voice: {
      maxDurationMs: config.voice.maxDurationMs,
      maxOutputBytes: voiceOutputCeilingBytes(config.voice.maxDurationMs),
    },
    clips: {
      maxQueuedClips: config.clips.maxQueuedClips,
      maxQueuedClipsPerEvent: config.clips.maxQueuedClipsPerEvent,
      reservationTimeoutMs: CLIP_RESERVATION_TIMEOUT_MS,
      maxHeight: config.clips.maxHeight,
      maxDurationMs: config.clips.maxDurationMs,
      maxOutputBytes: CLIP_MAX_OUTPUT_BYTES,
      posterMaxEdge: CLIP_POSTER_MAX_EDGE,
      maxPixels: config.clips.maxPixels,
    },
  })

  // ------------------------------------------------------------- retention --

  /**
   * The single-box default: `docker compose up` and nothing else honours a host's
   * "delete after 30 days" without any further configuration.
   *
   * An operator who would rather a cron or a systemd timer owned the schedule sets
   * `RETENTION_SWEEP_INTERVAL_MINUTES=off` and runs `npm run purge` — which is the same
   * use case, so the two are never out of step.
   */
  // Before the sweeper exists, so the line is in the log ahead of the first deletion it announces.
  await makeWarnAuditRetentionDefault({
    audit: adapters.audit,
    clock: adapters.clock,
    logger,
    retentionDays: config.audit.retentionDays,
    fromDefault: config.audit.retentionFromDefault,
  })()

  const retention =
    config.retention.sweepIntervalMs === null
      ? null
      : createRetentionSweeper({
          purge: usecases.purgeExpiredEvents,
          pruneAuditLog: usecases.pruneAuditLog,
          finalizeOffboardedClients: usecases.finalizeOffboardedClients,
          sweepPurgeNotices: usecases.sweepPurgeNotices,
          purgeExpiredRsvps: usecases.purgeExpiredRsvps,
          sweepSignups: usecases.sweepSignups,
          pruneMailBudget: usecases.pruneMailBudget,
          sweepGuestMails: usecases.sweepGuestMails,
          sweepRsvpNotices: usecases.sweepRsvpNotices,
          sweepRsvpDigests: usecases.sweepRsvpDigests,
          sweepEventNotices: usecases.sweepEventNotices,
          sweepFeedbackAsks: usecases.sweepFeedbackAsks,
          sweepHostAnnouncements: usecases.sweepHostAnnouncements,
          pruneHostAnnouncements: usecases.pruneHostAnnouncements,
          logger,
          clock: adapters.clock,
          intervalMs: config.retention.sweepIntervalMs,
        })

  if (retention === null) {
    // Info, not a warning: it is a configured choice, and it is the default under
    // NODE_ENV=test. An operator reading a boot log still has to be able to see that
    // nothing in this process will ever act on a retention setting.
    logger.info('automatic retention sweep is off', {
      detail:
        'retention settings are honoured only when the purge command is run: ' +
        '`npm run purge`, or `node dist/ops/scripts/purge.js` in the image. ' +
        'The audit log is pruned only by this sweep, so with it off nothing prunes the audit log',
    })
  }

  /**
   * Media reconciliation, on the retention interval and for the same reason retention
   * has one: a leak that is only collected at the next boot is a disk that fills during
   * the evening rather than after it.
   *
   * A second sweeper rather than a second job inside the first, because the two answer
   * different questions and fail differently — this one collects objects nothing names,
   * that one deletes whole events a host asked to expire — and a shared outcome type
   * would make both harder to read. They share the operator's one dial.
   */
  //
  // **And not at all under a root it is not safe to delete under.** The boot sweep only
  // ever targets two named directories; this one deletes objects it decides are orphaned,
  // anywhere under the root — so it is the higher-risk deleter of the two, and gets the
  // same guard.
  const mediaReconciliation =
    config.retention.sweepIntervalMs === null || isTooDangerousToSweep(realMediaRoot)
      ? null
      : createMediaSweeper({
          sweep: usecases.sweepOrphanedMedia,
          logger,
          clock: adapters.clock,
          intervalMs: config.retention.sweepIntervalMs,
          // Half an interval behind the purge, so the routine case is not the two of them
          // walking and deleting the same tree at once.
          firstDelayMs: Math.max(1, Math.floor(config.retention.sweepIntervalMs / 2)),
        })

  if (mediaReconciliation === null) {
    logger.info('automatic media reconciliation is off', {
      detail:
        config.retention.sweepIntervalMs === null
          ? 'orphaned media is collected only when the purge command is run, which also ' +
            'sweeps: `npm run purge`, or `node dist/ops/scripts/purge.js` in the image'
          : 'MEDIA_ROOT is not a directory of its own, so nothing here will delete under it',
    })
  }

  /**
   * Reservations, on their own short cadence.
   *
   * Not on the retention dial and not optional: a stranded reservation charges its event
   * for bytes that do not exist, holds one of `MAX_QUEUED_CLIPS` slots and locks its
   * digest against the guest own retry, so an installation that switched this off would
   * simply be broken. The interval is the timeout itself, which makes the worst case two
   * windows rather than an evening.
   */
  const reservationReaper = createReservationReaper({
    // One timer for both queues: a stranded clip reservation and a stranded voice reservation hold
    // the same three things, on the same five-minute window (spec 25, rule 2).
    reap: async () => {
      // Independent passes: a persistent fault in one queue must not starve the other. The clip
      // fault is rethrown after the voice pass so the guarded job still logs it.
      let clips: Awaited<ReturnType<typeof usecases.reapStaleReservations>> | null = null
      let clipFault: unknown = null
      try {
        clips = await usecases.reapStaleReservations()
      } catch (error) {
        clipFault = error
      }
      const voices = await usecases.reapStaleVoiceReservations()
      if (clips === null) throw clipFault
      return { reaped: clips.reaped + voices.reserved + voices.failed }
    },
    logger,
    clock: adapters.clock,
    intervalMs: CLIP_RESERVATION_TIMEOUT_MS,
  })

  /** The planner's statistics, once a day: see `dbOptimizer.ts`. */
  const dbOptimizer = createDbOptimizer({
    optimize: () => optimizeDatabase(db, logger),
    logger,
    clock: adapters.clock,
  })

  /** One sample of the box a minute, for the operator's server monitor: see `serverSampler.ts`. */
  const serverSampler = createServerSampler({
    sample: () => usecases.recordServerSample(),
    logger,
    clock: adapters.clock,
  })

  // -------------------------------------------------------------- scheduling --

  /**
   * The same arrangement for "opens at 18:00, closes at 02:00": on by default, because
   * a scheduled opening that nothing opens is worse than no field at all.
   */
  const schedule =
    config.schedule.sweepIntervalMs === null
      ? null
      : createScheduleSweeper({
          apply: usecases.applyEventSchedules,
          logger,
          clock: adapters.clock,
          intervalMs: config.schedule.sweepIntervalMs,
        })

  if (schedule === null) {
    // Info, not a warning: it is a configured choice, and it is the default under
    // NODE_ENV=test. An operator reading a boot log still has to be able to see that
    // nothing in this process will ever act on a scheduled opening or closing.
    logger.info('automatic scheduled open and close is off', {
      detail: 'an event opens and closes only when a host presses the button',
    })
  }

  /**
   * The rehearsal's erasure (spec 38, ADR 0022): no environment variable, because a rehearsal's
   * photograph is never kept and nobody may choose to keep it.
   */
  const testSessions = createTestSessionSweeper({
    sweep: usecases.sweepTestSessions,
    logger,
    clock: adapters.clock,
  })

  /** The book's crop point of older photographs (spec 53, P2): outside every request. */
  const autoFocals = createAutoFocalBackfill({
    backfill: usecases.backfillAutoFocals,
    logger,
    clock: adapters.clock,
  })

  // ------------------------------------------------------- browser notifications --

  // Only with the three VAPID variables (spec 30, lot 4): without them there is no sender, no listener and
  // no connection to any push service.
  const pushNotifier =
    config.push === null
      ? null
      : createPushNotifier({
          bus: adapters.bus,
          events: adapters.events,
          memberships: adapters.memberships,
          subscriptions: adapters.pushSubscriptions,
          sender: createHttpPushSender({
            keys: {
              publicKey: config.push.publicKey,
              privateKey: config.push.privateKey,
              subject: config.push.subject,
            },
            allowedHosts: config.push.allowedHosts,
            now: () => adapters.clock.now(),
            logger,
          }),
          clock: adapters.clock,
          logger,
        })

  // ------------------------------------------------------------ transcoding --

  /**
   * Always built, even with no encoder on the box.
   *
   * A worker that did not run would leave every queued clip `queued` forever — charged
   * to the event's quota, invisible to the guest who sent it, and waiting for a
   * capability that will not appear before the next boot. Running it means each job is
   * claimed, refused with `clip.transcoderUnavailable`, and the guest is told; the queue
   * empties instead of silently filling.
   */
  const clipWorker = createClipWorker({
    transcodeNext: usecases.transcodeNextClip,
    recover: usecases.recoverClipJobs,
    transcodeNextReel: usecases.transcodeNextReel,
    recoverReels: usecases.recoverReels,
    transcodeNextVoice: usecases.transcodeNextVoice,
    recoverVoices: usecases.recoverVoiceJobs,
    bus,
    logger,
    clock: adapters.clock,
    intervalMs: CLIP_WORKER_INTERVAL_MS,
  })

  // The poller and the worker exist only with a bot (spec 27): without one nothing here is composed or started.
  let telegram: TelegramBringUp | null = null
  if (telegramApi !== null && config.channels.telegram !== null) {
    const telegramCeiling = config.channels.telegram.maxFileBytes
    const channelUseCases = channelWorkerUseCases(adapters, usecases, {
      publicUrl: config.publicUrl,
      mediaPerMinute: config.rateLimits.uploadPerMinute,
      maxQueuedPerEvent: config.channels.maxQueuedPerEvent,
      maxPhotoBytes: Math.min(config.uploads.maxBytes, telegramCeiling),
      maxVideoBytes: Math.min(config.clips.maxBytes, telegramCeiling),
      maxClipMs: config.clips.maxDurationMs,
    })
    const channelWorker = createChannelWorker({
      drainOne: channelUseCases.drainChannelMedia,
      recover: channelUseCases.recoverChannelJobs,
      sweep: channelUseCases.sweepChannelJobs,
      bus,
      logger,
      clock: adapters.clock,
      intervalMs: CHANNEL_WORKER_INTERVAL_MS,
    })
    telegram = createTelegramBringUp({
      api: telegramApi,
      // The number before the colon of the token: not a secret, and all that tells one bot's cursor from another's.
      botId: config.channels.telegram.botToken.split(':')[0] ?? '',
      channels: messagingChannels,
      createPoller: (inbox) =>
        createChannelPoller({
          inbox,
          receive: channelUseCases.receiveChannelMessage,
          cursors: adapters.channelCursors,
          logger,
        }),
      startWorker: () => channelWorker.start(),
      stopWorker: () => channelWorker.stop(),
      logger,
    })
  }

  // ------------------------------------------------------------ photo books --

  // Spec 04. Built only when the function is on: a box that switched it off pays for nothing.
  const bookUseCases = config.books.enabled
    ? bookWorkerUseCases(adapters, {
        renderer: createPdfBookRenderer({}),
        policy: {
          maxPhotos: config.books.maxPhotos,
          maxBytes: config.books.maxBytes,
          maxPrintBytes: config.books.printMaxBytes,
          maxMessages: config.books.maxMessages,
          ttlDays: config.books.ttlDays,
          maxTotalBytes: config.books.maxTotalBytes,
          maxWaitMs: config.books.maxWaitMs,
          capNoticeDays: config.retention.capNoticeDays,
        },
        diskHasRoom: async () => (await diskSpaceReport()).sufficient,
        onFinished: usecases.jobNotice.notify,
      })
    : null
  const albumBookWorker: AlbumBookWorker | null =
    bookUseCases === null
      ? null
      : createAlbumBookWorker({
          buildNext: bookUseCases.buildNextAlbumBook,
          recover: bookUseCases.recoverAlbumBooks,
          sweep: bookUseCases.sweepAlbumBooks,
          bus,
          logger,
          clock: adapters.clock,
          intervalMs: CLIP_WORKER_INTERVAL_MS,
        })

  // ----------------------------------------------------- the verified archive --

  // Spec 22. Built only when the function is on: a box that switched it off pays for nothing, and
  // the streamed download, the deletion date and the purge do not depend on it.
  const exportUseCases = config.exports.enabled
    ? exportWorkerUseCases(adapters, {
        policy: {
          maxBytes: config.exports.maxBytes,
          ttlDays: config.exports.ttlDays,
          maxTotalBytes: config.exports.maxTotalBytes,
          // Shared with the book, which waits behind the same video transcodes for the same core.
          maxWaitMs: config.books.maxWaitMs,
          capNoticeDays: config.retention.capNoticeDays,
          minFreeDiskBytes: config.storage.minFreeDiskBytes,
        },
        freeDiskBytes,
        onFinished: usecases.jobNotice.notify,
      })
    : null
  const albumExportWorker: AlbumExportWorker | null =
    exportUseCases === null
      ? null
      : createAlbumExportWorker({
          buildNext: exportUseCases.buildNextAlbumExport,
          recover: exportUseCases.recoverAlbumExports,
          sweep: exportUseCases.sweepAlbumExports,
          bus,
          logger,
          clock: adapters.clock,
          intervalMs: CLIP_WORKER_INTERVAL_MS,
        })

  // ------------------------------------------------------------- first run --

  await bootstrapFirstOwner(config, usecases, logger)

  // ------------------------------------------------------------------ http --

  // The one piece of mutable state a shutdown and a readiness probe share. A plain
  // object rather than a module-level flag, because `createContainer` can run more than
  // once in a process (every HTTP test that builds a harness does), and a module-level
  // flag would leak a shutdown from one container into another's readiness.
  const shutdownState = { shuttingDown: false }
  const readiness = {
    markShuttingDown: (): void => {
      shutdownState.shuttingDown = true
    },
  }

  const httpConfig: HttpConfig = {
    isProduction: config.isProduction,
    publicUrl: config.publicUrl,
    trustProxyHops: config.trustProxyHops,
    sessionSecret: config.secrets.session,
    secureCookie: config.session.secureCookie,
    e2eHooks: config.e2eHooks,
    siteAdmin: config.siteAdmin,
    signup: { mode: config.signup.mode, rateLimitPerHour: config.signup.rateLimitPerHour },
    hostMailNotices: config.hostMail.notices === 'on',
    guestMails: config.guestMail.mails === 'on',
    hostFeedback: config.hostFeedback.enabled,
    eventSlugs: { custom: config.events.allowCustomSlugs, suffix: config.events.slugSuffix },
    newClientCeilings: config.newClientCeilings,
    secondFactor: {
      available: config.mfa.encryptionKey !== null,
      requiredForOperators: config.mfa.requireOperatorSecondFactor,
    },
    accessLog: {
      enabled: true,
      level: config.logLevel,
      pretty: !config.isProduction,
      ...instanceBindings,
    },
    storage: { minFreeDiskBytes: config.storage.minFreeDiskBytes, diskSpacePaths },
    uploads: {
      maxBytes: config.uploads.maxBytes,
      maxFiles: config.uploads.maxFiles,
      maxConcurrentRequests: config.uploads.maxConcurrentRequests,
      maxConcurrentRequestsPerEvent: config.uploads.maxConcurrentRequestsPerEvent,
      maxConcurrentClipRequests: config.uploads.maxConcurrentClipRequests,
      maxConcurrentClipRequestsPerEvent: config.uploads.maxConcurrentClipRequestsPerEvent,
      maxQueuedPhotoRequests: config.uploads.maxQueuedPhotoRequests,
      bodyTimeoutMs: config.uploads.bodyTimeoutMs,
    },
    clips: {
      maxBytes: config.clips.maxBytes,
      maxSeconds: Math.floor(config.clips.maxDurationMs / 1000),
      supported: ffmpeg !== null,
      uploadTempDir: clipUploadTempDir(mediaRoot),
    },
    voice: {
      maxBytes: config.voice.maxBytes,
      // The same directory a clip stages in: emptied at boot, under the volume the operator gave.
      uploadTempDir: clipUploadTempDir(mediaRoot),
    },
    rateLimits: config.rateLimits,
    realtime: {
      maxStreamsPerClient: config.realtime.maxStreamsPerClient,
      maxStreamsTotal: config.realtime.maxStreamsTotal,
    },
  }

  // The one gate's queue, as a plain read: the upload route refuses at its bound, and the forced
  // shutdown says how many were still waiting.
  const photoQueueDepth = (): number => adapters.photoProcessingGate.waiting()

  const httpDeps: HttpDeps = {
    trustedDeviceSigner: createTrustedDeviceSigner(config.secrets.session),
    clock: adapters.clock,
    logger,
    bus: adapters.bus,
    events: adapters.events,
    memberships: adapters.memberships,
    // Narrowed by `HttpDeps` to `siteRoleFor` and `authStateFor`: the whole adapter is
    // passed, and the HTTP layer can still only ask who operates the box and what
    // authorization reads about the account behind a session. Never a password hash, a
    // rename or a delete.
    users: adapters.users,
    // Narrowed by `HttpDeps` to `find`: whether an account has an authenticator, and nothing
    // of what it holds.
    secondFactors: adapters.secondFactors,
    // Narrowed by `HttpDeps` to `seenBy`: the one read `GET /api/auth/me` makes.
    tours: adapters.tours,
    // Narrowed by `HttpDeps` to `findTestSession`: whether a rehearsal is open (spec 38).
    preparation: adapters.preparation,
    authenticateGuest: usecases.authenticateGuest,
    // Narrowed by `HttpDeps` to the one fact the HTTP layer publishes.
    mailer,
    diskSpaceChecker: statfsDiskSpaceChecker,
    // Read only: how many photograph requests wait at the one gate, `HttpDeps` hands nothing more.
    photoQueueDepth,
    stagedUploads: fsStagedUploadStore,
    config: httpConfig,
  }

  const presenter: PresenterContext = {
    publicUrl: config.publicUrl,
    uploadLimits: { maxBytes: config.uploads.maxBytes, maxFiles: config.uploads.maxFiles },
    clipLimits: {
      maxBytes: config.clips.maxBytes,
      // Floor, never round: the guest surface refuses on this number, and
      // `clipFile.ts` is explicit that a client copy of a server rule may be stricter
      // and useless but never looser and misleading. A 15 500 ms cap rounded up to 16 s
      // is a client that waves through a clip the domain refuses.
      maxSeconds: Math.floor(config.clips.maxDurationMs / 1000),
      supported: ffmpeg !== null,
    },
  }

  // The built web app, when there is one. Absent during `npm run dev:api`, where Vite
  // serves the frontend and proxies /api here.
  const clientDir = resolve(process.cwd(), 'dist/client')
  const hasClient = existsSync(clientDir)
  if (!hasClient && config.isProduction) {
    logger.warn('no built web app found; serving the API only', { clientDir })
  }

  const app = buildServer({
    deps: httpDeps,
    streamHub,
    httpMetrics: serverMonitor.http,
    onUploadGauges: (gauges) => liveLoad.bindUploads(gauges),
    usecases,
    sessionStore,
    presenter,
    health: {
      version,
      startedAt: adapters.clock.now(),
      now: () => adapters.clock.now(),
      databaseReady: async () => {
        // One trivial statement. Readiness must prove the handle answers, not exercise
        // the schema.
        db.prepare('SELECT 1').get()
        return true
      },
      mediaWritable: async () => probeWritable(mediaRoot),
      // The boot answer, handed back unchanged. Never a fresh probe: starting a
      // subprocess on a readiness path is how a probe becomes the thing that takes a
      // box down.
      videoTranscoding: () => (ffmpeg === null ? 'unavailable' : 'ok'),
      isShuttingDown: () => shutdownState.shuttingDown,
      // **Reported, never acted on** (G3-06 / P4-10) — the same posture as
      // `videoTranscoding` just above, and for the matching reason: an upload refused
      // for lack of disk space is a refusal of that request, not a state of the
      // service, so a tight margin must never flip `/api/ready` to 503 and take a whole
      // venue's wall out of service over headroom one guest's upload already answers
      // for on its own.
      diskSpace: diskSpaceReport,
    },
    // The source AGPL section 13 obliges this box to offer, for the version that is running.
    // Resolved here, once, because the HTTP layer may not import the config module or the
    // manifest reader — and from the same `version` as `health` above, so the two
    // endpoints cannot name different builds.
    about: {
      version,
      sourceUrl: resolveSourceUrl(version, config.source),
      // Every one `null` on a box that set nothing, which `/api/about` then leaves out
      // altogether: a self-hosted instance says nothing about money (roadmap G4-02), and
      // names nobody and links to nothing (roadmap G2-17).
      operator:
        config.operator.name === null
          ? null
          : { name: config.operator.name, contactEmail: config.operator.contactEmail },
      links: {
        donate: config.support.donationUrl,
        budget: config.support.budgetUrl,
        terms: config.operator.termsUrl,
        privacy: config.operator.privacyUrl,
        legalNotice: config.operator.legalNoticeUrl,
        support: config.operator.supportUrl,
        report: config.operator.reportUrl,
      },
    },
    ...(hasClient ? { clientDir } : {}),
  })

  return {
    app,
    logger,
    usecases,
    mailer,
    db,
    retention,
    mediaReconciliation,
    reservationReaper,
    dbOptimizer,
    serverSampler,
    schedule,
    testSessions,
    autoFocals,
    clipWorker,
    telegram,
    voiceAvailable: audioTranscoder.available(),
    albumBookWorker,
    albumExportWorker,
    pushNotifier,
    readiness,
    streamHub,
    photoQueueDepth,
    mailIdle: async () => {
      await Promise.all([
        usecases.guestMail.idle(),
        usecases.guestRecover.idle(),
        usecases.guestCancel.idle(),
        usecases.guestAlbum.idle(),
      ])
    },
    dispose: async () => {
      // First: a sweep that started after the database was closed would log a failure
      // for every expired event and delete none of them. An already-running one is
      // abandoned rather than awaited — see the reasoning in `retentionSweeper.stop`.
      retention?.stop()
      mediaReconciliation?.stop()
      reservationReaper.stop()
      dbOptimizer.stop()
      serverSampler.stop()
      serverProbe.stop()
      schedule?.stop()
      testSessions.stop()
      autoFocals.stop()
      clipWorker.stop()
      // The open long poll is aborted here, so the process is not held open by a request to Telegram.
      telegram?.stop()
      albumBookWorker?.stop()
      albumExportWorker?.stop()
      pushNotifier?.stop()
      // **Then the encoder itself.** `stop()` above abandons the drain, which leaves the
      // ffmpeg process it started running: a container stop orphans a child rather than
      // stopping it, so a new container would start the same job while the old encoder
      // holds a core for the rest of the evening.
      ffmpeg?.close()
      audioFfmpeg?.close()
      reelFfmpeg?.close()
      sessionStore.close()
      bus.close()
      // Last, and synchronous: it checkpoints the WAL so the `.sqlite` file is
      // self-contained. A host who copies it to a USB stick after the party should get
      // the whole album, not a file missing everything still in `-wal`.
      closeDatabase(db, config.storage.sqliteShutdownCheckpoint, { logger })
    },
  }
}

/**
 * Actually writes and removes a file.
 *
 * `access(W_OK)` is not enough: a read-only bind mount, a full disk and an
 * `fs.readonly` container all report the directory as writable and then fail on the
 * first upload. A container whose media root has gone read-only should be taken out of
 * service, which is what this answer drives.
 */
const probeWritable = async (root: string): Promise<boolean> => {
  const probe = resolve(root, `.readiness-${randomUUID()}`)
  try {
    await access(root, constants.W_OK)
    await writeFile(probe, '')
    return true
  } catch {
    return false
  } finally {
    await rm(probe, { force: true }).catch(() => {
      // A leaked probe file is swept by the next successful check; failing readiness
      // over the cleanup would be worse than the leak.
    })
  }
}

/**
 * Creates the first owner on an empty database, from configuration.
 *
 * This replaces 1.0's hardcoded `admin` / `password` account, whose bcrypt hash was a
 * literal in `src/database.ts` and which `initDatabase()` re-inserted on every boot —
 * so an operator who changed the password got it back at the next restart.
 *
 * A failure is logged and not fatal: an operator who mistypes the bootstrap password
 * should get a clear message and a running server they can fix, not a boot loop.
 */
const bootstrapFirstOwner = async (
  config: AppConfig,
  usecases: UseCases,
  logger: Logger,
): Promise<void> => {
  const { ownerEmail, ownerPassword } = config.bootstrap
  if (ownerEmail === null || ownerPassword === null) return

  const result = await usecases.bootstrapOwner({
    email: ownerEmail,
    password: ownerPassword,
    // No name from configuration: the account is the operator's own, and they can set
    // one from the app. Inventing "Admin" here would be a label nobody chose.
    displayName: null,
  })
  if (!result.ok) {
    logger.error('could not create the first owner account', { code: result.error.code })
    return
  }
  if (result.value.created) {
    logger.info('created the first owner account', { email: ownerEmail })
  }
}
