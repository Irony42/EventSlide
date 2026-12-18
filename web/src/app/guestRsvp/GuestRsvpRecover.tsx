import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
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
  const [phase, setPhase] = useState<'idle' | 'empty' | 'sending' | 'done' | 'busy' | 'failed'>(
    'idle',
  )
  const panelId = useId()
  const statusId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const statusRef = useRef<HTMLParagraphElement>(null)

  // Focus follows the outcome: the field when it was left empty (it is the one to fix), the status line once the
  // answer is in, so a screen reader reads it and a keyboard user is not left on a button that has gone quiet.
  useEffect(() => {
    if (phase === 'empty') inputRef.current?.focus()
    else if (phase === 'done' || phase === 'busy' || phase === 'failed') statusRef.current?.focus()
  }, [phase])

  const send = (event: FormEvent) => {
    event.preventDefault()
    if (phase === 'sending') return
    if (address.trim() === '') {
      setPhase('empty')
      return
    }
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
    phase === 'empty'
      ? t.recoverEmpty
      : phase === 'done'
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
            ref={inputRef}
            value={address}
            aria-invalid={phase === 'empty' ? true : undefined}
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
      </form>
      {/* Outside the form, which is hidden until opened: a live region that is hidden announces nothing. */}
      <p
        id={statusId}
        ref={statusRef}
        tabIndex={-1}
        role="status"
        className={styles['recoverStatus']}
      >
        {message}
      </p>
    </div>
  )
}
