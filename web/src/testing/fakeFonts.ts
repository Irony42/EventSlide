/**
 * jsdom has no `document.fonts`. This one is asked for faces that are on their way, and says when they
 * have arrived, as a browser does: the status, the `loadingdone` event, then the `ready` promise.
 */
export const installLoadingFonts = (): { readonly arrive: () => void } => {
  let resolve: () => void = () => {}
  const ready = new Promise<void>((done) => {
    resolve = done
  })
  const fonts = Object.assign(new EventTarget(), { status: 'loading', ready })
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
  return {
    arrive: () => {
      fonts.status = 'loaded'
      fonts.dispatchEvent(new Event('loadingdone'))
      resolve()
    },
  }
}

/** Takes the double away: `document.fonts` is absent again. */
export const removeFonts = (): void => {
  Reflect.deleteProperty(document, 'fonts')
}
