import { useEffect, useRef, useState } from 'react'
import { LoadFailure } from '../../../design-system/components/Async'
import { Badge } from '../../../design-system/components/Badge'
import { Button } from '../../../design-system/components/Button'
import { EmptyState } from '../../../design-system/components/EmptyState'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { Spinner } from '../../../design-system/components/Spinner'
import { useToast } from '../../../design-system/components/useToast'
import { GUESTBOOK_STATUS_TONE, useGuestbookRowFormat } from '../../../app/guestbookRow'
import { messageForError } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { VoiceMessageBody } from './VoiceMessageBody'
import { retryOf } from '../lib/suspended'
import { decisionWording, inDisplayOrder, offWallDecisionWording } from './decisionWording'
import styles from './GuestbookMessages.module.css'
import type { GuestbookFilter, GuestbookModeration } from '../hooks/useGuestbookModeration'
import type { QueueSelection } from '../hooks/useQueueSelection'
import type { ModerationDecision } from '../../../lib/api/dto'

export interface GuestbookMessagesProps {
  readonly slug: string
  readonly guestbook: GuestbookModeration
  readonly selection: QueueSelection
  /** False when the event is archived: the messages are read, not decided on. */
  readonly canDecide: boolean
  /** The event publishes on arrival: a new message never reaches the waiting list. */
  readonly publishedOnArrival?: boolean
  /** An archived event takes no message any more: an empty list then promises none. */
  readonly archived?: boolean
  /** The reveal is on for this evening: a secret voice opens with it (spec 25 section 7). */
  readonly opensWithReveal?: boolean
  /** Whether the event shows written messages on the wall (`guestbookOnWall`). */
  readonly onWall?: boolean
  /** Whether the event takes voice messages, which are never on the wall. */
  readonly voiceEnabled?: boolean
  readonly onDecide: (entryId: string, decision: ModerationDecision) => void
}

/**
 * The messages tab of the console (spec 15): a vertical list of whole messages, with the
 * decisions the server allows on each. The text is guest content: rendered as text, never
 * cut, never translated, never turned into a link.
 */
export function GuestbookMessages({
  slug,
  guestbook,
  selection,
  canDecide,
  publishedOnArrival = false,
  archived = false,
  opensWithReveal = false,
  onWall = true,
  voiceEnabled = false,
  onDecide,
}: GuestbookMessagesProps) {
  const t = useTranslations()
  const { statusLabel, formatDate, copyId, anonymous } = useGuestbookRowFormat()
  const toast = useToast()
  // The count shown when the dialog opened: a re-read behind it must not change the question.
  const [confirmingKeep, setConfirmingKeep] = useState<number | null>(null)
  const emptyRef = useRef<HTMLDivElement>(null)
  const hadItems = useRef(false)
  const { items, filter } = guestbook

  // A list emptied by the host's own last decision puts the keyboard on the empty state,
  // not on a page that has just lost the element it stood on.
  useEffect(() => {
    if (items.length > 0) {
      hadItems.current = true
    } else if (hadItems.current) {
      hadItems.current = false
      emptyRef.current?.focus()
    }
  }, [items.length])

  // « À l'écran » holds only where every published message is on it.
  const allOnWall = onWall && !voiceEnabled && items.every((item) => item.voice === null)
  const publishedFilter = allOnWall
    ? t.moderation.filterPublished
    : t.moderation.filterPublishedMessages

  const FILTERS: readonly { readonly value: GuestbookFilter; readonly label: string }[] = [
    { value: 'pending', label: t.moderation.filterPending },
    { value: 'all', label: t.moderation.filterAll },
    { value: 'published', label: publishedFilter },
    { value: 'rejected', label: t.moderation.filterRejected },
    { value: 'hidden', label: t.moderation.filterHidden },
  ]

  const unfiltered = filter === 'pending' || filter === 'all'
  const voiceCopy = t.guestbookVoiceHost
  // The voices a bulk keep would publish: ready and waiting. Offered where they are listed.
  const keepable = items.filter(
    (item) => item.voice?.state === 'ready' && item.status === 'pending',
  ).length

  let body
  if (guestbook.loading && items.length === 0) {
    body = (
      <div aria-busy="true">
        <Spinner size="lg" label={t.app.loading} />
      </div>
    )
  } else if (guestbook.error !== null && items.length === 0) {
    body = (
      <LoadFailure
        as="h2"
        title={t.moderation.messagesLoadFailed}
        message={messageForError(guestbook.error, t)}
        {...retryOf(guestbook.error, guestbook.refresh)}
      />
    )
  } else if (items.length === 0) {
    body = (
      <div ref={emptyRef} tabIndex={-1} className={styles['emptyFocus']}>
        <EmptyState
          as="h2"
          title={unfiltered ? t.moderation.messagesEmpty : t.moderation.messagesEmptyFiltered}
          {...(!unfiltered
            ? { description: t.moderation.messagesEmptyFilteredHint }
            : archived
              ? {}
              : {
                  description:
                    publishedOnArrival && filter === 'pending'
                      ? allOnWall
                        ? t.moderation.messagesEmptyHintAuto
                        : t.moderation.messagesEmptyHintAutoOffWall
                      : t.moderation.messagesEmptyHint,
                })}
        />
      </div>
    )
  } else {
    body = (
      <ul className={styles['list']} aria-label={t.moderation.messagesListLabel}>
        {items.map((item) => {
          const author = item.authorName ?? anonymous
          const active = selection.focusedId === item.id
          return (
            <li
              key={item.id}
              ref={(element) => selection.registerCard(item.id, element)}
              tabIndex={-1}
              className={styles['card']}
              data-status={item.status}
              data-active={active ? 'true' : undefined}
              aria-current={active ? 'true' : undefined}
              onFocus={() => selection.focus(item.id, { moveDomFocus: false })}
            >
              {item.voice === null ? (
                // Guest content: kept in the language it was written in.
                <p className={styles['text']} translate="no">
                  {item.text}
                </p>
              ) : (
                <VoiceMessageBody
                  slug={slug}
                  message={item}
                  author={author}
                  sealed={guestbook.voiceSealed}
                  opensAtMs={guestbook.voiceOpensAtMs}
                  opensWithReveal={opensWithReveal}
                />
              )}
              <p className={styles['meta']}>
                <span translate={item.authorName === null ? undefined : 'no'}>{author}</span>
                <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                <Badge tone={GUESTBOOK_STATUS_TONE[item.status]}>
                  {statusLabel(item.status, { voice: item.voice !== null, onWall })}
                </Badge>
                {/* What the operator's take-down asks for: only a message the room can see is reported. */}
                {item.status === 'published' ? (
                  <button
                    type="button"
                    className={styles['copyId']}
                    onClick={() => copyId(item.id)}
                    aria-label={`${t.guestbookHost.copyId}: ${author}`}
                  >
                    {t.guestbookHost.copyId}
                  </button>
                ) : null}
              </p>
              {canDecide ? (
                <div className={styles['actions']}>
                  {inDisplayOrder(item.allowedDecisions).map((decision) => {
                    const word =
                      item.voice === null && !onWall ? offWallDecisionWording : decisionWording
                    const wording = word(decision, item.status, author, t)
                    return (
                      <Button
                        key={decision}
                        variant={decision === 'publish' ? 'primary' : 'secondary'}
                        aria-label={wording.ariaLabel}
                        onClick={() => onDecide(item.id, decision)}
                      >
                        {wording.label}
                      </Button>
                    )
                  })}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className={styles['panel']}>
      <div className={styles['filters']} role="group" aria-label={t.moderation.filterLabel}>
        {FILTERS.map((option) => (
          <Button
            key={option.value}
            size="sm"
            variant={option.value === filter ? 'primary' : 'ghost'}
            aria-pressed={option.value === filter}
            onClick={() => guestbook.setFilter(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      {guestbook.voiceProcessing > 0 ? (
        <p role="status" className={styles['processing']}>
          {voiceCopy.processingCount(guestbook.voiceProcessing)}
        </p>
      ) : null}
      {canDecide && unfiltered && keepable > 0 ? (
        <div className={styles['bulk']}>
          <Button
            variant="secondary"
            disabled={guestbook.busy}
            onClick={() => setConfirmingKeep(keepable)}
          >
            {voiceCopy.keepPending(keepable)}
          </Button>
        </div>
      ) : null}
      {guestbook.error !== null && items.length > 0 ? (
        <p role="alert">{messageForError(guestbook.error, t)}</p>
      ) : null}
      {body}
      <ConfirmDialog
        open={confirmingKeep !== null}
        title={voiceCopy.keepPending(confirmingKeep ?? keepable)}
        description={voiceCopy.keepConfirm}
        confirmLabel={voiceCopy.keepConfirmLabel}
        confirmVariant="primary"
        onCancel={() => setConfirmingKeep(null)}
        onConfirm={() => {
          setConfirmingKeep(null)
          void guestbook.keepPendingVoices().then((kept) => {
            if (kept !== null) toast.show(voiceCopy.kept(kept), { tone: 'success' })
          })
        }}
      />
    </div>
  )
}
