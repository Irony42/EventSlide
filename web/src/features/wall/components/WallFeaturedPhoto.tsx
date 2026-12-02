import { cx } from '../../../design-system/classNames'
import type { WallItemDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { photoAlt } from '../../../lib/photoAlt'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'
import { SendTimeContext } from './sendTimeContext'
import { SlideCaption } from './SlideCaption'
import { WallMedia } from './WallMedia'
import styles from './WallFeaturedPhoto.module.css'

export interface WallFeaturedPhotoProps {
  readonly item: WallItemDto
  /** The wall's own setting: whether the caption also says when the photograph was sent. */
  readonly showTime: boolean
}

/**
 * The photograph a host put in front of the whole room, from the wall remote control (spec 40, §2.3).
 *
 * A **layer**, like the announcement card: mounted over the layouts and the corner chrome, so no
 * layout is remounted or measured again by its coming or going, and under the full-screen
 * announcement card, which beats it. It decides nothing about **when**: the page mounts it while the
 * server's clock says the featuring runs and unmounts it at the deadline, which is also what cuts a
 * clip at the end of its window.
 *
 * A clip is mounted here and nowhere else in the window, so it plays from its first frame; it loops
 * (`WallMedia`'s own `loop`) for as long as the layer stays. It plays under the same rule as every
 * clip of the wall: muted, whatever the wall's sound is set to, and degraded to its poster when the
 * browser refuses it. The caption and the author are what the layouts print, under the same scrim.
 *
 * `prefers-reduced-motion` is answered here: the fade-in is not applied.
 */
export function WallFeaturedPhoto({ item, showTime }: WallFeaturedPhotoProps) {
  const text = useTranslations()
  const reducedMotion = usePrefersReducedMotion()

  return (
    <figure
      className={cx(styles['featured'], !reducedMotion && styles['enters'])}
      data-wall-featured={item.id}
    >
      <span
        className={styles['ambient']}
        aria-hidden="true"
        style={{ ['--wall-ambient-image' as string]: `url(${JSON.stringify(item.thumbUrl)})` }}
      />
      <WallMedia item={item} plays alt={photoAlt(item, text)} className={styles['image']} />
      <SendTimeContext.Provider value={showTime}>
        <SlideCaption caption={item.caption} authorName={item.authorName} sentAt={item.createdAt} />
      </SendTimeContext.Provider>
    </figure>
  )
}
