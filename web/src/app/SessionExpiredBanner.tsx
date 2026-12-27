import { Link, useLocation } from 'react-router-dom'
import { Notice } from '../design-system/components/Notice'
import { isInstalled } from '../lib/pwa/install'
import { useTranslations } from '../lib/i18n/useTranslations'
import { useSessionExpired } from '../lib/useSession'
import styles from './SessionExpiredBanner.module.css'

/**
 * "Your session has expired: sign in again", over a page that stays as it was, forms and all:
 * the sign-in opens in a new tab, and `SessionProvider` drops the banner when the host comes back.
 *
 * Surface: **the host and the moderator**, on `/admin/**`. A moderator at 21:00 whose session
 * ended used to be left on a 401 message with a Retry that could never work; a redirect to the
 * form would have lost the screen and any unsaved form. The banner keeps both.
 *
 * The link carries where the host is, path **and query**, in the navigation state under `from`:
 * that is the contract `RequireAuth` already uses and `LoginPage` already reads (`redirectTarget`),
 * so that signing in in the installed app returns them here, with the same filter and the same page.
 *
 * Mounted by `HostLayout` on the signed-in area only. It reads `useSessionExpired`, which
 * `SessionProvider` raises when any request is answered `401 auth.required`.
 */
export function SessionExpiredBanner() {
  const t = useTranslations()
  const expired = useSessionExpired()
  const { pathname, search } = useLocation()

  if (!expired) return null

  // Signing in beside the page keeps what was typed on it. An installed app has one window, and a
  // second one does not always share its session: there the form takes the page's place.
  const beside = !isInstalled()

  return (
    <div className={styles['banner']}>
      <Notice tone="warning" variant="boxed" role="alert">
        {t.shell.sessionExpired}{' '}
        <Link
          to="/login"
          state={{ from: `${pathname}${search}` }}
          {...(beside ? { target: '_blank' } : {})}
        >
          {t.shell.sessionExpiredAction}
        </Link>
        {beside ? `. ${t.shell.sessionExpiredKeeps}` : null}
      </Notice>
    </div>
  )
}
