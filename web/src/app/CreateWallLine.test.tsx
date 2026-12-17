import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { fr } from '../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../testing/renderWithProviders'
import { onABoxWith } from '../testing/signupBox'
import type { Api } from '../lib/api/client'
import type { SignupMode } from '../lib/api/dto'
import type { SignupOrigin } from '../lib/signupOrigin'
import { CreateWallLine } from './CreateWallLine'

const TEXT = fr.signupInvite.line

const renderLine = (
  api: Api,
  props: { from?: SignupOrigin; enabled?: boolean; sameTab?: boolean } = {},
) =>
  renderWithProviders(
    <CreateWallLine
      from={props.from ?? 'gallery'}
      enabled={props.enabled ?? true}
      text={TEXT}
      {...(props.sameTab === undefined ? {} : { sameTab: props.sameTab })}
    />,
    { api },
  )

const linkOf = () => screen.getByRole('link', { name: new RegExp(fr.signupInvite.action) })

describe('CreateWallLine', () => {
  it('shows nothing while the box has not answered /api/about', () => {
    const never = fakeApi({ about: vi.fn(() => new Promise<never>(() => undefined)) })

    renderLine(never)

    expect(screen.queryByText(TEXT)).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('shows nothing when /api/about never answers at all (the build’s guess is off)', async () => {
    const failing = fakeApi({
      about: vi.fn(async () => {
        throw new Error('offline')
      }),
    })

    renderLine(failing)
    await vi.waitFor(() => expect(failing.about).toHaveBeenCalled())

    expect(screen.queryByText(TEXT)).toBeNull()
  })

  it('shows nothing when signup is off', async () => {
    const api = onABoxWith(fakeApi(), 'off')

    renderLine(api)
    await vi.waitFor(() => expect(api.about).toHaveBeenCalled())

    expect(screen.queryByText(TEXT)).toBeNull()
  })

  it('shows nothing when the host turned it off, on a box that takes signups', async () => {
    renderLine(onABoxWith(fakeApi(), 'open'), { enabled: false })

    await vi.waitFor(() => expect(screen.queryByText(TEXT)).toBeNull())
    expect(screen.queryByRole('link')).toBeNull()
  })

  it.each<SignupMode>(['review', 'open'])(
    'shows the line when signup is %s and the host left it on',
    async (mode) => {
      renderLine(onABoxWith(fakeApi(), mode))

      expect(await screen.findByText(TEXT)).toBeVisible()
      expect(linkOf()).toBeVisible()
    },
  )

  it('links to exactly /signup?from=<origin>, with no other parameter', async () => {
    for (const from of ['gallery', 'invitation', 'feed'] as const) {
      const view = renderLine(onABoxWith(fakeApi(), 'open'), { from })
      await screen.findByText(TEXT)

      expect(linkOf().getAttribute('href')).toBe(`/signup?from=${from}`)
      view.unmount()
    }
  })

  it('opens a tab of its own, noopener and noreferrer, for the gallery and the invitation', async () => {
    for (const from of ['gallery', 'invitation'] as const) {
      const view = renderLine(onABoxWith(fakeApi(), 'open'), { from })
      await screen.findByText(TEXT)

      expect(linkOf()).toHaveAttribute('target', '_blank')
      expect(linkOf().getAttribute('rel')).toBe('noopener noreferrer')
      view.unmount()
    }
  })

  it('stays in the tab for the feed, which holds nothing a guest would lose', async () => {
    renderLine(onABoxWith(fakeApi(), 'open'), { from: 'feed', sameTab: true })
    await screen.findByText(TEXT)

    expect(linkOf().getAttribute('href')).toBe('/signup?from=feed')
    expect(linkOf()).not.toHaveAttribute('target')
  })
})
