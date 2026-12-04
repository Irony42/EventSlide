import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Button } from '../../design-system/components/Button'
import { Icon } from '../../design-system/components/Icon'
import { Card } from '../../design-system/components/Card'
import { Notice } from '../../design-system/components/Notice'
import { messageForCode, messageForError } from '../../lib/i18n/translations'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { useApi } from '../../lib/useApi'
import styles from './GuestTestPage.module.css'

type Phase = 'idle' | 'sending' | 'sent'

/**
 * The rehearsal's phone (spec 38): `/e/:slug/test?test=<key>`, where the host's helper sends the one test
 * photograph (surface: a guest's phone, in the host's hand).
 *
 * **Lean on purpose, and not the guest's upload page**: no name, no caption, no notice, no feed, no
 * missions, no queue of "my photographs", and above all nothing that could put this phone among the real
 * guests of the evening. One picker, one photograph, a fixed banner that says it will be erased. The
 * cookie the arrival set is the key to the upload and nothing else; the test key travels as `X-Test-Token`.
 */
export function GuestTestPage() {
  const t = useTranslations()
  const api = useApi()
  const { slug = '' } = useParams()
  const [searchParams] = useSearchParams()
  // Read once, then taken out of the address: the key is a secret, and the page's URL is copied, shared and
  // remembered by the browser.
  const [testKey] = useState(() => searchParams.get('test'))
  useEffect(() => {
    if (window.location.search !== '') {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
  }, [])
  const picker = useRef<HTMLInputElement>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)

  const send = async (file: File): Promise<void> => {
    if (testKey === null || testKey === '') return
    setPhase('sending')
    setError(null)
    try {
      const response = await api.uploadPhotos(slug, { files: [file], testToken: testKey })
      const outcome = response.results[0]
      if (outcome === undefined || outcome.status === 'rejected') {
        setError(messageForCode(outcome?.status === 'rejected' ? outcome.code : undefined, t))
        setPhase('idle')
        return
      }
      setPhase('sent')
    } catch (cause) {
      setError(messageForError(cause, t))
      setPhase('idle')
    }
  }

  return (
    <>
      {/* Fixed, and said in words: this photograph is erased, whatever else the screen shows. */}
      <p className={styles['banner']} role="note" data-testid="guest-test-banner">
        {t.preparation.guest.banner}
      </p>
      <Card as="h1" title={t.preparation.guest.title} className={styles['card']}>
        {testKey === null || testKey === '' ? (
          <Notice tone="danger" role="alert" variant="boxed">
            {messageForCode('preparation.testTokenInvalid', t)}
          </Notice>
        ) : phase === 'sent' ? (
          <Notice tone="success" role="status" variant="boxed">
            {t.preparation.guest.sent}
          </Notice>
        ) : (
          <div className={styles['body']}>
            <p className={styles['intro']}>{t.preparation.guest.intro}</p>
            {error === null ? null : (
              <Notice tone="danger" role="alert" variant="boxed">
                {error}
              </Notice>
            )}
            <input
              ref={picker}
              type="file"
              accept="image/*"
              className={styles['file']}
              aria-label={t.preparation.guest.pick}
              onChange={(event) => {
                const file = event.target.files?.[0]
                // Cleared, so the same file can be chosen again after a failure.
                event.target.value = ''
                if (file !== undefined) void send(file)
              }}
            />
            <Button
              variant="seal"
              icon={<Icon name="camera" />}
              size="lg"
              block
              loading={phase === 'sending'}
              onClick={() => picker.current?.click()}
            >
              {phase === 'sending'
                ? t.preparation.guest.sending
                : error === null
                  ? t.preparation.guest.pick
                  : t.preparation.guest.retry}
            </Button>
          </div>
        )}
      </Card>
    </>
  )
}
