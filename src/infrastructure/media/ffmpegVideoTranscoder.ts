import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import type {
  ClipContainer,
  ClipProbe,
  TranscodeSpec,
  TranscodedClip,
  VideoTranscoder,
} from '../../application/ports/videoTranscoder'
import { Dimensions } from '../../domain/photos/dimensions'
import { DomainError } from '../../domain/shared/errors'
import { err, ok, type Result } from '../../domain/shared/result'
import { detectVideoContainer } from './magicBytes'
import { createChildRunner } from './childRunner'
import type { RunningProcess, RunProcessOptions, RunResult } from './runProcess'
import type { FfmpegPaths } from './ffmpegBinaries'

/**
 * The video pipeline: **identify, probe, re-encode, cut a poster** — and every argument
 * below is there because leaving it out is a defect somebody has already shipped.
 *
 * ## The argument list, and why each part of it
 *
 * ```
 * -nostdin -hide_banner -loglevel error -y
 * -progress pipe:1 -nostats
 * -protocol_whitelist file
 * -f <pinned demuxer>
 * -i file:<scratch in>
 * -t <cap seconds>
 * -map 0:v:0 -map 0:a:0?
 * -dn -sn -map_metadata -1 -map_chapters -1
 * -vf [fps=60,]scale=<w>:<h>,format=yuv420p
 * -c:v libx264 -profile:v high -level 4.0 -preset veryfast -crf 23 -threads <cores-1> -pix_fmt yuv420p
 * -c:a aac -b:a 128k -ac 2 -ar 48000
 * -movflags +faststart -fs <cap bytes> -f mp4 file:<scratch out>
 * ```
 *
 * - **`-pix_fmt yuv420p` *and* `format=yuv420p` at the end of the filter chain.** An
 *   iPhone in High Efficiency records 10-bit HEVC. Without both, `libx264` happily emits
 *   High 10 — which transcodes without error, passes every check this codebase can make,
 *   and renders as a black rectangle on the projector because no browser decodes it.
 * - **The scale is computed here, not written as a filter expression.** `scale=-2:720`
 *   would do the arithmetic in ffmpeg, and `scale=-1:720` produces an odd width that
 *   `yuv420p` cannot represent at all. Computing both edges in TypeScript
 *   (`Dimensions.scaleToFit().evenEdges()`) makes the number testable and keeps commas
 *   out of a filter graph, where a comma is a separator and escaping is its own trap.
 * - **`-map 0:a:0?` with the question mark.** Plenty of clips have no audio track — a
 *   muted phone, a screen recording — and without the `?` ffmpeg fails outright.
 * - **`-dn -sn` beside `-map_metadata -1`.** Stripping metadata does **not** remove
 *   streams. An iPhone writes a `mebx` timed-metadata track carrying per-frame gyroscope
 *   data and sometimes location, with a `tmcd` timecode track beside it; both survive a
 *   metadata strip, neither is visible in a player, and both would be handed out in the
 *   host's ZIP export.
 * - **Never `-c copy`.** It is roughly fifty times cheaper and it is the first
 *   optimisation anyone proposes. It is also the one that undoes the whole control:
 *   `free`, `skip` and `udta` boxes and the `moov/meta` atom survive a remux, so both a
 *   polyglot payload and the GPS of a guest's home come through intact. The stored bytes
 *   are always this pipeline's output, exactly as they are for a photograph.
 * - **`-protocol_whitelist file`, `file:` on both paths, and a pinned input demuxer.**
 *   A crafted Matroska or a playlist otherwise makes ffmpeg open network URLs on the
 *   server's behalf — SSRF, from a guest upload. Pinning `-f` also stops content
 *   sniffing from choosing a demuxer the signature check did not authorise.
 * - **`-t` and `-fs`.** The duration cap is applied to the probed header *and* here,
 *   because a header is a claim; `-fs` bounds the output size whatever the input does.
 * - **`-movflags +faststart`** rewrites the `moov` atom to the front so a browser can
 *   start playing before the file has finished downloading. It is a second pass over the
 *   finished file, so the output must be **seekable** — a pipe cannot be. An mp4 input
 *   commonly has its own `moov` at the end, so neither side can be a pipe, which is why
 *   this adapter writes scratch files at all and why every exit path removes them.
 *
 * ## The poster
 *
 * Cut from the **output**, not from the source. By then the bytes have been through the
 * pipeline once, so the frame extractor is pointed at a file this process wrote rather
 * than at a stranger's container — and the frame it produces is already upright, already
 * 8-bit, already stripped. It is taken a second in (or at the midpoint of a shorter
 * clip) rather than at zero, because the first frame of a phone recording is very often
 * black.
 *
 * **An HDR source** (HLG or PQ in BT.2020, what a recent phone records by default) still
 * carries HDR values in the output, and a JPEG is read as sRGB, so writing them as they are
 * gives a grey, washed out picture. The poster pass tone-maps them (see
 * {@link HDR_TO_SRGB}). A build that cannot (no `zscale`, or a combination it refuses)
 * gets the plain pass instead: a dull poster is better than a refused clip. An SDR source
 * goes through the plain pass only, with the arguments it always had.
 *
 * The clip itself is not converted: it keeps its HDR tags for the player to interpret.
 * Converting every frame in floating point roughly doubles the encode time, which a small
 * box cannot spare.
 */

/** Every exit path removes this. It is under MEDIA_ROOT, never `os.tmpdir()`. */
const SCRATCH_PREFIX = 'clip-'

const DEFAULT_TIMEOUT_MS = 120_000
const DEFAULT_STALL_MS = 30_000
const PROBE_TIMEOUT_MS = 20_000

/**
 * How much of ffprobe's JSON to keep. Generous, and bounded.
 *
 * A phone's clip is a few kilobytes of it; a container with hundreds of declared streams
 * is the case this ceiling exists for, and anything past it is reported as truncated so
 * the caller refuses rather than parses half a document.
 */
const PROBE_STDOUT_BYTES = 4 * 1024 * 1024

/**
 * The bounds on how far into a **guest's** container the demuxer will read looking for
 * streams. **Two options, two units, so two constants**: `-probesize` is in bytes and
 * `-analyzeduration` is in microseconds (ffmpeg's defaults are 5 MB and 5 s). One constant
 * named in bytes used to feed both, so tuning "the bytes" silently retuned the duration.
 *
 * They are on both commands that open guest bytes — the probe and the encode — and on
 * neither by accident: without it a crafted header can make the encoder read the whole
 * file before it decodes a frame, which is work the timeout eventually stops rather than
 * work anything refuses.
 *
 * It is an **input** option, so it goes before that command's `-i`; after it, ffmpeg
 * takes it as a global and it silently applies to nothing. The poster pass is the one
 * ffmpeg call that does not carry it, because it reads our own re-encoded output rather
 * than anything a guest wrote.
 */
const INPUT_PROBE_BYTES = '10000000'

/** `-analyzeduration`, in **microseconds**: ten seconds. See {@link INPUT_PROBE_BYTES}. */
const INPUT_ANALYZE_MICROSECONDS = '10000000'

/**
 * The most frames per second the **output** carries (BUG-09). Encoder work is
 * `duration x frame rate`; duration and pixels were capped and the rate was not, so a
 * clip declaring thousands of frames a second made the encoder run to the wall clock. A
 * source at or under this keeps its own rate: the `fps` filter is added only when the
 * source is declared above it, because the filter also *duplicates* frames up to the
 * target, which a 15 fps clip must not pay for. A source that declares no rate (WebM from
 * a browser recorder) gets `-fpsmax` instead, an output option that only ever drops.
 */
export const OUTPUT_MAX_FPS = 60

/**
 * The highest declared frame rate the probe accepts. Slow motion is real (phones record
 * 240, some cameras 960); a rate beyond this is a crafted header, answered `clip.corrupt`,
 * which is permanent, so it is neither encoded nor retried. Decoding is still
 * `duration x rate` frames even when the output is capped, hence a bound at the door too.
 */
export const INPUT_MAX_FPS = 1_000

/** The demuxer each signature pins the input to. Never content sniffing. */
const DEMUXER: Readonly<Record<ClipContainer, string>> = {
  mp4: 'mov,mp4,m4a,3gp,3g2,mj2',
  matroska: 'matroska,webm',
}

/**
 * ffprobe's JSON, parsed rather than trusted.
 *
 * This is stdout from a process that was pointed at a guest's file, so it is a boundary
 * input in exactly the sense CLAUDE.md means — parsed with zod like `req.body`, and not
 * because ffprobe is expected to lie but because the shape genuinely varies between
 * builds and a missing key read as `undefined` is how a duration becomes `NaN` three
 * call sites away.
 */
const numeric = z.union([z.number(), z.string()]).transform((value) => Number(value))

const sideDataSchema = z.object({
  side_data_type: z.string().optional(),
  rotation: numeric.optional(),
})

const streamSchema = z.object({
  codec_type: z.string().optional(),
  width: numeric.optional(),
  height: numeric.optional(),
  duration: numeric.optional(),
  avg_frame_rate: z.string().optional(),
  color_transfer: z.string().optional(),
  color_primaries: z.string().optional(),
  side_data_list: z.array(sideDataSchema).optional(),
  tags: z.record(z.string(), z.unknown()).optional(),
})

export const probeSchema = z.object({
  streams: z.array(streamSchema).default([]),
  format: z.object({ duration: numeric.optional() }).optional(),
})

type ProbedStream = z.infer<typeof streamSchema>
type ProbedFile = z.infer<typeof probeSchema>

/**
 * How long the clip is, in seconds, from the two places ffprobe may say so.
 *
 * **The first duration that is a number, not the first that is present.** `??` falls
 * through on `null` and `undefined`, and `NaN` is neither — while the schema above maps
 * ffprobe's literal `"N/A"` to exactly that. So a container declaring a duration it does
 * not know shadowed a perfectly good per-stream one, `durationMs` came out `NaN`, and
 * `ClipDuration` refused the clip as durationless.
 *
 * That is a guest path rather than a corner: WebM from `MediaRecorder` — a guest who
 * recorded in the browser — routinely carries no top-level duration, and a stream copy or
 * an interrupted write leaves the same shape in an MP4.
 *
 * Exported because the shape that breaks it is one no synthetic clip generated on a
 * healthy box produces on demand, and the rule deserves a fixture rather than a muxer's
 * mood. `NaN` when neither source knows, which is what the caller refuses on.
 */
export const durationSecondsOf = (probe: ProbedFile, video: ProbedStream): number =>
  [probe.format?.duration, video.duration].find((value) => Number.isFinite(value)) ?? Number.NaN

/**
 * The rotation the container asks a player to apply, in degrees.
 *
 * **This is CLAUDE.md trap 2 in a new costume.** `streams[].width` and `height` are
 * *pre-rotation*: a phone records 1920x1080 frames and writes a display matrix saying
 * "turn this ninety degrees". A gate written off the raw fields judges a portrait clip
 * as landscape and scales it against the wrong axis, producing a letterboxed sliver on
 * the projector.
 *
 * Two spellings, because ffprobe has moved: modern builds report a `Display Matrix` entry
 * in `side_data_list`, older ones a `rotate` tag on the stream. Both are read, and the
 * ring-3 suite asserts the result against a real clip carrying a rotation matrix rather
 * than trusting this comment.
 */
const rotationOf = (stream: ProbedStream): number => {
  const matrix = stream.side_data_list?.find((entry) => entry.rotation !== undefined)
  if (matrix?.rotation !== undefined) return Math.abs(Math.round(matrix.rotation)) % 360

  const tag = stream.tags?.['rotate']
  const parsed = Number(typeof tag === 'string' || typeof tag === 'number' ? tag : Number.NaN)
  return Number.isFinite(parsed) ? Math.abs(Math.round(parsed)) % 360 : 0
}

/**
 * ffprobe's `avg_frame_rate` (`30000/1001`) as a number; `null` for `0/0`, absent or garbage.
 * The average rather than `r_frame_rate`: a WebM from `MediaRecorder` reports a 1000 fps
 * timebase there, and refusing it would refuse every browser recording.
 */
export const frameRateOf = (stream: ProbedStream): number | null => {
  const [numerator, denominator] = (stream.avg_frame_rate ?? '').split('/').map(Number)
  if (numerator === undefined || denominator === undefined) return null
  const rate = numerator / denominator
  return Number.isFinite(rate) && rate > 0 ? rate : null
}

/** The two HDR transfer curves a phone or a camera records, by ffprobe's names. */
export type HdrTransfer = 'arib-std-b67' | 'smpte2084'

/**
 * Which HDR curve the source declares, or `null` for anything that is not HDR in BT.2020.
 * Undeclared primaries count as BT.2020, which both curves are defined on; declared other
 * primaries are left alone rather than guessed at.
 */
export const hdrTransferOf = (stream: ProbedStream): HdrTransfer | null => {
  const { color_transfer: transfer, color_primaries: primaries = 'bt2020' } = stream
  if (primaries !== 'bt2020' && primaries !== 'unknown') return null
  return transfer === 'arib-std-b67' || transfer === 'smpte2084' ? transfer : null
}

/**
 * HDR in BT.2020 to sRGB, for one frame.
 *
 * - `setparams`: the input's colours are stated rather than read from the frame, so the
 *   result does not depend on which tags the encoder kept. `zscale`'s own input options
 *   are not enough: on an untagged frame it answers "no path between colorspaces".
 * - `npl=203`: the level HDR puts its reference white at (ITU-R BT.2408) becomes white.
 * - `mobius`: unchanged below 90 % of white, and highlights up to 1000 nits (`peak`,
 *   1000 / 203) are rolled off above it instead of clipped.
 * - The scale comes **after**, in RGB: `zscale` refuses the odd edges a poster may have.
 */
const HDR_TO_SRGB = (transfer: HdrTransfer): readonly string[] => [
  `setparams=color_primaries=bt2020:color_trc=${transfer}:colorspace=bt2020nc`,
  'zscale=t=linear:npl=203',
  'format=gbrpf32le',
  'zscale=p=bt709',
  'tonemap=tonemap=mobius:param=0.9:desat=0:peak=4.9',
  'zscale=t=iec61966-2-1:r=pc',
  'format=gbrp',
]

export interface PosterRequest {
  /** The re-encoded clip, never the guest's file. */
  readonly ffmpegInput: string
  readonly output: string
  readonly atMs: number
  readonly size: Dimensions
  /** `null` for an SDR source. */
  readonly hdr: HdrTransfer | null
}

/** The whole argument list of the poster pass, pure so the test can read it. */
export const buildPosterArgs = (request: PosterRequest): string[] => {
  const scale = `scale=${request.size.width}:${request.size.height}`
  return [
    '-nostdin',
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-protocol_whitelist',
    'file',
    '-f',
    DEMUXER.mp4,
    '-ss',
    (request.atMs / 1000).toFixed(3),
    '-i',
    `file:${request.ffmpegInput}`,
    '-frames:v',
    '1',
    '-vf',
    request.hdr === null
      ? scale
      : // A JPEG is read with the BT.601 matrix, not the source's BT.2020 one, which would
        // shift saturated colours. 4:2:0, or the encoder keeps 4:4:4 at twice the weight.
        [...HDR_TO_SRGB(request.hdr), `${scale}:out_color_matrix=bt601`, 'format=yuvj420p'].join(','),
    '-an',
    '-dn',
    '-sn',
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
    '-q:v',
    '4',
    '-f',
    'image2',
    `file:${request.output}`,
  ]
}

const isQuarterTurn = (rotation: number): boolean => rotation === 90 || rotation === 270

interface ProbedClip {
  readonly clip: ClipProbe
  /** `null` when the container declares no usable average rate. */
  readonly frameRate: number | null
  /** `null` for an SDR source. */
  readonly hdr: HdrTransfer | null
}

export interface FfmpegTranscoderOptions {
  readonly paths: FfmpegPaths
  /**
   * Where scratch files go. **Under `MEDIA_ROOT`, never `os.tmpdir()`**: `compose.yaml`
   * runs the container `read_only: true` with a small tmpfs charged to the same memory
   * cgroup as the process, so a 60 MB clip written to `/tmp` is 60 MB off the heap
   * budget — and the container has nowhere else to write.
   */
  readonly scratchRoot: string
  /**
   * The whole environment every ffmpeg and ffprobe child this adapter spawns is given
   * (menace T9) — never the server's own. Built once by {@link minimalChildEnv} and
   * forwarded to every call `run` makes below; nothing in this file reads `process.env`.
   */
  readonly env: Readonly<Record<string, string>>
  readonly timeoutMs?: number
  readonly stallMs?: number
  /**
   * How many cores the box has, for the encoder's thread cap. Defaults to
   * `availableParallelism()`, which honours the CPU affinity (and, on current libuv, the
   * cgroup quota) of a container. Injected so a test names the machine.
   */
  readonly cores?: number
  /** A seam for tests only: how a child is started. Production passes nothing. */
  readonly start?: (options: RunProcessOptions) => RunningProcess
}

export interface FfmpegVideoTranscoder extends VideoTranscoder {
  /**
   * Kill every child this adapter still has running.
   *
   * A container stop **orphans** a child rather than stopping it. Without this, a new
   * container starts the same job while the old ffmpeg holds a core for the rest of the
   * evening — and the old one still holds the scratch directory the new one is about to
   * write into.
   */
  close(): void
}

/**
 * How long the output may run: the cap, or the guest's range when that is shorter. The
 * range was judged against the cap at the door; taking the smaller here is the second
 * enforcement, for a spec a caller built by hand.
 */
const outputLimitMs = (spec: TranscodeSpec): number =>
  spec.trim === undefined
    ? spec.maxDurationMs
    : Math.min(spec.maxDurationMs, spec.trim.endMs - spec.trim.startMs)

/**
 * How many threads libx264 may use: every core but one, never fewer than one.
 *
 * An uncapped encoder takes every core for the length of the clip and starves the live
 * wall (its SSE stream and the media requests share the one process). The production box
 * has two vCPUs, so this answers 1 there. It is not a fixed 1 because the server is
 * self-hosted too: on an eight-core machine with raised limits (`MAX_CLIP_SECONDS` up to
 * 120, `CLIP_MAX_HEIGHT` up to 2160) a single thread measured 23 s for a 15 s 2160p clip on a
 * fast desktop core, so a 120 s clip would pass the fixed `DEFAULT_TIMEOUT_MS` and fail where
 * it used to succeed. The production defaults (`MAX_CLIP_SECONDS=15`, `CLIP_MAX_HEIGHT=720`)
 * measured 3.7 s for a 15 s 4K source single-threaded, far below the 120 s timeout.
 */
export const encoderThreads = (cores: number): number =>
  Number.isFinite(cores) ? Math.max(1, Math.floor(cores) - 1) : 1

export interface EncodeRequest {
  readonly ffmpegInput: string
  readonly output: string
  readonly container: ClipContainer
  readonly spec: TranscodeSpec
  readonly target: Dimensions
  /** The source's declared average rate, or `null` when it declares none. */
  readonly frameRate: number | null
  /** The encoder's thread cap: see {@link encoderThreads}. */
  readonly threads: number
}

/**
 * The whole argument list of the re-encode, pure so the test can read it. The comment
 * block at the top of this file is its commentary.
 */
export const buildEncodeArgs = (request: EncodeRequest): string[] => [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      // Progress on stdout is what feeds the stall detector: a wall clock generous
      // enough for a real 4K clip is far too generous for a wedged decoder.
      '-progress',
      'pipe:1',
      '-nostats',
      '-protocol_whitelist',
      'file',
      '-f',
      DEMUXER[request.container],
      // **Before `-i`, or they apply to nothing.** The same bound the probe
      // carries: an input option placed after the input is a global option ffmpeg
      // quietly ignores for this file. The comment on the constant claimed the
      // encoder was bounded too while the argv said otherwise, so the encoder read
      // at ffmpeg's defaults and the stall and wall-clock timeouts were the only
      // thing standing between a crafted header and a full read of a 60 MB file.
      '-analyzeduration',
      INPUT_ANALYZE_MICROSECONDS,
      '-probesize',
      INPUT_PROBE_BYTES,
      // The guest's range (spec 16). **Before `-i`, like the scan bounds above**: as an
      // input option it seeks to the keyframe before the start and decodes forward to it,
      // so the cost is the range's and the first frame is the one asked for. Seconds
      // formatted here, from numbers the use case already validated; nothing the client
      // wrote reaches argv as text.
      ...(request.spec.trim === undefined
        ? []
        : ['-ss', (request.spec.trim.startMs / 1000).toFixed(3)]),
      '-i',
      `file:${request.ffmpegInput}`,
      // The cap, again. The header is a claim by the file.
      '-t',
      (outputLimitMs(request.spec) / 1000).toFixed(3),
      '-map',
      '0:v:0',
      // The `?` is load-bearing: a clip with no audio must not fail outright.
      '-map',
      '0:a:0?',
      // Data and subtitle streams: `-map_metadata` does not remove these, and an
      // iPhone's `mebx` track carries gyroscope and sometimes location data.
      '-dn',
      '-sn',
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-vf',
      // `fps` first, so the frames dropped are dropped before they are scaled. Only when
      // the source is declared above the cap (BUG-09): see OUTPUT_MAX_FPS.
      [
        ...(request.frameRate !== null && request.frameRate > OUTPUT_MAX_FPS
          ? [`fps=${OUTPUT_MAX_FPS}`]
          : []),
        `scale=${request.target.width}:${request.target.height}`,
        'format=yuv420p',
      ].join(','),
      // An unknown rate cannot be judged against the cap, so it is bounded without being
      // changed: `-fpsmax` (ffmpeg 5.1+, which the image and ffmpeg-static both have) drops
      // frames above the cap and never duplicates one.
      ...(request.frameRate === null ? ['-fpsmax', String(OUTPUT_MAX_FPS)] : []),
      '-c:v',
      'libx264',
      '-profile:v',
      'high',
      '-level',
      '4.0',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      // The encoder's threads: every core but one (see `encoderThreads`), so a clip never
      // starves the live wall's SSE and media requests. An output option on purpose (after
      // `-i`): it binds to the encoder. The decoder is left alone: it is bounded by the input
      // caps above, and a single-threaded 4K HEVC decode could run into the stall and
      // wall-clock timeouts.
      '-threads',
      String(request.threads),
      // Both this and `format=yuv420p` above: a 10-bit HEVC source otherwise
      // produces High 10, which no browser decodes.
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ac',
      '2',
      '-ar',
      '48000',
      // Rewrites moov to the front so playback starts before the download does.
      '-movflags',
      '+faststart',
      '-fs',
      String(request.spec.maxOutputBytes),
      '-f',
      'mp4',
      `file:${request.output}`,
    ]

export const createFfmpegVideoTranscoder = ({
  paths,
  scratchRoot,
  env,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  stallMs = DEFAULT_STALL_MS,
  cores = availableParallelism(),
  start,
}: FfmpegTranscoderOptions): FfmpegVideoTranscoder => {
  const children = createChildRunner(env, start)
  const threads = encoderThreads(cores)

  const run = (
    binary: string,
    args: readonly string[],
    /**
     * Every bound the run needs, forwarded whole.
     *
     * It used to be `{ timeoutMs, stallMs }` only, so a caller that carefully asked for a
     * bigger stdout budget had it silently dropped here — which is how ffprobe's answer
     * ended up capped at the 8 KB tail meant for a failure's last line, and an ordinary
     * iPhone clip was answered `clip.corrupt` and destroyed.
     *
     * `env` is taken from this factory's own options instead, and is deliberately not
     * part of what a caller below can override: every child this adapter starts gets the
     * same minimal environment, with no per-call escape hatch back to the server's own.
     */
    bounds: Omit<RunProcessOptions, 'binary' | 'args' | 'env'>,
  ): Promise<RunResult> => children.run(binary, args, bounds)

  /** A scratch directory of its own per call, removed on **every** exit path. */
  const withScratch = async <T>(work: (directory: string) => Promise<T>): Promise<T> => {
    await mkdir(scratchRoot, { recursive: true })
    const directory = await mkdtemp(join(scratchRoot, SCRATCH_PREFIX))
    try {
      return await work(directory)
    } finally {
      // The thing 1.0 leaked. `force` so a run that never created its output is not an
      // error, and `recursive` because the directory holds up to three files.
      await rm(directory, { recursive: true, force: true }).catch(() => {
        // A leaked scratch directory is emptied at the next boot, with the whole of
        // MEDIA_ROOT/.scratch; failing a guest's clip over the cleanup would be worse.
      })
    }
  }

  /**
   * `withScratch`, with the filesystem's failures inside the Result instead of beside it.
   *
   * Every ffmpeg failure in this adapter is a `DomainError` — the port's contract is that
   * a transcode *answers*, because the caller is a queue that counts attempts and words a
   * refusal for a guest. But `mkdtemp`, `writeFile` and `readFile` reject, and those
   * rejections went straight past the contract: a full disk or a read-only remount threw
   * out of the adapter, and the worker's own catch had to guess what had happened.
   *
   * `clip.storageFailed` because that is what it is, and it is transient: a box that has
   * run out of scratch space for one clip may well encode the next one, and the attempt
   * count is what stops it trying for ever. A non-filesystem bug reaching here would be
   * reported as storage too — the reason string carries the truth, and three attempts at
   * a `TypeError` is a cheaper failure than a worker that dies with the row still
   * `running`.
   */
  const onScratch = async <T>(
    work: (directory: string) => Promise<Result<T, DomainError>>,
  ): Promise<Result<T, DomainError>> => {
    try {
      return await withScratch(work)
    } catch (cause) {
      return err(
        DomainError.unexpected('clip.storageFailed', { reason: String(cause).slice(0, 160) }),
      )
    }
  }

  const probeFile = async (
    file: string,
    container: ClipContainer,
  ): Promise<Result<ProbedClip, DomainError>> => {
    const result = await run(
      paths.ffprobe,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        // No `-nostdin` here, unlike the encoder below: `ffprobe` has no such option and
        // answers `Option not found` for it, which arrives as a refusal to read any
        // header at all. It does not need one — `runProcess` gives every child
        // `stdio[0]: 'ignore'`, so there is no stdin to read in the first place.
        //
        // No protocol but the local file, and a demuxer the signature already chose.
        '-protocol_whitelist',
        'file',
        '-f',
        DEMUXER[container],
        // ffprobe is the same demuxer as ffmpeg and at its defaults partially decodes.
        // Bounded so a crafted header cannot make it read the whole file looking for a
        // stream it will never find.
        '-analyzeduration',
        INPUT_ANALYZE_MICROSECONDS,
        '-probesize',
        INPUT_PROBE_BYTES,
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        `file:${file}`,
      ],
      {
        timeoutMs: PROBE_TIMEOUT_MS,
        stallMs: PROBE_TIMEOUT_MS,
        // **ffprobe's stdout is the answer, not a diagnostic tail.** A four-stream
        // iPhone clip's JSON is already 7.9 KB; spatial audio or a display matrix takes
        // it past 8. The default budget is megabytes and bounded, and a document that
        // still does not fit is reported as truncated rather than parsed.
        stdoutBytes: PROBE_STDOUT_BYTES,
      },
    )

    if (!result.ok) {
      if (result.failure === 'spawnFailed') {
        return err(DomainError.unexpected('clip.transcoderUnavailable'))
      }
      if (result.failure === 'cancelled') {
        return err(DomainError.unexpected('clip.transcodeCancelled'))
      }
      if (result.failure === 'timedOut') {
        return err(DomainError.unexpected('clip.transcodeTimedOut'))
      }
      // ffprobe itself refused the file. This is the one answer here that is a verdict
      // **about the bytes**, and the only one classified permanent.
      return err(DomainError.invalid('clip.corrupt', { reason: result.stderr.slice(0, 200) }))
    }

    /**
     * A document we could not read is not a document that is malformed.
     *
     * ffprobe exited zero, so the file was fine; if the JSON does not parse, the fault
     * is ours — a budget too small, a build printing a shape this schema has not been
     * taught. Answering `clip.corrupt` here is what destroyed an ordinary iPhone clip:
     * that code is permanent, so the job went straight to `failed` on attempt one and
     * the staged source was deleted, and re-uploading deduplicated onto the terminal row
     * forever. `clip.probeUnreadable` is transient, so the worst case is three attempts
     * and a refusal the guest can act on.
     */
    if (result.stdoutTruncated) {
      return err(
        DomainError.unexpected('clip.probeUnreadable', { reason: 'the header did not fit' }),
      )
    }

    let parsed: z.infer<typeof probeSchema>
    try {
      parsed = probeSchema.parse(JSON.parse(result.stdout))
    } catch {
      return err(
        DomainError.unexpected('clip.probeUnreadable', { reason: 'ffprobe answered a shape this build does not read' }),
      )
    }

    const video = parsed.streams.find((stream) => stream.codec_type === 'video')
    if (video === undefined) return err(DomainError.invalid('clip.noVideoStream'))

    const { width, height } = video
    if (width === undefined || height === undefined || !Number.isFinite(width) || !Number.isFinite(height)) {
      return err(DomainError.invalid('clip.corrupt', { reason: 'the video stream declares no size' }))
    }

    // Rotation applied here, once, so nothing downstream ever sees the raw fields.
    const rotated = isQuarterTurn(rotationOf(video))
    const dimensions = Dimensions.create(
      Math.round(rotated ? height : width),
      Math.round(rotated ? width : height),
    )
    if (!dimensions.ok) return err(DomainError.invalid('clip.corrupt', { reason: 'impossible size' }))

    const frameRate = frameRateOf(video)
    if (frameRate !== null && frameRate > INPUT_MAX_FPS) {
      return err(DomainError.invalid('clip.corrupt', { reason: 'impossible frame rate' }))
    }

    const seconds = durationSecondsOf(parsed, video)

    return ok({
      frameRate,
      hdr: hdrTransferOf(video),
      clip: {
      container,
      // Not defaulted to zero: `ClipDuration` refuses a duration the container did not
      // declare, and a zero here would be read as a clip of no length rather than as an
      // absent claim.
      durationMs: Number.isFinite(seconds) ? Math.round(seconds * 1000) : Number.NaN,
      dimensions: dimensions.value,
      hasAudio: parsed.streams.some((stream) => stream.codec_type === 'audio'),
      },
    })
  }

  const identify = (bytes: Uint8Array): ClipContainer | null => detectVideoContainer(bytes)

  return {
    // This factory is only ever reached when the capability check found both binaries
    // and a usable libx264; the box with nothing on it gets `nullVideoTranscoder`.
    available: () => true,

    identify,

    probe: async (bytes: Uint8Array): Promise<Result<ClipProbe, DomainError>> => {
      const container = identify(bytes)
      // The signature decides, before a process is started. An unrecognised file never
      // reaches a demuxer at all, which is the same ordering the image path uses.
      if (container === null) return err(DomainError.invalid('clip.unsupportedFormat'))

      return onScratch(async (directory) => {
        const input = join(directory, 'in.bin')
        await writeFile(input, bytes)
        const probed = await probeFile(input, container)
        return probed.ok ? ok(probed.value.clip) : probed
      })
    },

    transcode: async (
      bytes: Uint8Array,
      spec: TranscodeSpec,
    ): Promise<Result<TranscodedClip, DomainError>> => {
      const container = identify(bytes)
      if (container === null) return err(DomainError.invalid('clip.unsupportedFormat'))

      return onScratch(async (directory) => {
        const input = join(directory, 'in.bin')
        const output = join(directory, 'out.mp4')
        const poster = join(directory, 'poster.jpg')
        await writeFile(input, bytes)

        const source = await probeFile(input, container)
        if (!source.ok) return source

        const box = Dimensions.create(Dimensions.maxEdge, spec.maxHeight)
        if (!box.ok) return box
        const target = source.value.clip.dimensions.scaleToFit(box.value).evenEdges()

        const encoded = await run(
          paths.ffmpeg,
          buildEncodeArgs({
            ffmpegInput: input,
            output,
            container,
            spec,
            target,
            frameRate: source.value.frameRate,
            threads,
          }),
          { timeoutMs, stallMs },
        )

        if (!encoded.ok) {
          if (encoded.failure === 'spawnFailed') {
            return err(DomainError.unexpected('clip.transcoderUnavailable'))
          }
          if (encoded.failure === 'cancelled') {
            // Shutdown asked it to stop. Not the clip's fault, and it must not be
            // classified like one — see `RunFailure`.
            return err(DomainError.unexpected('clip.transcodeCancelled'))
          }
          if (encoded.failure === 'timedOut') {
            return err(DomainError.unexpected('clip.transcodeTimedOut'))
          }
          return err(
            DomainError.unexpected('clip.transcodeFailed', {
              reason: encoded.stderr.slice(0, 200),
            }),
          )
        }

        // Probed rather than assumed: `-t` and `-fs` both truncate, so what was stored is
        // the only honest answer — and a file that will not re-open here is one that
        // would not have played on the wall either.
        const produced = await probeFile(output, 'mp4')
        if (!produced.ok) {
          return err(DomainError.unexpected('clip.transcodeFailed', { reason: 'unreadable output' }))
        }

        const posterBox = Dimensions.create(spec.posterMaxEdge, spec.posterMaxEdge)
        if (!posterBox.ok) return posterBox
        const posterSize = produced.value.clip.dimensions.scaleToFit(posterBox.value)

        // A second in, or the midpoint of a shorter clip: the first frame of a phone
        // recording is very often black.
        const at = Math.min(1_000, Math.max(0, Math.floor(produced.value.clip.durationMs / 2)))

        const cut = (hdr: HdrTransfer | null): Promise<RunResult> =>
          run(
            paths.ffmpeg,
            buildPosterArgs({
              ffmpegInput: output,
              output: poster,
              atMs: at,
              size: posterSize,
              hdr,
            }),
            { timeoutMs: PROBE_TIMEOUT_MS, stallMs: PROBE_TIMEOUT_MS },
          )

        let framed = await cut(source.value.hdr)
        // The colour conversion is a nicety and must never cost a guest their clip.
        if (!framed.ok && source.value.hdr !== null) framed = await cut(null)
        if (!framed.ok) {
          return err(
            DomainError.unexpected('clip.transcodeFailed', {
              reason: `poster: ${framed.stderr.slice(0, 160)}`,
            }),
          )
        }

        const videoBytes = new Uint8Array(await readFile(output))
        const posterBytes = new Uint8Array(await readFile(poster))

        /**
         * `-fs` is a ceiling ffmpeg applies **between packets**, not a hard limit.
         *
         * Muxer versions differ on whether the packet that crosses the line is written
         * or dropped, and `+faststart` rewrites the file afterwards — so the size that
         * matters is the one on the disk, read back here. Without this the contract the
         * caller was handed ("no more than `maxOutputBytes`") was a request made of
         * ffmpeg rather than a fact, and the quota arithmetic upstream is built on it.
         *
         * A refusal rather than a truncation: a clipped mp4 is a file that plays until
         * it stops, which is worse on a wall than a clip that never appeared.
         */
        if (videoBytes.byteLength > spec.maxOutputBytes) {
          return err(
            DomainError.unexpected('clip.transcodeFailed', {
              reason: `output overshot its ceiling: ${videoBytes.byteLength} > ${spec.maxOutputBytes}`,
            }),
          )
        }

        return ok({
          video: {
            bytes: videoBytes,
            byteSize: videoBytes.byteLength,
            dimensions: produced.value.clip.dimensions,
            durationMs: produced.value.clip.durationMs,
          },
          poster: {
            bytes: posterBytes,
            byteSize: posterBytes.byteLength,
            dimensions: posterSize,
          },
        })
      })
    },

    close: () => {
      children.close()
    },
  }
}
