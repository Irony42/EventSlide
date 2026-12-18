import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../lib/i18n/fr'
import { ApiError } from '../../lib/http'
import type { Api } from '../../lib/api/client'
import type { SiteDiagnosticDto } from '../../lib/api/dto'
import { consoleApi, openConsole } from '../../testing/siteConsole'

/** The diagnostic card on the console's front page: a state per check, a sentence only for a missing one. Ring 5. */

const answer: SiteDiagnosticDto = {
  checks: [
    { id: 'ffmpeg', state: 'ok' },
    { id: 'voice', state: 'off' },
    { id: 'https', state: 'ok' },
    { id: 'publicUrl', state: 'ok' },
    { id: 'microphone', state: 'ok' },
    { id: 'push', state: 'missing' },
    { id: 'mail', state: 'ok' },
    { id: 'telegram', state: 'missing' },
  ],
}

const card = async () => {
  const heading = await screen.findByRole('heading', { name: fr.site.diagnostic.title })
  const section = heading.closest('section')
  if (section === null) throw new Error('the card is not a section')
  await within(section).findByText(fr.site.diagnostic.checks.ffmpeg.label)
  return within(section)
}

describe('the console’s diagnostic card', () => {
  it('names each check with its state', async () => {
    openConsole('/admin/site/stats', consoleApi({ siteDiagnostic: vi.fn(async () => answer) }))

    const inside = await card()

    const push = inside.getByText(fr.site.diagnostic.checks.push.label).closest('li')
    expect(push).toHaveTextContent(fr.site.diagnostic.stateMissing)
    const voice = inside.getByText(fr.site.diagnostic.checks.voice.label).closest('li')
    expect(voice).toHaveTextContent(fr.site.diagnostic.stateOff)
    const ffmpeg = inside.getByText(fr.site.diagnostic.checks.ffmpeg.label).closest('li')
    expect(ffmpeg).toHaveTextContent(fr.site.diagnostic.stateOk)
  })

  it('says what a missing capability breaks, and says nothing more for an ok one or one switched off', async () => {
    openConsole('/admin/site/stats', consoleApi({ siteDiagnostic: vi.fn(async () => answer) }))

    const inside = await card()

    expect(inside.getByText(fr.site.diagnostic.checks.push.problem)).toBeInTheDocument()
    expect(inside.getByText(fr.site.diagnostic.checks.telegram.problem)).toBeInTheDocument()
    expect(inside.queryByText(fr.site.diagnostic.checks.voice.problem)).toBeNull()
    expect(inside.queryByText(fr.site.diagnostic.checks.ffmpeg.problem)).toBeNull()
  })

  it('says it could not read, with a retry that reads again', async () => {
    const siteDiagnostic = vi
      .fn<Api['siteDiagnostic']>()
      .mockRejectedValueOnce(new ApiError(500, 'server.unexpected'))
      .mockResolvedValue(answer)
    openConsole('/admin/site/stats', consoleApi({ siteDiagnostic }))

    await userEvent.click(await screen.findByRole('button', { name: fr.app.retry }))

    expect(await screen.findByText(fr.site.diagnostic.checks.push.problem)).toBeVisible()
    expect(siteDiagnostic).toHaveBeenCalledTimes(2)
  })
})
