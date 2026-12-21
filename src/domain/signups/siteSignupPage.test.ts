import { describe, expect, it } from 'vitest'
import {
  SITE_SIGNUP_PAGE_MAX_LENGTH,
  isSiteSignupPage,
  parseSiteSignupPage,
} from './siteSignupPage'

describe('the site page of a signup link', () => {
  it('keeps the keys the site builds: lowercase words joined by dashes', () => {
    for (const key of [
      'accueil',
      'guides-mur-photo-mariage',
      'guides-live-photo-wall',
      'professionnels',
      'a',
      '2026',
      'a'.repeat(SITE_SIGNUP_PAGE_MAX_LENGTH),
    ]) {
      expect(parseSiteSignupPage(key), key).toBe(key)
    }
  })

  it('drops anything else, so the signup counts nowhere', () => {
    for (const hostile of [
      'a'.repeat(SITE_SIGNUP_PAGE_MAX_LENGTH + 1),
      'Accueil',
      'guides/mur',
      '/guides',
      '-accueil',
      'accueil-',
      'guides--mur',
      'guides_mur',
      'guides mur',
      'accueil&from=feed',
      'événement',
      'accueil\n',
      '',
      null,
      undefined,
      7,
      ['accueil'],
      { page: 'accueil' },
    ]) {
      expect(isSiteSignupPage(hostile), String(hostile)).toBe(false)
      expect(parseSiteSignupPage(hostile), String(hostile)).toBeNull()
    }
  })
})
