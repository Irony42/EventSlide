import { useEffect, useState } from 'react'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { durationText, secondsBetween } from './serverFigures'

/**
 * The time, read again every `stepMs` while the tab is visible, and at once when it comes back. It lives in
 * the small components below and not in the page: a clock that ticks every second must re-render a few words,
 * not the whole Statistics page, and a hidden tab has nothing to repaint.
 */
const useClock = (stepMs: number): number => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') setNow(Date.now())
    }
    const timer = window.setInterval(tick, stepMs)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [stepMs])
  return now
}

/** "Serveur relu il y a 3 s · toutes les 10 s". */
export function RefreshedAgo({ readAt }: { readonly readAt: number }) {
  const t = useTranslations()
  const now = useClock(1000)
  return <>{t.siteStats.server.refreshed(secondsBetween(readAt, now))}</>
}

/** "il y a 2 j 6 h", counted from the instant the application started. */
export function StartedAgo({ startedAt }: { readonly startedAt: string }) {
  const t = useTranslations()
  const now = useClock(1000)
  const text = t.siteStats.server
  return <>{text.startedAgo(durationText(secondsBetween(Date.parse(startedAt), now), text))}</>
}
