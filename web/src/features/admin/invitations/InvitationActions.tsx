import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../../design-system/components/Button'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { MoreMenu, type MoreMenuItem } from '../../../design-system/components/MoreMenu'
import { Notice } from '../../../design-system/components/Notice'
import { useToast } from '../../../design-system/components/useToast'
import type { GuestInviteNoMailReason } from '../../../lib/api/dto'
import { messageForError } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import styles from './InvitationsPage.module.css'

export interface InvitationActionsProps {
  readonly slug: string
  readonly disabled: boolean
  /** The bar's one visible button: « Copier », or the way to switch the invitation on. */
  readonly children: ReactNode
  /** The link's own rarer acts, ahead of « Annuler la fête » in « Plus ». */
  readonly linkItems: readonly MoreMenuItem[]
  /** One of `linkItems` is running. */
  readonly busy: boolean
  /** An invitation that was written and has an address: there is a party to cancel or restore. */
  readonly cancellable: boolean
  /** The party was cancelled or restored: what a change of date would mail is no longer the same. */
  readonly onCancellationChanged?: (() => void) | undefined
}

/**
 * The actions of the link's bar (spec 45, spec 54 5.9): the visible button, then « Plus » with the link's acts
 * and « Annuler la fête ». « Rétablir », the way out of a cancelled party, stays in view beside its status.
 *
 * Surface: the host (the owner and the co-host). **The server decides everything**: whether the party is cancelled, and how many guests the
 * act will write to (`willMail`, a number: never an address). The dialog says what the guests see, that the page stays
 * online, that the replies close, and how many guests will be told by e-mail. Restoring leaves the replies closed.
 */
export function InvitationActions({
  slug,
  disabled,
  children,
  linkItems,
  busy: linkBusy,
  cancellable,
  onCancellationChanged,
}: InvitationActionsProps) {
  const t = useTranslations()
  const text = t.guestInvite.host
  const api = useApi()
  const toast = useToast()
  const load = useCallback(
    async (signal: AbortSignal) =>
      cancellable ? await api.guestInviteCancellation(slug, signal) : null,
    [api, slug, cancellable],
  )
  const state = useLoader(load)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const actions = useRef<HTMLDivElement>(null)
  const restore = useRef<HTMLButtonElement>(null)
  const acted = useRef(false)

  // Nothing to offer until the server has said where the party stands (and nothing if it cannot).
  // A closed event (the party is over) has nothing left to cancel: the server refuses it, so the action is not offered.
  // A cancellation made earlier can still be taken back.
  const info =
    !cancellable || (state.data?.cancelled === false && state.data.cancellable === false)
      ? null
      : state.data
  const cancelled = info?.cancelled === true

  // The control the dialog gives the focus back to may go with the answer (« Rétablir » once restored;
  // « Plus » once cancelled while the invitation is off): move it to what took its place, not to the page.
  useEffect(() => {
    if (!acted.current) return
    acted.current = false
    const more = actions.current?.querySelector<HTMLButtonElement>('button[aria-expanded]')
    ;(more ?? restore.current)?.focus()
  }, [cancelled])

  const ask = () => {
    // The count was read before the mails left (a cancellation's G8 is written in the background): read it again.
    state.reload()
    setAsking(true)
  }
  const items: readonly MoreMenuItem[] =
    info === null || info.cancelled
      ? linkItems
      : [...linkItems, { label: text.cancelParty, disabled, onSelect: ask }]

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
          return cancelled ? text.restoreMailInviteOff : text.cancelMailInviteOff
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
    if (cancelled) {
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
      await (cancelled ? api.restoreGuestInvite(slug) : api.cancelGuestInvite(slug))
      acted.current = true
      toast.show(cancelled ? text.restoreDone : text.cancelDone, { tone: 'success' })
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
      {cancelled ? <p className={styles['reason']}>{text.cancelledStatus}</p> : null}
      <div className={styles['barActions']} ref={actions}>
        {children}
        {cancelled ? (
          <Button ref={restore} size="sm" disabled={disabled} aria-haspopup="dialog" onClick={ask}>
            {text.restoreParty}
          </Button>
        ) : null}
        {items.length === 0 ? null : (
          <MoreMenu label={text.more} showLabel busy={linkBusy} items={items} />
        )}
      </div>
      {problem === null ? null : (
        <Notice tone="danger" variant="boxed" role="alert">
          {problem}
        </Notice>
      )}
      {info === null ? null : (
        <ConfirmDialog
          open={asking}
          title={cancelled ? text.restoreTitle : text.cancelTitle}
          description={`${cancelled ? text.restoreBody : text.cancelBody} ${mailLine(info.willMail, info.reason)}`}
          confirmLabel={cancelled ? text.restoreConfirm : text.cancelConfirm}
          confirmVariant={cancelled ? 'primary' : 'danger'}
          busy={busy || state.loading}
          onConfirm={() => void confirm()}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  )
}
