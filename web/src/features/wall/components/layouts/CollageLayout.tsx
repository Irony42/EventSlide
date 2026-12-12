import { useTranslations } from '../../../../lib/i18n/useTranslations'
import { photoAlt } from '../../../../lib/photoAlt'
import { PhotoPreload } from '../PhotoPreload'
import { WallMedia } from '../WallMedia'
import { stageStyleFor, type CollageStyle, type LayoutViewProps } from './layoutProps'
import { rotatingSlots, nextPhotoUrl, collageGrid, COLLAGE_CELLS } from '../wallLayoutMath'
import { JoinInvite } from '../JoinInvite'
import styles from '../WallLayouts.module.css'

/**
 * A grid that is full from its first frame.
 *
 * It used to start on one photo and gain a cell per slide; at an interval of seven seconds that left
 * the screen about 70 % empty for the first minute (UX pass 07/12, H17). It now shows every photograph
 * the wall already holds, up to its twelve cells, and the cells then turn in turn (`rotatingSlots`).
 * A wall with fewer photographs than cells shows exactly those, so a new upload takes the next cell.
 *
 * Which photo sits in which cell comes from the playlist position and `generation`, so two projectors
 * handed the same index compose the same grid.
 *
 * Twelve mirrors `wallLayoutSpec('collage').slotCount`, and mirroring is all it can do:
 * the import boundary in `eslint.config.mjs` keeps the domain out of `web/`, so the two
 * declarations can drift. If they do, the visible consequence is a grid that stops
 * growing before or after the spec says it should — nothing breaks, and nothing catches
 * it either. `COLLAGE_CELLS` is the one the room sees.
 */
/**
 * Cells the collage's invitation holds: its whole last column, however many rows the photographs
 * share (it spans them all). It always takes three cells' worth of the twelve: the QR and its words
 * at the host's largest scale need the column's full height, and a QR is never cropped to fit a cell.
 */
const INVITE_CELLS = 3

export function CollageLayout({
  items,
  slideshow,
  transitionMs,
  plays,
  invite = null,
}: LayoutViewProps) {
  const text = useTranslations()
  const composed = rotatingSlots(
    items,
    slideshow,
    invite === null ? COLLAGE_CELLS : COLLAGE_CELLS - INVITE_CELLS,
  )
  const cells = composed
  // Sized to the photos the wall holds: a cell keeps its place for the whole evening and the rows
  // share the full height (front audit #9).
  const grid = collageGrid(composed.length, invite !== null)

  const style: CollageStyle = {
    ...stageStyleFor(transitionMs),
    // The photographs' columns; the invitation's own column, a quarter of the wall, comes on top
    // (`.collage[data-invite='true']`).
    '--collage-columns': grid.columns,
    '--collage-rows': grid.rows,
  }

  return (
    <div
      className={styles['collage']}
      style={style}
      data-invite={invite === null ? undefined : 'true'}
    >
      {cells.map((item, slot) => (
        <figure
          // The cell, not the photo: a cell already on the wall must not re-run its
          // arrival animation when the one next to it appears.
          key={slot}
          className={styles['cell']}
          data-testid="wall-slide"
          data-photo-id={item.id}
        >
          <WallMedia
            key={item.id}
            item={item}
            plays={plays}
            alt={photoAlt(item, text)}
            className={styles['image']}
          />
        </figure>
      ))}

      {/* A place the composition keeps for the next guest, from the first photograph on. */}
      {invite === null ? null : (
        <JoinInvite
          join={invite.join}
          slot="cell"
          onDismiss={invite.onDismiss}
          qrOnly={invite.qrOnly}
          missions={invite.missions}
          className={styles['collageInvite']}
        />
      )}

      <PhotoPreload url={nextPhotoUrl(slideshow)} />
    </div>
  )
}
