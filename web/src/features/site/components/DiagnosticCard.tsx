import { useCallback } from 'react'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Badge, type BadgeTone } from '../../../design-system/components/Badge'
import { Card } from '../../../design-system/components/Card'
import type { DiagnosticState } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import styles from './DiagnosticCard.module.css'

const TONES: Readonly<Record<DiagnosticState, BadgeTone>> = {
  ok: 'success',
  missing: 'warning',
  off: 'neutral',
}

/**
 * Which optional capability of the box works (`GET /api/site/diagnostic`): ffmpeg, voice, https, the
 * public address, the microphone policy, push, mail, Telegram.
 *
 * Surface: the operator's laptop, under the activation card. **States only**: the answer carries no
 * host, address, key or token, so none can be on screen. When a check is not ok the card says, in one
 * sentence, what it breaks and what to set; a check that is off by the operator's choice says nothing more.
 */
export function DiagnosticCard() {
  const t = useTranslations()
  const api = useApi()
  const load = useCallback((signal: AbortSignal) => api.siteDiagnostic(signal), [api])
  const diagnostic = useLoader(load)
  const d = t.site.diagnostic
  const stateLabel: Record<DiagnosticState, string> = {
    ok: d.stateOk,
    missing: d.stateMissing,
    off: d.stateOff,
  }

  return (
    <Card as="h2" title={d.title} subtitle={d.intro}>
      {diagnostic.loading && diagnostic.data === null ? <Pending label={t.app.loading} /> : null}
      {!diagnostic.loading && diagnostic.error !== null ? (
        <LoadFailure message={diagnostic.error} onRetry={diagnostic.reload} as="h3" />
      ) : null}
      {diagnostic.data === null || diagnostic.error !== null ? null : (
        <ul className={styles['list']}>
          {diagnostic.data.checks.map((check) => (
            <li key={check.id} className={styles['item']}>
              <span className={styles['head']}>
                {d.checks[check.id].label}
                <Badge tone={TONES[check.state]}>{stateLabel[check.state]}</Badge>
              </span>
              {check.state === 'missing' ? (
                <p className={styles['problem']}>{d.checks[check.id].problem}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
