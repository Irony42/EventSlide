import { cx } from '../../../design-system/classNames'
import { CloseIcon } from '../../../design-system/components/CloseIcon'
import { IconButton } from '../../../design-system/components/IconButton'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { joinHost } from '../../../lib/joinHost'
import type { WallMissionDto } from '../../../lib/api/dto'
import type { JoinSlot } from '../joinSlot'
import { JoinQr } from './JoinQr'
import { WallMissionTurn } from './WallMissionTurn'
import styles from './JoinInvite.module.css'

export interface JoinInviteProps {
  /** The code and its link, both from the wall response, never one without the other. */
  readonly join: { readonly code: string; readonly url: string } | null
  /** Which layout's place this is: it decides the dress and the title, never the QR. */
  readonly slot: JoinSlot
  readonly onDismiss: () => void
  /** The positioning a container gives it (the spotlight's corner). */
  readonly className?: string | undefined
  /** The corner, only when it is not the default bottom end (spec 14). */
  readonly placement?: string | undefined
  /**
   * The host's prompts, one at a time above the QR (the missions' place, 03/12). Absent or empty: the
   * invitation as it always was.
   */
  readonly missions?: readonly WallMissionDto[] | undefined
  /**
   * The host's « QR seul »: the QR and nothing beside it, no prompt, no code, no address. The dress
   * stays, so the layout keeps its place; the host's prompts (missions) are theirs and stay too.
   */
  readonly qrOnly?: boolean | undefined
}

/**
 * The invitation, in whatever place the layout gave it (`joinSlot.ts`).
 *
 * The content never changes with the slot: the QR at the host's scale, a title that says what to
 * do, the code in characters, and where to type it for the phone that cannot read a QR (MUR-7).
 * Only the dress does — a cartel, a tile, a print, a tag, a ticket, a medallion — so the room
 * reads it as part of the picture rather than as a box laid over it.
 *
 * The host may ask for the QR alone (`qrOnly`): the dress keeps the QR and drops the words, and
 * the phone that cannot read a QR then has the empty wall's card and the printed ones to go by.
 *
 * The close button is for a host who walked up with a mouse: it shows only while the pointer is over
 * the invitation (or the keyboard is on it), since a projector nobody touches has no use for a
 * cross on the invitation. `Q` puts it away from the keyboard either way.
 */
export function JoinInvite({
  join,
  slot,
  onDismiss,
  className,
  placement,
  missions = [],
  qrOnly = false,
}: JoinInviteProps) {
  const text = useTranslations()
  const host = join === null ? null : joinHost(join.url)
  const mission =
    missions.length > 0 ? (
      <div className={styles['mission']}>
        <WallMissionTurn missions={missions} />
      </div>
    ) : null
  const prompt =
    slot === 'corner' || slot === 'band' ? text.wall.sendPrompt : text.wall.invitePrompt[slot]

  return (
    <section
      className={cx(
        styles['invite'],
        styles[slot],
        missions.length > 0 && styles['withMission'],
        join === null && styles['promptOnly'],
        join !== null && qrOnly && styles['qrOnly'],
        className,
      )}
      data-testid="wall-invite"
      data-wall-keep-clear=""
      data-slot={slot}
      data-placement={placement}
      data-qr-only={join !== null && qrOnly ? '' : undefined}
      // The QR alone has no heading left to name the region: its prompt names it instead.
      aria-label={join !== null && qrOnly ? prompt : undefined}
    >
      {join === null ? null : (
        <IconButton
          className={styles['dismiss']}
          data-join-dismiss=""
          aria-label={text.wall.dismissJoinCard}
          icon={<CloseIcon />}
          variant="ghost"
          onClick={onDismiss}
        />
      )}
      {mission}
      {join === null ? null : (
        <>
          <div className={styles['qr']}>
            <JoinQr url={join.url} />
          </div>
          {qrOnly ? null : (
            <div className={styles['body']}>
              <h2 className={styles['prompt']}>{prompt}</h2>
              <p className={styles['code']}>{join.code}</p>
              {host === null ? null : (
                <p className={styles['address']}>{text.wall.typeCodeAt(host)}</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
