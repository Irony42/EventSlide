import { useRef } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Field } from '../../../design-system/components/Field'
import { Textarea } from '../../../design-system/components/Textarea'
import { useToast } from '../../../design-system/components/useToast'
import { copyToClipboard } from '../../../lib/clipboard'
import styles from './SiteSnippet.module.css'

export interface SnippetFieldProps {
  readonly label: string
  readonly value: string
  readonly copyLabel: string
  /** The toast when the copy worked. */
  readonly copiedMessage: string
  /** The toast when the browser refused; the field is then selected for a copy by hand. */
  readonly copyFailedMessage: string
  /** The text left this page: by the button, or by the host's own Ctrl+C. */
  readonly onCopied?: () => void
}

/**
 * A snippet to copy: a read-only text field (never a live link, never rendered HTML) and its « Copier »
 * button. A browser that refuses the clipboard leaves the text selected, like the share-link panel.
 */
export function SnippetField({
  label,
  value,
  copyLabel,
  copiedMessage,
  copyFailedMessage,
  onCopied,
}: SnippetFieldProps) {
  const toast = useToast()
  const field = useRef<HTMLTextAreaElement>(null)

  const copy = () => {
    void copyToClipboard(value).then((copied) => {
      if (copied) {
        onCopied?.()
        toast.show(copiedMessage, { tone: 'success' })
        return
      }
      field.current?.focus()
      field.current?.select()
      toast.show(copyFailedMessage, { tone: 'danger' })
    })
  }

  return (
    <div className={styles['snippet']}>
      <Field label={label}>
        {(control) => (
          <Textarea
            {...control}
            ref={field}
            readOnly
            rows={4}
            spellCheck={false}
            value={value}
            className={styles['code']}
            onFocus={(focused) => focused.target.select()}
            onCopy={() => onCopied?.()}
          />
        )}
      </Field>
      <Button size="sm" onClick={copy}>
        {copyLabel}
      </Button>
    </div>
  )
}
