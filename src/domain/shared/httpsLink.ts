/**
 * One `https://` address a person typed, judged by a pattern: the domain has no URL parser.
 *
 * `https://host.tld/...`: a host name made of labels ending in a letters-only top-level domain (so
 * an IP address never matches), an optional port, an optional path, query or fragment with no space,
 * **no credentials** (`user:pass@` does not match a host name), and no control, format or unassigned
 * character anywhere (a right-to-left override in a path would make the address read backwards). A
 * punycode host (`xn--…`) is accepted and shown as such: the page prints the host in clear, so a
 * look-alike reads as the `xn--` it is. Extracted from the operator's
 * announcements (spec 32, A8) when the invitation's practical information (spec 33) needed the same
 * rule: two copies of a link pattern drift, and the looser one is the one a phishing link goes
 * through.
 */
const HTTPS_LINK =
  /^https:\/\/((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})(?::\d{1,5})?(?:[/?#][^\s\p{C}]*)?$/u

/** The longest text {@link hostOfHttpsLink} reads: past every limit a caller sets. */
const HOST_READ_MAX = 2_000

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
  // Bounded before the pattern runs, like `httpsLinkOf`: no caller hands it an unbounded string.
  if (link.length > HOST_READ_MAX) return null
  const host = HTTPS_LINK.exec(link)?.[1]
  return host === undefined ? null : host.toLowerCase()
}
