import type { GuestInviteInput } from '../../../lib/api/client'
import type { PracticalInfoDto } from '../../../lib/api/dto'

/**
 * The practical blocks as the host edits them (spec 33), and what they become on the wire and on
 * the previews. **No rule lives here** beyond the shape of the list: the bounds, the link and the
 * one-of-each-kind are the server's, answered by code.
 */

export type PracticalKind = PracticalInfoDto['kind']

export const PRACTICAL_KINDS: readonly PracticalKind[] = [
  'dress',
  'stay',
  'travel',
  'kids',
  'gifts',
  'other',
]
export const PRACTICAL_MAX = 6

/** One block in the form: plain strings, and a key of its own so React keeps its fields in place. */
export interface PracticalDraft {
  readonly key: string
  readonly kind: PracticalKind
  readonly title: string
  readonly text: string
  readonly url: string
}

let counter = 0
const nextKey = (): string => {
  counter += 1
  return `practical-${counter}`
}

/** The blocks the server holds, as the form edits them. */
export const draftsOf = (blocks: readonly PracticalInfoDto[]): readonly PracticalDraft[] =>
  blocks.map((block) => ({
    key: nextKey(),
    kind: block.kind,
    title: block.title ?? '',
    text: block.text,
    url: block.url ?? '',
  }))

/** The kinds a new block may still take: every kind once, "Autre" as often as there is room. */
export const kindsLeft = (blocks: readonly PracticalDraft[]): readonly PracticalKind[] =>
  PRACTICAL_KINDS.filter((kind) => kind === 'other' || !blocks.some((block) => block.kind === kind))

export const addPractical = (
  blocks: readonly PracticalDraft[],
  kind: PracticalKind,
): readonly PracticalDraft[] => [...blocks, { key: nextKey(), kind, title: '', text: '', url: '' }]

/** The block at `index` moved one place up (`-1`) or down (`1`); the list as it was at an edge. */
export const movePractical = (
  blocks: readonly PracticalDraft[],
  index: number,
  by: -1 | 1,
): readonly PracticalDraft[] => {
  const target = index + by
  const moved = blocks[index]
  const other = blocks[target]
  if (moved === undefined || other === undefined) return blocks
  return blocks.map((block, at) => (at === index ? other : at === target ? moved : block))
}

const orNull = (text: string): string | null => (text.trim() === '' ? null : text)

/**
 * What the host wrote, as the list the server takes. **A block with no text yet is a draft** and
 * is left out of the save (the host has just added it): sending it would only bring back a refusal
 * while they type. Its title is sent for "Autre" only.
 */
export const practicalInput = (
  blocks: readonly PracticalDraft[],
): NonNullable<GuestInviteInput['practicalInfo']> =>
  blocks
    .filter((block) => block.text.trim() !== '')
    .map((block) => ({
      kind: block.kind,
      title: block.kind === 'other' ? orNull(block.title) : null,
      text: block.text,
      url: orNull(block.url),
    }))

/**
 * The same list as the previews draw it, before the server has seen it. A link is drawn only once
 * it reads as an `https://` address: a half-typed one is not a button, even in the host's preview.
 */
export const practicalPreview = (blocks: readonly PracticalDraft[]): readonly PracticalInfoDto[] =>
  practicalInput(blocks).map((block) => ({
    kind: block.kind,
    title: block.title ?? null,
    text: block.text,
    url:
      block.url !== null && block.url !== undefined && /^https:\/\/\S+\.\S+/.test(block.url)
        ? block.url
        : null,
  }))
