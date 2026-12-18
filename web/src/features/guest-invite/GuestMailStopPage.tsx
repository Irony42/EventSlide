import { useState } from 'react'
import { useParams } from 'react-router-dom'
import styles from '../../app/GuestInvitation.module.css'
import { Button } from '../../design-system/components/Button'
import { Medallion } from '../../design-system/components/Medallion'
import { Notice } from '../../design-system/components/Notice'
import { Ornament } from '../../design-system/components/Ornament'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { takeStopTokenFromFragment } from '../../lib/rsvp/rsvpDevice'
import { useApi } from '../../lib/useApi'

/**
 * "Ne plus recevoir d'e-mails" (spec 45): the page a mail's stop link opens, `/i/:token/stop#s=<stop token>`.
 *
 * Surface: the guest's, from their mailbox. Nothing is done by opening the page (a mail scanner follows every link
 * and must erase nothing): the guest presses the button, and only then is the address erased. The stop token travels
 * in the fragment, which no server and no access log ever sees, and is **removed from the address bar** on arrival.
 * The answer is the same for every token, so the page says "c'est fait" without knowing whether anything was erased.
 */

type Phase = 'ask' | 'sending' | 'done' | 'failed'

export function GuestMailStopPage() {
  const all = useTranslations()
  const t = all.guestMailStop
  const api = useApi()
  const { token = '' } = useParams()
  // Taken once, lazily: the fragment is removed from the address bar the first time it is read.
  const [stopToken] = useState(() => takeStopTokenFromFragment(token))
  const [phase, setPhase] = useState<Phase>('ask')

  const stop = async () => {
    if (stopToken === null || phase === 'sending') return
    setPhase('sending')
    try {
      await api.guestMailStop(stopToken)
      setPhase('done')
    } catch {
      setPhase('failed')
    }
  }

  return (
    <div className={styles['page']}>
      <meta name="robots" content="noindex,nofollow" />
      <section className={styles['gone']}>
        <Medallion icon="mail" />
        <h1 className={styles['goneTitle']}>{t.title}</h1>
        <Ornament />
        {phase === 'done' ? (
          <p className={styles['goneSub']} role="status">
            {t.done}
          </p>
        ) : stopToken === null ? (
          <Notice tone="warning" variant="boxed" role="alert">
            {t.missing}
          </Notice>
        ) : (
          <>
            <p className={styles['goneSub']}>{t.sub}</p>
            {phase === 'failed' ? (
              <Notice tone="danger" variant="boxed" role="alert">
                {t.failed}
              </Notice>
            ) : null}
            <Button
              variant="seal"
              size="lg"
              block
              loading={phase === 'sending'}
              onClick={() => void stop()}
            >
              {t.button}
            </Button>
          </>
        )}
      </section>
    </div>
  )
}
