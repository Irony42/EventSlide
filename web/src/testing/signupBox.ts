import { expect, vi } from 'vitest'
import { act } from '@testing-library/react'
import type { Api } from '../lib/api/client'
import type { SignupMode } from '../lib/api/dto'
import { anAbout } from './renderWithProviders'

/**
 * `/api/about` as a box that takes signups answers it (`review` or `open`), or one that has switched them off.
 * The default fake answers `off`, which is the build's own guess: a page that must show something only where signup
 * exists needs a box that says so.
 */
export const onABoxWith = (api: Api, signup: SignupMode): Api => ({
  ...api,
  about: vi.fn(async () =>
    anAbout({
      features: {
        siteAdmin: false,
        forgotPassword: false,
        hostMail: false,
        signup,
        customSlugs: true,
        slugSuffix: 'none',
      },
    }),
  ),
})

/**
 * Waits until the box's `/api/about` has been asked **and its answer applied**. A test that says "nothing is shown"
 * must wait for this first: before the answer the line is absent anyway (the build's guess is `off`), so an
 * assertion made earlier passes whatever the component's conditions are.
 */
export const aboutApplied = async (api: Api): Promise<void> => {
  await vi.waitFor(() => expect(api.about).toHaveBeenCalled())
  await act(async () => {
    await Promise.allSettled(vi.mocked(api.about).mock.results.map((result) => result.value))
  })
}
