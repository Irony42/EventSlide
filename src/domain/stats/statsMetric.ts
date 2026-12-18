/**
 * The languages a guest's arrival is counted in, in the order the operator's statistics read them.
 * The same seven as `EVENT_LANGUAGES` (the guest's own picker); declared here because the order is
 * the statistics page's and the metric names below are built from it (spec 44, section 5.1).
 */
export const GUEST_LOCALES = ['fr', 'en', 'de', 'es', 'it', 'nl', 'pt'] as const

export type GuestLocale = (typeof GUEST_LOCALES)[number]

/** The metric a guest's arrival in `locale` is counted under: `guestLocale:fr`, one per language. */
export type GuestLocaleMetric = `guestLocale:${GuestLocale}`

export const guestLocaleMetric = (locale: GuestLocale): GuestLocaleMetric => `guestLocale:${locale}`

export const GUEST_LOCALE_METRICS: readonly GuestLocaleMetric[] =
  GUEST_LOCALES.map(guestLocaleMetric)

/**
 * What the after-party counters count. The vocabulary is closed **here**, not in the table: the
 * schema cannot extend a `CHECK` without a rebuild, so a metric the domain does not name is
 * never written (spec 05).
 *
 * Spec 44 added two families, both **per event and per UTC day, an integer and nothing else**:
 * - `guestLocale:<code>`: guests who arrived in that language (a new guest, never a re-join);
 * - `uploadBusy`, `uploadTooLarge`, `uploadQuotaReached`: uploads the box turned away, because it
 *   was busy, because the file was too large, because a quota (the event's or the client's) was full.
 *   Counted per refusal, a refused file of a batch counting once.
 */
export const STATS_METRICS = [
  'galleryViews',
  'galleryArchiveDownloads',
  'guestSaves',
  ...GUEST_LOCALE_METRICS,
  'uploadBusy',
  'uploadTooLarge',
  'uploadQuotaReached',
] as const

export type StatsMetric = (typeof STATS_METRICS)[number]

/** The refusals of spec 44, section 5.2: what an operator reads as "the box said no". */
export const UPLOAD_REFUSAL_METRICS = [
  'uploadBusy',
  'uploadTooLarge',
  'uploadQuotaReached',
] as const

export type UploadRefusalMetric = (typeof UPLOAD_REFUSAL_METRICS)[number]

export const isGuestLocale = (value: unknown): value is GuestLocale =>
  typeof value === 'string' && (GUEST_LOCALES as readonly string[]).includes(value)

/**
 * The refusals that mean "a quota was full": the event's own, or its client's total. The photograph's
 * own ceilings (pixels, per guest) are the guest's, not the box's, and are not counted.
 */
const QUOTA_REFUSAL_CODES: readonly string[] = ['event.quotaExceeded', 'client.storageFull']

export const isQuotaRefusal = (code: string): boolean => QUOTA_REFUSAL_CODES.includes(code)

/**
 * The refusal an HTTP answer carries, as the metric that counts it (`upload.busy` and a full clip queue
 * are the box being busy, `upload.tooLarge` a file past the limit); `null` for any other code. A quota is
 * not here: it is counted where it is decided, per file, by the use cases.
 */
export const refusalMetricOfCode = (code: string): UploadRefusalMetric | null => {
  if (code === 'upload.busy' || code === 'clip.queueFull') return 'uploadBusy'
  if (code === 'upload.tooLarge') return 'uploadTooLarge'
  return null
}
