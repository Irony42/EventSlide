import type { Migration } from '../migrator'
import { migration001 } from './001_initial_schema'
import { migration002 } from './002_event_scheduled_open_close'
import { migration003 } from './003_clips'
import { migration004 } from './004_site_role'
import { migration005 } from './005_photo_missions'
import { migration006 } from './006_guest_notice_acknowledgement'
import { migration007 } from './007_share_links'
import { migration008 } from './008_clients'
import { migration009 } from './009_audit_log'
import { migration010 } from './010_account_tokens'
import { migration011 } from './011_user_totp'
import { migration012 } from './012_account_tokens_client'
import { migration013 } from './013_foreign_key_indexes'
import { migration014 } from './014_user_foreign_key_indexes'
import { migration015 } from './015_operator_takedown'
import { migration016 } from './016_event_name_fold'
import { migration017 } from './017_user_terms_acceptance'
import { migration018 } from './018_event_stats_counters'
import { migration019 } from './019_guestbook_entries'
import { migration020 } from './020_photo_highlights'
import { migration021 } from './021_highlight_reels'
import { migration022 } from './022_album_books'
import { migration023 } from './023_audit_subject_guestbook'
import { migration024 } from './024_event_challenges'
import { migration025 } from './025_clip_trim'
import { migration026 } from './026_photo_challenge'
import { migration027 } from './027_clip_mission'
import { migration028 } from './028_user_tours'
import { migration029 } from './029_event_announcements'
import { migration030 } from './030_event_purge_notices'
import { migration031 } from './031_event_exports'
import { migration032 } from './032_guestbook_voices'
import { migration033 } from './033_channels'
import { migration034 } from './034_album_books_v2'
import { migration035 } from './035_guest_invites'
import { migration036 } from './036_guest_rsvps'
import { migration037 } from './037_guest_households'
import { migration038 } from './038_push_subscriptions'
import { migration039 } from './039_rsvp_absent_notes'
import { migration040 } from './040_household_named_replies_unshown'
import { migration041 } from './041_signup_requests'
import { migration042 } from './042_host_mail_notices'
import { migration043 } from './043_host_announcements'
import { migration044 } from './044_invite_practical_info'
import { migration045 } from './045_event_preparation'
import { migration046 } from './046_wall_remote'
import { migration047 } from './047_preparation_facts'
import { migration048 } from './048_seven_languages'
import { migration049 } from './049_host_feedback'
import { migration050 } from './050_wall_moment'
import { migration051 } from './051_site_metrics_daily'
import { migration052 } from './052_guest_mails'
import { migration053 } from './053_guest_recover_links'
import { migration054 } from './054_guest_mails_unsent'
import { migration055 } from './055_signup_origin'
import { migration056 } from './056_co_host_role'
import { migration057 } from './057_album_book_drafts'
import { migration058 } from './058_album_book_request_refund'
import { migration059 } from './059_album_book_mission_changed'
import { migration060 } from './060_event_menus'
import { migration061 } from './061_signup_site_page'
import { migration062 } from './062_photo_auto_focal'
import { migration063 } from './063_one_evening_date'

/**
 * The ordering contract, written out rather than globbed.
 *
 * A directory listing is not a guarantee: it changes with the filesystem, and a build
 * step that bundles the server would not see the files at all. Adding a migration means
 * adding a line here.
 */
export const migrations: readonly Migration[] = [
  migration001,
  migration002,
  migration003,
  migration004,
  migration005,
  migration006,
  migration007,
  migration008,
  migration009,
  migration010,
  migration011,
  migration012,
  migration013,
  migration014,
  migration015,
  migration016,
  migration017,
  migration018,
  migration019,
  migration020,
  migration021,
  migration022,
  migration023,
  migration024,
  migration025,
  migration026,
  migration027,
  migration028,
  migration029,
  migration030,
  migration031,
  migration032,
  migration033,
  migration034,
  migration035,
  migration036,
  migration037,
  migration038,
  migration039,
  migration040,
  migration041,
  migration042,
  migration043,
  migration044,
  migration045,
  migration046,
  migration047,
  migration048,
  migration049,
  migration050,
  migration051,
  migration052,
  migration053,
  migration054,
  migration055,
  migration056,
  migration057,
  migration058,
  migration059,
  migration060,
  migration061,
  migration062,
  migration063,
]
