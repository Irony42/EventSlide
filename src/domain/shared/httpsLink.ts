/**
 * One `https://` address a person typed, judged by a pattern: the domain has no URL parser.
 *
 * `https://host.tld/...`: a host name made of labels ending in a letters-only top-level domain (so
 * an IP address never matches), an optional port, an optional path, query or fragment with no space,
 * and **no credentials** (`user:pass@` does not match a host name). Extracted from the operator's
 * announcements (spec 32, A8) when the invitation's practical information (spec 33) needed the same
 * rule: two copies of a link pattern drift, and the looser one is the one a phishing link goes
 * through.
 */
const HTTPS_LINK =
  /^https:\/\/((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})(?::\d{1,5})?(?:[/?#]\S*)?$/u

/** `raw` trimmed when it is such an address of at most `max` characters, else `null`. */
export const httpsLinkOf = (raw: string, max: number): string | null => {
  const trimmed = raw.trim()
  return [...trimmed].length <= max && HTTPS_LINK.test(trimmed) ? trimmed : null
}

/**
 * The host name of an address {@link httpsLinkOf} accepted, lower case (`www.leetchi.com`): what a
 * page shows in clear next to the button, so the reader sees where the link goes before pressing.
 * `null` for anything else.
 */
export const hostOfHttpsLink = (link: string): string | null => {
  const host = HTTPS_LINK.exec(link)?.[1]
  return host === undefined ? null : host.toLowerCase()
}
