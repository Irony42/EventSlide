import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApi } from '../../../lib/useApi'
import { Button } from '../../../design-system/components/Button'
import { Card } from '../../../design-system/components/Card'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { Field } from '../../../design-system/components/Field'
import { TextInput } from '../../../design-system/components/TextInput'
import { useToast } from '../../../design-system/components/useToast'
import type { SiteClientDto } from '../../../lib/api/dto'
import type { HostNoticeArgs } from '../../../lib/api/client/site'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useOperatorAction } from '../hooks/useOperatorAction'
import { HostNoticeFields } from './HostNoticeFields'
import { DEFAULT_HOST_NOTICE, hostNoticeArgs, type HostNoticeValue } from './hostNotice'

/** A name as typed and as shown compare the same whatever the spaces around and between words, and the Unicode form. */
const sameName = (typed: string, name: string): boolean => {
  const fold = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim()
  return fold(typed) === fold(name)
}

export interface EraseClientCardProps {
  readonly client: SiteClientDto
}

/**
 * Deletes a client **at once** (`POST /api/site/clients/:clientId/erase`): its events and their photographs,
 * its signup request, the accounts that were only its own, and the client. Where the end of an engagement
 * leaves a window to export, this leaves none: the operator's answer to "delete my account and everything".
 *
 * Surface: the operator's laptop. The most destructive act of the console, so the dialog says what goes,
 * offers "Prévenir l'hôte" like every act that may write to the host, and is confirmed only once the
 * client's name was typed (the name the operator gave it, shown on this page: nothing the client wrote).
 * Then the step-up, if the server asks. Offered also while an engagement is ending: it does what the sweep
 * would have done later, now.
 *
 * Once it is done the client is gone, so the page goes back to the listing.
 */
export function EraseClientCard({ client }: EraseClientCardProps) {
  const t = useTranslations()
  const api = useApi()
  const toast = useToast()
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [hostNotice, setHostNotice] = useState<HostNoticeValue>(DEFAULT_HOST_NOTICE)
  const erase = useOperatorAction(
    useCallback((id: string, notice: HostNoticeArgs) => api.siteEraseClient(id, notice), [api]),
  )

  const close = () => {
    setAsking(false)
    setTyped('')
    setHostNotice(DEFAULT_HOST_NOTICE)
  }

  const confirm = () => {
    void erase.run('erase', client.id, hostNoticeArgs(hostNotice)).then((result) => {
      setAsking(false)
      setTyped('')
      if (!result.ok) {
        // A refused act keeps the notice that was typed: the operator asks again without writing it twice.
        setFailure(result.message)
        return
      }
      toast.show(t.site.erasedDone, { tone: 'success' })
      navigate('/admin/site', { replace: true })
    })
  }

  return (
    <Card as="h2" title={t.site.eraseTitle} subtitle={t.site.eraseIntro}>
      {failure === null ? null : <p role="alert">{failure}</p>}
      <div>
        <Button
          variant="danger"
          disabled={erase.busy}
          onClick={() => {
            setFailure(null)
            setAsking(true)
          }}
        >
          {t.site.eraseAction}
        </Button>
      </div>

      <ConfirmDialog
        open={asking}
        title={t.site.eraseConfirmTitle}
        description={t.site.eraseConfirmBody}
        confirmLabel={t.site.eraseAction}
        busy={erase.busy}
        confirmDisabled={!sameName(typed, client.name)}
        onConfirm={confirm}
        onCancel={close}
      >
        <Field label={t.site.eraseTypeName} hint={client.name}>
          {(control) => (
            <TextInput
              {...control}
              name="clientName"
              autoComplete="off"
              spellCheck={false}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          )}
        </Field>
        <HostNoticeFields value={hostNotice} onChange={setHostNotice} />
      </ConfirmDialog>
    </Card>
  )
}
