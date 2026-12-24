import { forwardRef, useId, type ReactNode } from 'react'
import { NewTabLink } from '../../../design-system/components/NewTabLink'
import { useAbout } from '../../../lib/useAbout'
import { Button } from '../../../design-system/components/Button'
import { Icon } from '../../../design-system/components/Icon'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { Ornament } from '../../../design-system/components/Ornament'
import { Dialog } from '../../../design-system/components/Dialog'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { noticeGist, noticeSections, type RevealHold } from '../noticeWording'
import type { PrivacyNoticeDto, PrivacyNoticeState, RevealDto } from '../../../lib/api/dto'
import { awaitsReveal } from '../../../lib/revealGate'
import { useRevealWhen } from '../../../lib/useRevealWhen'
import styles from './PrivacyNotice.module.css'

/**
 * What happens to a guest's photo, said before they send one (roadmap §5.1).
 *
 * Three pieces, one text. The same four answers are rendered in the card that stands in
 * for the picker until the guest has read them, and in the dialog that reopens them
 * afterwards, so there is one wording of the notice on this screen rather than two that
 * can drift.
 */

/**
 * The four answers, as a definition list, and a fifth line — "Hébergé par", then the name — when
 * the server sent an operator (roadmap G2-17).
 *
 * `<dl>` because that is what this is — a question and its answer, four times — and a
 * screen reader announces it as such: "Qui les voit", then the sentences under it. Each
 * sentence is its own `<dd>`, so a clause the server did not send is absent rather than
 * an empty line.
 */
export function PrivacyNoticeContent({ notice }: { readonly notice: PrivacyNoticeDto }) {
  const t = useTranslations()

  return (
    <dl className={styles['sections']}>
      {noticeSections(notice, t).map((section, index) => (
        <div key={section.term} className={styles['section']}>
          <dt className={styles['term']}>
            {/* The carton's rule between the answers (spec 42): drawn only, none before the first. It sits in the term, the one place a description list lets a decoration live. */}
            {index > 0 ? <Ornament className={styles['rule']} /> : null}
            {section.term}
          </dt>
          {section.sentences.map((sentence) => (
            <dd key={sentence} className={styles['sentence']}>
              {sentence}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  )
}

/**
 * The operator's privacy policy, as a link, when the operator set `LEGAL_PRIVACY_URL`
 * (roadmap G2-17 / P3-18): the notice says what happens to a photo, and the policy is where
 * the rest of the guest's data is accounted for. A box that set none renders nothing here.
 *
 * **It stands after the button, never before it.** The address arrives from `/api/about`
 * a moment after the card is on screen, and a line that appears above "J'ai compris" pushes
 * the button down by a touch target under the thumb that is about to press it. Below the
 * button the same arrival moves nothing. It opens in a tab of its own, since this card sits
 * on the upload screen and an unmount there aborts every send in flight.
 */
export function PrivacyPolicyLink() {
  const t = useTranslations()
  const { links } = useAbout()

  if (links.privacy === undefined) return null
  return (
    <p className={styles['policy']}>
      <NewTabLink href={links.privacy} className={styles['policyLink']}>
        {t.about.privacyLink}
      </NewTabLink>
    </p>
  )
}

/** The three short answers, each from the notice; the first also reads the live reveal. */
function Gist({ notice, hold }: { readonly notice: PrivacyNoticeDto; readonly hold: RevealHold }) {
  const t = useTranslations()
  return (
    <ul className={styles['gist']}>
      {noticeGist(notice, t, hold).map((sentence) => (
        <li key={sentence} className={styles['summary']}>
          {sentence}
        </li>
      ))}
    </ul>
  )
}

/** A reveal still to come, with its day and hour. Alone so its countdown's render touches only the gist. */
function HeldGist({
  notice,
  reveal,
  offsetMs,
}: {
  readonly notice: PrivacyNoticeDto
  readonly reveal: RevealDto
  readonly offsetMs: number
}) {
  const when = useRevealWhen(reveal, offsetMs)
  const hold =
    when.atMs === null ? null : when.today ? { time: when.time } : { day: when.longDateTime }
  return <Gist notice={notice} hold={hold} />
}

export interface PrivacyNoticeCardProps {
  readonly state: PrivacyNoticeState
  /** The reveal gate as the server last said it, `null` until it has. */
  readonly reveal: RevealDto | null
  /** The server's clock less this phone's, for the day of the hour. */
  readonly offsetMs: number
  readonly onAcknowledge: () => void
}

/**
 * The notice where the picker will be, until it has been read.
 *
 * **In the composer, not in a modal.** A guest who opened the page only to see their own
 * photos is never stopped: the header, "Vos envois" and the queue all stay where they are,
 * and only the controls that would send something wait behind one tap. A modal on arrival
 * would put the notice in front of the thing it is about.
 *
 * A labelled region, so a screen-reader user landing on the page can jump to it, and one
 * primary button — the only action on the card, sized like "Envoyer" because it is the
 * same thumb in the same place.
 *
 * The four answers sit folded under a gist of three short ones (spec 55, 3.10), so the button is on the
 * first screen, above "Lire le détail" (UX pass 07/12, G1: a 1 650 px wall of text with the only button at its foot hid the upload screen from a
 * guest who had just joined). **Folded too when the notice is back because the rules changed**
 * (spec 54, 5.13): opened, the guest landed in the middle of a long notice, seeing neither its title
 * nor why it was there. The title and one sentence say that the rules changed. They do not say which:
 * the server sends a revision, not a difference, and a change the client cannot name is not invented.
 * The agreement stays required, and each new revision starts folded.
 */
export const PrivacyNoticeCard = forwardRef<HTMLElement, PrivacyNoticeCardProps>(
  function PrivacyNoticeCard({ state, reveal, offsetMs, onAcknowledge }, ref) {
    const t = useTranslations()
    const titleId = useId()
    const changed = state.acknowledgement === 'outdated'

    return (
      <section
        ref={ref}
        className={styles['card']}
        aria-labelledby={titleId}
        data-testid="privacy-notice"
        tabIndex={-1}
      >
        {/* The carton's eyebrow over the title (spec 42): drawn only, the heading keeps its words. Not
            on a changed notice, whose extra sentence would push the button off a small phone (spec 55, 3.10). */}
        {changed ? null : (
          <div aria-hidden="true">
            <Eyebrow>{t.upload.noticeEyebrow}</Eyebrow>
          </div>
        )}
        <h2 id={titleId} className={styles['title']}>
          {changed ? t.upload.noticeChangedTitle : t.upload.noticeTitle}
        </h2>
        {changed ? <p className={styles['hint']}>{t.upload.noticeChangedHint}</p> : null}
        {reveal !== null && awaitsReveal(reveal) ? (
          <HeldGist notice={state.notice} reveal={reveal} offsetMs={offsetMs} />
        ) : (
          <Gist notice={state.notice} hold={reveal === null ? null : { revealed: true }} />
        )}
        <Button variant="seal" size="lg" block icon={<Icon name="check" />} onClick={onAcknowledge}>
          {t.upload.noticeAcknowledge}
        </Button>
        <details key={state.notice.revision} className={styles['detail']}>
          <summary className={styles['detailSummary']}>
            <span>{t.upload.noticeReadDetail}</span>
            <Icon name="chevron" size="sm" className={styles['chevron']} />
          </summary>
          <PrivacyNoticeContent notice={state.notice} />
        </details>
        <PrivacyPolicyLink />
      </section>
    )
  },
)

export interface PrivacyNoticeDialogProps {
  readonly notice: PrivacyNoticeDto
  readonly open: boolean
  readonly onClose: () => void
  /**
   * Something the page wants offered below the notice: the guest's "delete everything I sent"
   * when their own list, where it normally lives, is not on the page (INV-12).
   */
  readonly extra?: ReactNode
}

/**
 * The notice again, after it has been read — "Comment vos photos sont utilisées".
 *
 * The design system's `Dialog`, so focus moves in, Escape closes it and focus returns to
 * the link that opened it. Opaque, like every dialog in the product. A close button at the
 * bottom as well as the one in the corner, because the corner is the far side of a phone
 * from the thumb that just scrolled to the end.
 */
export function PrivacyNoticeDialog({ notice, open, onClose, extra }: PrivacyNoticeDialogProps) {
  const t = useTranslations()

  return (
    <Dialog
      open={open}
      title={t.upload.noticeLink}
      onClose={onClose}
      footer={
        <Button variant="secondary" block onClick={onClose}>
          {t.app.close}
        </Button>
      }
    >
      <PrivacyNoticeContent notice={notice} />
      <PrivacyPolicyLink />
      {extra}
    </Dialog>
  )
}
