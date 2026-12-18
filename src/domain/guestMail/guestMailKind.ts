/**
 * The mails the box writes to a guest who gave an address (spec 45, ADR 0030), as the ledger names them: one `kind`
 * per moment, and a `key` that makes one mail of that kind unique for a reply (`once`, `changed@<instant>`,
 * `eve@<day>`, `promoted@<updated_at>`, `album@<day>`).
 *
 * | kind         | spec 45 | when                                                                   |
 * | ------------ | ------- | ---------------------------------------------------------------------- |
 * | `receipt`    | G1      | a reply was sent with an address, or the address was added or changed  |
 * | `recover`    | G2      | the guest asks for their link                                          |
 * | `promoted`   | G3      | the host moved the reply from the waiting list to `yes`                |
 * | `changed`    | G4      | the day, hour, venue name or address changed after replies came in     |
 * | `eve`        | G5      | the evening before                                                     |
 * | `maybeNudge` | G6      | three days before the deadline, to the `maybe` replies                 |
 * | `album`      | G7      | the host mailed the gallery link                                       |
 * | `cancelled`  | G8      | the host cancelled the party                                           |
 * | `restored`   | G8b     | the host reinstated a cancelled party                                  |
 *
 * The table has no `CHECK` on `kind` (SQLite changes a `CHECK` only by rebuilding the table): **this is where the
 * vocabulary is judged**, as `NOTICE_KINDS` does for the host's notices.
 */
export const GUEST_MAIL_KINDS = [
  'receipt',
  'recover',
  'promoted',
  'changed',
  'eve',
  'maybeNudge',
  'album',
  'cancelled',
  'restored',
] as const

export type GuestMailKind = (typeof GUEST_MAIL_KINDS)[number]

export const isGuestMailKind = (value: unknown): value is GuestMailKind =>
  typeof value === 'string' && (GUEST_MAIL_KINDS as readonly string[]).includes(value)
