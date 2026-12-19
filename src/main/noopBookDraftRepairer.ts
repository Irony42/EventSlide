import type { BookDraftRepairer } from '../application/ports/bookDraftRepairer'

/** Repairs nothing: the automatic book has no draft to tidy. Replaced by the real repairer with the draft API. */
export const noopBookDraftRepairer: BookDraftRepairer = {
  repair: async () => undefined,
}
