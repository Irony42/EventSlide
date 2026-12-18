import { Link } from 'react-router-dom'
import { NewTabLink } from '../design-system/components/NewTabLink'
import { useTranslations } from '../lib/i18n/useTranslations'
import { signupLinkFor, type SignupOrigin } from '../lib/signupOrigin'
import { useAbout, useAboutHeard } from '../lib/useAbout'
import styles from './CreateWallLine.module.css'

export interface CreateWallLineProps {
  /** Which kind of page carries the line: the only thing the link says about it. */
  readonly from: SignupOrigin
  /** The host's `signupInvite` for this event (the payload the page already read). */
  readonly enabled: boolean
  /** The sentence, in the reader's language: the page picks the one that is true where it stands. */
  readonly text: string
  /**
   * Follow the link in the same tab. Only for a page that holds nothing a guest would lose (the feed, as
   * `SiteFooter`'s `SAME_TAB_SAFE` says); the shared album and the invitation open a tab of their own.
   */
  readonly sameTab?: boolean
}

/**
 * "Create your wall": one discreet line at the foot of the shared album, the invitation and the feed of the
 * evening's photos, with a link to this box's signup. A guest who liked the evening may open a wall of their own.
 *
 * Audience: the guest, after the party or before it (the invitation). **Never the room** (the projected wall does
 * not render it, the payload it reads notwithstanding), **never the upload page or the join screen** (a thumb
 * there is busy sending a photograph, and a link is one brush from losing it).
 *
 * It shows only when **both** hold: the host left it on (`enabled`) and the box takes signups. The box's
 * answer is read from `/api/about`, the one place the web learns the mode; until the box has really answered, the
 * build's own guess (`off`) stands and nothing flashes.
 *
 * **The link is built from a constant** (`/signup?from=gallery|invitation|feed`): never from the slug, a token, a
 * join code or anything the page received. It carries no event, no guest and no storage: the origin lives in the
 * address until the form is sent. The tabbed links are `noopener noreferrer`, so a gallery or invitation address,
 * which is a capability, cannot leak as a `Referer`.
 */
export function CreateWallLine({ from, enabled, text, sameTab = false }: CreateWallLineProps) {
  const t = useTranslations()
  const { features } = useAbout()
  const heard = useAboutHeard()
  if (!enabled || !heard || features.signup === 'off') return null

  const href = signupLinkFor(from)
  return (
    <p className={styles['line']} data-create-wall-line={from}>
      <span>{text}</span>
      {sameTab ? (
        <Link className={styles['link']} to={href}>
          {t.signupInvite.action}
        </Link>
      ) : (
        <NewTabLink className={styles['link']} href={href}>
          {t.signupInvite.action}
        </NewTabLink>
      )}
    </p>
  )
}
