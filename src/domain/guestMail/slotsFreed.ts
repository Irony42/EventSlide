/**
 * H1, "a place was freed" (spec 45, section 3.2): the places that are free, the replies on the waiting list, and how many
 * of those would **fit** in the free places (a party of four does not fit in two places).
 */
export interface SlotsFreed {
  readonly free: number
  readonly waiting: number
  readonly fitting: number
}

/**
 * `null` when there is nothing to tell: the places are not limited, none is free, nobody waits, or **no waiting reply fits**.
 * `waitingReplies` are the people of each reply on the waiting list.
 */
export const slotsFreed = (
  stats: { readonly yes: { readonly people: number } },
  waitingReplies: readonly { readonly people: number }[],
  form: { readonly capacity: number | null },
): SlotsFreed | null => {
  if (form.capacity === null) return null
  const free = form.capacity - stats.yes.people
  if (free < 1) return null
  const fitting = waitingReplies.filter((reply) => reply.people <= free).length
  return fitting === 0 ? null : { free, waiting: waitingReplies.length, fitting }
}

/** H1's ledger key: the free places and the waiting replies, so the same state is mailed once. */
export const freedKey = (found: SlotsFreed): string => `freed@${found.free}/${found.waiting}`
