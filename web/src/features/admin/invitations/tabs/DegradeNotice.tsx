import { Notice } from '../../../../design-system/components/Notice'
import { useTranslations } from '../../../../lib/i18n/useTranslations'
import type { DroppedBlock } from '../../../../lib/print/degradeInvitation'

/**
 * Says what the card gave up so that every text stays at 7 pt or more (spec 46 §4.2.3), or that
 * even then it has no room, or whose name has none. Nothing is said while the card holds all that the
 * host asked for.
 */
export function DegradeNotice({
  dropped,
  stuck,
  longName = null,
  className,
}: {
  readonly dropped: readonly DroppedBlock[]
  readonly stuck: boolean
  /** The household whose name does not fit its card. */
  readonly longName?: string | null
  readonly className?: string | undefined
}) {
  const text = useTranslations().guestInvite.host
  const sentence: Readonly<Record<DroppedBlock, string>> = {
    dress: text.degradedDress,
    programme: text.degradedProgramme,
    word: text.degradedWord,
  }
  if (dropped.length === 0 && !stuck && longName === null) return null
  return (
    <Notice tone="neutral" role="status" variant="boxed" className={className}>
      {/* What the host has to act on comes first: a text is cut until they do. */}
      {stuck ? <span>{text.degradedTooLong} </span> : null}
      {longName === null ? null : <span>{text.degradedHousehold(longName)} </span>}
      {dropped.map((block) => (
        <span key={block}>{sentence[block]} </span>
      ))}
    </Notice>
  )
}
