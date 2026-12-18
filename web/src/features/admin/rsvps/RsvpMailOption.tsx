import { useState } from 'react'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import { Notice } from '../../../design-system/components/Notice'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import styles from './RsvpsPage.module.css'

/**
 * "Proposer aux invités de recevoir des e-mails" (spec 45): the invitation's own switch for the mails to guests, and
 * the number of guests who gave an address. **Never an address**: the host only learns how many.
 *
 * - **Only on a box that sends mail to guests** (`features.guestMail`, read by the page before it renders this).
 * - It saves at once through the invitation (`PUT guest-invite { guestMails }`), and says when it could not. While it
 *   saves the box stays enabled (a disabled box would drop the keyboard focus); a second press meanwhile is ignored.
 * - It follows the page: what the page reads again replaces what is shown.
 * - Says how many mails could not leave before they stopped being worth sending (the day's limit), when there are some.
 */
export function RsvpMailOption({
  slug,
  initial,
  count,
  unsent = 0,
}: {
  readonly slug: string
  /** What the replies page read (`guestMails`). */
  readonly initial: boolean
  /** How many replies gave an address (`mailCount`). */
  readonly count: number
  /** How many mails to guests could not leave in time (`unsentGuestMails`): a number, said when it is not zero. */
  readonly unsent?: number
}) {
  const t = useTranslations().rsvp.list
  const api = useApi()
  const [on, setOn] = useState(initial)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [seen, setSeen] = useState(initial)
  if (seen !== initial) {
    setSeen(initial)
    setOn(initial)
  }

  const change = async (next: boolean) => {
    if (working) return
    setWorking(true)
    setProblem(null)
    try {
      await api.saveGuestInvite(slug, { guestMails: next })
      setOn(next)
    } catch {
      setProblem(t.mailFailed)
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className={styles['push']} aria-busy={working}>
      <CheckboxField
        label={t.mailToggleLabel}
        hint={t.mailToggleHint}
        checked={on}
        onChange={(next) => void change(next)}
      />
      <p className={styles['note']}>
        {count === 0 ? t.mailCountNone : count === 1 ? t.mailCountOne : t.mailCount(count)}
      </p>
      {unsent === 0 ? null : (
        <Notice tone="warning" variant="inline">
          {unsent === 1 ? t.mailUnsentOne : t.mailUnsent(unsent)}
        </Notice>
      )}
      {problem === null ? null : (
        <Notice tone="danger" variant="inline" role="alert">
          {problem}
        </Notice>
      )}
    </div>
  )
}
