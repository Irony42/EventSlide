import { useState } from 'react'
import { Button } from '../design-system/components/Button'
import { ConfirmDialog } from '../design-system/components/ConfirmDialog'
import { useTranslations } from '../lib/i18n/useTranslations'

export interface LeaveEventButtonProps {
  /** What leaving does, once confirmed. The guest screens differ on where they go next. */
  readonly onConfirm: () => void
  /** Not while photos are on their way: leaving cancels every send in flight. */
  readonly disabled?: boolean
  /** Full width, as the join welcome draws it. */
  readonly block?: boolean
  readonly className?: string | undefined
}

/**
 * "Ce n'est pas votre soirée ?", with the question it was missing.
 *
 * One tap used to wipe this phone's session and its waiting photos with no word, and a thumb
 * brushes a grey link that sits next to "Envoyer vos photos". The way out stays a quiet link; what it
 * asks before acting says what is lost (UX pass 07/12, H2): the photos and voice messages still waiting on this phone,
 * and the way back to manage the ones already sent, which needs joining again. The safe choice,
 * "Rester", takes the focus.
 */
export function LeaveEventButton({ onConfirm, disabled, block, className }: LeaveEventButtonProps) {
  const t = useTranslations()
  const [asking, setAsking] = useState(false)

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        {...(className === undefined ? {} : { className })}
        {...(disabled === undefined ? {} : { disabled })}
        {...(block === undefined ? {} : { block })}
        onClick={() => setAsking(true)}
      >
        {t.join.notYourEvening}
      </Button>
      <ConfirmDialog
        // Sends started while the question was open: leaving would cancel them, so the question goes.
        open={asking && disabled !== true}
        title={t.join.leaveTitle}
        description={t.join.leaveBody}
        confirmLabel={t.join.leaveConfirm}
        cancelLabel={t.join.leaveCancel}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false)
          onConfirm()
        }}
      />
    </>
  )
}
