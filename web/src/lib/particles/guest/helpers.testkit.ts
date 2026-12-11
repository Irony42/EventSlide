/** Shared by the phone scenes' tests: read where a still node sits. */
export const spot = (node: Element): { x: number; y: number } => {
  const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec((node as HTMLElement).style.transform)
  return { x: Number(m?.[1] ?? NaN), y: Number(m?.[2] ?? NaN) }
}
