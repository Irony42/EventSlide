import { useId, useState, type FormEvent } from 'react'
import { Button } from '../../design-system/components/Button'
import { ApiError } from '../../lib/http'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { useApi } from '../../lib/useApi'
import styles from './GuestRsvpBlock.module.css'

/**
 * "Vous avez déjà répondu ? Recevoir mon lien" (spec 45, G2): shown when this device knows no reply. The guest types
 * the address they gave, and the page says, whatever the address, that **if** it was given with a reply a mail is on
 * its way: the server answers `202` to every address, and so does this page. The link in the mail opens once
 * (`#k=`), which `useGuestRsvp` handles.
 *
 * A disclosure, so a guest who is just answering is not shown a second form; the field has its own label, and the
 * outcome is announced in a status region that is in the page from the start.
 */
export function GuestRsvpRecover({ token }: { readonly token: string }) {
  const t = useTranslations().rsvp.guest
  const api = useApi()
  const [open, setOpen] = useState(false)
  const [address, setAddress] = useState('')
  const [website, setWebsite] = useState('')
  const [phase, setPhase] = useState<'idle' | 'sending' | 'done' | 'busy' | 'failed'>('idle')
  const panelId = useId()
  const statusId = useId()

  const send = (event: FormEvent) => {
    event.preventDefault()
    if (phase === 'sending' || address.trim() === '') return
    setPhase('sending')
    const asked = api.guestRecoverRequest(token, {
      email: address.trim(),
      ...(website === '' ? {} : { website }),
    })
    asked.then(
      () => setPhase('done'),
      (cause: unknown) =>
        setPhase(cause instanceof ApiError && cause.status === 429 ? 'busy' : 'failed'),
    )
  }

  const message =
    phase === 'done'
      ? t.recoverDone
      : phase === 'busy'
        ? t.recoverBusy
        : phase === 'failed'
          ? t.recoverFailed
          : null

  return (
    <div className={styles['recover']}>
      <button
        type="button"
        className={styles['recoverToggle']}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
      >
        {t.recoverAsk}
      </button>
      <form id={panelId} hidden={!open} onSubmit={send} noValidate>
        <label className={styles['field']}>
          <span>{t.recoverLabel}</span>
          <input
            type="email"
            name="recoverEmail"
            autoComplete="email"
            maxLength={320}
            value={address}
            aria-describedby={statusId}
            onChange={(event) => setAddress(event.target.value)}
          />
        </label>
        <label className={styles['trap']} aria-hidden="true">
          {t.trap}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </label>
        <Button type="submit" size="lg" block loading={phase === 'sending'}>
          {t.recoverSend}
        </Button>
        <p id={statusId} role="status" className={styles['recoverStatus']}>
          {message}
        </p>
      </form>
    </div>
  )
}
