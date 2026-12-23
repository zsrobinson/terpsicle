/**
 * Whether `el` is drawn: not `display: none`, nor (unless told otherwise)
 * `visibility: hidden`. Safari before 17.4 has no `checkVisibility`; there a
 * `display: none` still tells, as having no boxes.
 */
export function isDrawn(
  el: Element,
  options: CheckVisibilityOptions = { visibilityProperty: true },
): boolean {
  return typeof el.checkVisibility === "function"
    ? el.checkVisibility(options)
    : el.getClientRects().length > 0;
}
