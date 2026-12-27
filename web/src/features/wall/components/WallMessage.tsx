import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { WallGuestbookMessageDto } from '../../../lib/api/dto'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { HandNote } from '../../../design-system/components/HandNote'
import { Ornament } from '../../../design-system/components/Ornament'
import styles from './WallMessage.module.css'

/** Past this weight the note no longer fits a short screen at the carton's usual width. */
const LONG_MESSAGE = 200
/** What a line break weighs, in characters: it ends a line the carton would have filled. */
const LINE_BREAK = 22

const weightOf = (text: string) => text.length + LINE_BREAK * (text.split('\n').length - 1)

export interface WallMessageProps {
  readonly message: WallGuestbookMessageDto
}

/**
 * One guestbook message, full frame (spec 01), on a small framed carton (spec 42, 2.5): the
 * guestbook's title as an eyebrow, the note by hand, an ornament, the signature in the accent.
 * The carton keeps its frame on the wall, on the ambiance's base surface (the accent only on the details), because without one it would
 * float on the photographs.
 *
 * The text is the guest's own and is printed as a text node, never translated and never markup.
 * The typographic quotes come from CSS (`quotes: auto` reads the `lang` the wall already carries,
 * which is the event's wall language), not from the data. The signature is the name the guest
 * gave, or the wall's own "a guest" when there is none.
 *
 * No animation of its own: the card appears and goes with the slide that owns it, so there is no
 * `prefers-reduced-motion` answer to give.
 */
export function WallMessage({ message }: WallMessageProps) {
  const text = useTranslations()

  return (
    <figure
      className={styles['card']}
      data-wall-message={message.id}
      // A long message takes a wider carton on a short screen (`WallMessage.module.css`).
      data-long={weightOf(message.text) > LONG_MESSAGE ? '' : undefined}
    >
      <div className={styles['carton']}>
        <Eyebrow size="xl">{text.guestbook.title}</Eyebrow>
        {/* The text is the guest's: a text node in a `blockquote`, the quote marks drawn by CSS. */}
        <blockquote className={styles['quote']}>
          <HandNote size="xl" className={styles['note']}>
            {message.text}
          </HandNote>
        </blockquote>
        <Ornament />
        <figcaption className={styles['author']}>
          {message.authorName ?? text.wall.guestbookAnonymous}
        </figcaption>
      </div>
    </figure>
  )
}
