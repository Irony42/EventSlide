import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { parseSiteSignupPage } from '../../../../lib/siteSignupPage'

/**
 * `?page=guides-mur-photo-mariage` says which page of the showcase site the visitor followed the signup link from.
 * Read **once**, when the page opens, and held for the page's life: nothing is written to `localStorage`,
 * `sessionStorage` or a cookie, so a visitor who leaves `/signup` and comes back without the parameter is a request
 * with no page. A value that is not a well-formed key is `null`, never sent.
 */
export const useSitePageParam = (): string | null => {
  const [params] = useSearchParams()
  const [page] = useState(() => parseSiteSignupPage(params.get('page')))
  return page
}
