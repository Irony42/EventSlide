import type { MouseEvent } from 'react'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useProbedDownload } from '../../../lib/useProbedDownload'

/**
 * The click handler of a host export link (`album.zip`, `best-of.zip`): a refusal is said in the
 * host's language (see `lib/useProbedDownload`).
 */
export function useArchiveDownload(): (event: MouseEvent<HTMLAnchorElement>) => void {
  const t = useTranslations()

  return useProbedDownload((refusal) =>
    refusal.reason === 'busy'
      ? t.admin.exportBusy(refusal.retryAfterSeconds)
      : refusal.reason === 'notReady'
        ? t.admin.exportNotReady(refusal.retryAfterSeconds)
        : t.admin.exportFailed,
  )
}
