import type { Migration } from '../migrator'

/**
 * The point of interest of a photograph (spec 53, P2): where the book crops it when the host set no point.
 *
 * Two nullable columns, shares (0 to 1) of the width and the height of the picture. Every row that exists reads
 * `NULL`: a background pass fills them, and new uploads bring their own. The partial index is what makes "is there
 * anything left to do" a cheap question once the pass is done. A rebuild of `photos` must copy both.
 */
export const migration062: Migration = {
  id: 62,
  name: 'photo_auto_focal',
  sql: `
      ALTER TABLE photos ADD COLUMN auto_focal_x REAL
        CHECK (auto_focal_x IS NULL OR (auto_focal_x >= 0 AND auto_focal_x <= 1));
      ALTER TABLE photos ADD COLUMN auto_focal_y REAL
        CHECK (auto_focal_y IS NULL OR (auto_focal_y >= 0 AND auto_focal_y <= 1));

      CREATE INDEX IF NOT EXISTS idx_photos_awaiting_auto_focal ON photos(event_id)
        WHERE auto_focal_x IS NULL AND media_kind = 'photo' AND is_test = 0;
  `,
}
