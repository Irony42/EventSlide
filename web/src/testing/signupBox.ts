import { vi } from 'vitest'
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
