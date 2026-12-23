import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type {
  BookPreviewCoverBoxDto,
  BookPreviewDto,
  BookPreviewFrontCoverDto,
  BookPreviewPhotoDto,
} from '../../../lib/api/dto'
import { aimFor, aimStyle, fitSize, polaroidRotation, ptPct } from './bookGeometry'
import { Mount } from './BookNoir'
import page from './BookPageView.module.css'
import styles from './BookCoverDesign.module.css'

/**
 * Spec 53, P11: the style's own front cover (Classique, Album noir, Planche-contact) as the PDF draws it: the geometry
 * comes with the preview, and the title, rule and date are one block.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>

const boxVars = (box: BookPreviewCoverBoxDto): Vars => ({
  '--x': box.x,
  '--y': box.y,
  '--w': box.w,
  '--h': box.h,
})

const MM = (value: number): number => (value / 210) * 100

function TitleBlock({
  preview,
  layout,
}: {
  readonly preview: BookPreviewDto
  readonly layout: BookPreviewFrontCoverDto
}) {
  const { cover, look } = preview
  const { kind, title } = layout
  const size = fitSize(cover.title, title, layout.titleSize, layout.titleMin)
  const dateSize = fitSize(
    cover.subtitle,
    { w: title.w, h: ptPct(42) },
    layout.subtitleSize,
    Math.max(layout.subtitleMin, look.minBodySize),
  )
  return (
    <div
      className={cx(styles['block'], kind === 'planche' && styles['onSheet'])}
      style={boxVars(title)}
    >
      <p
        className={cx(
          page['title'],
          kind === 'noir' && page['gilt'],
          kind === 'planche' && page['onFilm'],
        )}
        style={{ '--fs': size } as Vars}
      >
        {cover.title}
      </p>
      {kind === 'planche' ? null : (
        <i className={cx(styles['rule'], kind === 'noir' && styles['giltRule'])} />
      )}
      <p
        className={cx(
          styles['date'],
          kind === 'classic' ? page['body'] : page['authors'],
          kind === 'noir' && page['soft'],
          kind === 'planche' && page['holeInk'],
        )}
        style={{ '--fs': dateSize } as Vars}
      >
        {cover.subtitle}
      </p>
    </div>
  )
}

/**
 * The preview estimates a line at half an em a character, too narrow for capitals: the back title is sized for this share
 * of its box, so that what the PDF prints whole is whole here too.
 */
const BACK_FIT = 0.7

/** Title, rule and date of a back cover with a photograph, in one block of natural height: nothing of the title is cut. */
export function BackTitle({
  preview,
  box,
}: {
  readonly preview: BookPreviewDto
  readonly box: BookPreviewCoverBoxDto
}) {
  const { cover, look } = preview
  const gilt = look.cover === 'cloth'
  const onFilm = look.cover === 'roll'
  const size = fitSize(cover.title, { w: box.w * BACK_FIT, h: box.h }, 22, 12)
  return (
    <div className={styles['block']} style={boxVars(box)}>
      <p
        className={cx(
          page['title'],
          gilt && page['gilt'],
          onFilm && page['onFilm'],
          look.cover === 'flatColour' && page['onAccent'],
        )}
        style={{ '--fs': size } as Vars}
      >
        {cover.title}
      </p>
      <i className={cx(styles['rule'], gilt && styles['giltRule'])} />
      <p
        className={cx(
          styles['date'],
          page['body'],
          gilt && page['soft'],
          onFilm && page['holeInk'],
          look.cover === 'flatColour' && page['onAccent'],
        )}
        style={{ '--fs': Math.max(10, look.minBodySize) } as Vars}
      >
        {cover.subtitle}
      </p>
    </div>
  )
}

/** Three strips of four frames, the cover photograph circled in pencil; a book of fewer photographs leaves blank film. */
function Roll({
  preview,
  layout,
  urlOf,
}: {
  readonly preview: BookPreviewDto
  readonly layout: BookPreviewFrontCoverDto
  readonly urlOf: (photo: BookPreviewPhotoDto) => string
}) {
  const { cover } = preview
  return (
    <>
      <i className={page['film']} />
      {layout.strips.map((strip) => (
        <i key={strip.y} className={styles['strip']} style={boxVars(strip)} data-strip="" />
      ))}
      {layout.frames.map((frame, index) => {
        const photo = cover.roll[index]
        return photo === undefined ? (
          <i key={`blank-${index}`} className={styles['blank']} style={boxVars(frame)} />
        ) : (
          <img
            key={photo.id}
            className={styles['frame']}
            style={{ ...boxVars(frame), ...aimStyle(photo, frame, 1, aimFor(photo)) }}
            src={urlOf(photo)}
            alt=""
            loading="lazy"
          />
        )
      })}
      {layout.frames.map((frame, index) =>
        cover.roll[index]?.id === cover.photo.id ? (
          <i
            key="ring"
            className={styles['ring']}
            data-ring=""
            style={
              {
                ...boxVars({
                  x: frame.x - MM(2),
                  y: frame.y - MM(2),
                  w: frame.w + MM(4),
                  h: frame.h + MM(4),
                }),
                '--rot': `${polaroidRotation(cover.photo.id)}deg`,
              } as Vars
            }
          />
        ) : null,
      )}
    </>
  )
}

export function DesignedCover({
  preview,
  layout,
  urlOf,
}: {
  readonly preview: BookPreviewDto
  readonly layout: BookPreviewFrontCoverDto
  readonly urlOf: (photo: BookPreviewPhotoDto) => string
}) {
  const { cover } = preview
  return (
    <>
      {layout.kind === 'planche' ? (
        <Roll preview={preview} layout={layout} urlOf={urlOf} />
      ) : layout.kind === 'noir' ? (
        <>
          <i className={page['cloth']} />
          {layout.photo === null ? null : (
            <Mount
              id={cover.photo.id}
              url={urlOf(cover.photo)}
              box={layout.photo}
              aim={aimStyle(cover.photo, layout.photo, 1, aimFor(cover))}
            />
          )}
        </>
      ) : layout.photo === null ? null : (
        <img
          className={styles['photo']}
          style={{
            ...boxVars(layout.photo),
            ...aimStyle(cover.photo, layout.photo, 1, aimFor(cover)),
          }}
          src={urlOf(cover.photo)}
          alt=""
          loading="lazy"
        />
      )}
      <TitleBlock preview={preview} layout={layout} />
    </>
  )
}
