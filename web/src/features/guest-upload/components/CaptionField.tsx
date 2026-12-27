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
 *
 * It is always open, beside the send button (`CaptionSendRow`): an empty field says what it is
 * for in its placeholder, a question, so there is no "Légende" button to press before writing.
 * The rule ("140 caractères maximum") is not drawn while the field is empty, where it would cost a
 * line of the pane for every guest who writes nothing; the countdown appears with the first letter.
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
  /** What the empty field says: what it is for, and where the words will show. */
  readonly placeholder: string
  readonly className?: string | undefined
}

export function CaptionField({
  value,
  onChange,
  inputRef,
  placeholder,
  className,
}: CaptionFieldProps) {
  const t = useTranslations()
  // The countdown is the field's description, so the remaining count is read out with the field
  // instead of living in a live region that would interrupt on every keystroke.
  const hint =
    value === '' ? undefined : t.upload.captionRemaining(MAX_LENGTH - characterCount(value))

  return (
    // The label stays the field's name for assistive technology; on screen the placeholder says what
    // it is for, and that it is optional ("Un mot pour accompagner vos photos ?").
    <Field
      label={t.upload.captionLabel}
      {...(hint === undefined ? {} : { hint })}
      hideLabel
      className={className}
    >
      {(control) => (
        // WebKit sizes an empty `field-sizing: content` box to its placeholder without the padding
        // or the border, and cuts the last line. The wrapper carries the same words so that
        // `CaptionSendRow.module.css` can lay an unseen copy of them behind the box, which
        // stretches to it.
        <div data-caption-sizer="" data-placeholder={value === '' ? placeholder : undefined}>
          <Textarea
            {...control}
            ref={inputRef}
            value={value}
            placeholder={placeholder}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
              onChange(clampCharacters(event.target.value, MAX_LENGTH))
            }
          />
        </div>
      )}
    </Field>
  )
}
