import { describe, expect, it } from 'vitest'
import { SITE_SIGNUP_PAGES_LISTED } from '../../../domain/signups/siteSignupPage'
import { aForm, buildSignupScene } from '../../testing/signupScene'
import { makeGetSiteSignupPages } from './getSiteSignupPages'

describe('getSiteSignupPages', () => {
  it('answers nothing while no signup came from a page of the site', async () => {
    const scene = buildSignupScene()
    await scene.submit(aForm())
    const pages = makeGetSiteSignupPages({ signups: scene.signups, clock: scene.clock })

    const result = await pages()

    expect(result.ok && result.value).toEqual([])
  })

  it('lists the pages that brought a request, busiest first, as numbers', async () => {
    const scene = buildSignupScene()
    await scene.submit(aForm({ sitePage: 'accueil' }))
    await scene.submit(aForm({ email: 'b@example.test', sitePage: 'guides-mur-photo-mariage' }))
    await scene.submit(aForm({ email: 'c@example.test', sitePage: 'guides-mur-photo-mariage' }))
    const pages = makeGetSiteSignupPages({ signups: scene.signups, clock: scene.clock })

    const result = await pages()

    expect(result.ok && result.value).toEqual([
      {
        page: 'guides-mur-photo-mariage',
        last30: { requested: 2, opened: 0 },
        allTime: { requested: 2, opened: 0 },
      },
      {
        page: 'accueil',
        last30: { requested: 1, opened: 0 },
        allTime: { requested: 1, opened: 0 },
      },
    ])
  })

  it('shows at most twenty pages', async () => {
    const scene = buildSignupScene({ maxPerDay: 100 })
    for (let n = 0; n < SITE_SIGNUP_PAGES_LISTED + 5; n += 1) {
      await scene.submit(aForm({ email: `p${n}@example.test`, sitePage: `page-${n}` }))
    }
    const pages = makeGetSiteSignupPages({ signups: scene.signups, clock: scene.clock })

    const result = await pages()

    expect(result.ok && result.value).toHaveLength(SITE_SIGNUP_PAGES_LISTED)
  })
})
