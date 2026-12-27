import type { PhotoId } from '../../../domain/shared/ids'
import type { BookDraft } from '../../../domain/book/bookDraft'
import type { BookFits, TextFit } from '../../../domain/book/bookProof'
import { drawnTextOf } from '../../../domain/book/bookHostTexts'
import { captionLayout } from '../../../domain/book/bookCaptionLayout'
import { resolveStyleDef } from '../../../domain/book/bookStyleResolve'
import { captionSpec, hostTextSpec, type TextSpec } from '../../../domain/book/bookTextBoxes'
import type { BookTextMeasurer } from '../../ports/bookTextMeasurer'

/**
 * Spec 47, 4.8: what the measurer says of the texts of a draft, as `proofBook` reads it. The host's edited texts are
 * measured in the box and at the size their style draws them; the captions (the guests' `captionTexts`, or the host's own)
 * of the photographs the plan places, in the room `captionLayout` leaves them. A text no box is known for is left out,
 * which the proof reads as "fits". The draft is expected to be repaired against what is published (`proofBook` does it).
 */
export const measureBookFits = (
  draft: Pick<BookDraft, 'options' | 'plan' | 'edits'>,
  captionTexts: ReadonlyMap<PhotoId, string>,
  measurer: BookTextMeasurer,
): BookFits => {
  const style = draft.options.style
  const look = resolveStyleDef(style, draft.options)
  const measure = (spec: TextSpec, text: string): TextFit =>
    measurer.measure({
      style,
      role: spec.role,
      text: spec.upper === true ? text.toUpperCase() : text,
      width: spec.width,
      height: spec.height,
      size: spec.size,
      floor: spec.floor,
      ...(spec.lineGap === undefined ? {} : { lineGap: spec.lineGap }),
      ...(spec.kicker === undefined ? {} : { kicker: spec.kicker }),
      ...(spec.doubled === undefined ? {} : { doubled: spec.doubled }),
    }).fit

  const texts: Record<string, TextFit> = {}
  const named: [string, string][] = [
    ...Object.entries(draft.edits.texts).map(([key, text]): [string, string] => [key, text]),
    ...Object.entries(draft.edits.chapters).flatMap(([index, fields]) =>
      Object.entries(fields).map(([field, text]): [string, string] => [
        `chapter:${index}:${field}`,
        text,
      ]),
    ),
    ...(draft.edits.dedication === null
      ? []
      : [['dedication', draft.edits.dedication.text] as [string, string]]),
    ...(draft.edits.dedication === null || draft.edits.dedication.signature === ''
      ? []
      : [['dedicationSignature', draft.edits.dedication.signature] as [string, string]]),
    ...draft.edits.textPages.flatMap((page): [string, string][] => [
      [`textPage:${page.id}`, page.text],
      ...(page.title === '' ? [] : [[`textPageTitle:${page.id}`, page.title] as [string, string]]),
    ]),
  ]
  for (const [key, text] of named) {
    const spec = hostTextSpec(style, key, look)
    if (spec !== null) texts[key] = measure(spec, drawnTextOf(key, text))
  }

  const captions: Record<string, TextFit> = {}
  for (const page of draft.plan.pages) {
    if (
      page.template === 'favourites' ||
      page.template === 'contactSheet' ||
      page.template === 'missionOpen' ||
      page.template === 'missionSheet'
    ) {
      continue
    }
    page.slots.forEach((slot, index) => {
      const own = draft.edits.captions[slot.photoId]
      const text =
        own === undefined
          ? captionTexts.get(slot.photoId)
          : own.mode === 'own'
            ? own.text
            : undefined
      if (text === undefined || text === '') return
      const box = captionLayout(style, page.template, index, true).caption
      if (box === null) return
      captions[slot.photoId] = measure(captionSpec(style, page.template, index, box), text)
    })
  }
  return { texts, captions }
}
