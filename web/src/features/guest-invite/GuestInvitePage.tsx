import { useParams } from 'react-router-dom'
import { CreateWallLine } from '../../app/CreateWallLine'
import { GuestInvitation } from '../../app/GuestInvitation'
import styles from '../../app/GuestInvitation.module.css'
import { Button } from '../../design-system/components/Button'
import { Medallion } from '../../design-system/components/Medallion'
import { Notice } from '../../design-system/components/Notice'
import { Ornament } from '../../design-system/components/Ornament'
import { Spinner } from '../../design-system/components/Spinner'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { useGuestInvite } from './hooks/useGuestInvite'

/**
 * The invitation a guest opens from a link or a QR code (spec 29). `/i/:token`.
 *
 * Surface: the guest's, before the party. Nobody signs in and nothing is asked: no cookie of its
 * own, no count of visits. **One page, four screens, and the server picks** (`state`): before the
 * party, during it (a big button into the wall), after it (the date and no address, no word), and
 * "not available", one sentence for every way a link can die.
 *
 * It is read in **the reader's language**, like the join and upload screens, with the same picker in
 * the header (the invitation used to speak the host's language; Pierre aligned it 03/12/2026). The
 * host's title, place and word are content, shown exactly as written, never as a link; the one
 * outgoing link, the directions, is built here with the address encoded.
 *
 * `<meta name="robots">` on every screen, hoisted to the head by React: the server already sends
 * `X-Robots-Tag`, and a crawler that reads only markup is told the same thing.
 */

const Robots = () => <meta name="robots" content="noindex,nofollow" />

export function GuestInvitePage() {
  const text = useTranslations()
  const t = text.guestInvite.page
  const { token = '' } = useParams()
  const state = useGuestInvite(token)

  if (state.phase === 'loading') {
    return (
      <div className={styles['centered']}>
        <Robots />
        <Spinner size="lg" label={t.loading} />
      </div>
    )
  }

  if (state.phase === 'failed') {
    return (
      <div className={styles['page']}>
        <Robots />
        <Notice tone="danger" variant="boxed" role="alert">
          {state.busy ? t.busy : t.failed}
        </Notice>
        <Button variant="secondary" size="lg" block onClick={state.retry}>
          {t.retry}
        </Button>
      </div>
    )
  }

  if (state.phase === 'unavailable' || state.page === null) {
    return (
      <div className={styles['page']}>
        <Robots />
        <section className={styles['gone']}>
          <Medallion icon="moon" />
          <h1 className={styles['goneTitle']}>{t.gone}</h1>
          <Ornament />
          <p className={styles['goneSub']}>{t.goneSub}</p>
        </section>
        <div className={styles['foot']}>
          <span>{t.madeWith}</span>
        </div>
      </div>
    )
  }

  return (
    <>
      <Robots />
      <GuestInvitation
        page={state.page}
        token={token}
        readAt={state.readAt}
        onRefresh={state.refresh}
      />
      {/* Here and not in `GuestInvitation`: that component is also the host's preview and the card's print, which
          must not carry it. No wall exists yet, so the sentence is the invitation's own. */}
      <CreateWallLine
        from="invitation"
        enabled={state.page.signupInvite}
        text={text.signupInvite.lineInvitation}
      />
    </>
  )
}
