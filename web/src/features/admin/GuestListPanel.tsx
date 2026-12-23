import { useId, useState } from 'react'
import { Badge } from '../../design-system/components/Badge'
import { Button } from '../../design-system/components/Button'
import { Field } from '../../design-system/components/Field'
import { MoreMenu } from '../../design-system/components/MoreMenu'
import { TextInput } from '../../design-system/components/TextInput'
import { Card } from '../../design-system/components/Card'
import { ConfirmDialog } from '../../design-system/components/ConfirmDialog'
import { EmptyState } from '../../design-system/components/EmptyState'
import { useToast } from '../../design-system/components/useToast'
import { formatDateTime } from '../../lib/format'
import { useLocale, useTranslations } from '../../lib/i18n/useTranslations'
import { Async } from '../../design-system/components/Async'
import { useGuests } from './hooks/useEventData'
import { useRevokeGuest } from './hooks/useEventActions'
import styles from './GuestListPanel.module.css'
import type { GuestDto, GuestListResponse } from '../../lib/api/dto'

export interface GuestListPanelProps {
  readonly slug: string
  /** False for an archived event: there is nothing left to revoke access to. */
  readonly canRevoke: boolean
}

/** From this many guests on, the list is searched rather than read through. */
export const SEARCH_FROM = 9

/**
 * Who is in the room, and how to remove one of them.
 *
 * The one control here that matters on the night: a guest sending things nobody wants
 * on a screen. Revoking is behind a confirmation because it is not reversible from
 * this screen — the guest has to scan again. It sits in each row's "…" menu (spec 54, 5.10).
 *
 * Those who sent something come first; the others are folded under "Sans photo (n)", and a search looks
 * in both.
 */
export function GuestListPanel({ slug, canRevoke }: GuestListPanelProps) {
  const t = useTranslations()
  // The last-seen column is a date, and a date is read differently in each of the seven.
  const { locale } = useLocale()
  const guests = useGuests(slug)
  const { reload } = guests
  // The list the answer holds, so that `Async` can tell an empty one from none yet.
  const roster = { ...guests, data: guests.data?.items ?? null }
  const revoke = useRevokeGuest()
  const toast = useToast()
  const [selected, setSelected] = useState<GuestDto | null>(null)
  const [query, setQuery] = useState('')
  const [unfolded, setUnfolded] = useState(false)
  const quietId = useId()

  /**
   * The total of the list below it. `activeCount` is only the guests seen in the last five
   * minutes: as the headline it read "0 invité" above twelve rows once the party was over.
   * It is kept as a second figure while the evening is live, when "here now" means something.
   */
  // `canRevoke` is the liveness signal here: the caller gives it only while the event takes moderation.
  // `canRevoke` is the liveness signal here: the caller gives it only while the event takes moderation.
  const subtitleOf = ({ items, activeCount }: GuestListResponse): string =>
    canRevoke && activeCount > 0
      ? `${t.admin.guests(items.length)}, ${t.admin.guestsHereNow(activeCount)}`
      : t.admin.guests(items.length)

  const confirmRevoke = () => {
    if (selected === null) return
    const guest = selected
    void revoke.run(guest.id, slug, guest.id).then((result) => {
      setSelected(null)
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      toast.show(t.admin.guestRevoked, { tone: 'success' })
      reload()
    })
  }

  const row = (guest: GuestDto) => {
    const lastSeen = formatDateTime(guest.lastSeenAt, locale)
    const name = guest.displayName ?? t.moderation.byAnonymous
    return (
      <li key={guest.id} className={styles['row']}>
        <div className={styles['identity']}>
          <span className={styles['name']}>
            {guest.displayName === null ? (
              <em className={styles['anonymous']}>{t.moderation.byAnonymous}</em>
            ) : (
              guest.displayName
            )}
          </span>
          <span className={styles['meta']}>
            <span>{t.admin.photos(guest.photoCount)}</span>
            <span>{t.admin.lastSeen(lastSeen ?? t.admin.dateUnknown)}</span>
          </span>
        </div>
        {guest.revoked ? (
          <Badge tone="danger">{t.admin.guestRevokedBadge}</Badge>
        ) : canRevoke ? (
          <MoreMenu
            label={t.admin.guestActions(name)}
            items={[
              {
                label: t.admin.revokeGuest,
                disabled: revoke.busy,
                onSelect: () => setSelected(guest),
              },
            ]}
          />
        ) : null}
      </li>
    )
  }

  return (
    <Card
      as="h2"
      title={t.admin.guestList}
      {...(guests.data === null ? {} : { subtitle: subtitleOf(guests.data) })}
    >
      <Async
        state={roster}
        as="h3"
        empty={
          <EmptyState as="h3" title={t.admin.guestsEmpty} description={t.admin.guestsEmptyHint} />
        }
      >
        {(rows) => {
          const sought = folded(query.trim())
          const searching = sought !== ''
          const matches = rows.filter((guest) =>
            folded(guest.displayName ?? t.moderation.byAnonymous).includes(sought),
          )
          const senders = matches.filter((guest) => guest.photoCount > 0)
          const quiet = matches.filter((guest) => guest.photoCount === 0)
          return (
            <div className={styles['roster']}>
              {rows.length < SEARCH_FROM ? null : (
                <Field label={t.admin.searchGuest}>
                  {(control) => (
                    <TextInput
                      {...control}
                      type="search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  )}
                </Field>
              )}
              {matches.length === 0 ? (
                <p className={styles['noMatch']} role="status">
                  {t.admin.noGuestMatch}
                </p>
              ) : null}
              {senders.length === 0 ? null : <ul className={styles['list']}>{senders.map(row)}</ul>}
              {quiet.length === 0 ? null : (
                <>
                  {/* While searching, what is found is shown: nothing to unfold, nothing to fold. */}
                  {searching ? null : (
                    <Button
                      variant="ghost"
                      className={styles['fold']}
                      aria-expanded={unfolded}
                      aria-controls={quietId}
                      onClick={() => setUnfolded((was) => !was)}
                    >
                      {t.admin.guestsWithoutPhotos(quiet.length)}
                    </Button>
                  )}
                  <ul id={quietId} className={styles['list']} hidden={!searching && !unfolded}>
                    {quiet.map(row)}
                  </ul>
                </>
              )}
            </div>
          )
        }}
      </Async>

      <ConfirmDialog
        open={selected !== null}
        title={t.admin.revokeGuestTitle}
        description={t.admin.revokeGuestHint}
        confirmLabel={t.admin.revokeGuest}
        busy={revoke.busy}
        onConfirm={confirmRevoke}
        onCancel={() => setSelected(null)}
      />
    </Card>
  )
}

/** For comparing names as typed on a phone: without case or accents. */
const folded = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
