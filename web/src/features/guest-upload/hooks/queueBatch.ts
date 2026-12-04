import type { UploadItem, UploadItemState } from './useUploadQueue'

/**
 * What the upload queue knows about the batch it holds, as pure rules.
 *
 * Whether a batch is finished, and how it went, is the one fact the pane's summary line rests
 * on. It lives here, beside the queue that owns the rows, and not in the component that draws
 * them: the component renders what this says and decides nothing.
 *
 * "The batch" is whatever the queue holds. A photo that has arrived leaves the queue when the
 * guest picks the next ones (`add` in `useUploadQueue`), so the rows are only ever one batch:
 * the settled ones of the last, and the new ones, which are not settled.
 */

/** The two states that mean the photo is in the event. Neither is a failure. */
const ARRIVED: readonly UploadItemState[] = ['done', 'duplicate']

export interface BatchSummary {
  /**
   * Every row has arrived and there is at least one: nothing is queued, sending, waiting for
   * the network or failed. The only state in which the pane may fold its rows into one line.
   *
   * A single failure keeps this `false` for the whole batch, so the row that carries its
   * "Réessayer" is never folded away. Retried and sent, it becomes `true`.
   */
  readonly settledOk: boolean
  /** How many photos arrived, duplicates included. */
  readonly arrived: number
  /** How many of those the event already held (`duplicate`). */
  readonly alreadyThere: number
  /**
   * The server's ids of the photos that arrived, for finding them in "Vos envois".
   *
   * A photo delivered later by the outbox is settled by the entry's id and the server's answer
   * is not carried back with it, so it counts as arrived and has no id here.
   */
  readonly photoIds: readonly string[]
}

export const summarizeBatch = (items: readonly UploadItem[]): BatchSummary => {
  const arrivedItems = items.filter((item) => ARRIVED.includes(item.state))
  return {
    settledOk: items.length > 0 && arrivedItems.length === items.length,
    arrived: arrivedItems.length,
    alreadyThere: arrivedItems.filter((item) => item.state === 'duplicate').length,
    photoIds: arrivedItems.flatMap((item) => (item.photoId === null ? [] : [item.photoId])),
  }
}

/** Finished, from the point of view of the press that sent them: arrived, kept on the phone, or stopped. */
const OVER: readonly UploadItemState[] = ['done', 'duplicate', 'queued', 'failed']

/**
 * How far the photos of one press of "Envoyer" have gone, from 0 to 1: what the send button's edge
 * draws while they go.
 *
 * Over the rows that press sent (`ids`) and no other: a row that failed in an earlier batch, or one
 * kept on the phone, stays in the list, and counting it would leave the edge short of the end for
 * good. A row on its way counts by its bytes (`progress`), so a single photo on slow Wi-Fi moves
 * too. A row that is no longer in the list (removed while it waited) counts as over. `null` when
 * the press sent nothing.
 */
export const pressProgress = (
  items: readonly UploadItem[],
  ids: readonly string[],
): number | null => {
  if (ids.length === 0) return null
  const byId = new Map(items.map((item) => [item.id, item]))
  const done = ids.reduce((total, id) => {
    const item = byId.get(id)
    if (item === undefined || OVER.includes(item.state)) return total + 1
    return total + (item.state === 'uploading' ? item.progress / 100 : 0)
  }, 0)
  return done / ids.length
}
