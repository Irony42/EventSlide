import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Button } from '../../design-system/components/Button'
import { Icon } from '../../design-system/components/Icon'
import { Card } from '../../design-system/components/Card'
import { Notice } from '../../design-system/components/Notice'
import { ApiError } from '../../lib/http'
import { messageForCode, messageForError } from '../../lib/i18n/translations'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { useApi } from '../../lib/useApi'
import styles from './GuestTestPage.module.css'
import {
  TEST_KEY_TTL_MS,
  expireTestKey,
  forgetTestKey,
  markTestSent,
  readTestLink,
  saveTestKey,
  type TestLink,
} from './testKeyStore'

/** What a key that can serve no more answers. */
const KEY_OVER = 'preparation.testTokenInvalid'

/** This phone's clock, named so that the render decides when to read it (`react-hooks/purity`). */
const localNow = (): number => Date.now()

/**
 * The rehearsal's phone (spec 38): `/e/:slug/test?test=<key>`, where the host's helper sends the one test
 * photograph (surface: a guest's phone, in the host's hand).
 *
 * **Lean on purpose, and not the guest's upload page**: no name, no caption, no notice, no feed, no
 * missions, no queue of "my photographs", and above all nothing that could put this phone among the real
 * guests of the evening. One picker, one photograph, a fixed banner that says it will be erased. The
 * cookie the arrival set is the key to the upload and nothing else; the test key travels as `X-Test-Token`.
 * A reload keeps the test going: the key waits in this tab (`testKeyStore`), never in the address.
 */
export function GuestTestPage() {
  const t = useTranslations()
  const api = useApi()
  const { slug = '' } = useParams()
  const [searchParams] = useSearchParams()
  // Read once, then taken out of the address: the key is a secret, and the page's URL is copied, shared and
  // remembered by the browser. After a reload the address is bare and the tab's own memory answers.
  const [arrived] = useState(() => searchParams.get('test'))
  const [link, setLink] = useState<TestLink>(() =>
    arrived === null || arrived === ''
      ? readTestLink(slug, localNow())
      : { status: 'key', key: arrived, until: localNow() + TEST_KEY_TTL_MS },
  )
  useEffect(() => {
    if (window.location.search !== '') {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
    if (arrived !== null && arrived !== '') saveTestKey(slug, arrived, localNow())
  }, [arrived, slug])

  const expire = useCallback(() => {
    expireTestKey(slug)
    setLink({ status: 'expired' })
  }, [slug])
  /**
   * What a refusal of the key leaves: the key is over, or the cookie that came with it is (the host erased
   * the test or asked for a new link). Either way the kept key can serve no more, and only a fresh scan
   * brings another. `false` for a refusal that leaves the key good.
   */
  const dropDeadKey = useCallback(
    (code: string | undefined): boolean => {
      if (code === KEY_OVER) expire()
      else if (code?.startsWith('guestToken.') === true) {
        forgetTestKey(slug)
        setLink({ status: 'none' })
      } else return false
      return true
    },
    [expire, slug],
  )
  // The key is erased when its time is over, reloaded or not.
  const until = link.status === 'key' ? link.until : null
  useEffect(() => {
    if (link.status === 'expired') expireTestKey(slug)
    if (until === null) return
    const timer = window.setTimeout(expire, Math.max(0, until - localNow()))
    return () => window.clearTimeout(timer)
  }, [link.status, until, slug, expire])

  const picker = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async (file: File): Promise<void> => {
    if (link.status !== 'key') return
    setSending(true)
    setError(null)
    try {
      const response = await api.uploadPhotos(slug, { files: [file], testToken: link.key })
      const outcome = response.results[0]
      if (outcome === undefined || outcome.status === 'rejected') {
        const code = outcome?.status === 'rejected' ? outcome.code : undefined
        if (!dropDeadKey(code)) setError(messageForCode(code, t))
        return
      }
      markTestSent(slug, link.until)
      setLink({ status: 'sent', until: link.until })
    } catch (cause) {
      if (!dropDeadKey(cause instanceof ApiError ? cause.code : undefined)) {
        setError(messageForError(cause, t))
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      {/* Fixed, and said in words: this photograph is erased, whatever else the screen shows. */}
      <p className={styles['banner']} role="note" data-testid="guest-test-banner">
        {t.preparation.guest.banner}
      </p>
      <Card as="h1" title={t.preparation.guest.title} className={styles['card']}>
        {link.status === 'expired' ? (
          <Notice tone="danger" role="alert" variant="boxed">
            {messageForCode(KEY_OVER, t)}
          </Notice>
        ) : link.status === 'none' ? (
          <Notice tone="warning" role="alert" variant="boxed">
            {t.preparation.guest.noLink}
          </Notice>
        ) : link.status === 'sent' ? (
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
              loading={sending}
              onClick={() => picker.current?.click()}
            >
              {sending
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
