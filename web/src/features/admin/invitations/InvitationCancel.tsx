import { useCallback, useState } from 'react'
import { Button } from '../../../design-system/components/Button'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { Notice } from '../../../design-system/components/Notice'
import { useToast } from '../../../design-system/components/useToast'
import type { GuestInviteNoMailReason } from '../../../lib/api/dto'
import { messageForError } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import styles from './InvitationsPage.module.css'

export interface InvitationCancelProps {
  readonly slug: string
  readonly disabled: boolean
  /** The party was cancelled or restored: what a change of date would mail is no longer the same. */
  readonly onCancellationChanged?: (() => void) | undefined
}

/**
 * "Annuler la fête" and "Rétablir" (spec 45), in the link's bar: the host's two acts on the invitation's state.
 *
 * Surface: the host (the owner and the co-host). **The server decides everything**: whether the party is cancelled, and how many guests the
 * act will write to (`willMail`, a number: never an address). The dialog says what the guests see, that the page stays
 * online, that the replies close, and how many guests will be told by e-mail. Restoring leaves the replies closed.
 */
export function InvitationCancel({ slug, disabled, onCancellationChanged }: InvitationCancelProps) {
  const t = useTranslations()
  const text = t.guestInvite.host
  const api = useApi()
  const toast = useToast()
  const load = useCallback(
    (signal: AbortSignal) => api.guestInviteCancellation(slug, signal),
    [api, slug],
  )
  const state = useLoader(load)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  // Nothing to offer until the server has said where the party stands (and nothing if it cannot).
  const info = state.data
  if (info === null) return null
  // A closed event (the party is over) has nothing left to cancel: the server refuses it, so the action is not offered.
  // A cancellation made earlier can still be taken back.
  if (!info.cancelled && info.cancellable === false) return null

  /** What the dialog says about the e-mails: how many guests will be told, or **why nobody will be**. */
  const mailLine = (count: number, reason: GuestInviteNoMailReason | null | undefined): string => {
    if (count === 0 && reason !== null && reason !== undefined) {
      switch (reason) {
        case 'noAddress':
          return text.cancelMailNone
        case 'noneTold':
          return text.restoreMailNone
        case 'mailsOff':
          return text.mailsOff
        case 'inviteOff':
          return info.cancelled ? text.restoreMailInviteOff : text.cancelMailInviteOff
        case 'noRelay':
          return text.mailNoRelay
        case 'noStart':
          return text.mailNoStart
        case 'begun':
          return text.restoreMailBegun
        case 'unknown':
          return text.mailUnknown
      }
    }
    if (info.cancelled) {
      return count === 0
        ? text.restoreMailNone
        : count === 1
          ? text.restoreMailOne
          : text.restoreMail(count)
    }
    return count === 0
      ? text.cancelMailNone
      : count === 1
        ? text.cancelMailOne
        : text.cancelMail(count)
  }

  const confirm = async () => {
    setBusy(true)
    setProblem(null)
    try {
      await (info.cancelled ? api.restoreGuestInvite(slug) : api.cancelGuestInvite(slug))
      toast.show(info.cancelled ? text.restoreDone : text.cancelDone, { tone: 'success' })
      setAsking(false)
      state.reload()
      onCancellationChanged?.()
    } catch (cause) {
      setProblem(messageForError(cause, t))
      setAsking(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {info.cancelled ? <p className={styles['reason']}>{text.cancelledStatus}</p> : null}
      <div className={styles['barActions']}>
        <Button
          variant={info.cancelled ? 'secondary' : 'ghost'}
          size="sm"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={() => {
            // The count was read before the mails left (a cancellation's G8 is written in the background): read it again.
            state.reload()
            setAsking(true)
          }}
        >
          {info.cancelled ? text.restoreParty : text.cancelParty}
        </Button>
      </div>
      {problem === null ? null : (
        <Notice tone="danger" variant="boxed" role="alert">
          {problem}
        </Notice>
      )}
      <ConfirmDialog
        open={asking}
        title={info.cancelled ? text.restoreTitle : text.cancelTitle}
        description={`${info.cancelled ? text.restoreBody : text.cancelBody} ${mailLine(info.willMail, info.reason)}`}
        confirmLabel={info.cancelled ? text.restoreConfirm : text.cancelConfirm}
        confirmVariant={info.cancelled ? 'primary' : 'danger'}
        busy={busy || state.loading}
        onConfirm={() => void confirm()}
        onCancel={() => setAsking(false)}
      />
    </>
  )
}
