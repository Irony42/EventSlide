/** The ledger key of a round: one G8 per reply and per cancellation. */
export const cancelledKey = (cancelledAt: Date): string => `cancelled@${cancelledAt.toISOString()}`

/** The ledger key of the G8b of a restoration. */
export const restoredKey = (restoredAt: Date): string => `restored@${restoredAt.toISOString()}`
