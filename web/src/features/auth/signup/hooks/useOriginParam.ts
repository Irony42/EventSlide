import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { parseSignupOrigin, type SignupOrigin } from '../../../../lib/signupOrigin'

/**
 * `?from=gallery|invitation|feed` says which kind of guest page a signup link sat on (the "Create your wall"
 * line). Read **once**, when the page opens, and held for the page's life: nothing is written to
 * `localStorage`, `sessionStorage` or a cookie, so a visitor who leaves `/signup` and comes back without the
 * parameter is a request with no origin. An unknown or malformed value is `null`, never sent.
 */
export const useOriginParam = (): SignupOrigin | null => {
  const [params] = useSearchParams()
  const [origin] = useState(() => parseSignupOrigin(params.get('from')))
  return origin
}
