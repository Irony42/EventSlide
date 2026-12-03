import type { ChangeEvent, Ref } from 'react'
import { Field } from '../../../design-system/components/Field'
import { Textarea } from '../../../design-system/components/Textarea'
import { characterCount, clampCharacters } from '../../../lib/characters'
import { useTranslations } from '../../../lib/i18n/useTranslations'

/**
 * One caption for the batch, not one per photo.
 *
 * A guest sending four photos of the same moment writes one thing about it, and asking
 * four times is how a phone form gets abandoned. `POST /api/events/:slug/photos`
 * applies the caption to every file in the request, so this matches the wire format.
 *
 * Rendered only when the event allows captions — the host's setting, read from the
 * event the join step returned, never assumed here.
 */

/**
 * Mirrors the cap in `src/domain/photos/caption.ts`: 140 characters is roughly what
 * stays legible on two lines at 3-10 metres. It is duplicated rather than fetched
 * because no endpoint publishes it; the server stays the authority and answers
 * `caption.tooLong`, so the worst a stale copy can do is count down to the wrong
 * number, never accept something the wall cannot show. It is counted in code points like the server
 * (`lib/characters.ts`), not with the HTML `maxLength`, which counts UTF-16 units and would cut a flag.
 */
const MAX_LENGTH = 140

export interface CaptionFieldProps {
  readonly value: string
  readonly onChange: (value: string) => void
  /** The textarea, for a parent that moves focus here when it reveals the field. */
  readonly inputRef?: Ref<HTMLTextAreaElement>
}

export function CaptionField({ value, onChange, inputRef }: CaptionFieldProps) {
  const t = useTranslations()
  // The hint starts as the rule and becomes the countdown, so the remaining count is
  // read out with the field instead of living in a live region that would interrupt
  // on every keystroke.
  const hint =
    value === ''
      ? t.upload.captionHint(MAX_LENGTH)
      : t.upload.captionRemaining(MAX_LENGTH - characterCount(value))

  return (
    // The label is the toggle's name above the field, so it is not drawn a second time; and "Facultatif"
    // is not said either: opening the field is the choice to write one.
    <Field label={t.upload.captionLabel} hint={hint} hideLabel>
      {(control) => (
        <Textarea
          {...control}
          ref={inputRef}
          value={value}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
            onChange(clampCharacters(event.target.value, MAX_LENGTH))
          }
        />
      )}
    </Field>
  )
}
