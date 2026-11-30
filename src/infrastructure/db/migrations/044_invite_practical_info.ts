import type { Migration } from '../migrator'

/**
 * The invitation's practical information (spec 33).
 *
 * - **`practical_info`**: the host's blocks (dress, stay, travel, kids, gifts, other) as JSON, in
 *   their order; `NULL` is none. The domain reads it back leniently (`restorePracticalInfo`).
 * - **`address_after_reply`**: keep the address for guests who answer "yes" or "maybe" while
 *   replies are on (`addressHeldBack`). Off for every invitation that exists.
 *
 * A moment's day, hour and place go in the existing `rsvp_form` JSON and need no column.
 */
export const migration044: Migration = {
  id: 44,
  name: 'invite_practical_info',
  sql: `
      ALTER TABLE guest_invites ADD COLUMN practical_info TEXT
        CHECK (practical_info IS NULL OR json_valid(practical_info));
      ALTER TABLE guest_invites ADD COLUMN address_after_reply INTEGER NOT NULL DEFAULT 0
        CHECK (address_after_reply IN (0, 1));
  `,
}
