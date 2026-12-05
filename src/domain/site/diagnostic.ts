/**
 * The operator's diagnostic (docs/OPERATING.md, "Diagnostic"): which optional capability of the box
 * works, which is missing, and which the operator turned off.
 *
 * Self-hosters hit "the voice guestbook does not work" or "no push notification" because an optional
 * dependency or setting is missing and nothing tells them. The rule here is the one thing worth
 * pinning: **an answer is a closed id and a closed state, never a value.** No host name, address,
 * key or token is ever part of it, so there is nothing to leak and nothing to redact.
 */

export const DIAGNOSTIC_CHECKS = [
  'ffmpeg',
  'voice',
  'https',
  'publicUrl',
  'microphone',
  'push',
  'mail',
  'telegram',
] as const
export type DiagnosticCheckId = (typeof DIAGNOSTIC_CHECKS)[number]

/** `off` is a choice the operator made (the voice switch); `missing` is a dependency or a setting nobody gave. */
export const DIAGNOSTIC_STATES = ['ok', 'missing', 'off'] as const
export type DiagnosticState = (typeof DIAGNOSTIC_STATES)[number]

export interface DiagnosticItem {
  readonly id: DiagnosticCheckId
  readonly state: DiagnosticState
}

/** What the box knows about itself, as booleans, read once at boot. */
export interface BoxFacts {
  /** A usable ffmpeg and ffprobe, as the boot probe found them (clips, voice, reel). */
  readonly ffmpeg: boolean
  /** The operator's switch for voice messages (`GUESTBOOK_VOICE_ENABLED`). */
  readonly voiceEnabled: boolean
  /** An audio encoder is on the box and the switch is on. */
  readonly voiceAvailable: boolean
  /** `PUBLIC_URL` was set, and is an https address. */
  readonly publicUrlHttps: boolean
  /** The `Permissions-Policy` of a guest page grants `microphone=(self)`. */
  readonly microphoneAllowed: boolean
  /** The three `VAPID_*` settings are all there. */
  readonly vapid: boolean
  /** `SMTP_URL` and `MAIL_FROM` are both set. */
  readonly smtp: boolean
  /** `TELEGRAM_BOT_TOKEN` is set. */
  readonly telegram: boolean
}

const okIf = (condition: boolean): DiagnosticState => (condition ? 'ok' : 'missing')

/**
 * The checks, in the order the console lists them. `requestSecure` is `req.secure` of the operator's own
 * request, after the proxy settings: it is the only fact that comes from outside the box's configuration.
 */
export const evaluateDiagnostic = (
  facts: BoxFacts,
  requestSecure: boolean,
): readonly DiagnosticItem[] => [
  { id: 'ffmpeg', state: okIf(facts.ffmpeg) },
  { id: 'voice', state: !facts.voiceEnabled ? 'off' : okIf(facts.voiceAvailable) },
  { id: 'https', state: okIf(requestSecure) },
  { id: 'publicUrl', state: okIf(facts.publicUrlHttps) },
  { id: 'microphone', state: okIf(facts.microphoneAllowed) },
  { id: 'push', state: okIf(facts.vapid) },
  { id: 'mail', state: okIf(facts.smtp) },
  { id: 'telegram', state: okIf(facts.telegram) },
]
