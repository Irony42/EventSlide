import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card } from '../../design-system/components/Card'
import { Notice } from '../../design-system/components/Notice'
import { Spinner } from '../../design-system/components/Spinner'
import { Stack } from '../../design-system/components/Stack'
import { ApiError } from '../../lib/http'
import { messageForCode, messageForError } from '../../lib/i18n/translations'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { useApi } from '../../lib/useApi'
import styles from './JoinPage.module.css'

/**
 * The rehearsal's arrival (spec 38): `/join/:code?test=<key>`, the link the host's guide shows as a QR code.
 *
 * It is **not** the guest's welcome: the host's own helper is asked no name and reads no notice. The key
 * is sent once, on arrival, and the phone is taken to the lean test page. Nothing is remembered on the
 * device as "the evening the guest joined": the rehearsal must not turn this phone into a guest of the
 * evening, nor let the installed app resume it.
 */
export function TestArrival({
  code,
  testKey,
}: {
  readonly code: string
  readonly testKey: string
}) {
  const t = useTranslations()
  const api = useApi()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  // One arrival per mount: a development double-mount would otherwise ask twice.
  const asked = useRef(false)

  useEffect(() => {
    if (asked.current) return
    asked.current = true
    api.join(code, null, testKey).then(
      (response) => {
        void navigate(
          `/e/${encodeURIComponent(response.event.slug)}/test?test=${encodeURIComponent(testKey)}`,
          { replace: true },
        )
      },
      (cause: unknown) =>
        // A draft that refuses the key answers like an unknown code (404), a live event 410: for this phone it is one
        // thing, the link no longer works.
        setError(
          cause instanceof ApiError && (cause.status === 404 || cause.status === 410)
            ? messageForCode('preparation.testTokenInvalid', t)
            : messageForError(cause, t),
        ),
    )
  }, [api, code, testKey, navigate, t])

  return (
    <Card className={styles['card']}>
      <Stack align="center" gap="4">
        {error === null ? (
          <>
            <Spinner size="lg" />
            <p className={styles['resolving']} role="status">
              {t.preparation.guest.joining}
            </p>
          </>
        ) : (
          <Notice tone="danger" role="alert" variant="boxed">
            {error}
          </Notice>
        )}
      </Stack>
    </Card>
  )
}
